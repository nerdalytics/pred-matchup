import assert from 'node:assert/strict'
import { copyFileSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { fightSettings } from '../match-rules.js'
import { db as source } from '../qa/fight-fixture.js'
import { runTournament } from '../scripts/run-tournament.mjs'
import { evolve } from '../tournament-candidates.js'
import { generationPlan, nextGeneration, rewindGeneration } from '../tournament-generations.js'
import { buildPool } from '../tournament-pool.js'
import { scoreByte } from '../tournament-ranges.js'
import { makeResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { readStandings, standingsFile } from '../tournament-standings.js'
import { balanceKey, checkpoint } from '../tournament-store.js'

const ids = ['grim-exe', 'twinblast']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const balance = await balanceKey(db)
const fight = fightSettings({ seconds: 20, minute: 30, peak: true })
const config = { mode: 'all', fight, balance, groups: [...buildPool(db, 'profiles')] }
const initial = createRun(db, config)
const pairs = []
function advance(engine, state, count, log) {
  const scores = Array.from({ length: count }, (_, i) => ({ wins: i % 6, draws: i % 2 }))
  return engine.batch(state, count, (a, b, { wins, draws }) => log.push([a, b, wins, draws]), scores)
}

const state = advance(initial, initial.start(), 40 ** 2, pairs)
let groups = initial.frozen()
for (const end of [50, 60]) {
  groups = evolve(db, groups, state.rows)
  advance(createRun(db, { ...config, groups }), state, end ** 2 - pairs.length, pairs)
}
const manifest = {
  ...config,
  groups,
  shared: true,
  sharedDepth: 60,
  total: initial.total,
  fightsPerPair: initial.fightsPerPair,
}

test('rewind removes every post-generation result, including opponents that changed the original leaders', () => {
  const tail = { ...manifest, sharedDepth: 61 }
  const engine = createRun(db, tail)
  const later = advance(engine, structuredClone(state), 75 ** 2 - 60 ** 2 - 13, [])
  const progress = { state: later, reused: 61 ** 2, revision: 'later' }
  const bytes = Uint8Array.from(pairs, ([, , w, d]) => scoreByte(w, d))
  const chunks = [pairs[0], bytes.slice(1, 2000), bytes.slice(2000), Uint8Array.of(255)]
  assert.deepEqual(generationPlan(tail, engine, later), { rewind: 60, boundary: 3600n })
  assert.throws(() => nextGeneration(db, tail, engine, later), /end of a generation/)
  assert.throws(() => rewindGeneration(db, tail, progress, chunks.slice(0, 2)), /Missing scores/)
  assert.throws(() => rewindGeneration(db, tail, progress, [bytes.with(1, 255)]), /Invalid tournament/)
  assert.throws(() => rewindGeneration(db, tail, progress, [bytes.with(1, 6)]), /do not match/)
  const reset = rewindGeneration(db, tail, progress, chunks)
  assert.deepEqual(reset.state, state)
  assert.deepEqual(reset.pairs, bytes)
  assert.equal(reset.ready.sharedDepth, 60)
  assert.equal(reset.reused, 3600)
  assert.equal(progress.state.depth, 74n)
  const change = { expected: 'later', rewind: true, manifest: reset.ready, progress: { state }, pairs: bytes }
  assert.equal(checkpoint(progress, change).state.done, 3600n)
  assert.throws(() => checkpoint(progress, { ...change, expected: 'old' }), /Another tab/)
  assert.throws(() => checkpoint(progress, { ...change, pairs: bytes.slice(1) }), /Invalid tournament rewind/)
  assert.throws(() => checkpoint(progress, { ...change, rewind: false }), /cover/)
})

test('generation 5 pauses at 70, resumes the same children mid-block, then selects G6 from the new scores', async (t) => {
  const engine = createRun(db, manifest)
  const next = nextGeneration(db, manifest, engine, state)
  assert.equal(next.sharedDepth, 60)
  assert.equal(next.evolved, 70)
  const run = createRun(db, next)
  const allPairs = pairs.slice()
  const at70 = advance(run, structuredClone(state), 70 ** 2 - 60 ** 2, allPairs)
  const imported = makeResults(next, run, at70, allPairs)
  let reply
  globalThis.self = {
    postMessage: (data) => {
      reply = structuredClone(data)
    },
  }
  t.after(() => delete globalThis.self)
  await import('../tournament-worker.js')
  async function send(data) {
    reply = undefined
    await self.onmessage({ data })
    assert.equal(reply.error, undefined)
    return reply
  }
  async function play(start, saved, oneRound) {
    let current = await send({
      manifest: saved,
      state: structuredClone(start),
      db,
      balance,
      imported,
      oneRound,
    })
    assert.deepEqual(current.generation, oneRound ? next : undefined)
    while (!current.paused) {
      current = await send({ next: true, done: current.state.done })
      assert.equal(current.generation, undefined)
    }
    assert.equal(BigInt(current.reused), current.state.done - start.done)
    return current.state
  }
  const at61 = await play(state, manifest, true)
  assert.equal(at61.depth, 61n)
  const file = standingsFile(next, run, at61)
  assert.equal(file.groups[0].length, 70)
  const copy = readStandings(db, file, balance)
  assert.throws(() => nextGeneration(db, copy.ready, copy.engine, copy.state), /end of a generation/)
  const finished = await play(copy.state, copy.ready, false)
  assert.deepEqual(finished, at70)
  const g6 = nextGeneration(db, copy.ready, copy.engine, finished)
  assert.deepEqual(g6.groups, JSON.parse(JSON.stringify(evolve(db, next.groups, at70.rows))))
  assert.match(g6.groups[0][70].name, /Round 71 · G6/)
})

test('the CLI freezes and persists new candidates before a resume into generation 8', async (t) => {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'pred-generation-'))
  t.after(() => temp.remove())
  const cached = join(temp.path, 'cached.json')
  const out = join(temp.path, 'out.json')
  const allPairs = pairs.slice()
  const full = structuredClone(state)
  let config = manifest
  let engine = createRun(db, config)
  for (const end of [70, 80, 90, 100]) {
    config = nextGeneration(db, config, engine, full)
    engine = createRun(db, config)
    advance(engine, full, end ** 2 - allPairs.length, allPairs)
  }
  const expected = makeResults(config, engine, full, allPairs)
  writeFileSync(cached, JSON.stringify(expected))
  const controller = new AbortController()
  const args = [
    '--run',
    '--mode',
    'all',
    '--rounds',
    '100',
    '--reuse',
    cached,
    '--out',
    out,
    '--workers',
    '1',
  ]
  const log = (line) => {
    if (line === '8100 / 10000 pairings saved') controller.abort()
  }
  await runTournament(args, { db, signal: controller.signal, log })
  assert.equal(controller.signal.aborted, true)
  // Without a frozen generation marker, later rounds belong to the old
  // schedule. Even a preview should flag this before opening a writable run.
  const legacy = join(temp.path, 'legacy.json')
  const path = `${legacy}.sqlite`
  copyFileSync(`${out}.sqlite`, path)
  const checkpoint = new DatabaseSync(path)
  try {
    checkpoint.exec("UPDATE run SET groups = json_remove(groups, '$.evolved')")
  } finally {
    checkpoint.close()
  }
  const before = readFileSync(path)
  await assert.rejects(runTournament(['--out', legacy, '--resume'], { db, log }), /old experiments/)
  assert.deepEqual(readFileSync(path), before)
  const messages = []
  await runTournament([...args, '--resume'], { db, log: (line) => messages.push(line) })
  assert.ok(messages.includes('Reused 1900 published pairings.'))
  assert.deepEqual(JSON.parse(readFileSync(out)), expected)
})
