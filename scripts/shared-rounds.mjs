// Take contiguous slices of the browser's schedule. Each job evaluates
// only its assigned duels, preserving the original seats and initiative.
import { hash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { fightSettings } from '../match.js'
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

async function schedule(db, groups, count) {
  const balance = await balanceKey(db, rulesVersion(root))
  const fight = fightSettings({ seconds: sharedSeconds, minute: 30, peak: true })
  const config = { mode: 'all', balance, fight, groups }
  const engine = createRun(db, config)
  const size = Number(engine.through(BigInt(sharedRounds)))
  if (size > maxPairs) throw new Error('Shared tournament exceeds the export limit.')
  const boundary = (index) => Math.floor((size * index) / count)
  // Bind scores to the actual starter builds, rules, settings and partition layout.
  const key = hash('sha256', JSON.stringify([sharedRounds, count, config]))
  return { config, engine, size, boundary, key }
}

export async function runRounds(index, count, dir, db = roster, workers = fightPool) {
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
    const { config, engine, size, boundary, key } = await schedule(db, groups, count)
    const tasks = engine.tasks(engine.start(), size).slice(boundary(index), boundary(index + 1))
    await pool.configure(config)
    const scores = await pool.score(tasks)
    const pairs = tasks.map(([i, j], k) => [i, j, scores[k].wins, scores[k].draws])
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, filename(index)), JSON.stringify({ key, index, pairs }), { flag: 'wx' })
    console.log(`Part ${index + 1}/${count} · ${pairs.length * engine.fightsPerPair} fights`)
  } finally {
    await pool.close()
  }
}

export async function mergeRounds(dir, out, db = roster, groups = [...buildPool(db, 'profiles')]) {
  const files = readdirSync(dir, { withFileTypes: true })
  const count = files.length
  const names = new Set(files.filter((file) => file.isFile()).map((file) => file.name))
  if (!count || count > db.heroes.size || !files.every((_, i) => names.has(filename(i))))
    throw new Error('Expected consecutive tournament parts starting at zero.')
  const { config, engine, size, boundary, key } = await schedule(db, groups, count)
  let bytes = 0
  const pairs = files.flatMap((_, index) => {
    const path = join(dir, filename(index))
    bytes += statSync(path).size
    if (bytes > maxBytes) throw new Error('Shared tournament exceeds the file size limit.')
    const part = JSON.parse(readFileSync(path, 'utf8'))
    if (
      part?.key !== key ||
      part.index !== index ||
      !Array.isArray(part.pairs) ||
      part.pairs.length !== boundary(index + 1) - boundary(index)
    )
      throw new Error(`Incomplete or mismatched tournament part ${index}.`)
    return part.pairs
  })

  // Replay only the score counters in schedule order. A missing, extra or
  // transposed pairing must never shift the scores of subsequent duels.
  const scores = pairs.map(([, , wins, draws]) => ({ wins, draws }))
  const state = engine.start()
  engine.batch(
    state,
    size,
    (i, j) => {
      const pair = pairs[Number(state.done)]
      if (pair[0] !== i || pair[1] !== j) throw new Error('Unexpected tournament pairing.')
    },
    scores,
  )
  const file = makeResults(config, engine, state, pairs)
  readResults(db, file, config.balance)
  writeFileSync(out, JSON.stringify(file), { flag: 'wx' })
  console.log(`Merged ${sharedRounds} rounds · ${size} pairings · ${size * engine.fightsPerPair} fights`)
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2)
  if (command === 'run' && args.length === 3) await runRounds(Number(args[0]), Number(args[1]), args[2])
  else if (command === 'merge' && args.length === 2) await mergeRounds(args[0], args[1])
  else throw new Error('Use run INDEX COUNT OUTPUT_DIR or merge INPUT_DIR OUTPUT.json.')
}
