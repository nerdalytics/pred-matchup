// Run from a checkout with the same Node release as CI. A private SQLite
// checkpoint keeps every score and the cursor in one transaction. Only the
// validated JSON export belongs in the public data directory.
import { randomUUID } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setImmediate } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { alternateRoles, evolutionResults, readEvolutionResults } from '../evolution.js'
import { fightSettings } from '../match-rules.js'
import { db as roster } from '../qa/fight-fixture.js'
import { poolMode } from '../tournament-pool.js'
import {
  makeResults,
  maxBuilds,
  maxBytes,
  maxLegacyPairs,
  maxPairs,
  readResults,
} from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { generationPlan, nextGeneration } from '../tournament-generations.js'
import { balanceKey } from '../tournament-store.js'
import { upgradePurchases } from '../tournament-update.js'
import { fightPool } from './fight-pool.mjs'
import { rulesVersion } from './tournament-version.mjs'

const root = resolve(import.meta.dirname, '..')
const help = `node scripts/run-tournament.mjs [--mode fit|profiles|all|evolution] [--workers N]
  [--rounds N] [--hero ID|all] [--role auto|Carry|Support|Midlane|Jungle|Offlane]
  [--goal overall|opponent|anti-tank|burst|sustain|support|tank|tank-mixed|comeback|scaling|all]
  [--generations 2..20] [--opponent ID]
  [--seconds 5..60] [--out FILE.json] [--reuse RESULTS.json] [--resume] [--run]

Preview the workload first. Add --run to simulate and export.
Use fit for one build per hero (default) or profiles for all nine profiles.
With all, specify --rounds N to stop after N complete rounds.
Use --reuse FILE.json to skip matching standard duels from a compatible export.
Evolution defaults to all heroes, auto role, overall ranking, 3 generations.
With --goal opponent or --goal all, Counter searches every other hero
by default. Use --opponent ID to limit Counter to one rival. Each rival
uses its strongest builds from the other nine rankings, run first.
Base duration is 20s.
By default the worker pool leaves one logical CPU free. Use --workers 1
for serial evaluation. You can change the worker count on resume.

Ctrl+C pauses at a checkpoint. Continue with --resume --run and the same
--out path. Never publish the private .sqlite checkpoint.
The default output is reports/tournament-results.json.
Open the JSON in Builds → Build tournament → Open results file.
GitHub Actions publishes the shared evolutionary rankings automatically.`

function parseOptions(args) {
  const { values } = parseArgs({
    args,
    options: {
      mode: { type: 'string' },
      rounds: { type: 'string' },
      workers: { type: 'string' },
      hero: { type: 'string' },
      role: { type: 'string' },
      goal: { type: 'string' },
      opponent: { type: 'string' },
      generations: { type: 'string' },
      seconds: { type: 'string' },
      out: { type: 'string' },
      reuse: { type: 'string' },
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
  if (!['fit', 'profiles', 'all', 'evolution'].includes(mode))
    throw new Error('Choose --mode fit, profiles, all or evolution.')
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 60)
    throw new Error('Choose --seconds from 5 to 60.')
  if (mode === 'all') {
    if (!Number.isSafeInteger(rounds) || rounds < 1) throw new Error('Use --rounds N with --mode all.')
  } else if (values.rounds !== undefined) throw new Error('--rounds only applies to --mode all.')
  if (saved && (mode !== saved.mode || seconds !== saved.seconds || rounds !== saved.rounds))
    throw new Error('The requested settings differ from the checkpoint.')
  let search
  if (mode === 'evolution') {
    if (values.reuse !== undefined) throw new Error('Duel reuse applies only to fit, profiles or all.')
    const old = saved?.opening.settings
    search = {
      hero: values.hero ?? old?.hero ?? 'all',
      role: values.role ?? old?.role ?? 'auto',
      goal: values.goal ?? old?.goal ?? 'overall',
      opponent: values.opponent ?? old?.opponent ?? '',
      generations: Number(values.generations ?? old?.generations ?? 3),
      seconds,
    }
    if (values.opponent !== undefined && (!values.opponent || !['all', 'opponent'].includes(search.goal)))
      throw new Error('Use --opponent ID only with --goal opponent or --goal all.')
    if (saved && JSON.stringify(search) !== JSON.stringify(old))
      throw new Error('The requested settings differ from the checkpoint.')
  } else if (['hero', 'role', 'goal', 'opponent', 'generations'].some((key) => values[key] !== undefined)) {
    throw new Error('Hero, role, goal, opponent and generations only apply to --mode evolution.')
  }
  return { mode, seconds, rounds, search }
}

// The state keeps all finished rankings for reuse in Counter. Store their
// lengths in the cursor and append only new results in the same transaction.
function lengths({ rows, discoveries }) {
  return { rows: rows.length, discoveries: discoveries.length }
}

function restore(path, balance, roster) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const row = db.prepare('SELECT * FROM run').get()
    if (!row) throw new Error('Missing tournament checkpoint.')
    const state = JSON.parse(row.progress)
    if (row.mode === 'evolution') {
      const rows = [],
        discoveries = []
      for (const { batch } of db.prepare('SELECT batch FROM rankings ORDER BY rowid').iterate()) {
        const chunk = JSON.parse(batch)
        rows.push(...chunk.rows)
        discoveries.push(...chunk.discoveries)
      }
      if (state.rows !== rows.length || state.discoveries !== discoveries.length)
        throw new Error('Incomplete checkpoint.')
      state.rows = rows
      state.discoveries = discoveries
    } else if (row.mode === 'all') {
      state.done = BigInt(state.done)
      state.depth = BigInt(state.depth)
    }
    const count = db.prepare('SELECT count(*) AS n FROM pairs').get().n
    if (count !== (row.mode === 'evolution' ? 0 : row.done) || row.done !== Number(state.done))
      throw new Error('Incomplete checkpoint.')
    const opening = JSON.parse(row.groups)
    if (row.balance !== balance) {
      const fight = fightSettings({ seconds: row.seconds, minute: 30, peak: true })
      const prior = { ...opening, fight, mode: row.mode, balance: row.balance }
      const next = upgradePurchases(roster, prior, state, balance)
      if (next === prior) throw new Error('Balance or simulation changed. Start a new run.')
      opening.groups = next.groups
    }
    return { ...row, state, opening }
  } finally {
    db.close()
  }
}

function save(db, before, state, pairs, from, generation) {
  // Ordinary runs are capped by maxPairs, so even the streaming cursor and
  // round index fit exactly in a JSON number.
  const progress = from
    ? JSON.stringify({ ...state, ...lengths(state) })
    : JSON.stringify(state, (_, v) => (typeof v === 'bigint' ? Number(v) : v))
  db.exec('BEGIN IMMEDIATE')
  try {
    const update = db.prepare('UPDATE run SET done = ?, progress = ? WHERE done = ?')
    if (!update.run(Number(state.done), progress, before).changes)
      throw new Error('Another process advanced this checkpoint.')
    if (generation) db.prepare('UPDATE run SET groups = ?').run(JSON.stringify(generation))
    if (from && (state.rows.length > from.rows || state.discoveries.length > from.discoveries)) {
      const batch = {
        rows: state.rows.slice(from.rows),
        discoveries: state.discoveries.slice(from.discoveries),
      }
      db.prepare('INSERT INTO rankings VALUES (?)').run(JSON.stringify(batch))
    }
    if (pairs.length) {
      const insert = db.prepare('INSERT INTO pairs VALUES (?, ?, ?, ?)')
      for (const pair of pairs) insert.run(...pair)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function publish(out, file) {
  const temp = `${out}.${randomUUID()}.tmp`
  try {
    const json = JSON.stringify(file)
    if (Buffer.byteLength(json) > maxBytes) throw new Error('Results file exceeds the export size limit.')
    writeFileSync(temp, json, { flag: 'wx', flush: true })
    // Linking the completed file is atomic and refuses to replace an
    // existing result, even if it appeared during a long run.
    linkSync(temp, out)
  } finally {
    if (existsSync(temp)) unlinkSync(temp)
  }
}

function published(db, balance, seconds, log, reuse) {
  const path = reuse === undefined ? resolve(root, 'data/tournament-results.json') : resolve(reuse)
  if (reuse !== undefined) {
    if (statSync(path).size > maxBytes) throw new Error('Results file exceeds the export size limit.')
    const report = readResults(db, JSON.parse(readFileSync(path, 'utf8')), balance)
    if (report.seconds !== seconds) throw new Error('Reuse requires the same duel duration.')
    return report
  }
  if (!existsSync(path)) return
  try {
    const raw = readFileSync(path)
    if (raw.length > maxBytes) throw new Error('Results file exceeds the export size limit.')
    const file = JSON.parse(raw.toString())
    if (file === null || file.version === 2 || (file.version === 3 && file.files)) return
    const report = readResults(db, file, balance)
    if (report.seconds === seconds) return report
  } catch (error) {
    log(`Ignoring incompatible published results. ${error.message}`)
  }
}

export async function runTournament(args, { db = roster, signal, log = console.log } = {}) {
  const values = parseOptions(args)
  if (values.help) return log(help)
  const out = resolve(values.out ?? 'reports/tournament-results.json')
  if (!out.endsWith('.json')) throw new Error('Use --out FILE.json.')
  const path = `${out}.sqlite`
  if (values.run && existsSync(out)) throw new Error(`Output exists. Choose another --out path. ${out}`)
  if (values.resume && !existsSync(path)) throw new Error(`Missing checkpoint ${path}`)
  if (values.run && !values.resume && existsSync(path)) throw new Error('Checkpoint exists. Use --resume.')
  const balance = await balanceKey(db, rulesVersion(root))
  const saved = values.resume ? restore(path, balance, db) : null
  const options = settings(values, saved)
  const workers = Number(values.workers ?? Math.min(db.heroes.size, Math.max(1, availableParallelism() - 1)))
  if (!Number.isSafeInteger(workers) || workers < 1 || workers > Math.max(2, availableParallelism()))
    throw new Error(`Choose --workers from 1 to ${Math.max(2, availableParallelism())}.`)
  const alternate = options.search ? alternateRoles(db, options.search) : []
  log(`Using ${workers} worker${workers === 1 ? '' : 's'} · ${availableParallelism()} logical CPUs available`)
  const pool = fightPool(db, workers)
  try {
    let opening = saved?.opening
    if (!opening) {
      log(`Preparing builds for ${db.heroes.size} heroes…`)
      const ids = [...db.heroes.keys()]
      const groups = new Map()
      for (const kind of ['profiles', 'fit']) {
        const heroes = ids.filter((id) => poolMode(options.mode, id, options.search) === kind)
        const prepared = await pool.prepare(kind, heroes, undefined, signal)
        for (const [i, g] of prepared.entries()) groups.set(heroes[i], g)
      }
      const starters = await pool.prepare('profiles', alternate, options.search?.role, signal)
      if (signal?.aborted) return log('Preparation cancelled. No fights started.')
      opening = { groups: ids.map((id) => groups.get(id)), starters, settings: options.search }
    }
    return await execute({
      db,
      log,
      signal,
      values,
      out,
      path,
      balance,
      saved,
      pool,
      opening,
      workers,
      ...options,
    })
  } finally {
    await pool.close()
  }
}

async function execute({
  db,
  log,
  signal,
  values,
  out,
  path,
  balance,
  saved,
  pool,
  opening,
  workers,
  mode,
  seconds,
  rounds,
  search,
}) {
  const unit = search ? 'evaluations' : 'pairings'
  const fight = fightSettings({ seconds, minute: 30, peak: true })
  let config = { ...opening, mode, fight, balance }
  const cache = !search && values.run && published(db, balance, seconds, log, values.reuse)
  let engine = createRun(db, config, cache || undefined)
  const { total, builds, fightsPerPair } = engine
  const target = rounds ? engine.through(BigInt(rounds)) : total
  const limit = mode === 'all' ? maxPairs : maxLegacyPairs
  if (!search && target > limit) throw new Error(`Export limit is ${limit} pairings. Choose fewer rounds.`)
  if (mode === 'all' && rounds * opening.groups.length > maxBuilds)
    throw new Error(`Export limit is ${maxBuilds} builds. Choose fewer rounds.`)
  const goal = Number(target)
  const state = saved?.state ?? engine.start()
  engine.validate(state)
  if (state.done > goal) throw new Error('Checkpoint exceeds the requested run.')
  // Refuse an obsolete schedule before migrating the SQLite checkpoint.
  if (mode === 'all' && state.done < goal && generationPlan(config, engine, state).rewind)
    throw new Error('This checkpoint includes old experiments. Start from the last evolved round.')
  let configured
  async function configure() {
    const groups = engine.frozen?.() ?? config.groups
    if (configured !== groups) {
      await pool.configure({ ...config, groups })
      configured = groups
    }
  }
  if (values.run) await configure()
  if (search) {
    log(`${search.hero} · ${search.role} · ${search.goal} · ${search.generations} generations`)
    if (engine.counterCount)
      log(
        `${engine.rankingCount} ranking searches · ${engine.counterCount} Counter matchup${engine.counterCount === 1 ? '' : 's'} · ${search.opponent || 'all opponents'}`,
      )
  }
  log(
    `${mode} · ${seconds}s · ${opening.groups.length} heroes · ${goal} ${unit} · ${engine.fights ?? goal * fightsPerPair} fights · ${state.done} done`,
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
        .run(balance, mode, seconds, rounds, JSON.stringify(opening))
      if (search) storage.exec('CREATE TABLE rankings(batch)')
      save(storage, 0, state, [], search && lengths(state))
    } else if (saved.balance !== balance) {
      const update = storage.prepare('UPDATE run SET balance = ?, groups = ? WHERE balance = ? AND done = ?')
      if (!update.run(balance, JSON.stringify(opening), saved.balance, saved.done).changes)
        throw new Error('Another process advanced this checkpoint.')
    }
    let reused = 0
    while (state.done < goal && !signal?.aborted) {
      let end = goal
      let generation
      if (mode === 'all') {
        const plan = generationPlan(config, engine, state)
        end = Math.min(goal, Number(plan.limit))
        if (plan.extend) {
          config = nextGeneration(db, config, engine, state)
          generation = { ...opening, groups: config.groups, evolved: config.evolved }
          engine = createRun(db, config, cache || undefined)
          engine.validate(state)
        }
      }
      const pairs = []
      const before = Number(state.done)
      const from = search && lengths(state)
      const preparingCounters = engine.counterCount && state.index < engine.rankingCount
      const start = performance.now()
      do {
        const remaining = Math.min(Math.max(8, workers * 4), end - Number(state.done))
        const size = engine.batchSize?.(state, remaining) ?? remaining
        if (engine.frozen && configured !== engine.frozen()) await configure()
        const tasks = engine.tasks(state, size)
        // A fully cached batch has no worker messages to yield to Ctrl+C.
        if (!tasks.length) await setImmediate()
        const scores = await pool.score(tasks)
        engine.batch(
          state,
          size,
          (i, j, { wins, draws }, cached) => {
            if (cached) reused++
            pairs.push([i, j, wins, draws])
          },
          scores,
        )
      } while (
        !signal?.aborted &&
        state.done < end &&
        !(preparingCounters && state.index === engine.rankingCount) &&
        performance.now() - start < 2000
      )
      save(storage, before, state, pairs, from, generation)
      log(`${state.done} / ${goal} ${unit} saved`)
      if (preparingCounters && state.index === engine.rankingCount)
        log('Opponent builds saved. Counter matchups are ready.')
    }
    if (reused) log(`Reused ${reused} published pairings.`)
    if (signal?.aborted)
      return log(`Paused at ${state.done} ${unit}. Resume with --resume --run. Checkpoint ${path}`)
    const pairs = storage.prepare('SELECT * FROM pairs ORDER BY rowid')
    pairs.setReturnArrays(true)
    const file = search
      ? evolutionResults(config, engine, state)
      : makeResults(
          { ...config, total, builds, fightsPerPair },
          engine,
          state,
          goal > maxLegacyPairs ? pairs.iterate() : pairs.all(),
        )
    if (search) readEvolutionResults(db, file, balance)
    else readResults(db, file, balance)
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
