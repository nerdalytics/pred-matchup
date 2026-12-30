import { rankingGoals, readEvolutionResults } from './evolution.js'

const index = new URL('./data/rankings.json', import.meta.url)
const folder = new URL('tournaments/', index).href
const digest = async (data) => {
  const hash = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

// Cache Storage can be unavailable in private browsing, or full. Rankings
// still work with just the browser HTTP cache and the current connection.
async function optional(action) {
  try {
    return await action()
  } catch {
    return undefined
  }
}

async function bytes(response, limit) {
  if (!response.ok) throw new Error('Could not load published rankings.')
  const body = await response.blob()
  if (body.size > limit) throw new Error('Published ranking is too large.')
  return body.arrayBuffer()
}

function parse(buffer) {
  return JSON.parse(new TextDecoder().decode(buffer))
}

async function catalog(cache, balance, signal, onMismatch) {
  let response, failure
  try {
    // Let the browser send the Pages ETag and reuse the body on a 304.
    response = await fetch(index.href, { cache: 'no-cache', signal })
  } catch (error) {
    signal?.throwIfAborted()
    failure = error
  }
  const limit = 128 * 1024
  let body = response && response.status !== 404 ? await bytes(response, limit) : null
  let manifest = body && parse(body)
  // Only network failures and the two Pages placeholders can use the
  // previously verified index. An incompatible response must fail closed.
  if (manifest === null) {
    body = null
    const saved = await optional(() => cache?.match(index.href))
    signal?.throwIfAborted()
    if (!saved) {
      if (failure) throw failure
      return null
    }
    manifest = parse(await bytes(saved, limit))
  }
  const { revision, ...content } = manifest ?? {}
  const { version, settings, files } = content
  if (
    version !== 1 ||
    !hex(content.balance) ||
    !hex(revision) ||
    !hex(files?.['rankings/overall.json']) ||
    !Object.values(files).every(hex) ||
    settings?.hero !== 'all' ||
    settings.role !== 'auto' ||
    settings.goal !== 'all' ||
    settings.opponent !== '' ||
    !Number.isInteger(settings.generations) ||
    settings.generations < 2 ||
    settings.generations > 20 ||
    !Number.isInteger(settings.seconds) ||
    settings.seconds < 5 ||
    settings.seconds > 60 ||
    (await digest(new TextEncoder().encode(JSON.stringify(content)))) !== revision
  )
    throw new Error('Invalid published rankings index.')
  signal?.throwIfAborted()
  if (manifest.balance !== balance) {
    if (!onMismatch) throw new Error('Balance or simulation changed. Reload Pred Matchup.')
    onMismatch(manifest.balance)
    return
  }
  return { manifest, body }
}

// Only the index changes in place. Each ranking URL identifies immutable
// content. Check cached and network bytes against the index before use.
export async function openRankings(db, balance, signal, onMismatch) {
  const cache = await optional(() => globalThis.caches?.open('pred-matchup-rankings-v1'))
  const current = await catalog(cache, balance, signal, onMismatch)
  if (!current) return current
  const { settings, revision, files } = current.manifest
  const base = `${folder}${revision}/`
  async function load(goal, opponent = '', signal) {
    signal?.throwIfAborted()
    const counter = goal === 'opponent'
    const path = counter ? `counter/${opponent}.json` : `rankings/${goal}.json`
    if (
      !rankingGoals.includes(goal) ||
      (counter ? !db.heroes.has(opponent) : opponent !== '') ||
      !hex(files[path])
    )
      throw new Error('This ranking is unavailable.')
    const url = base + path
    const limit = 4 * 1024 * 1024
    const saved = await optional(async () => {
      const hit = await cache?.match(url)
      if (!hit) return
      const data = await bytes(hit, limit)
      if ((await digest(data)) === files[path]) return data
      await cache.delete(url)
    })
    let body = saved
    if (!body) {
      body = await bytes(await fetch(url, { cache: 'no-cache', signal }), limit)
      if ((await digest(body)) !== files[path]) throw new Error('The downloaded ranking failed verification.')
    }
    signal?.throwIfAborted()
    const report = readEvolutionResults(db, parse(body), balance)
    const expected = { ...settings, goal, opponent }
    if (!report.complete || Object.keys(expected).some((key) => report.settings[key] !== expected[key]))
      throw new Error('These results do not match the requested ranking.')
    // Keep the previous index and its files until at least one requested
    // ranking verifies against the replacement, including its settings.
    if (cache)
      await optional(async () => {
        if (!saved) await cache.put(url, new Response(body))
        if (!current.body) return
        await cache.put(index.href, new Response(current.body))
        current.body = null
        for (const { url } of await cache.keys()) {
          if (url.startsWith(folder) && !url.startsWith(base)) await cache.delete(url)
        }
      })
    return report
  }
  return {
    load,
    generations: settings.generations,
    seconds: settings.seconds,
    archive: `${base}rankings.zip`,
  }
}
