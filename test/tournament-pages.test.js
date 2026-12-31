import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { restore, snapshotKey } from '../scripts/tournament-pages.mjs'

const balance = '9'.repeat(64)
const key = snapshotKey(balance)
const base = { tag_name: `${key}-g0`, draft: false }

function missing() {
  throw Object.assign(new Error('Not found'), { status: 1, stdout: 'HTTP/2 404 Not Found\n' })
}

test('look up current releases by exact key and ignore incompatible archive versions and drafts', () => {
  const prior = snapshotKey('1'.repeat(64))
  assert.notEqual(prior, key)
  const tags = []
  const exec = (cmd, args) => {
    assert.equal(cmd, 'gh')
    if (args[1] === '--paginate') return [0, 2, 199, 200].map((n) => `refs/tags/${key}-g${n}`).join('\n')
    if (args[1] === '--include') {
      tags.push(args.at(-1).split('/').at(-1))
      missing()
    }
    return JSON.stringify([
      { tag_name: `${prior}-50`, draft: true },
      { tag_name: `${prior.replace('v1-', 'v2-')}-50`, draft: false },
      { tag_name: `${prior}-40/unexpected`, draft: false },
      { tag_name: `${prior}-0100`, draft: false },
      { tag_name: `${prior}-100-extra`, draft: false },
      { tag_name: `${prior}-210`, draft: false },
    ])
  }
  assert.deepEqual(restore('', '', balance, exec), { status: 'missing' })
  assert.deepEqual(
    tags,
    [200, 199, 2, 0].map((n) => `${key}-g${n}`),
  )
})

test('a tampered or incomplete snapshot never replaces the page indexes', (t) => {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'pred-pages-'))
  t.after(() => temp.remove())
  const path = join(temp.path, 'tournament-pages.json.gz')
  const assets = [
    { name: 'tournament-pages.json.gz', size: 4, state: 'uploaded' },
    { name: 'endgame.json', state: 'uploaded', size: 4, digest: `sha256:${balance}` },
  ]
  function exec(cmd, args) {
    assert.equal(cmd, 'gh')
    if (args[1] === '--paginate') return `refs/tags/${base.tag_name}`
    if (args[1] === '--include') {
      if (!args.at(-1).endsWith(base.tag_name)) missing()
      return `HTTP/2 200 OK\n\n${JSON.stringify({ ...base, assets })}`
    }
    if (args[0] === 'api') return '[]'
    assert.equal(args[2], base.tag_name)
    writeFileSync(path, 'oops')
  }
  const attempt = () => restore(temp.path, path, balance, exec)
  assert.throws(attempt, /Missing tournament snapshot digest/)
  assets[0].digest = `sha256:${balance}`
  assert.throws(attempt, /digest mismatch/)
})
