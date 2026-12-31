import { Worker } from 'node:worker_threads'
import { fightChannel, fightQueue } from '../tournament-scheduler.js'

function start(db, timePairs) {
  const worker = new Worker(new URL('./fight-worker.mjs', import.meta.url), { workerData: db })
  const channel = fightChannel(
    (request) => worker.postMessage(timePairs ? { ...request, timePairs } : request),
    () => worker.terminate(),
  )
  worker.on('error', channel.fail)
  worker.on('messageerror', channel.fail)
  worker.on('exit', (code) => channel.fail(new Error(`Fight worker stopped (exit ${code}).`)))
  worker.on('message', channel.receive)
  return channel
}

export function fightPool(db, count, timePairs = false) {
  if (!Number.isSafeInteger(count) || count < 1) throw new RangeError('Invalid fight worker count.')
  const workers = []
  try {
    for (let i = 0; i < count; i++) workers.push(start(db, timePairs))
    return fightQueue(workers)
  } catch (error) {
    for (const worker of workers) void worker.close()
    throw error
  }
}
