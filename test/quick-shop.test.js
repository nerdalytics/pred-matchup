import assert from 'node:assert/strict'
import test from 'node:test'
import heroes from '../data/heroes.json' with { type: 'json' }
import items from '../data/items.json' with { type: 'json' }
import { prune } from '../loadout.js'
import { catalog, newMatch, player } from '../match.js'
import { inventory } from '../profile.js'
import {
  nextEmpty,
  quickEdit,
  quickMove,
  quickRecord,
  quickHeader,
  quickTile,
  syncTiles,
  teamSeat,
  undoEdit,
} from '../quick-shop.js'
import { replaced } from '../stats.js'

const db = catalog(heroes, items, [], {})
function equip(p, slot, id) {
  Object.assign(p, replaced(p, slot, id))
  prune(db, p)
  return { label: db.items.get(id)?.name ?? 'Removed' }
}

test('switching sides keeps the active seat or starts at you and the first known enemy', () => {
  const m = newMatch()
  assert.equal(teamSeat(m, 1), 5)
  m.players[7] = player('gideon')
  m.players[8] = player('steel')
  m.active = 2
  assert.equal(teamSeat(m, 0), 2)
  assert.equal(teamSeat(m, 1), 7)
  m.active = 8
  assert.equal(teamSeat(m, 1), 8)
  assert.equal(teamSeat(m, 0), 0)
})

test('consecutive purchases wrap through gaps and stop until a full inventory slot is selected', () => {
  const m = newMatch()
  const p = m.players[5]
  p.items = ['', 'tunic', '', 'steel-mail', '', 'stonewall']
  assert.equal(nextEmpty(p.items), 0)
  const target = { seat: 5, slot: 4, session: {} }
  assert.match(quickHeader(db, m, target), /Item 5 of 6/)
  for (const [id, next] of [
    ['tunic', 0],
    ['magnify', 2],
    ['imperator', -1],
  ]) {
    assert.ok(quickEdit(db, m, target, id, equip))
    assert.equal(target.slot, next)
  }
  const full = ['magnify', 'tunic', 'imperator', 'steel-mail', 'tunic', 'stonewall']
  assert.deepEqual(p.items, full)
  assert.match(quickHeader(db, m, target), /Full · Select a slot/)
  assert.equal(quickEdit(db, m, target, 'demolisher', equip), false)
  assert.deepEqual(p.items, full)
  target.slot = 3
  assert.ok(quickEdit(db, m, target, 'demolisher', equip))
  assert.equal(target.slot, -1)
  assert.ok(undoEdit(m, target))
  assert.deepEqual(p.items, full)
  assert.equal(target.slot, 3)
})

test('invalid edits never touch equipment or history, including conflicting upgrades and crests', () => {
  const m = newMatch()
  const p = player('phase')
  m.players[6] = p
  p.items.splice(0, 3, 'alternator', 'cursed-ring', 'magnify')
  const target = { seat: 6, slot: 3, session: {} }
  const before = structuredClone(p)
  const reject = (id) => assert.equal(quickEdit(db, m, target, id, assert.fail), false)
  for (const id of ['', 'missing', 'liberator', 'warp-stream', 'alternata', 'cursed-scroll', 'magnify'])
    reject(id)
  for (const slot of [6, -1, 0.5, '2', null]) {
    target.slot = slot
    reject('caustica')
  }
  target.slot = 2
  reject('magnify')
  assert.deepEqual(p, before)
  assert.equal(undoEdit(m, target), false)
  target.slot = 0
  assert.ok(quickEdit(db, m, target, 'alternata', equip))
  assert.equal(p.items[0], 'alternata')
  reject('alternator')
})

test('undo restores each hero’s own items, stack counts and active slot across seat changes', () => {
  const m = newMatch()
  m.players[0] = player('murdock')
  const enemy = player('gideon')
  m.players[7] = enemy
  enemy.items[2] = 'magnify'
  enemy.conditions = { magnify: 4, unitKills: 95 }
  const before = structuredClone(m)
  const target = { seat: 7, slot: 2, session: {} }
  const header = () => quickHeader(db, m, target)
  assert.match(header(), /Enemy 3 · Gideon/)
  assert.match(header(), /Slot 3 · Magnify/)
  assert.match(header(), /data-undo-item[^>]*disabled/)
  assert.ok(quickEdit(db, m, target, '', equip))
  assert.equal(target.slot, 2)
  assert.deepEqual(enemy.conditions, { unitKills: 95 })
  assert.ok(quickEdit(db, m, target, 'caustica', equip))
  assert.match(header(), /Undo · Caustica/)
  target.seat = 0
  target.slot = 0
  assert.equal(undoEdit(m, target), false)
  assert.ok(quickEdit(db, m, target, 'sky-splitter', equip))
  target.seat = 7
  assert.ok(undoEdit(m, target))
  assert.equal(target.slot, 2)
  assert.equal(enemy.items[2], '')
  assert.ok(undoEdit(m, target))
  assert.deepEqual(enemy, before.players[7])
  assert.equal(m.players[0].items[0], 'sky-splitter')
  target.seat = 0
  assert.ok(undoEdit(m, target))
  assert.deepEqual(m, before)
})

test('tiles update ownership and availability in place for the next slot', () => {
  const p = player('phase')
  p.items.splice(0, 2, 'tunic', 'alternator')
  const tiles = ['tunic', 'alternator', 'alternata', 'warp-stream', 'magnify'].map((value) => ({
    dataset: { value },
    classList: {
      toggle(key, active) {
        this[key] = active
      },
    },
    getAttribute(key) {
      return this[key]
    },
    setAttribute(key, text) {
      this[key] = text
    },
  }))
  const box = { querySelectorAll: () => tiles }
  const disabled = () => tiles.map((tile) => tile.disabled)
  assert.match(quickTile(db.items.get('tunic')), /data-value="tunic".*Tunic/)
  syncTiles(box, db, p, 2)
  assert.deepEqual(disabled(), [false, true, true, true, false])
  assert.ok(tiles[0].classList.owned)
  assert.match(tiles[1]['aria-label'], /Equipped/)
  assert.match(tiles[2]['aria-label'], /Unavailable/)
  syncTiles(box, db, p, 1)
  assert.equal(tiles[2].disabled, false)
  syncTiles(box, db, p, -1)
  assert.ok(disabled().every(Boolean))
  syncTiles(box, db, player('murdock'), 0)
  assert.ok(disabled().every((value) => !value))
  assert.equal(tiles[0].classList.owned, false)
  assert.equal(tiles[0]['aria-label'], 'Tunic')
})

test('stack limits keep goal descriptions, proposed purchases and keyboard instructions intact', () => {
  const p = player('wraith')
  p.items.splice(0, 3, 'manta-scythe', 'resolution', 'tunic')
  p.planned = { 0: 'manta-scythe' }
  const html = inventory(db, p)
  assert.deepEqual([...html.matchAll(/class="stack-limit">(\d+)/g)].map((m) => m[1]), ['999', '400'])
  assert.match(html, /data-planned [^>]+aria-description="Proposed · Drag [^"]+reorder · Unlimited stacks"/)
  assert.match(html, /aria-label="Item 1 · Manta Scythe"/)
  const shop = quickTile(db.items.get('resolution'), { label: '+5 damage', gain: 5 })
  assert.match(shop, /aria-description="\+5 damage · Maximum 400 bonus mana"/)
  assert.match(shop, /class="stack-limit">400</)
})

test('movement, confirmation and replacement each have their own undo step in the quick shop', () => {
  const match = newMatch()
  const p = player('faith')
  p.items = ['tunic', 'xenia', 'timewarp', '', '', '']
  p.planned = { 1: 'xenia', 2: 'timewarp', crest: 'tranquility' }
  p.crest = 'tranquility'
  match.players[8] = p
  const original = structuredClone(p)
  const target = { seat: 8, slot: 0, session: {} }
  assert.equal(quickRecord(db, match, target), false)
  assert.equal(quickMove(db, match, target, 5, 1), false)
  assert.equal(undoEdit(match, target), false)
  assert.ok(quickMove(db, match, target, 2, 0))
  const moved = structuredClone(p)
  assert.equal(target.slot, 0)
  assert.match(quickHeader(db, match, target), /Undo · Move Timewarp to slot 1/)
  assert.match(quickHeader(db, match, target), /Proposed Timewarp/)
  assert.ok(quickRecord(db, match, target))
  assert.equal(p.planned[0], undefined)
  const confirmed = structuredClone(p)
  assert.ok(quickEdit(db, match, target, 'magnify', equip))
  for (const snapshot of [confirmed, moved, original]) {
    assert.ok(undoEdit(match, target))
    assert.deepEqual(p, snapshot)
    assert.equal(target.slot, 0)
  }
  assert.equal(undoEdit(match, target), false)
})
