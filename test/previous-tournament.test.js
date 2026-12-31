import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { db } from '../qa/fight-fixture.js'
import { prepareReuse, previousCatalog } from '../scripts/previous-tournament.mjs'
import { extensionTag, releaseTags } from '../scripts/tournament-releases.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { balanceKey } from '../tournament-store.js'

const root = resolve(import.meta.dirname, '..')
const sha = 'a'.repeat(64)
const release = { name: 'shared-rounds.json', state: 'uploaded', size: 2, digest: `sha256:${sha}` }
const rules = rulesVersion(root)
const { tag, fallback } = releaseTags(await balanceKey(db, rules)).rounds
const last = structuredClone(db)
last.heroStats.kira.base.health++
const previous = releaseTags(await balanceKey(last, rules)).rounds

function reader(command, args) {
  assert.equal(command, 'git')
  if (args[0] === 'rev-list') return ''
  if (args[0] === 'diff') {
    assert.deepEqual(args.slice(1, 5), ['--quiet', 'HEAD^1', 'HEAD', '--'])
    for (const file of ['fight.js', 'tournament-engine.js', 'scripts/fight-worker.mjs', '.node-version'])
      assert.ok(args.includes(file))
    return
  }
  assert.equal(args[0], 'show')
  assert.match(args[1], /^HEAD\^1:data\/[a-z-]+\.json$/)
  return readFileSync(resolve(root, args[1].slice(7)))
}

function oldCatalog(command, args) {
  const data = reader(command, args)
  return args[1]?.endsWith(':data/hero-stats.json') ? JSON.stringify(last.heroStats) : data
}

function client(releases, git = oldCatalog) {
  return (program, args) => {
    if (program === 'git') return git(program, args)
    assert.equal(program, 'gh')
    if (args[0] === 'release') {
      assert.ok(releases.has(args[2]))
      writeFileSync(args.at(-1), '{}')
      return
    }
    const key = args.at(-1).split('/').at(-1)
    if (!releases.has(key))
      throw Object.assign(new Error('missing release'), { status: 1, stdout: 'HTTP/2 404 Not Found\n' })
    return `HTTP/2 200 OK\n\n${JSON.stringify({ tag_name: key, draft: false, assets: [releases.get(key)] })}`
  }
}

test('score source validates the prior catalogue and published asset, including the original combined tag', async () => {
  assert.deepEqual(previousCatalog(reader), db)
  for (const [key, current] of [
    [previous.tag, tag],
    [previous.fallback, fallback],
  ]) {
    let path
    const build = (catalogue) => (input, digest, output, source, extension) => {
      assert.equal(readFileSync(input, 'utf8'), '{}')
      assert.equal(digest, sha)
      assert.equal(output, 'cache')
      assert.deepEqual(source, catalogue)
      assert.equal(extension, undefined)
      path = input
      return 'cache digest'
    }
    assert.equal(
      await prepareReuse('cache', false, client(new Map([[key, release]])), build(last)),
      'cache digest',
    )
    assert.ok(!existsSync(path))
    assert.equal(
      await prepareReuse(
        'cache',
        true,
        client(new Map([[current, release]]), () => assert.fail()),
        build(db),
      ),
      'cache digest',
    )
  }
})

test('a later UI release finds round 100 via the prior balance and downloads only 90 and 100', async (t) => {
  const patch = 'e'.repeat(40)
  const downloads = []
  function git(command, args) {
    if (args[0] === 'rev-list') {
      assert.deepEqual(args.slice(1, 5), ['--first-parent', '--max-count=8', 'HEAD^1', '--'])
      assert.ok(args.includes('data/hero-stats.json'))
      return `${patch}\n`
    }
    if (args.some((arg) => arg.startsWith(patch)))
      return oldCatalog(
        command,
        args.map((arg) => arg.replace(patch, 'HEAD')),
      )
    return reader(command, args)
  }
  const digest = (depth) => String(depth).padStart(64, '0')
  const key = (depth) => (depth === 40 ? previous.tag : extensionTag(digest(depth - 10), depth))
  const files = new Map()
  for (let depth = 40; depth <= 100; depth += 10)
    files.set(key(depth), { ...release, digest: `sha256:${digest(depth)}` })
  const github = client(files, git)
  const exec = (command, args) => {
    if (args[0] === 'release') downloads.push(args[2])
    return github(command, args)
  }
  function build(input, expected, output, source, extension) {
    assert.equal(output, 'cache')
    assert.deepEqual(source, last)
    assert.equal(extension.through, 100)
    assert.equal(extension.parent, digest(90))
    assert.equal(expected, digest(100))
    assert.notEqual(input, extension.prior)
    assert.ok(existsSync(extension.prior) && existsSync(input))
    return 'verified'
  }
  const prepare = () => prepareReuse('cache', false, exec, build, 100)
  assert.equal(await prepare(), 'verified')
  assert.deepEqual(downloads.splice(0), [key(90), key(100)])
  t.mock.method(console, 'warn', () => {})
  files.delete(key(70))
  assert.equal(await prepare(), undefined)
  assert.deepEqual(downloads, [])
})

test('incompatible inputs fall back on main but cannot silently pass a required replay', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  const changed = () => {
    throw new Error('rules changed')
  }
  const never = () => assert.fail()
  assert.equal(await prepareReuse('cache', false, changed, never), undefined)
  for (const asset of [null, { ...release, digest: null }, release]) {
    const exec = client(
      new Map(
        asset
          ? [
              [tag, asset],
              [previous.tag, asset],
            ]
          : [],
      ),
    )
    assert.equal(await prepareReuse('cache', false, exec, changed), undefined)
    await assert.rejects(prepareReuse('cache', true, exec, changed), /source|digest|rules changed/)
  }
  assert.equal(warn.mock.calls.length, 4)
})
