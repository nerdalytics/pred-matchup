import { appendRounds, restoreRounds, sharedRounds, sharedSeconds } from './tournament-checkpoint.js'

const index = new URL('./data/tournament-results.json', import.meta.url)
const folder = new URL('rounds/', index).href
const limit = 4 * 1024 * 1024

// One record per pool, separate from the user's discardable active run.
// WebKit can evict Cache Storage across navigation in private windows.
function roundCache(mode, value) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('pred-matchup-shared-rounds', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('pools')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const storage = request.result
      const tx = storage.transaction('pools', value ? 'readwrite' : 'readonly')
      storage.close()
      const store = tx.objectStore('pools')
      const row = value ? store.put(value, mode) : store.get(mode)
      tx.oncomplete = () => resolve(row.result)
      tx.onabort = () => reject(tx.error)
    }
  })
}

async function verified(bytes, hash) {
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength > limit) return false
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') === hash
}

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const reader = stream.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return JSON.parse(await new Blob(chunks).text())
    size += value.length
    if (size > 2 * limit) {
      await reader.cancel()
      throw new Error('Tournament checkpoint too large.')
    }
    chunks.push(value)
  }
}

export async function openRounds(db, balance, mode, seconds, signal, cache = roundCache) {
  if (seconds !== sharedSeconds || !['all', 'fit', 'profiles'].includes(mode)) return
  const download = (url) => {
    const timeout = AbortSignal.timeout(8000)
    return fetch(url, { cache: 'no-cache', signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  }
  // Revalidate the small index with the browser's ETag. If offline, use
  // only the index stored atomically with the selected pool's checkpoint.
  const [response, saved] = await Promise.all([
    download(index.href).catch(() => undefined),
    cache(mode).catch(() => undefined),
  ])
  signal?.throwIfAborted()
  let file = saved?.index
  if (response) {
    if (!response.ok) return
    const blob = await response.blob()
    if (blob.size > 4096) return
    file = JSON.parse(await blob.text())
  }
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
  let bytes = saved?.bytes
  const hit = await verified(bytes, hash)
  if (!hit) {
    const result = await download(`${folder}${hash}.bin`)
    if (!result.ok) throw new Error('Could not load shared results.')
    bytes = await result.arrayBuffer()
    if (!(await verified(bytes, hash))) throw new Error('Shared results failed verification.')
  }
  signal?.throwIfAborted()
  let checkpoint = restoreRounds(db, await inflate(bytes), balance, mode)
  const extensions = []
  let parent = hash
  let changed = !hit
  // The original index and base checkpoint stay readable by older clients.
  // Stop at the last verified generation if an optional block is unavailable.
  if (mode === 'all' && Array.isArray(file.extensions)) {
    for (const digest of file.extensions) {
      if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) break
      try {
        let block = saved?.extensions?.[extensions.length]
        if (!(await verified(block, digest))) {
          const result = await download(`${folder}${digest}.bin`)
          if (!result.ok || Number(result.headers.get('content-length')) > limit) break
          block = await result.arrayBuffer()
          if (!(await verified(block, digest))) break
          changed = true
        }
        signal?.throwIfAborted()
        checkpoint = appendRounds(db, checkpoint, await inflate(block), parent)
        parent = digest
        extensions.push(block)
      } catch {
        signal?.throwIfAborted()
        break
      }
    }
  }
  signal?.throwIfAborted()
  if (changed || extensions.length !== (saved?.extensions?.length ?? 0))
    await cache(mode, { index: file, bytes, extensions }).catch(() => undefined)
  return checkpoint
}
