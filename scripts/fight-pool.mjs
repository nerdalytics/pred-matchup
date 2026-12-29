import { Worker } from 'node:worker_threads'

// Keep a single request in flight per thread. An error or unexpected exit
// must reject the batch rather than leave the checkpoint writer waiting.
function start(db) {
  const worker = new Worker(new URL('./fight-worker.mjs', import.meta.url), { workerData: db })
  let pending, failure
  function fail(error) {
    failure ??= error
    pending?.reject(failure)
  }
  worker.on('error', fail)
  worker.on('messageerror', fail)
  worker.on('exit', (code) => fail(new Error(`Fight worker stopped (exit ${code}).`)))
  worker.on('message', (result) => {
    pending.resolve(result)
    pending = undefined
  })
  async function send(request) {
    if (failure) throw failure
    if (pending) throw new Error('Fight worker is busy.')
    worker.postMessage(request)
    pending = Promise.withResolvers()
    return pending.promise
  }
  return { send, close: () => worker.terminate() }
}

export function fightPool(db, count) {
  if (!Number.isSafeInteger(count) || count < 1) throw new RangeError('Invalid fight worker count.')
  const workers = []
  async function close() {
    await Promise.all(workers.map((worker) => worker.close()))
  }
  try {
    for (let i = 0; i < count; i++) workers.push(start(db))
  } catch (error) {
    void close()
    throw error
  }

  // Dispatch small contiguous slices as threads become free. A slower hero
  // or fight never changes the order of the assembled results.
  async function distribute(type, tasks, size, signal) {
    const results = new Array(tasks.length)
    let next = 0
    await Promise.all(
      workers.map(async (worker) => {
        while (next < tasks.length && !signal?.aborted) {
          const offset = next
          next += size
          const slice = tasks.slice(offset, next)
          const batch = await worker.send({ type, tasks: slice })
          if (batch.length !== slice.length) throw new Error('Missing fight worker results.')
          for (let i = 0; i < batch.length; i++) results[offset + i] = batch[i]
        }
      }),
    )
    return signal?.aborted ? [] : results
  }

  async function prepare(mode, heroIds, role, signal) {
    const tasks = Array.from(heroIds, (hero) => [mode, hero, role])
    return distribute('prepare', tasks, 1, signal)
  }
  async function configure(config) {
    await Promise.all(workers.map((worker) => worker.send({ type: 'configure', config })))
  }
  async function score(tasks) {
    const size = Math.max(1, Math.min(16, Math.ceil(tasks.length / (4 * count))))
    return distribute('score', tasks, size)
  }
  return { prepare, configure, score, close }
}
