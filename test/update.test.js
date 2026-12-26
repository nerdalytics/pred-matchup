import assert from 'node:assert/strict'
import test from 'node:test'
import { watchForUpdates } from '../update.js'

const running = '0123456789ab'
const next = 'fedcba987654'
const interval = 600000
const published = (build) => Response.json({ build })

function tab({
  build = running,
  href = 'https://nerdalytics.github.io/pred-matchup/?m=123#heroes',
  storage = new Map(),
  reply = () => published(next),
} = {}) {
  const events = {}
  const requests = []
  const reloads = []
  let time = 0
  let safe = true
  const on = (name, listener) => {
    events[name] = listener
  }
  const page = {
    addEventListener: on,
    document: {
      addEventListener: on,
      visibilityState: 'visible',
      querySelector: (selector) => (selector === 'meta[name="build"]' ? { content: build } : null),
    },
    location: Object.assign(new URL(href), { reload: () => reloads.push(page.location.href) }),
    sessionStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
    },
    performance: { now: () => time },
    fetch: (url, options) => {
      requests.push({ url: url.href, options })
      return reply()
    },
  }
  watchForUpdates(() => safe, page)
  return {
    page,
    events,
    requests,
    reloads,
    storage,
    advance: (ms = interval) => {
      time += ms
    },
    allow: (value) => {
      safe = value
    },
  }
}

test('skips local builds, test origins and invalid build stamps', () => {
  watchForUpdates()
  for (const options of [
    { build: 'local' },
    { build: '1234' },
    { href: 'https://test.invalid/pred-matchup/' },
  ]) {
    assert.deepEqual(tab(options).events, {})
  }
})

test('rechecks when returning to the tab, without background polling or sending the match query', async () => {
  const { events, page, requests, advance } = tab({ reply: () => published(running) })
  await events.pageshow({ persisted: false })
  page.document.visibilityState = 'hidden'
  await events.visibilitychange()
  assert.equal(requests.length, 0)
  page.document.visibilityState = 'visible'
  await events.visibilitychange()
  advance(interval - 1)
  await events.pageshow({ persisted: true })
  assert.deepEqual(requests, [
    {
      url: 'https://nerdalytics.github.io/pred-matchup/version.json',
      options: { cache: 'no-store', referrerPolicy: 'no-referrer' },
    },
  ])
  advance(1)
  await events.pageshow({ persisted: true })
  assert.equal(requests.length, 2)
})

test('reloads a shared URL once per target and page, even if a stale page is restored', async () => {
  const initial = tab()
  await initial.events.pageshow({ persisted: true })
  assert.deepEqual(initial.reloads, [initial.page.location.href])
  assert.deepEqual([...initial.storage.values()], [next])
  const stale = tab({ storage: initial.storage })
  await stale.events.visibilitychange()
  assert.deepEqual(stale.reloads, [])
  const patch = tab({
    storage: initial.storage,
    href: 'https://nerdalytics.github.io/pred-matchup/patches.html?hero=eden',
  })
  watchForUpdates(undefined, patch.page)
  await patch.events.visibilitychange()
  assert.deepEqual(patch.reloads, [patch.page.location.href])
  const newer = tab({ storage: initial.storage, reply: () => published('aaaaaaaaaaaa') })
  await newer.events.visibilitychange()
  assert.equal(newer.reloads.length, 1)
})

test('waits for edits and in-flight URL writes and never interrupts a newly opened dialog', async () => {
  const { promise, resolve } = Promise.withResolvers()
  const t = tab({ reply: () => promise })
  t.allow(false)
  await t.events.visibilitychange()
  assert.equal(t.requests.length, 0)
  t.allow(true)
  const pending = t.events.visibilitychange()
  t.advance()
  await t.events.pageshow({ persisted: true })
  assert.equal(t.requests.length, 1)
  t.allow(false)
  resolve(published(next))
  await pending
  assert.deepEqual(t.reloads, [])
  assert.equal(t.storage.size, 0)
})

test('HTTP errors, offline requests, oversized or malformed responses and unchanged builds leave the page alone', async () => {
  for (const reply of [
    () => Promise.reject(new Error('Offline')),
    () => new Response('', { status: 404 }),
    () => new Response(null),
    () => new Response('not json'),
    () => published(null),
    () => published(123456789012),
    () => published('too-short'),
    () => published(running),
    () => Response.json({ build: next, extra: 'x'.repeat(1024) }),
  ]) {
    const t = tab({ reply })
    await t.events.visibilitychange()
    assert.equal(t.storage.size, 0)
    assert.deepEqual(t.reloads, [])
  }
})

test('an unavailable or unwritable session guard prevents reload loops', async () => {
  for (const guard of [
    null,
    { getItem: () => null, setItem: () => {} },
    {
      getItem: () => null,
      setItem: () => {
        throw new Error('Quota')
      },
    },
  ]) {
    const t = tab()
    t.page.sessionStorage = guard
    await t.events.visibilitychange()
    assert.deepEqual(t.reloads, [])
  }
})
