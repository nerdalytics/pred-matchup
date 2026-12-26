import assert from 'node:assert/strict'
import test from 'node:test'
import heroes from '../data/heroes.json' with { type: 'json' }
import items from '../data/items.json' with { type: 'json' }
import eternals from '../data/eternals.json' with { type: 'json' }
import recipes from '../data/recipes.json' with { type: 'json' }
import { catalog, newMatch, player } from '../match.js'
import { scanPlan } from '../scan-match.js'

const db = { ...catalog(heroes, items, eternals, {}), recipes }
const me = {
  side: 0,
  hero: 'kira',
  lane: 'Offlane',
  level: 11,
  crest: 'ortus',
  eternal: 'vesh',
  items: ['solaris'],
}
const opponent = {
  side: 1,
  hero: 'riktor',
  lane: 'Offlane',
  level: 12,
  crest: 'nyr-warboots',
  eternal: 'krix',
  items: ['elafrost'],
}

test('self placement frees Carry even when an ally appears first and keeps the original match intact', () => {
  const m = newMatch()
  const before = structuredClone(m)
  const rows = [{ side: 0, hero: 'skylar', lane: 'Carry' }, opponent, me]
  const { next, applied, skipped } = scanPlan(db, m, rows, 'kira')
  assert.deepEqual(m, before)
  assert.deepEqual(applied, [0, 1, 2])
  assert.deepEqual(skipped, [])
  assert.equal(next.role, 'Offlane')
  assert.equal(next.players[0].hero, 'kira')
  assert.equal(next.players[0].items[0], 'solaris')
  assert.equal(next.players.find((p) => p.hero === 'skylar').role, 'Carry')
  assert.equal(next.players[5].role, 'Offlane')
  assert.equal(next.players[5].eternal, 'krix')
  const repeat = scanPlan(db, next, rows, 'kira')
  assert.deepEqual(repeat, { next, applied: [], skipped: [] })
})

test('partial scans respect reserved self and use only pristine seats on the right team', () => {
  const m = newMatch()
  m.players[5].level = 4
  m.players[6].conditions = { unitKills: 90 }
  m.players[7].items[0] = 'codex'
  m.players[8].role = 'Support'
  const { next, applied, skipped } = scanPlan(db, m, [me, opponent, { side: 1, hero: 'dekker' }])
  assert.deepEqual(applied, [0, 1])
  assert.equal(skipped.length, 1)
  assert.deepEqual(next.players[0], player())
  assert.equal(next.players[1].hero, 'kira')
  assert.equal(next.players[9].hero, 'riktor')
  assert.deepEqual(next.players.slice(5, 9), m.players.slice(5, 9))
})

test('a scan never replaces another hero or moves a teammate into your seat', () => {
  const m = newMatch()
  m.players[0] = player('murdock')
  m.players[2] = player('kira')
  for (const hero of ['murdock', '']) {
    m.players[0].hero = hero
    const plan = scanPlan(db, m, [me], 'kira')
    assert.deepEqual(plan.next, m)
    assert.deepEqual(plan.applied, [])
    assert.equal(plan.skipped.length, 1)
  }
  m.players[2] = player()
  m.players[0] = player('murdock')
  assert.deepEqual(scanPlan(db, m, [me], 'kira').next, m)
})

test('confirmed lanes, equipment and levels win and new items fill only gaps', () => {
  const m = newMatch()
  m.active = 7
  m.players[0] = player('kira')
  m.players[7] = {
    ...player('riktor'),
    role: 'Support',
    level: 14,
    crest: 'razorback',
    eternal: 'lotus',
    items: ['brimstone', '', 'cursed-ring', 'alternata', '', ''],
    conditions: { unitKills: 84 },
  }
  const row = {
    ...opponent,
    items: ['elafrost', 'elafrost', 'brimstone', 'cursed-scroll', 'alternator', 'codex', 'missing'],
  }
  const plan = scanPlan(db, m, [{ ...me, level: 19 }, row], 'kira')
  assert.deepEqual(plan.applied, [0, 1])
  assert.equal(plan.skipped.length, 10)
  assert.equal(plan.next.role, 'Carry')
  assert.equal(plan.next.players[0].level, 1)
  assert.equal(plan.next.active, 7)
  const expected = structuredClone(m.players[7])
  expected.items[1] = 'elafrost'
  assert.deepEqual(plan.next.players[7], expected)
  const full = m.players[7]
  full.items.fill('shortsword')
  const noSpace = scanPlan(db, m, [{ side: 1, hero: 'riktor', items: ['elafrost'] }])
  assert.deepEqual(noSpace.next, m)
  assert.match(noSpace.skipped[0], /No space/)
})

test('scanned lanes cannot displace an existing player or introduce duplicates', () => {
  const m = newMatch()
  m.players[1].role = 'Offlane'
  m.players[6].role = 'Offlane'
  const plan = scanPlan(db, m, [me, opponent], 'kira')
  assert.equal(plan.next.role, 'Carry')
  assert.equal(plan.next.players[5].role, '')
  assert.deepEqual(
    plan.next.players.map((p) => p.role),
    m.players.map((p) => p.role),
  )
  assert.equal(plan.skipped.length, 2)
  assert.deepEqual(plan.applied, [0, 1])
})

test('bad IDs, bans, mirror picks and repeated rows cannot silently add equipment', () => {
  const m = newMatch()
  m.bans[0] = 'kira'
  const plan = scanPlan(
    db,
    m,
    [
      null,
      { side: 2, hero: 'phase' },
      { side: 1, hero: 'bad' },
      me,
      { side: 1, hero: 'phase', items: ['warp-stream'], crest: 'codex', eternal: 'bad', lane: 'River' },
      { side: 1, hero: 'phase', items: ['elafrost'] },
      { side: 0, hero: 'phase' },
    ],
    'kira',
  )
  assert.deepEqual(plan.applied, [4])
  assert.equal(plan.skipped.length, 10)
  assert.deepEqual(plan.next.players[5], player('phase'))
  m.mode = 'Standard'
  const mirror = scanPlan(db, m, [me, { ...me, side: 1 }], 'kira')
  assert.deepEqual(mirror.applied, [0, 1])
  assert.deepEqual(mirror.skipped, [])
})
