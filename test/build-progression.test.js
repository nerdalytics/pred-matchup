import assert from 'node:assert/strict'
import test from 'node:test'
import { db, close } from '../qa/fight-fixture.js'
import { laneMatch } from '../qa/lane-match.js'
import { fillBuild, planningContext } from '../build-context.js'
import { planBuild } from '../build-plan.js'
import { alternateOrder, searchBuild } from '../build-search.js'
import { buildSignature, forecasts, progressionReport } from '../build-progression.js'
import { scenarioFactors, timelineFor } from '../progress-timeline.js'
import { newMatch, player } from '../match.js'
import { combatMatch } from '../lanes.js'
import { killBonuses } from '../kills.js'
import { profileFor } from '../fight-profile.js'
import { crestAction } from '../crest-combat.js'
import { sequence, skirmish } from '../fight.js'

function mid(crest = '') {
  const match = newMatch()
  match.role = 'Midlane'
  match.players[0] = { ...player('gadget'), crest }
  return match
}

test('Gadget enters combat with earned souls and FDA, but applying the proposal awards neither', () => {
  const match = mid()
  const plan = planBuild(db, match, 0)
  assert.equal(plan.player.crest, 'obelisk')
  const before = structuredClone([match, plan])
  const f = forecasts(db, match, 0)
  const scenarios = scenarioFactors.map((factor) => f(plan.player, factor).player)
  assert.deepEqual(
    scenarios.map((p) => p.conditions.obeliskSouls),
    [10, 27, 42],
  )
  const [low, typical, high] = scenarios
  assert.ok(low.conditions.fda < typical.conditions.fda && typical.conditions.fda < high.conditions.fda)
  const actor = profileFor(db, typical)
  const bare = profileFor(db, { ...typical, conditions: { ...typical.conditions, obeliskSouls: 0 } })
  assert.ok(actor.stats.magicalPower > bare.stats.magicalPower)
  close(crestAction(actor, {}, 0, []).damage, 50 + 0.15 * actor.stats.magicalPower + 27 * 6)
  const applied = fillBuild(db, match.players[0], plan.player)
  assert.deepEqual(applied.conditions, {})
  assert.deepEqual([match, plan], before)
})

test('replanning and comparing from scratch retain exact zeros for matching sources only', () => {
  const m = mid()
  const quick = planBuild(db, m, 0)
  const original = fillBuild(db, m.players[0], quick.player)
  original.conditions = { farseer: 0, obeliskSouls: 0, fda: 8, takedowns: 0 }
  m.players[0] = original
  const { match } = planningContext(db, m, 0)
  const next = planBuild(db, match, 0)
  const f = forecasts(db, match, 0, next.futureCrest, {
    hero: original.hero,
    conditions: original.conditions,
  })
  for (const factor of scenarioFactors) {
    const { player: p, rows } = f(next.player, factor)
    assert.equal(p.conditions.obeliskSouls, 0)
    assert.equal(p.conditions.fda, 8)
    assert.equal(p.conditions.farseer, 0)
    assert.equal(rows.get('obelisk').source, 'recorded')
    const other = f({ ...next.player, crest: 'tempest', items: ['luxforge-lantern'] }, factor).player
    assert.equal(other.conditions.obeliskSouls, undefined)
    assert.equal(other.conditions.farseer, undefined)
    assert.equal(other.conditions.lanternTakedowns, 0)
  }
  assert.equal(
    progressionReport(db, next.player, f).rows.find((r) => r.name === 'Obelisk').source,
    'recorded',
  )
})

test('ownership starts on the mana component, gives recorded gear the first window and respects the clock', () => {
  const m = mid()
  const saved = m.players[0]
  const p = { ...saved, role: m.role, items: ['azure-core', 'orion', 'soulbinder', '', '', ''] }
  const early = timelineFor(db, p, saved, 0, 1)
  assert.equal(early.slots[0].start, db.items.get('alchemical-rod').cost / 600)
  assert.equal(early.slots[0].complete, db.items.get('azure-core').cost / 600)
  saved.items[2] = 'soulbinder'
  const late = timelineFor(db, p, saved, 23, 1)
  assert.ok(late.slots[2].complete <= 23)
  assert.equal(late.slots[0].start, 23 + early.slots[0].start)
  assert.ok(late.slots[1].start >= late.slots[0].complete)
  m.fight.minute = 34
  const f = forecasts(db, m, 0)
  assert.equal(f(p).duration, 34)
  assert.equal(killBonuses(f(p).player).magic, 0)
  assert.ok(f(p).player.conditions.farseer > 0)
  saved.planned = { 2: 'soulbinder' }
  assert.equal(timelineFor(db, p, saved, 23, 1).slots[0].start, early.slots[0].start)
})

test('role-specific opportunities respect lifetime counts and never count every minion as a camp leader', () => {
  const saved = player('kira')
  const forecast = (role, conditions = {}) =>
    timelineFor(db, { ...saved, role, conditions }, saved, 0, 1).events
  const lane = forecast('Carry'),
    jungle = forecast('Jungle')
  assert.ok(lane('siege') > jungle('siege'))
  assert.ok(jungle('leaders') > lane('leaders'))
  assert.ok(lane('units') > lane('siege') + lane('leaders'))
  assert.ok(forecast('Support')('units') < lane('units'))
  for (const unitKills of [0, 1, 7, 93, 307]) {
    const count = forecast('Jungle', { unitKills, takedowns: 0 })
    assert.equal(count('units') + count('leaders') + count('siege') + count('kills'), unitKills)
    assert.equal(count('kills'), 0)
    assert.ok(count('river') <= count('leaders'))
  }
})

test('only different effective purchase orders get new trials and observed slots cannot be exchanged', () => {
  const m = mid()
  const saved = m.players[0]
  saved.items[1] = 'orion'
  const p = {
    ...saved,
    items: ['orb-of-growth', 'orion', 'golems-gift', 'spellbreaker', 'oblivion-crown', 'lifebinder'],
  }
  const other = alternateOrder(saved, { player: p, reasons: {} }).player
  assert.equal(other.items[1], 'orion')
  const f = forecasts(db, m, 0)
  assert.equal(f(p).player.items[0], 'orb-of-enlightenment')
  assert.equal(f(other).player.items.at(-1), 'orb-of-growth')
  assert.notEqual(buildSignature(p, f), buildSignature(other, f))
  const fixed = forecasts(db, m, 0, undefined, { conditions: { growthUnits: 0 } })
  assert.equal(buildSignature(p, fixed), buildSignature(other, fixed))
  assert.equal(fixed(p).player.items[0], 'orb-of-growth')
  assert.equal(p.items[0], 'orb-of-growth')
  assert.equal(fillBuild(db, saved, p).items[0], 'orb-of-growth')
})

test('crest forecasts never downgrade a stage, skip a recorded incomplete quest or replace an equipped final', () => {
  function run(crest, conditions, minute = 0, factor = 1) {
    const m = mid(crest)
    m.players[0].conditions = conditions
    m.fight.minute = minute
    const plan = planBuild(db, m, 0)
    const result = forecasts(db, m, 0, plan.futureCrest)(plan.player, factor)
    assert.equal(plan.player.crest, crest)
    return result
  }
  const starter = run('occult-crest', { 'occult-crestKills': 0 })
  assert.equal(starter.player.crest, 'occult-crest')
  assert.equal(starter.rows.get('occult-crest').source, 'recorded')
  assert.equal(run('wizard-crest', { unitKills: 0 }, 0, 0.6).player.crest, 'wizard-crest')
  assert.equal(run('warlock-crest', { 'warlock-crestKills': 49 }, 14).player.crest, 'warlock-crest')
  const done = run('warlock-crest', { 'warlock-crestKills': 50 }, 14)
  assert.equal(done.player.crest, 'obelisk')
  assert.equal(done.player.conditions.obeliskSouls, 21)
  assert.equal(run('obelisk', { obeliskSouls: 73 }, 3, 0.6).player.conditions.obeliskSouls, 73)
  assert.equal(run('ortus', { ortusTakedowns: 0 }).player.conditions.ortusTakedowns, 0)
  assert.equal(run('saphirs-mantle', { saphirHealth: 125 }).player.conditions.saphirHealth, 125)
})

// Reconstruct the held-out 5v5 fights independently from all ten projected
// profiles. A search that forecasts only the selected seat will disagree.
test('searching either team reproduces the same 16 battles with progression on both sides', () => {
  const input = laneMatch()
  input.players[0] = { ...player('gadget'), crest: 'obelisk' }
  input.players[5] = {
    ...player('sevarog'),
    role: 'Offlane',
    crest: 'saphirs-mantle',
    conditions: { souls: 75 },
  }
  input.players[5].items[0] = 'overlord'
  const m = combatMatch(db, { ...input, fight: { ...input.fight, peak: true } })
  m.players = m.players.map((_, i) => planBuild(db, m, i).player)
  const before = structuredClone(m)
  const project = m.players.map((_, i) => forecasts(db, m, i))
  const fight = { ...m.fight, minute: 30 }
  const rng = sequence(97739)
  let team = 0
  for (const [index, factor] of [0.6, 1, 1.4, 1, 1, 1.4, 1, 0.6].entries()) {
    const profiles = m.players.map((p, i) =>
      profileFor(db, project[i](p, factor).player, fight.objectives, i, fight.minute),
    )
    assert.ok(profiles[0].p.conditions.obeliskSouls > 0)
    assert.equal(profiles[5].p.conditions.souls, 75)
    assert.ok(killBonuses(profiles[5].p).stacks > 0)
    const seed = Math.floor(rng() * 4294967296)
    for (const reverse of [false, true]) {
      const { ours, theirs, score } = skirmish(profiles, fight, seed, undefined, {
        split: index % 2 === 1,
        reverse,
      })
      team += 50 * score + 25 + 2.5 * (ours.alive + ours.health - theirs.alive - theirs.health)
    }
  }
  for (const seat of [0, 5]) {
    const result = searchBuild(db, m, seat, planBuild(db, m, seat))
    close(result.search.before.team, seat === 0 ? team / 16 : 100 - team / 16)
    assert.deepEqual(result.player.conditions, m.players[seat].conditions)
  }
  assert.deepEqual(m, before)
})
