import assert from 'node:assert/strict'
import test from 'node:test'
import { fightSettings } from '../match-rules.js'
import { fightsPerPair } from '../tournament-engine.js'
import { checkScores, roundOffset, roundRange, scoreByte } from '../tournament-ranges.js'
import { streamTournament } from '../tournament-stream.js'

test('independent shards resume in canonical order inside rounds and opponent blocks', () => {
  for (const heroes of [2, 3, 5, 57]) {
    const spaces = Array.from({ length: heroes }, () => ({ length: heroes === 57 ? 4n : 50n }))
    const engine = streamTournament({}, spaces, fightSettings())
    const reference = engine.schedule(engine.start(), engine.total)
    const total = Number(engine.total)
    let offset = 0
    while (offset < total) {
      const end = Math.min(total, offset + 1 + (offset % 61))
      for (const [i, j] of roundRange(heroes, offset, end)) {
        const pair = reference.next().value
        assert.equal(i, pair.i)
        assert.equal(j, pair.j)
        assert.equal(roundOffset(heroes, i, j), offset++)
      }
      assert.equal(offset, end)
    }
    assert.equal(reference.next().done, true)
    assert.deepEqual([...roundRange(heroes, total, total)], [])
  }
})

test('direct ranges cross late boundaries without iterating earlier pairings', () => {
  for (const [heroes, rank] of [
    [2, 90_000_000],
    [57, 40],
    [57, 2_000_000],
  ]) {
    const next = rank * heroes
    const boundary = ((heroes * (heroes - 1)) / 2) * rank * rank
    assert.deepEqual(
      [...roundRange(heroes, boundary - 1, boundary + 2)],
      [
        [next - 1, next - 2],
        [next, 1],
        [next, heroes + 1],
      ],
    )
  }
  const end = Number.MAX_SAFE_INTEGER
  for (const heroes of [2, 57, end]) {
    const last = [...roundRange(heroes, end - 1, end)]
    assert.equal(last.length, 1)
    assert.equal(roundOffset(heroes, ...last[0]), end - 1)
  }
})

test('ranges and pair addresses reject invalid or unrepresentable offsets', () => {
  for (const bad of [-1, 0.1, NaN, Infinity, 4n, '3', 2 ** 53]) {
    assert.throws(() => [...roundRange(3, bad, 20)], RangeError)
    assert.throws(() => [...roundRange(3, 0, bad)], RangeError)
    assert.throws(() => roundOffset(3, 7, bad), RangeError)
    assert.throws(() => roundOffset(3, bad, 0), RangeError)
  }
  for (const heroes of [0, 1, 2.5, '2']) {
    assert.throws(() => [...roundRange(heroes, 0, 1)], RangeError)
    assert.throws(() => roundOffset(heroes, 2, 1), RangeError)
  }
  assert.throws(() => [...roundRange(3, 4, 3)], RangeError)
  for (const [i, j] of [
    [0, 1],
    [1, 1],
    [4, 1],
    [Number.MAX_SAFE_INTEGER, 0],
  ])
    assert.throws(() => roundOffset(3, i, j), RangeError)
})

test('packed scores use the published encoding and reject invalid bytes before replay', () => {
  for (let byte = 0; byte < 256; byte++) {
    const wins = byte >> 3
    const draws = byte & 7
    const bytes = Uint8Array.of(0, byte, 0)
    if (wins + draws <= fightsPerPair) {
      assert.equal(scoreByte(wins, draws), byte)
      assert.equal(checkScores(bytes), bytes)
    } else {
      assert.throws(() => scoreByte(wins, draws), RangeError)
      assert.throws(() => checkScores(bytes), RangeError)
    }
  }
  for (const bad of [-1, 0.5, NaN, null, '2']) {
    assert.throws(() => scoreByte(bad, 1), RangeError)
    assert.throws(() => scoreByte(1, bad), RangeError)
  }
  assert.throws(() => checkScores([]), RangeError)
  assert.throws(() => checkScores(new Uint16Array(2)), RangeError)
})
