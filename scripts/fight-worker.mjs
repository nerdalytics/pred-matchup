import { workerData as db, parentPort } from 'node:worker_threads'
import { seedCount } from '../endgame-candidates.js'
import { duelEvaluator } from '../odin-duels.js'
import { nativeScoring } from './odin-native.mjs'

const host = await nativeScoring(db, process.env.ENDGAME_ODIN)
const evaluate = duelEvaluator(db, host, host ? db.heroes.size * seedCount : undefined, true)
parentPort.on('message', (request) => {
  if (!request.timePairs || request.type !== 'score')
    return parentPort.postMessage({
      id: request.id,
      generation: request.generation,
      result: evaluate(request),
    })
  // Keep the scorer, its projection cache and the assigned slice. Thread CPU
  // excludes time waiting on other workers or the host scheduler.
  const result = request.tasks.map((task) => {
    const start = process.threadCpuUsage()
    const [pair] = evaluate({ ...request, tasks: [task] })
    const { user, system } = process.threadCpuUsage(start)
    return { ...pair, cpuMicros: user + system }
  })
  parentPort.postMessage({ id: request.id, generation: request.generation, result })
})
