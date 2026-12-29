import { evolutionResults } from '../evolution.js'
import { buildPool } from '../tournament-pool.js'
import { createRun } from '../tournament-run.js'

const settings = { hero: 'all', role: 'auto', goal: 'all', opponent: '', generations: 3, seconds: 20 }

// Keep the same finalists and discovery logic as a CLI run, but script the
// scores so testing publication never requires a full combat simulation.
export function tournament(db, balance) {
  const config = {
    settings,
    balance,
    mode: 'evolution',
    groups: [...buildPool(db, 'profiles')],
    fight: { seconds: settings.seconds },
  }
  const engine = createRun(db, config)
  const state = engine.start()
  while (state.done < engine.total) {
    const scores = engine.tasks(state, 256).map(([, , , seed], i) => ((seed + i) % 97) / 100)
    engine.batch(state, 256, null, scores)
  }
  return evolutionResults(config, engine, state)
}
