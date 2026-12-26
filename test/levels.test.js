import assert from 'node:assert/strict'
import test from 'node:test'
import { readLevel } from '../levels.js'

// Synthetic UI elements only. No player names, photos or network access.
const box = { x: 32, y: 32, w: 32, h: 32 }
function badge(ink, ring = true) {
  const width = 64
  const data = new Uint8ClampedArray(width * width * 4)
  for (let y = 0; y < width; y++)
    for (let x = 0; x < width; x++) {
      const radius = Math.hypot(x - 32, y - 32)
      if ((ring && Math.abs(radius - 16) < 1.5) || ink(x - 32, y - 32))
        data.set([60, 160, 240, 255], 4 * (y * width + x))
    }
  return { getContext: () => ({ getImageData: () => ({ width, data }) }) }
}

test('reads single and double digits and separates plausible alternatives', () => {
  const eight = (x, y) =>
    Math.abs(x) < 5 && Math.abs(y) < 6 && (Math.abs(x) > 1 || Math.abs(y) > 3 || Math.abs(y) < 2)
  const zero = (x, y) => {
    const radius = Math.hypot((x + 0.5) / 5, (y + 0.5) / 6)
    return radius >= 0.45 && radius <= 1
  }
  const one = (x, y) => y >= -6 && y < 6 && ((x >= 0 && x < 3) || (x >= -2 && x < 0 && y < -3))
  for (const [level, ink] of [
    [8, eight],
    [11, (x, y) => one(x + 5, y) || one(x - 4, y)],
    [10, (x, y) => one(x + 6, y) || zero(x - 5, y)],
  ]) {
    const result = readLevel(badge(ink), box)
    assert.equal(result?.level, level)
    assert.equal(result.candidates[0].level, level)
    assert.ok(result.candidates[1].distance > result.distance)
    assert.ok(result.margin > 0)
  }
})

test('tiny, covered, empty and unreadable badges have no level guess', () => {
  assert.equal(readLevel(null, { ...box, w: 12, h: 12 }), null)
  const cross = (x, y) => Math.abs(x) < 6 && Math.abs(y) < 6 && Math.abs(Math.abs(x) - Math.abs(y)) < 2
  assert.equal(readLevel(badge(cross, false), box), null)
  assert.equal(
    readLevel(
      badge(() => false),
      box,
    ),
    null,
  )
  assert.equal(
    readLevel(
      badge((x, y) => Math.abs(x) < 4 && y === 0),
      box,
    ),
    null,
  )
  assert.equal(readLevel(badge(cross), box), null)
})
