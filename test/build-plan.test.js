import assert from 'node:assert/strict'
import test from 'node:test'
import { db } from '../qa/fight-fixture.js'
import { isCandidate } from '../advice.js'
import { buildAlternatives, planBuild } from '../build-plan.js'
import { progress } from '../loadout.js'
import { newMatch, player, restore } from '../match.js'
import { buildKeys, pickValue } from '../planned.js'

function matchup(hero, role, opponent) {
  const m = newMatch()
  m.role = role
  m.players[0] = player(hero)
  if (opponent) m.players[5] = player(opponent)
  return m
}

test('every hero gets a legal six-purchase plan with a final crest, paired blessings and one augment', () => {
  const finals = new Set(db.crestPaths.flatMap((path) => path.finals))
  for (const hero of db.heroes.values()) {
    const m = matchup(hero.id, hero.roles[0])
    const { player: p, reasons } = planBuild(db, m, 0)
    assert.equal(progress(db, p), 4, hero.id)
    assert.ok(finals.has(p.crest), hero.id)
    assert.equal(p.items.filter(Boolean).length, 6, hero.id)
    for (const key of buildKeys) assert.ok(reasons[key]?.length, `${hero.id} ${key}`)
    for (const [i, id] of p.items.entries()) {
      const retained = { ...p, items: p.items.with(i, '') }
      assert.ok(isCandidate(db, retained, db.items.get(id)), `${hero.id} ${id}`)
    }
    const hydrated = restore(db, { ...m, players: m.players.with(0, p) })
    assert.deepEqual(hydrated.players[0], p)
  }
})

test('the draft recommendations react to role, enemy equipment, multi-target combat and terrain', () => {
  const grux = matchup('grux', 'Offlane', 'legion')
  assert.equal(planBuild(db, grux, 0).player.augment, 'lust-for-blood')
  grux.players[6] = player('wraith')
  grux.players[7] = player('khaimera')
  assert.equal(planBuild(db, grux, 0).player.augment, 'red-mist')
  const jungle = matchup('khaimera', 'Jungle', 'murdock')
  jungle.fight.terrain = 'jungle'
  assert.equal(planBuild(db, jungle, 0).player.augment, 'jungle-invasion')
  const duel = matchup('wraith', 'Midlane', 'legion')
  assert.equal(planBuild(db, duel, 0).player.augment, 'mystic-marksman')
  duel.players[5].items[0] = 'void-helm'
  assert.notEqual(planBuild(db, duel, 0).player.augment, 'mystic-marksman')
  duel.role = 'Support'
  assert.equal(planBuild(db, duel, 0).player.augment, 'illusionist')
  const siege = matchup('legion', 'Carry', 'steel')
  assert.equal(planBuild(db, siege, 0).player.augment, 'scorched-earth')
  const peeler = matchup('adele', 'Support', 'khaimera')
  const result = planBuild(db, peeler, 0).player
  assert.equal(result.augment, 'court-of-roses')
  assert.equal(result.minors[0], 'festering-wounds')
})

test('a mirrored enemy plan preserves every observed choice and never overrules early crest progress', () => {
  const m = matchup('steel', 'Support', 'wraith')
  const p = m.players[5]
  Object.assign(p, {
    role: 'Midlane',
    level: 12,
    eternal: 'xyris',
    augment: 'mystic-marksman',
    crest: 'sharpshooter-crest',
    minors: ['iron-will', ''],
    conditions: { unitKills: 122 },
  })
  p.items[3] = 'tunic'
  p.items[5] = 'stonewall'
  const before = structuredClone(m)
  const plan = planBuild(db, m, 5)
  const reversed = matchup('wraith', 'Midlane', 'steel')
  reversed.players[0] = structuredClone(p)
  reversed.players[5].role = 'Support'
  assert.deepEqual(planBuild(db, reversed, 0), plan)
  const options = buildAlternatives(db, m, 5, plan.player)
  assert.ok(options.length)
  assert.ok(options.every((v) => v.key === 'second'))
  assert.ok(db.crestPaths.find((b) => b.middle === p.crest).finals.includes(plan.futureCrest.id))
  for (const candidate of [plan, ...options]) {
    assert.deepEqual(candidate.player.conditions, p.conditions)
    assert.equal(candidate.player.level, p.level)
    for (const key of buildKeys)
      if (pickValue(p, key)) assert.equal(pickValue(candidate.player, key), pickValue(p, key))
    assert.equal(progress(db, candidate.player), 4)
  }
  assert.deepEqual(m, before)
  plan.player.conditions.unitKills = 0
  assert.deepEqual(m, before)
})

test('simulation alternatives replace the Eternal and both blessings together, with reasons and no drift', () => {
  const m = matchup('grux', 'Jungle', 'countess')
  const plan = planBuild(db, m, 0)
  const baseline = structuredClone(plan)
  const alternatives = buildAlternatives(db, m, 0, plan.player)
  assert.deepEqual(
    new Set(alternatives.slice(0, 5).map((v) => v.key)),
    new Set(['crest', 'augment', 'eternal', 'first', 'second']),
  )
  for (const variant of alternatives) {
    const changes = buildKeys.filter((k) => pickValue(variant.player, k) !== pickValue(plan.player, k))
    assert.deepEqual(changes, variant.key === 'eternal' ? ['eternal', 'first', 'second'] : [variant.key])
    assert.equal(progress(db, variant.player), 4)
    for (const key of changes) assert.ok(variant.reasons[key])
  }
  assert.deepEqual(plan, baseline)
  m.players[0] = plan.player
  assert.deepEqual(buildAlternatives(db, m, 0, plan.player), [])
  assert.deepEqual(planBuild(db, m, 0), { player: plan.player, reasons: {} })
  assert.deepEqual(planBuild(db, m, 3), { player: m.players[3], reasons: {} })
})

test('each Eternal keeps its own blessing tree and each early crest stays in its own path', () => {
  const m = matchup('grux', 'Jungle', 'countess')
  const p = m.players[0]
  p.items = planBuild(db, m, 0).player.items
  const paths = db.crestPaths.flatMap((b) => [b.start, b.middle])
  for (const [i, id] of [...db.eternals.keys()].entries()) {
    p.eternal = id
    p.crest = paths[i % paths.length]
    const plan = planBuild(db, m, 0)
    assert.equal(plan.player.eternal, id)
    assert.equal(plan.player.crest, p.crest)
    assert.equal(progress(db, plan.player), 4, id)
    assert.ok(
      db.crestPaths
        .find((b) => b.start === p.crest || b.middle === p.crest)
        .finals.includes(plan.futureCrest.id),
    )
  }
})

test('Xyris explains its actual unit-kill bonus, including the crit blessing threshold', () => {
  const m = matchup('murdock', 'Carry', 'legion')
  m.players[0].conditions.unitKills = 137
  const p = planBuild(db, m, 0)
  assert.equal(p.player.eternal, 'xyris')
  assert.equal(p.player.minors[1], 'bone-collector')
  assert.match(p.reasons.eternal, /137 unit kills, gain 8\.2%/)
})

test('a different augment must still enable every planned ally protection item', () => {
  const match = matchup('dekker', 'Support', 'murdock')
  const proposed = { ...player('dekker'), augment: 'polarity-strike' }
  const options = () => buildAlternatives(db, match, 0, proposed).filter((o) => o.key === 'augment')
  assert.ok(options().length > 0)
  proposed.items[0] = 'lunaria'
  assert.equal(options().length, 0)
})
