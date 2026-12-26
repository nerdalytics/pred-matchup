import { strict as assert } from 'node:assert'
import test from 'node:test'
import catalog from '../data/scan-catalog.json' with { type: 'json' }
import items from '../data/items.json' with { type: 'json' }
import heroes from '../data/heroes.json' with { type: 'json' }
import eternals from '../data/eternals.json' with { type: 'json' }
import { scan, findRows, squareCandidates } from '../scan.js'
import { identify, identifySlot, unpack, pack, sampler } from '../signatures.js'

test('all catalog entries, including components and crests, have normalized scan signatures', () => {
  for (const [key, all] of Object.entries({ heroes, eternals, items })) {
    const pool = unpack(catalog[key])
    assert.deepEqual(pool.map((it) => it.id).sort(), all.map((it) => it.id).sort())
    for (const { data } of pool) {
      assert.equal(data.length, 12 * 12 * 3)
      assert.ok(Math.abs(Math.hypot(...data) - 1) < 1e-5)
    }
  }
})
function inventory(x, y) {
  return Array.from({ length: 7 }, (_, i) => ({ x: x + (i ? i * 22 + 4 : 0), y: y + i * 0.4, w: 20, h: 20 }))
}
test('recover a tilted inventory with two incomplete borders, never invent a row behind a popup', () => {
  const first = inventory(55, 20)
  const second = inventory(55, 100)
  const third = inventory(365, 70)
  const rows = findRows(
    [...second, ...first.filter((_, i) => ![1, 3].includes(i)), ...third, ...inventory(365, 38).slice(3)],
    560,
  )
  assert.deepEqual(
    rows.map((row) => row.side),
    [0, 0, 1],
  )
  assert.equal(rows[0].count, 5)
  assert.equal(rows[0].slots.length, 7)
  assert.ok(Math.abs(rows[0].slots[1].x - first[1].x) < 1)
  assert.equal(rows[1].slots[0].x, 55)
  assert.equal(rows[2].slots[0].x, 365)
  assert.ok(rows[0].level.y < rows[0].slots[0].y)
  assert.ok(rows[0].eternal.x < rows[0].slots[0].x)
  assert.deepEqual(
    findRows(
      [...first, ...second, ...Array.from({ length: 4 }, (_, i) => inventory(55, 180 + 55 * i)).flat()],
      560,
    ),
    [],
  )
})
function mockBoard() {
  const width = 512,
    height = 96
  const data = new Uint8ClampedArray(width * height * 4).fill(230)
  const read = () => ({ data })
  const board = { width, height, getContext: () => ({ getImageData: read }) }
  assert.deepEqual(scan(board, catalog), [])
  for (const { x, y } of inventory(60, 55)) {
    for (let j = 0; j < 20; j++) {
      const offset = 4 * ((Math.round(y) - 10 + j) * width + x - 10)
      data.fill(50, offset, offset + 20 * 4)
    }
  }
  return board
}
test('reject excessive input sizes and detect distinct square interiors across thresholds', () => {
  assert.deepEqual(squareCandidates({ width: 4000, height: 4000 }), [])
  assert.equal(squareCandidates(mockBoard()).length, 7)
})
test('separate a confident match from empty, tied and unrelated crops', () => {
  const pool = unpack(catalog.items)
  const patch = pool.find((it) => it.id === 'shortsword')
  const read = () => ({ data: patch.data, rms: 33 })
  const box = { x: 10, y: 15, w: 20, h: 20 }
  const same = identify(read, null, box, pool)
  assert.ok(same.accepted)
  assert.equal(same.id, patch.id)
  assert.equal(same.candidates.length, 3)
  const tiny = identifySlot(read, null, box, pool)
  assert.equal(tiny.id, patch.id)
  assert.equal(tiny.accepted, false)
  const small = { ...box, w: 32, h: 32 }
  assert.ok(identifySlot(read, null, small, pool).accepted)
  const close = [patch, { id: 'similar', data: patch.data.map((v) => v * 0.9) }]
  assert.equal(identifySlot(read, null, small, close).accepted, false)
  assert.equal(identifySlot(read, null, { ...box, w: 44, h: 44 }, close).accepted, true)
  assert.ok(identify(() => ({ rms: 8 }), null, box, pool).empty)
  const tied = identify(read, null, box, [patch, { ...patch, id: 'similar' }])
  assert.equal(tied.margin, 0)
  assert.equal(tied.accepted, false)
  assert.equal(identify(read, null, box, unpack(catalog.heroes)).accepted, false)
})
test('only a strong full-icon match for the same purchase can confirm an uncertain inset', () => {
  const pool = [
    { id: 'purchase', data: [1, 0] },
    { id: 'lookalike', data: [0, 1] },
  ]
  const uncertain = [0.72, 0.694]
  function compare(full, size = 44, inner = uncertain) {
    const box = { x: 100, y: 120, w: size, h: size }
    const read = (_, _box, zoom) => ({ data: zoom > 1.15 ? full : inner, rms: 28 })
    return identifySlot(read, null, box, pool)
  }
  const recovered = compare([1, 0])
  assert.equal(recovered.id, 'purchase')
  assert.equal(recovered.accepted, true)
  assert.equal(compare([0, 1]).accepted, false)
  assert.equal(compare([0.75, 0.66]).accepted, false)
  assert.equal(compare([1, 0], 24).accepted, false)
  assert.equal(compare([0, 1], 44, [1, 0]).id, 'purchase')
})

function mockSampler(t, pixelsAt) {
  let center
  const ctx = {
    fillRect() {},
    drawImage(_source, x, _y, width) {
      center = x + width / 2
    },
    getImageData: () => ({ data: pixelsAt(center) }),
  }
  const old = globalThis.document
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) }
  t.after(() => {
    if (old) globalThis.document = old
    else delete globalThis.document
  })
}
test('scan accepts a synthetic portrait and rejects a row without a reliable hero', (t) => {
  const pixels = new Uint8ClampedArray(12 * 12 * 4)
  mockSampler(t, () => pixels)
  const board = mockBoard()
  assert.deepEqual(scan(board, catalog), [])
  for (let i = 0; i < 12 * 12; i++) pixels[i * 4] = (i % 12) * 20
  const sample = sampler()(board, inventory(10, 55)[0])
  const reference = pack(sample)
  const variant = { ...catalog, heroes: { ...catalog.heroes, synthetic: reference } }
  const rows = scan(board, variant)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].hero.id, 'synthetic')
  assert.equal(rows[0].slots.length, 7)
  assert.equal(rows[0].inventoryComplete, false)
})

test('only clear items or dark framed blanks can establish a complete inventory', (t) => {
  const width = 720,
    height = 120
  const data = new Uint8ClampedArray(width * height * 4).fill(210)
  const board = { width, height, getContext: () => ({ getImageData: () => ({ data }) }) }
  function fill(x, y, w, h, light) {
    for (let j = 0; j < h; j++) {
      const start = 4 * (width * (y + j) + x)
      data.fill(light, start, start + w * 4)
    }
  }
  // Crest and six slots. Vary the last slot while leaving the others intact.
  for (let i = 0; i < 7; i++) fill(i ? 90 + 44 * i : 80, 60, 40, 40, 24)
  const marked = new Uint8ClampedArray(12 * 12 * 4)
  const blank = new Uint8ClampedArray(marked.length)
  for (let i = 0; i < 12 * 12; i++) marked[i * 4] = (i % 12) * 20
  let last = blank
  mockSampler(t, (x) => (x > 350 ? last : marked))
  const synthetic = pack(sampler()(board, inventory(10, 55)[0]))
  const refs = {
    ...catalog,
    heroes: { ...catalog.heroes, synthetic },
    items: { ...catalog.items, synthetic },
  }
  const read = () => scan(board, refs)[0]
  assert.equal(read().inventoryComplete, true)
  last = marked
  assert.equal(read().inventoryComplete, true)
  refs.items.lookalike = synthetic
  assert.equal(read().inventoryComplete, false)
  delete refs.items.lookalike
  last = blank
  // Low texture alone cannot prove a sale. Check a dim border, bright
  // overlay, then a tooltip large enough to erase the square completely.
  fill(354, 60, 40, 40, 52)
  fill(354, 57, 40, 3, 75)
  assert.equal(read().inventoryComplete, false)
  fill(354, 57, 40, 3, 210)
  fill(354, 60, 40, 40, 90)
  assert.equal(read().inventoryComplete, false)
  fill(352, 40, 96, 80, 15)
  const covered = read()
  assert.equal(covered.count, 6)
  assert.equal(covered.slots[6].empty, true)
  assert.equal(covered.inventoryComplete, false)
  fill(352, 40, 96, 80, 210)
  fill(354, 60, 40, 40, 24)
  assert.equal(read().inventoryComplete, true)
  board.height = 100
  assert.equal(read().inventoryComplete, false)
})
