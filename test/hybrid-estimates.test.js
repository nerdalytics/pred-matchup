import assert from 'node:assert/strict'
import test from 'node:test'
import { isCandidate } from '../advice.js'
import { planBuild } from '../build-plan.js'
import { itemOptions } from '../build-search.js'
import { basicHit } from '../fight-profile.js'
import { itemGoal } from '../item-goals.js'
import { itemImpact } from '../item-impact.js'
import { newMatch, player } from '../match.js'
import { advance, close, db, fighter, fire } from '../qa/fight-fixture.js'
import { candidateRotation } from '../rotation-estimate.js'

function singleCast(p, slot, target = {}) {
  const subset = { ...db, scaling: { [p.hero]: { [slot]: db.scaling[p.hero][slot] } } }
  return candidateRotation(subset, p, [{ physicalArmor: 0, magicalArmor: 0, ...target }], false)
}

test('Akeron’s item estimates follow full unawakened casts at melee distance', () => {
  for (const [slot, options, expected] of [
    // The volley includes one homing fireball. The fifth hit and later deal 20%.
    ['primary', {}, 62 * 4.2],
    ['primary', { items: ['soulbinder'] }, (62 + 85 * 0.14) * 4.6],
    // The terrain Leap would outscore Web shot with physical gear.
    ['secondary', { items: ['greatsword'] }, 170],
    ['alternative', {}, 150 * 1.35],
    ['ultimate', {}, 25 + 95],
    ['ultimate', { augment: 'roar-of-torment' }, 4 * 25 * 3.75],
  ]) {
    const ranks = {
      primary: 0,
      alternative: 0,
      secondary: 0,
      ultimate: 0,
      [slot]: slot === 'ultimate' ? 3 : 5,
    }
    const a = fighter(0, 0, 'akeron', { ...options, ranks })
    const b = fighter(5, 200, 'murdock')
    b.stats.physicalArmor = 0
    const m = newMatch()
    m.players[0] = a.p
    // Each skill should consume exactly one cast's worth of attack time.
    const basics = (3 - 0.4) * a.stats.attackRate * basicHit(a, b)
    close(itemGoal(db, m, 0, 'burst').value(a.p) - basics, expected)
    close(singleCast(a.p, slot), expected)
    fire(a, b, slot, 0)
    advance(a, 0, 3)
    close(a.damage, expected)
  }
})

test('Consume mitigates its magical pull and physical bite separately and Roar replaces the bite', () => {
  const { p } = fighter(0, 0, 'akeron', { items: ['codex'] })
  const pull = 25 + 0.04 * 12
  const bite = 95 + 0.35 * 12
  close(singleCast(p, 'ultimate', { physicalArmor: 100 }), pull + bite / 2)
  close(singleCast(p, 'ultimate', { magicalArmor: 100 }), pull / 2 + bite)
  close(
    singleCast({ ...p, augment: 'roar-of-torment' }, 'ultimate', { magicalArmor: 100 }),
    (4 * 3.75 * pull) / 2,
  )
})

test('a spell can land multiple times without any critical strikes', () => {
  for (const [hero, slot, counts] of [
    ['adele', 'primary', [2, 1]],
    ['bayle', 'primary', [3, 6]],
    ['bayle', 'ultimate', [8, 1]],
    ['boris', 'alternative', [2]],
    ['drongo', 'alternative', [2]],
    ['feng-mao', 'secondary', [2]],
    ['argus', 'secondary', [4]],
    ['argus', 'ultimate', [5]],
    ['serath', 'primary', [2.2]],
    ['shinbi', 'secondary', [3]],
    ['terra', 'primary', [2]],
    ['valmont', 'primary', [5]],
  ]) {
    const a = fighter(0, 0, hero)
    const { rows } = a.spells.find((s) => s.slot === slot)
    close(
      singleCast(a.p, slot, { health: 0 }),
      counts.reduce((sum, n, i) => sum + n * rows[i].value, 0),
    )
  }
})

test('each projected enemy supplies its own health to all impacts of the same ultimate', () => {
  const { p } = fighter(0, 0, 'bayle')
  for (const health of [1600, 4500]) {
    const value = 8 * (50 + 0.016 * health) + 120 + 0.05 * health
    close(singleCast(p, 'ultimate', { health }), value)
  }
})

test('health plus useful power receives the same one-time bonus for either stat regardless of item tags', () => {
  const health = 300
  const physicalPower = 45
  const magicalPower = 80
  const stats = {
    plain: { health },
    sword: { physicalPower },
    staff: { magicalPower },
    both: { physicalPower, magicalPower },
    armor: { physicalPower, health },
    robes: { magicalPower, health },
    mixed: { physicalPower, magicalPower, health },
  }
  const fixture = { ...db, itemStats: { ...db.itemStats, ...stats } }
  const rate = (hero) => itemImpact(fixture, { ...player(hero), level: 18 }, () => ({ count: 0 }))
  const fit = rate('akeron')
  const score = (id, tags = []) => fit.impact({ id, tags }).score
  const bonus = score('armor') - score('sword') - score('plain')
  assert.ok(bonus > 0)
  close(score('robes') - score('staff') - score('plain'), bonus)
  close(score('mixed') - score('both') - score('plain'), bonus)
  close(score('robes', ['physical', 'health']), score('robes', ['magical', 'health']))
  // Adele's base stats omit range. Her melee fallback still applies.
  const physical = rate('adele')
  const scoreAdele = (id) => physical.impact({ id, tags: [] }).score
  assert.ok(scoreAdele('armor') > scoreAdele('plain') + scoreAdele('sword'))
  assert.ok(scoreAdele('robes') < scoreAdele('plain'))
})

test('mixed-scaling heroes try both powers while keeping the single-swap budget and recorded gear', () => {
  for (const hero of ['akeron', 'grim-exe', 'wraith']) {
    const m = newMatch()
    m.role = 'Offlane'
    const p = { ...player(hero), role: m.role, level: 18 }
    m.players[0] = p
    p.items[0] = 'overlord'
    const plan = planBuild(db, m, 0)
    const before = structuredClone(plan)
    const options = itemOptions(db, m, 0, plan)
    assert.deepEqual(plan, before)
    assert.equal(options.length, 6)
    const ids = new Set()
    for (const { player: candidate } of options) {
      assert.equal(candidate.items[0], 'overlord')
      const changed = candidate.items.filter((id, i) => plan.player.items[i] !== id)
      assert.equal(changed.length, 1)
      const [id] = changed
      const slot = candidate.items.indexOf(id)
      assert.ok(isCandidate(db, { ...candidate, items: candidate.items.with(slot, '') }, db.items.get(id)))
      ids.add(id)
    }
    assert.equal(ids.size, 6)
    for (const key of ['physicalPower', 'magicalPower'])
      assert.ok(
        [...ids].some((id) => db.itemStats[id]?.[key] > 0),
        `${hero} ${key}`,
      )
  }
})
