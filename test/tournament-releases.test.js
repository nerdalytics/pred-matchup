import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { lookup, releaseTags, requireAsset, retain } from '../scripts/tournament-releases.mjs'
import { maxBytes } from '../tournament-results.js'

// Freeze both identities so changing the production defaults can't accidentally
// move the fallback to a tag that never held the 40-round checkpoint.
const balance = 'b11dff693be23b134a29363b17e7db970e25017e65cc9febe22bf6bb2549705f'
const legacy = 'tournament-v1-1884e2eff58a10e2df9fb7ebaef8971bfec334843c525438ed5e64b9650e21f0'
const original = { hero: 'all', role: 'auto', goal: 'all', opponent: '', generations: 3, seconds: 20 }
const tags = releaseTags(balance, original, 40, 20)
const rankings = { name: 'tournament-results.json', state: 'uploaded', size: 2 }
const rounds = { name: 'shared-rounds.json', state: 'uploaded', size: 2 }
const combined = { [legacy]: [rankings, rounds] }
const sha = '1'.repeat(40)

test('full shared releases can carry 200 rounds without widening ranking file imports', () => {
  const size = 4 * Math.ceil(63_840_000 / 3) + 4_000_000
  requireAsset([{ ...rounds, size }], rounds.name)
  assert.throws(() => requireAsset([{ ...rankings, size }], rankings.name), /invalid tournament asset/)
  assert.throws(
    () => requireAsset([{ ...rounds, size: 128 * 1024 * 1024 + 1 }], rounds.name),
    /invalid tournament asset/,
  )
})

function apiError(stdout) {
  return Object.assign(new Error('gh api failed'), { status: 1, stdout })
}

function github(releases, changes = []) {
  return (program, args) => {
    if (program === 'git') {
      assert.deepEqual(args, ['diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD', '--'])
      return `${changes.join('\0')}\0`
    }
    assert.equal(program, 'gh')
    const tag = args.at(-1).split('/').at(-1)
    assert.deepEqual(args, ['api', '--include', `repos/{owner}/{repo}/releases/tags/${tag}`])
    const assets = releases[tag]
    if (!assets) throw apiError('HTTP/2.0 404 Not Found\nContent-Type: application/json\r\n\r\n{}')
    const json = JSON.stringify({ tag_name: tag, draft: false, assets })
    return `HTTP/2.0 200 OK\nContent-Type: application/json\r\n\r\n${json}`
  }
}

test('split keys reuse unchanged parts of the original combined release', () => {
  assert.deepEqual(lookup(tags, false, github(combined)), {
    rankings_tag: legacy,
    rankings_mode: 'reuse',
    rounds_tag: legacy,
    rounds_mode: 'reuse',
  })
  const deeper = releaseTags(balance, original, 50, 20)
  assert.deepEqual(deeper.rankings, tags.rankings)
  assert.notEqual(deeper.rounds.tag, tags.rounds.tag)
  assert.deepEqual(lookup(deeper, false, github(combined)), {
    rankings_tag: legacy,
    rankings_mode: 'reuse',
    rounds_tag: deeper.rounds.tag,
    rounds_mode: 'generate',
  })
  const longer = releaseTags(balance, original, 40, 30)
  assert.deepEqual(longer.rankings, tags.rankings)
  assert.notEqual(longer.rounds.tag, tags.rounds.tag)
  assert.equal(longer.rounds.fallback, undefined)
  const search = releaseTags(balance, { ...original, generations: 4 }, 40, 20)
  assert.deepEqual(search.rounds, tags.rounds)
  assert.notEqual(search.rankings.tag, tags.rankings.tag)
  assert.deepEqual(lookup(search, false, github(combined)), {
    rankings_tag: search.rankings.tag,
    rankings_mode: 'generate',
    rounds_tag: legacy,
    rounds_mode: 'reuse',
  })
  const changed = releaseTags('other', original, 40, 20)
  for (const part of ['rounds', 'rankings']) {
    assert.notEqual(changed[part].tag, tags[part].tag)
    assert.notEqual(changed[part].fallback, legacy)
  }
})

test('push prefers each split release, then the combined release, and generates only missing exports', () => {
  const split = { [tags.rankings.tag]: [rankings] }
  assert.deepEqual(lookup(tags, false, github({ ...combined, ...split })), {
    rankings_tag: tags.rankings.tag,
    rankings_mode: 'reuse',
    rounds_tag: legacy,
    rounds_mode: 'reuse',
  })
  assert.deepEqual(lookup(tags, false, github(split)), {
    rankings_tag: tags.rankings.tag,
    rankings_mode: 'reuse',
    rounds_tag: tags.rounds.tag,
    rounds_mode: 'generate',
  })
})

test('PRs compare only the affected generator when matching published bytes exist', () => {
  const partition = 'scripts/partition-tournament.mjs'
  for (const file of ['scripts/shared-rounds.mjs', 'tournament-ranges.js']) {
    const result = lookup(tags, true, github(combined, [file]))
    assert.equal(result.rounds_mode, 'compare')
    assert.equal(result.rounds_tag, legacy)
    assert.equal(result.rankings_mode, 'skip')
  }
  const split = { [tags.rankings.tag]: [rankings] }
  const result = lookup(tags, true, github(split, [partition, 'tournament-ranges.js']))
  assert.equal(result.rankings_mode, 'compare')
  assert.equal(result.rankings_tag, tags.rankings.tag)
  assert.equal(result.rounds_mode, 'skip')
  const cache = 'scripts/tournament-reuse.mjs'
  const proof = lookup(tags, true, github(combined, [cache]))
  assert.equal(proof.prove_reuse, 'true')
  assert.equal(proof.rounds_mode, 'compare')
  assert.equal(proof.rankings_mode, 'skip')
  const fresh = lookup(tags, true, github(combined, [cache, 'scripts/shared-rounds.mjs']))
  assert.equal(fresh.prove_reuse, undefined)
  assert.equal(fresh.rounds_mode, 'compare')
  const ui = lookup(tags, true, (program, args) => {
    assert.equal(program, 'git')
    return github({}, ['tournament-view.js'])(program, args)
  })
  assert.equal(ui.rankings_mode, 'skip')
  assert.equal(ui.rounds_mode, 'skip')
})

test('lookup fails closed on API errors, malformed metadata, and corrupt releases', () => {
  for (const stdout of [
    'HTTP/2.0 403 Forbidden\n\n404',
    'HTTP/1.1 503 Unavailable',
    'gh: Not Found (HTTP 404)',
  ])
    assert.throws(
      () =>
        lookup(tags, false, () => {
          throw apiError(stdout)
        }),
      /gh api failed/,
    )
  assert.throws(() => lookup(tags, false, () => 'HTTP/2.0 304 Not Modified\n\n{}'), /Invalid release/)
  assert.throws(() => lookup(tags, false, () => 'HTTP/2.0 200 OK\n\n{}'), /Invalid release/)
  for (const assets of [
    [],
    [rounds],
    [rankings, rankings],
    [{ ...rankings, state: 'starter' }],
    [{ ...rankings, size: 0 }],
    [{ ...rankings, size: maxBytes + 1 }],
  ])
    assert.throws(
      () => lookup(tags, false, github({ ...combined, [tags.rankings.tag]: assets })),
      /invalid tournament asset/,
    )
})

test('retention creates a single prerelease and checks existing bytes without overwriting', (t) => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'tournament-'))
  t.after(() => dir.remove())
  const path = join(dir.path, rounds.name)
  const { tag } = tags.rounds
  const releases = {}
  let prior = Buffer.from('{}')
  let created = 0
  let compared = 0
  const exec = (program, args) => {
    if (args[0] === 'api') return github(releases)(program, args)
    assert.equal(program, 'gh')
    if (args[1] === 'create') {
      assert.deepEqual(args.slice(0, 8), [
        'release',
        'create',
        tag,
        path,
        '--target',
        sha,
        '--prerelease',
        '--latest=false',
      ])
      releases[tag] = [rounds]
      created++
      return
    }
    assert.deepEqual(args, ['release', 'download', tag, '--pattern', rounds.name, '--output', '-'])
    compared++
    return prior
  }
  writeFileSync(path, prior)
  retain({ rounds: { tag } }, tag, path, sha, exec)
  retain(tags, tag, path, sha, exec)
  prior = Buffer.from('[]')
  assert.throws(() => retain(tags, tag, path, sha, exec), /Different results/)
  assert.equal(created, 1)
  assert.equal(compared, 2)
  for (const invalid of [legacy, tags.rankings.tag, 'other'])
    assert.throws(() => retain(tags, invalid, path, sha, exec), /current split/)
  assert.throws(() => retain(tags, tag, path, 'HEAD', exec), /current split/)
  writeFileSync(path, '')
  assert.throws(() => retain(tags, tag, path, sha, exec), /Invalid tournament export/)
})

test('racing publishers must agree byte for byte and creation failures propagate', (t) => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'tournament-'))
  t.after(() => dir.remove())
  const path = join(dir.path, rankings.name)
  writeFileSync(path, '{}')
  const { tag } = tags.rankings
  function race(previous) {
    const releases = {}
    retain(tags, tag, path, sha, (program, args) => {
      if (args[0] === 'api') return github(releases)(program, args)
      if (args[1] === 'create') {
        if (previous) releases[tag] = [rankings]
        throw new Error('creation failed')
      }
      assert.equal(args[1], 'download')
      return Buffer.from(previous)
    })
  }
  race('{}')
  assert.throws(() => race('[]'), /Different results/)
  assert.throws(() => race(), /creation failed/)
})
