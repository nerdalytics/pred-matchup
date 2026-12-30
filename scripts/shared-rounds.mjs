// Each stage freezes its candidates before distributing disjoint sections
// of the same round-major schedule used by a browser and the CLI.
import { hash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { fightSettings } from '../match-rules.js'
import { db as roster } from '../qa/fight-fixture.js'
import { sharedRounds, sharedSeconds } from '../tournament-checkpoint.js'
import { buildPool } from '../tournament-pool.js'
import { makeResults, maxBytes, maxPairs, readResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'
import { fightPool } from './fight-pool.mjs'
import { rulesVersion } from './tournament-version.mjs'

const root = resolve(import.meta.dirname, '..')
const filename = (index) => `rounds-${index}.json`
const stages = [20, 30, sharedRounds]

function read(path) {
  if (statSync(path).size > maxBytes) throw new Error('Shared tournament exceeds the file size limit.')
  return JSON.parse(readFileSync(path, 'utf8'))
}

// Read only integer outcomes from a preceding stage. Rebuild and compare
// the exact schedule and candidates, without invoking a simulator.
function replay(engine, state, pairs, from, size) {
  const scores = new Array(size)
  for (let k = 0; k < size; k++) {
    const pair = pairs[from + k]
    if (
      !Array.isArray(pair) ||
      pair.length !== 4 ||
      !pair.every(Number.isSafeInteger) ||
      pair[2] < 0 ||
      pair[3] < 0 ||
      pair[2] + pair[3] > engine.fightsPerPair
    )
      throw new Error('Invalid tournament scores.')
    scores[k] = { wins: pair[2], draws: pair[3] }
  }
  engine.batch(
    state,
    size,
    (i, j) => {
      const pair = pairs[Number(state.done)]
      if (pair[0] !== i || pair[1] !== j) throw new Error('Unexpected tournament pairing.')
    },
    scores,
  )
}

async function schedule(db, groups, count, through, prior) {
  const stage = stages.indexOf(through)
  if (stage < 0 || Boolean(prior) !== stage > 0) throw new Error('Invalid tournament stage.')
  const balance = await balanceKey(db, rulesVersion(root))
  const fight = fightSettings({ seconds: sharedSeconds, minute: 30, peak: true })
  const config = { mode: 'all', balance, fight, groups }
  const engine = createRun(db, config)
  const state = engine.start()
  const size = Number(engine.through(BigInt(through)))
  if (size > maxPairs) throw new Error('Shared tournament exceeds the export limit.')
  const previous = prior && read(prior)
  const start = Number(engine.through(BigInt(stages[stage - 1] ?? 0)))
  if (prior) {
    if (previous?.balance !== balance || !Array.isArray(previous.pairs) || previous.pairs.length !== start)
      throw new Error('Invalid preceding tournament stage.')
    replay(engine, state, previous.pairs, 0, start)
    if (!isDeepStrictEqual(makeResults(config, engine, state, previous.pairs), previous))
      throw new Error('Unexpected preceding tournament builds or settings.')
  }
  const boundary = (index) => Math.floor(((size - start) * index) / count)
  const frozen = { ...config, groups: engine.frozen() }
  const key = hash('sha256', JSON.stringify([through, count, frozen, state.parents]))
  return { config, engine, frozen, state, start, size, boundary, key, pairs: previous?.pairs ?? [] }
}

export async function runRounds(index, count, dir, db = roster, workers = fightPool, through = 20, prior) {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > db.heroes.size ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= count
  )
    throw new Error('Invalid tournament partition index or count.')
  const pool = workers(db, Math.min(availableParallelism(), db.heroes.size))
  try {
    const groups = await pool.prepare('profiles', [...db.heroes.keys()])
    const { frozen, engine, state, boundary, key } = await schedule(db, groups, count, through, prior)
    const tasks = []
    let offset = 0
    const skip = boundary(index)
    for (const { i, j } of engine.schedule(state, boundary(index + 1))) {
      if (offset++ >= skip) tasks.push([i, j])
    }
    await pool.configure(frozen)
    const scores = await pool.score(tasks)
    const pairs = tasks.map(([i, j], k) => [i, j, scores[k].wins, scores[k].draws])
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, filename(index)), JSON.stringify({ key, index, pairs }), { flag: 'wx' })
    console.log(`Part ${index + 1}/${count} · ${pairs.length * engine.fightsPerPair} fights`)
  } finally {
    await pool.close()
  }
}

export async function mergeRounds(
  dir,
  out,
  db = roster,
  groups = [...buildPool(db, 'profiles')],
  through = 20,
  prior,
) {
  const files = readdirSync(dir, { withFileTypes: true })
  const count = files.length
  const names = new Set(files.filter((file) => file.isFile()).map((file) => file.name))
  if (!count || count > db.heroes.size || !files.every((_, i) => names.has(filename(i))))
    throw new Error('Expected consecutive tournament parts starting at zero.')
  const { config, engine, state, start, size, boundary, key, pairs } = await schedule(
    db,
    groups,
    count,
    through,
    prior,
  )
  let bytes = prior ? statSync(prior).size : 0
  for (let index = 0; index < count; index++) {
    const path = join(dir, filename(index))
    bytes += statSync(path).size
    if (bytes > maxBytes) throw new Error('Shared tournament exceeds the file size limit.')
    const part = read(path)
    if (
      part?.key !== key ||
      part.index !== index ||
      !Array.isArray(part.pairs) ||
      part.pairs.length !== boundary(index + 1) - boundary(index)
    )
      throw new Error(`Incomplete or mismatched tournament part ${index}.`)
    for (const pair of part.pairs) pairs.push(pair)
  }
  replay(engine, state, pairs, start, size - start)
  const file = makeResults(config, engine, state, pairs)
  const report = readResults(db, file, config.balance)
  if (!isDeepStrictEqual(report.improvements, state.improvements))
    throw new Error('Inconsistent round gains.')
  const json = JSON.stringify(file)
  if (Buffer.byteLength(json) > maxBytes) throw new Error('Shared tournament exceeds the file size limit.')
  writeFileSync(out, json, { flag: 'wx' })
  console.log(
    `Merged ${through} rounds · ${start} pairings reused · ${size} pairings · ${size * engine.fightsPerPair} fights`,
  )
  for (const { round, gains } of state.improvements)
    if (round > 1) console.log(`Round ${round} · ${gains.length} heroes improved`)
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2)
  if (command === 'run' && [4, 5].includes(args.length))
    await runRounds(Number(args[0]), Number(args[1]), args[2], roster, fightPool, Number(args[3]), args[4])
  else if (command === 'merge' && [3, 4].includes(args.length))
    await mergeRounds(args[0], args[1], roster, undefined, Number(args[2]), args[3])
  else
    throw new Error(
      'Use run INDEX COUNT OUTPUT_DIR THROUGH [PRIOR.json] or merge INPUT_DIR OUTPUT.json THROUGH [PRIOR.json].',
    )
}
