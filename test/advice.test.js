import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog, newMatch, roles} from '../match.js'
import {suggestHeroes, suggestItems} from '../advice.js'
import {render, picker, results, details} from '../view.js'
import heroes from '../data/heroes.json' with {type:'json'}
import items from '../data/items.json' with {type:'json'}
import eternals from '../data/eternals.json' with {type:'json'}
import strategy from '../data/strategy.json' with {type:'json'}
import {readFileSync} from 'node:fs'

const db = catalog(heroes, items, eternals, strategy)
const advice = match => suggestItems(db, match).slice(0, 6)
const picks = match => suggestHeroes(db, match).map(({entry}) => entry.id)
const ids = match => advice(match).map(r => r.entry.id)

test('each role has five suggestions, excludes bans and deals with mirrored picks', () => {
  for (const role of roles) {
    const m = {...newMatch(), role}
    assert.deepEqual(picks(m).slice(0,5), strategy.starters[role].slice(0,5))
    const [one,two,three] = picks(m)
    m.players[5].hero = one
    m.players[4].hero = two
    m.bans[2] = three
    assert.ok(!picks(m).some(id => [one,two,three].includes(id)))
    assert.ok(picks(m).every(id => db.heroes.get(id).roles.includes(role)))
    m.mode = 'Standard'
    assert.ok(picks(m).includes(one) && !picks(m).includes(two))
  }
})

test('an enemy diver moves peel ahead of a stationary carry', () => {
  const m = newMatch()
  const before = picks(m)
  m.players[6].hero = 'kallari'
  const after = picks(m)
  assert.ok(after.indexOf('drongo') < before.indexOf('drongo'))
  assert.match(suggestHeroes(db, m)[0].reason, /Kallari/)
})

test('ally healing is different from self-sustain', () => {
  const m = newMatch()
  m.players[3].hero = 'khaimera'
  const reasons = () => suggestHeroes(db, m).map(x => x.reason).join(' ')
  assert.doesNotMatch(reasons(), /healing from Khaimera/)
  m.players[3].hero = 'faith'
  assert.match(reasons(), /healing from Faith/)
})

test('anti-heal recommendations fit the selected hero and explain the opponent', () => {
  const m = newMatch()
  m.players[7].hero = 'faith'
  for (const hero of ['murdock','gideon','muriel','kallari','khaimera','steel']) {
    m.players[0].hero = hero
    const [best] = advice(m)
    assert.equal(best.entry.id, strategy.antiheal[db.heroes.get(hero).build])
    assert.match(best.reason, /Faith/)
  }
})

test('enemy equipment works before heroes are known and reacts to a sale', () => {
  const m = newMatch()
  m.players[9].items[0] = 'stonewall'
  assert.equal(ids(m)[0], 'demolisher')
  assert.match(advice(m)[0].reason, /Stonewall/)
  m.players[9].items[0] = ''
  assert.notEqual(ids(m)[0], 'demolisher')
  m.players[9].eternal = 'marrow'
  assert.equal(ids(m)[0], 'tainted-rounds')
  assert.match(advice(m)[0].reason, /Marrow/)
  m.players[9].eternal = ''
  m.players[9].crest = 'abyssal-dart'
  assert.ok(advice(m).some(x => x.reason.includes('Abyssal Dart')))
})

test('your own Eternal and ally purchases affect the advice', () => {
  const m = newMatch()
  m.players[0].eternal = 'thraex'
  assert.ok(advice(m).some(x => x.kind === 'Synergy' && x.reason.includes('Thraex')))
  m.players[7].hero = 'faith'
  assert.equal(ids(m)[0], 'tainted-rounds')
  m.players[1].items[0] = 'tainted-scepter'
  assert.notEqual(ids(m)[0], 'tainted-rounds')
})

test('components allow upgrades and completed purchases prevent duplicate counters', () => {
  const m = newMatch()
  m.players[0].hero = 'gideon'
  m.players[0].items[0] = 'spiked-birch'
  m.players[5].eternal = 'marrow'
  assert.equal(ids(m)[0], 'tainted-scepter')
  m.players[0].items[0] = 'tainted-scepter'
  assert.ok(!ids(m).includes('tainted-scepter'))
  m.players[0].items[0] = 'orb-of-enlightenment'
  assert.ok(!suggestItems(db,m).some(x => x.entry.id === 'orb-of-growth'))
})

test('conditional items reference valid triggers and fit the hero', () => {
  for (const rule of strategy.requirements) {
    assert.ok(rule.items.every(id => db.items.has(id)))
    assert.ok(rule.heroes.every(id => db.heroes.has(id)))
  }
  const m = newMatch()
  m.players[0].hero = 'dekker'
  assert.ok(!suggestItems(db,m).some(x => x.entry.id === 'lunaria'))
})

test('every hero receives six legal, distinct options across all Eternals', () => {
  const m = newMatch()
  for (const hero of heroes) {
    m.players[0].hero = hero.id
    for (const e of eternals) {
      m.players[5].eternal = e.id
      const top = advice(m)
      assert.equal(new Set(top.map(x => x.entry.id)).size, 6, hero.id)
      for (const {entry,reason,score} of top) {
        assert.ok(entry.cost && entry.builds.includes(hero.build) && entry.tier === 'complete')
        assert.ok(Number.isFinite(score) && reason && !reason.includes('undefined'))
      }
    }
  }
})

test('draft and scoreboard render each seat, searches and details at the project subpath', () => {
  const m = newMatch()
  assert.equal(render(db,m).match(/data-ban=/g).length, 4)
  m.mode = 'Standard'
  assert.doesNotMatch(render(db,m), /data-ban=/)
  m.view = 'In game'
  for (let seat=0; seat<10; seat++) {
    m.active = seat
    const html = render(db,m)
    assert.equal(html.match(/data-seat=/g).length, 10)
    assert.equal(html.match(/data-slot=/g).length, 8)
    for (const [type,id,term] of [
      ['hero','lt-belica','lt bel'],['eternal','marrow','marr'],
      ['crest','abyssal-dart','dart'],['item','tainted-rounds','taint round']
    ]) {
      const target = {type, seat, slot: 2}
      assert.match(picker(db,m,target), /type="search"/)
      assert.ok(results(db,m,target,term,'All').includes('data-value="' + id + '"'))
      assert.doesNotMatch(results(db,m,target,'<img onerror=alert()>','All'), /onerror/)
    }
  }
  assert.match(details(db,m,ids(m)[0]), /Add to your build/)
  m.players[0].items = ids(m)
  assert.equal(details(db,m,ids(m)[0]).match(/data-buy=/g).length, 6)
})

test('layout stays intrinsic and URLs stay relative to the project root', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  assert.doesNotMatch(read('style.css'), /@(media|container)\b/)
  assert.doesNotMatch(read('index.html'), /(?:src|href)="\//)
  for (const file of ['app.js','view.js']) assert.doesNotMatch(read(file), /innerWidth|matchMedia|ResizeObserver/)
})
