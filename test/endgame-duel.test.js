import assert from 'node:assert/strict'
import test from 'node:test'
import { recoverySeconds, skirmish } from '../fight.js'
import { profileFor } from '../fight-profile.js'
import { fightSettings, player } from '../match-rules.js'
import { close, db } from '../qa/fight-fixture.js'

const side = { blink: 'off', kite: false, aim: 100 }
const settings = fightSettings({ seconds: 20, minute: 30, sides: [side, side] })

// Fixed damage and one attack per second isolate the clock from hero rotations.
function dummy({ hp = 100, health = 4000, regen = 0, manaRegen = 0, hit = 0, items = [] } = {}) {
  const a = profileFor(db, { ...player('murdock'), level: 18 })
  a.p = { ...player('dummy'), level: 18, hp, items, potion: 'none' }
  Object.assign(a.stats, {
    health,
    mana: 100,
    healthRegen: regen,
    manaRegen,
    physicalArmor: 0,
    magicalArmor: 0,
    attackSpeed: 100,
    basicAttackTime: 1,
    movementSpeed: 0,
  })
  a.base = { ...a.stats, healthRegen: 0 }
  a.range = 3000
  a.spells = []
  a.basics = [{ raw: hit, terms: [], factor: 1 }]
  return a
}

function spell(cooldown, cost = 0) {
  return {
    slot: 'primary',
    type: 'DAMAGE',
    rank: 1,
    cooldown,
    cost,
    rows: [{ kind: 'true', label: 'Test ability', raw: 100, factor: 1, terms: [] }],
  }
}

function duel(actors, options = {}, fight = settings) {
  return skirmish(actors, fight, 0, undefined, { reengage: true, ...options })
}

test('two combat windows share health while the 10s recovery ticks without firing', () => {
  assert.equal(recoverySeconds, 10)
  const actors = [dummy({ hit: 10 }), dummy({ hp: 50, regen: 8 })]
  const first = skirmish(actors, settings, 0)
  assert.equal(first.ours.shots, 20)
  assert.equal(first.theirs.healing, 159)
  assert.equal(first.score, 1)
  for (const reverse of [false, true]) {
    const result = duel(actors, { reverse })
    assert.deepEqual(result, duel(actors, { reverse }))
    assert.equal(result.ours.shots, 40)
    assert.equal(result.ours.damage, 400)
    // The clock starts at t=0. Natural regen begins on the first elapsed tick.
    assert.equal(result.theirs.healing, 399)
    close(result.theirs.health, (2000 - 400 + 399) / 4000)
    assert.equal(result.score, 0.5)
    assert.equal(result.elimination, false)
  }
  assert.deepEqual(skirmish(actors, settings, 0), first)
})

test('the first knockout ends the duel in either active window', () => {
  for (const hits of [12, 31]) {
    const result = duel([dummy({ hit: 10 }), dummy({ health: hits * 10 })])
    assert.equal(result.ours.shots, hits)
    assert.equal(result.elimination, true)
  }
})

test('recovery advances cooldowns and restores mana without starting fresh casts', () => {
  function count(cooldown, cost, manaRegen) {
    const a = dummy({ manaRegen })
    a.spells = [spell(cooldown, cost)]
    return duel([a, dummy()]).ours.casts
  }
  assert.equal(count(10), 4)
  assert.equal(count(40), 2)
  assert.equal(count(65), 1)
  assert.equal(count(25, 100, 0), 1)
  // Replenishing the full 100 mana here requires more than the 40 active seconds.
  assert.equal(count(25, 100, 2.25), 2)
})

test('the break keeps passive healing and never refills a spent potion or crest', () => {
  const healer = profileFor(db, { ...player('narbash'), level: 18, hp: 10 })
  healer.spells = []
  healer.range = 0
  healer.stats.movementSpeed = 0
  healer.stats.healthRegen = 0
  const other = dummy({ hp: 50 })
  Object.assign(other.p, { role: 'Carry', potion: 'refillable-1', crest: 'nyr-warboots' })
  const actors = [healer, other]
  const first = skirmish(actors, settings, 0)
  const again = duel(actors)
  close(again.ours.healing - first.ours.healing, healer.song.value * 30)
  assert.equal(again.theirs.activations, 1)
  assert.ok(first.theirs.healing > 0)
  close(again.theirs.healing, first.theirs.healing)
})

test('Nyr Warboots heals for all five seconds even when activated just before the break', () => {
  const caster = dummy()
  caster.spells = [spell(65)]
  const target = dummy({ hp: 81 })
  target.p.crest = 'nyr-warboots'
  // The spell drops the target below the 80% crest threshold.
  const full = 5 * 0.03 * target.stats.health
  close(skirmish([caster, target], settings, 0).theirs.healing, full)
  caster.spells[0].control = { delay: 18, kind: 'stun', duration: [1] }
  const short = skirmish([caster, target], settings, 0)
  assert.ok(short.theirs.healing > 0 && short.theirs.healing < full)
  close(duel([caster, target]).theirs.healing, full)
})

test('an unfinished burn can finish the fight or trigger Rebirth during recovery', () => {
  const a = dummy()
  a.p.eternal = 'vesh'
  a.spells = [spell(19, 50)]
  const target = dummy({ health: 230 })
  const first = skirmish([a, target], settings, 0)
  assert.equal(first.elimination, false)
  const result = duel([a, target])
  assert.equal(result.ours.shots, first.ours.shots)
  assert.equal(result.elimination, true)
  close(result.ours.damage, 230)

  target.p.items = ['rebirth']
  const restored = duel([a, target])
  assert.equal(restored.ours.shots, 40)
  assert.equal(restored.theirs.health, 0.5)
  assert.equal(restored.score, 0.5)
})

test('Raiment resumes five seconds after last damage, including a late spell burn', () => {
  const armor = dummy({ items: ['raiment-of-renewal'] })
  const healed = (missing, ticks) => missing * (1 - (1 - 0.03 / 8) ** ticks)
  // Last basic at 19, first regen tick at 24, new contact after upkeep at 30.
  close(duel([dummy({ hit: 10 }), armor]).theirs.healing, healed(200, 49))

  // A quiet interval in the first exchange has the same combat timeout.
  const poke = dummy()
  poke.spells = [spell(65)]
  close(duel([poke, armor]).theirs.healing, healed(100, (50 - 5.125) * 8))

  // Isolate a projectile already in flight. Impact at 23.125, final burn at
  // 26.125. Raiment only becomes active at 31.125, after re-engaging.
  const caster = dummy()
  caster.p.eternal = 'vesh'
  caster.spells = [{ ...spell(65), control: { delay: 23, kind: 'stun', duration: [1] } }]
  const result = duel([caster, armor])
  assert.equal(result.ours.casts, 1)
  close(result.ours.damage, 117.5)
  close(result.theirs.healing, healed(117.5, (50 - 31.125) * 8))
})

test('proximity attacks stop during recovery and the timer scales with each window', () => {
  const actors = [dummy({ items: ['brimstone'] }), dummy()]
  // This seed opens both ten-second windows within Brimstone range.
  const result = skirmish(actors, { ...settings, seconds: 10 }, 1, undefined, { reengage: true })
  assert.equal(result.ours.damage, 20 * 10)
  assert.equal(result.ours.shots, 20)
})

test('Back It Up after re-engagement cannot rewind a target into the recovery area', () => {
  const a = dummy()
  a.p.hero = 'wraith'
  a.spells = [{ ...spell(21), slot: 'ultimate' }]
  const result = duel([a, dummy()])
  assert.equal(result.ours.casts, 2)
  assert.equal(result.theirs.shots, 40)
})

test('timed augment and crest recovery continue through the break and expire', () => {
  const caster = dummy()
  caster.spells = [{ ...spell(65), control: { delay: 19, kind: 'stun', duration: [1] } }]
  const target = dummy()
  const heal = () => duel([caster, target]).theirs.healing
  // One hit just before the break. Wanton Warden refunds 7% over 5s
  // at level 18, while Titan Crest restores 0.1% max health/s for 10s.
  target.p.augment = 'wanton-warden'
  close(heal(), 7)
  target.p.crest = 'titan-crest'
  close(heal(), 7 + 40)
})

test('Echelon Cloak can restore the missing mana for a second cast during disengagement', () => {
  const attacker = dummy({ hit: 10 })
  const caster = dummy()
  caster.spells = [spell(25, 52)]
  assert.equal(duel([attacker, caster]).theirs.casts, 1)
  caster.p.items = ['echelon-cloak']
  // Constant hits block the cloak in the first exchange. Standing clear
  // lets it restore health and the four mana needed to reach 52 again.
  close(skirmish([attacker, caster], settings, 0).theirs.healing, 0)
  const result = duel([attacker, caster])
  assert.ok(result.theirs.healing > 0)
  assert.equal(result.theirs.casts, 2)
})
