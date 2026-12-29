import { parentPort, workerData as db } from 'node:worker_threads'
import { evolutionFights } from '../evolution-fights.js'
import { duels } from '../tournament-engine.js'
import { buildPool } from '../tournament-pool.js'
import { createRun } from '../tournament-run.js'

// Keep the catalogue, opening builds and projection cache on this thread
// across batches. Only the main thread owns the cursor and checkpoint.
let score
parentPort.on('message', ({ type, config, tasks }) => {
  if (type === 'configure') {
    const { mode, groups, fight } = config
    score =
      mode === 'evolution'
        ? evolutionFights(db, groups, fight.seconds)
        : duels(db, fight, createRun(db, config).entrant, mode === 'all' ? groups.length * 40 : 128)
    parentPort.postMessage(true)
  } else if (type === 'prepare') {
    parentPort.postMessage(tasks.map(([mode, hero, role]) => buildPool(db, mode, [hero], role).next().value))
  } else {
    parentPort.postMessage(tasks.map((task) => score(...task)))
  }
})
