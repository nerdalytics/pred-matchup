// Each target owns its nine ranking searches plus all Counter searches
// against those winners. Keep the entire roster for seeds and matchmaking.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { evolutionResults, readEvolutionResults } from '../evolution.js'
import { fightSettings } from '../match-rules.js'
import { db as roster } from '../qa/fight-fixture.js'
import { maxBytes } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'
import { fightPool } from './fight-pool.mjs'
import { settings } from './publish-rankings.mjs'
import { rulesVersion } from './tournament-version.mjs'

const root = resolve(import.meta.dirname, '..')
const targetSettings = (opponent) => ({ ...settings, goal: 'opponent', opponent })

function heroes(db) {
  const ids = [...db.heroes.keys()]
  if (!ids.every((id) => /^[a-z0-9-]+$/.test(id))) throw new Error('Invalid hero ID.')
  return ids
}

export async function runPartition(index, count, dir, db = roster, workers = fightPool) {
  const ids = heroes(db)
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > ids.length ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= count
  )
    throw new Error('Choose a zero-based partition index and a count within the roster size.')
  const targets = ids.filter((_, i) => i % count === index)
  const balance = await balanceKey(db, rulesVersion(root))
  const fight = fightSettings({ seconds: settings.seconds, minute: 30, peak: true })
  mkdirSync(dir, { recursive: true })
  const pool = workers(db, availableParallelism())
  try {
    const groups = await pool.prepare('profiles', ids)
    const config = { mode: 'evolution', balance, fight, groups }
    await pool.configure(config)
    for (const id of targets) {
      const manifest = { ...config, settings: targetSettings(id) }
      const engine = createRun(db, manifest)
      const state = engine.start()
      const size = 256
      while (state.done < engine.total) {
        const scores = await pool.score(engine.tasks(state, size))
        engine.batch(state, size, null, scores)
      }
      const file = evolutionResults(manifest, engine, state)
      writeFileSync(join(dir, `${id}.json`), JSON.stringify(file), { flag: 'wx' })
      console.log(`Completed ${id} · ${engine.fights} fights`)
    }
  } finally {
    await pool.close()
  }
}

export async function mergePartitions(dir, out, db = roster) {
  const ids = heroes(db)
  const balance = await balanceKey(db, rulesVersion(root))
  const names = new Set(
    readdirSync(dir, { withFileTypes: true }).map((entry) => entry.isFile() && entry.name),
  )
  if (names.size !== ids.length || !ids.every((id) => names.has(`${id}.json`)))
    throw new Error('Expected exactly one result per opponent.')
  let bytes = 0
  const parts = ids.map((id) => {
    const path = join(dir, `${id}.json`)
    bytes += statSync(path).size
    if (bytes > maxBytes) throw new Error('Tournament partitions exceed the export size limit.')
    const file = JSON.parse(readFileSync(path, 'utf8'))
    if (!file?.complete || !isDeepStrictEqual(file.settings, targetSettings(id)))
      throw new Error(`Incomplete or mismatched tournament for ${id}.`)
    readEvolutionResults(db, file, balance)
    return file
  })

  // The full engine writes the primary jobs first, then Counter grouped
  // by subject. Stable sorting keeps roster order of targets and finalists.
  const order = new Map(ids.map((id, i) => [id, i]))
  const counters = parts.flatMap((part) => part.rows)
  counters.sort((a, b) => order.get(a.player.hero) - order.get(b.player.hero))
  const rows = parts.flatMap((part) => part.discoveries).concat(counters)
  const file = { version: 2, mode: 'evolution', balance, settings, complete: true, rows, discoveries: [] }
  const clean = readEvolutionResults(db, file, balance).rows.map(({ counters, ...row }) => row)
  if (!isDeepStrictEqual(rows, clean)) throw new Error('Merged rankings differ from the validated results.')
  writeFileSync(out, JSON.stringify(file), { flag: 'wx' })
  console.log(`Merged ${parts.length} opponents · ${rows.length} finalists`)
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2)
  if (command === 'run' && args.length === 3) await runPartition(Number(args[0]), Number(args[1]), args[2])
  else if (command === 'merge' && args.length === 2) await mergePartitions(args[0], args[1])
  else throw new Error('Use run INDEX COUNT OUTPUT_DIR or merge INPUT_DIR OUTPUT.json.')
}
