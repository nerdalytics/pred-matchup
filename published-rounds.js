import { sharedBlocks } from './tournament-depths.js'
import { appendRounds, restoreRounds, sharedRounds, sharedSeconds } from './tournament-checkpoint.js'

const index = new URL('./data/tournament-results.json', import.meta.url)
const folder = new URL('rounds/', index).href
const limit = 4 * 1024 * 1024
const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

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

// Count chunks as they arrive. Content-Length may be absent or describe
// a smaller transfer before HTTP content decoding.
async function bounded(stream, maxBytes) {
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

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const blob = await bounded(stream, 2 * limit)
  if (!blob) throw new Error('Tournament checkpoint too large.')
  return JSON.parse(await blob.text())
}

export async function openRounds(
  db,
  balance,
  mode,
  seconds,
  signal,
  cache = roundCache,
  onMismatch,
  afterDepth = 0,
) {
  if (seconds !== sharedSeconds || !['all', 'fit', 'profiles'].includes(mode)) return
  const download = (url) => {
    const timeout = AbortSignal.timeout(8000)
    return fetch(url, { cache: 'no-cache', signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  }
  async function downloadBlock(digest) {
    const blob = await readBody(await download(`${folder}${digest}.bin`), limit)
    if (!blob) throw new Error('Could not load shared results.')
    const bytes = await blob.arrayBuffer()
    if (!(await verified(bytes, digest))) throw new Error('Shared results failed verification.')
    return bytes
  }
  // Pages may briefly serve a 404 or the JSON null placeholder while the
  // tournament is being built. Other responses must stand on their own.
  const [response, initial] = await Promise.all([
    download(index.href).catch(() => undefined),
    afterDepth ? undefined : cache(mode).catch(() => undefined),
  ])
  signal?.throwIfAborted()
  let file = null
  if (response && response.status !== 404) {
    const blob = await readBody(response, 4096)
    if (!blob) return
    file = JSON.parse(await blob.text())
  }
  const cached = file === null
  if (cached) file = initial?.index
  signal?.throwIfAborted()
  const hash = file?.files?.[mode]
  if (
    file?.version !== 3 ||
    !hex(file.balance) ||
    file.seconds !== seconds ||
    file.rounds !== sharedRounds ||
    !hex(hash) ||
    (file.extensions !== undefined && !Array.isArray(file.extensions)) ||
    (file.through !== undefined && file.through !== sharedRounds + 10 * (file.extensions?.length ?? 0))
  )
    return
  if (file.balance !== balance) {
    onMismatch?.(file.balance)
    return
  }
  const offered = mode === 'all' ? sharedBlocks(file) : []
  if (!offered || (file.continuation?.through ?? file.through ?? sharedRounds) <= afterDepth) return
  const saved = afterDepth ? await cache(mode).catch(() => undefined) : initial
  const hit = await verified(saved?.bytes, hash)
  if (cached && !hit) return
  const bytes = hit ? saved.bytes : await downloadBlock(hash)
  signal?.throwIfAborted()
  let checkpoint = restoreRounds(db, await inflate(bytes), balance, mode)
  const extensions = []
  let prior
  let parent = hash
  let changed = !hit
  // The original index and base checkpoint stay readable by older clients.
  // Stop at the last verified generation if an optional block is unavailable.
  for (const digest of offered) {
    if (!hex(digest)) break
    try {
      let block = saved?.extensions?.[extensions.length]
      if (!(await verified(block, digest))) {
        if (cached) break
        block = await downloadBlock(digest)
        changed = true
      }
      signal?.throwIfAborted()
      if (afterDepth && Number(checkpoint.state.depth) === afterDepth) prior = checkpoint
      checkpoint = appendRounds(db, checkpoint, await inflate(block), parent)
      parent = digest
      extensions.push(block)
    } catch {
      signal?.throwIfAborted()
      break
    }
  }
  signal?.throwIfAborted()
  const previous = saved?.extensions?.length ?? 0
  // A damaged optional download may shorten this view. Keep the last
  // verified chain intact for the next offline visit.
  const complete = extensions.length === offered.length
  if (
    !cached &&
    (changed || extensions.length !== previous) &&
    (complete || !hit || extensions.length > previous)
  ) {
    const index = complete
      ? file
      : {
          ...file,
          continuation: undefined,
          extensions: offered.slice(0, extensions.length),
          through: Number(checkpoint.state.depth),
        }
    await cache(mode, { index, bytes, extensions }).catch(() => undefined)
  }
  if (!afterDepth) return checkpoint
  if (prior && Number(checkpoint.state.depth) > afterDepth) return { ...checkpoint, prior }
}
