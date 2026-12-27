import assert from 'node:assert/strict'
import test from 'node:test'
import { isCandidate, suggestItems } from '../advice.js'
import { planBuild } from '../build-plan.js'
import { newMatch, player } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { laneMatch } from '../qa/lane-match.js'

test('hybrid kits reward cross-class stats and use the selected role instead of forcing a class', () => {
  const m = newMatch()
  m.view = 'In game'
  for (const [id, role] of [
    ['wraith', 'Carry'],
    ['legion', 'Carry'],
    ['grux', 'Offlane'],
    ['khaimera', 'Jungle'],
  ]) {
    const hero = db.heroes.get(id)
    m.players[8] = { ...player(id), role }
    const picks = suggestItems(db, m, 8)
    const shortlist = picks.slice(0, 6)
    assert.ok(
      shortlist.some((p) => !p.entry.builds.includes(hero.build)),
      id,
    )
    assert.ok(
      shortlist.some((p) => p.entry.builds.includes(hero.build)),
      id,
    )
    assert.ok(
      shortlist.every((p) => Number.isFinite(p.score) && p.reason && p.fit),
      id,
    )
    if (id === 'legion') {
      assert.ok(picks.every((p) => !p.fit?.includes('Attacks per second')))
      assert.ok(picks.some((p) => p.fit?.startsWith('Ability haste') && db.itemStats[p.entry.id].attackSpeed))
    }
    if (id === 'grux' || id === 'khaimera') {
      assert.ok(
        shortlist.some((p) => db.itemStats[p.entry.id].health),
        id,
      )
      assert.ok(
        shortlist.some((p) => db.itemStats[p.entry.id].physicalPower),
        id,
      )
    }
  }
  m.players[8] = player('wraith')
  const top = () => suggestItems(db, m, 8).slice(0, 4)
  m.players[8].role = 'Carry'
  assert.ok(top().some((p) => db.itemStats[p.entry.id].attackSpeed))
  m.players[8].role = 'Support'
  assert.ok(top().some((p) => p.entry.tags.includes('peel')))
  assert.ok(top().every((p) => db.itemStats[p.entry.id].magicalPower))
})

test('the enemy acts against your team and an ally acts against theirs, including six-slot swaps', () => {
  const m = newMatch()
  m.view = 'In game'
  m.players[0] = player('faith')
  m.players[1] = player('gideon')
  m.players[5] = player('murdock')
  m.players[5].items = [...db.strategy.core.marksman]
  const before = structuredClone(m)
  const first = suggestItems(db, m, 5)
    .slice(0, 6)
    .find((p) => p.entry.id === 'tainted-rounds')
  assert.ok(first)
  assert.match(first.reason, /Faith/)
  assert.equal(first.swap.old.id, m.players[5].items[first.swap.slot])
  assert.equal(first.fit, undefined)
  assert.ok(suggestItems(db, m, 1).every((p) => !p.reason.includes('vs Faith')))
  assert.deepEqual(m, before)
  m.players[0] = player('kira')
  assert.ok(suggestItems(db, m, 5).every((p) => !p.reason.includes('Faith')))
  assert.deepEqual(suggestItems(db, m, -1), [])
})

test('catalogue candidates honor conditional triggers, exclusive groups and evolutions', () => {
  const p = player('phase')
  const valid = (id) => isCandidate(db, p, db.items.get(id))
  assert.equal(valid('warp-stream'), false)
  assert.equal(valid('orb-of-enlightenment'), false)
  assert.equal(valid('liberator'), false)
  assert.equal(valid('shortsword'), false)
  assert.equal(valid('missing'), false)
  assert.equal(valid('lunaria'), true)
  p.hero = 'legion'
  assert.equal(valid('lunaria'), false)
  assert.equal(valid('prophecy'), true)
  p.hero = 'dekker'
  assert.equal(valid('lunaria'), false)
  p.augment = 'polarity-strike'
  assert.equal(valid('lunaria'), true)
  p.items[0] = 'orb-of-enlightenment'
  p.items[1] = 'cursed-scroll'
  assert.equal(valid('orb-of-growth'), false)
  assert.equal(valid('cursed-ring'), false)
  assert.equal(valid('cursed-scroll'), false)
})

test('a changing build recalculates eligible counters and the actual marginal stat gain', () => {
  const m = newMatch()
  m.players[0] = player('grux')
  m.players[8] = player('faith')
  const pick = (id) => suggestItems(db, m).find((p) => p.entry.id === id)
  const initial = pick('tainted-blade')
  assert.ok(initial)
  assert.match(initial.reason, /Faith/)
  m.players[0].eternal = 'krix'
  m.players[0].minors[0] = 'festering-wounds'
  assert.ok(pick('tainted-blade').score < initial.score)
  m.players[0].items[0] = 'tainted-blade'
  assert.ok(!suggestItems(db, m).some((p) => p.entry.tags.includes('antiheal')))
  m.players[0] = player('gideon')
  const plain = pick('oblivion-crown')
  m.players[0].items[0] = 'megacosm'
  const owned = pick('oblivion-crown')
  assert.ok(owned.base > plain.base)
  assert.notEqual(plain.fit, owned.fit)
})

test('a full plan balances damage with protection and responds to team purchases', () => {
  const m = laneMatch()
  const roles = ['Offlane', 'Jungle', 'Midlane', 'Carry', 'Support']
  const gear = (hero, role) => {
    const seat = roles.indexOf(role)
    const players = m.players.with(seat, { ...player(hero), role, level: 16 })
    return planBuild(db, { ...m, players }, seat).player.items
  }
  const count = (items, stat) => items.filter((id) => db.itemStats[id]?.[stat]).length
  const antiheal = (items) => items.filter((id) => db.items.get(id).tags.includes('antiheal')).length
  for (const [hero, role] of [
    ['grux', 'Offlane'],
    ['khaimera', 'Jungle'],
  ]) {
    const items = gear(hero, role)
    assert.ok(count(items, 'physicalPower') >= 4, hero)
    assert.ok(count(items, 'health') >= 2, hero)
    assert.equal(antiheal(items), 1)
  }
  assert.ok(count(gear('legion', 'Carry'), 'physicalPower') >= 4)
  assert.ok(
    count(gear('wraith', 'Carry'), 'physicalPower') > count(gear('wraith', 'Midlane'), 'physicalPower'),
  )
  assert.ok(count(gear('riktor', 'Support'), 'health') >= 3)
  m.players[2].items[0] = 'tainted-scepter'
  assert.equal(antiheal(gear('grux', 'Offlane')), 0)
})
