import { buildPool } from './tournament-pool.js'
import { createRun } from './tournament-run.js'
import { balanceKey } from './tournament-store.js'
import { fightSettings } from './match.js'

import { maxPairs, publishedResults, readResults } from './tournament-results.js'

let engine, state, limit
let reused = 0
async function matchingReport(data) {
  try {
    const file = data.imported ?? (await publishedResults())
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
      const groups = []
      for (const builds of buildPool(db, mode === 'fit' ? 'fit' : 'profiles')) {
        groups.push(builds)
        self.postMessage({ preparing: groups.length })
      }
      const fight = fightSettings({ seconds, minute: 30, peak: true })
      const manifest = { groups, mode, fight, balance: data.balance }
      const { total, builds, fightsPerPair, start } = createRun(db, manifest)
      self.postMessage({ ready: { ...manifest, total, builds, fightsPerPair }, state: start() })
      return
    }
    if (data.manifest) {
      const { total, fightsPerPair, balance } = data.manifest
      engine = createRun(data.db, data.manifest, await matchingReport(data))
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
    do {
      const left = limit - state.done
      engine.batch(state, left < 8 ? Number(left) : 8, collect)
    } while (state.done < limit && performance.now() - start < 750 && state.done - before < 256)
    self.postMessage({ state, pairs, reused, paused: state.done === limit })
  } catch (error) {
    self.postMessage({ error: error.message || 'Could not simulate this matchup.' })
  }
}
