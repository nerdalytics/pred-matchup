import { restoreRounds, sharedRounds, sharedSeconds } from './tournament-checkpoint.js'

const index = new URL('./data/tournament-results.json', import.meta.url)
const folder = new URL('rounds/', index).href
const limit = 4 * 1024 * 1024

async function optional(action) {
  try {
    return await action()
  } catch {
    // Cache Storage is optional in private windows and under storage pressure.
    return undefined
  }
}

async function verified(response, hash) {
  if (!response?.ok) return
  const blob = await response.blob()
  if (blob.size > limit) return
  const bytes = await blob.arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') === hash) return blob
}

async function inflate(blob) {
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'))
  const reader = stream.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return JSON.parse(await new Blob(chunks).text())
    size += value.length
    if (size > limit) {
      await reader.cancel()
      throw new Error('Tournament checkpoint too large.')
    }
    chunks.push(value)
  }
}

// Revalidate just the index. The content-addressed checkpoint never changes
// in place. Use a matching cached index offline and reject stale simulations.
export async function openRounds(db, balance, mode, seconds) {
  if (seconds !== sharedSeconds || !['all', 'fit', 'profiles'].includes(mode)) return
  const cache = await optional(() => globalThis.caches?.open('pred-matchup-rounds-v1'))
  const download = (url) => fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(8000) })
  const response =
    (await optional(() => download(index.href))) ?? (await optional(() => cache?.match(index.href)))
  if (!response?.ok) return
  const blob = await response.blob()
  if (blob.size > 4096) return
  const file = JSON.parse(await blob.text())
  const hash = file?.files?.[mode]
  if (
    file?.version !== 3 ||
    file.balance !== balance ||
    file.seconds !== seconds ||
    file.rounds !== sharedRounds ||
    typeof hash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(hash)
  )
    return
  const url = `${folder + hash}.bin`
  const saved = await optional(async () => verified(await cache?.match(url), hash))
  const binary = saved ?? (await verified(await download(url), hash))
  if (!binary) throw new Error('Shared results failed verification.')
  const checkpoint = restoreRounds(db, await inflate(binary), balance, mode)
  if (cache)
    await optional(async () => {
      if (!saved) await cache.put(url, new Response(binary))
      await cache.put(index.href, new Response(blob))
      const current = new Set(Object.values(file.files).map((h) => `${folder + h}.bin`))
      for (const key of await cache.keys()) {
        if (key.url.startsWith(folder) && !current.has(key.url)) await cache.delete(key.url)
      }
    })
  return checkpoint
}
