import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { suggestItems } from '../advice.js'
import { applyControl, canChain, cleanse, thresholdCleanse, trackControl } from '../cc.js'
import { basic, canDirectAid, cast, crest, upkeep } from '../combat-effects.js'
import { profileFor } from '../fight-profile.js'
import { catalog, newMatch, player } from '../match.js'

const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)))
const db = catalog(
  ...[
    'heroes',
    'items',
    'eternals',
    'strategy',
    'hero-stats',
    'item-stats',
    'abilities',
    'scaling',
    'modifiers',
    'timings',
    'blessings',
    'augments',
    'bat',
    'movement',
    'mobility',
    'recipes',
    'crest-paths',
    'combat',
  ].map(data),
)
const build = (hero, options = {}) => profileFor(db, { ...player(hero), level: 18, ...options })
const spell = (a, slot) => a.spells.find((s) => s.slot === slot)

function actor(hero, options, x = 0) {
  const profile = build(hero, options)
  const { health, mana } = profile.stats
  return {
    ...profile,
    hp: health,
    max: health,
    mana,
    x,
    ccUntil: 0,
    silenceUntil: 0,
    damage: 0,
    healing: 0,
    casts: 0,
    shots: 0,
    activations: 0,
    itemFactor: 1,
    cd: {},
    buff: {},
    debuff: {},
    buffs: [],
    burns: [],
    shields: [],
    aion: [],
    ready: new Map(),
  }
}
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`)
const fire = (a, b, slot, t = 0, allies = [a], enemies = [b]) =>
  cast(a, b, spell(a, slot), t, () => 0, 1, allies, 0, enemies)
const strike = (a, b, t = 0) => basic(a, b, t, () => 0.999)
const tick = 0.125

test('follow-up stuns wait for the last tick and overlapping locks only count once', () => {
  const a = actor('steel'),
    b = actor('murdock')
  fire(a, b, 'ultimate')
  assert.equal(b.ccUntil, 0)
  upkeep(a, 1, tick)
  assert.equal(b.ccUntil, 2.75)
  assert.equal(canChain(spell(a, 'alternative'), b, 2.5), false)
  assert.equal(canChain(spell(a, 'alternative'), b, 2.625), true)
  for (let t = 1; t < 4; t += tick) {
    if (t === 2.625) fire(a, b, 'alternative', t)
    if (t === 3) applyControl(a, b, { control: { kind: 'root', duration: [1] }, rank: 1 }, t)
    trackControl(b, t, tick)
  }
  assert.equal(b.disabled, 2.375)
  assert.equal(b.longestCC, 2.375)
  assert.equal(b.interrupted, 0.625)
  applyControl(a, b, { stun: 0.2 }, 4)
  trackControl(b, 4, tick)
  trackControl(b, 4 + tick, tick)
  close(b.disabled, 2.575)
  assert.equal(b.longestCC, 2.375)
})

test('landed Mesmerize uses the listed duration, including partial ticks and the minimum Beguile channel', () => {
  for (const [hero, slot, durations] of [
    ['adele', 'primary', [1.25]],
    ['mourn', 'secondary', [0.45]],
    ['renna', 'secondary', [1.2, 1.25, 1.3, 1.35, 1.4]],
  ]) {
    for (const [index, duration] of durations.entries()) {
      const a = actor(hero, { ranks: { [slot]: index + 1 } })
      const b = actor('murdock')
      fire(a, b, slot)
      const delay = hero === 'renna' ? 1.5 : 0
      if (delay) {
        upkeep(a, delay - tick, tick)
        assert.equal(b.ccUntil, 0)
        upkeep(a, delay, tick)
      }
      for (let t = delay; t < delay + 2; t += tick) trackControl(b, t, tick)
      close(b.disabled, duration)
      close(b.longestCC, duration)
    }
  }
})

test('Tyrant of Thorns removes only Royal Flourish control and a missed Stupor never locks', () => {
  const a = actor('adele', { augment: 'tyrant-of-thorns' })
  const b = actor('murdock')
  fire(a, b, 'primary')
  assert.ok(a.damage > 0)
  assert.equal(b.ccUntil, 0)
  fire(a, b, 'alternative')
  assert.equal(b.rootUntil, 0.75)
  const c = actor('renna')
  cast(c, b, spell(c, 'secondary'), 0, () => 1, 0.5, [c], 0, [b])
  upkeep(c, 1.5, tick)
  assert.equal(b.ccUntil, 0)
  b.stats.tenacity = 100
  fire(c, b, 'secondary', 2)
  upkeep(c, 3.5, tick)
  close(b.ccUntil, 3.5 + 0.7)
  cleanse(b, 3.625)
  assert.equal(b.ccUntil, 0)
})

test('CC counters cover conditional threats without giving every hit an extra lock', () => {
  const match = newMatch()
  match.players[0].hero = 'khaimera'
  for (const hero of ['adele', 'mourn', 'renna', 'neon', 'narbash', 'revenant']) {
    match.players[5].hero = hero
    const answers = suggestItems(db, match).slice(0, 6)
    for (const tag of ['tenacity', 'cleanse']) {
      const action = tag === 'tenacity' ? 'Shorten' : 'Escape'
      const reason = `${action} crowd control vs ${db.heroes.get(hero).name}.`
      assert.ok(
        answers.some(({ entry, reason: why }) => entry.tags.includes(tag) && why === reason),
        reason,
      )
    }
  }
  for (const hero of ['neon', 'revenant']) {
    const b = actor('murdock')
    fire(actor(hero), b, 'secondary')
    assert.equal(b.ccUntil, 0)
    assert.equal(b.rootUntil, undefined)
  }
  const target = actor('murdock')
  const drummer = actor('narbash')
  fire(drummer, target, 'ultimate')
  assert.equal(target.ccUntil, 0)
  for (let t = tick; t <= 3; t += tick) upkeep(drummer, t, tick)
  assert.equal(target.ccUntil, 4)
})

test('timed traps consume resources on cast and only disable on impact', () => {
  const a = actor('murdock'),
    b = actor('steel', {}, 1000),
    c = actor('the-fey')
  fire(a, b, 'primary')
  fire(c, b, 'ultimate')
  assert.equal(a.casts, 1)
  assert.equal(a.damage, 0)
  upkeep(b, 0.625, tick)
  assert.equal(b.rootUntil, undefined)
  upkeep(b, 0.75, tick)
  assert.ok(a.damage > 0)
  assert.equal(b.rootUntil, 2.25)
  assert.equal(b.ccUntil, 0)
  upkeep(b, 1, tick)
  assert.equal(b.ccUntil, 2.25)
  assert.equal(a.traps.length, 0)
  assert.equal(b.pendingHits.length, 0)
})

test('a target moving sideways while Static Trap arms escapes its root and damage', () => {
  const a = actor('murdock')
  const b = actor('yurei', {}, 500)
  b.y = 0
  fire(a, b, 'primary')
  b.y = 400
  upkeep(b, 0.75, tick)
  assert.equal(a.traps.length, 1)
  assert.equal(a.damage, 0)
  assert.equal(b.rootUntil, undefined)
})

test('Buckshot falls off with distance and shreds armor for four seconds', () => {
  const a = actor('murdock')
  const b = actor('steel')
  fire(a, b, 'alternative')
  const closeDamage = a.damage
  const far = actor('steel')
  far.y = 1550
  fire(a, far, 'alternative')
  close(a.damage - closeDamage, closeDamage / 2)
  const ally = actor('murdock')
  strike(ally, b, 3.875)
  const boosted = ally.damage
  strike(ally, b, 4)
  const normal = ally.damage - boosted
  const armor = b.stats.physicalArmor
  close(boosted / normal, (100 + armor) / (100 + 0.85 * armor))
})

test('Dekker gains distance on Stasis Bomb and can center Ion Strike on an immobilized target', () => {
  const a = actor('dekker'),
    b = actor('steel', {}, 1750)
  fire(a, b, 'ultimate')
  assert.equal(b.ccUntil, 0)
  fire(a, b, 'alternative')
  close(b.ccUntil, 1.3)
  fire(a, b, 'ultimate', 1.25)
  close(b.ccUntil, 2.85)
})

test('Zinx stuns each nearby target once, halves the bounce stun and refunds remaining cooldown on each hit', () => {
  const a = actor('zinx', { augment: 'disc-of-demise' })
  const b = actor('steel'),
    c = actor('murdock', {}, 800),
    d = actor('sparrow', {}, 1500),
    e = actor('grux', {}, 2400)
  a.targets = Array(10).fill(0)
  b.index = 5
  c.index = 6
  d.index = 7
  fire(a, b, 'primary', 0, [a], [b, d, c, e])
  assert.deepEqual(a.targets.slice(5, 8), [1, 0, 0])
  assert.equal(b.ccUntil, 1.4)
  assert.equal(c.ccUntil, 0.7)
  assert.equal(d.ccUntil, 0.7)
  assert.equal(e.ccUntil, 0)
  close(a.cd.primary, spell(a, 'primary').cooldown * 0.88 ** 3)
  assert.equal(a.casts, 1)
  assert.ok(c.hp < c.max && d.hp < d.max)
  const solo = actor('zinx')
  fire(solo, b, 'primary', 3, [solo], [b, c])
  assert.equal(c.ccUntil, 0.7)
})

test('Riktor breaks shields and pauses cooldowns. Tenacity shortens silence and leaves suppression intact', () => {
  const a = actor('riktor'),
    b = actor('murdock')
  b.shields.push({ amount: 1000, until: 10 })
  b.stats.tenacity = 100
  b.cd.primary = 4
  fire(a, b, 'primary')
  assert.equal(b.shields.length, 0)
  assert.equal(b.silenceUntil, 0.5)
  assert.equal(b.ccUntil, 0)
  for (let t = 0; t < 1; t += tick) trackControl(b, t, tick)
  assert.equal(b.cd.primary, 4.5)
  assert.equal(b.interrupted, 0.5)
  fire(a, b, 'ultimate', 1)
  assert.equal(b.ccUntil, 2.3)
})

test('Reclamation removes ally roots but a restraint lasts to its original deadline', () => {
  const a = actor('muriel', { crest: 'reclamation' }),
    b = actor('murdock'),
    c = actor('scarlett')
  b.rootUntil = 3
  crest(a, c, 1, [a, b])
  assert.equal(a.activations, 1)
  assert.equal(b.rootUntil, 0)
  fire(c, b, 'ultimate', 2)
  cleanse(b, 2.2)
  assert.equal(b.ccUntil, 3.4)
})

test('Terra and Khaimera can cleanse. Natural Resistance clears control and leaves unrelated debuffs intact', () => {
  const a = actor('murdock'),
    b = actor('khaimera'),
    c = actor('terra')
  b.ccUntil = c.ccUntil = 2
  fire(b, a, 'secondary')
  assert.equal(b.ccUntil, 0)
  assert.equal(applyControl(a, b, { stun: 1 }, 0.125), false)
  assert.equal(applyControl(a, b, { stun: 1 }, 0.25), true)
  fire(c, a, 'ultimate')
  applyControl(a, c, { stun: 1 }, 0)
  close(c.ccUntil, 0.4)
  const d = actor('murdock', { eternal: 'weald', minors: ['natural-resistance', ''] })
  d.hp = d.max / 5
  d.blight = d.ccUntil = 3
  thresholdCleanse(d, 0)
  assert.equal(d.ccUntil, 0)
  assert.equal(d.blight, 3)
  applyControl(a, d, { stun: 1 }, 1)
  thresholdCleanse(d, 1)
  close(d.ccUntil, 1.2)
})

test('immobilization procs expire, recover health and provide tenacity for later stuns', () => {
  const a = actor('steel', { items: ['dynamo'] }),
    b = actor('rampage', { eternal: 'knell', minors: ['', 'resonant-repair'], items: ['absolution'] })
  b.hp = b.max / 2
  b.stats.healthRegen = 0
  fire(a, b, 'ultimate')
  upkeep(a, 1, tick)
  assert.equal(b.dynamoUntil, 3.5)
  assert.equal(b.braveryUntil, 4)
  const tenacity = (b.stats.tenacity ?? 0) + 25 + 20
  applyControl(a, b, { stun: 1 }, 3)
  close(b.ccUntil, 3 + 100 / (100 + tenacity))
  for (let t = 1 + tick; t <= 6; t += tick) upkeep(b, t, tick)
  close(b.healing, b.max * 0.065)
})

test('a protective Maco heals instead of damaging with the same gem. Zinx heals allies and Muriel can refund cooldowns', () => {
  const a = actor('maco'),
    ally = actor('murdock'),
    enemy = actor('steel')
  ally.hp = ally.max / 2
  a.support = true
  fire(a, enemy, 'primary', 0, [a, ally])
  close(ally.healing, 150 + ally.max * 0.03)
  assert.equal(a.damage, 0)
  a.support = false
  const after = ally.hp
  fire(a, enemy, 'primary', 10, [a, ally])
  assert.equal(after, ally.hp)
  assert.ok(a.damage > 0)
  const z = actor('zinx', { items: ['everbloom'] })
  fire(z, enemy, 'alternative', 0, [z, ally])
  assert.ok(ally.hp > after)
  assert.equal(ally.everbloomUntil, 2)
  const m = actor('muriel', { augment: 'circuit-reset' })
  m.support = true
  ally.cd.secondary = 6
  fire(m, enemy, 'secondary', 1, [m, ally])
  assert.equal(ally.cd.secondary, 4.5)
  assert.equal(ally.shields.length, 1)
})

test('directed healing chooses seat zero, credits effective HP and falls back when full or unavailable', () => {
  const a = actor('zinx')
  const ally = actor('murdock')
  const weak = actor('grux')
  const enemy = actor('steel')
  a.index = 1
  a.aidFocus = ally.index = 0
  weak.index = 2
  const team = [a, ally, weak]
  ally.hp -= 10
  weak.hp = weak.max / 4
  fire(a, enemy, 'alternative', 0, team)
  assert.equal(weak.healing, 0)
  assert.deepEqual(Object.values(a.given), [{ seat: 0, healing: 10, shielding: 0 }])
  weak.blight = 15
  const expected = 210 * (1 + 0.5 * 0.75) * 0.55
  fire(a, enemy, 'alternative', 10, team)
  close(a.given[2].healing, expected)
  close(weak.healing, expected)
  ally.hp = 0
  fire(a, enemy, 'alternative', 20, team)
  assert.ok(a.given[2].healing > expected)
  assert.equal(a.given[0].healing, 10)
  weak.hp = weak.max
  const before = a.given[2].healing
  fire(a, enemy, 'alternative', 30, [weak, a])
  assert.equal(a.given[2].healing, before)
})

test('a directed Maco gem heals instead of attacking, while the leap shield stays on Maco', () => {
  const a = actor('maco')
  const ally = actor('steel')
  const b = actor('murdock')
  a.targets = Array(10).fill(0)
  b.index = 0
  a.index = 6
  ally.index = 5
  a.aidFocus = ally.index
  a.support = false
  ally.hp -= 50
  fire(a, b, 'primary', 0, [a, ally])
  assert.equal(a.damage, 0)
  assert.equal(a.targets[0], 0)
  assert.equal(a.given[5].healing, 50)
  fire(a, b, 'primary', 8, [a, ally])
  assert.equal(a.targets[0], 1)
  assert.ok(a.damage > 0)
  a.support = true
  ally.hp -= 200
  fire(a, b, 'secondary', 10, [a, ally])
  assert.equal(a.shields.length, 1)
  assert.equal(ally.shields.length, 0)
  assert.equal(a.given[5].shielding, 0)
})

test('targeting an ally can deliver shields before damage and never grants new skills', () => {
  const b = actor('steel')
  const ally = actor('murdock')
  ally.index = 7
  assert.ok(!canDirectAid(player('dekker')))
  assert.ok(!canDirectAid(player('steel')))
  for (const a of [actor('muriel'), actor('dekker', { augment: 'polarity-strike' })]) {
    assert.ok(canDirectAid(a.p))
    a.index = 5
    a.aidFocus = ally.index
    a.support = false
    fire(a, b, 'ultimate', 0, [a, ally])
    assert.equal(a.shields.length, 0)
    assert.ok(a.given[7].shielding > 0)
    assert.equal(a.given[7].shielding, ally.shields.at(-1).amount)
    assert.equal(a.given[7].healing, 0)
    upkeep(ally, 5, tick)
    assert.equal(ally.shields.length, 0)
    assert.ok(a.given[7].shielding > 0)
  }
})

test('team crests give credit for all helped allies, excluding deaths, overhealing and the wearer', () => {
  const ally = actor('murdock')
  const full = actor('maco')
  const dead = actor('riktor')
  ally.index = 1
  full.index = 2
  dead.index = 3
  dead.hp = 0
  ally.hp -= 30
  for (const id of ['tranquility', 'sanctification']) {
    const a = actor('steel', { crest: id })
    a.index = 0
    a.hp = a.max / 2
    crest(a, actor('gideon'), 0, [a, ally, full, dead])
    const shielding = 150 + 0.08 * a.max
    assert.deepEqual(
      Object.values(a.given),
      id === 'tranquility'
        ? [{ seat: 1, healing: 30, shielding: 0 }]
        : [
            { seat: 1, healing: 0, shielding },
            { seat: 2, healing: 0, shielding },
          ],
    )
  }
})

test('Primal burn refreshes without stacking or triggering itself and intensifies below 25% health', () => {
  const a = actor('murdock'),
    b = actor('steel')
  b.stats.healthRegen = 0
  a.primal = true
  strike(a, b)
  strike(a, b, 1)
  const after = a.damage
  for (let t = 1 + tick; t <= 6; t += tick) upkeep(b, t, tick)
  close(a.damage - after, 4 * (30 + 2 * a.p.level))
  b.hp = b.max * 0.2
  strike(a, b, 7)
  const before = a.damage
  upkeep(b, 7 + tick, tick)
  close(a.damage - before, 1.5 * tick * (30 + 2 * a.p.level))
})

test('Resolution uses built maximum mana for its on-hit and Xyris uses the entered unit count', () => {
  const a = actor('murdock', { items: ['resolution'], eternal: 'xyris', conditions: { unitKills: 400 } }),
    b = actor('steel')
  b.stats.physicalArmor = 0
  a.mana = 0
  strike(a, b)
  const boosted = a.damage
  a.p.items = []
  a.p.eternal = ''
  strike(a, b, 1)
  const unboosted = a.damage - boosted
  close(boosted, (unboosted + 0.025 * a.stats.mana) * 1.19)
})
