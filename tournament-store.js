import { simulationVersion } from './tournament-version.js'

// Catalogue maps need an explicit representation. Ranked recommendations
// change separately and never participate in a tournament.
export async function balanceKey(db, version = simulationVersion) {
  const snapshot = JSON.stringify([version, { ...db, form: undefined }], (_key, value) =>
    value instanceof Map ? Array.from(value) : value,
  )
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(snapshot))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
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
          if (!change) return
          if (!result) store.clear()
          else {
            if (change.manifest) store.put(change.manifest, 'manifest')
            if (change.pairs?.length) store.put(change.pairs, Number(progress.result.state.done))
            store.put(result, 'progress')
          }
        } catch (error) {
          reject(error)
          tx.abort()
        }
      }
    }
  })
}
