import assert from 'node:assert/strict'
import test from 'node:test'
import { endgameKey } from '../endgame-candidates.js'
import { endgameRange, finishEndgame, generationLimit, prepareEndgame, validateEndgame } from '../endgame.js'
import { fightSettings } from '../match-rules.js'
import { db as source } from '../qa/fight-fixture.js'
import { duels, fightsPerPair } from '../tournament-engine.js'
import { decodeScores, roundRange, scoreByte } from '../tournament-ranges.js'

const db = { ...source, heroes: new Map(['kira', 'grux', 'steel'].map((id) => [id, source.heroes.get(id)])) }
const balance = 'test'
const seeds = prepareEndgame(db, balance)
const draws = scoreByte(0, fightsPerPair)
const asFile = (data) => JSON.parse(JSON.stringify(data))
const entrant = (groups, id) => groups[id % 3][Math.floor(id / 3)]

function fresh(generation, score) {
  const { start, end } = endgameRange(3, generation)
  return Uint8Array.from(roundRange(3, start, end), ([i, j]) => score(i, j))
}

test('only challengers need new duels in each of 200 generations after the seed field', () => {
  assert.equal(generationLimit, 200)
  assert.deepEqual(endgameRange(57, 0), { start: 0, end: 638400 })
  for (const g of [1, 200]) assert.deepEqual(endgameRange(57, g), { start: 159600, end: 638400 })
  for (const [n, g] of [
    [1, 0],
    [3, -1],
    [3, 0.1],
    [3, 201],
    [Number.MAX_SAFE_INTEGER, 1],
  ])
    assert.throws(() => endgameRange(n, g), RangeError)
})

test('equal scores preserve original order and all tested builds stay excluded on resume', () => {
  assert.equal(seeds.scores, '')
  const baseline = finishEndgame(
    db,
    seeds,
    fresh(0, () => draws),
  )
  assert.deepEqual(
    baseline.groups,
    seeds.groups.map((group) => group.slice(0, 10)),
  )
  assert.deepEqual(baseline.rows[0], [0, 240, 0, 120, 120])
  const restored = asFile(baseline)
  const next = prepareEndgame(db, balance, restored)
  assert.deepEqual(restored, baseline)
  assert.equal(JSON.stringify(next), JSON.stringify(prepareEndgame(db, balance, baseline)))
  assert.equal(next.scores, baseline.scores)
  for (const [h, keys] of next.tested.entries()) {
    assert.equal(keys.length, 30)
    assert.equal(new Set(keys).size, 30)
    assert.deepEqual(keys.slice(0, 20), baseline.tested[h])
    assert.deepEqual(next.groups[h].slice(0, 10), baseline.groups[h])
  }
  const result = finishEndgame(
    db,
    asFile(next),
    fresh(1, () => draws),
  )
  assert.deepEqual(result.groups, baseline.groups)
  assert.deepEqual(result.history, [
    { generation: 0, improved: 0 },
    { generation: 1, improved: 0 },
  ])
  assert.equal(validateEndgame(db, balance, asFile(result)), true)
})

test('retained bytes match an independent rescore after rank changes and seat reversals', () => {
  // Two heroes have their strongest seed last, one first. Every matchup has draws.
  const score = (a, b) => (a === b ? scoreByte(1, 4) : scoreByte(a > b ? 4 : 1, 1))
  const strength = (id) => (id % 3 === 1 ? 19 - Math.floor(id / 3) : Math.floor(id / 3))
  const baseline = finishEndgame(
    db,
    seeds,
    fresh(0, (i, j) => score(strength(i), strength(j))),
  )
  const kept = decodeScores(baseline.scores, 300)
  const incumbent = (id) => 19 - Math.floor(id / 3)
  let at = 0
  for (const [i, j] of roundRange(3, 0, 300)) {
    assert.equal(kept[at++], score(incumbent(i), incumbent(j)))
  }
  const next = prepareEndgame(db, balance, baseline)
  // Two heroes receive stronger challengers. The third keeps every incumbent.
  const value = (id) => (id < 30 ? incumbent(id) : strength(id) + (id % 3 === 1 ? -10 : 10))
  const field = fresh(0, (i, j) => score(value(i), value(j)))
  assert.deepEqual(field.slice(0, 300), kept)
  const result = finishEndgame(db, next, field.slice(300))
  const full = finishEndgame(
    db,
    {
      ...seeds,
      groups: next.groups,
      tested: next.groups.map((group) => group.map((entry) => endgameKey(db, entry))),
    },
    field,
  )
  assert.deepEqual(result.rows, full.rows)
  assert.deepEqual(result.groups, full.groups)
  assert.equal(result.scores, full.scores)
  assert.deepEqual(result.history.at(-1), { generation: 1, improved: 2 })
  assert.deepEqual(result.groups[1], baseline.groups[1])
  assert.deepEqual(result.groups[0], next.groups[0].slice(10).reverse())
  assert.equal(validateEndgame(db, balance, result), true)
  const forged = asFile(result)
  forged.history.at(-1).improved++
  assert.throws(() => validateEndgame(db, balance, forged))
})

test('a compacted duel uses the new seat under all three paces and both initiatives', () => {
  const fight = fightSettings({ seconds: 20, minute: 30, peak: true })
  const duel = duels(db, fight, (i) => entrant(seeds.groups, i))
  const { wins, draws: tied } = duel(57, 1)
  // Put these two entrants first for their heroes, independent of their actual duel.
  const bytes = fresh(0, (i, j) => {
    if (i === 57 && j === 1) return scoreByte(wins, tied)
    if (i === 57 || i === 1) return scoreByte(6, 0)
    if (j === 57 || j === 1) return scoreByte(0, 0)
    return draws
  })
  const result = finishEndgame(db, seeds, bytes)
  assert.equal(entrant(result.groups, 0), entrant(seeds.groups, 57))
  assert.equal(entrant(result.groups, 1), entrant(seeds.groups, 1))
  const reverse = duels(db, fight, (i) => entrant(result.groups, i))(1, 0)
  assert.equal(decodeScores(result.scores, 300)[0], scoreByte(reverse.wins, reverse.draws))
})

test('a completed generation 200 can be read but cannot start generation 201', () => {
  const completed = finishEndgame(
    db,
    asFile(seeds),
    fresh(0, () => draws),
  )
  completed.generation = 200
  for (let generation = 1; generation <= 200; generation++) {
    completed.history.push({ generation, improved: 0 })
    for (const keys of completed.tested) {
      for (let i = 0; i < 10; i++) keys.push(`${keys.length.toString(36)}/0`)
    }
  }
  assert.equal(validateEndgame(db, balance, completed), true)
  assert.throws(() => prepareEndgame(db, balance, completed), RangeError)
})

test('rejects incompatible, incomplete, duplicate or impossible checkpoints before scoring again', () => {
  const bytes = fresh(0, () => draws)
  const baseline = finishEndgame(db, seeds, bytes)
  assert.throws(() => prepareEndgame(db, 'other', baseline))
  assert.throws(() => finishEndgame(db, seeds, bytes.slice(1)))
  assert.throws(() => finishEndgame(db, seeds, bytes.with(0, 255)))
  const next = prepareEndgame(db, balance, baseline)
  assert.throws(() => finishEndgame(db, next, bytes))
  next.tested[0].reverse()
  assert.throws(() => finishEndgame(db, next, bytes.slice(300)))
  for (const corrupt of [
    (s) => s.groups[0].pop(),
    (s) => s.groups.reverse(),
    (s) => {
      s.groups[0][1] = s.groups[0][0]
    },
    (s) => {
      s.groups[0][0].player.conditions.invalid = 1
    },
    (s) => {
      s.groups[0][0].score = 1
    },
    (s) => s.tested[0].fill('0/0'),
    (s) => {
      s.tested[0][0] = 'bad'
    },
    (s) => {
      s.history[0].improved = 1
    },
    (s) => {
      s.rows[0][2] = 1
    },
    (s) => {
      s.rows[0][0] = 120
      s.rows[0][1] = 0
    },
    (s) => {
      s.scores = ''
    },
  ]) {
    const state = structuredClone(baseline)
    corrupt(state)
    assert.throws(() => validateEndgame(db, balance, state))
  }
})
