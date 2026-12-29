import assert from 'node:assert/strict'
import test from 'node:test'
import { isCandidate } from '../advice.js'
import { finalistPlans } from '../build-finalists.js'
import { planBuild } from '../build-plan.js'
import { progress } from '../loadout.js'
import { newMatch, player } from '../match.js'
import { buildKeys, pickValue } from '../planned.js'
import { db } from '../qa/fight-fixture.js'

function row(overrides = {}) {
  return {
    goal: 'overall',
    score: 0.95,
    opponents: [['steel', 1]],
    player: {
      ...player('kira'),
      role: 'Carry',
      level: 18,
      eternal: 'thraex',
      minors: ['savage-strikes', 'ferocity'],
      augment: 'lenore',
      crest: 'eviscerator',
      items: ['manta-scythe', 'equinox', 'imperator', 'lightning-hawk', 'ruination', 'scattershot'],
      ...overrides,
    },
  }
}

function adapt(match, source, seat = 0) {
  const plan = planBuild(db, match, seat, 'fit')
  const before = structuredClone({ match, source, plan })
  const [built] = finalistPlans(db, match, seat, plan, [source])
  assert.deepEqual({ match, source, plan }, before)
  const saved = match.players[seat]
  for (const key of buildKeys) {
    if (pickValue(saved, key)) assert.equal(pickValue(built.player, key), pickValue(saved, key), key)
    else assert.ok(built.reasons[key]?.length, key)
  }
  assert.equal(progress(db, built.player), 4)
  for (const [i, id] of built.player.items.entries()) {
    if (saved.items[i]) continue
    const rest = { ...built.player, items: built.player.items.with(i, '') }
    assert.ok(isCandidate(db, rest, db.items.get(id)), id)
  }
  return built
}

test('published challengers bring the gear and draft, leaving the live seat and score intact', () => {
  const m = newMatch()
  m.role = 'Midlane'
  m.players[0] = { ...player('kira'), level: 7 }
  const source = row()
  const built = adapt(m, source)
  assert.deepEqual(built.tournament, { goal: 'overall', opponent: '' })
  assert.equal('score' in built, false)
  assert.equal(built.goal, 'fit')
  assert.equal(built.player.level, 7)
  assert.equal(built.player.role, m.players[0].role)
  for (const key of buildKeys) assert.equal(pickValue(built.player, key), pickValue(source.player, key))
  const plan = planBuild(db, m, 0)
  assert.deepEqual(finalistPlans(db, m, 0, plan, [row({ hero: 'steel' })]), [])
})

test('Counter adapts around fixed gear, including components, evolutions, recorded zeroes and minor locks', () => {
  const m = newMatch()
  m.role = 'Carry'
  m.players[0] = {
    ...player('kira'),
    items: ['alternata', '', '', 'shortsword', 'malady', ''],
    crest: 'obelisk',
    eternal: 'krix',
    minors: ['bulk', ''],
    augment: 'bringer-of-mercy',
    conditions: { demise: 0, obeliskSouls: 17 },
  }
  const source = row({
    items: ['manta-scythe', 'imperator', 'resolution', 'alternator', 'malady', 'equinox'],
  })
  source.goal = 'opponent'
  const built = adapt(m, source)
  assert.deepEqual(built.tournament, { goal: 'opponent', opponent: 'steel' })
  assert.deepEqual(built.player.conditions, m.players[0].conditions)
  assert.deepEqual(built.player.items, [
    'alternata',
    'manta-scythe',
    'resolution',
    'shortsword',
    'malady',
    'imperator',
  ])
})

test('the recorded crest quest limits final choices and partial blessing picks keep their positions', () => {
  const m = newMatch()
  m.role = 'Carry'
  m.players[0] = {
    ...player('kira'),
    crest: 'sharpshooter-crest',
    eternal: 'thraex',
    minors: ['', 'golden-mane'],
  }
  const built = adapt(m, row({ crest: 'exodus' }))
  assert.equal(built.futureCrest.id, 'exodus')
  assert.deepEqual(built.player.minors, ['savage-strikes', 'golden-mane'])
  m.players[0].crest = 'marksman-crest'
  assert.ok(
    db.crestPaths
      .find((path) => path.start === 'marksman-crest')
      .finals.includes(adapt(m, row({ crest: 'obelisk' })).futureCrest.id),
  )
  m.players[0].crest = ''
  const source = row({ crest: 'tranquility' })
  assert.notEqual(adapt(m, source).player.crest, 'tranquility')
  const former = planBuild(db, { ...m, role: 'Support' }, 0, 'fit')
  former.player.crest = 'tranquility'
  const [revised] = finalistPlans(db, m, 0, former, [source])
  assert.notEqual(revised.player.crest, 'tranquility')
})

test('Support defers Manta even for a published build, then can buy it after five confirmed items', () => {
  const m = newMatch()
  m.view = 'In game'
  m.players[5] = { ...player('adele'), role: 'Support' }
  const source = row({ hero: 'adele', augment: 'tyrant-of-thorns' })
  assert.ok(!adapt(m, source, 5).player.items.includes('manta-scythe'))
  m.players[5].items = [...source.player.items.slice(1), '']
  assert.equal(adapt(m, source, 5).player.items[5], 'manta-scythe')
  m.players[5].items = ['manta-scythe', '', '', '', '', '']
  assert.equal(adapt(m, source, 5).player.items[0], 'manta-scythe')
})

test('an augment lock that removes a trigger makes the planner refill only the affected slot', () => {
  const m = newMatch()
  m.role = 'Support'
  m.players[0] = player('dekker')
  const source = row({
    hero: 'dekker',
    augment: 'polarity-strike',
    items: row().player.items.with(0, 'lunaria'),
  })
  assert.deepEqual(adapt(m, source).player.items, source.player.items)
  m.players[0].augment = 'photon-efficiency'
  const { items } = adapt(m, source).player
  assert.ok(!items.includes('lunaria'))
  assert.ok(source.player.items.slice(1).every((id) => items.includes(id)))
})
