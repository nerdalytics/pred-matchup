import { goalLabels, readEvolutionResults } from './evolution.js'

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

async function catalog(cache, balance, signal) {
  let response
  try {
    // Let the browser send the Pages ETag and reuse the body on a 304.
    response = await fetch(index.href, { cache: 'no-cache', signal })
  } catch (error) {
    signal?.throwIfAborted()
    response = await optional(() => cache?.match(index.href))
    if (!response) throw error
  }
  const body = response.status === 404 ? null : await bytes(response, 128 * 1024)
  const manifest = body && parse(body)
  if (manifest === null) {
    await optional(() => cache?.delete(index.href))
    return null
  }
  const { revision, ...content } = manifest
  const { version, settings, files } = content
  if (manifest.balance !== balance) throw new Error('Balance or simulation changed. Reload Pred Matchup.')
  if (
    version !== 1 ||
    !hex(revision) ||
    !files ||
    settings?.hero !== 'all' ||
    settings.role !== 'auto' ||
    settings.goal !== 'all' ||
    settings.opponent !== '' ||
    !Number.isInteger(settings.generations) ||
    !Number.isInteger(settings.seconds) ||
    (await digest(new TextEncoder().encode(JSON.stringify(content)))) !== revision
  )
    throw new Error('Invalid published rankings index.')
  signal?.throwIfAborted()
  if (cache)
    await optional(async () => {
      await cache.put(index.href, new Response(body))
      for (const { url } of await cache.keys()) {
        if (url.startsWith(folder) && !url.startsWith(`${folder}${revision}/`)) await cache.delete(url)
      }
    })
  return manifest
}

// Only the index changes in place. Each ranking URL identifies immutable
// content. Check cached and network bytes against the index before use.
export async function openRankings(db, balance, signal) {
  const cache = await optional(() => globalThis.caches?.open('pred-matchup-rankings-v1'))
  const manifest = await catalog(cache, balance, signal)
  if (!manifest) return null
  const { settings, revision, files } = manifest
  const base = `${folder}${revision}/`
  async function load(goal, opponent = '', signal) {
    signal?.throwIfAborted()
    const counter = goal === 'opponent'
    const path = counter ? `counter/${opponent}.json` : `rankings/${goal}.json`
    if (
      !Object.hasOwn(goalLabels, goal) ||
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
    if (!saved) await optional(() => cache?.put(url, new Response(body)))
    return report
  }
  return {
    load,
    generations: settings.generations,
    seconds: settings.seconds,
    archive: `${base}rankings.zip`,
  }
}
