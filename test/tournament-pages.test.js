import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { restore, selectSnapshot, snapshotKey } from '../scripts/tournament-pages.mjs'

const balance = '9'.repeat(64)
const key = snapshotKey(balance)
const prior = snapshotKey('1'.repeat(64))
const earlier = { tag_name: `${prior}-60`, draft: false }
const base = { tag_name: `${key}-40`, draft: false }
const extended = { tag_name: `${key}-50`, draft: false }
const draft = { tag_name: `${key}-60`, draft: true }
const incompatible = { tag_name: `${key.replace('v1-', 'v2-')}-60`, draft: false }

test('Pages selects the deepest verified current snapshot, then a readable previous balance', () => {
  assert.notEqual(prior, key)
  assert.equal(selectSnapshot([draft, incompatible, earlier, base, extended], key), extended)
  assert.equal(selectSnapshot([earlier, base], key), base)
  assert.equal(selectSnapshot([draft, incompatible, earlier], key), earlier)
  assert.equal(selectSnapshot([draft, incompatible], key), undefined)
  assert.deepEqual(
    restore('', '', balance, () => '[]'),
    { status: 'missing' },
  )
})

test('a tampered or incomplete snapshot never replaces the page indexes', (t) => {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'pred-pages-'))
  t.after(() => temp.remove())
  const path = join(temp.path, 'tournament-pages.json.gz')
  const assets = [{ name: 'tournament-pages.json.gz', size: 4, state: 'uploaded' }]
  function exec(cmd, args) {
    assert.equal(cmd, 'gh')
    if (args[0] === 'api') return JSON.stringify([{ ...base, assets }])
    assert.equal(args[2], base.tag_name)
    writeFileSync(path, 'oops')
  }
  const attempt = () => restore(temp.path, path, balance, exec)
  assert.throws(attempt, /Missing tournament snapshot digest/)
  assets[0].digest = `sha256:${balance}`
  assert.throws(attempt, /digest mismatch/)
})
