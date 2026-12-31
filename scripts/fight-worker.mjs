import { parentPort, workerData as db } from 'node:worker_threads'
import { scorer } from '../tournament-evaluator.js'

const score = scorer(db)
parentPort.on('message', (request) => {
  if (!request.timePairs || request.type !== 'score') return parentPort.postMessage(score(request))
  // Keep the scorer, its projection cache and the assigned slice. Thread CPU
  // excludes time waiting on other workers or the host scheduler.
  const result = request.tasks.map((task) => {
    const start = process.threadCpuUsage()
    const [pair] = score({ ...request, tasks: [task] }).result
    const { user, system } = process.threadCpuUsage(start)
    return { ...pair, cpuMicros: user + system }
  })
  parentPort.postMessage({ id: request.id, generation: request.generation, result })
})
