import assert from 'node:assert/strict'
import test from 'node:test'
import { buildContext } from '../build-context.js'
import { newMatch, player } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { buildSource, buildSeat, previewSource, useBuild } from '../saved-builds.js'
import { shopFor } from '../shop.js'

test('capture the displayed build, including the actual role and shared goal, without guessing an empty slot', () => {
  const match = newMatch()
  match.players[0] = player('kira')
  match.role = 'Offlane'
  match.shops['Ranked:kira:suggested'] = { order: 'tank' }
  const source = buildSource(db, match)
  assert.equal(source.data.hero, 'kira')
  assert.equal(source.data.role, 'Offlane')
  assert.equal(source.goal, 'tank')
  assert.equal(match.players[0].role, '')
  match.players[7] = { ...player('grux'), role: 'Jungle' }
  match.draftSeat = 7
  match.active = 4
  assert.equal(buildSource(db, match).data.hero, 'grux')
  match.view = 'In game'
  assert.equal(buildSeat(match), 4)
  assert.equal(buildSource(db, match), null)
  match.view = 'Heroes'
  assert.equal(buildSeat(match), 'trial')
  assert.equal(buildSource(db, match).data.hero, 'murdock')
})

test('reuse a build in the selected lane, leaving teammates, saved gear and previous match intact', () => {
  const match = newMatch()
  match.players[0] = player('steel')
  match.players[7] = { ...player('kira'), role: 'Carry' }
  match.active = 7
  match.view = 'In game'
  match.shops['Ranked:kira:item'] = { query: 'mana' }
  const saved = { data: { ...player('kira'), role: 'Offlane', level: 13 }, goal: 'burst' }
  saved.data.items[2] = 'malady'
  saved.data.conditions.demise = 0
  saved.data.planned = { 2: 'malady' }
  const next = useBuild(match, saved)
  assert.deepEqual(next.players[7], { ...saved.data, role: 'Carry' })
  assert.equal(match.players[7].level, 1)
  assert.deepEqual(next.players[0], match.players[0])
  assert.deepEqual(shopFor(next, 'item', 7), { query: 'mana', order: 'burst' })
  next.players[7].items[2] = ''
  assert.equal(saved.data.items[2], 'malady')
  assert.equal(shopFor(match, 'item', 7).order, undefined)
})

test('never displace a different hero or bypass a ban or duplicate rule, even when reusing builds from another mode', () => {
  const match = newMatch()
  const saved = { data: { ...player('kira'), role: 'Offlane' }, goal: 'fit' }
  match.players[0] = player('grux')
  assert.equal(useBuild(match, saved), null)
  match.players[0] = player()
  match.bans[2] = 'kira'
  assert.equal(useBuild(match, saved), null)
  match.bans[2] = ''
  match.players[8] = player('kira')
  assert.equal(useBuild(match, saved), null)
  match.mode = 'Standard'
  assert.equal(useBuild(match, saved).players[0].hero, 'kira')
  match.draftSeat = 9
  assert.equal(useBuild(match, saved), null)
  const trial = useBuild(match, saved, true)
  assert.deepEqual(trial.players, match.players)
  assert.equal(buildSeat(trial), 'trial')
  assert.equal(buildContext(db, trial).match.role, 'Offlane')
  assert.equal(match.role, 'Carry')
  assert.equal(match.trial.hero, 'murdock')
})

test('saving comparisons retains explicit progress, recorded components and the selected role', () => {
  const original = player('gadget')
  original.items[0] = 'soulbinder'
  original.items[1] = 'tunic'
  original.crest = 'obelisk'
  original.planned = { 0: 'soulbinder', crest: 'obelisk' }
  original.conditions = { obeliskSouls: 0, farseer: 8 }
  const match = newMatch()
  match.players[0] = player('gadget')
  match.role = 'Midlane'
  const context = { match, seat: 0 }
  const shown = { player: { ...original, level: 18 } }
  for (const reference of [true, false]) {
    const record = previewSource(db, context, original, { ...shown, reference }, reference, 'utility')
    assert.deepEqual(record.data, { ...original, role: 'Midlane' })
    assert.equal(record.goal, 'utility')
  }
  const fresh = previewSource(
    db,
    context,
    original,
    { player: { ...player('gadget'), crest: 'obelisk' } },
    true,
    'burst',
  )
  assert.deepEqual(fresh.data.conditions, { obeliskSouls: 0 })
  assert.deepEqual(fresh.data.planned, { crest: 'obelisk' })
  assert.equal(fresh.data.items[1], '')
  assert.equal(original.items[1], 'tunic')
})
