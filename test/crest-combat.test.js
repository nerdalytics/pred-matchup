import assert from 'node:assert/strict'
import test from 'node:test'
import { combatCrests, crestAction } from '../crest-combat.js'
import paths from '../data/crest-paths.json' with { type: 'json' }

function fighter(crest, changes = {}) {
  return {
    p: { crest, level: 18 },
    base: { physicalPower: 100, health: 1500 },
    stats: { physicalPower: 160, magicalPower: 100, mana: 500 },
    hp: 2000,
    max: 2000,
    ccUntil: 0,
    silenceUntil: 0,
    crestReady: 0,
    buff: {},
    debuff: {},
    ...changes,
  }
}
const target = fighter('')
const activate = (id, changes = {}, time = 0) => crestAction(fighter(id, changes), target, time)

test('each modeled final crest yields a valid activation without changing either fighter', () => {
  const all = paths.flatMap((path) => path.finals)
  assert.deepEqual([...combatCrests].sort(), all.sort())
  for (const id of combatCrests) {
    const actor = fighter(id, { hp: 300, ccUntil: 10, cyclone: 4, cycloneUntil: 6 })
    const before = structuredClone([actor, target])
    const action = crestAction(actor, target, 5)
    assert.ok(action.cooldown > 0, id)
    if (action.damage) assert.ok(['physical', 'magical', 'true'].includes(action.kind), id)
    if (action.buff) assert.ok(action.duration > 0, id)
    if (action.enemyBuff) assert.ok(action.enemyDuration > 0, id)
    if (action.shield) assert.ok(action.shieldSeconds > 0, id)
    assert.deepEqual([actor, target], before)
    assert.equal(activate(id, { crestReady: 15 }, 14.9), null, id)
  }
  for (const id of ['', ...paths.flatMap((p) => [p.start, p.middle])]) assert.equal(activate(id), null)
})

test('Pacifier treats exactly 20% HP as outside its execute window', () => {
  const p = fighter('pacifier')
  const enemy = fighter('', { hp: 400 })
  assert.equal(crestAction(p, enemy, 1), null)
  assert.equal(crestAction(p, enemy, 3).damage, 45)
  enemy.hp = 399
  assert.equal(crestAction(p, enemy, 1).damage, 112.5)
})

test('Marksman final choices distinguish total power, bonus power and caster-only damage', () => {
  assert.equal(activate('liberator'), null)
  const shield = activate('liberator', { hp: 1000 })
  assert.equal(shield.shield, 140)
  assert.equal(shield.shieldSeconds, 2.5)
  assert.ok(shield.cleanse)
  assert.deepEqual(activate('eviscerator', { crestReady: 2 }, 2), {
    cooldown: 90,
    duration: 6,
    buff: { speed: 20, omnivamp: 8, onHit: 16 },
  })
  const source = fighter('exodus')
  const hit = crestAction(source, target, 0)
  assert.equal(hit.damage, 138)
  assert.equal(hit.kind, 'magical')
  assert.equal(hit.stun, 0.1)
  assert.equal(hit.enemyBuff.owner, source)
  assert.equal(hit.enemyBuff.expose, 0.2)
  assert.equal(hit.enemyDuration, 1)
})

test('cleanses wait for a live debuff and trigger at full health', () => {
  for (const id of ['liberator', 'reclamation', 'brutallax', 'witchstalker']) {
    assert.equal(activate(id, { silenceUntil: 1, ccUntil: 2 }, 2), null)
    assert.equal(activate(id, { ccUntil: 1 }).cleanse, true)
    assert.equal(activate(id, { silenceUntil: 1 }).cleanse, true)
    for (const key of ['ground', 'expose', 'weaken', 'magicExpose'])
      assert.ok(activate(id, { debuff: { [key]: 0.2 } }).cleanse)
  }
  const hit = activate('witchstalker', { debuff: { ground: true } })
  assert.equal(hit.damage, 160)
  assert.equal(hit.heal, 160)
  assert.equal(activate('witchstalker', { hp: 500 }).damage, 80)
  assert.equal(activate('brutallax', { ccUntil: 1 }).buff.tenacity, 100)
  assert.equal(activate('reclamation', { ccUntil: 1 }).team, true)
})

test('health-gated defenses use the correct health, mana and healing bases', () => {
  for (const id of ['judgement', 'epoch', 'soulbearer', 'nyr-warboots', 'tranquility', 'sanctification'])
    assert.equal(activate(id), null)
  const hurt = { hp: 1500 }
  const hit = activate('judgement', hurt)
  assert.equal(hit.cooldown, 10)
  assert.equal(hit.damage, 134)
  assert.equal(hit.heal, 58)
  assert.equal(activate('judgement', { ...hurt, p: { crest: 'judgement', level: 1 } }).cooldown, 24)
  assert.equal(activate('soulbearer', hurt).shield, 135)
  assert.equal(activate('nyr-warboots', hurt).buff.regen, 60)
  assert.equal(activate('tranquility', hurt).heal, 220)
  assert.equal(activate('sanctification', hurt).shield, 310)
  assert.equal(activate('epoch', { hp: 500 }).duration, 2.5)
  assert.equal(activate('gamma-gloop').damage, 95)
  assert.equal(activate('saphirs-mantle').damage, 66.25)
})

test('crest control and damage types remain distinct from their scaling stats', () => {
  const dart = activate('abyssal-dart')
  assert.equal(dart.extraTrue, 10)
  assert.equal(dart.damage, 92)
  const gravity = activate('gravitum')
  assert.equal(gravity.kind, 'true')
  assert.equal(gravity.enemyDuration, 2)
  assert.equal(activate('tempest').buff.pulse, 30)
  assert.equal(activate('winters-fury').enemyBuff.magicExpose, 0.1)
  assert.equal(activate('time-flux-band').buff.reset, true)
  const unknown = { stats: {}, base: {}, hp: 700 }
  assert.equal(activate('nex', unknown).damage, 0)
  assert.equal(activate('gamma-gloop', unknown).damage, 80)
  assert.equal(activate('soulbearer', unknown).shield, 80)
})

test('crest hits include power gained and lost through hero effects without changing damage type', () => {
  // 200 total physical power, 100 bonus physical power and 80 magical power.
  const active = { hp: 1000, heroPower: 40, heroMagic: -20 }
  for (const [id, kind, damage] of [
    ['pacifier', 'physical', 55],
    ['exodus', 'magical', 170],
    ['nex', 'physical', 100],
    ['abyssal-dart', 'physical', 100],
    ['judgement', 'magical', 150],
    ['gravitum', 'true', 100],
    ['voidgazer', 'magical', 128],
    ['obelisk', 'magical', 62],
    ['winters-fury', 'magical', 116],
    ['silentium', 'magical', 86],
  ]) {
    const hit = activate(id, active, 3)
    assert.equal(hit.kind, kind, id)
    assert.equal(hit.damage, damage, id)
  }
  assert.equal(activate('eviscerator', active).buff.onHit, 20)
  assert.equal(activate('tempest', active).buff.pulse, 27)
})
