import { sharedBlocks } from './tournament-depths.js'
import { detailDepth, retainBest } from './tournament-retention.js'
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

const limit = 4 * 1024 * 1024

async function verified(bytes, hash) {
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength > limit) return false
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') === hash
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
    const blob = await readBody(await download(`${roundsFolder}${digest}.bin`), limit)
    if (!blob) throw new Error('Could not load shared results.')
    const bytes = await blob.arrayBuffer()
    if (!(await verified(bytes, digest))) throw new Error('Shared results failed verification.')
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
      const file = await inflate(block)
      const retain = file.rounds > detailDepth(db.heroes.size) ? retainBest : undefined
      checkpoint = appendRounds(db, checkpoint, file, parent, retain)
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
