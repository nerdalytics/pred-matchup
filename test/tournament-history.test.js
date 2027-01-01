import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { finishEndgame, prepareEndgame } from '../endgame.js'
import { fightSettings } from '../match-rules.js'
import { db as source } from '../qa/fight-fixture.js'
import { tournament } from '../qa/ranking-fixture.js'
import { stageEndgame } from '../scripts/endgame-tournament.mjs'
import { stageRankings } from '../scripts/publish-rankings.mjs'
import { stageRounds } from '../scripts/publish-rounds.mjs'
import { stageHistory } from '../scripts/tournament-history.mjs'
import { checkHistory, historyLimit, offerHistory } from '../tournament-history.js'
import { buildPool } from '../tournament-pool.js'
import { scoreByte } from '../tournament-ranges.js'
import { makeResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'

test('history captures the top original builds without carrying playable entrants or duel logs', async (t) => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'pred-history-'))
  t.after(() => dir.remove())
  const ids = ['terra', 'kira', 'steel']
  const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
  const balance = await balanceKey(db, 'original')
  const config = {
    mode: 'all',
    balance,
    fight: fightSettings({ seconds: 20, minute: 30, peak: true }),
    groups: [...buildPool(db, 'profiles')],
  }
  const engine = createRun(db, config)
  const pairs = []
  const count = Number(engine.through(40n))
  const state = engine.batch(
    engine.start(),
    count,
    (i, j, { wins, draws }) => pairs.push([i, j, wins, draws]),
    Array.from({ length: count }, (_, i) => ({ wins: i % 6, draws: i % 2 })),
  )
  const rounds = stageRounds(makeResults(config, engine, state, pairs), dir.path, db, balance)
  const original = tournament(db, balance)
  const input = join(dir.path, 'input.json')
  writeFileSync(input, JSON.stringify(original))
  await stageRankings(input, dir.path, db, 'original')
  const file = await stageHistory(dir.path, db, 'original')
  const bytes = readFileSync(join(dir.path, 'data', 'tournament-history.json'))
  assert.ok(bytes.length < historyLimit)
  assert.deepEqual(checkHistory(JSON.parse(bytes), balance), file)
  assert.equal(file.rounds, 40)
  assert.equal(file.recoverySeconds, undefined)
  assert.doesNotMatch(bytes.toString(), /"(player|pairs|state|groups|scores)":/)
  for (const mode of ['all', 'profiles', 'fit', 'overall']) {
    assert.equal(file[mode].length, ids.length)
    assert.deepEqual(file[mode].map((row) => row.hero).sort(), ['Kira', 'Steel', 'Terra'])
    assert.deepEqual(
      file[mode],
      file[mode].toSorted((a, b) => b.score - a.score),
    )
  }
  const leader = engine.standings(state).toSorted((a, b) => b.points - a.points)[0]
  assert.equal(file.all[0].score, leader.points)
  const { player } = engine.entrant(leader.index)
  assert.equal(file.all[0].items, player.items.map((id) => db.items.get(id).name).join(' → '))
  assert.ok(file.all[0].draft.includes(db.eternals.get(player.eternal).name))
  assert.equal(
    file.overall[0].score,
    100 * Math.max(...original.rows.filter((r) => r.goal === 'overall').map((r) => r.score)),
  )

  for (const edit of [
    { version: 2 },
    { recoverySeconds: 10 },
    { balance: 'b'.repeat(64) },
    { seconds: -1 },
    { all: [] },
    { fit: [null, null, null] },
    { overall: file.overall.with(0, { ...file.overall[0], score: 101 }) },
  ])
    assert.throws(() => checkHistory({ ...file, ...edit }, balance), /Invalid historical/)
  await assert.rejects(stageHistory(dir.path, db, 'changed'), /matching/)
  writeFileSync(join(dir.path, 'data', 'rounds', `${rounds.files.all}.bin`), 'broken')
  await assert.rejects(stageHistory(dir.path, db, 'original'), /changed/)
})

test('endgame history records the champion against the whole field and keeps Overall separate', async (t) => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'pred-endgame-history-'))
  t.after(() => dir.remove())
  const ids = ['terra', 'kira', 'steel']
  const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
  const balance = await balanceKey(db, 'endgame')
  const input = join(dir.path, 'input.json')
  writeFileSync(input, JSON.stringify(tournament(db, balance)))
  await stageRankings(input, dir.path, db, 'endgame')
  const seeds = prepareEndgame(db, balance)
  const initial = finishEndgame(db, seeds, new Uint8Array(1200).fill(scoreByte(0, 6)))
  stageEndgame(db, balance, initial, dir.path)
  const first = await stageHistory(dir.path, db, 'endgame')
  assert.equal(first.generation, 0)
  assert.equal(first.recoverySeconds, 10)
  assert.ok(first.all.every(({ score }) => score === 50))

  const next = prepareEndgame(db, balance, initial)
  const result = finishEndgame(db, next, new Uint8Array(900).fill(scoreByte(4, 1)))
  const index = stageEndgame(db, balance, result, dir.path)
  const file = await stageHistory(dir.path, db, 'endgame')
  const bytes = readFileSync(join(dir.path, 'data', 'tournament-history.json'))
  assert.deepEqual(checkHistory(JSON.parse(bytes), balance), file)
  assert.doesNotMatch(bytes.toString(), /"(fit|profiles|rounds|player|tested|groups|scores)":/)
  assert.equal(file.generations, 3)
  assert.equal(file.generation, 1)
  assert.deepEqual(file.overall, first.overall)
  assert.equal(file.all.length, 3)
  for (const [h, [champion]] of result.groups.entries()) {
    const row = file.all.find(({ hero }) => hero === db.heroes.get(ids[h]).name)
    const [wins, draws] = result.rows[h]
    assert.equal(row.score, (100 * (wins + draws / 2)) / 240)
    assert.equal(row.items, champion.player.items.map((id) => db.items.get(id).name).join(' → '))
  }
  for (const edit of [
    { generation: -1 },
    { recoverySeconds: 20 },
    { generation: 1.5 },
    { generation: 201 },
    { generation: undefined },
    { rounds: 40 },
    { fit: file.all },
    { profiles: file.all },
    { overall: [] },
  ])
    assert.throws(() => checkHistory({ ...file, ...edit }, balance), /Invalid historical/)
  const path = join(dir.path, 'data', 'tournament-results.json')
  writeFileSync(path, JSON.stringify({ ...index, generation: 2 }))
  await assert.rejects(stageHistory(dir.path, db, 'endgame'), /endgame standings/)
  writeFileSync(path, JSON.stringify({ ...index, mode: 'all' }))
  await assert.rejects(stageHistory(dir.path, db, 'endgame'), /matching/)
})

test('history switches between Endgame and Overall and still opens local pools in older archives', async (t) => {
  const balance = 'a'.repeat(64)
  const all = ['Old <hero>', 'Other'].map((hero) => ({
    hero,
    score: 75,
    build: 'Build',
    items: 'Gear',
    draft: 'Picks',
  }))
  const common = { version: 1, seconds: 20, generations: 3, balance, all, overall: all }
  let file = { ...common, generation: 0 }
  t.mock.method(globalThis, 'fetch', async () => Response.json(file))
  const open = { focus() {} }
  const overall = { dataset: { historyMode: 'overall' } }
  const root = { isConnected: true, querySelector: () => open, querySelectorAll: () => [overall] }
  async function show(mode) {
    offerHistory(root, balance, mode, new AbortController().signal)
    await open.onclick()
    return root.innerHTML
  }
  assert.match(await show('fit'), /data-history-mode="all" aria-pressed="true">Endgame/)
  assert.match(root.innerHTML, /Initial field · Generation 0/)
  assert.match(root.innerHTML, /20s duels/)
  assert.doesNotMatch(root.innerHTML, /break/)
  assert.match(root.innerHTML, /Old &lt;hero&gt;<b>75\.0%/)
  assert.doesNotMatch(root.innerHTML, /Hero fit|Nine profiles|Cumulative duels/)
  overall.onclick()
  assert.match(root.innerHTML, /3 generations · Final score out of 100/)
  assert.doesNotMatch(root.innerHTML, /75\.0%/)
  file = { ...common, generation: 12, recoverySeconds: 10 }
  assert.match(await show('profiles'), /Generation 12/)
  assert.match(root.innerHTML, /20s duel · 10s break if both survive · Up to 20s more/)
  overall.onclick()
  assert.match(root.innerHTML, /20s duels/)
  assert.doesNotMatch(root.innerHTML, /break/)
  file = { ...common, rounds: 40, fit: all, profiles: all }
  assert.match(await show('fit'), /data-history-mode="fit" aria-pressed="true">Hero fit/)
  assert.match(root.innerHTML, /Complete pool/)
  assert.match(await show('all'), /40 rounds/)
  assert.match(root.innerHTML, /Cumulative duels/)
})
