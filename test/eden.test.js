import assert from 'node:assert/strict'
import test from 'node:test'
import { kit } from '../ability-view.js'
import { basic } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { fightSettings, newMatch, player } from '../match.js'
import { advance, close, db, fighter, fire, spell } from '../qa/fight-fixture.js'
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
      close(a.heat, (melee ? 5 * 6 : 20) * [1.125, 1.3, 1.475, 1.65][rank - 1])
    }
  }
})

test('Ability Heat counts damaging hits at the current rank, independent of armor', () => {
  for (const melee of [false, true]) {
    for (const armor of [0, 250]) {
      const a = eden(18, melee)
      const b = fighter(5, 180, 'murdock')
      b.stats.physicalArmor = armor
      fire(a, b, 'alternative', 0)
      close(a.heat, 20 * 1.65)
      fire(a, b, 'primary', 1)
      close(a.heat, (20 + (melee ? 5 * 6 : 20)) * 1.65)
      const before = a.heat
      fire(a, b, 'primary', 10, [a], [b], () => 1)
      // Missing the lightning doesn't cancel the four nearby spins.
      close(a.heat, before + (melee ? 4 * 6 * 1.65 : 0))
      close(a.decayAt, melee ? 13.5 : 4.5)
    }
  }
})

test('Nova Repeater and the two Plasma Claw hits apply different on-hit modifiers', () => {
  for (const melee of [false, true]) {
    const a = eden(18, melee)
    const b = fighter(5, 180, 'murdock')
    b.stats.physicalArmor = 0
    a.buff.onHit = 100
    for (let i = 1; i <= 5; i++) {
      const before = a.damage
      basic(a, b, i, () => 0.99)
      const base = !melee ? 0.11 : i === 5 ? 1 : 0.35
      const added = !melee ? 12 : i === 5 ? 95 : 32
      close(a.damage - before, base * a.stats.physicalPower + added)
      if (melee) close(a.heat, i * 10 * 1.65)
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
    assert.equal(a.damage, 0)
    advance(a, 1, 1.25)
    assert.equal(a.casts, 1)
    assert.ok(a.damage > 0)
    assert.equal(a.heat, 0)
    fire(a, b, 'ultimate', 4)
    assert.equal(a.casts, 1)

    const profiles = [eden(1, melee)]
    const target = fighter(5, 180, 'murdock', { level: 1 })
    target.spells = []
    target.stats.physicalArmor = 0
    // Keep both fighters alive long enough to reach 300 Heat at the
    // estimated one melee strike per second.
    profiles[0].stats.health = 12000
    target.stats.health = 12000
    profiles[5] = target
    const side = { aim: 100, blink: 'off' }
    const settings = fightSettings({ sides: [side, side] })
    const castBy = (seconds) =>
      skirmish(profiles, { ...settings, seconds }, 1, {
        seats: [0, 5],
        plans: {},
      }).fighters[0].interactions.includes('Limit Break · 300 Heat')
    assert.equal(castBy(1), false)
    assert.equal(castBy(melee ? 30 : 8), true)
  })
}
