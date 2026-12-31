import assert from 'node:assert/strict'
import test from 'node:test'
import { endgameCandidates, endgameKey, seedCount, survivorCount } from '../endgame-candidates.js'
import { growthFirst, isGrowthItem } from '../item-growth.js'
import { isCandidate } from '../item-priority.js'
import { fightSettings } from '../match-rules.js'
import { db } from '../qa/fight-fixture.js'
import { crestChoices } from '../tournament-loadouts.js'
import { createRun } from '../tournament-run.js'

const subset = (...ids) => ({ ...db, heroes: new Map(ids.map((id) => [id, db.heroes.get(id)])) })
const small = subset('kira', 'phase')
const select = ({ groups, tested }, generation) => ({
  generation,
  groups: groups.map((group) => group.slice(-survivorCount).toReversed()),
  tested,
})

test('the full roster seeds and breeds legal shop builds in each hero’s first role', () => {
  const opening = endgameCandidates(db, null)
  const next = endgameCandidates(db, select(opening, 0))
  const heroes = [...db.heroes.values()]
  for (const { groups, tested } of [opening, next]) {
    const engine = createRun(db, { mode: 'all', groups, fight: fightSettings({ seconds: 20 }) })
    assert.equal(groups.length, heroes.length)
    for (const [i, group] of groups.entries()) {
      const hero = heroes[i]
      assert.equal(group.length, seedCount)
      const keys = new Set(tested[i])
      assert.equal(keys.size, tested[i].length)
      for (const [j, entry] of group.entries()) {
        const { player } = entry
        const key = endgameKey(db, entry, true)
        assert.match(key, /^[0-9a-z]+\/[0-9a-z]+$/)
        assert.ok(keys.has(key))
        assert.deepEqual(engine.entrant(j * groups.length + i), entry)
        assert.equal(player.hero, hero.id)
        assert.equal(player.role, hero.roles[0])
        assert.equal(player.level, 18)
        assert.ok(crestChoices(db, player.role).includes(player.crest))
        assert.equal(player.items.length, 6)
        assert.deepEqual(player.items, growthFirst(player.items))
        if (player.role === 'Support') assert.ok(!player.items.includes('manta-scythe'))
        const buyer = { ...player, items: [] }
        for (const item of player.items) {
          assert.equal(db.recipes[item].tier, 3)
          assert.ok(isCandidate(db, buyer, db.items.get(item)))
          buyer.items.push(item)
        }
      }
    }
  }
  for (const group of next.groups)
    assert.ok(group.slice(-2).every((entry) => entry.name === 'G1 · Exploration'))
  assert.deepEqual(
    endgameCandidates(small).groups,
    opening.groups.filter(([entry]) => small.heroes.has(entry.player.hero)),
  )
})

test('three leading builds rotate item and draft mutations and supply both crossover parents', () => {
  const roster = subset('kira')
  let batch = endgameCandidates(roster)
  const survivors = batch.groups[0].slice(0, 10)
  const top = survivors.slice(0, 5).map((entry) => entry.player)
  for (let generation = 1; generation <= 3; generation++) {
    batch = endgameCandidates(roster, {
      groups: [survivors],
      generation: generation - 1,
      tested: batch.tested,
    })
    const fresh = batch.groups[0].slice(10)
    const byName = (label) =>
      fresh.filter((entry) => entry.name === `G${generation} · ${label}`).map((entry) => entry.player)
    const parents = [0, 1, 2].map((i) => top[(generation - 1 + i) % 3])
    for (const [i, label] of ['One item', 'Two items', 'Stacking item'].entries()) {
      const [child] = byName(label)
      const parent = parents[i]
      assert.deepEqual({ ...child, items: parent.items }, parent)
      const added = child.items.filter((item) => !parent.items.includes(item))
      assert.equal(added.length, i === 1 ? 2 : 1)
      if (i === 2) assert.ok(isGrowthItem(added[0]))
    }
    const drafts = ['Crest', 'Eternal', 'Blessing 1', 'Blessing 2', 'Augment']
    for (const [i, label] of drafts.slice(generation - 1, generation + 2).entries()) {
      assert.deepEqual(byName(label)[0].items, top[i].items)
    }
    const crosses = byName('Crossover')
    assert.equal(crosses.length, 2)
    for (const [i, child] of crosses.entries()) {
      const parent = parents[i]
      assert.equal(child.crest, parent.crest)
      assert.equal(child.augment, parent.augment)
      const added = child.items.filter((item) => !parent.items.includes(item))
      assert.ok(added.length > 0)
      assert.ok(
        top.some(
          (mate) =>
            mate.eternal === child.eternal &&
            mate.minors.every((minor, slot) => minor === child.minors[slot]) &&
            added.every((id) => mate.items.includes(id)),
        ),
      )
    }
  }
})

test('shop draws are independent of rank and replace impossible crossovers', () => {
  const roster = subset('kira')
  const {
    groups: [seeds],
  } = endgameCandidates(roster)
  const survivors = seeds.slice(0, 10)
  const run = (group) => {
    const tested = [...group, ...seeds.slice(10)].map((entry) => endgameKey(roster, entry, true))
    const batch = endgameCandidates(roster, { generation: 0, groups: [group], tested: [tested] })
    const fresh = batch.groups[0].slice(10)
    return fresh.filter((entry) => entry.name === 'G1 · Exploration')
  }
  const draws = run(survivors)
  assert.equal(draws.length, 2)
  assert.deepEqual(run(survivors.toReversed()).slice(0, 2), draws)

  // Distinct drafts with the same six purchases have nothing to cross.
  const shared = survivors.map(({ name, player }) => ({
    name,
    player: { ...player, items: survivors[0].player.items },
  }))
  const extra = run(shared)
  assert.ok(extra.length >= 4)
  assert.deepEqual(extra.slice(0, 2), draws)
})

test('200 generations retain ten survivors and never retry retired builds or purchase permutations', () => {
  let batch = endgameCandidates(small)
  for (let generation = 0; generation < 200; generation++) {
    const prior = select(batch, generation)
    const snapshot = JSON.stringify(prior)
    batch = endgameCandidates(small, prior)
    if (generation === 19) assert.deepEqual(endgameCandidates(small, JSON.parse(snapshot)), batch)
    assert.equal(JSON.stringify(prior), snapshot)
    for (const [hero, group] of batch.groups.entries()) {
      const history = batch.tested[hero]
      assert.equal(history.length, 20 + 10 * (generation + 1))
      assert.equal(new Set(history).size, history.length)
      assert.deepEqual(history.slice(0, -10), prior.tested[hero])
      assert.deepEqual(group.slice(0, 10), prior.groups[hero])
      const fresh = group.slice(10)
      assert.ok(fresh.slice(-2).every((entry) => entry.name === `G${generation + 1} · Exploration`))
      assert.deepEqual(
        history.slice(-10),
        fresh.map((entry) => endgameKey(small, entry, true)),
      )
      for (const entry of fresh) {
        assert.ok(entry.name.startsWith(`G${generation + 1} · `))
        assert.doesNotMatch(entry.name, /timing/i)
        const player = { ...entry.player, items: entry.player.items.toReversed() }
        assert.equal(endgameKey(small, { player }), endgameKey(small, entry))
      }
    }
  }
})

test('bad survivor drafts, combat overrides, duplicate histories and missing heroes are rejected', () => {
  const prior = select(endgameCandidates(small), 0)
  const entry = prior.groups[0][0]
  const p = entry.player
  for (const change of [
    { level: 17 },
    { crest: 'pygmy-dust' },
    { role: 'Support' },
    { items: p.items.with(0, p.items[1]) },
    { items: p.items.toReversed() },
    { conditions: { harvest: 300 } },
    { hp: 50 },
  ])
    assert.throws(() => endgameKey(small, { player: { ...p, ...change } }, true), /endgame/)
  for (const change of [
    { groups: prior.groups.slice(1) },
    { generation: -1 },
    { tested: [prior.tested[0].slice(0, -1), prior.tested[1]] },
    { tested: [prior.tested[0].with(0, prior.tested[0][1]), prior.tested[1]] },
    { groups: [prior.groups[0].with(1, entry), prior.groups[1]] },
  ])
    assert.throws(() => endgameCandidates(small, { ...prior, ...change }), /endgame/)
})
