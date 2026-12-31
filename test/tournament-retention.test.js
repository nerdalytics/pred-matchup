import assert from 'node:assert/strict'
import test from 'node:test'
import { roundOffset, scoreByte } from '../tournament-ranges.js'
import {
  retainBatch,
  retainBest,
  retainedRanking,
  retainedCount,
  storedScores,
} from '../tournament-retention.js'
import { checkpoint } from '../tournament-store.js'
import { streamTournament } from '../tournament-stream.js'

const heroes = 3
const capacity = 3
const groups = Array.from({ length: heroes }, (_, hero) => ({
  length: 10n,
  at: (rank) => ({ player: { hero }, name: String(rank) }),
}))
const fight = { seconds: 20 }
const engine = streamTournament({}, groups, fight)
const total = (rounds) => Number(engine.through(BigInt(rounds)))

function advance(state, n) {
  const pairs = []
  const scores = Array.from({ length: n }, (_, i) => {
    const at = Number(state.done) + i
    return { wins: (at * 5 + Math.floor(at / 7)) % 6, draws: at % 2 }
  })
  engine.batch(
    state,
    n,
    (i, j, { wins, draws }) => {
      assert.equal(roundOffset(heroes, i, j), Number(state.done))
      pairs.push(scoreByte(wins, draws))
    },
    scores,
  )
  return Uint8Array.from(pairs)
}

function verify(progress, chunks, log) {
  const { retained, state, savedPairs } = progress
  engine.validate(state)
  assert.equal(Number(state.done), log.length)
  assert.ok(retained.length <= heroes * capacity)
  assert.equal(savedPairs, retainedCount(heroes, state, retained))
  assert.ok(savedPairs <= total(capacity))
  const report = retainedRanking({ groups, fight }, engine, progress, chunks)
  assert.deepEqual(
    report.rows.map((row) => row.index).sort((a, b) => a - b),
    retained.filter((id) => id < state.rows.length).sort((a, b) => a - b),
  )
  for (let i = 0; i < state.rows.length; i++) {
    for (let j = 0; j < state.rows.length; j++) {
      let expected = null
      if (i % heroes !== j % heroes && retained.includes(i) && retained.includes(j)) {
        const byte = log[roundOffset(heroes, Math.max(i, j), Math.min(i, j))]
        if (byte !== undefined) {
          const draws = byte & 7
          const wins = byte >> 3
          expected = { wins: i > j ? wins : 6 - wins - draws, draws }
        }
      }
      assert.deepEqual(report.lookup(i, j), expected)
    }
  }
}

test('small local log resumes at every partial cursor with correct duels and no repeated scores', async () => {
  const state = engine.start()
  const original = advance(state, total(capacity))
  const log = [...original]
  let chunks = [original]
  let progress = { state, savedPairs: original.length, revision: 'original' }
  const read = async (_, revision) => {
    assert.equal(revision, progress.revision)
    return structuredClone(chunks)
  }
  while (log.length < total(6)) {
    const state = structuredClone(progress.state)
    const pairs = advance(state, 1)
    log.push(...pairs)
    const data = await retainBatch(heroes, progress, { state, pairs }, read, capacity)
    const save = { ...data, expected: progress.revision, progress: { state } }
    assert.throws(
      () => checkpoint(progress, { ...save, pairs: new Uint8Array(data.pairs.length + 1) }),
      /cover/,
    )
    const next = checkpoint(progress, save)
    if (data.replaceScores) chunks = []
    if (data.pairs.length) chunks.push(data.pairs)
    progress = structuredClone(next)
    verify(progress, chunks, log)
  }
  const clean = engine.start()
  advance(clean, log.length)
  assert.deepEqual(progress.state, clean)
  assert.deepEqual(engine.tasks(progress.state, 1), engine.tasks(clean, 1))
})

test('shared compaction drops the weakest within each hero, with ties going to earlier builds', () => {
  const state = engine.start()
  const first = advance(state, total(2))
  const prior = { state: structuredClone(state), pairs: first }
  const extra = advance(state, total(6) - first.length)
  const before = structuredClone(state)
  const details = retainBest(heroes, state, prior, extra, capacity)
  assert.deepEqual(state, before)
  const scores = state.rows.map(([w, d], i) => ({ id: i, points: w * 2 + d }))
  for (let hero = 0; hero < heroes; hero++) {
    const expected = scores
      .filter((r) => r.id % heroes === hero)
      .sort((a, b) => b.points - a.points)
      .slice(0, capacity)
    assert.deepEqual(
      new Set(details.retained.filter((i) => i % heroes === hero)),
      new Set(expected.map((r) => r.id)),
    )
  }
  verify(
    { state, retained: details.retained, savedPairs: details.pairs.length },
    [details.pairs],
    [...first, ...extra],
  )
  state.rows = state.rows.map(() => [1, 2])
  assert.deepEqual(retainBest(heroes, state, prior, extra, capacity).retained, [0, 1, 2, 3, 4, 5, 6, 7, 8])
  assert.throws(() => retainBest(heroes, state, prior, extra.slice(1), capacity), /cover/)
  assert.throws(() => retainedCount(heroes, state, details.retained.with(0, 1)), /cover/)
  assert.throws(() => retainedCount(heroes, state, details.retained.with(0, details.retained[3])), /cover/)
  assert.throws(() => storedScores(heroes, [[2, 0, 1, 1]], 1), /cover/)
  assert.deepEqual(storedScores(heroes, [[1, 0, 1, 1]], 1), Uint8Array.of(9))
})

test('a full older log paused mid-round trims by completed results and retains its partial scores', async () => {
  const state = engine.start()
  const original = advance(state, total(capacity))
  const before = { state: structuredClone(state), revision: 'full', savedPairs: original.length }
  const partial = advance(state, 9)
  const progress = { state: structuredClone(state), revision: 'paused', savedPairs: Number(state.done) }
  const last = advance(state, 1)
  const log = [...original, ...partial, ...last]
  const direct = await retainBatch(
    heroes,
    before,
    { state, pairs: Uint8Array.from([...partial, ...last]) },
    () => [original],
    capacity,
  )
  const restored = await retainBatch(
    heroes,
    progress,
    { state, pairs: last },
    () => [original, partial],
    capacity,
  )
  assert.deepEqual(restored, direct)
  verify({ state, retained: restored.retained, savedPairs: restored.pairs.length }, [restored.pairs], log)
})
