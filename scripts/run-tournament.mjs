// Run from a checkout with the same Node release as CI. A private SQLite
// checkpoint keeps every score and the cursor in one transaction. Only the
// validated JSON export belongs in the public data directory.
import { randomUUID } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setImmediate } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { fightSettings } from '../match.js'
import { db as roster } from '../qa/fight-fixture.js'
import { buildPool } from '../tournament-pool.js'
import { makeResults, maxBytes, maxPairs, readResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'
import { rulesVersion } from './tournament-version.mjs'

const root = resolve(import.meta.dirname, '..')
const help = `node scripts/run-tournament.mjs [--mode fit|profiles|all] [--rounds N]
  [--seconds 5..60] [--out FILE.json] [--resume] [--run]

Preview the workload first. Add --run to simulate and export.
Use fit for one build per hero (default) or profiles for all nine profiles.
With all, specify --rounds N to stop after N complete rounds.
Each duel lasts up to 20 seconds unless you specify --seconds.

Ctrl+C pauses at a checkpoint. Continue with --resume --run and the same
--out path. Never publish the private .sqlite checkpoint.
The default output is reports/tournament-results.json.
Copy the finished JSON to data/tournament-results.json to publish it.`

function options(args) {
  const { values } = parseArgs({
    args,
    options: {
      mode: { type: 'string' },
      rounds: { type: 'string' },
      seconds: { type: 'string' },
      out: { type: 'string' },
      run: { type: 'boolean' },
      resume: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  return values
}

function settings(values, saved) {
  const mode = values.mode ?? saved?.mode ?? 'fit'
  const seconds = Number(values.seconds ?? saved?.seconds ?? 20)
  const rounds = Number(values.rounds ?? saved?.rounds ?? 0)
  if (!['fit', 'profiles', 'all'].includes(mode)) throw new Error('Choose --mode fit, profiles or all.')
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 60)
    throw new Error('Choose --seconds from 5 to 60.')
  if (mode === 'all') {
    if (!Number.isSafeInteger(rounds) || rounds < 1) throw new Error('Use --rounds N with --mode all.')
  } else if (values.rounds !== undefined) throw new Error('--rounds only applies to --mode all.')
  if (saved && (mode !== saved.mode || seconds !== saved.seconds || rounds !== saved.rounds))
    throw new Error('The requested settings differ from the checkpoint.')
  return { mode, seconds, rounds }
}

function restore(path, balance) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const row = db.prepare('SELECT * FROM run').get()
    if (!row || row.balance !== balance) throw new Error('Balance or simulation changed. Start a new run.')
    const state = JSON.parse(row.progress)
    if (row.mode === 'all') {
      state.done = BigInt(state.done)
      state.depth = BigInt(state.depth)
    }
    const count = db.prepare('SELECT count(*) AS n FROM pairs').get().n
    if (count !== row.done || count !== Number(state.done)) throw new Error('Incomplete checkpoint.')
    return { ...row, state, groups: JSON.parse(row.groups) }
  } finally {
    db.close()
  }
}

function save(db, before, state, pairs) {
  // The target is capped by maxPairs, so even the streaming cursor and
  // round index fit exactly in a JSON number.
  const progress = JSON.stringify(state, (_, v) => (typeof v === 'bigint' ? Number(v) : v))
  db.exec('BEGIN IMMEDIATE')
  try {
    const update = db.prepare('UPDATE run SET done = ?, progress = ? WHERE done = ?')
    if (!update.run(Number(state.done), progress, before).changes)
      throw new Error('Another process advanced this checkpoint.')
    const insert = db.prepare('INSERT INTO pairs VALUES (?, ?, ?, ?)')
    for (const pair of pairs) insert.run(...pair)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function publish(out, file) {
  const temp = `${out}.${randomUUID()}.tmp`
  try {
    writeFileSync(temp, JSON.stringify(file), { flag: 'wx', flush: true })
    // Linking the completed file is atomic and refuses to replace an
    // existing result, even if it appeared during a long run.
    linkSync(temp, out)
  } finally {
    if (existsSync(temp)) unlinkSync(temp)
  }
}

function published(db, balance, seconds, log) {
  const path = resolve(root, 'data/tournament-results.json')
  if (!existsSync(path)) return
  try {
    const raw = readFileSync(path)
    if (raw.length > maxBytes) throw new Error('Results file exceeds the export size limit.')
    const file = JSON.parse(raw.toString())
    if (file === null) return
    const report = readResults(db, file, balance)
    if (report.seconds === seconds) return report
  } catch (error) {
    log(`Ignoring incompatible published results. ${error.message}`)
  }
}

export async function runTournament(args, { db = roster, signal, log = console.log } = {}) {
  const values = options(args)
  if (values.help) return log(help)
  const out = resolve(values.out ?? 'reports/tournament-results.json')
  if (!out.endsWith('.json')) throw new Error('Use --out FILE.json.')
  const path = `${out}.sqlite`
  if (values.run && existsSync(out)) throw new Error(`Output exists. Choose another --out path. ${out}`)
  if (values.resume && !existsSync(path)) throw new Error(`Missing checkpoint ${path}`)
  if (values.run && !values.resume && existsSync(path)) throw new Error('Checkpoint exists. Use --resume.')
  const balance = await balanceKey(db, rulesVersion(root))
  const saved = values.resume ? restore(path, balance) : null
  const { mode, seconds, rounds } = settings(values, saved)
  const groups = saved?.groups ?? []
  if (!saved) {
    log(`Preparing builds for ${db.heroes.size} heroes…`)
    for (const group of buildPool(db, mode === 'fit' ? 'fit' : 'profiles')) {
      groups.push(group)
      // Let Node deliver Ctrl+C during the initial roster scan.
      await setImmediate()
      if (signal?.aborted) return log('Preparation cancelled. No fights started.')
    }
  }
  const fight = fightSettings({ seconds, minute: 30, peak: true })
  const config = { groups, mode, fight, balance }
  const cache = values.run && published(db, balance, seconds, log)
  const engine = createRun(db, config, cache || undefined)
  const { total, builds, fightsPerPair } = engine
  const target = rounds ? engine.through(BigInt(rounds)) : total
  if (target > maxPairs) throw new Error(`Export limit is ${maxPairs} pairings. Choose fewer rounds.`)
  const goal = Number(target)
  const state = saved?.state ?? engine.start()
  engine.validate(state)
  if (state.done > goal) throw new Error('Checkpoint exceeds the requested run.')
  log(
    `${mode} · ${seconds}s · ${groups.length} heroes · ${goal} pairings · ${goal * fightsPerPair} fights · ${state.done} done`,
  )
  if (!values.run) return log('Preview only. Add --run to start.')
  if (!saved) {
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(path, '', { flag: 'wx', mode: 0o600 })
  }
  const storage = new DatabaseSync(path)
  try {
    if (!saved) {
      storage.exec(
        'CREATE TABLE run(balance, mode, seconds, rounds, groups, done, progress); CREATE TABLE pairs(a, b, wins, draws)',
      )
      storage
        .prepare('INSERT INTO run VALUES (?, ?, ?, ?, ?, 0, NULL)')
        .run(balance, mode, seconds, rounds, JSON.stringify(groups))
      save(storage, 0, state, [])
    }
    let reused = 0
    while (state.done < goal && !signal?.aborted) {
      const pairs = []
      const before = Number(state.done)
      const start = performance.now()
      do {
        const size = Math.min(8, goal - Number(state.done))
        engine.batch(state, size, (i, j, { wins, draws }, cached) => {
          if (cached) reused++
          pairs.push([i, j, wins, draws])
        })
        await setImmediate()
      } while (!signal?.aborted && state.done < goal && performance.now() - start < 2000)
      save(storage, before, state, pairs)
      log(`${state.done} / ${goal} pairings saved`)
    }
    if (reused) log(`Reused ${reused} published pairings.`)
    if (signal?.aborted)
      return log(`Paused at ${state.done} pairings. Resume with --resume --run. Checkpoint ${path}`)
    const pairs = storage.prepare('SELECT * FROM pairs ORDER BY rowid')
    pairs.setReturnArrays(true)
    const file = makeResults({ ...config, total, builds, fightsPerPair }, engine, state, pairs.all())
    readResults(db, file, balance)
    publish(out, file)
  } finally {
    storage.close()
  }
  unlinkSync(path)
  log(`Wrote ${out}`)
}

if (import.meta.main) {
  const controller = new AbortController()
  for (const name of ['SIGINT', 'SIGTERM']) process.once(name, () => controller.abort())
  try {
    await runTournament(process.argv.slice(2), { signal: controller.signal })
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
