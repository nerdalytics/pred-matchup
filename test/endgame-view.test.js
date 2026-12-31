import assert from 'node:assert/strict'
import test from 'node:test'
import { endgameLeaders } from '../endgame-view.js'

test('endgame cards pair each survivor with its score against the full field', () => {
  const ids = ['one', 'two', 'three']
  const db = { heroes: new Map(ids.map((id) => [id, { name: id }])) }
  const groups = ids.map((hero) =>
    Array.from({ length: 10 }, (_, rank) => ({ player: { hero }, name: `Seed ${rank + 1}` })),
  )
  const rows = Array.from({ length: 30 }, (_, i) => [120 - i, 2])
  const prior = endgameLeaders(db, { groups, rows })
  const build = prior[1].rows[7]
  assert.equal(build.player, groups[1][7].player)
  assert.equal(build.rank, 8)
  assert.equal(build.index, 22)
  assert.equal(build.wins, 98)
  assert.equal(build.played, 240)
  assert.equal(build.points, 41.25)
  db.heroes.delete('two')
  assert.throws(() => endgameLeaders(db, { groups, rows }), /roster/)
})
