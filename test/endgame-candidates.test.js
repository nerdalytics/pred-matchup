import assert from 'node:assert/strict'
import test from 'node:test'
import { endgameCandidates, endgameKey, seedCount, survivorCount } from '../endgame-candidates.js'
import { growthFirst } from '../item-growth.js'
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
  assert.deepEqual(
    endgameCandidates(small).groups,
    opening.groups.filter(([entry]) => small.heroes.has(entry.player.hero)),
  )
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
