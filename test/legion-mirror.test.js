import assert from 'node:assert/strict'
import test from 'node:test'
import { fightSettings } from '../match.js'
import { advance, db, fighter, fire } from '../qa/fight-fixture.js'
import { duels, fightsPerPair } from '../tournament-engine.js'
import { buildPool } from '../tournament-pool.js'

test('Legion mirrors mine offsets horizontally when sides swap', () => {
  function blast(side) {
    const direction = side ? -1 : 1
    const a = fighter(side * 5, -direction * 200, 'legion')
    a.side = side
    const center = fighter((1 - side) * 5, direction * 200, 'boris')
    // At 45 degrees only the last mine reaches this target near the outer edge.
    const edge = fighter(center.index + 1, center.x + direction * 280, 'boris')
    edge.y = 280
    fire(a, center, 'primary', 0, [a], [center, edge], () => 0.125)
    advance(a, 0, 1.125)
    assert.equal(edge.hp, edge.max)
    advance(a, 1.125, 1.25)
    return edge.max - edge.hp
  }
  const damage = blast(0)
  assert.ok(damage > 0)
  assert.equal(blast(1), damage)
})

test('Legion and Boris give the same tournament result when the pairing is reversed', () => {
  const builds = [...buildPool(db, 'fit', ['boris', 'legion'])].flat()
  const fight = fightSettings({ seconds: 20, minute: 30, peak: true })
  const duel = duels(db, fight, (index) => builds[index])
  const { wins, draws } = duel(0, 1)
  assert.deepEqual(duel(1, 0), { wins: fightsPerPair - wins - draws, draws })
})
