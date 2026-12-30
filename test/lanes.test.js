import assert from 'node:assert/strict'
import test from 'node:test'
import heroes from '../data/heroes.json' with { type: 'json' }
import items from '../data/items.json' with { type: 'json' }
import { lanes, laneSeats } from '../lanes.js'
import { placeInLane } from '../lane-edit.js'
import { catalog, newMatch, player } from '../match.js'
import { decodeMatch, encodeMatch } from '../share.js'

const db = catalog(heroes, items, [], {})

test('scoreboard rows use fixed lanes and confirmed roles, independently of draft order', () => {
  const m = newMatch()
  m.pickOrder = [2, 4, 3, 0, 1, 9, 8, 6, 5, 7]
  m.players[0].role = 'Jungle'
  m.players[3].role = 'Offlane'
  m.players[9].role = 'Support'
  const before = structuredClone(m)
  assert.deepEqual(lanes, ['Offlane', 'Jungle', 'Midlane', 'Support', 'Carry'])
  assert.deepEqual(laneSeats(m, 0), [3, 1, 2, 4, 0])
  assert.deepEqual(laneSeats(m, 1, db), [5, 6, 7, 9, 8])
  assert.deepEqual(m, before)
})

test('a flex pick leaves room for single-role heroes without committing the hints', () => {
  const m = newMatch()
  m.role = 'Offlane'
  m.players = [
    'kira',
    'skylar',
    'dekker',
    'shinbi',
    'gideon',
    'iggy-scorch',
    'riktor',
    'kallari',
    'phase',
    'murdock',
  ].map(player)
  const before = structuredClone(m)
  assert.deepEqual(laneSeats(m, 0, db), [0, 3, 4, 2, 1])
  assert.deepEqual(laneSeats(m, 1, db), [6, 7, 5, 8, 9])
  assert.deepEqual(m, before)
  assert.equal(placeInLane(m, 9, 'Offlane', db), true)
  assert.equal(m.players[9].role, 'Offlane')
  assert.equal(m.players[6].role, 'Carry')
  assert.deepEqual(laneSeats(m, 1, db), [9, 7, 5, 8, 6])
  for (const i of [5, 7, 8]) assert.equal(m.players[i].role, '')
})

test('swapping your lane keeps player identities, builds, targets and draft order across reloads', async () => {
  const m = newMatch()
  m.view = 'In game'
  m.players[0] = player('murdock')
  m.players[0].items[0] = 'sky-splitter'
  m.players[3] = { ...player('kira'), role: 'Offlane', level: 11, crest: 'ortus' }
  m.players[6] = { ...player('riktor'), role: 'Offlane' }
  m.active = 3
  m.pickOrder = [3, 1, 2, 0, 4, 5, 6, 7, 8, 9]
  m.fight.group = { seats: [0, 3, 6], edit: 3, plans: { 3: { target: 6 }, 6: { target: 3 } } }
  const original = structuredClone(m)
  const players = [...m.players]
  assert.equal(placeInLane(m, 3, 'Carry', db), true)
  assert.equal(m.role, 'Offlane')
  assert.equal(m.players[3].role, 'Carry')
  assert.deepEqual(await decodeMatch(db, await encodeMatch(m)), m)
  assert.equal(placeInLane(m, 0, 'Carry', db), true)
  assert.deepEqual(m, original)
  for (const [i, p] of players.entries()) assert.equal(m.players[i], p)
})

test('a suggested lane can be confirmed, cleared or replaced without assigning blank rows', () => {
  const m = newMatch()
  m.players[6] = player('murdock')
  assert.equal(laneSeats(m, 1, db)[4], 6)
  assert.equal(placeInLane(m, 6, 'Carry', db), true)
  assert.equal(placeInLane(m, 6, 'Carry', db), false)
  assert.equal(placeInLane(m, 6, '', db), true)
  assert.equal(m.players[6].role, '')
  assert.equal(placeInLane(m, 6, 'Offlane', db), true)
  assert.equal(laneSeats(m, 1, db)[0], 6)
  assert.deepEqual(
    m.players.slice(5).map((p) => p.role),
    ['', 'Offlane', '', '', ''],
  )
})

test('duplicate roles in old links keep every seat and cannot steal a new assignment', () => {
  const m = newMatch()
  m.players[1].role = 'Carry'
  m.players[2].role = 'Jungle'
  m.players[3].role = 'Jungle'
  m.players[4].role = 'Support'
  m.players[6].role = 'Carry'
  assert.deepEqual(laneSeats(m, 0), [1, 2, 3, 4, 0])
  assert.equal(placeInLane(m, 2, 'Carry'), true)
  assert.equal(m.role, 'Jungle')
  assert.deepEqual(laneSeats(m, 0), [1, 0, 3, 4, 2])
  assert.deepEqual(
    m.players.slice(1, 5).map((p) => p.role),
    ['', 'Carry', '', 'Support'],
  )
  assert.equal(m.players[6].role, 'Carry')
})

test('invalid actions and clearing your own required role leave the match unchanged', () => {
  const m = newMatch()
  const before = structuredClone(m)
  assert.deepEqual(laneSeats(m, 2), [])
  for (const seat of [-1, 10, '4', 2.5, null]) assert.equal(placeInLane(m, seat, 'Support'), false)
  for (const role of ['', 'River', undefined]) {
    assert.equal(placeInLane(m, 0, role), false)
    assert.equal(placeInLane(m, 5, role), false)
  }
  assert.deepEqual(m, before)
})
