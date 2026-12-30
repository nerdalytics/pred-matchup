// One coordinator freezes each generation. Workers score disjoint ranges
// without replaying the previous fights or enumerating other workers' pairs.
import { hash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { fightSettings } from '../match-rules.js'
import { db as roster } from '../qa/fight-fixture.js'
import { sharedRounds, sharedSeconds } from '../tournament-checkpoint.js'
import { checkScores, roundOffset, roundRange, scoreByte } from '../tournament-ranges.js'
import {
  makeResults,
  maxBytes,
  maxPairs,
  PackedPairs,
  readResults,
  resultsBlob,
} from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'
import { fightPool } from './fight-pool.mjs'
import { rulesVersion } from './tournament-version.mjs'

const root = resolve(import.meta.dirname, '..')
const filename = (index) => `rounds-${index}.json`
const stages = [0, 20, 30, sharedRounds]
const digest = (data) => hash('sha256', JSON.stringify(data))
const version = 1

// Include the parent checkpoint, partition boundaries and score order in the
// digest. A retry may replace an artifact, but cannot mix two schedules.
function write(path, data) {
  const json = JSON.stringify({ ...data, digest: digest(data) })
  if (Buffer.byteLength(json) > maxBytes) throw new Error('Shared tournament exceeds the file size limit.')
  writeFileSync(path, json, { flag: 'wx' })
}

function read(path) {
  if (statSync(path).size > maxBytes) throw new Error('Shared tournament exceeds the file size limit.')
  const { digest: key, ...data } = JSON.parse(readFileSync(path, 'utf8'))
  if (key !== digest(data)) throw new Error('Invalid shared tournament digest.')
  return { key, data }
}

function unpack(text, count) {
  if (typeof text !== 'string' || text.length !== Math.ceil(count / 3) * 4)
    throw new Error('Invalid tournament score count.')
  const bytes = Buffer.from(text, 'base64')
  if (bytes.length !== count || bytes.toString('base64') !== text)
    throw new Error('Invalid packed tournament scores.')
  return checkScores(bytes)
}

async function configFor(db, groups) {
  const balance = await balanceKey(db, rulesVersion(root))
  const fight = fightSettings({ seconds: sharedSeconds, minute: 30, peak: true })
  return { mode: 'all', balance, fight, groups }
}

function checkpoint(out, config, engine, state, scores) {
  engine.validate(state)
  const { rows, parents, improvements, depth } = state
  write(out, {
    version,
    balance: config.balance,
    seconds: config.fight.seconds,
    through: Number(depth),
    groups: engine.frozen(),
    rows,
    parents,
    improvements,
    scores: scores.toString('base64'),
  })
}

export async function prepareRounds(out, db = roster, workers = fightPool) {
  const pool = workers(db, Math.min(availableParallelism(), db.heroes.size))
  try {
    const groups = await pool.prepare('profiles', [...db.heroes.keys()])
    const config = await configFor(db, groups)
    const engine = createRun(db, config)
    checkpoint(out, config, engine, engine.start(), Buffer.alloc(0))
  } finally {
    await pool.close()
  }
}

async function schedule(db, count, through, prior) {
  const stage = stages.indexOf(through)
  if (stage < 1 || !prior) throw new Error('Invalid tournament stage.')
  const { key, data } = read(prior)
  const { groups } = data
  const config = await configFor(db, groups)
  const heroes = [...db.heroes.keys()]
  const pairs = (depth) => ((heroes.length * (heroes.length - 1)) / 2) * depth ** 2
  if (
    data.version !== version ||
    data.through !== stages[stage - 1] ||
    data.balance !== config.balance ||
    data.seconds !== sharedSeconds ||
    !Array.isArray(groups) ||
    groups.length !== heroes.length ||
    groups.some(
      (group, h) =>
        !Array.isArray(group) ||
        group.length !== through ||
        group.some((entry) => entry?.player?.hero !== heroes[h]),
    )
  )
    throw new Error('Invalid preceding tournament stage.')
  const start = pairs(data.through)
  const size = pairs(through)
  if (size > maxPairs) throw new Error('Shared tournament exceeds the export limit.')
  const boundary = (index) => start + Math.floor(((size - start) * index) / count)
  const range = (index) => ({
    version,
    key,
    through,
    count,
    index,
    start: boundary(index),
    end: boundary(index + 1),
  })
  return { config, data, start, size, range }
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
  const { config, range } = await schedule(db, count, through, prior)
  const part = range(index)
  const pool = workers(db, Math.min(availableParallelism(), db.heroes.size))
  try {
    await pool.configure(config)
    const bytes = Buffer.alloc(part.end - part.start)
    let offset = 0
    // Keep the worker queue bounded independently of tournament depth.
    for (let from = part.start; from < part.end; from += 4096) {
      const tasks = [...roundRange(db.heroes.size, from, Math.min(from + 4096, part.end))]
      for (const [k, [i, j]] of tasks.entries())
        if (roundOffset(db.heroes.size, i, j) !== from + k)
          throw new Error('Unexpected tournament range order.')
      const scores = await pool.score(tasks)
      if (scores.length !== tasks.length) throw new Error('Missing tournament scores.')
      for (const { wins, draws } of scores) bytes[offset++] = scoreByte(wins, draws)
    }
    if (offset !== bytes.length) throw new Error('Incomplete tournament range.')
    mkdirSync(dir, { recursive: true })
    write(join(dir, filename(index)), { ...part, scores: bytes.toString('base64') })
    console.log(`Part ${index + 1}/${count} · ${bytes.length} pairings`)
  } finally {
    await pool.close()
  }
}

export async function mergeRounds(dir, out, db = roster, through = 20, prior) {
  const files = readdirSync(dir, { withFileTypes: true })
  const count = files.length
  const names = new Set(files.filter((file) => file.isFile()).map((file) => file.name))
  if (!count || count > db.heroes.size || !files.every((_, i) => names.has(filename(i))))
    throw new Error('Expected consecutive tournament parts starting at zero.')
  const { config, data, start, size, range } = await schedule(db, count, through, prior)
  const engine = createRun(db, config)
  const { rows, parents, improvements } = data
  const state = { rows, parents, improvements, depth: BigInt(data.through), done: BigInt(start) }
  engine.validate(state)
  if (engine.through(BigInt(through)) !== BigInt(size)) throw new Error('Unexpected tournament depth.')
  const packed = Buffer.alloc(size)
  unpack(data.scores, start).copy(packed)
  for (let index = 0; index < count; index++) {
    const { scores, ...part } = read(join(dir, filename(index))).data
    if (!isDeepStrictEqual(part, range(index)))
      throw new Error(`Incomplete or mismatched tournament part ${index}.`)
    unpack(scores, part.end - part.start).copy(packed, part.start)
  }
  // Check direct addresses against the original stream before committing.
  // Never advance the checkpoint until every range has been accounted for.
  for (let from = start; from < size; from += 16384) {
    const bytes = packed.subarray(from, from + 16384)
    const scores = Array.from(bytes, (n) => ({ wins: n >> 3, draws: n & 7 }))
    engine.batch(
      state,
      bytes.length,
      (i, j) => {
        if (roundOffset(db.heroes.size, i, j) !== Number(state.done))
          throw new Error('Unexpected tournament pairing.')
      },
      scores,
    )
  }
  if (state.done !== BigInt(size) || state.depth !== BigInt(through))
    throw new Error('Incomplete tournament stage.')
  if (through < sharedRounds) checkpoint(out, config, engine, state, packed)
  else {
    // Keep the existing public JSON byte for byte. Materialize score rows
    // only during iteration, including the independent standings check.
    const file = makeResults(config, engine, state, new PackedPairs(engine, [packed]))
    const report = readResults(db, file, config.balance)
    if (
      report.rows.length !== state.rows.length ||
      report.rows.some(({ wins, draws }, i) => wins !== state.rows[i][0] || draws !== state.rows[i][1])
    )
      throw new Error('Inconsistent tournament standings.')
    if (!isDeepStrictEqual(report.improvements, state.improvements))
      throw new Error('Inconsistent round gains.')
    const blob = resultsBlob(file)
    if (blob.size > maxBytes) throw new Error('Shared tournament exceeds the file size limit.')
    writeFileSync(out, new Uint8Array(await blob.arrayBuffer()), { flag: 'wx' })
  }
  console.log(
    `Merged ${through} rounds · ${start} pairings reused · ${size} pairings · ${size * engine.fightsPerPair} fights`,
  )
  for (const { round, gains } of state.improvements)
    if (round > data.through && round > 1) console.log(`Round ${round} · ${gains.length} heroes improved`)
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2)
  if (command === 'prepare' && args.length === 1) await prepareRounds(args[0])
  else if (command === 'run' && args.length === 5)
    await runRounds(Number(args[0]), Number(args[1]), args[2], roster, fightPool, Number(args[3]), args[4])
  else if (command === 'merge' && args.length === 4)
    await mergeRounds(args[0], args[1], roster, Number(args[2]), args[3])
  else
    throw new Error(
      'Use prepare OUTPUT.json, run INDEX COUNT OUTPUT_DIR THROUGH PRIOR.json or merge INPUT_DIR OUTPUT.json THROUGH PRIOR.json.',
    )
}
