import assert from 'node:assert/strict'
import test from 'node:test'
import { suggestItems } from '../advice.js'
import { basicSequence, critPoints } from '../critical.js'
import { profileFor } from '../fight-profile.js'
import { grimSequence, pulsefireCount } from '../grim-estimates.js'
import { itemFit } from '../item-fit.js'
import { itemGoal } from '../item-goals.js'
import { itemImpact } from '../item-impact.js'
import { newMatch, player } from '../match.js'
import { close, db, fighter } from '../qa/fight-fixture.js'
import { candidateRotation } from '../rotation-estimate.js'

const blade = 'plasma-blade'
const basicOnly = { primary: 0, secondary: 5, ultimate: 0, alternative: 0 }

function matchup(options = {}) {
  const m = newMatch()
  m.view = 'In game'
  m.role = 'Carry'
  m.players[0] = { ...player('grim-exe'), level: 18, role: m.role, ...options }
  return m
}

test('Plasma Blade rewards prior hits only, with expiry, per-roll caps and partial attacks', () => {
  const a = fighter(0, 0, 'grim-exe', { items: [blade] })
  close(basicSequence(a, 1, 1).rate, 0.2)
  close(basicSequence(a, 2.5, 2).rate, (0.2 + 0.24 + 0.5 * 0.28) / 2.5)
  close(basicSequence(a, 7, 7).rate, (0.2 + 0.24 + 0.28 + 0.32 + 0.36 + 0.4 + 0.4) / 7)
  close(basicSequence(a, 2, 6).rate, 0.2)
  close(basicSequence(a, 2, 5.99).rate, 0.22)
  assert.equal(a.plasma, 0)
  a.stats.critChance = 98
  const sequence = basicSequence(a, 3, 3)
  close(sequence.rate, (0.98 + 1 + 1) / 3)
  close(critPoints({ ...a, plasma: sequence.plasma, stackUntil: 3 }), 102)
  a.p.minors = ['construct', 'cursed-corrupted']
  close(basicSequence(a, 7, 7).rate, 0)
  close(critPoints({ ...a, plasma: 5, stackUntil: 3 }), 0)
  const melee = fighter(0, 0, 'kallari', { items: [blade, 'onixian-quiver'] })
  close(basicSequence(melee, 2, 1).rate, (0.5 + 0.55) / 2)
})

test('Grim’s quick sort and trade challengers share Assault crits and magical mitigation', () => {
  for (const secondary of [0, 5]) {
    const m = matchup({ items: [blade], ranks: { ...basicOnly, secondary } })
    const p = m.players[0]
    const { stats, base } = profileFor(db, p)
    const basic = base.physicalPower + 0.675 * 35
    const assault = secondary ? 0.1 * stats.physicalPower + 0.08 * 45 : 0
    const pulse = 15 + 0.15 * stats.physicalPower + 0.3 * 45
    function expected(seconds, armor) {
      const shots = stats.attackRate * seconds
      let total = 0
      for (let i = 0; i < shots; i++) {
        const chance = 0.2 + i * 0.04
        total += Math.min(1, shots - i) * (basic + assault) * (1 + 0.5 * chance)
      }
      return (total * 100) / (100 + armor) + pulse
    }
    close(itemGoal(db, m, 0, 'burst').value(p), expected(3, 0))
    const durability = stats.health / (50 / (100 + stats.physicalArmor) + 50 / (100 + stats.magicalArmor))
    const trade = (physicalArmor, magicalArmor) =>
      candidateRotation(db, p, [{ physicalArmor, magicalArmor }], true) / durability
    close(trade(0, 100), expected(4, 100))
    close(trade(300, 100), expected(4, 100))
    close(trade(300, 0), expected(4, 0))
  }
})

test('Sky Splitter and Resolution use physical mitigation separately from the magical Assault hit', () => {
  const m = matchup({ ranks: basicOnly, items: ['sky-splitter', 'resolution'] })
  m.players[5] = { ...player('kira'), level: 18, role: 'Carry' }
  const p = m.players[0]
  const a = profileFor(db, p)
  const b = profileFor(db, m.players[5]).stats
  const magic = ((a.basics[0].value + a.assault.value) * 100) / (100 + b.magicalArmor)
  const rider = 0.025 * a.stats.mana + 0.035 * b.health
  const physical = (rider * 100) / (100 + b.physicalArmor - a.stats.physicalPenetration)
  close(itemGoal(db, m, 0, 'burst').value(p), 3 * a.stats.attackRate * (magic + physical) + a.passive.value)
})

test('Tainted Rounds can still benefit from Plasma stacks beyond the roll cap', () => {
  const m = matchup({
    ranks: basicOnly,
    items: [blade, 'tainted-rounds', 'imperator', 'ashbringer', 'nuclear-rounds'],
  })
  const p = m.players[0]
  const a = profileFor(db, p)
  const shots = 3 * a.stats.attackRate
  const basic = (a.basics[0].value + a.assault.value) * 1.8
  const power = a.stats.physicalPower - a.base.physicalPower
  let total = a.passive.value
  for (let i = 0; i < shots; i++) {
    const points = 100 + 4 * Math.min(i, 5)
    total += Math.min(1, shots - i) * (basic + 0.1 * power + 0.2 * points)
  }
  close(itemGoal(db, m, 0, 'burst').value(p), total)
})

test('Sentry sustains an exhausted Grim and enables later Assault shots without mutating the profile', () => {
  const a = fighter(0, 0, 'grim-exe', { items: [blade] })
  Object.assign(a.stats, { attackRate: 1, attackSpeed: 100, basicAttackTime: 1, mana: 100 })
  const original = structuredClone(a.stats)
  const full = grimSequence(a, 2, 2, 0, 0)
  const low = grimSequence(a, 2, 2, 1, 70)
  close(full.empowered, 2)
  close(low.empowered, 1)
  close(low.crits, 0.2)
  assert.ok(low.shots > full.shots)
  const recovered = grimSequence(a, 7, 7, 1, 70)
  assert.ok(recovered.empowered >= 2 && recovered.empowered < recovered.shots)
  assert.ok(recovered.rate > low.rate && recovered.rate < 0.4)
  assert.deepEqual(a.stats, original)
  assert.equal(a.sentry, undefined)
  assert.equal(a.plasma, 0)
})

test('Pulsefire needs a second contact and a fresh mark after cooldown. Reboot helps a longer rotation', () => {
  close(pulsefireCount(1, 1), 0)
  close(pulsefireCount(2, 8), 0)
  close(pulsefireCount(10, 10), 1)
  close(pulsefireCount(11, 11), 2)
  const m = matchup({ items: [blade] })
  const p = m.players[0]
  const long = itemGoal(db, m, 0, 'overpower')
  const burst = itemGoal(db, m, 0, 'burst')
  const reboot = { ...p, augment: 'reboot-exe' }
  assert.ok(long.value(reboot) > long.value(p))
  close(burst.value(reboot), burst.value(p))
})

test('Carry and Midlane Grim can consider hybrid and mage items, with no double reward at crit cap', () => {
  const entry = db.items.get(blade)
  const sameStats = { ...entry, id: 'without-vibro-cutter' }
  const fixture = { ...db, itemStats: { ...db.itemStats, [sameStats.id]: db.itemStats[blade] } }
  for (const role of ['Carry', 'Midlane']) {
    const m = matchup({ role })
    m.role = role
    const p = m.players[0]
    const fit = itemFit(db, p)
    const rows = [...db.items.values()].filter((e) => e.tier === 'complete' && !e.evolvesFrom)
    assert.ok(rows.filter((e) => fit(e) > fit(entry)).length < 4)
    const options = suggestItems(db, m, 0)
    assert.ok(options.some((x) => x.entry.id === blade))
    assert.ok(options.some((x) => x.entry.id === 'caustica'))
    const score = () => itemImpact(fixture, p, () => ({ count: 0 }))
    const fresh = score()
    assert.equal(fresh.physical, 0)
    assert.equal(fresh.magical, 1)
    assert.ok(fresh.impact(entry).score > fresh.impact(sameStats).score)
    p.items.splice(0, 4, 'imperator', 'ashbringer', 'solaris', 'terminus')
    const capped = score()
    close(capped.impact(entry).score, capped.impact(sameStats).score)
  }
})
