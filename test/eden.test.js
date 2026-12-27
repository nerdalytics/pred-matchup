import assert from 'node:assert/strict'
import test from 'node:test'
import { kit } from '../ability-view.js'
import { skirmish } from '../fight.js'
import { fightSettings, newMatch, player } from '../match.js'
import { close, db, fighter, fire, spell } from '../qa/fight-fixture.js'
import { decodeMatch, encodeMatch } from '../share.js'
import { fightRanks } from '../skill-order.js'

const eden = (level, melee = false) => fighter(0, 0, 'eden', { level, role: 'Carry', conditions: { melee } })

test('Limit Break starts free, then uses three paid upgrades across both stances', () => {
  for (const [level, rank] of [
    [1, 1],
    [5, 1],
    [6, 2],
    [10, 2],
    [11, 3],
    [15, 3],
    [16, 4],
    [18, 4],
  ]) {
    for (const melee of [false, true]) {
      const a = eden(level, melee)
      const ult = spell(a, 'ultimate')
      assert.equal(ult.rank, rank)
      assert.equal(ult.cost, 300)
      assert.deepEqual(
        ult.rows.map((row) => row.start),
        melee ? [15 + 15 * rank, 5 + 95 * rank] : [55 * rank],
      )
      assert.equal(
        Object.values(a.p.ranks).reduce((sum, n) => sum + n, 0),
        level + 1,
      )
      assert.deepEqual(fightRanks(a.p), a.p.ranks)
      const b = fighter(5, 180, 'murdock')
      fire(a, b, 'primary', 0)
      assert.ok(a.damage > 0)
      close(a.heat, Math.min(300, a.damage * [1.125, 1.3, 1.475, 1.65][rank - 1]))
    }
  }
})

test('Eden retains manual Limit Break ranks without paying for the free tier', async () => {
  const m = newMatch()
  const p = { ...player('eden'), role: 'Carry' }
  m.players[0] = p
  const html = kit(db, p)
  assert.match(html, /Limit Break<\/span><b>1 \(free\) · 6 · 11 · 16/)
  const ult = html.split('data-ability="ultimate"')[1].split('</article>')[0]
  assert.match(ult, /Free at level 1 · Requires 300 Heat/)
  assert.doesNotMatch(ult, /Unlearned/)
  assert.deepEqual(fightRanks(p), { primary: 1, ultimate: 1 })
  p.ranks.ultimate = 1
  assert.deepEqual(fightRanks(p), { primary: 1, ultimate: 1 })
  assert.equal(fightRanks(p, true).ultimate, 1)
  p.level = 6
  p.ranks.ultimate = 2
  assert.deepEqual(fightRanks(p), fightRanks({ ...p, ranks: {} }))
  p.ranks.ultimate = 4
  const restored = await decodeMatch(db, await encodeMatch(m))
  assert.deepEqual(restored.players[0].ranks, { ultimate: 4 })
  assert.deepEqual(fightRanks(restored.players[0]), { primary: 1, alternative: 1, secondary: 1, ultimate: 4 })
})

for (const melee of [false, true]) {
  test(`Level-one ${melee ? 'melee' : 'ranged'} Eden must rebuild Heat after casting`, () => {
    const a = eden(1, melee)
    const b = fighter(5, 180, 'murdock', { level: 1 })
    a.heat = 299
    fire(a, b, 'ultimate', 0)
    assert.equal(a.casts, 0)
    assert.equal(a.damage, 0)
    a.heat = 300
    fire(a, b, 'ultimate', 1)
    assert.equal(a.casts, 1)
    assert.ok(a.damage > 0)
    assert.equal(a.heat, 0)
    fire(a, b, 'ultimate', 4)
    assert.equal(a.casts, 1)

    const profiles = [eden(1, melee)]
    const target = fighter(5, 180, 'murdock', { level: 1 })
    target.spells = []
    target.stats.physicalArmor = 0
    profiles[5] = target
    const side = { aim: 100, blink: 'off' }
    const settings = fightSettings({ sides: [side, side] })
    const castBy = (seconds) =>
      skirmish(profiles, { ...settings, seconds }, 1, {
        seats: [0, 5],
        plans: {},
      }).fighters[0].interactions.includes('Limit Break · 300 Heat')
    assert.equal(castBy(1), false)
    assert.equal(castBy(8), true)
  })
}
