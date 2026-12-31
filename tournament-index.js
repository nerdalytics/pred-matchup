import { sharedRounds, sharedSeconds } from './tournament-depths.js'

const index = new URL('./data/tournament-results.json', import.meta.url)
export const roundsFolder = new URL('rounds/', index).href
export const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

// One record per pool, separate from the user's discardable active run.
// WebKit can evict Cache Storage across navigation in private windows.
export function roundCache(mode, value) {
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

// Count chunks as they arrive. Content-Length may be absent or describe
// a smaller transfer before HTTP content decoding.
export async function bounded(stream, maxBytes) {
  const reader = stream.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return new Blob(chunks)
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      return
    }
    chunks.push(value)
  }
}

export async function readBody(response, maxBytes) {
  if (!response.ok || Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel()
    return
  }
  if (response.body) return bounded(response.body, maxBytes)
}

// Only a network error, a missing publication or the null placeholder permits
// falling back to an older index. An invalid response must stand on its own.
export async function readIndex(download) {
  const response = await download(index.href).catch(() => undefined)
  if (!response || response.status === 404) return null
  const blob = await readBody(response, 4096)
  if (blob) return JSON.parse(await blob.text())
}

export function validIndex(file, mode) {
  return (
    file?.version === 3 &&
    hex(file.balance) &&
    file.seconds === sharedSeconds &&
    file.rounds === sharedRounds &&
    hex(file.files?.[mode]) &&
    (file.extensions === undefined || Array.isArray(file.extensions)) &&
    (file.through === undefined || file.through === sharedRounds + 10 * (file.extensions?.length ?? 0))
  )
}
