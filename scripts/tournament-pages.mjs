// One prebuilt snapshot per format, simulation, search settings and depth.
// Ordinary page deployments only copy data. They never construct fighters.
import { execFileSync } from 'node:child_process'
import { hash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { db } from '../qa/fight-fixture.js'
import { extensionDepths, sharedRounds } from '../tournament-depths.js'
import { balanceKey } from '../tournament-store.js'
import { supportsExtension } from './extend-rounds.mjs'
import { targetRounds } from './publish-extensions.mjs'
import { published, releaseTags, requireAsset } from './tournament-releases.mjs'
import { packSnapshot, restoreSnapshot, snapshotVersion } from './tournament-snapshot.mjs'
import { rulesVersion } from './tournament-version.mjs'

const prefix = `tournament-pages-v${snapshotVersion}-`
const asset = 'tournament-pages.json.gz'
const sha = (bytes) => hash('sha256', bytes)

export function snapshotKey(balance) {
  const { rounds, rankings } = releaseTags(balance)
  return prefix + sha(JSON.stringify([rounds.tag, rankings.tag]))
}

function fingerprint(assets) {
  requireAsset(assets, asset)
  const { digest } = assets.find(({ name }) => name === asset)
  if (!/^sha256:[a-f0-9]{64}$/.test(digest)) throw new Error('Missing tournament snapshot digest.')
  return digest.slice(7)
}

export function publish(site, path, balance, commit, exec = execFileSync) {
  const info = packSnapshot(site, path)
  if (!depths().includes(info.through)) throw new Error('Unsupported tournament publication depth.')
  if (info.balance !== balance || !/^[0-9a-f]{40}$/.test(commit))
    throw new Error('Cannot publish a snapshot from another balance or commit.')
  const tag = `${snapshotKey(balance)}-${info.through}`
  const existing = published(tag, exec)
  if (!existing) {
    exec('gh', [
      'release',
      'create',
      tag,
      path,
      '--target',
      commit,
      '--prerelease',
      '--latest=false',
      '--title',
      `Tournament Pages snapshot · ${info.through} rounds · ${commit.slice(0, 12)}`,
      '--notes',
      'Verified rankings, checkpoints and historical standings for the website.',
    ])
  }
  const assets = existing ?? published(tag, exec)
  if (!assets || fingerprint(assets) !== sha(readFileSync(path)))
    throw new Error('Published tournament snapshot differs from the verified site.')
  return tag
}

function depths() {
  const values = [sharedRounds]
  for (const depth of extensionDepths) {
    if (depth > targetRounds || !supportsExtension(db.heroes.size, depth)) break
    values.push(depth)
  }
  return values.reverse()
}

// Look up exact tags first. A valid snapshot must remain discoverable even
// after hundreds of other releases. Only search recent tags for history.
function* candidates(key, exec) {
  for (const through of depths()) {
    const tag = `${key}-${through}`
    const assets = published(tag, exec)
    if (assets) yield { tag, assets, through }
  }
  const list = exec('gh', ['api', 'repos/{owner}/{repo}/releases?per_page=100'], {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  })
  // Historical deployments can also include the old shuffled round 61.
  const archived = [sharedRounds, ...extensionDepths, 61]
  for (const { draft, tag_name: tag, assets } of JSON.parse(list)) {
    if (draft !== false || !tag.startsWith(prefix) || tag.startsWith(`${key}-`)) continue
    const match = /^[a-f0-9]{64}-([1-9]\d*)$/.exec(tag.slice(prefix.length))
    const through = Number(match?.[1])
    if (archived.includes(through)) yield { tag, assets, through }
  }
}

export function restore(site, path, balance, exec = execFileSync) {
  const key = snapshotKey(balance)
  let failure
  for (const { tag, assets, through } of candidates(key, exec)) {
    try {
      const expected = fingerprint(assets)
      rmSync(path, { force: true })
      exec('gh', ['release', 'download', tag, '--pattern', asset, '--output', path])
      if (sha(readFileSync(path)) !== expected) throw new Error('Tournament snapshot digest mismatch.')
      const info = restoreSnapshot(path, site, {
        through,
        balance: tag.startsWith(`${key}-`) ? balance : undefined,
      })
      if (failure) return { status: 'fallback', tag }
      if (!tag.startsWith(`${key}-`)) return { status: 'previous', tag }
      return { status: info.through < depths()[0] ? 'extend' : 'current', tag }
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
  const [command, site] = process.argv.slice(2)
  const balance = await balanceKey(db, rulesVersion(resolve(import.meta.dirname, '..')))
  const dir = mkdtempSync(join(tmpdir(), 'tournament-pages-'))
  const path = join(dir, asset)
  try {
    if (command === 'publish') console.log(publish(site, path, balance, process.env.GITHUB_SHA))
    else if (command === 'ready') {
      const tag = `${snapshotKey(balance)}-${depths()[0]}`
      const assets = published(tag)
      if (assets) fingerprint(assets)
      console.log(`ready=${Boolean(assets)}`)
    } else if (command === 'restore') {
      const result = restore(site, path, balance)
      console.log(`status=${result.status}`)
      console.log(`snapshot=${result.tag ?? ''}`)
    } else throw new Error('Expected ready, publish or restore.')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
