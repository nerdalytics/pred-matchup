import assert from 'node:assert/strict'
import test from 'node:test'
import { onRetreatCast, towerHit } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { heroTakedown } from '../hero-events.js'
import { fightSettings } from '../match.js'
import { close, fighter, fire, spell } from '../qa/fight-fixture.js'
import { makeTower, suppressTower, towerAggro, towerArmor, towerRetreat, towerTick } from '../tower.js'

function participant(tower, hero = 'murdock', side = 0, x = 0, opts = {}) {
  const a = fighter(side * 5, x, hero, opts)
  a.side = side
  a.tower = tower
  a.stats.physicalArmor = 0
  return a
}
const tick = (tower, actors, t) => towerTick(tower, actors, t, towerHit)

test('Only explicitly selected dives create a tower, with a capped two-minute level estimate', () => {
  for (const mode of ['open', 'pads', 'cliffs', 'jungle', undefined]) assert.equal(makeTower(mode), undefined)
  for (const [minute, base] of [
    [0, 180],
    [1, 180],
    [2, 196],
    [27, 388],
    [28, 404],
    [60, 404],
  ]) {
    assert.equal(makeTower('ally-tower', minute).base, base)
  }
  assert.notEqual(makeTower('ally-tower'), makeTower('ally-tower'))
})

test('Outer towers attack the opposing side only, delay the first shot and ramp up to four extras', () => {
  for (const mode of ['ally-tower', 'enemy-tower']) {
    const tower = makeTower(mode)
    const a = participant(tower, 'murdock', 1 - tower.side)
    const b = participant(tower, 'murdock', tower.side)
    a.max = a.hp = 10000
    tick(tower, [b, a], 0)
    tick(tower, [a, b], 0.125)
    assert.equal(a.hp, a.max)
    for (let i = 0; i < 6; i++) {
      const t = 0.25 + 1.25 * i
      const hp = a.hp
      tick(tower, [b, a], t)
      close(hp - a.hp, 180 * (1 + 0.4 * Math.min(i, 4)))
      tick(tower, [a, b], t + 1.125)
      assert.equal(a.towerShots, i + 1)
    }
    close(a.max - a.hp, a.towerDamage)
    assert.equal(b.hp, b.max)
    assert.equal(b.damage, 0)
    assert.equal(a.damage, 0)
  }
})

test('Range, stasis, defender damage and target changes govern focus independently of actor order', () => {
  const tower = makeTower('enemy-tower')
  const a = participant(tower, 'kira', 0, 300)
  const b = participant(tower, 'drongo', 0, -701)
  const c = participant(tower, 'riktor', 1, 850)
  const team = [b, a, c]
  tick(tower, team, 0)
  assert.equal(tower.target, a)
  towerAggro(b, c, 0)
  assert.equal(tower.aggressor, undefined)
  b.x = -700
  towerAggro(b, c, 0.125)
  towerAggro(a, c, 0.125)
  tick(tower, team, 0.125)
  assert.equal(tower.target, b)
  tick(tower, team, 0.25)
  close(a.hp, a.max)
  close(b.hp, b.max)
  tick(tower, team, 0.375)
  close(b.max - b.hp, 180)
  b.buff.stasis = true
  tick(tower, team, 0.5)
  assert.equal(tower.target, a)
  tick(tower, team, 0.75)
  close(a.max - a.hp, 180)
  a.hidden = 10
  tick(tower, team, 0.875)
  assert.equal(tower.target, undefined)
  b.buff.stasis = false
  tick(tower, team, 1)
  tick(tower, team, 1.25)
  close(b.max - b.hp, 180 + 252)
  b.x = -701
  tick(tower, team, 1.5)
  b.x = 0
  tick(tower, team, 4)
  tick(tower, team, 4.25)
  close(b.max - b.hp, 180 + 252 + 180)
})

test('Armor, 45% penetration and Terror affect tower damage and overkill is not credited', () => {
  const tower = makeTower('enemy-tower')
  const a = participant(tower, 'murdock', 0, 0, { minors: ['', 'terror'] })
  a.stats.physicalArmor = 100
  tick(tower, [a], 0)
  tick(tower, [a], 0.25)
  const expected = (180 * 0.75) / 1.55
  close(a.max - a.hp, expected)
  a.hp = 15
  tick(tower, [a], 1.5)
  close(a.towerDamage, expected + 15)
  close(a.hp, 0)
})

test('A tower uses active armor buffs, shreds and item defenses at the instant of each shot', () => {
  const tower = makeTower('enemy-tower')
  const a = participant(tower)
  a.stats.physicalArmor = 100
  a.buff.armor = 0.2
  a.breach = 1
  a.guardianAura = true
  const armor = 100 * 1.2 * 0.65 + 15
  close(towerHit(a, 180, 0), 18000 / (100 + 0.55 * armor))
  close(towerHit(a, 180, 1), 18000 / (100 + 0.55 * 135))
})

test('Terra disables only a nearby enemy tower and never double-counts her armor setting', () => {
  for (const rank of [1, 2, 3]) {
    const tower = makeTower('enemy-tower')
    const a = participant(tower, 'terra', 0, -751)
    const b = participant(tower, 'terra', 1)
    const c = participant(tower, 'terra', 0, 0, { conditions: { tower: true } })
    const team = [a, b, c]
    close(towerArmor(a), 1)
    close(towerArmor(b), 1.1)
    close(towerArmor(c), 1)
    suppressTower(a, 0, rank)
    suppressTower(b, 0, rank)
    close(tower.until, 0)
    tick(tower, team, 0)
    a.x = -750
    suppressTower(a, 0.125, rank)
    const end = 0.125 + 3.5 + 0.5 * rank
    close(tower.until, end)
    tick(tower, team, end - 0.125)
    tick(tower, team, end)
    close(c.hp, c.max)
    tick(tower, team, end + 0.25)
    close(c.max - c.hp, 180)
  }
})

test('Aurora draws tower fire with a finite replica and cannot jump while disabled', () => {
  const tower = makeTower('enemy-tower')
  const a = participant(tower, 'aurora')
  a.ccUntil = 0.5
  tick(tower, [a], 0)
  tick(tower, [a], 0.25)
  close(a.towerDamage, 180)
  tick(tower, [a], 0.5)
  close(a.replicaReady, 25.5)
  close(tower.target.hp, a.max * 0.2)
  for (const time of [0.75, 2, 3.25]) tick(tower, [a], time)
  close(a.replicaShots, 3)
  close(tower.target.hp, 0)
  close(a.towerDamage, 180)
  tick(tower, [a], 3.375)
  tick(tower, [a], 3.625)
  close(a.towerDamage, 360)
})

test('Feng Mao can retreat on foot, then spend mana and the actual Reaping Dash cooldown', () => {
  const tower = makeTower('enemy-tower')
  const a = participant(tower, 'feng-mao', 0, 0, { items: ['syonic-echo'] })
  a.foes = []
  a.allies = [a]
  assert.equal(towerRetreat(a, 0, 80), false)
  a.arrival = 0.25
  a.openingCasts = []
  const dash = spell(a, 'alternative')
  const mana = a.mana
  a.cd.alternative = 4
  heroTakedown(a, {}, 0.25)
  close(a.cd.alternative, 1)
  close(a.diveExitUntil, 3.25)
  assert.ok(towerRetreat(a, 0.5, 80))
  close(a.x, -80)
  a.rootUntil = 1.125
  assert.ok(towerRetreat(a, 1, 80))
  close(a.x, -80)
  a.silenceUntil = 1.5
  towerRetreat(a, 1.125, 80)
  close(a.x, -160)
  close(a.mana, mana)
  towerRetreat(a, 1.5, 80, onRetreatCast)
  close(a.duplicateUntil, 4.5)
  close(a.x, -1060)
  close(a.mana, mana - dash.cost)
  close(a.cd.alternative, 1.5 + dash.cooldown)
  assert.deepEqual(a.openingCasts, [{ slot: 'alternative', time: 1.25 }])
  assert.equal(towerRetreat(a, 1.625, 80), false)
})

test('A tower consumes normal shields, leaves spell wards intact and counts real health lost', () => {
  const tower = makeTower('enemy-tower')
  const a = participant(tower, 'feng-mao')
  a.fengWard = 5
  a.shields.push({ amount: 100, until: 5 })
  tick(tower, [a], 0)
  tick(tower, [a], 0.25)
  close(a.towerDamage, 80)
  close(a.max - a.hp, 80)
  close(a.fengWard, 5)
  close(a.shields[0].amount, 0)
  a.hp = 5
  tick(tower, [a], 1.5)
  close(a.towerDamage, 85)
  close(a.hp, 0)
})

test('Hoarfrost shortens Replica cooldown and a tower disable does not erase the existing statue', () => {
  const tower = makeTower('enemy-tower')
  const a = participant(tower, 'aurora')
  const b = participant(tower, 'murdock', 1, 540)
  const c = participant(tower, 'terra', 0, -300)
  const team = [a, b, c]
  tick(tower, team, 0)
  const statue = tower.target
  fire(a, b, 'secondary', 0.125)
  close(a.replicaReady, 21)
  fire(c, b, 'ultimate', 0.25)
  close(tower.until, 5.25)
  tick(tower, team, 5.25)
  assert.equal(tower.target, statue)
  tick(tower, team, 5.5)
  assert.equal(a.replicaShots, 1)
  tick(tower, team, 8)
  assert.notEqual(tower.target, statue)
})

function dive(terrain, hero = 'murdock', secondDefender = false) {
  const profiles = [fighter(0, 0, hero)]
  profiles[5] = fighter(5, 0, 'murdock')
  if (secondDefender) profiles[6] = fighter(6, 0, 'grux')
  const seats = secondDefender ? [0, 5, 6] : [0, 5]
  for (const i of seats) {
    const profile = profiles[i]
    profile.stats.health = secondDefender && i === 5 ? 20 : 12000
    if (i !== 0 || hero === 'murdock') profile.spells = []
  }
  const side = { blink: 'off', aim: 100 }
  const settings = fightSettings({ terrain, seconds: 5, minute: 12, sides: [side, side] })
  return skirmish(profiles, settings, secondDefender ? 2 : 1, { seats, plans: { 0: { target: 5 } } })
}

test('A selected fight credits tower health loss to the diving side only, separately from hero damage', () => {
  const open = dive('open')
  for (const mode of ['ally-tower', 'enemy-tower']) {
    const result = dive(mode)
    const diver = Number(mode === 'ally-tower')
    const [attackers, defenders] = diver ? [result.theirs, result.ours] : [result.ours, result.theirs]
    const attacker = result.fighters[diver]
    assert.ok(attacker.towerShots > 0)
    assert.ok(attacker.towerDamage > 0)
    close(defenders.towerDamage, 0)
    close(attackers.towerDamage, attacker.towerDamage)
    close(attackers.health * 12000, 12000 - attacker.towerDamage - defenders.damage)
    assert.equal(result.fighters[1 - diver].towerShots, 0)
  }
  assert.equal(open.ours.towerDamage + open.theirs.towerDamage, 0)
  assert.deepEqual(dive('open'), open)
})

test('Terra prioritizes tower suppression, Aurora draws fire and Feng Mao can retreat on a takedown', (t) => {
  const terra = dive('enemy-tower', 'terra')
  assert.equal(terra.fighters[0].openingCasts[0].slot, 'ultimate')
  assert.ok(terra.fighters[0].interactions.includes('Unstoppable Force · tower disabled'))
  assert.equal(terra.ours.towerDamage, 0)
  const aurora = dive('enemy-tower', 'aurora')
  assert.ok(aurora.fighters[0].replicaShots > 0)
  close(aurora.ours.replicaShots, aurora.fighters[0].replicaShots)
  assert.equal(aurora.ours.towerDamage, 0)
  const {
    fighters: [feng, defender],
  } = dive('enemy-tower', 'feng-mao', true)
  const [execution, retreat] = feng.openingCasts
  assert.equal(execution.slot, 'ultimate')
  assert.ok(feng.interactions.includes('Execution unlocked Earth Shatter'))
  assert.equal(retreat.slot, 'alternative')
  assert.ok(feng.interactions.includes('Reaping Dash · tower retreat'))
  assert.ok(retreat.time >= execution.time + 0.75 && retreat.time < execution.time + 3)
  assert.equal(feng.gear.casts.alternative, 1)
  t.diagnostic(
    `Feng Mao · tower retreat at ${retreat.time}s · Murdock ${defender.survived ? 'survived' : 'fell'}`,
  )
})
