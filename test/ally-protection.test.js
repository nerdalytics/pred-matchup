import assert from 'node:assert/strict'
import test from 'node:test'
import { canDirectAid } from '../combat-effects.js'
import { simulate } from '../fight.js'
import { fightRanks } from '../fight-profile.js'
import { fightPanel, fightResults } from '../fight-view.js'
import { db } from '../qa/fight-fixture.js'
import { roseMatch } from '../qa/rose-match.js'

function run(match) {
  const result = simulate(db, match, 8)
  const adele = result.duel.fighters.find((fighter) => fighter.seat === 9)
  const links = adele.aid.filter((link) => link.barrier)
  const { lines, players } = fightResults(db, match, result)
  const arrows = Array.from(lines.matchAll(/class="simulated aid" data-from="9" data-to="(\d+)"/g), (x) =>
    Number(x[1]),
  )
  assert.deepEqual(
    arrows,
    links.map((link) => link.seat),
  )
  assert.doesNotMatch(lines, /preferred aid" data-from="9"/)
  for (const link of links) {
    assert.ok(link.seat >= 5 && link.seat < 9)
    assert.ok(link.barrier > 0 && link.barrier <= 1)
    assert.equal(link.shielding + link.healing, 0)
  }
  return { links, players }
}

test('Court of Roses is automatic and reports why a selected fight has no barrier', () => {
  const m = roseMatch()
  const p = m.players[9]
  assert.equal(canDirectAid(p), false)
  const panel = fightPanel(db, m)
  assert.match(panel, /data-auto-aid="Court of Roses/)
  assert.match(panel, /Court of Roses<\/b> · <strong data-scope="partial"/)
  assert.match(panel, /no distance limit between allies/)
  for (const level of [1, 2]) {
    p.level = level
    const { links, players } = run(m)
    assert.equal(links.length, 0)
    assert.match(players, /Iron Rose unlearned/)
  }
  p.level = 3
  const { links, players } = run(m)
  assert.ok(links.length > 0)
  assert.match(players, /Nearest ally protected/)
  assert.match(players, /20% damage reduction for 5s/)
  m.fight.group.seats = [0, 9]
  const solo = run(m)
  assert.match(solo.players, /Include a teammate/)
  assert.equal(solo.links.length, 0)
})

test('an early manual Iron Rose spends the first point and the level 18 comparison trains it automatically', () => {
  const m = roseMatch()
  const p = m.players[9]
  p.ranks.secondary = 1
  assert.deepEqual(fightRanks(p), { secondary: 1 })
  assert.ok(run(m).links.length > 0)
  assert.deepEqual(p.ranks, { secondary: 1 })
  delete p.ranks.secondary
  assert.deepEqual(fightRanks(p), { primary: 1 })
  m.fight.peak = true
  assert.equal(fightRanks(p, true).secondary, 5)
  assert.ok(run(m).links.length > 0)
  assert.deepEqual(p.ranks, {})
})
