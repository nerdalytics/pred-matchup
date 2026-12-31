import assert from 'node:assert/strict'
import test from 'node:test'
import { balanceKey } from '../tournament-balance.js'
import { bindRoundNotice, watchRounds } from '../tournament-notice.js'

const db = { heroes: new Map() }
const balance = await balanceKey(db)
const digest = (i) => i.toString(16).padStart(64, '0')
const interval = 600_000
function publication(through) {
  const file = { version: 3, balance, seconds: 20, rounds: 40, files: { all: digest(0) } }
  if (through === 40) return file
  const extensions = Array.from({ length: (through - 40) / 10 }, (_, i) => digest(i + 1))
  return { ...file, through, extensions }
}

function endgame(generation) {
  return {
    version: 4,
    mode: 'endgame',
    seconds: 20,
    generation,
    target: 200,
    balance,
    files: { all: digest(1) },
  }
}

function tab(previous, storage = new Map()) {
  const events = {}
  const requests = []
  const on = (name, listener) => {
    events[name] = listener
  }
  let time = 0
  const page = {
    location: new URL('https://example.test/match/?m=private'),
    document: { visibilityState: 'visible', addEventListener: on },
    addEventListener: on,
    performance: { now: () => time },
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    fetch: async (url, options) => {
      requests.push({ url, options })
      return page.reply()
    },
    reply: () => Response.json(publication(100)),
  }
  const updates = watchRounds(db, page, async () => ({ index: previous }))
  const notices = []
  updates.subscribe((total, count) => notices.push([total, count]))
  const resume = (elapsed = interval) => {
    time += elapsed
    return events.visibilitychange()
  }
  return { events, requests, page, updates, notices, resume }
}

test('only revalidate the small rounds index on visible returns, at most once in ten minutes', async () => {
  const { events, page, requests, notices, resume } = tab(publication(80))
  await events.pageshow({ persisted: false })
  page.document.visibilityState = 'hidden'
  await resume()
  assert.equal(requests.length, 0)
  page.document.visibilityState = 'visible'
  await resume(0)
  assert.deepEqual(notices.at(-1), [100, 20])
  await resume(interval - 1)
  await events.pageshow({ persisted: true })
  assert.equal(requests.length, 1)
  await resume(1)
  assert.equal(requests.length, 2)
  for (const { url, options } of requests) {
    assert.ok(url.endsWith('/data/tournament-results.json'))
    assert.equal(options.cache, 'no-cache')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.ok(options.signal instanceof AbortSignal)
  }
})

test('preserve the last viewed or dismissed publication across reloads and other tabs', async () => {
  const storage = new Map()
  const first = tab(undefined, storage)
  first.page.reply = () => Response.json(publication(40))
  await first.events.pageshow({ persisted: true })
  assert.deepEqual(first.notices.at(-1), [40, 40])
  first.updates.dismiss()
  assert.deepEqual(first.notices.at(-1), [40, 0])
  const second = tab(undefined, storage)
  await second.resume()
  assert.deepEqual(second.notices.at(-1), [100, 60])
  // A partial download acknowledged only the last verified block.
  second.updates.acknowledge(balance, 90)
  assert.deepEqual(second.notices.at(-1), [100, 10])
  first.updates.acknowledge(balance, 100)
  second.events.storage({ key: [...storage.keys()][0] })
  assert.deepEqual(second.notices.at(-1), [100, 0])
  second.updates.acknowledge(balance, 60)
  const third = tab(undefined, storage)
  await third.resume()
  assert.deepEqual(third.notices.at(-1), [100, 0])
})

test('a returning player can see all ten new generations beyond the old limit', async () => {
  const { page, notices, resume } = tab(publication(100))
  page.reply = () => Response.json(publication(200))
  await resume()
  assert.deepEqual(notices.at(-1), [200, 100])
})

test('generation zero can be opened or dismissed independently of old rounds, including across tabs', async () => {
  const storage = new Map()
  const first = tab(undefined, storage)
  first.updates.acknowledge(balance, 100)
  const nodes = {}
  const root = { closest: () => true, querySelector: (selector) => (nodes[selector] ??= {}) }
  bindRoundNotice(root, first.updates, () => {})
  first.page.reply = () => Response.json(endgame(0))
  await first.resume()
  assert.equal(root.hidden, false)
  assert.equal(nodes.span.textContent, 'Endgame · Initial standings')
  nodes['[data-dismiss-rounds]'].onclick()
  assert.equal(root.hidden, true)
  const second = tab(undefined, storage)
  second.page.reply = () => Response.json(endgame(0))
  await second.resume()
  assert.deepEqual(second.notices.at(-1), [0, 0])
  first.page.reply = () => Response.json(endgame(1))
  await first.resume()
  assert.equal(nodes.span.textContent, 'Endgame · Generation 1 of 200 · 1 new generation')
  second.updates.acknowledgeEndgame(balance, 1)
  for (const key of storage.keys()) first.events.storage({ key })
  assert.equal(root.hidden, true)
  first.page.reply = () => Response.json(endgame(17))
  await first.resume()
  assert.equal(nodes.span.textContent, 'Endgame · Generation 17 of 200 · 16 new generations')
  first.updates.acknowledge(balance, 200)
  first.page.reply = () => Response.json(publication(200))
  await first.resume()
  assert.deepEqual(first.notices.at(-1), [17, 16])
})

test('only announce compatible endgame generations on visible returns, without prefetching standings', async () => {
  const { page, notices, requests, resume, updates } = tab(publication(200))
  for (const generation of [-1, 0.5, 201]) {
    page.reply = () => Response.json(endgame(generation))
    await resume()
  }
  assert.deepEqual(notices, [[0, 0]])
  page.reply = () => Response.json(endgame(200))
  const pending = resume()
  page.document.visibilityState = 'hidden'
  await pending
  assert.deepEqual(notices, [[0, 0]])
  page.document.visibilityState = 'visible'
  updates.acknowledgeEndgame(balance, 199)
  await resume()
  assert.deepEqual(notices.at(-1), [200, 1])
  page.reply = () => Response.json({ ...endgame(200), balance: digest(2) })
  await resume(interval - 1)
  assert.deepEqual(notices.at(-1), [200, 1])
  await resume(1)
  assert.equal(notices.at(-1)[1], 0)
  assert.equal(requests.length, 6)
  assert.ok(requests.every(({ url }) => url.endsWith('/data/tournament-results.json')))
})

test('invalid, incompatible, incomplete and oversized publications cannot announce rounds', async () => {
  const { page, notices, resume } = tab()
  for (const edit of [
    { version: 2 },
    { balance: digest(1) },
    { seconds: 5 },
    { through: 90 },
    { extensions: ['broken'], through: 50 },
    { extensions: [digest(0)], through: 50 },
    { continuation: { through: 101 } },
    { padding: 'x'.repeat(4096) },
    publication(210),
  ]) {
    page.reply = () => Response.json({ ...publication(100), ...edit })
    await resume()
  }
  for (const reply of [
    () => Promise.reject(new Error('offline')),
    () => Response.json(null),
    () => new Response('{'),
    () => new Response('missing', { status: 404 }),
  ]) {
    page.reply = reply
    await resume()
  }
  assert.deepEqual(notices, [[0, 0]])
  page.reply = () => Response.json({ ...publication(60), continuation: { through: 61 } })
  await resume()
  assert.deepEqual(notices.at(-1), [60, 60])
})

test('a late response never interrupts a hidden tab or resurrects viewed results', async () => {
  const { page, requests, updates, notices, resume } = tab()
  const wait = Promise.withResolvers()
  page.reply = () => wait.promise
  const first = resume()
  await resume()
  assert.equal(requests.length, 1)
  page.document.visibilityState = 'hidden'
  wait.resolve(Response.json(publication(90)))
  await first
  assert.deepEqual(notices, [[0, 0]])
  page.document.visibilityState = 'visible'
  page.localStorage = null
  page.reply = () => Response.json(publication(100))
  const check = resume()
  updates.acknowledge(balance, 100)
  await check
  assert.deepEqual(notices.at(-1), [100, 0])
})

test('a different simulation retires the notice without marking any results as viewed', async () => {
  const { page, notices, resume, updates } = tab(publication(70))
  const controller = new AbortController()
  let visible
  updates.subscribe((_total, count) => {
    visible = count
  }, controller.signal)
  await resume()
  assert.equal(visible, 30)
  page.reply = () => Response.json({ ...publication(100), balance: digest(77) })
  await resume()
  assert.equal(visible, 0)
  controller.abort()
  page.reply = () => Response.json(publication(90))
  await resume()
  assert.deepEqual(notices.at(-1), [90, 20])
  assert.equal(visible, 0)
})
