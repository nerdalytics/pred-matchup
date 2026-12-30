import { strict as assert } from 'node:assert'
import test from 'node:test'
import { progressionText } from '../progression-text.js'
import { basic } from '../combat-effects.js'
import { blessingFactor, blessingTakedown, marrowRatio } from '../fight-blessings.js'
import { prune } from '../loadout.js'
import { player } from '../match.js'
import { timelineFor } from '../progress-timeline.js'
import { projectHeroes } from '../project-heroes.js'
import { advance, close, db, fighter, fire } from '../qa/fight-fixture.js'
import { calculate } from '../scaling.js'
import { buildStats } from '../stats.js'

function project(hero, options = {}, factor = 1, minute = 0) {
  const p = { ...player(hero), level: 18, ...structuredClone(options) }
  const timeline = timelineFor(db, p, p, minute, factor)
  const rows = new Map()
  projectHeroes(db, p, timeline, (owner, id, detail, source) =>
    rows.set(id, { text: progressionText(db, owner, id, detail), source }),
  )
  const c = p.conditions
  prune(db, p)
  assert.deepEqual(p.conditions, c, 'all estimates have a valid matching control')
  const { base, total } = buildStats(db, p)
  return { p, c, rows, base, total, timeline }
}

test('Gadget counts damaging activations, farm, takedowns and empowered mines once', () => {
  const saved = { unitKills: 0, takedowns: 2 }
  const { c, rows, total } = project('gadget', { augment: 'blast-zone', eternal: 'nihil', conditions: saved })
  assert.equal(c.fda, 60 * 5 + 2 * 20 + 15 * 3)
  assert.equal(rows.get('gadget').source, 'mixed')
  assert.equal(total.magicalPower, Math.floor(c.fda / 6))
  assert.deepEqual(saved, { unitKills: 0, takedowns: 2 })
  assert.ok(project('gadget', { role: 'Support' }).c.fda < project('gadget', { role: 'Midlane' }).c.fda)
  for (const fda of [0, 71]) {
    for (const factor of [0.6, 1, 1.4]) {
      const x = project('gadget', { conditions: { fda } }, factor)
      assert.equal(x.c.fda, fda)
      assert.equal(x.rows.get('gadget').source, 'recorded')
      assert.equal(x.total.magicalPower ?? 0, Math.floor(fda / 6))
    }
  }
})

test('Sevarog earns only ability kills and any Unholy Pursuit souls, applying the proper tier', () => {
  const { base, total, c } = project('sevarog', { conditions: { unitKills: 200 }, augment: 'unholy-pursuit' })
  assert.equal(c.souls, 130 + 15)
  close(total.health - base.health, 2 * c.souls + 300)
  const locked = project('sevarog', { conditions: { souls: 160 } })
  close(locked.total.health - locked.base.health, 970)
  assert.equal(project('sevarog', { conditions: { souls: 0 } }).c.souls, 0)
})

test('Feng Mao tiers replace one another and the 40% bonus scales once in combat and previews', () => {
  for (const [uniqueTakedowns, flat] of [
    [0, 0],
    [1, 3],
    [2, 3],
    [3, 7],
    [4, 7],
    [5, 12],
  ]) {
    const { p, total } = project('feng-mao', { items: ['malady'], conditions: { uniqueTakedowns } })
    const bonus = flat ? flat + 0.4 * 11 : 0
    close(total.physicalPenetration, 11 + bonus)
    const preview = calculate(db, p).filter((row) => row.slot === 'passive')
    if (flat) close(preview.find((row) => row.base === flat).value, bonus)
  }
  assert.equal(project('feng-mao', { eternal: 'nihil', conditions: { takedowns: 0 } }).c.uniqueTakedowns, 0)
  assert.ok(project('feng-mao').c.uniqueTakedowns > 0)
})

test('Akeron respects the disabled bite and legacy bonus HP. Zarus adds separate Coliseum and Ascended gains', () => {
  assert.ok(project('akeron').c.consumeHealth > 0)
  assert.equal(project('akeron', { augment: 'roar-of-torment' }).c.consumeHealth, undefined)
  const legacy = project('akeron', { conditions: { extraHealth: 125 } })
  assert.equal(legacy.c.consumeHealth, undefined)
  close(legacy.total.health - legacy.base.health, 125)
  const both = project('akeron', { conditions: { extraHealth: 20, consumeHealth: 100 } })
  close(both.total.health - both.base.health, 120)
  const z = project('zarus', { augment: 'the-ascended', conditions: { coliseumPower: 11 } }, 0.6, 35)
  close(z.total.physicalPower - z.base.physicalPower, 46)
  close(z.total.health - z.base.health, 175)
  assert.ok(project('zarus').c.coliseumPower > 0)
})

test('Augments bind their own progress field and support explicit zero', () => {
  for (const [hero, augment] of [
    ['dekker', 'nothin-but-net'],
    ['faith', 'soul-shards'],
    ['iggy-scorch', 'hold-this'],
    ['neon', 'ram'],
    ['revenant', 'spectral-bounty'],
    ['sparrow', 'endless-hunt'],
    ['valmont', 'sanguine-banquet'],
    ['zarus', 'the-ascended'],
  ]) {
    const key = augment === 'hold-this' ? 'molotovHits' : `augment-${hero}-${augment}`
    const { c, rows } = project(hero, { augment })
    assert.ok(c[key] > 0, augment)
    assert.equal(rows.get(augment).source, 'estimated')
    assert.equal(project(hero, { augment, conditions: { [key]: 0 } }).c[key], 0)
    assert.equal(project(hero).c[key], undefined)
  }
  const jungle = project('valmont', { augment: 'sanguine-banquet', role: 'Jungle' })
  assert.equal(
    jungle.c['augment-valmont-sanguine-banquet'],
    jungle.timeline.events('siege') + 10 * jungle.timeline.events('kills'),
  )
})

test('Molotov uses prior hits on the first cast and earns a new stack for the next cast', () => {
  function damage(molotovHits) {
    const a = fighter(0, 0, 'iggy-scorch', { augment: 'hold-this', conditions: { molotovHits } })
    const b = fighter(5, 250, 'murdock')
    fire(a, b, 'alternative', 0)
    const first = b.max - b.hp
    fire(a, b, 'alternative', 0.125)
    close(b.max - b.hp, 2 * first + 5)
    return first
  }
  close(damage(3) - damage(0), 15)
})

test('Xyris and Bone Collector use the same whole-match kill total and respect an explicit zero', () => {
  const options = { eternal: 'xyris', minors: ['', 'bone-collector'] }
  const estimate = project('sparrow', options)
  assert.ok(estimate.c.unitKills > 100)
  for (const unitKills of [0, 99, 100, 500]) {
    const { rows, total } = project('sparrow', { ...options, conditions: { unitKills } })
    assert.equal(rows.get('bone-collector').source, 'recorded')
    assert.equal(total.critChance ?? 0, unitKills >= 100 ? 10 : 0)
    if (unitKills === 500) assert.match(rows.get('xyris').text, /19% damage/)
  }
})

test('Lotus splits the remaining rolls among unrecorded outcomes. Saved damage and new damage add once', () => {
  const options = { eternal: 'lotus', conditions: { lotusDamage: 3, lotusSpeed: 0 } }
  const { c, rows, timeline, p } = project('gideon', options)
  assert.equal(c.lotusDamage, 3)
  assert.equal(c.lotusSpeed, 0)
  assert.equal(c.lotusHaste + c.lotusHealth + 3, 15 + timeline.events('takedowns'))
  assert.equal(rows.get('lotus').source, 'mixed')
  assert.equal(project('gideon', p).rows.get('lotus').source, 'recorded')
  assert.equal(project('gideon', { eternal: 'lotus' }).rows.get('lotus').source, 'estimated')
  assert.equal(project('gideon', { eternal: 'lotus', conditions: { lotusHaste: 100 } }).c.lotusHealth, 0)
  const a = fighter(0, 0, 'gideon', p)
  const b = fighter(5, 250, 'murdock')
  a.rng = () => 0
  close(blessingFactor(a, b, 0, 'magical', 'primary'), 1.03)
  blessingTakedown(a, false, 0)
  close(blessingFactor(a, b, 1, 'magical', 'primary'), 1.04)
  close(blessingFactor(a, b, 1, 'true', 'primary'), 1)
})

test('Krix applies melee or ranged gains and Cannibalism applies 25 HP per takedown', () => {
  for (const [hero, hp] of [
    ['steel', 5],
    ['sparrow', 2],
  ]) {
    const { base, total, c } = project(hero, { eternal: 'krix', minors: ['', 'cannibalism'] })
    close(total.health - base.health, c.krixHits * hp + c.takedowns * 25)
  }
  const krix = project('steel', { eternal: 'krix', conditions: { krixHits: 0 } })
  close(krix.total.health, krix.base.health)
})

test('Nihil starts without temporary Doom and Growing Threat respects a saved minute of zero', () => {
  const eternal = 'nihil'
  const minors = ['growing-threat', '']
  const b = fighter(5, 250, 'murdock')
  for (const [conditions, active] of [
    [{}, true],
    [{ minutes: 0 }, false],
  ]) {
    const { p, c } = project('gideon', { eternal, minors, conditions })
    assert.ok(c.takedowns > 0)
    assert.equal(c.doom, undefined)
    const a = fighter(0, 0, 'gideon', p)
    a.minute = 30
    close(blessingFactor(a, b, 0, 'magical', 'primary'), active ? 1.12 : 1)
    close(marrowRatio(a, 'basic', 0), 0)
    close(a.stats.omnivamp ?? 0, active ? 5 : 0)
  }
})

test('Mana, gold, river, takedowns and retained Fearless use distinct sources and caps', () => {
  const memory = { eternal: 'demiurge', minors: ['', 'memory-leak'] }
  assert.equal(project('eden', memory).c.manaCharges, undefined)
  assert.equal(project('gideon', memory, 1.4, 60).c.manaCharges, 400)
  const charges = project('gadget', memory).c.manaCharges
  assert.ok(charges > 0 && charges < 400)
  const glacier = project('steel', { eternal: 'idrisil', minors: ['', 'glacier'] })
  assert.equal(glacier.c.glacier, Math.floor(glacier.timeline.gold / 300))
  const vial = project('gideon', { eternal: 'aion', minors: ['bottomless-vial', ''] })
  assert.equal(vial.c.riverBuffs, vial.timeline.events('river'))
  const vesh = project('steel', { eternal: 'vesh', minors: ['tithe-of-death', ''] }, 1.4, 60)
  assert.equal(vesh.c.takedowns, 15)
  const { c, timeline } = project('steel', { eternal: 'satariel', minors: ['risen', ''] })
  assert.equal(c.fearless, Math.min(6, timeline.events('takedowns', 6)))
  assert.deepEqual(project('gideon', { eternal: 'knell', minors: ['frequency', ''] }).c, {})
})

test('Renna estimates Essence once across all sources and keeps any saved count', () => {
  const { c } = project('renna', { eternal: 'nihil', conditions: { takedowns: 17, unitKills: 250 } })
  assert.equal(c.essence, Math.floor((30 * 100) / 16))
  for (const essence of [0, 49, 100]) {
    const { c, rows } = project('renna', { conditions: { essence } }, 1.4)
    assert.equal(c.essence, essence)
    assert.equal(rows.get('renna').source, 'recorded')
  }
})

test('Renna gets extra waves in the same cast, extra ultimate pulses and a single Stupor health bonus', () => {
  function damage(slot, essence, end, hp = 10000) {
    const a = fighter(0, 0, 'renna', { conditions: { essence } })
    const b = fighter(5, 100, 'murdock')
    b.max = 10000
    b.hp = hp
    fire(a, b, slot, 0)
    advance(a, 0, end)
    return hp - b.hp
  }
  close(damage('alternative', 49, 1.5), 3 * 78)
  close(damage('alternative', 100, 1.5), 5 * 78)
  close(damage('alternative', 100, 3), 5 * 78)
  close(damage('ultimate', 49, 8), 10 * 96)
  close(damage('ultimate', 100, 6.5), 10 * 96)
  close(damage('ultimate', 100, 7.5), 12 * 96)
  close(damage('secondary', 29, 1.5, 5000), 170)
  close(damage('secondary', 60, 1.5, 5000), 170 + 0.02 * 5000)
})

test('Mortal Coil uses Essence for its radius and execute, while Communion keeps only the radius', () => {
  function orb(essence, augment = '', distance = 0) {
    const a = fighter(0, 0, 'renna', { augment, conditions: { essence } })
    const b = fighter(5, 100, 'murdock')
    b.max = 10000
    b.hp = 680
    fire(a, b, 'primary', 0)
    b.x += distance
    advance(a, 0, 0.5)
    return b
  }
  close(orb(29).hp, 680 - 210 / 8)
  close(orb(30).hp, 0)
  close(orb(9, '', 504).hp, 680)
  close(orb(10, '', 504).hp, 680 - 210 / 8)
  const b = orb(100, 'communion', 650)
  close(b.hp, 680 - 210 / 8)
  const ally = fighter(1, 600, 'murdock')
  ally.hp -= 200
  basic(ally, b, 0.5, () => 0.9, [b])
  close(ally.healing, 0.24 * ally.damage)
  assert.ok(ally.healing > 0)
})
