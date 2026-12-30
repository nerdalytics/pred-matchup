import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog, newMatch, player, restore, owner, selectedSeat} from '../match.js'
import { baseStats, buildStats } from '../stats.js'
import {details, picker, render, results} from '../view.js'
import {suggestItems} from '../advice.js'
import heroes from '../data/heroes.json' with {type:'json'}
import items from '../data/items.json' with {type:'json'}
import eternals from '../data/eternals.json' with {type:'json'}
import strategy from '../data/strategy.json' with {type:'json'}
import heroStats from '../data/hero-stats.json' with {type:'json'}
import itemStats from '../data/item-stats.json' with {type:'json'}
import skills from '../data/abilities.json' with {type:'json'}
import { abilities, format, preview, stats } from '../stats-view.js'

const db = catalog(heroes, items, eternals, strategy, heroStats, itemStats, skills)

test('each hero has a stat profile at every level and six named, illustrated abilities', () => {
  const ids = [...db.heroes.keys()].sort()
  assert.deepEqual(Object.keys(heroStats).sort(), ids)
  assert.deepEqual(Object.keys(skills).sort(), ids)
  const m = newMatch()
  m.view = 'Heroes'
  for (const id of ids) {
    const row = heroStats[id]
    assert.ok(row.base.health > 0 && row.growth.health > 0)
    for (let level = 1; level <= 18; level++) {
      for (const [key, value] of Object.entries(baseStats(row,level))) {
        assert.ok(stats[key] && Number.isFinite(value), `${id} ${key}`)
      }
    }
    assert.deepEqual(Object.keys(skills[id]).sort(), Object.keys(abilities).sort())
    m.trial.hero = id
    const html = render(db, m)
    assert.doesNotMatch(html, /undefined|NaN|\[object Object\]/)
    for (const [key, label] of Object.entries(abilities)) {
      const row = skills[id][key]
      assert.ok(row.name.trim() && row.hint.trim())
      assert.match(row.image, /^https:\/\//)
      assert.ok(html.includes(`data-ability="${key}"`) && html.includes(`<small>${label}</small>`))
    }
  }
  assert.equal(skills.murdock.primary.name, 'Static Trap')
  assert.equal(skills.murdock.secondary.name, 'Hot Pursuit')
  assert.equal(skills.murdock.alternative.name, 'Buckshot')
  assert.equal(skills.murdock.ultimate.name, 'Long Arm of the Law')
})

test('each shop item and crest has known bonuses in supported units', () => {
  assert.deepEqual(Object.keys(itemStats).sort(), [...db.items.keys()].sort())
  for (const [id, values] of Object.entries(itemStats)) {
    assert.ok(Object.keys(values).length)
    for (const [key, value] of Object.entries(values)) assert.ok(stats[key] && Number.isFinite(value), `${id} ${key}`)
  }
})

test('Murdock gains 70% of nominal growth at level two and full cumulative growth by 18', () => {
  for (const [level, expected] of [[1,57],[2,59.8],[10,87.6],[18,125]]) {
    assert.equal(format('physicalPower', baseStats(heroStats.murdock, level).physicalPower), String(expected))
  }
})

test('swap preview takes out the old item, omits unchanged crit and leaves the build intact', () => {
  const p = player('murdock')
  p.items[3] = 'tainted-rounds'
  p.crest = 'assassin-crest'
  const original = structuredClone(p)
  assert.deepEqual(preview(db, p, 3, 'demolisher'), [
    {key:'physicalPower', from:98, to:108},
    {key:'attackSpeed', from:150, to:120},
    {key:'attackRate', from:1.5/1.45, to:1.2/1.45}
  ])
  assert.deepEqual(preview(db, p, 3, 'tainted-rounds'), [])
  assert.deepEqual(preview(db, p, 'crest', 'abyssal-dart'), [
    {key:'physicalPower', from:98, to:104},
    {key:'abilityHaste', from:6, to:8},
    {key:'physicalPenetration', from:3, to:5}
  ])
  assert.deepEqual(p, original)
  assert.equal(preview(db, p, 3, '')[0].to, 63)
})

test('percentages apply to base, item-only builds preserve units, and manaless heroes gain no mana', () => {
  const p = player()
  p.items[0] = 'stonewall'
  p.items[1] = 'dust-devil'
  p.crest = 'guardian-crest'
  const gear = buildStats(db,p).total
  assert.equal(gear.healthRegenPercent,120)
  assert.equal(gear.health,315)
  p.hero = 'murdock'
  const {base, total} = buildStats(db,p)
  assert.equal(base.healthRegen,1.5)
  assert.equal(total.healthRegen,3.3)
  assert.equal(total.health,960)
  assert.equal(total.movementSpeed,691.6)
  assert.equal(total.goldPerSecond,.2)
  assert.equal(total.attackSpeed,150)
  for (const hero of ['eden','akeron','khaimera','scarlett']) {
    assert.ok(!preview(db, player(hero), 0, 'resolution').some(row => row.key === 'mana'))
  }
})

test('match seats and test build restore independently, including mirrored heroes and invalid levels', () => {
  const m = newMatch()
  m.mode = 'Standard'
  m.players[0] = player('murdock')
  m.players[5] = {...player('murdock'), level:10}
  m.active = 5
  m.view = 'Heroes'
  m.trial.level = 18
  m.trial.items[1] = 'tainted-rounds'
  assert.equal(owner(m, selectedSeat(m)), m.players[5])
  m.trying = true
  assert.equal(owner(m, selectedSeat(m)), m.trial)
  assert.deepEqual(restore(db, m), m)
  for (const level of [undefined, '3', 0, -1, 19, 3.14]) {
    const restored = restore(db, {players:[{level}], trial:{level,hero:'toString'}})
    assert.equal(restored.players[0].level, 1)
    assert.deepEqual(restored.trial, player('murdock'))
  }
})

test('browsing a banned hero is independent of the draft, item previews follow the correct build', () => {
  const m = newMatch()
  m.bans[0] = 'kira'
  const browse = results(db,m,{type:'browse',seat:'trial'},'Kira','Carry')
  assert.doesNotMatch(browse, /disabled/)
  assert.match(browse, /data-value="kira"/)
  m.players[0] = player('murdock')
  m.active = 5
  m.players[5] = player('faith')
  m.players[5].items[0] = 'stonewall'
  const target = {type:'item',seat:5,slot:0}
  assert.match(picker(db, m, target), /930 → <strong>655/)
  const list = results(db,m,target,'tainted rounds','All')
  assert.match(list, /−70/)
  assert.match(list, /−275/)
  assert.match(details(db,m,'tainted-rounds'), /57 → <strong>92/)
  m.players[0].items = suggestItems(db,m).slice(0,6).map(r => r.entry.id)
  const full = details(db,m,suggestItems(db,m)[0].entry.id)
  assert.equal(full.match(/class="changes"/g).length, 6)
})
