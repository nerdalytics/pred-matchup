import { strict as assert } from 'node:assert'
import test from 'node:test'
import { findBuildStrip, scanBuild } from '../build-scan.js'
import catalog from '../data/scan-catalog.json' with { type: 'json' }

function row(top, slope = 0) {
  return Array.from({ length: 6 }, (_, i) => ({ x: 100 + i * 48, y: top + i * slope, w: 42, h: 42 }))
}

test('prefer the tilted final build to more complete alternatives and interpolate missing borders', () => {
  const top = row(90, -2)
  const result = findBuildStrip([...row(186, -2), top[5], top[0], top[2]])
  assert.deepEqual(
    result.slots.map(({ x, y }) => [x, y]),
    top.map(({ x, y }) => [x, y]),
  )
  assert.equal(result.rect.width, 288)
  assert.ok(result.rect.height > result.slots[0].h)
})

test('reject scoreboards and ambiguous fragments above a possible alternative row', () => {
  const top = row(90)
  assert.equal(findBuildStrip([...top, { ...top[0], x: 42 }]), null)
  assert.equal(findBuildStrip([...top, { ...top[5], x: 388 }]), null)
  assert.equal(findBuildStrip(top.slice(1)), null)
  assert.equal(findBuildStrip([...row(186), ...top.slice(0, 2)]), null)
})

// Generate 12 × 12 samples from the atlas so tests need no personal photos.
function pixels(id) {
  const rgba = new Uint8ClampedArray(12 * 12 * 4)
  if (!id) return rgba
  const rgb = atob(catalog.items[id])
  for (let i = 0; i < rgb.length; i++)
    rgba[Math.floor(i / 3) * 4 + (i % 3)] = 128 + ((rgb.charCodeAt(i) << 24) >> 24)
  return rgba
}

test('recognize a final build, allow manual row selection and leave uncertain slots for review', async (t) => {
  const width = 600,
    height = 320
  const data = new Uint8ClampedArray(width * height * 4).fill(225)
  const canvas = { width, height, getContext: () => ({ getImageData: () => ({ data }) }) }
  const rect = { x: 76, y: 162, width: 288, height: 48 }
  assert.equal(await scanBuild(canvas), null)
  assert.equal(await scanBuild(canvas, { ...rect, width: -1 }), null)
  assert.equal(await scanBuild(canvas, { ...rect, y: NaN }), null)
  assert.equal(await scanBuild(canvas, { ...rect, x: width - 1 }), null)

  for (const { x, y } of [...row(90), ...row(186)]) {
    for (let j = y - 21; j < y + 21; j++) {
      const start = 4 * (j * width + x - 21)
      data.fill(45, start, start + 42 * 4)
    }
  }
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, './data/scan-catalog.json')
    return { ok: ++requests > 1, json: async () => structuredClone(catalog) }
  })
  const ids = ['solaris', 'ashbringer', 'imperator', 'demolisher', 'alternator', 'mesmer']
  let found
  const ctx = {
    fillRect() {},
    drawImage(_source, x, y, w, h) {
      found = y + h / 2 < 140 ? ids[Math.round((x + w / 2 - 100) / 48)] : 'mutilator'
    },
    getImageData: () => ({ data: pixels(found) }),
  }
  const old = globalThis.document
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) }
  t.after(() => {
    if (old) globalThis.document = old
    else delete globalThis.document
  })
  await assert.rejects(scanBuild(canvas), /Icon catalog unavailable/)
  const result = await scanBuild(canvas)
  assert.deepEqual(
    result.slots.map((slot) => slot.id),
    ids,
  )
  assert.ok(result.slots.every((slot) => slot.accepted && slot.candidates.length === 3))
  const alternate = await scanBuild(canvas, rect)
  assert.ok(alternate.slots.every((slot) => slot.id === 'mutilator' && slot.y === 186))
  ids.length = 2
  assert.equal(await scanBuild(canvas), null)
  data.fill(225)
  const manual = await scanBuild(canvas, { ...rect, y: 66 })
  assert.equal(manual.slots.length, 6)
  assert.equal(manual.slots[1].id, ids[1])
  assert.ok(manual.slots.slice(2).every((slot) => !slot.id && !slot.accepted))
  assert.equal(requests, 2)
})
