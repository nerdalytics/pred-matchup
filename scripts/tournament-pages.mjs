// One prebuilt snapshot per format, simulation, search settings and generation.
// Ordinary page deployments only copy data. They never construct fighters.
import { execFileSync } from 'node:child_process'
import { hash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { generationLimit } from '../endgame.js'
import { db } from '../qa/fight-fixture.js'
import { extensionDepths, sharedRounds } from '../tournament-depths.js'
import { balanceKey } from '../tournament-store.js'
import { published, releaseTags, requireAsset } from './tournament-releases.mjs'
import { packSnapshot, restoreSnapshot, snapshotVersion } from './tournament-snapshot.mjs'
import { rulesVersion } from './tournament-version.mjs'

const prefix = `tournament-pages-v${snapshotVersion}-`
const asset = 'tournament-pages.json.gz'
const sha = (bytes) => hash('sha256', bytes)

export function snapshotKey(balance) {
  return prefix + sha(JSON.stringify(['endgame', releaseTags(balance).rankings.tag]))
}

export function generationLabel(generation) {
  return generation === 0 ? 'Initial field (generation 0)' : `Generation ${generation} of ${generationLimit}`
}

function fingerprint(assets, file = asset) {
  requireAsset(assets, file)
  const { digest } = assets.find(({ name }) => name === file)
  if (!/^sha256:[a-f0-9]{64}$/.test(digest)) throw new Error('Missing tournament snapshot digest.')
  return digest.slice(7)
}

export async function publish(site, path, balance, commit, checkpoint, exec = execFileSync, wait = delay) {
  const info = packSnapshot(site, path)
  if (info.generation === undefined || !checkpoint) throw new Error('Expected an endgame publication.')
  const state = JSON.parse(readFileSync(checkpoint))
  if (state.generation !== info.generation || state.balance !== info.balance)
    throw new Error('Mismatched endgame checkpoint.')
  if (info.balance !== balance || !/^[0-9a-f]{40}$/.test(commit))
    throw new Error('Cannot publish a snapshot from another balance or commit.')
  const tag = `${snapshotKey(balance)}-g${info.generation}`
  for (const ms of [2000, 8000, 0]) {
    try {
      return upload(tag, info.generation, path, checkpoint, commit, exec)
    } catch (error) {
      // gh api --include prints a status line. gh release create reports errors on stderr.
      const status =
        /^HTTP\/\d+(?:\.\d+)? (\d{3})\b/.exec(error.stdout)?.[1] ??
        /^(?:gh: )?HTTP (\d{3})\b/.exec(error.stderr)?.[1]
      if (!ms || error.status !== 1 || !['500', '502', '503', '504'].includes(status)) throw error
      console.warn(`GitHub returned HTTP ${status}. Checking ${tag} again in ${ms / 1000}s.`)
      await wait(ms)
    }
  }
}

function upload(tag, generation, path, checkpoint, commit, exec) {
  // A failed response can follow a successful upload. Check the tag and both digests on every attempt.
  const existing = published(tag, exec)
  if (!existing) {
    exec('gh', [
      'release',
      'create',
      tag,
      path,
      checkpoint,
      '--target',
      commit,
      '--prerelease',
      '--latest=false',
      '--title',
      `Endgame · ${generationLabel(generation)} · ${commit.slice(0, 12)}`,
      '--notes',
      'Verified rankings, checkpoints and historical standings for the website.',
    ])
  }
  const assets = existing ?? published(tag, exec)
  if (!assets || fingerprint(assets) !== sha(readFileSync(path)))
    throw new Error('Published tournament snapshot differs from the verified site.')
  if (fingerprint(assets, 'endgame.json') !== sha(readFileSync(checkpoint)))
    throw new Error('Published endgame checkpoint differs from the verified field.')
  return tag
}

// The newest generation can be older than the first page of releases.
// Only trust numeric tags in this balance's namespace with published assets.
function* generations(key, exec) {
  const refs = exec(
    'gh',
    ['api', '--paginate', `repos/{owner}/{repo}/git/matching-refs/tags/${key}-g`, '--jq', '.[].ref'],
    { encoding: 'utf8' },
  )
  const start = `refs/tags/${key}-g`
  const numbers = refs
    .trim()
    .split('\n')
    .filter((ref) => ref.startsWith(start))
    .map((ref) => ref.slice(start.length))
    .filter((id) => /^(0|[1-9]\d*)$/.test(id) && Number(id) <= generationLimit)
    .map(Number)
    .sort((a, b) => b - a)
  for (const generation of numbers) {
    const tag = `${key}-g${generation}`
    const assets = published(tag, exec)
    if (assets) yield { tag, assets, generation }
  }
}

export function nextGeneration(balance, requested, exec = execFileSync) {
  const latest = generations(snapshotKey(balance), exec).next().value
  if (latest) {
    fingerprint(latest.assets)
    fingerprint(latest.assets, 'endgame.json')
  }
  const generation = (latest?.generation ?? -1) + 1
  if (generation > generationLimit || (requested && requested !== generationLabel(generation))) {
    // A queued request can outlive publication. Only the latest verified
    // release needs a handoff, never an unknown or future label.
    if (latest && (!requested || requested === generationLabel(latest.generation)))
      return { ready: true, published: latest.generation }
    return { ready: true }
  }
  return { ready: false, generation }
}

// Look up exact tags first. A valid snapshot must remain discoverable even
// after hundreds of other releases. Only search recent tags for history.
function* candidates(key, exec) {
  yield* generations(key, exec)
  const list = exec('gh', ['api', 'repos/{owner}/{repo}/releases?per_page=100'], {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  })
  // Historical deployments can also include the old shuffled round 61.
  const archived = [sharedRounds, ...extensionDepths, 61]
  // The releases API can list an older snapshot before a later publication.
  const history = JSON.parse(list).sort(
    (a, b) => (Date.parse(b.published_at) || 0) - (Date.parse(a.published_at) || 0),
  )
  for (const { draft, tag_name: tag, assets } of history) {
    if (draft !== false || !tag.startsWith(prefix) || tag.startsWith(`${key}-`)) continue
    const archivedGeneration = /^[a-f0-9]{64}-g(0|[1-9]\d*)$/.exec(tag.slice(prefix.length))
    if (archivedGeneration && Number(archivedGeneration[1]) <= generationLimit)
      yield { tag, assets, generation: Number(archivedGeneration[1]) }
    const match = /^[a-f0-9]{64}-([1-9]\d*)$/.exec(tag.slice(prefix.length))
    const through = Number(match?.[1])
    if (archived.includes(through)) yield { tag, assets, through }
  }
}

export function restore(site, path, balance, exec = execFileSync) {
  const key = snapshotKey(balance)
  let failure
  for (const { tag, assets, through, generation } of candidates(key, exec)) {
    try {
      const expected = fingerprint(assets)
      if (generation !== undefined) fingerprint(assets, 'endgame.json')
      rmSync(path, { force: true })
      exec('gh', ['release', 'download', tag, '--pattern', asset, '--output', path])
      if (sha(readFileSync(path)) !== expected) throw new Error('Tournament snapshot digest mismatch.')
      restoreSnapshot(path, site, {
        through,
        generation,
        balance: tag.startsWith(`${key}-`) ? balance : undefined,
      })
      if (failure) return { status: 'fallback', tag }
      if (!tag.startsWith(`${key}-`)) return { status: 'previous', tag }
      return { status: generation < generationLimit ? 'extend' : 'current', tag }
    } catch (error) {
      // Retry an earlier complete snapshot, never a mixture of two releases.
      failure = error
      console.warn(`Cannot use ${tag}: ${error.message}`)
    }
  }
  if (failure) throw failure
  return { status: 'missing' }
}

if (import.meta.main) {
  const [command, site, checkpoint] = process.argv.slice(2)
  const balance = await balanceKey(db, rulesVersion(resolve(import.meta.dirname, '..')))
  const dir = mkdtempSync(join(tmpdir(), 'tournament-pages-'))
  const path = join(dir, asset)
  try {
    if (command === 'publish')
      console.log(await publish(site, path, balance, process.env.GITHUB_SHA, checkpoint))
    else if (command === 'restore') {
      const result = restore(site, path, balance)
      console.log(`status=${result.status}`)
      console.log(`snapshot=${result.tag ?? ''}`)
      if (['missing', 'previous', 'extend'].includes(result.status)) {
        const match = result.status === 'extend' && /-g(\d+)$/.exec(result.tag)
        console.log(`generation_label=${generationLabel(match ? Number(match[1]) + 1 : 0)}`)
      }
    } else throw new Error('Expected publish or restore.')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
