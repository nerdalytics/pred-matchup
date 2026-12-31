import { evolutionFights } from './evolution-fights.js'
import { duels } from './tournament-engine.js'
import { buildPool } from './tournament-pool.js'
import { createRun } from './tournament-run.js'

// A scorer owns its projection cache. It never advances the schedule,
// chooses parents, restores a checkpoint or writes a result.
export function fightEvaluator(db, profileLimit) {
  let score, configured
  return ({ type, generation, config, tasks }) => {
    if (type === 'prepare')
      return tasks.map(([mode, hero, role]) => buildPool(db, mode, [hero], role).next().value)
    if (type === 'configure') {
      const { mode, groups, fight } = config
      const limit = profileLimit ?? (mode === 'all' ? groups.length * 40 : 128)
      if (mode === 'endgame') {
        // The coordinator has already frozen the whole field in hero order.
        const entrant = (i) => groups[i % groups.length][Math.floor(i / groups.length)]
        score = duels(db, fight, entrant, groups.length * 20)
      } else {
        score =
          mode === 'evolution'
            ? evolutionFights(db, groups, fight.seconds)
            : duels(db, fight, createRun(db, config).entrant, limit)
      }
      configured = generation
      return true
    }
    if (type !== 'score' || !score || generation !== configured)
      throw new Error('Unexpected tournament generation.')
    return tasks.map((task) => score(...task))
  }
}

export function scorer(db, profileLimit) {
  const evaluate = fightEvaluator(db, profileLimit)
  return (request) => ({ id: request.id, generation: request.generation, result: evaluate(request) })
}
