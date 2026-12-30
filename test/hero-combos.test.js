import { boardContents } from '../lineup-view.js'
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { advance, close, db, fighter, fire, spell } from '../qa/fight-fixture.js'
import { attackInterval, basic, heal, upkeep } from '../combat-effects.js'
import { basicHit, hitValue } from '../fight-profile.js'
import { kit } from '../ability-view.js'
import { skirmish } from '../fight.js'
import { itemRebirth } from '../fight-items.js'
import { fightPanel } from '../fight-view.js'
import { fightSettings, newMatch, player } from '../match.js'
import { combos } from '../hero-combos.js'

function dummy(i = 5, x = 100) {
  const b = fighter(i, x, 'murdock')
  b.stats.physicalArmor = 0
  b.stats.tenacity = 0
  b.max = b.hp = 10000
  return b
}
const swing = (a, b, t) => basic(a, b, t, () => 0.9, [b])

test('each combo accepts isolated land and miss trials at trained ranks without non-finite results', () => {
  for (const id of Object.keys(combos))
    for (const level of [1, 6, 18]) {
      for (const s of fighter(0, 0, id, { level }).spells)
        for (const roll of [0, 0.99]) {
          const a = fighter(0, 0, id, { level })
          const b = dummy()
          fire(a, b, s.slot, 0, [a], [b], () => roll)
          advance(a, 0, 12)
          for (const n of [a.hp, a.damage, a.healing, b.hp, b.max, a.mana]) {
            assert.ok(Number.isFinite(n), `${id} ${s.slot} at ${level}`)
          }
        }
    }
})
test('Double Pain applies Exarch twice, with no second base attack, and the Warlord steal expires', () => {
  const a = fighter(0, 0, 'grux')
  const b = dummy(),
    other = dummy(6, 250),
    far = dummy(7, 1500)
  a.exarchUntil = 10
  fire(a, b, 'alternative', 0)
  close(a.damage, spell(a, 'alternative').rows[0].value + 0.2 * basicHit(a, b))
  assert.equal(b.burns.filter((x) => x.key === 'bleed').length, 2)
  fire(a, b, 'ultimate', 1, [a], [b, other, far])
  close(b.ccUntil, 2)
  close(other.ccUntil, 2)
  close(far.ccUntil, 0)
  swing(a, b, 1.5)
  assert.ok(a.heroPower > 0)
  close(a.heroPower, -b.heroPower)
  advance(a, 1.5, 5.5)
  advance(b, 1.5, 5.5)
  close(a.heroPower, 0)
  close(b.heroPower, 0)
})
test('Ikra pops the bubble once. Eternal and timing decide healing and damage', () => {
  for (const [t, expected] of [
    [0.5, 75],
    [1.125, 255],
  ]) {
    const a = fighter(0, 0, 'ikra', { eternal: 'lotus' })
    const b = dummy(),
      ally = fighter(1, 10, 'murdock')
    ally.hp -= 100
    fire(a, b, 'secondary', 0, [a, ally])
    fire(a, b, 'alternative', t)
    close(a.damage, expected + 220)
    close(ally.healing, 17)
    assert.equal(a.pop, null)
  }
})
test('Kaelen keeps spinning through stuns and roots only Frostbitten dash targets', () => {
  const a = fighter(0, 0, 'kaelen'),
    b = dummy()
  fire(a, b, 'primary', 0)
  a.ccUntil = 2
  advance(a, 0, 0.5)
  const before = a.damage
  assert.ok(before > 0 && b.frostbite > 0.5)
  advance(a, 0.5, 3.5)
  assert.ok(a.damage > before * 4)
  fire(a, b, 'secondary', 3.5)
  close(b.rootUntil, 4.7)
  const fresh = dummy()
  fire(a, fresh, 'secondary', 4)
  assert.ok(!fresh.rootUntil)
})
test('Rimefang stuns on impact and its stronger slow survives Frostbite until expiry', () => {
  const a = fighter(0, 0, 'kaelen')
  const b = dummy()
  fire(a, b, 'alternative', 0)
  close(b.ccUntil, 0.2)
  const hp = b.hp
  advance(a, 0, 1)
  assert.ok(b.frostbite > 1 && b.hp < hp)
  close(b.slow, 0.5)
  close(b.slowUntil, 1.5)
  advance(a, 1, 1.5)
  close(b.slow, 0.12)
  close(b.slowUntil, 2.5)
})
test('Frostbite preserves the slows from Winter’s Pursuit and Frostfall', () => {
  for (const [slot, time, slow, until] of [
    ['secondary', 0.5, 0.25, 1.2],
    ['ultimate', 2, 0.6, 3],
  ]) {
    const a = fighter(0, 0, 'kaelen')
    const b = dummy()
    fire(a, b, slot, 0)
    advance(a, 0, time)
    assert.ok(b.frostbite > time)
    close(b.slow, slow)
    close(b.slowUntil, until)
  }
})
test('a missed Rimefang applies no impact control and a parry also blocks its Frostbite', () => {
  const a = fighter(0, 0, 'kaelen')
  const b = fighter(5, 100, 'feng-mao')
  fire(a, b, 'alternative', 0, [a], [b], () => 1)
  assert.equal(b.ccUntil, 0)
  assert.ok(!b.slowUntil)
  const c = fighter(1, 0, 'kaelen')
  fire(b, c, 'primary', 1)
  fire(c, b, 'alternative', 1)
  advance(c, 1, 2)
  close(b.hp, b.max)
  assert.equal(b.ccUntil, 0)
  assert.ok(!b.slowUntil && !b.frostbite)
})
test('Kallari uses the current missing health on delayed Death Mark and doubles a marked dash', () => {
  const a = fighter(0, 0, 'kallari'),
    b = dummy()
  fire(a, b, 'alternative', 0)
  const before = a.damage
  fire(a, b, 'secondary', 1)
  close(a.damage - before, 2 * spell(a, 'secondary').rows[0].value)
  b.hp = 4200
  const mark = hitValue(a.passive, a, b)
  advance(a, 1, 3.375)
  close(b.hp, 4200)
  advance(a, 3.375, 3.5)
  close(b.hp, 4200 - mark)
})
test('Dusk slows each marked enemy except those with immunity or a spell shield', () => {
  const a = fighter(0, 0, 'kira')
  const b = dummy()
  const other = dummy(6)
  const immune = dummy(7)
  const shielded = fighter(8, 100, 'feng-mao')
  const unmarked = dummy(9)
  for (const x of [b, other, immune, shielded]) swing(a, x, 0)
  fire(shielded, a, 'primary', 0.5)
  immune.immuneUntil = 2
  fire(a, b, 'primary', 1, [a], [b, other, immune, shielded, unmarked])
  for (const x of [b, other]) {
    close(x.slow, 0.3)
    close(x.slowUntil, 2.5)
  }
  for (const x of [immune, shielded, unmarked]) assert.ok(!x.slowUntil)
})
test('Dusk and Mark distinguish a prevented defeat from a kill followed by Rebirth', () => {
  for (const [hero, slot, manaRefund, cooldownRefund] of [
    ['kira', 'primary', 0.35, 1],
    ['morigesh', 'alternative', 0.65, 0.5],
  ]) {
    for (const prevented of [true, false]) {
      const a = fighter(0, 0, hero)
      const b = fighter(5, 100, 'murdock', { items: ['rebirth'] })
      if (hero === 'kira') swing(a, b, 0)
      b.hp = 1
      if (prevented) {
        const zinx = fighter(6, 100, 'zinx')
        fire(zinx, a, 'ultimate', 0.5, [zinx, b])
      }
      const mana = a.mana
      const { cooldown, cost } = spell(a, slot)
      fire(a, b, slot, 1)
      close(b.hp, 0)
      close(prevented ? b.revivalAt : b.reviveAt, prevented ? 3.5 : 4)
      close(a.mana, mana - cost * (prevented ? 1 : 1 - manaRefund))
      close(a.cd[slot], 1 + cooldown * (prevented ? 1 : 1 - cooldownRefund))
      if (hero === 'kira') assert.equal(a.resets, prevented ? 0 : 1)
    }
  }
})
test('Mercy and Purge benefit from critical hits and lifesteal while Raven follows its own clock', () => {
  for (const slot of ['ultimate', 'alternative']) {
    const damage = []
    for (const crit of [0, 100]) {
      const a = fighter(0, 0, 'kira'),
        b = dummy()
      a.stats.critChance = crit
      a.stats.lifesteal = 25
      a.hp = 200
      a.ravenAt = 10
      fire(a, b, slot, 0)
      advance(a, 0, 2.5)
      damage.push(a.damage)
      close(a.healing, a.damage * 0.25)
      if (slot === 'ultimate') assert.equal(b.blight, 4.5)
    }
    close(damage[1], (slot === 'alternative' ? 1.325 : 1.5) * damage[0])
  }
})
test('Kwang places the blade to deal true damage, recovers it and spends energy to refresh skills', () => {
  const a = fighter(0, 0, 'kwang'),
    b = dummy()
  fire(a, b, 'primary', 0)
  b.stats.magicalArmor = 200
  const before = a.damage
  fire(a, b, 'alternative', 0.75)
  close(a.damage - before, 230)
  assert.equal(a.shields.length, 0)
  fire(a, b, 'secondary', 1.5)
  assert.equal(a.blade, null)
  const remaining = a.cd.primary
  swing(a, b, 2)
  close(a.cd.primary, remaining - 1.5)
  fire(a, b, 'alternative', 4)
  assert.equal(a.shields.length, 1)
})
test('Legion spreads ten mines across a 220-unit disk with separate blasts and per-target falloff', () => {
  const a = fighter(0, 0, 'legion')
  const center = dummy()
  // With zero rotation the final mine lands 220 units to the right.
  const mine = dummy(6, center.x + 220)
  const edge = dummy(7, mine.x + 180)
  const outside = dummy(8, mine.x + 181)
  const damage = spell(a, 'primary').rows[0].value
  fire(a, center, 'primary', 0, [a], [center, mine, edge, outside])
  advance(a, 0, 0.125)
  close(center.max - center.hp, damage)
  close(mine.hp, mine.max)
  advance(a, 0.125, 1.125)
  close(edge.hp, edge.max)
  advance(a, 1.125, 1.25)
  close(center.max - center.hp, damage * (1 + 6 * 0.25))
  close(edge.max - edge.hp, damage)
  close(edge.slow, 0.4)
  close(edge.slowUntil, 2.75)
  close(outside.hp, outside.max)
})

test('Legion rallies allies in the standard radius and stops healing once they leave', () => {
  const a = fighter(0, 0, 'legion'),
    ally = dummy(1),
    b = dummy()
  ally.hp -= 500
  fire(a, b, 'secondary', 0, [a, ally])
  advance(a, 0, 1)
  close(ally.healing, 17)
  ally.x = 1700
  advance(a, 1, 8)
  close(ally.healing, 17)
})
test('Belica drone responds to a Yurei cast, checks range and boosts the missing mana finisher', () => {
  const a = fighter(0, 0, 'lt-belica'),
    b = fighter(5, 100, 'yurei')
  fire(a, b, 'secondary', 0)
  fire(b, a, 'primary', 0.25)
  close(a.damage, 100)
  b.x = 3000
  fire(b, a, 'primary', 1)
  close(a.damage, 100)
  const target = dummy()
  target.mana = target.stats.mana - 400
  fire(a, target, 'ultimate', 15)
  close(a.damage, 100 + 450 + 0.35 * 400)
})
test('Neon overclock adds one true pulse even against armor', () => {
  const a = fighter(0, 0, 'neon'),
    b = dummy()
  b.stats.magicalArmor = 100
  a.threads = 3
  fire(a, b, 'primary', 0)
  close(a.damage, 66)
  advance(a, 0, 0.75)
  close(a.damage, 66 + 264)
  assert.equal(a.threads, 0)
})
test('Behemoth changes maximum health temporarily and Siphon returns both shares after 15s', () => {
  const a = fighter(0, 0, 'rampage'),
    b = dummy()
  const base = a.max
  fire(a, b, 'ultimate', 0)
  close(a.max, base + 700)
  a.hp -= 800
  advance(a, 0, 1)
  assert.ok(a.healing > 0)
  advance(a, 1, 10)
  close(a.max, base)
  const c = fighter(0, 0, 'sevarog'),
    own = c.max
  fire(c, b, 'primary', 0)
  close(c.max, own + 260)
  close(b.max, 9740)
  advance(c, 0, 15)
  advance(b, 0, 15)
  close(c.max, own)
  close(b.max, 10000)
})
test('Soul Orb executes wounded enemies while an interrupted singularity cannot teleport', () => {
  const a = fighter(0, 0, 'renna'),
    b = dummy()
  a.hp -= 500
  b.hp = 550
  fire(a, b, 'primary', 0)
  advance(a, 0, 0.5)
  close(b.hp, 0)
  assert.ok(a.healing > 0)
  fire(a, dummy(), 'ultimate', 1)
  a.silenceUntil = 1.5
  advance(a, 1, 4)
  close(a.x, 0)
})
test('Scar roots after four missiles and Skewer delays the second hit on enemies in front', () => {
  const a = fighter(0, 0, 'revenant'),
    b = dummy()
  fire(a, b, 'secondary', 0)
  fire(a, b, 'primary', 1)
  advance(a, 1, 1.375)
  assert.equal(a.scar.count, 1)
  advance(a, 1.375, 1.5)
  close(b.rootUntil, 2.7)
  const c = fighter(0, 0, 'riktor'),
    near = dummy(6, 200),
    behind = dummy(7, -100)
  fire(c, b, 'ultimate', 0, [c], [b, near, behind])
  close(near.ccUntil, 1.3)
  close(behind.ccUntil, 0)
  close(c.damage, 580)
  advance(c, 0, 1.25)
  close(c.damage, 580)
  advance(c, 1.25, 1.375)
  close(c.damage, 1160)
})
test('Scarlett rewards an outer hit, Serath refreshes one burn, and Steel refreshes a broken shield', () => {
  const b = dummy(5, 400)
  const a = fighter(0, 0, 'scarlett')
  fire(a, b, 'primary', 0)
  advance(a, 0, 0.25)
  swing(a, b, 1)
  assert.ok(a.interactions.has('Outer hit empowered Cindara'))
  const c = fighter(1, 0, 'serath')
  fire(c, b, 'ultimate', 2)
  swing(c, b, 3)
  assert.equal(b.burns.filter((x) => x.key === 'wings').length, 1)
  const steel = fighter(2, 0, 'steel')
  upkeep(steel, 0, 0.125)
  assert.equal(steel.shields.length, 1)
  fire(a, steel, 'ultimate', 1)
  advance(a, 1, 2.5)
  swing(a, steel, 2.5)
  assert.equal(steel.shields[0].amount, 0)
  advance(steel, 2.5, 9.375)
  assert.equal(steel.shields.length, 0)
  advance(steel, 9.375, 9.5)
  assert.equal(steel.shields.length, 1)
})
test('Shinbi must earn Track and spends it on all marked enemies only', () => {
  const a = fighter(0, 0, 'shinbi'),
    b = dummy(),
    other = dummy(6, 200),
    far = dummy(7, 1100)
  fire(a, b, 'ultimate', 0)
  close(a.casts, 0)
  for (let i = 0; i < 8; i++) {
    fire(a, i % 2 ? b : other, 'primary', i * 0.5)
    advance(a, i * 0.5, (i + 1) * 0.5)
  }
  const health = [b.hp, other.hp]
  fire(a, b, 'ultimate', 4, [a], [b, other, far])
  advance(a, 4, 6)
  close(health[0] - b.hp, 8 * 95)
  close(health[1] - other.hp, 8 * 95)
  close(far.hp, far.max)
  close(a.track, 0)
})
test('Body stance spawns clones after five hits, respecting the innate level cap', () => {
  const a = fighter(0, 0, 'wukong'),
    b = dummy()
  for (let i = 0; i < 4; i++) swing(a, b, i)
  assert.equal(a.clones, undefined)
  swing(a, b, 4)
  assert.equal(a.clones.length, 1)
  for (let i = 5; i < 30; i++) swing(a, b, i)
  assert.equal(a.clones.length, 5)
  for (const [level, cap] of [
    [1, 2],
    [6, 3],
    [11, 4],
    [16, 5],
  ]) {
    const w = fighter(0, 0, 'wukong', { level })
    const target = dummy()
    for (let i = 0; i < 30; i++) swing(w, target, i)
    assert.equal(w.clones.length, cap)
  }
})
test('Rebirth never releases missed channel ticks at resurrection', () => {
  for (const id of ['gideon', 'kira']) {
    const a = fighter(0, 0, id, { items: ['rebirth'] }),
      b = dummy()
    fire(a, b, 'ultimate', 0)
    a.hp = 1
    swing(b, a, 0)
    assert.equal(a.reviveAt, 3)
    const before = a.damage
    itemRebirth(a, 3)
    upkeep(a, 3, 0.125, [b])
    close(a.damage, before)
    assert.ok(a.hp > 0)
  }
})
test('the explanation includes selected hero, crest, gear and both minor blessings', () => {
  const m = newMatch()
  const p = player('kira')
  Object.assign(p, {
    crest: 'pacifier',
    eternal: 'vermis',
    minors: ['mechadrive', 'breach'],
    items: ['golems-gift', 'golems-gift'],
  })
  m.players[0] = p
  const report = fightPanel(db, m)
  for (const name of ['Kira', 'Pacifier', 'Vermis', 'Mechadrive', 'Breach', 'Physical hits remove armor'])
    assert.ok(report.includes(name), name)
  assert.equal(report.split('Physical hits remove armor').length, 2)
  assert.doesNotMatch(report, /undefined|Unreviewed/)
})

test('The Rumbling requires the full 35 mana before a cast', () => {
  const side = { aim: 100, blink: 'off' }
  const settings = fightSettings({ seconds: 5, sides: [side, side] })
  for (const mana of [34, 35]) {
    const a = fighter(0, 0, 'rampage', { level: 1, ranks: { secondary: 1 }, augment: 'the-rumbling' })
    a.stats.mana = mana
    const profiles = [a]
    profiles[5] = dummy()
    profiles[5].spells = []
    const result = skirmish(profiles, settings, 1, { seats: [0, 5], plans: {} })
    assert.equal(result.fighters[0].openingCasts.length, mana === 35 ? 1 : 0)
  }
})

test('The Rumbling pays once, counts the extra mana for Memory Leak and keeps its slow after both hits', () => {
  const a = fighter(0, 0, 'rampage', {
    augment: 'the-rumbling',
    eternal: 'demiurge',
    minors: ['', 'memory-leak'],
  })
  assert.ok(kit(db, a.p).includes('Cost 35 '))
  const mana = a.mana
  fire(a, dummy(), 'secondary', 0)
  advance(a, 0, 0.5)
  close(a.mana, mana - 35)
  close(a.manaCharges, 1.4)
  close(a.slow, 0.6)
  close(a.slowUntil, 0.8)
  close(spell(fighter(0, 0, 'rampage'), 'secondary').cost, 30)
})

test('Mercy spends less mana and refunds all current cooldowns only on a hit', () => {
  const a = fighter(0, 0, 'kira', { augment: 'bringer-of-mercy' })
  const b = dummy()
  const cost = spell(fighter(0, 0, 'kira'), 'alternative').cost
  assert.ok(kit(db, a.p).includes('Cost 20 '))
  const mana = a.mana
  a.cd.primary = 6
  fire(a, b, 'alternative', 0)
  close(a.mana, mana - cost + 10)
  close(a.cd.primary, 5.25)
  fire(a, b, 'alternative', 1, [a], [b], () => 0.99)
  close(a.cd.primary, 5.25)
  const c = fighter(1, 0, 'kira', { augment: 'siphoning-purge' })
  c.hp = 10
  fire(c, b, 'ultimate', 0)
  advance(c, 0, 2.5)
  close(c.healing, c.damage * 0.25)
})
test('Lenore refreshes Nevermore and Mana Catalyst restores twice as much on basics', () => {
  const a = fighter(0, 0, 'kira', { augment: 'lenore' }),
    b = dummy()
  swing(a, b, 0)
  assert.ok(a.ravenAt > 1)
  fire(a, b, 'secondary', 1)
  assert.ok(a.ravenAt <= 1)
  swing(a, b, 1)
  assert.ok(a.ravenAt > 2)
  const c = fighter(0, 0, 'argus', { augment: 'mana-catalyst' })
  c.mana = 0
  swing(c, b, 0)
  close(c.mana, c.damage * 0.24)
})
test('Rally Point trades regeneration for faster attacks and ends when the ally leaves', () => {
  const a = fighter(0, 0, 'legion', { augment: 'press-the-advantage' })
  const b = dummy(),
    x = dummy(1)
  x.hp -= 100
  const normal = attackInterval(a, 0)
  fire(a, b, 'secondary', 0, [a, x])
  close(attackInterval(a, 0), normal / 1.3)
  close(x.rallySpeed, 20)
  x.x = 2000
  advance(a, 0, 2)
  close(x.healing, 0)
  assert.ok(x.rallyUntil < 2)
})
test('Communion trades the execute for allied healing and Warden’s Leash can rescue the chosen ally', () => {
  const a = fighter(0, 0, 'renna', { augment: 'communion' }),
    b = dummy(),
    x = dummy(1)
  b.hp = 500
  fire(a, b, 'primary', 0)
  advance(a, 0, 0.5)
  assert.ok(b.hp > 0)
  x.hp -= 200
  swing(x, b, 0.5)
  close(x.healing, 0.24 * x.damage)
  const r = fighter(2, 0, 'riktor', { augment: 'wardens-leash' })
  r.aidFocus = 1
  const mana = r.mana
  fire(r, b, 'alternative', 0, [r, x])
  advance(r, 0, 0.125)
  close(r.cd.alternative, 0.4 * spell(r, 'alternative').cooldown)
  close(r.mana, mana - 0.4 * spell(r, 'alternative').cost)
  close(x.x, 0)
  close(r.damage, 0)
  assert.deepEqual(r.given[x.index], { seat: 1, healing: 0, shielding: 0, rescue: 1 })
})
test('Deadly Finesse returns mana and Masterful Mimicry earns Hair without a hit', () => {
  const a = fighter(0, 0, 'kallari', { augment: 'deadly-finesse' })
  const mana = a.mana
  fire(a, dummy(), 'alternative', 0)
  close(a.cd.alternative, spell(a, 'alternative').cooldown - 1.25)
  close(a.mana, mana - spell(a, 'alternative').cost + 20)
  const w = fighter(0, 0, 'wukong', { augment: 'masterful-mimicry' })
  advance(w, 0, 5.5)
  close(w.cloneHits, 1)
})
test('Revenant always crits on round four and Hellfire Blast improves only that round', () => {
  const hits = []
  for (const augment of ['', 'hellfire-blast']) {
    const a = fighter(0, 0, 'revenant', { augment }),
      b = dummy()
    for (let i = 0; i < 3; i++) swing(a, b, i)
    const before = a.damage
    swing(a, b, 3)
    assert.ok(a.damage - before > (1.4 * before) / 3)
    hits.push([before, a.damage - before])
  }
  close(hits[1][0], hits[0][0])
  close(hits[1][1], hits[0][1] * 1.07)
})
test('Riktor recovers damage over five seconds and Tainted Oath cuts healing in half', () => {
  const r = fighter(0, 0, 'riktor', { augment: 'wanton-warden' })
  const b = dummy()
  swing(b, r, 0)
  advance(r, 0, 5)
  close(r.healing, 0.07 * b.damage)
  const a = fighter(0, 0, 'greystone', { augment: 'tainted-oath' })
  fire(a, b, 'secondary', 0)
  swing(a, b, 0.1)
  heal(b, 100, 1)
  close(b.healing, 50)
})
test('Colossal Crash increases the estimated radius and displaces the enemies it reaches', () => {
  const a = fighter(0, 0, 'steel', { augment: 'colossal-crash' }),
    b = dummy(),
    c = dummy(6, 850)
  fire(a, b, 'ultimate', 0, [a], [b, c])
  advance(a, 0, 1)
  close(c.ccUntil, 2.75)
  assert.ok(c.x > 850)
})

test('Warden’s Leash exposes the ally target control on the board', () => {
  const m = newMatch()
  m.players[0] = player('riktor')
  m.players[1] = player('kira')
  m.players[5] = player('muriel')
  m.fight.group = { seats: [0, 1, 5], edit: 0, plans: {} }
  const board = () => boardContents(db, m)
  assert.doesNotMatch(board(), /data-can-aid[^>]*data-fighter="0"/)
  m.players[0].augment = 'wardens-leash'
  assert.match(board(), /data-can-aid[^>]*data-fighter="0"/)
  assert.match(board(), />Rescue</)
})

test('Light of the Heavens shows the simulated mana cost and the conflicting patch value', () => {
  const a = fighter(0, 0, 'kwang')
  const mana = a.mana
  fire(a, dummy(), 'alternative', 0)
  close(mana - a.mana, 75)
  const card = kit(db, a.p).split('data-ability="alternative"')[1].split('</article>')[0]
  assert.match(card, /Cost 75 .*1\.19\.1 estimate/)
  assert.match(card, /Patch .*1\.13 .* lists 70 mana/)
})

test('Kwang’s planted blade hits through 375 units from the blade, independent of the caster', () => {
  const a = fighter(0, 0, 'kwang')
  const b = dummy(5, 800)
  fire(a, b, 'primary', 0)
  const edge = dummy(6, 1175)
  const outside = dummy(7, 1176)
  const before = outside.hp
  fire(a, b, 'alternative', 0.75, [a], [b, edge, outside])
  close(edge.max - edge.hp, 230)
  close(outside.hp, before)
})

test('rank 3 Stasis Bomb follows the 1.19.1 base damage while retaining its scaling', () => {
  const a = fighter(0, 0, 'dekker', { level: 5, ranks: { primary: 1, secondary: 1, alternative: 3 } })
  const b = dummy()
  const bomb = spell(a, 'alternative').rows[0]
  assert.deepEqual(bomb.base, [70, 95, 120, 145, 170])
  assert.equal(bomb.terms[0].rate, 45)
  fire(a, b, 'alternative', 0)
  close(b.max - b.hp, 120)
})
