import assert from 'node:assert/strict'
import test from 'node:test'
import {blocked, catalog, conflicts, mirrors, newMatch, player, restore, roles, searchText} from '../match.js'
import heroes from '../data/heroes.json' with {type: 'json'}
import items from '../data/items.json' with {type: 'json'}
import eternals from '../data/eternals.json' with {type: 'json'}
import strategy from '../data/strategy.json' with {type: 'json'}

const db = catalog(heroes, items, eternals, strategy)

test('search ignores spacing, punctuation and case while preserving digits', () => {
  for (const [query, expected] of [['  Lt. Belica ', 'ltbelica'], ['GRIM.exe', 'grimexe'],
    ['Iggy & Scorch', 'iggyscorch'], ['N3ON', 'n3on'], ['Giant’s Ring', 'giantsring'], ['  - ', '']]) {
    assert.equal(searchText(query), expected)
  }
})

test('each of ten seats has its own six slots and starts without an assigned role', () => {
  const match = newMatch()
  assert.equal(match.players.length, 10)
  assert.equal(match.bans.length, 4)
  assert.equal(match.players[0].items.length, 6)
  for (const p of match.players.slice(1)) assert.equal(p.role, undefined)
  match.players[0].hero = 'kira'
  match.players[0].items[5] = 'imperator'
  for (const p of match.players.slice(1)) assert.deepEqual(p, player())
  assert.deepEqual(newMatch().players[0], player())
})

test('ranked bans and picks exclude heroes globally except in the slot being edited', () => {
  const match = newMatch()
  match.bans[2] = 'grux'
  match.players[4].hero = 'kira'
  match.players[5].hero = 'steel'
  for (const seat of [0, 9]) assert.equal(blocked(match, 'grux', seat), 'Banned')
  assert.equal(blocked(match, 'grux', 2, true), '')
  assert.equal(blocked(match, 'grux', 1, true), 'Banned')
  assert.equal(blocked(match, 'kira', 4), '')
  assert.equal(blocked(match, 'kira', 9), 'Ally pick')
  assert.equal(blocked(match, 'steel', 0), 'Enemy pick')
  assert.equal(blocked(match, 'steel', 1, true), 'Enemy pick')
})

test('unranked modes ignore bans and allow mirror picks only across teams', () => {
  for (const mode of ['Standard', 'Other']) {
    const m = newMatch()
    m.mode = mode
    m.bans[0] = 'grux'
    m.players[4].hero = 'steel'
    assert.equal(blocked(m, 'grux', 9), '')
    assert.equal(blocked(m, 'steel', 0), 'Ally pick')
    assert.equal(blocked(m, 'steel', 5), '')
    m.players[5].hero = 'steel'
    assert.equal(blocked(m, 'steel', 9), 'Enemy pick')
    assert.deepEqual(mirrors(m), ['steel'])
    const copy = restore(db, m)
    assert.deepEqual(mirrors(copy), ['steel'])
    assert.deepEqual(copy.bans, ['', '', '', ''])
  }
})

test('components can repeat, while finished purchases and exclusive groups cannot', () => {
  const owner = player()
  owner.items[0] = 'imperator'
  owner.items[1] = 'banded-emerald'
  owner.items[5] = 'cursed-ring'
  assert.equal(conflicts(db, owner, db.items.get('imperator')), true)
  assert.equal(conflicts(db, owner, db.items.get('imperator'), 0), false)
  assert.equal(conflicts(db, owner, db.items.get('banded-emerald')), false)
  assert.equal(conflicts(db, owner, db.items.get('cursed-scroll')), true)
  assert.equal(conflicts(db, owner, db.items.get('cursed-scroll'), 5), false)
})

test('an evolution can replace its base item but the two cannot coexist in either order', () => {
  for (const ids of [['alternator', 'alternata'], ['alternata', 'alternator']]) {
    const owner = player()
    owner.items[2] = ids[0]
    assert.equal(conflicts(db, owner, db.items.get(ids[1]), 2), false)
    assert.equal(conflicts(db, owner, db.items.get(ids[1]), 3), true)
  }
})

test('valid in-game scoreboard data round-trips, including shared Eternals and items', () => {
  const match = newMatch()
  match.role = 'Jungle'
  match.view = 'In game'
  match.active = 9
  match.bans = ['kira', 'khaimera', 'grux', 'steel']
  for (const [seat, hero] of [[0, 'kallari'], [9, 'feng-mao']]) {
    const p = match.players[seat]
    p.hero = hero
    p.crest = 'abyssal-dart'
    p.eternal = 'marrow'
    p.items = ['omen', 'banded-emerald', 'banded-emerald', '', '', 'malady']
  }
  assert.deepEqual(restore(db, JSON.parse(JSON.stringify(match))), match)
})

test('all Eternals can be recorded on both teams regardless of role', () => {
  for (const {id} of eternals) {
    const match = newMatch()
    match.players[0] = {...player('murdock'), eternal: id}
    match.players[9] = {...player('faith'), eternal: id}
    assert.deepEqual(restore(db, match), match, id)
  }
})

test('invalid saved settings and unknown catalogue entries fall back safely', () => {
  for (const data of [null, 42, true, 'broken', [], {mode: 'Retired', role: 'Top', active: -1},
    {active: 10, view: 'Shop', bans: ['unknown'], players: [null, false, 'unknown', {
      hero: 'constructor', eternal: '__proto__', crest: 'imperator', items: ['abyssal-dart', 'unknown']
    }]}]) assert.deepEqual(restore(db, data), newMatch())
})

test('restoring ranked picks preserves seats and drops duplicate, conflicting and excess entries', () => {
  const m = restore(db, {
    players: [
      {hero: 'kira', items: ['imperator', 'imperator', 'cursed-ring', 'cursed-scroll', '', 'omen', 'malady']},
      {hero: 'kira'}, null, null, null, {hero: 'kira'}, {hero: 'steel'}
    ],
    bans: ['kira', 'grux', 'grux', 'aurora', 'phase']
  })
  assert.deepEqual(m.players.map(p => p.hero), ['kira', '', '', '', '', '', 'steel', '', '', ''])
  assert.deepEqual(m.players[0].items, ['imperator', '', 'cursed-ring', '', '', 'omen'])
  assert.deepEqual(m.bans, ['', 'grux', '', 'aurora'])
  assert.deepEqual(restore(db, m), m)
})

for (const [name, rows] of Object.entries({heroes, items, eternals})) {
  test(name + ' have unique IDs, searchable names, hints and distinct tags', () => {
    assert.ok(rows.length)
    assert.equal(db[name].size, rows.length)
    assert.equal(new Set(rows.map(r => searchText(r.name))).size, rows.length)
    for (const row of rows) {
      assert.match(row.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      assert.ok(searchText(row.name) && row.hint.trim(), row.id)
      assert.ok(Array.isArray(row.tags) && row.tags.length, row.id)
      assert.equal(new Set(row.tags).size, row.tags.length, row.id)
      for (const tag of row.tags) assert.match(tag, /^[a-z][a-zA-Z]*$/, row.id)
    }
  })
}

test('every role has compatible starters and every hero has a supported build', () => {
  for (const role of roles) {
    assert.ok(strategy.starters[role].length && strategy.core[strategy.roleBuild[role]], role)
    for (const id of strategy.starters[role]) assert.ok(db.heroes.get(id)?.roles.includes(role), id)
  }
  for (const hero of heroes) {
    assert.ok(hero.roles.length && hero.roles.every(role => roles.includes(role)), hero.id)
    assert.ok(strategy.core[hero.build]?.length, hero.id)
  }
})

test('the shop links evolutions to purchases and recommends purchasable core items', () => {
  for (const item of items) {
    assert.ok(['crest', 'complete', 'component', 'starter'].includes(item.tier), item.id)
    assert.ok(item.builds.length && item.builds.every(b => strategy.core[b]), item.id)
    if (item.evolvesFrom) {
      const base = db.items.get(item.evolvesFrom)
      assert.ok(base?.tier === 'complete' && !base.evolvesFrom, item.id)
    }
    if (item.evolvesFrom || item.tier === 'crest') assert.equal(item.cost, undefined, item.id)
    else assert.ok(Number.isInteger(item.cost) && item.cost > 0, item.id)
  }
  for (const [build, ids] of Object.entries(strategy.core)) {
    assert.equal(new Set(ids).size, ids.length, build)
    for (const id of ids) {
      const item = db.items.get(id)
      assert.ok(item?.tier === 'complete' && !item.evolvesFrom && item.builds.includes(build), id)
    }
  }
})
