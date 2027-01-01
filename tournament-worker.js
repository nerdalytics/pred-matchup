import { alternateRoles } from './evolution.js'
import { fightSettings } from './match-rules.js'
import { loadDuels } from './odin-wasm.js'
import { browserPool } from './tournament-browser-pool.js'
import { generationPlan, nextGeneration, rewindGeneration } from './tournament-generations.js'
import { poolMode } from './tournament-pool.js'
import { scoreByte } from './tournament-ranges.js'
import { maxPairs, publishedResults, readResults } from './tournament-results.js'
import { createRun } from './tournament-run.js'
import { balanceKey, tournamentStore } from './tournament-store.js'

async function matchingReport(data) {
  try {
    const file = data.imported ?? (data.manifest.shared ? null : await publishedResults())
    if (file?.seconds === data.manifest.fight.seconds) return readResults(data.db, file, data.balance)
  } catch {
    // The local simulator stays available offline and after a balance update.
  }
}

async function prepare({ db, mode, seconds, settings, balance }, queue) {
  const groups = await queue.prepare(
    (id) => poolMode(mode, id, settings),
    db.heroes.keys(),
    undefined,
    undefined,
    (preparing) => self.postMessage({ preparing }),
  )
  const fight = fightSettings({ seconds, minute: 30, peak: true })
  const manifest = { groups, mode, fight, balance }
  if (mode === 'evolution') {
    manifest.settings = settings
    manifest.starters = await queue.prepare('profiles', alternateRoles(db, settings), settings.role)
  }
  const { total, builds, fightsPerPair, fights, start, rankingCount, counterCount } = createRun(db, manifest)
  return {
    ready: { ...manifest, total, builds, fightsPerPair, fights, rankingCount, counterCount },
    state: start(),
  }
}

// Only the coordinator resolves imported scores and controls parent
// selection. A generation change replaces the frozen workers' groups
// before any new entrant index can be scored.
function resume(data, queue, accelerated, report) {
  const { db, manifest, state, recordUntil = maxPairs } = data
  const { mode, total, fightsPerPair, balance } = manifest
  let engine = createRun(db, manifest, report)
  if (balance !== data.balance || engine.total !== total || engine.fightsPerPair !== fightsPerPair)
    throw new Error('The saved schedule changed. Prepare new builds.')
  engine.validate(state)
  let limit = total
  let generation
  if (mode === 'all') {
    const plan = generationPlan(manifest, engine, state)
    if (plan.rewind) throw new Error(`Return to round ${plan.rewind} before evolving new builds.`)
    if (plan.extend) {
      generation = nextGeneration(db, manifest, engine, state)
      engine = createRun(db, generation, report)
      engine.validate(state)
    }
    limit = data.oneRound ? engine.through(state.depth + 1n) : plan.limit
  }
  let reused = 0
  let configured
  async function advance(size, collect) {
    if (queue.size === 1 && !accelerated) return engine.batch(state, size, collect)
    const tasks = engine.tasks(state, size)
    if (!tasks.length) return engine.batch(state, size, collect, [])
    const groups = engine.frozen?.() ?? manifest.groups
    if (groups !== configured) {
      await queue.configure({ mode, fight: manifest.fight, groups })
      configured = groups
    }
    const scores = await queue.score(tasks)
    engine.batch(state, size, collect, scores)
  }

  return async () => {
    const pairs = []
    const packed = mode === 'all'
    function collect(i, j, { wins, draws }, cached) {
      if (cached) reused++
      if (state.done < recordUntil) pairs.push(packed ? scoreByte(wins, draws) : [i, j, wins, draws])
    }
    const start = performance.now()
    const before = state.done
    // The browser selects survivors between complete rounds, never mid-batch.
    const stop = packed ? engine.through(state.depth + 1n) : limit
    const previousRows = state.rows.length
    const previousDiscoveries = state.discoveries?.length
    do {
      const left = Math.min(Number(stop - state.done), 256 - Number(state.done - before), queue.size * 8)
      await advance(engine.batchSize?.(state, left) ?? left, collect)
    } while (state.done < stop && performance.now() - start < 750 && state.done - before < 256)
    // A full roster produces thousands of ranked builds. Send each once.
    const delta = state.discoveries
      ? {
          ...state,
          rows: state.rows.slice(previousRows),
          discoveries: state.discoveries.slice(previousDiscoveries),
        }
      : state
    const reply = {
      state: delta,
      pairs: packed ? Uint8Array.from(pairs) : pairs,
      reused,
      paused: state.done === limit,
    }
    // The page writes this field and its first results in one transaction.
    // A paused or failed worker cannot leave unscored children behind.
    if (generation) {
      reply.generation = generation
      generation = undefined
    }
    return reply
  }
}

// Each launch owns a new worker and private channels. A page may request
// another batch only after committing the exact cursor we just sent.
let pool, next, cursor, busy
const lostHelpers = new Set()
self.onmessage = async ({ data }) => {
  if (data.failed !== undefined) {
    // A worker can fail before balance verification or Wasm loading finishes.
    if (pool) pool.fail(data.failed)
    else lostHelpers.add(data.failed)
    return
  }
  if (busy || (data.next ? !next || data.done !== cursor : pool)) return
  busy = true
  try {
    if (!data.next) {
      if ((await balanceKey(data.db)) !== data.balance)
        throw new Error('Balance or simulation changed. Reload before continuing.')
      if (data.rewind) {
        const chunks = await tournamentStore(undefined, data.progress.revision)
        const result = rewindGeneration(data.db, data.manifest, data.progress, chunks)
        self.postMessage({ ...result, rewind: true }, [result.pairs.buffer])
        return
      }
      // Overlap compilation and the optional previous results lookup. Both
      // start only once the player actually runs a verified tournament.
      const [module, report] = data.prepare
        ? []
        : await Promise.all([
            loadDuels(data.balance, data.manifest),
            data.manifest.mode === 'evolution' ? undefined : matchingReport(data),
          ])
      pool = browserPool(data.db, data.ports, module)
      for (const index of lostHelpers) pool.fail(index)
      lostHelpers.clear()
      if (!data.prepare) next = resume(data, pool.queue, Boolean(module), report)
    }
    const reply = data.prepare ? await prepare(data, pool.queue) : await next()
    cursor = reply.state.done
    if (reply.ready || reply.paused) {
      await pool.queue.close()
      pool = next = undefined
    }
    self.postMessage(reply)
  } catch (error) {
    await pool?.queue.close()
    pool = next = undefined
    self.postMessage({ error: error.message || 'Could not simulate this matchup.' })
  } finally {
    busy = false
  }
}
