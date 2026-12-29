import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importImprovements, roundImprovements } from '../tournament-improvements.js'

test('only strictly better new builds earn gains, measured against the best incumbent on the same field', () => {
  const rows = [
    [6, 1],
    [4, 0],
    [6, 0],
    [5, 1],
    [6, 1],
    [6, 0],
  ]
  assert.deepEqual(roundImprovements(rows, 2), { round: 3, gains: [[1, 2, 1]] })
  rows[4] = [7, 0]
  assert.deepEqual(roundImprovements(rows, 2).gains, [
    [0, 1, 1],
    [1, 2, 1],
  ])
})

test('an import reconstructs complete rounds only, regardless of record order and duel direction', () => {
  const builds = [['a'], ['b'], ['a'], ['b'], ['a']]
  const pairs = [
    [1, 0, 3, 0],
    [2, 1, 5, 1],
    [3, 0, 6, 0],
    [3, 2, 4, 0],
    [4, 1, 0, 0],
  ]
  const baseline = { round: 1, gains: [] }
  // Opposing the expanded field, a scored 3 vs 7.5, b scored 3.5 vs 10.
  const second = {
    round: 2,
    gains: [
      [0, 1, 9],
      [1, 1, 13],
    ],
  }
  assert.deepEqual(importImprovements(builds, pairs.toReversed(), 2), [baseline, second])
  assert.deepEqual(importImprovements(builds, pairs.toSpliced(1, 1), 2), [baseline])
  assert.deepEqual(importImprovements(builds, pairs.slice(1), 2), [])
  assert.deepEqual(importImprovements(builds, pairs, 3), [])
  assert.deepEqual(importImprovements(builds.with(2, ['b']), pairs, 2), [])
  assert.deepEqual(importImprovements(builds.slice(0, 1), pairs, 2), [])
  assert.deepEqual(importImprovements(builds, pairs, 1), [])
})
