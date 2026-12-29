import { simulationVersion } from './tournament-version.js'

// Artwork, citations and help copy can change without altering a duel.
// Names and labels stay in the key: some break ties or identify combat rules.
const metadata = new Set(['image', 'hint', 'note', 'url', 'source'])

export async function balanceKey(db, version = simulationVersion) {
  const snapshot = JSON.stringify([version, { ...db, form: undefined }], (key, value) => {
    if (value instanceof Map) return Array.from(value)
    if (typeof value === 'string' && metadata.has(key)) return undefined
    if (
      (key === 'sources' || key === 'also') &&
      value &&
      typeof value === 'object' &&
      Object.values(value).every((v) => typeof v === 'string')
    )
      return undefined
    // Build selection checks whether an augment has a reason to show.
    if (key === 'text' && typeof value === 'string') return Boolean(value)
    return value
  })
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(snapshot))
  const digest = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  // Preserve the published 40 rounds and browser checkpoints from 6e64a79
  // only for that exact set of rules and balance inputs, minus presentation.
  if (digest === '4aec6263a782e48a8322f0245c46365af9752ffe4cb83e2e739d1f97a33f4555')
    return 'b11dff693be23b134a29363b17e7db970e25017e65cc9febe22bf6bb2549705f'
  return digest
}

// Only one run per browser. The immutable entrants and settings stay in their
// own record. A single transaction commits the cursor and all scores together.
// A tab with an older revision cannot overwrite or resurrect another tab's run.
export function checkpoint(previous, change) {
  if (!change) return previous
  if ((previous?.revision ?? null) !== change.expected)
    throw new Error('Another tab changed this tournament. Reopen it to see the latest results.')
  if (change.discard) return null
  return { ...change.progress, revision: crypto.randomUUID() }
}

export function tournamentStore(change, exportRevision) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('pred-matchup-tournament', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('run')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const storage = request.result
      const tx = storage.transaction('run', change ? 'readwrite' : 'readonly')
      storage.close()
      const store = tx.objectStore('run')
      const progress = store.get('progress')
      // Numeric keys are the offsets of committed pairing chunks. A normal
      // restore reads only two small records regardless of the run's length.
      const chunks = exportRevision ? store.getAll(IDBKeyRange.upperBound(Number.MAX_SAFE_INTEGER)) : null
      const manifest = change || chunks ? null : store.get('manifest')
      let result
      tx.oncomplete = () =>
        resolve(
          chunks
            ? chunks.result.flat()
            : change
              ? result
              : result && { progress: result, manifest: manifest.result },
        )
      tx.onabort = () => reject(tx.error ?? new Error('Could not save this tournament.'))
      progress.onsuccess = () => {
        try {
          if (exportRevision && exportRevision !== progress.result?.revision)
            throw new Error('Another tab changed this tournament. Reopen it before exporting.')
          result = checkpoint(progress.result, change)
          if (!change) {
            if (!chunks && result?.state.discoveries) {
              const rankings = store.getAll(
                IDBKeyRange.bound(['rankings'], ['rankings', Number.MAX_SAFE_INTEGER]),
              )
              rankings.onsuccess = () => {
                for (const chunk of rankings.result) {
                  result.state.rows.push(...chunk.rows)
                  result.state.discoveries.push(...chunk.discoveries)
                }
              }
            }
            return
          }
          if (!result) store.clear()
          else {
            if (change.manifest) store.put(change.manifest, 'manifest')
            if (change.pairs?.length) store.put(change.pairs, Number(progress.result?.state.done ?? 0))
            // Evolutionary rankings only grow. Append new finalists and save
            // the cursor atomically without cloning the history on every tick.
            if (result.state.discoveries) {
              const { rows, discoveries, index } = result.state
              if (rows.length || discoveries.length) store.put({ rows, discoveries }, ['rankings', index])
              store.put({ ...result, state: { ...result.state, rows: [], discoveries: [] } }, 'progress')
            } else store.put(result, 'progress')
          }
        } catch (error) {
          reject(error)
          tx.abort()
        }
      }
    }
  })
}
