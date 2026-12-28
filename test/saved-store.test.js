import assert from 'node:assert/strict'
import test from 'node:test'
import { newMatch, player } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { deleteSave, listSaves, writeSave } from '../saved-store.js'

function browser() {
  const rows = new Map()
  return {
    get length() {
      return rows.size
    },
    key: (i) => [...rows.keys()][i] ?? null,
    setItem: (key, value) => rows.set(key, value),
    getItem: (key) => rows.get(key) ?? null,
    removeItem: (key) => rows.delete(key),
  }
}

function build() {
  return {
    kind: 'build',
    name: 'Carry',
    data: {
      ...player('murdock'),
      role: 'Carry',
      level: 16,
      ranks: { ultimate: 3 },
      potion: 'divine-1',
      crest: 'ortus',
      eternal: 'krix',
      minors: ['bulk', 'feeding-frenzy'],
      augment: 'martial-law',
      items: ['manta-scythe', 'malady', '', 'imperator', 'sky-splitter', ''],
      conditions: { unitKills: 121, mantaSiege: 6, mantaLeaders: 0, demise: 4, ortusTakedowns: 1 },
      planned: { 3: 'imperator', augment: 'martial-law' },
    },
  }
}

test('named builds are independent snapshots, even with identical names or gaps in purchase order', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 200 })
  const storage = browser()
  const input = build()
  const first = writeSave(db, storage, input)
  input.data.conditions.mantaSiege++
  input.data.items[2] = 'tunic'
  assert.deepEqual(first.data, build().data)
  const other = writeSave(db, storage, input)
  assert.notEqual(first.id, other.id)
  t.mock.timers.tick(100)
  const renamed = writeSave(db, storage, { ...first, name: '  Łowca & friends  ' }, first)
  assert.equal(renamed.id, first.id)
  assert.equal(renamed.name, 'Łowca & friends')
  assert.deepEqual(listSaves(db, storage), { records: [renamed, other], invalid: 0 })
  deleteSave(storage, renamed)
  assert.deepEqual(listSaves(db, storage).records, [other])
})

test('optional profiles stay with builds only, and only known profile keys survive', () => {
  for (const goal of [
    'fit',
    'tank',
    'frontline',
    'utility',
    'unknown',
    '__proto__',
    ['tank'],
    null,
    undefined,
  ]) {
    const storage = browser()
    const saved = writeSave(db, storage, { ...build(), goal })
    if (['fit', 'tank', 'frontline', 'utility'].includes(goal)) assert.equal(saved.goal, goal)
    else assert.ok(!Object.hasOwn(saved, 'goal'))
    assert.ok(!Object.hasOwn(saved.data, 'goal'))
    assert.deepEqual(listSaves(db, storage).records, [saved])
  }
})

test('build notes retain line breaks and punctuation, can be edited or cleared, and stay outside player data', () => {
  const storage = browser()
  const notes = 'Buy Manta early.\nSwap to anti-heal < 15 min against Narbash & Phase.'
  const saved = writeSave(db, storage, { ...build(), notes: `  ${notes}  ` })
  assert.equal(saved.notes, notes)
  assert.ok(!Object.hasOwn(saved.data, 'notes'))
  const [copy] = listSaves(db, storage).records
  assert.equal(copy.notes, notes)
  const edited = writeSave(db, storage, { ...copy, notes: 'a'.repeat(600) }, copy)
  assert.equal(edited.notes.length, 600)
  assert.throws(() => writeSave(db, storage, { ...edited, notes: 'b'.repeat(601) }, edited), /600/)
  assert.deepEqual(listSaves(db, storage).records, [edited])
  const cleared = writeSave(db, storage, { ...edited, notes: ' \n ' }, edited)
  assert.ok(!Object.hasOwn(cleared, 'notes'))
  assert.deepEqual(listSaves(db, storage).records, [cleared])
})

test('a complete match keeps both teams, trial, bans, pick order and fight settings separate from autosave', () => {
  const storage = browser()
  storage.setItem('pred-matchup-v1', 'current match')
  const match = newMatch()
  match.firstPick = 'them'
  match.pickOrder = [2, 0, 1, 3, 4, 9, 6, 7, 8, 5]
  match.bans = ['kallari', 'shinbi', 'lt-belica', 'yurei']
  match.trial = player('eden')
  match.view = 'In game'
  match.active = 9
  match.draftSeat = 8
  match.layout = 'xbox'
  match.explain = false
  match.fight.minute = 23
  match.fight.enemy = 9
  match.shops['Ranked:kira:item'] = { tier: 'Tier 3', query: 'mana' }
  const picks = [
    'murdock',
    'khaimera',
    'grux',
    'gadget',
    'steel',
    'kira',
    'aurora',
    'zarus',
    'wraith',
    'narbash',
  ]
  match.players = picks.map((hero) => ({
    ...player(hero),
    items: [...db.strategy.core[db.heroes.get(hero).build]],
  }))
  match.players[0] = build().data
  match.players[9].conditions = { nearby: 3 }
  match.players[9].planned = { 5: match.players[9].items[5] }
  const saved = writeSave(db, storage, {
    kind: 'match',
    name: 'Final fight',
    data: match,
    goal: 'tank',
    notes: 'Build only',
  })
  assert.ok(!Object.hasOwn(saved, 'goal'))
  assert.ok(!Object.hasOwn(saved, 'notes'))
  assert.deepEqual(listSaves(db, storage).records[0].data, match)
  deleteSave(storage, saved)
  assert.equal(storage.getItem('pred-matchup-v1'), 'current match')
  assert.deepEqual(listSaves(db, storage), { records: [], invalid: 0 })
})

test('updates and deletes from another tab cannot silently discard newer snapshots', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 200 })
  const storage = browser()
  const first = writeSave(db, storage, build())
  const [copy] = listSaves(db, storage).records
  const changes = build()
  changes.data.level = 18
  const newer = writeSave(db, storage, changes, first)
  assert.throws(() => writeSave(db, storage, build(), copy), /changed/)
  assert.throws(() => deleteSave(storage, copy), /changed/)
  assert.deepEqual(listSaves(db, storage).records, [newer])
  deleteSave(storage, newer)
  assert.throws(() => writeSave(db, storage, changes, newer), /changed/)
  assert.equal(storage.length, 0)
})

test('deleting a save in another tab during a list refresh leaves the other saves available', () => {
  const storage = browser()
  const kept = writeSave(db, storage, build())
  const removed = writeSave(db, storage, build())
  const read = storage.getItem
  storage.getItem = (key) => {
    if (key.endsWith(removed.id)) storage.removeItem(key)
    return read(key)
  }
  assert.deepEqual(listSaves(db, storage), { records: [kept], invalid: 0 })
})

test('corrupt entries stay isolated and obsolete catalogue IDs are checked on read', () => {
  const storage = browser()
  const good = writeSave(db, storage, build())
  for (const bad of ['{', 'null', '{"kind":"future"}', '{"data":{"hero":"__proto__"}}']) {
    const another = writeSave(db, storage, build())
    const key = storage.key(storage.length - 1)
    assert.ok(key.endsWith(another.id))
    storage.setItem(key, bad)
  }
  storage.setItem('pred-matchup-save-v2:future', 'newer format')
  assert.deepEqual(listSaves(db, storage), { records: [good], invalid: 4 })
  const items = new Map(db.items)
  items.delete('manta-scythe')
  const [current] = listSaves({ ...db, items }, storage).records
  assert.equal(current.data.items[0], '')
  assert.equal(current.data.conditions.mantaSiege, undefined)
  assert.equal(current.data.conditions.demise, 4)
  assert.equal(listSaves(db, storage).records[0].data.items[0], 'manta-scythe')
})

test('invalid names, wrong save types, damaged scoreboards and unknown heroes cannot overwrite a build', () => {
  const storage = browser()
  const saved = writeSave(db, storage, { ...build(), name: 'a'.repeat(60) })
  for (const name of ['', '   ', null, 'a'.repeat(61)]) {
    assert.throws(() => writeSave(db, storage, { ...build(), name }, saved), /name/)
  }
  assert.throws(() => writeSave(db, storage, { ...build(), kind: 'match', data: newMatch() }, saved))
  assert.throws(() => writeSave(db, storage, { ...build(), kind: 'match', data: { players: [] } }))
  assert.throws(() => writeSave(db, storage, { ...build(), kind: '__proto__' }))
  for (const hero of ['', '__proto__', 'obsolete']) {
    assert.throws(() => writeSave(db, storage, { ...build(), data: player(hero) }))
  }
  assert.deepEqual(listSaves(db, storage).records, [saved])
})

test('blocked storage and quota failures leave existing entries intact', () => {
  const storage = browser()
  const saved = writeSave(db, storage, build())
  storage.setItem = () => {
    throw new DOMException('quota', 'QuotaExceededError')
  }
  assert.throws(() => writeSave(db, storage, { ...build(), name: 'New' }, saved), /full/)
  storage.removeItem = () => {
    throw new DOMException('blocked', 'SecurityError')
  }
  assert.throws(() => deleteSave(storage, saved), /storage/)
  assert.deepEqual(listSaves(db, storage).records, [saved])
  storage.getItem = storage.removeItem
  assert.throws(() => listSaves(db, storage), /storage/)
  assert.throws(() => listSaves(db, null), /storage/)
})
