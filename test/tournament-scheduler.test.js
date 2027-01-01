import assert from 'node:assert/strict'
import test from 'node:test'
import { fightSettings } from '../match-rules.js'
import { db as source } from '../qa/fight-fixture.js'
import { browserPool } from '../tournament-browser-pool.js'
import { scorer } from '../tournament-evaluator.js'
import { scoringThreads } from '../tournament-helpers.js'
import { buildPool } from '../tournament-pool.js'
import { scoreByte } from '../tournament-ranges.js'
import { makeResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { fightChannel, fightQueue } from '../tournament-scheduler.js'
import { balanceKey } from '../tournament-store.js'

test('browser scoring reserves a CPU and uses at most two workers on constrained devices', () => {
  const count = (hardwareConcurrency, maxTouchPoints, deviceMemory) =>
    scoringThreads({ hardwareConcurrency, maxTouchPoints, deviceMemory })
  for (const n of [undefined, 0, 1, 2, NaN, 1.5]) assert.equal(count(n), 1)
  assert.equal(count(3), 2)
  assert.equal(count(4), 3)
  assert.equal(count(128), 4)
  assert.equal(count(8, 1), 2)
  assert.equal(count(8, 0, 4), 2)
  assert.equal(count(8, 0, 2), 1)
})

test('channel ignores duplicates and rejects broken generations, timeout and shutdown', async () => {
  let sent
  const channel = fightChannel(
    (request) => {
      sent = request
    },
    () => {},
  )
  const first = channel.send({ generation: 1 })
  await assert.rejects(channel.send({ generation: 1 }), /busy/)
  const previous = { ...sent, result: 5 }
  channel.receive(previous)
  assert.equal(await first, 5)
  const next = channel.send({ generation: 2 })
  channel.receive(previous)
  channel.receive({ ...sent, result: 10 })
  assert.equal(await next, 10)
  const stale = channel.send({ generation: 3 })
  channel.receive({ ...sent, generation: 2 })
  await assert.rejects(stale, /generation/)
  const silent = fightChannel(
    () => {},
    () => {},
    1,
  )
  await assert.rejects(silent.send({}), /timed out/)
  const stopped = fightChannel(
    () => {},
    () => {},
  )
  const pending = stopped.send({})
  stopped.close()
  await assert.rejects(pending, /closed/)
  const broken = fightChannel(
    () => {
      throw new Error('transfer failed')
    },
    () => {},
  )
  await assert.rejects(broken.send({}), /transfer failed/)
})

test('a bounded queue fills out-of-order slices once and rejects overlapping operations', async () => {
  const delayed = Promise.withResolvers()
  const release = Promise.withResolvers()
  const assigned = []
  const workers = [0, 1, 2].map((id) => ({
    async send({ tasks }) {
      assert.ok(tasks.length <= 16)
      assigned.push(...tasks)
      if (!id) {
        delayed.resolve()
        await release.promise
      } else if (tasks.includes(511)) release.resolve()
      return tasks.map((i) => i * 2)
    },
    close() {},
  }))
  const queue = fightQueue(workers)
  const tasks = Array.from({ length: 512 }, (_, i) => i)
  const results = queue.score(tasks)
  await delayed.promise
  await assert.rejects(queue.configure({}), /busy/)
  assert.deepEqual(
    await results,
    tasks.map((i) => i * 2),
  )
  assert.deepEqual(assigned, tasks)
  await queue.close()
  await assert.rejects(queue.score([]), /closed/)
})

test('incomplete slices retire the queue without a partial result', async () => {
  let closed = 0
  const queue = fightQueue([{ send: () => [], close: () => closed++ }])
  await assert.rejects(queue.score([[1, 0]]), /Missing/)
  await assert.rejects(queue.score([[1, 0]]), /Missing/)
  await queue.close()
  assert.equal(closed, 1)
  assert.throws(() => fightQueue([]), RangeError)
  await assert.rejects(fightQueue([{ send: () => false, close() {} }]).configure({}), /configuration/)
})

const ids = ['steel', 'kira']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const fight = fightSettings({ seconds: 5, minute: 30, peak: true })
const balance = await balanceKey(db)
const groups = [...buildPool(db, 'profiles')]
const config = { mode: 'all', balance, groups, fight }

test('a helper that drops an in-flight batch falls back to local scoring in place', async (t) => {
  const { port1, port2 } = new MessageChannel()
  const pool = browserPool(db, [port1])
  t.after(() => {
    port2.close()
    return pool.queue.close()
  })
  const evaluate = scorer(db, 128)
  let attempted = 0
  port2.onmessage = ({ data }) => {
    if (data.type === 'score') {
      attempted++
      pool.fail(0)
    } else port2.postMessage(evaluate(data))
  }
  const prepared = await pool.queue.prepare('fit', ids)
  assert.deepEqual(prepared, [...buildPool(db, 'fit')])
  const engine = createRun(db, config)
  await pool.queue.configure(config)
  const state = engine.start()
  const tasks = engine.tasks(state, 4)
  const scores = await pool.queue.score(tasks)
  const inline = []
  engine.batch(state, 4, (_i, _j, score) => inline.push(score))
  assert.equal(attempted, 1)
  assert.equal(pool.queue.size, 1)
  assert.deepEqual(scores, inline)
  assert.deepEqual(await pool.queue.score(tasks.slice(0, 1)), inline.slice(0, 1))
})

test('the browser coordinator dispatches only uncached duels and refreshes workers after parent votes', async (t) => {
  const engine = createRun(db, config)
  const manifest = { ...config, total: engine.total, fightsPerPair: engine.fightsPerPair }
  const expected = []
  const state = engine.start()
  const collect = (i, j, { wins, draws }) => expected.push([i, j, wins, draws])
  const fill = (through) => {
    const count = through - Number(state.done)
    engine.batch(state, count, collect, Array(count).fill({ wins: 2, draws: 2 }))
  }
  fill(398)
  const saved = structuredClone(state)
  // Two heroes have 400 pairings after round 20 and 900 after round 30.
  const missing = [398, 400, 899, 900]
  for (const cursor of missing) {
    fill(cursor)
    engine.batch(state, 1, collect)
  }
  fill(1600)
  const file = makeResults(manifest, engine, state, expected)
  const imported = { ...file, pairs: expected.filter((_, i) => !missing.includes(i)) }
  const { port1, port2 } = new MessageChannel()
  const evaluate = scorer(db, 128)
  const requests = []
  const depths = []
  port2.onmessage = ({ data }) => {
    if (data.type === 'configure') depths.push(data.config.groups[0].length)
    else requests.push(...data.tasks)
    port2.postMessage(evaluate(data))
  }
  const messages = []
  globalThis.self = { postMessage: (data) => messages.push(structuredClone(data)) }
  t.after(() => {
    port1.close()
    port2.close()
    delete globalThis.self
  })
  await import('../tournament-worker.js')
  const send = (data) => self.onmessage({ data })
  const start = send({ manifest, db, state: saved, balance, imported, ports: [port1] })
  await send({ next: true, done: 398n })
  await start
  assert.equal(messages.length, 1)
  let cursor = 398n
  while (true) {
    const reply = messages.at(-1)
    assert.equal(reply.error, undefined)
    const end = reply.state.done
    assert.ok(end > cursor)
    const bytes = Uint8Array.from(expected.slice(Number(cursor), Number(end)), ([, , wins, draws]) =>
      scoreByte(wins, draws),
    )
    assert.deepEqual(reply.pairs, bytes)
    assert.equal(reply.reused, Number(end) - 398 - missing.filter((i) => i < end).length)
    const before = messages.length
    await send({ next: true, done: cursor })
    assert.equal(messages.length, before)
    if (end > 900n) break
    cursor = end
    await send({ next: true, done: cursor })
  }
  assert.deepEqual(
    requests,
    missing.map((i) => expected[i].slice(0, 2)),
  )
  assert.deepEqual(depths, [20, 30, 40])
  assert.deepEqual(messages.at(-1).state.parents, state.parents)
})

test('a helper lost during startup is retired before the first duel', async (t) => {
  const local = { ...config, mode: 'fit', groups: groups.map(([entry]) => [entry]) }
  const engine = createRun(db, local)
  const manifest = { ...local, total: engine.total, fightsPerPair: engine.fightsPerPair }
  const messages = []
  globalThis.self = { postMessage: (data) => messages.push(data) }
  t.after(() => {
    delete globalThis.self
  })
  await import('../tournament-worker.js?startup')
  let attempted = 0
  const port = {
    postMessage() {
      attempted++
      throw new Error('Already terminated.')
    },
    close() {},
  }
  const pending = self.onmessage({
    data: { manifest, db, state: engine.start(), balance, imported: {}, ports: [port] },
  })
  // Balance checks and Wasm compilation are both asynchronous. The page can
  // report a failed helper while the coordinator is still waiting for them.
  await self.onmessage({ data: { failed: 0 } })
  await pending
  assert.equal(messages[0].error, undefined)
  assert.equal(messages[0].state.done, engine.total)
  assert.equal(attempted, 0)
})

test('the helper reports a failed module transfer back to the coordinator', async (t) => {
  globalThis.self = {}
  t.after(() => {
    delete globalThis.self
  })
  await import('../tournament-helper.js')
  const replies = []
  const port = { postMessage: (data) => replies.push(data) }
  await self.onmessage({ data: { db, balance, port } })
  assert.deepEqual(replies, [])
  port.onmessageerror()
  assert.deepEqual(replies, [{ failed: true }])
})
