import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fightSettings } from '../match-rules.js'
import { db as source } from '../qa/fight-fixture.js'
import { tournament } from '../qa/ranking-fixture.js'
import { stageRankings } from '../scripts/publish-rankings.mjs'
import { stageRounds } from '../scripts/publish-rounds.mjs'
import { stageHistory } from '../scripts/tournament-history.mjs'
import { checkHistory, historyLimit } from '../tournament-history.js'
import { buildPool } from '../tournament-pool.js'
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
