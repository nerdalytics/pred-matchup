import { blockLimit, extensionDepths, sharedBlocks } from './tournament-depths.js'
import {
  bounded,
  hex,
  readBody,
  readIndex,
  roundCache,
  roundsFolder,
  validIndex,
} from './tournament-index.js'
import { appendRounds, restoreRounds, sharedRounds, sharedSeconds } from './tournament-checkpoint.js'

async function verified(bytes, hash, limit = blockLimit(sharedRounds)) {
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength > limit) return false
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') === hash
}

async function inflate(bytes, limit = blockLimit(sharedRounds)) {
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
  { cache = roundCache, onMismatch, afterDepth = 0, preview = false } = {},
) {
  if (seconds !== sharedSeconds || !['all', 'fit', 'profiles'].includes(mode)) return
  const download = (url) => {
    const timeout = AbortSignal.timeout(8000)
    return fetch(url, { cache: 'no-cache', signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  }
  async function downloadBlock(digest, limit = blockLimit(sharedRounds)) {
    const blob = await readBody(await download(`${roundsFolder}${digest}.bin`), limit)
    if (!blob) throw new Error('Could not load shared results.')
    const bytes = await blob.arrayBuffer()
    if (!(await verified(bytes, digest, limit))) throw new Error('Shared results failed verification.')
    return bytes
  }
  // Pages may briefly serve a 404 or the JSON null placeholder while the
  // tournament is being built. Other responses must stand on their own.
  const [current, initial] = await Promise.all([
    readIndex(download),
    afterDepth ? undefined : cache(mode).catch(() => undefined),
  ])
  signal?.throwIfAborted()
  const cached = current === null
  const file = cached ? initial?.index : current
  if (!validIndex(file, mode)) return
  const hash = file.files[mode]
  if (file.balance !== balance) {
    onMismatch?.(file.balance)
    return
  }
  const offered = mode === 'all' ? sharedBlocks(file) : []
  if (!offered || (file.through ?? sharedRounds) <= afterDepth) return
  const saved = afterDepth ? await cache(mode).catch(() => undefined) : initial
  const hit = await verified(saved?.bytes, hash)
  if (cached && !hit) return
  const bytes = hit ? saved.bytes : await downloadBlock(hash)
  signal?.throwIfAborted()
  let checkpoint = restoreRounds(db, await inflate(bytes), balance, mode)
  if (preview) delete checkpoint.pairs
  const extensions = []
  let prior
  let parent = hash
  let changed = !hit
  // The original index and base checkpoint stay readable by older clients.
  // Stop at the last verified generation if an optional block is unavailable.
  for (const digest of offered) {
    const depth = extensionDepths[extensions.length]
    if (!depth || !hex(digest)) break
    const limit = blockLimit(depth)
    try {
      let block = saved?.extensions?.[extensions.length]
      if (!(await verified(block, digest, limit))) {
        if (cached) break
        block = await downloadBlock(digest, limit)
        changed = true
      }
      signal?.throwIfAborted()
      if (afterDepth && Number(checkpoint.state.depth) === afterDepth) prior = checkpoint
      checkpoint = appendRounds(
        db,
        checkpoint,
        await inflate(block, limit),
        parent,
        preview ? 'preview' : 'browser',
      )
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
