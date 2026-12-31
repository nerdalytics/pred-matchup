import assert from 'node:assert/strict'
import test from 'node:test'
import { endgameLeaders, endgameStats } from '../endgame-view.js'

function field() {
  const ids = ['one', 'two', 'three']
  const db = { heroes: new Map(ids.map((id) => [id, { name: id }])) }
  const groups = ids.map((hero) =>
    Array.from({ length: 10 }, (_, rank) => ({ player: { hero }, name: `Seed ${rank + 1}` })),
  )
  return { db, groups }
}

test('endgame cards pair each survivor with its score against the full field', () => {
  const { db, groups } = field()
  const rows = Array.from({ length: 30 }, (_, i) => [120 - i, 2])
  const prior = endgameLeaders(db, { groups, rows })
  const build = prior[1].rows[7]
  assert.equal(build.player, groups[1][7].player)
  assert.equal(build.rank, 8)
  assert.equal(build.index, 22)
  assert.equal(build.wins, 98)
  assert.equal(build.played, 240)
  assert.equal(build.points, 41.25)
  assert.equal(build.leaders, undefined)
  db.heroes.delete('two')
  assert.throws(() => endgameLeaders(db, { groups, rows }), /roster/)
})

test('endgame rates separate double knockouts from surviving draws and leader scores from the full field', () => {
  const { db, groups } = field()
  const rows = Array.from({ length: 30 }, () => [120, 24])
  const doubleKOs = Array(30).fill(0)
  const leaders = Array.from({ length: 30 }, () => [6, 0])
  doubleKOs[22] = 6
  leaders[22] = [8, 2]
  const validation = [
    [15, 14],
    [12, 12],
    [12, 15],
  ]
  const standings = endgameLeaders(db, { groups, rows, doubleKOs, leaders, validation })
  const build = standings[1].rows[7]
  assert.equal(build.points, 55)
  assert.equal(build.eliminations, 126)
  assert.equal(build.survivals, 138)
  assert.deepEqual(build.leaders, { wins: 8, draws: 2, played: 12, points: 75 })
  const card = endgameStats(build)
  assert.match(card, /Eliminations.*52\.5%.*126 of 240/)
  assert.match(card, /Survival.*57\.5%.*138 of 240/)
  assert.match(card, /Score vs #1 builds.*75\.0%.*8 wins · 2 draws · 12 fights/)
  assert.doesNotMatch(card, /Improvement/)

  const [ahead, tied, behind] = standings.map(({ rows }) => rows[0])
  assert.equal(ahead.validation.confirmed, true)
  assert.match(endgameStats(ahead), /Improvement confirmed/)
  assert.match(endgameStats(ahead), /12 fresh duels per build/)
  assert.match(endgameStats(ahead), /New build 62\.5% · Best returning build 58\.3%/)
  for (const row of [tied, behind]) {
    assert.equal(row.validation.confirmed, false)
    assert.match(endgameStats(row), /Improvement unconfirmed/)
  }
  validation.fill(null)
  const initial = endgameLeaders(db, { groups, rows, doubleKOs, leaders, validation })
  assert.equal(initial[0].rows[0].validation, undefined)
})
