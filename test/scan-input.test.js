import assert from 'node:assert/strict'
import test from 'node:test'
import { highlighted, scanLanes, scanOptions, selection } from '../scan-input.js'

function row(i, side = 0) {
  return { side, slots: [{ x: 25, y: 30 + 56 * i, h: 20 }, { x: 170 }] }
}

test('photo lanes require an intact team and align hidden rows by height', () => {
  const anchors = [0, 1, 2, 3, 4].map((i) => row(i))
  const enemies = [row(0.13, 1), row(2.5, 1), row(4.05, 1)]
  assert.deepEqual(scanLanes([...anchors, ...enemies]), [
    'Offlane',
    'Jungle',
    'Midlane',
    'Support',
    'Carry',
    'Offlane',
    '',
    'Carry',
  ])
  assert.ok(scanLanes([...anchors.slice(1), ...enemies]).every((role) => !role))
  anchors[2] = row(1.2)
  assert.ok(scanLanes(anchors).every((role) => !role))
})

test('only a wide green border marks a player, never a single green icon or an enemy', () => {
  const screen = (count) => ({
    getContext: () => ({
      getImageData: (_x, _y, w, h) => {
        const data = new Uint8ClampedArray(w * h * 4)
        for (let i = 0; i < count; i++) data[4 * (i + w) + 1] = 220
        return { data }
      },
    }),
  })
  assert.equal(highlighted(screen(34), row(0)), false)
  assert.equal(highlighted(screen(120), row(0)), true)
  assert.equal(highlighted(screen(120), row(3, 1)), false)
})

test('review discards components and only transfers checked rows and fields', () => {
  const db = {
    items: new Map([
      ['crest', { tier: 'crest', id: 'crest', name: 'Crest' }],
      ['small', { id: 'small' }],
      ['large', { id: 'large' }],
    ]),
    recipes: { small: { tier: 1 }, large: { tier: 3 } },
    eternals: new Map([['krix', { id: 'krix', name: 'Krix' }]]),
  }
  const found = {
    hero: { id: 'riktor', accepted: true },
    side: 1,
    eternal: { id: 'krix', accepted: true },
    slots: [
      { id: 'crest', accepted: true },
      { id: 'small', accepted: true },
      { id: 'large', accepted: false },
      {},
    ],
  }
  const review = scanOptions(db, found, 'Offlane', 12)
  assert.deepEqual(
    review.fields.map((f) => f.id),
    ['Offlane', 12, 'crest', 'krix', 'large'],
  )
  assert.deepEqual(selection([review]), [
    { hero: 'riktor', side: 1, level: 12, lane: 'Offlane', crest: 'crest', eternal: 'krix', items: [] },
  ])
  review.fields.at(-1).selected = true
  review.fields[1].selected = false
  assert.deepEqual(selection([review]), [
    { hero: 'riktor', side: 1, lane: 'Offlane', crest: 'crest', eternal: 'krix', items: ['large'] },
  ])
  review.enabled = false
  assert.deepEqual(selection([review]), [])
  const partial = scanOptions(db, { ...found, slots: [{}], eternal: {} }, '', null)
  assert.deepEqual(selection([partial]), [{ hero: 'riktor', side: 1, items: [] }])
})
