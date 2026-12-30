import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { db } from '../qa/fight-fixture.js'
import { prepareReuse, previousCatalog } from '../scripts/previous-tournament.mjs'
import { releaseTags } from '../scripts/tournament-releases.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { balanceKey } from '../tournament-store.js'

const root = resolve(import.meta.dirname, '..')
const sha = 'a'.repeat(64)
const release = { name: 'shared-rounds.json', state: 'uploaded', size: 2, digest: `sha256:${sha}` }
const { tag, fallback } = releaseTags(await balanceKey(db, rulesVersion(root))).rounds

function reader(command, args) {
  assert.equal(command, 'git')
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

function client(releases, git = reader) {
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
  for (const key of [tag, fallback].filter(Boolean)) {
    let path
    const build = (input, digest, output, source) => {
      assert.equal(readFileSync(input, 'utf8'), '{}')
      assert.equal(digest, sha)
      assert.equal(output, 'cache')
      assert.deepEqual(source, db)
      path = input
      return 'cache digest'
    }
    assert.equal(await prepareReuse('cache', false, client(new Map([[key, release]])), build), 'cache digest')
    assert.ok(!existsSync(path))
    assert.equal(
      await prepareReuse(
        'cache',
        true,
        client(new Map([[key, release]]), () => assert.fail()),
        build,
      ),
      'cache digest',
    )
  }
})

test('incompatible inputs fall back on main but cannot silently pass a required replay', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  const changed = () => {
    throw new Error('rules changed')
  }
  const never = () => assert.fail()
  assert.equal(await prepareReuse('cache', false, changed, never), undefined)
  for (const entries of [[], [[tag, { ...release, digest: null }]], [[tag, release]]]) {
    const exec = client(new Map(entries))
    assert.equal(await prepareReuse('cache', false, exec, changed), undefined)
    await assert.rejects(prepareReuse('cache', true, exec, changed), /source|digest|rules changed/)
  }
  assert.equal(warn.mock.calls.length, 4)
})
