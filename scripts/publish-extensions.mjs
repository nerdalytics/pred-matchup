// The base remains independently deployable. Only a complete, verified
// generation is eligible to extend it. A changed parent starts a new chain.
import { execFileSync } from 'node:child_process'
import { hash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync, gzipSync } from 'node:zlib'
import { db } from '../qa/fight-fixture.js'
import { appendRounds, restoreRounds, sharedSeconds } from '../tournament-checkpoint.js'
import { evolvedThrough, extensionDepths } from '../tournament-depths.js'
import { balanceKey } from '../tournament-store.js'
import { supportsExtension, validateExtension } from './extend-rounds.mjs'
import { extensionTag, lookup, published, releaseTags, requireAsset, retain } from './tournament-releases.mjs'
import { rulesVersion } from './tournament-version.mjs'

const asset = 'shared-rounds.json'
export const targetRounds = evolvedThrough
const sha = (bytes) => hash('sha256', bytes)
const limit = 4 * 1024 * 1024

export { extensionTag }

// A completed deployment normally has nothing left to score. Follow
// GitHub's asset digests without downloading the exports again. Older
// releases without digests can still be resolved using the actual bytes.
function releaseFile(tag, path, exec) {
  const assets = published(tag, exec)
  if (!assets) return
  requireAsset(assets, asset)
  const { digest } = assets.find((entry) => entry.name === asset)
  let downloaded = false
  let key = /^sha256:[0-9a-f]{64}$/.test(digest) ? digest.slice(7) : undefined
  function download() {
    if (!downloaded) {
      exec('gh', ['release', 'download', tag, '--pattern', asset, '--output', path])
      const actual = sha(readFileSync(path))
      if (key && key !== actual) throw new Error('Tournament release digest mismatch.')
      key = actual
      downloaded = true
    }
    return path
  }
  return {
    download,
    digest() {
      if (!key) download()
      return key
    },
  }
}

function* generations(parent, dir, exec, heroes, target) {
  for (const through of extensionDepths) {
    if (through > target || !supportsExtension(heroes, through)) break
    const tag = extensionTag(parent.digest(), through)
    const release = releaseFile(tag, join(dir, `rounds-${through}.json`), exec)
    yield { parent, through, release }
    if (!release) break
    parent = release
  }
}

export function nextGeneration(
  base,
  dir,
  exec = execFileSync,
  heroes = db.heroes.size,
  target = targetRounds,
) {
  const local = { digest: () => sha(readFileSync(base)) }
  let prior = base
  const files = []
  for (const { through, release } of generations(local, dir, exec, heroes, target)) {
    if (!release) return { prior, through, files }
    const path = release.download()
    files.push({ prior, path, through })
    prior = path
  }
  return { prior, files }
}

export function planGeneration(
  baseTag,
  dir,
  exec = execFileSync,
  heroes = db.heroes.size,
  target = targetRounds,
) {
  const base = releaseFile(baseTag, join(dir, 'base.json'), exec)
  if (!base) throw new Error('Missing tournament base.')
  for (const { parent, through, release } of generations(base, dir, exec, heroes, target)) {
    if (!release) return { prior: parent.download(), through }
  }
  return {}
}

// Send only the new builds and duel bytes. Replacing the standings is
// necessary: each earlier entrant has now also faced the new generation.
export function stageBlock(roster, previous, parent, verified) {
  const { config, pairs, state, extensionVotes } = verified
  const start = Number(previous.state.depth)
  const votes = previous.state.rows.map(([wins, draws]) => [wins, draws])
  if (
    !isDeepStrictEqual(votes, extensionVotes.at(-1)) ||
    !isDeepStrictEqual(previous.state.parents, state.parents) ||
    !isDeepStrictEqual(
      previous.ready.groups,
      config.groups.map((group) => group.slice(0, start)),
    ) ||
    !isDeepStrictEqual(previous.state.improvements, state.improvements.slice(0, start)) ||
    !isDeepStrictEqual(previous.pairs, pairs.subarray(0, previous.pairs.length))
  )
    throw new Error('The previous tournament checkpoint changed.')
  const block = {
    version: 1,
    parent,
    balance: config.balance,
    seconds: config.fight.seconds,
    rounds: Number(state.depth),
    groups: config.groups.map((group) => group.slice(start)),
    improvements: state.improvements.slice(start),
    rows: state.rows,
    scores: Buffer.from(pairs.subarray(previous.pairs.length)).toString('base64'),
  }
  const bytes = Buffer.from(JSON.stringify(block))
  const compressed = gzipSync(bytes, { level: 9 })
  if (bytes.length > 2 * limit || compressed.length > limit)
    throw new Error('Tournament extension exceeds the browser limits.')
  const next = appendRounds(roster, previous, JSON.parse(bytes), parent)
  if (!isDeepStrictEqual(next.state, state) || !isDeepStrictEqual(next.pairs, pairs))
    throw new Error('Inconsistent browser checkpoint.')
  return { next, compressed, digest: sha(compressed) }
}

export async function stageExtensions(site, files, roster = db) {
  const data = join(site, 'data')
  const index = join(data, 'tournament-results.json')
  const { continuation: _, ...manifest } = JSON.parse(readFileSync(index))
  if (!files.length) return manifest
  let parent = manifest.files.all
  const original = readFileSync(join(data, 'rounds', `${parent}.bin`))
  if (sha(original) !== parent) throw new Error('Invalid tournament base.')
  let previous = restoreRounds(roster, JSON.parse(gunzipSync(original)), manifest.balance, 'all')
  const extensions = []
  for (const { prior, path, through } of files) {
    const verified = await validateExtension(prior, path, through, roster)
    const { next, compressed, digest } = stageBlock(roster, previous, parent, verified)
    writeFileSync(join(data, 'rounds', `${digest}.bin`), compressed)
    extensions.push(digest)
    previous = next
    parent = digest
  }
  const result = { ...manifest, through: Number(previous.state.depth), extensions }
  writeFileSync(index, `${JSON.stringify(result)}\n`)
  return result
}

async function plan(dir) {
  const balance = await balanceKey(db, rulesVersion(resolve(import.meta.dirname, '..')))
  const release = lookup(releaseTags(balance), false)
  if (release.rounds_mode !== 'reuse') throw new Error('Missing tournament base.')
  const { prior, through } = planGeneration(release.rounds_tag, dir)
  if (!through) return
  // Keep the 57-hero field below 60,000 new pairings per job.
  const count = 24 + 8 * extensionDepths.indexOf(through)
  console.log(`through=${through}`)
  console.log(`shards=${JSON.stringify(Array.from({ length: count }, (_, i) => i))}`)
  console.log(`prior=${prior}`)
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2)
  if (command === 'plan' && args.length === 1) await plan(args[0])
  else if (command === 'stage' && args.length === 2) {
    const dir = mkdtempSync(join(tmpdir(), 'tournament-blocks-'))
    try {
      const { files } = nextGeneration(args[0], dir)
      const index = await stageExtensions(args[1], files)
      console.log(`Publishing through round ${index.through ?? index.rounds} at ${sharedSeconds}s`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  } else if (command === 'retain' && args.length === 3) {
    const [prior, path, depth] = args
    const through = Number(depth)
    if (through > targetRounds) throw new Error('Unexpected tournament depth.')
    await validateExtension(prior, path, through)
    const tag = extensionTag(sha(readFileSync(prior)), through)
    retain({ rounds: { tag } }, tag, path, process.env.GITHUB_SHA)
    console.log(`Retained ${tag}`)
  } else throw new Error('Use plan DIR, stage BASE SITE or retain PRIOR FILE THROUGH.')
}
