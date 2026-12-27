import assert from 'node:assert/strict'
import test from 'node:test'
import { upkeep } from '../combat-effects.js'
import { canChain, cleanse } from '../cc.js'
import { simulate, skirmish } from '../fight.js'
import { fighterReport } from '../lineup-view.js'
import { fightSettings, newMatch, player } from '../match.js'
import { advance, close, db, fighter, fire, spell } from '../qa/fight-fixture.js'

const belica = (options = {}) => fighter(0, 0, 'lt-belica', options)
const fey = (options = {}) => fighter(0, 0, 'the-fey', options)
function target(index = 5, x = 800) {
  const b = fighter(index, x, 'murdock')
  b.max = b.hp = b.stats.health = 12000
  b.spells = []
  return b
}
function duel(a, b = target()) {
  const profiles = [a]
  profiles[5] = b
  const side = { aim: 100, blink: 'off' }
  const settings = fightSettings({ seconds: 5, sides: [side, side] })
  return skirmish(profiles, settings, 1, { seats: [0, 5], plans: {} }).fighters
}

test('Belica lands Void Bomb in her stun, then chains the silence without counting the overlap twice', () => {
  const [a, b] = duel(belica())
  assert.deepEqual(
    a.openingCasts.map((e) => e.slot),
    ['secondary', 'primary', 'alternative', 'ultimate'],
  )
  assert.ok(a.interactions.includes('Void Bomb hit during Seismic Assault'))
  close(b.disabled, 1.5)
  assert.ok(b.interrupted > 0 && b.interrupted <= 1)
  const tenacious = target()
  tenacious.stats.tenacity = 200
  const [caster, victim] = duel(belica(), tenacious)
  assert.ok(!caster.interactions.includes('Void Bomb hit during Seismic Assault'))
  close(victim.disabled, 0.5)
  const poor = belica()
  poor.stats.mana = 180
  assert.deepEqual(
    duel(poor)[0].openingCasts.map((e) => e.slot),
    ['primary', 'alternative'],
  )
})

test('Seismic Assault advances along the original line and can miss a sidestep or immunity', () => {
  const a = belica({ ranks: { primary: 1 } }),
    front = target(5, 70),
    back = target(6, 1300),
    step = target(7, 900),
    immune = target(8, 400)
  front.y = 145
  immune.immuneUntil = 10
  fire(a, back, 'primary', 0, [a], [front, back, step, immune])
  advance(a, 0, 0.25)
  close(a.damage, 0)
  step.y = 146
  advance(a, 0.25, 0.375)
  close(front.ccUntil, 0.375 + 1.2)
  advance(a, 0.375, 0.625)
  close(back.ccUntil, 0)
  advance(a, 0.625, 0.75)
  close(back.ccUntil, 0.75 + 1.2)
  close(immune.ccUntil, 0)
  close(step.hp, step.max)
  close(a.damage, 300)
})

test('Void Bomb checks each explosion at its own time and center after escape or re-entry', () => {
  const a = belica(),
    b = target(),
    c = target(6, 1220)
  fire(a, b, 'primary', 0)
  advance(a, 0, 0.625)
  assert.ok(b.ccUntil > 1.625)
  fire(a, b, 'alternative', 0.625, [a], [b, c])
  cleanse(b, 0.75)
  b.x += 421
  const mana = a.mana
  advance(a, 0.625, 1.625)
  close(b.max - b.hp, 260)
  close(c.max - c.hp, 255)
  close(a.mana, mana + 10)
  b.x -= 421
  c.x++
  advance(a, 1.625, 2.5)
  close(b.max - b.hp, 260)
  advance(a, 2.5, 2.625)
  close(b.max - b.hp, 340)
  close(c.max - c.hp, 255)
  assert.ok(!a.interactions.has('Void Bomb hit during Seismic Assault'))
})

test('Neural Disruptor resets on a lethal max-rank hit only', () => {
  for (const rank of [2, 3]) {
    const a = belica({ ranks: { ultimate: rank } }),
      b = target()
    b.hp = 1
    fire(a, b, 'ultimate', 1)
    assert.equal(a.cd.ultimate === 1, rank === 3)
    assert.equal(a.resets, rank === 3 ? 1 : 0)
  }
})

test('The Fey pulls into the plant before it bursts, unless the tether breaks', () => {
  const [caster, victim] = duel(fey())
  assert.deepEqual(
    caster.openingCasts.map((c) => c.slot),
    ['primary', 'alternative', 'ultimate', 'secondary'],
  )
  assert.ok(caster.interactions.includes('Untamed Growth exploded during Fly Trap'))
  close(victim.longest, 1.25)
  const a = fey(),
    b = target()
  fire(a, b, 'alternative', 0)
  b.x += 420
  fire(a, b, 'ultimate', 0.75)
  b.x = 2500
  advance(b, 0.75, 2)
  advance(a, 0, 2)
  close(a.damage, 0)
  assert.equal(b.ccUntil, 0)
})

test('Nettles damage caps at +80% per enemy while Natural Infusion can keep building and expire', () => {
  const a = fey({ augment: 'natural-infusion' }),
    b = target(),
    c = target(6)
  const cd = spell(a, 'secondary').cooldown
  for (let n = 0; n < 8; n++) {
    const hp = b.hp
    fire(a, b, 'secondary', 3 * n)
    close(hp - b.hp, 220 * (1 + 0.2 * Math.min(n, 4)))
    close(a.cd.secondary - 3 * n, (cd * 100) / (100 + n * 10))
  }
  assert.equal(a.infusionStacks, 8)
  fire(a, c, 'secondary', 24)
  close(c.max - c.hp, 220)
  assert.equal(a.infusionStacks, 9)
  fire(a, b, 'secondary', 27, [a], [b], () => 1)
  assert.equal(a.infusionStacks, 9)
  fire(a, b, 'secondary', 30)
  close(a.cd.secondary, 30 + cd)
  assert.equal(a.infusionStacks, 1)
  assert.equal(a.nettles.get(b).stacks, 1)
})

test('Entered Natural Infusion stacks count once and remain separate from per-target damage', () => {
  const a = fey({ augment: 'natural-infusion', conditions: { 'augment-the-fey-natural-infusion': 3 } })
  const b = target()
  fire(a, b, 'secondary', 0)
  close(a.cd.secondary, 300 / 130)
  close(b.max - b.hp, 220)
  fire(a, b, 'secondary', 3)
  close(a.cd.secondary, 3 + 300 / 140)
  fire(a, b, 'secondary', 9)
  close(a.cd.secondary, 12)
  close(b.max - b.hp, 220 * (1 + 1.2 + 1.4))
  assert.equal(a.stats.abilityHaste, 30)
})

test('The Fey spawns a plant on a takedown without another cast or mana payment', () => {
  const a = fey(),
    b = target(),
    c = target(6)
  b.hp = 1
  fire(a, b, 'secondary', 0)
  const mana = a.mana
  assert.equal(a.strideUntil, 3)
  a.foes = [c]
  for (let i = 1; i <= 16; i++) {
    // Assist damage and retargeting can happen after the original enemy dies.
    const t = i / 8
    upkeep(a, t, 0.125, [c])
  }
  close(c.max - c.hp, 300)
  close(a.mana, mana)
  assert.equal(a.casts, 1)
})

test('Windups can start before a hold ends without opening up all instant control', () => {
  const b = target()
  b.ccUntil = 1.125
  assert.ok(canChain(spell(fey(), 'ultimate'), b, 0))
  assert.ok(!canChain(spell(belica(), 'primary'), b, 0))
  assert.ok(canChain(spell(belica(), 'primary'), b, 0.625))
  assert.ok(!canChain(spell(belica(), 'ultimate'), b, 0.75))
})

test('Fight report gives the most frequent cast order with average times and hides sampled kits', () => {
  const m = newMatch()
  m.players[0] = { ...player('lt-belica'), level: 18 }
  m.players[5] = { ...player('the-fey'), level: 18 }
  m.fight.group = { seats: [0, 5], plans: {} }
  const { fighters } = simulate(db, m, 4).duel
  assert.equal(fighters[0].opening.casts[0].slot, 'secondary')
  const html = fighterReport(db, m, fighters)
  assert.match(html, /Most common opening/)
  assert.match(html, /Void Drone.*\d\.\ds.*Seismic Assault.*Void Bomb/s)
  m.players[0] = player()
  assert.doesNotMatch(fighterReport(db, m, fighters), /Void Drone/)
})

test('An arriving jungler can trigger a nearby drone without being present on deployment', () => {
  const a = belica(),
    b = target(5, 400),
    jungler = fighter(6, 450, 'yurei')
  a.interactions = new Set()
  fire(a, b, 'secondary', 0)
  fire(jungler, b, 'primary', 1, [jungler], [b, a])
  close(a.damage, 100)
  assert.ok(a.interactions.has('Void Drone punished a cast'))
  fire(jungler, a, 'primary', 12)
  close(a.damage, 100)
})
test('The opening reports the stance-specific name, including the form entered on a switch', () => {
  const m = newMatch()
  m.players[0] = player('wukong')
  m.players[5] = player('eden')
  const rows = ['Spirit', 'Melee'].map((form, i) => ({
    seat: i * 5,
    survived: 1,
    damage: 0,
    healing: 0,
    disabled: 0,
    longest: 0,
    aid: [],
    opening: {
      share: 0.65,
      casts: [
        { slot: i ? 'secondary' : 'ultimate', time: 0.5, form },
        { slot: 'primary', time: 1, form },
      ],
    },
  }))
  const html = fighterReport(db, m, rows)
  assert.match(html, /84000 Hairs · Spirit.*Cloudwalker · Spirit/s)
  assert.match(html, /Zero Shift · Melee.*Axiom Strike · Melee/s)
  assert.doesNotMatch(html, /Pole Vault|Tachyon Lance/)
})
