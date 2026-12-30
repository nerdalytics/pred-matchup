import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { extensionTag, nextGeneration } from '../scripts/publish-extensions.mjs'

test('extension lookup follows exact parent bytes and stops at the first unpublished generation', (t) => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'pred-publish-'))
  t.after(() => dir.remove())
  const base = join(dir.path, 'original.json')
  const tag = (text, through) => extensionTag(hash('sha256', text), through)
  const first = tag('base', 50)
  const second = tag('extension', 60)
  const releases = new Map()
  const exec = (cmd, args) => {
    assert.equal(cmd, 'gh')
    if (args[0] === 'release') {
      assert.equal(args[1], 'download')
      const release = releases.get(args[2])
      assert.ok(release)
      writeFileSync(args.at(-1), release)
      return
    }
    const key = args.at(-1).split('/').at(-1)
    if (!releases.has(key))
      throw Object.assign(new Error('not found'), { status: 1, stdout: 'HTTP/2.0 404 Not Found\n' })
    return (
      'HTTP/2.0 200 OK\n\n' +
      JSON.stringify({
        tag_name: key,
        draft: false,
        assets: [{ name: 'shared-rounds.json', state: 'uploaded', size: releases.get(key).length }],
      })
    )
  }
  const plan = () => nextGeneration(base, dir.path, exec, 60)
  writeFileSync(base, 'base')
  assert.deepEqual(plan(), { prior: base, through: 50, files: [] })
  releases.set(second, 'final')
  assert.equal(plan().through, 50)
  releases.set(first, 'extension')
  const finished = plan()
  assert.equal(finished.through, undefined)
  assert.deepEqual(
    finished.files.map((f) => f.through),
    [50, 60],
  )
  assert.equal(finished.files[0].prior, base)
  assert.equal(finished.files[1].prior, finished.files[0].path)
  assert.equal(finished.prior, finished.files[1].path)
  releases.set(first, 'other')
  assert.equal(plan().through, 60)
  writeFileSync(base, 'new base')
  assert.equal(plan().through, 50)
  assert.throws(() => extensionTag('not a digest', 50))
  assert.throws(() => tag('base', 41))
})
