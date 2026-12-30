import assert from 'node:assert/strict'
import test from 'node:test'
import { forecasts } from '../build-progression.js'
import { profileFor } from '../fight-profile.js'
import { skirmish } from '../fight.js'
import { fightSettings, newMatch, player } from '../match.js'
import { close, db } from '../qa/fight-fixture.js'
import { tournament } from '../tournament-engine.js'

const settings = fightSettings({ seconds: 5, peak: true, minute: 30 })
function entry(hero, hp = 100) {
  const role = db.heroes.get(hero).roles[0]
  const items = [
    'tainted-scepter',
    'citadel',
    'vyzar-carapace',
    'ashbringer',
    'aegis-of-agawar',
    'augmentation',
  ]
  return { name: hero, player: { ...player(hero), role, items, hp } }
}
const restore = (value) => JSON.parse(JSON.stringify(value))

test('a stopped tournament resumes identically inside every block, without mirrors or repeated games', () => {
  const entries = [
    entry('gadget'),
    entry('murdock'),
    entry('gadget', 5),
    entry('murdock', 5),
    entry('grux', 1),
  ]
  const before = structuredClone(entries)
  const engine = tournament(db, entries, settings)
  assert.equal(engine.total, 2 * 2 + 2 + 2)
  assert.equal(engine.fightsPerPair, 6)
  const whole = engine.batch(engine.start(), 100)
  assert.equal(whole.done, engine.total)
  let state = engine.start()
  for (let n = 0; n < engine.total; n++) {
    const resumed = tournament(db, restore(entries), restore(settings))
    state = resumed.batch(restore(state), 1)
    assert.equal(state.done, n + 1)
    assert.equal(resumed.validate(state), true)
    const rows = resumed.standings(state)
    assert.equal(
      rows.reduce((n, r) => n + r.played, 0),
      2 * state.done * engine.fightsPerPair,
    )
    assert.ok(rows.every((r) => r.points >= 0 && r.points <= 100))
    if (n === 0)
      assert.deepEqual(
        rows.map((r) => r.opponents),
        [1, 1, 0, 0, 0],
      )
    if (n === 1)
      assert.deepEqual(
        rows.map((r) => r.played),
        [12, 6, 0, 6, 0],
      )
  }
  assert.deepEqual(state, whole)
  assert.deepEqual(engine.batch(state, 1), whole)
  assert.deepEqual(entries, before)
  const result = engine.standings(whole)
  assert.deepEqual(
    result.map((r) => r.index),
    [0, 1, 2, 3, 4],
  )
  assert.deepEqual(
    result.map((r) => r.played),
    [18, 18, 18, 18, 24],
  )
  assert.ok(result.every((r) => r.opponents === 2))
})

test('each opposing hero counts once even when they have several builds', () => {
  const rival = entry('murdock')
  const injured = entry('grux', 1)
  const actor = entry('gadget')
  const entries = [actor, rival, injured]
  const score = (list) => {
    const engine = tournament(db, list, settings)
    const state = engine.batch(engine.start(), engine.total)
    return engine.standings(state)[0]
  }
  const first = score([actor, rival])
  const second = score([actor, injured])
  assert.notEqual(first.points, second.points)
  const repeated = score([...entries, rival, rival])
  assert.equal(repeated.opponents, 2)
  assert.equal(repeated.played, 24)
  assert.equal(repeated.wins, 3 * first.wins + second.wins)
  close(repeated.points, (first.points + second.points) / 2)
})

test('a duel reproduces projected level 18 profiles, explicit zeros, three paces and matched initiatives', () => {
  const hero = entry('gadget')
  hero.player.role = 'Midlane'
  hero.player.crest = 'obelisk'
  hero.player.items = [
    'soulbinder',
    'megacosm',
    'world-breaker',
    'orb-of-enlightenment',
    'oblivion-crown',
    'lifebinder',
  ]
  const zero = structuredClone(hero)
  zero.player.conditions = { obeliskSouls: 0, farseer: 0 }
  // A balance change can leave both builds tied against one opponent.
  // Check parity in every matchup and require a meaningful difference in at least one.
  const scores = ['rampage', 'sparrow'].map((id) => checkProjectedDuel(zero, hero, entry(id)))
  assert.ok(scores.some(([without, withStacks]) => without !== withStacks))
})

function checkProjectedDuel(zero, hero, enemy) {
  const entries = [zero, hero, enemy]
  const before = structuredClone(entries)
  const engine = tournament(db, entries, settings)
  const results = engine.standings(engine.batch(engine.start(), 2))
  const match = newMatch()
  match.role = 'Midlane'
  match.players[0] = player('gadget')
  match.players[5] = { ...player(enemy.player.hero), role: enemy.player.role }
  const own = forecasts(db, match, 0)
  const other = forecasts(db, match, 5)
  for (const i of [0, 1]) {
    let wins = 0,
      draws = 0
    for (const [pace, factor] of [0.6, 1, 1.4].entries()) {
      const projected = own(entries[i].player, factor).player
      assert.equal(projected.level, 18)
      for (const key of ['obeliskSouls', 'farseer']) {
        if (i === 0) assert.equal(projected.conditions[key], 0)
        else assert.ok(projected.conditions[key] > 0)
      }
      const profiles = [
        profileFor(db, projected, undefined, 0, 30),
        profileFor(db, other(enemy.player, factor).player, undefined, 5, 30),
      ]
      const seed = Math.imul(pace + 1, 2654435761) >>> 0
      for (const reverse of [false, true]) {
        const { score } = skirmish(profiles, settings, seed, undefined, { reverse })
        wins += Number(score === 1)
        draws += Number(score === 0.5)
      }
    }
    assert.equal(results[i].wins, wins)
    assert.equal(results[i].draws, draws)
  }
  assert.deepEqual(entries, before)
  return [results[0].wins, results[1].wins]
}

test('an all-draw block gives both builds 50 points, including a partial opponent', () => {
  // Zero ticks isolate the scoring rule from any specific hero balance.
  const engine = tournament(db, [entry('grux'), entry('grux'), entry('kira')], { ...settings, seconds: 0 })
  const state = engine.batch(engine.start(), 1)
  assert.deepEqual(
    engine.standings(state).map((r) => r.points),
    [50, 0, 50],
  )
  const rows = engine.standings(engine.batch(state, 1))
  assert.ok(rows.every((r) => r.points === 50 && r.draws === r.played && r.wins === 0))
  // A plausible-looking individual percentage can still be impossible
  // once the opponent's share of the same duels is included.
  state.rows[0].sum = 0.6
  assert.throws(() => engine.validate(state), /checkpoint/)
})

test('invalid cursors, counts and damaged totals cannot advance the checkpoint', () => {
  const engine = tournament(db, [entry('kira'), entry('grux'), entry('revenant')], settings)
  const state = engine.start()
  assert.deepEqual(engine.batch(state, 0), engine.start())
  for (const count of [-1, 0.5, NaN, Infinity, '2'])
    assert.throws(() => engine.batch(state, count), RangeError)
  for (const done of [-1, 0.5, 1, 4, NaN, Infinity, '2'])
    assert.throws(() => engine.batch({ ...state, done }, 1), /checkpoint/)
  assert.throws(() => engine.validate(null), /checkpoint/)
  assert.throws(() => engine.validate({ done: 0, rows: [] }), /checkpoint/)
  for (const key of ['wins', 'draws', 'sum', 'pending']) {
    const bad = restore(state)
    bad.rows[0][key] = 1
    assert.throws(() => engine.standings(bad), /checkpoint/)
  }
  assert.deepEqual(state, engine.start())
  for (const list of [[], [entry('kira'), entry('kira')]]) {
    const none = tournament(db, list, settings)
    assert.equal(none.total, 0)
    assert.deepEqual(none.batch(none.start(), 10), none.start())
  }
})
