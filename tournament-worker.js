import { openRounds } from './published-rounds.js'
import { alternateRoles } from './evolution.js'
import { buildPool, poolMode } from './tournament-pool.js'
import { createRun } from './tournament-run.js'
import { balanceKey } from './tournament-store.js'
import { fightSettings } from './match.js'

import { maxPairs, publishedResults, readResults } from './tournament-results.js'

let engine, state, limit
let reused = 0
async function matchingReport(data) {
  try {
    const file = data.imported ?? (data.manifest.shared ? null : await publishedResults())
    if (file?.seconds === data.manifest.fight.seconds) return readResults(data.db, file, data.balance)
  } catch {
    // The local simulator stays available offline and after a balance update.
  }
}
// The page requests the next batch only after committing this one. Terminating
// this worker can lose an in-flight batch but cannot double-count any duels.
self.onmessage = async ({ data }) => {
  try {
    if (data.db && (await balanceKey(data.db)) !== data.balance)
      throw new Error('Balance or simulation changed. Reload before continuing.')
    if (data.prepare) {
      const { db, mode, seconds } = data
      // Load verified standings before generating even the opening builds.
      // An unavailable publication falls back to a local, unstarted preview.
      const shared = await openRounds(db, data.balance, mode, seconds).catch(() => undefined)
      if (shared) {
        self.postMessage(shared)
        return
      }
      const groups = []
      for (const id of db.heroes.keys()) {
        const [builds] = buildPool(db, poolMode(mode, id, data.settings), [id])
        groups.push(builds)
        self.postMessage({ preparing: groups.length })
      }
      const fight = fightSettings({ seconds, minute: 30, peak: true })
      const manifest = { groups, mode, fight, balance: data.balance }
      if (mode === 'evolution') {
        manifest.settings = data.settings
        manifest.starters = [
          ...buildPool(db, 'profiles', alternateRoles(db, data.settings), data.settings.role),
        ]
      }
      const { total, builds, fightsPerPair, fights, start, rankingCount, counterCount } = createRun(
        db,
        manifest,
      )
      self.postMessage({
        ready: { ...manifest, total, builds, fightsPerPair, fights, rankingCount, counterCount },
        state: start(),
      })
      return
    }
    if (data.manifest) {
      const { total, fightsPerPair, balance } = data.manifest
      const report = data.manifest.mode === 'evolution' ? undefined : await matchingReport(data)
      engine = createRun(data.db, data.manifest, report)
      if (balance !== data.balance || engine.total !== total || engine.fightsPerPair !== fightsPerPair)
        throw new Error('The saved schedule changed. Prepare new builds.')
      state = data.state
      engine.validate(state)
      limit = data.oneRound ? engine.through(state.depth + 1n) : total
    }
    const pairs = []
    function collect(i, j, { wins, draws }, cached) {
      if (cached) reused++
      if (state.done < maxPairs) pairs.push([i, j, wins, draws])
    }
    const start = performance.now()
    const before = state.done
    const previousRows = state.rows.length
    const previousDiscoveries = state.discoveries?.length
    do {
      const left = limit - state.done
      engine.batch(state, left < 8 ? Number(left) : 8, collect)
    } while (state.done < limit && performance.now() - start < 750 && state.done - before < 256)
    // A full roster produces thousands of ranked builds. Send each once.
    const delta = state.discoveries
      ? {
          ...state,
          rows: state.rows.slice(previousRows),
          discoveries: state.discoveries.slice(previousDiscoveries),
        }
      : state
    self.postMessage({ state: delta, pairs, reused, paused: state.done === limit })
  } catch (error) {
    self.postMessage({ error: error.message || 'Could not simulate this matchup.' })
  }
}
