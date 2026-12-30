import { strict as assert } from 'node:assert'
import test from 'node:test'
import { blessingCoverage } from '../blessing-catalog.js'
import { attackInterval, basic, heal } from '../combat-effects.js'
import {
  blessingArmor,
  blessingCast,
  blessingDash,
  blessingDot,
  blessingFactor,
  blessingLifesteal,
  blessingMove,
  blessingPenetration,
  blessingPower,
  blessingRegen,
  blessingSpeed,
  blessingTakedown,
  marrowRatio,
} from '../fight-blessings.js'
import { basicHit } from '../fight-profile.js'
import { advance, close, db, fighter, fire, spell } from '../qa/fight-fixture.js'

const noCrit = () => 0.999
function actor(eternal = '', first = '', second = '', options = {}) {
  const a = fighter(0, 0, 'murdock', { eternal, minors: [first, second], ...options })
  a.stats.physicalArmor = 0
  a.combo = []
  a.procs = a.refunds = 0
  a.rng = noCrit
  return a
}
function enemy(eternal = '', first = '', second = '', options = {}) {
  const b = actor(eternal, first, second, options)
  b.index = 5
  b.x = 250
  return b
}
function strike(a, b, t = 0) {
  basic(a, b, t, noCrit, [b])
}
function factor(a, b, t = 0, kind = 'physical', slot = 'basic') {
  return blessingFactor(a, b, t, kind, slot)
}
const cases = Object.entries(db.blessings.eternals)

test('each Eternal and minor has exactly one reviewed scope entry', () => {
  const ids = cases.flatMap(([id, e]) => [id, ...e.minor.flat().map((m) => m.id)])
  assert.equal(ids.length, 112)
  assert.deepEqual(Object.keys(blessingCoverage).sort(), ids.sort())
  for (const { status, note } of Object.values(blessingCoverage)) {
    assert.ok(['modeled', 'stats', 'partial', 'outside'].includes(status))
    assert.ok(note.length > 10)
  }
})

test('all 144 legal pairs process casts, hits, takedowns and recovery without changing shared profiles', () => {
  for (const [id, e] of cases) {
    for (const first of e.minor[0])
      for (const second of e.minor[1]) {
        const a = actor(id, first.id, second.id)
        const b = enemy()
        a.allies = [a]
        a.foes = [b]
        const before = structuredClone([a.p, a.stats])
        fire(a, b, 'alternative', 0)
        strike(a, b, 0.125)
        advance(a, 0.125, 0.5)
        b.hp = 1
        strike(a, b, 0.5)
        advance(a, 0.5, 4)
        for (const n of [
          a.damage,
          a.hp,
          a.max,
          a.mana,
          a.healing,
          attackInterval(a, 4),
          blessingPower(a, 'physical'),
          blessingArmor(a, 'physical', 4),
          blessingMove(a, 4),
        ])
          assert.ok(Number.isFinite(n), `${id} ${first.id} ${second.id}`)
        assert.deepEqual([a.p, a.stats], before)
      }
  }
})

test('Aion regen and Arcane Resonance accelerate basics, while Sacrifice restores mana over five seconds', () => {
  const a = actor('aion', 'sacrifice', 'arcane-resonance')
  const b = enemy()
  a.mana -= 200
  fire(a, b, 'alternative', 0)
  const after = a.mana
  const base = a.cd.alternative
  a.cd.ultimate = 30
  advance(a, 0, 5)
  close(a.mana, after + 5 + 0.03 * (a.stats.mana - after))
  close(a.cd.alternative, base - 0.03)
  assert.equal(a.cd.ultimate, 30)
  a.mana -= 100
  const missing = a.stats.mana - a.mana
  blessingTakedown(a, true, 5, heal)
  advance(a, 5, 10)
  close(a.mana, a.stats.mana - 0.75 * missing + 2.875)
})

test('Perfection follows health and Runic Focus replaces the entered mana percentage', () => {
  const a = actor('aion', '', 'perfection')
  a.hp = a.max / 2
  a.cd.primary = 6
  advance(a, 0, 1)
  close(a.cd.primary, 6.2)
  const b = actor('aion', '', 'runic-focus', { conditions: { currentMana: 100 } })
  b.stats.magicalPower = 115
  b.mana = b.stats.mana * 0.5
  close(blessingPower(b, 'magical'), -7.5)
})

test('Demiurge counts occupied items and chooses the Tri-Core damage type from the seeded roll', () => {
  const a = actor('demiurge', 'tri-core', 'bloatware', { items: ['codex', 'codex', '', '', '', ''] })
  const b = enemy()
  close(factor(a, b), 1.01)
  close(factor(b, a), 0.985)
  const control = actor('demiurge', '', 'bloatware', { items: a.p.items })
  strike(control, enemy())
  strike(a, b)
  close(a.damage - control.damage, (control.damage / 1.01) * 0.05)
  const capped = actor('demiurge', '', 'memory-leak', { conditions: { manaCharges: 399 } })
  fire(capped, b, 'alternative', 0)
  close(blessingMove(capped, 1), 1.04)
})

test('Exarch amplifies eligible recipients once, tracks heal range and does not trigger on regeneration', () => {
  const a = actor('exarch', 'revelation', 'fervour')
  const c = actor('exarch', 'preservation')
  const far = actor()
  c.index = 1
  far.index = 2
  c.x = 1000
  far.x = 1001
  a.allies = [a, c, far]
  for (const ally of a.allies) ally.hp -= 100
  const b = enemy()
  heal(c, 5, 0)
  assert.equal(c.exarchUntil, undefined)
  strike(a, b)
  close(a.healing, 11)
  close(c.healing, (5 + 11) * 1.1)
  close(a.given[1].healing, 12.1)
  assert.equal(far.healing, 0)
  close(blessingSpeed(c, 1), 1.1)
  close(blessingSpeed(c, 4), 1)
  a.cd.primary = 8
  fire(a, b, 'alternative', 1)
  close(a.cd.primary, 7.7)
  close(a.cd.alternative, 1 + spell(a, 'alternative').cooldown - 0.3)
  const marked = actor('exarch', '', '', { conditions: { 'major-exarch-active': 1 } })
  marked.exarchUntil = 4
  close(blessingSpeed(marked, 0), 1)
})

test('Delayed Fate defers exactly 20% without replaying the spell or duplicating a takedown', () => {
  const a = actor('xyris', 'dominance')
  const b = enemy('exarch', '', 'delayed-fate')
  const ref = actor('xyris', 'dominance')
  fire(ref, enemy(), 'alternative', 0)
  fire(a, b, 'alternative', 0)
  close(a.damage, 0.8 * ref.damage)
  advance(b, 0, 1.5)
  close(a.damage, 0.9 * ref.damage)
  advance(b, 1.5, 4)
  close(a.damage, ref.damage)
  assert.equal(b.fate, null)
  strike(a, b, 4)
  assert.equal(b.fate, null)
  fire(a, b, 'alternative', 5)
  b.hp = 1
  advance(b, 5, 8)
  assert.equal(b.hp, 0)
  assert.equal(a.earnedTakedowns, 1)
})

test('Idrisil grants a four-second shield on crossing 30%, removes the armor bonus and respects readiness', () => {
  const a = actor()
  const b = enemy('idrisil', 'mending', 'icy-touch')
  b.stats.physicalArmor = 115
  b.hp = 0.3 * b.max + 1
  strike(a, b)
  close(b.shields[0].amount, 172.5)
  close(blessingArmor(b, 'physical', 0), -15)
  const missing = b.max - b.hp
  advance(b, 0, 3)
  close(b.max - b.hp, missing * (1 - 0.055))
  advance(b, 3, 4)
  assert.equal(b.shields.length, 0)
  b.hp = b.max / 2
  close(blessingArmor(b, 'physical', 32.5), 0)
  const disabled = enemy('idrisil', '', '', { conditions: { 'major-idrisil-ready': 0 } })
  disabled.hp = disabled.max * 0.3 + 1
  strike(a, disabled)
  assert.equal(disabled.shields.length, 0)
})

test('Cold Hearted and Icy Touch stack independently, Diamond Tip scales penetration rather than adding flat points', () => {
  const a = actor('idrisil', 'cold-hearted', 'icy-touch')
  const b = enemy()
  for (let n = 0; n < 5; n++) {
    strike(a, b, n / 8)
    strike(b, a, n / 8)
  }
  close(blessingMove(b, 1), 0.88)
  close(blessingMove(b, 2.5), 1)
  close(blessingSpeed(b, 2.5), 0.88)
  close(blessingSpeed(b, 3.5), 1)
  const pen = actor('idrisil', '', 'diamond-tip', { items: ['infernum', 'mutilator', 'codex'] })
  pen.stats.physicalPenetration = 20
  pen.stats.hybridPenetration = 5
  close(blessingPenetration(pen, 'physical'), 2)
})

test('Knell steals armor while the target lives, caps Rust on Peal, and expires together with Frequency', () => {
  const a = actor('knell', 'frequency', 'peal')
  const b = enemy()
  b.stats.physicalArmor = 100
  strike(a, b)
  close(blessingArmor(a, 'physical', 1), 3.92)
  close(blessingSpeed(a, 1), 1.02)
  fire(a, b, 'ultimate', 1)
  advance(a, 1, 1.625)
  assert.equal(b.rustStacks, 1)
  advance(a, 1.625, 1.75)
  assert.equal(b.rustStacks, 4)
  close(blessingArmor(a, 'physical', 2), 15.68)
  close(blessingSpeed(a, 2), 1.08)
  close(blessingSpeed(a, 5.75), 1)
  close(blessingArmor(a, 'physical', 5.75), 0)
  const c = actor('knell', 'dampening', 'fracture')
  b.x = 1101
  close(factor(b, c), 0.9)
  for (let n = 0; n < 4; n++) strike(c, b, 5 + n / 8)
  close(factor(c, b, 6), 1.066)
})

test('Patina needs ten seconds out of damage before granting its shield and movement boost', () => {
  const a = actor('knell', 'patina')
  advance(a, 0, 9.875)
  assert.equal(a.shields.length, 0)
  advance(a, 9.875, 10)
  close(a.shields[0].amount, 200)
  close(blessingMove(a, 10), 1.03)
  fire(enemy(), a, 'alternative', 10)
  close(blessingMove(a, 10.1), 1)
  advance(a, 10, 19)
  assert.equal(a.shields.length, 0)
})

test('Krix ranges include 1200, Cannibalism grants max health per takedown and Voracity heals on kills only', () => {
  const a = actor('krix', 'voracity', 'cannibalism')
  a.hp -= 200
  const starting = a.max
  blessingTakedown(a, false, 0, heal)
  close(a.max, starting + 25)
  close(a.healing, 0)
  blessingTakedown(a, true, 1, heal)
  close(a.healing, (starting + 50) * 0.0075)
  const b = actor('krix', '', 'feeding-frenzy')
  b.foes = [enemy(), enemy(), enemy()]
  b.foes[1].x = 1200
  b.foes[2].x = 1201
  close(blessingSpeed(b, 1), 1 + 20 / b.stats.attackSpeed)
})

test('Lotus grants one seeded reward per takedown, Flawless heals once despite splash', () => {
  const a = actor('lotus', 'flawless', 'immaculate', { hero: 'yurei' })
  const b = enemy()
  const c = enemy()
  a.hp -= 100
  fire(a, b, 'alternative', 0, [a], [b, c])
  close(a.healing, 8)
  close(factor(b, a), 0.9)
  const starting = a.max
  for (const value of [0, 0.25, 0.5, 0.75]) {
    a.rng = () => value
    blessingTakedown(a, false, 0, heal)
  }
  close(a.max, 1.0125 * starting)
  close(a.lotusHaste, 4)
  close(blessingMove(a, 1), 1.0075)
  close(factor(a, b), 1.01)
  const d = actor('lotus', 'masterpiece', 'prima-donna', { conditions: { masterpiece: 2 } })
  d.rng = () => 0.3
  blessingTakedown(d, false, 1, heal)
  close(factor(d, b, 2), 1.1 * 1.12)
  close(factor(b, d, 2), 1.06)
  close(factor(d, b, 13), 1.1)
  close(blessingMove(d, 13), 1 / 1.1)
  const e = actor('lotus', '', 'fragrance')
  close(factor(e, b, 0, 'true'), 1.12)
  close(factor(e, b, 0, 'magical'), 1.04)
  b.x = 801
  close(factor(e, b, 0, 'true'), 1)
})

test('Marrow uses level-specific missing-health ceilings, area multipliers, timed kill boost and expiring Blood Bank', () => {
  const a = actor('marrow', 'blood-bank', 'roses')
  const b = enemy()
  a.hp = a.max / 2
  close(marrowRatio(a, 'basic', 0), 0.195)
  close(marrowRatio(a, 'alternative', 0), 0.195 * 0.65)
  blessingTakedown(a, false, 0, heal)
  close(marrowRatio(a, 'basic', 0), 0.195)
  blessingTakedown(a, true, 0, heal)
  close(marrowRatio(a, 'basic', 1), 0.195 * 1.5)
  close(marrowRatio(a, 'basic', 8), 0.195)
  strike(a, b, 1)
  close(blessingLifesteal(a, 2), 0.75 * Math.floor(a.damage / 100))
  close(blessingLifesteal(a, 4), 0)
  const c = actor('marrow', 'leech', 'jealousy')
  c.foes = [b]
  b.foes = [c]
  b.stats.healthRegen = 5
  close(blessingRegen(c), 2 * b.base.healthRegen)
  close(blessingRegen(b), -Math.min(5, 2 * b.base.healthRegen))
  c.hp = c.max * 0.2
  close(factor(c, b), 1.08)
  const d = actor('marrow', 'taste-of-iron', 'the-maw')
  blessingDot(d, b, 0)
  close(factor(d, b, 1), 1.06)
  close(factor(d, b, 3), 1)
  b.hp = 0.3 * b.max
  strike(d, b, 3)
  close(d.damage, 1.1 * d.stats.physicalPower)
})

test('Nihil refreshes Doom and keeps earned power while separate Adaptive Plating stacks expire out of combat', () => {
  const a = actor('nihil', 'mana-siphon', 'adaptive-plating')
  const b = enemy()
  a.mana -= 200
  fire(a, b, 'alternative', 0)
  close(b.stats.mana - b.mana, 10 + 0.01 * b.stats.mana)
  advance(a, 0, 2.875)
  close(blessingPower(a, 'physical'), 0)
  strike(a, b, 2.875)
  advance(a, 2.875, 3)
  const amount = 1 + 0.175 * 17
  close(blessingPower(a, 'physical'), amount)
  close(blessingPower(a, 'magical'), 2 * amount)
  close(blessingArmor(a, 'physical', 3), amount)
  a.stats.physicalArmor = 100
  strike(b, a, 3)
  close(blessingArmor(a, 'physical', 3), amount + 1)
  close(blessingArmor(a, 'magical', 3), amount)
  advance(a, 3, 8)
  close(blessingArmor(a, 'physical', 8), amount)
  blessingTakedown(a, false, 8, heal)
  close(blessingPower(a, 'physical'), amount + 0.175)
})

test('Growing Threat uses match minute once and Inescapable catches movement casts', () => {
  const a = actor('nihil', 'growing-threat', 'inescapable')
  const b = enemy('weald', '', 'wind-rider')
  a.minute = 15
  close(factor(a, b), 1)
  a.minute = 16
  close(factor(a, b), 1.12)
  close(marrowRatio(a, 'basic', 0), 0.05)
  const entered = actor('nihil', 'growing-threat', '', { conditions: { minutes: 16 } })
  entered.minute = 0
  close(factor(entered, b), 1.12)
  close(marrowRatio(entered, 'basic', 0), 0)
  b.foes = [a]
  blessingDash(b, 0)
  close(blessingSpeed(b, 0), 1 + 33 / b.stats.attackSpeed)
  close(blessingMove(b, 0), 0.75)
  close(blessingMove(b, 1.75), 1)
  close(blessingSpeed(b, 4), 1)
  const c = actor('nihil', 'from-the-abyss')
  c.hidden = 1.5
  c.hp -= 100
  advance(c, 0, 1)
  close(c.healing, 0.008 * c.max)
})

test('Pilow applies Diffusion by range, Neurotoxin by stack, and expires Convection and Bioluminescence', () => {
  const a = actor('pilow', 'diffusion', 'neurotoxin')
  const b = enemy()
  const c = enemy()
  b.x = 975
  c.x = 976
  for (let n = 0; n < 4; n++) blessingCast(a, { slot: 'primary' }, 0, [a], [b, c])
  close(factor(b, a, 4), 0.88)
  close(factor(c, a, 4), 1)
  close(factor(a, b, 4), 1.045)
  close(factor(a, b, 5), 1)
  const d = actor('pilow', 'bioluminescence', 'convection')
  b.x = 300
  d.foes = [b]
  fire(d, b, 'alternative', 6)
  close(blessingArmor(d, 'physical', 6), 4)
  close(blessingArmor(d, 'physical', 9.5), 0)
  close(factor(c, b, 7), 1.03)
  close(factor(c, b, 10), 1)
  const e = actor('pilow', 'harmonic-currents', 'lil-sucker')
  e.hp -= 200
  e.mana -= 100
  fire(e, b, 'alternative', 8)
  strike(e, b, 8)
  close(blessingMove(e, 9), 1.02)
  close(blessingMove(b, 9), 0.98)
  advance(e, 8, 11)
  close(e.healing, 5)
  close(e.stats.mana - e.mana, 0.975 * (100 + spell(e, 'alternative').cost))
})

test('Satariel starts from entered stacks, applies Risen once and stops at six Fearless stacks', () => {
  const a = actor('satariel', 'risen', 'rite', { conditions: { fearless: 2 } })
  const b = enemy()
  const base = a.max
  fire(a, b, 'alternative', 0)
  close(a.hp, base - 50)
  blessingTakedown(a, true, 1, heal)
  close(a.max, (base * (0.94 - 3 * 0.075)) / (0.94 - 2 * 0.075))
  close(marrowRatio(a, 'basic', 1), 0.15)
  close(blessingSpeed(a, 1), 1.16 / 1.12)
  close(blessingPower(a, 'physical'), (a.stats.physicalPower * 0.04) / 1.12)
  for (let i = 0; i < 8; i++) blessingTakedown(a, true, 2, heal)
  assert.equal(a.fearGain, 4)
  assert.ok(a.hp <= a.max)
  const c = actor('satariel', 'hellfire-strikes', 'psychosis')
  const d = enemy()
  c.foes = [b, d]
  d.x = 500
  close(factor(c, b), 1.084)
  close(factor(c, d), 0.9)
  strike(c, b)
  close(c.damage, 1.084 * basicHit(c, b) + 1.5 + 1.25 * c.p.level)
})

test('Area damage reductions apply to radial and piercing spells even against a lone target', () => {
  const mane = enemy('thraex', '', 'golden-mane')
  const surface = enemy('vermis', '', 'sub-surface')
  for (const hero of ['faith', 'kaelen', 'narbash', 'neon']) {
    const caster = fighter(0, 0, hero)
    const slot = hero === 'neon' ? 'ultimate' : 'alternative'
    close(factor(caster, mane, 0, 'magical', slot), 1)
    close(factor(caster, surface, 0, 'magical', slot), 0.93)
    close(factor(caster, mane), 0.92)
    close(factor(caster, surface), 1)
  }
})

test('Thraex grants Rallying Roar in range, favors isolation and distinguishes area from targeted damage', () => {
  const a = actor('thraex', 'alphas-court', 'rallying-roar')
  const b = enemy('thraex', '', 'golden-mane')
  const c = actor()
  c.x = 1500
  a.allies = [a, c]
  close(factor(a, b), 1.06 * 0.92)
  close(factor(a, b, 0, 'physical', 'alternative'), 1.06)
  fire(a, b, 'ultimate', 0, a.allies)
  close(blessingMove(c, 1), 1.25)
  close(blessingMove(c, 4), 1)
  c.x = 800
  close(factor(a, b), 0.92)
  const d = actor('thraex', 'savage-strikes', 'ferocity')
  d.hp -= 100
  strike(d, b)
  // The attack applies Thraex’s mark before the Savage Strikes bonus.
  close(d.healing, 8.3 * 1.102)
  strike(d, b, 1)
  close(d.healing, 3 * 8.3 * 1.102)
  close(blessingSpeed(d, 2), 1.02)
  close(blessingSpeed(d, 6), 1)
  const e = enemy('vermis', '', 'sub-surface')
  close(factor(a, e, 0, 'physical', 'alternative'), 0.93)
  close(factor(a, e), 1)
})

test('Mind Rot burns once per cast on each target, Tithe respects its cap and Phylactery resets only after 20s', () => {
  const a = actor('vesh', 'tithe-of-death', 'mind-rot', { hero: 'yurei', conditions: { takedowns: 14 } })
  a.mana -= 300
  const b = enemy()
  const c = enemy()
  fire(a, b, 'alternative', 0, [a], [b, c])
  for (const target of [b, c]) {
    assert.equal(target.burns.length, 3)
    const total = target.burns.reduce((sum, v) => sum + v.dps * 3, 0)
    const per = (target.max - target.hp) / 3
    close(total, 0.07 * per * 3 + 0.02 * (target.max - per))
  }
  const before = a.mana
  blessingTakedown(a, true, 0, heal)
  close(a.mana, before + 0.15 * a.stats.mana)
  blessingTakedown(a, true, 0, heal)
  a.cd.primary = 6
  advance(a, 0, 1)
  close(a.cd.primary, 6 - 2 / 128)
  const d = actor('vesh', '', 'phylactery')
  d.cd.primary = 10
  fire(d, b, 'ultimate', 0)
  const initial = d.cd.ultimate
  close(d.shields[0].amount, 0.12 * d.stats.mana)
  advance(d, 0, 4)
  close(d.cd.primary, 7)
  close(d.cd.ultimate, initial - 3)
  fire(d, b, 'ultimate', 5)
  assert.equal(d.shields.length, 0)
  fire(d, b, 'ultimate', 20)
  assert.equal(d.shields.length, 1)
  const e = actor('vesh', '', 'millennia')
  e.minute = 20
  close(factor(e, b, 0, 'physical', 'ultimate'), 1.15)
})

test('Barkskin has its own cooldown while Dryad refunds only basic skills and Taproot heals', () => {
  const a = actor('weald', 'dryads-boon', 'taproot')
  const b = enemy('weald', '', 'barkskin')
  a.cd = { primary: 4, ultimate: 90 }
  a.hp -= 100
  strike(a, b)
  strike(a, b, 0.5)
  close(a.cd.primary, 3.7)
  close(a.cd.ultimate, 90)
  close(a.healing, 2)
  close(b.damage, 21)
  strike(a, b, 1)
  close(b.damage, 42)
})

test('Dominance grants a damage assist only once, while unit kills remain separate from takedowns', () => {
  const a = actor('xyris', 'dominance', 'bone-collector', { conditions: { unitKills: 99 } })
  const b = enemy()
  const c = actor()
  a.hp -= 200
  strike(a, b)
  b.hp = 1
  strike(c, b, 3)
  close(a.healing, 130)
  assert.equal(a.p.conditions.unitKills, 99)
  assert.equal(a.stats.critChance ?? 0, 0)
  const d = actor('xyris', '', 'bone-collector', { conditions: { unitKills: 100 } })
  close(d.stats.critChance, 10)
  const e = actor('xyris', '', 'cull-the-weak')
  e.mana -= 100
  blessingTakedown(e, true, 4, heal)
  close(e.stats.mana - e.mana, 98.75)
})
