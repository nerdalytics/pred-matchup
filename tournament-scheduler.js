// Each worker has a private channel for the life of one run, with at most
// one outstanding request. A late reply cannot satisfy a later request.
export function fightChannel(post, terminate, timeout) {
  let pending, failure, timer
  let id = 0

  function fail(error) {
    failure ??= error
    clearTimeout(timer)
    pending?.reject(failure)
    pending = undefined
  }

  function receive(message) {
    if (!pending || message?.id !== id) return
    if (message.generation !== pending.generation) return fail(new Error('Unexpected tournament generation.'))
    clearTimeout(timer)
    pending.resolve(message.result)
    pending = undefined
  }

  async function send(request) {
    if (failure) throw failure
    if (pending) throw new Error('Fight worker is busy.')
    const reply = Promise.withResolvers()
    pending = { ...reply, generation: request.generation }
    if (timeout) timer = setTimeout(() => fail(new Error('Fight worker timed out.')), timeout)
    try {
      post({ ...request, id: ++id })
    } catch (error) {
      fail(error)
    }
    return reply.promise
  }

  function close() {
    fail(new Error('Fight worker closed.'))
    return terminate()
  }

  return { send, receive, fail, close }
}

// Dispatch bounded slices as threads become free. Insert results at their
// original offsets and let the caller advance a single, ordered cursor.
export function fightQueue(workers) {
  if (!workers.length) throw new RangeError('Missing fight workers.')
  let generation = 0
  let failure, closing
  let busy = false
  function active() {
    return workers.filter((worker) => !worker.disabled)
  }

  async function run(operation) {
    if (failure) throw failure
    if (busy) throw new Error('Fight queue is busy.')
    busy = true
    try {
      const result = await operation(active())
      if (failure) throw failure
      return result
    } catch (error) {
      // Retire the entire queue after a terminal fault. Other workers
      // must stop fetching slices even if they finish out of order.
      failure ??= error
      await close()
      throw failure
    } finally {
      busy = false
    }
  }

  function distribute(type, tasks, signal, progress) {
    return run(async (available) => {
      const size =
        type === 'prepare' ? 1 : Math.max(1, Math.min(16, Math.ceil(tasks.length / (4 * available.length))))
      const results = new Array(tasks.length)
      let next = 0
      let completed = 0
      await Promise.all(
        available.map(async (worker) => {
          while (!failure && next < tasks.length && !signal?.aborted && !worker.disabled) {
            const offset = next
            next += size
            const slice = tasks.slice(offset, next)
            const batch = await worker.send({ type, generation, tasks: slice })
            if (!Array.isArray(batch) || batch.length !== slice.length)
              throw new Error('Missing fight worker results.')
            for (let i = 0; i < batch.length; i++) results[offset + i] = batch[i]
            completed += batch.length
            progress?.(completed)
          }
        }),
      )
      if (signal?.aborted) return []
      if (completed !== tasks.length) throw new Error('Missing fight worker results.')
      return results
    })
  }

  function prepare(mode, ids, role, signal, progress) {
    const tasks = Array.from(ids, (hero) => [typeof mode === 'function' ? mode(hero) : mode, hero, role])
    return distribute('prepare', tasks, signal, progress)
  }

  function configure({ mode, fight, groups }) {
    return run(async (available) => {
      const request = { type: 'configure', generation: ++generation, config: { mode, fight, groups } }
      const ready = await Promise.all(available.map((worker) => worker.send(request)))
      if (!ready.every((result) => result === true)) throw new Error('Fight worker configuration failed.')
    })
  }

  function close() {
    failure ??= new Error('Fight queue closed.')
    closing ??= Promise.all(workers.map((worker) => worker.close()))
    return closing
  }
  return {
    prepare,
    configure,
    score: (tasks) => distribute('score', tasks),
    close,
    get size() {
      return active().length
    },
  }
}
