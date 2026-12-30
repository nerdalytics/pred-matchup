import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { extensionTag, nextGeneration, planGeneration } from '../scripts/publish-extensions.mjs'

function fixture(t) {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'pred-publish-'))
  t.after(() => dir.remove())
  const base = join(dir.path, 'original.json')
  const tag = (text, through) => extensionTag(hash('sha256', text), through)
  const first = tag('base', 50)
  const second = tag('extension', 60)
  const releases = new Map()
  const digests = new Map()
  const downloads = []
  const exec = (cmd, args) => {
    assert.equal(cmd, 'gh')
    if (args[0] === 'release') {
      assert.equal(args[1], 'download')
      downloads.push(args[2])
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
        assets: [
          {
            name: 'shared-rounds.json',
            state: 'uploaded',
            size: releases.get(key).length,
            digest: digests.get(key),
          },
        ],
      })
    )
  }
  return { dir, base, tag, first, second, releases, digests, downloads, exec }
}

test('extension lookup follows exact parent bytes and stops at the first unpublished generation', (t) => {
  const { dir, base, tag, first, second, releases, exec } = fixture(t)
  const plan = () => nextGeneration(base, dir.path, exec, 57, 60)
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

test('planning downloads only a missing generation’s parent and checks its digest', (t) => {
  const { dir, first, second, releases, digests, downloads, exec } = fixture(t)
  const plan = (heroes = 57) => planGeneration('base-tag', dir.path, exec, heroes, 60)
  assert.throws(() => plan(), /Missing tournament base/)
  for (const [key, text] of [
    ['base-tag', 'base'],
    [first, 'extension'],
    [second, 'final'],
  ]) {
    releases.set(key, text)
    digests.set(key, `sha256:${hash('sha256', text)}`)
  }
  assert.deepEqual(plan(), {})
  assert.deepEqual(downloads, [])
  releases.delete(second)
  assert.deepEqual(plan(79), {})
  assert.deepEqual(downloads, [])
  assert.equal(plan(78).through, 60)
  assert.deepEqual(downloads.splice(0), [first])
  releases.set(first, 'changed')
  assert.throws(() => plan(), /digest mismatch/)
  downloads.length = 0
  digests.clear()
  assert.equal(plan().through, 60)
  assert.deepEqual(downloads, ['base-tag', first])
})

test('staging stops before the next ten rounds would exceed the phone budget', (t) => {
  const { dir, base, first, second, releases, downloads, exec } = fixture(t)
  writeFileSync(base, 'base')
  releases.set(first, 'extension')
  releases.set(second, 'final')
  assert.equal(nextGeneration(base, dir.path, exec, 79, 60).files.length, 1)
  assert.equal(nextGeneration(base, dir.path, exec, 95, 60).files.length, 0)
  assert.deepEqual(downloads, [first])
})

test('rounds 70 and 80 require the exact matching parents and skip the old shuffled round 61', (t) => {
  const { dir, base, tag, first, second, releases, exec } = fixture(t)
  writeFileSync(base, 'base')
  releases.set(first, 'extension')
  releases.set(second, 'sixty')
  const after = (heroes) => nextGeneration(base, dir.path, exec, heroes)
  assert.throws(() => tag('sixty', 61))
  releases.set(`tournament-extension-v1-61-${hash('sha256', 'sixty')}`, 'sixty-one')
  assert.equal(after(57).through, 70)
  assert.equal(after(68).through, undefined)
  assert.equal(after(68).files.at(-1).through, 60)
  releases.set(tag('sixty', 70), 'seventy')
  assert.equal(after(57).through, 80)
  assert.equal(after(60).files.at(-1).through, 70)
  assert.equal(after(60).through, undefined)
  releases.set(tag('seventy', 80), 'eighty')
  const loaded = after(57)
  assert.deepEqual(
    loaded.files.map((f) => f.through),
    [50, 60, 70, 80],
  )
  assert.equal(loaded.files[2].prior, loaded.files[1].path)
  assert.equal(loaded.files[3].prior, loaded.files[2].path)
  assert.equal(loaded.through, undefined)
  releases.set(second, 'other')
  assert.equal(after(57).through, 70)
  assert.throws(() => tag('eighty', 90))
})
