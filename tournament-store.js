import { maxLegacyPairs, maxPairs } from './tournament-results.js'
import { browserPairs, retainedCount } from './tournament-retention.js'

export { balanceKey } from './tournament-balance.js'

// Older clients kept standings after they stopped recording scores. Only
// extend a log that was still complete when the client upgraded.
export function pairLimit(progress) {
  if (progress?.standingsOnly || progress?.retained) return 0
  if (!progress || progress.state.done <= maxLegacyPairs) return browserPairs
  const { savedPairs, state } = progress
  if (savedPairs === Math.min(Number(state.done), browserPairs)) return browserPairs
  if (savedPairs === 6_000_000 && state.done > savedPairs) return savedPairs
  if (savedPairs > browserPairs && savedPairs <= maxPairs && state.done >= savedPairs) return savedPairs
  return maxLegacyPairs
}

// Packed scores are positional. Check the actual IndexedDB keys before
// flattening legacy batches, so a missing or overlapping chunk cannot shift
// the remainder of an export to different opponents.
export function pairingChunks(offsets, chunks, done) {
  let next = 0
  for (const [index, chunk] of chunks.entries()) {
    if (offsets[index] !== next || !(chunk instanceof Uint8Array || Array.isArray(chunk)) || !chunk.length)
      throw new Error('Invalid tournament score chunk.')
    next += chunk.length
  }
  if (offsets.length !== chunks.length || next !== Number(done) || next > maxPairs)
    throw new Error('The saved matchups do not cover this checkpoint.')
  return chunks.flat()
}

// Only one run per browser. The immutable entrants and settings stay in their
// own record. A single transaction commits the cursor and all scores together.
// A tab with an older revision cannot overwrite or resurrect another tab's run.
export function checkpoint(previous, change) {
  if (!change) return previous
  if ((previous?.revision ?? null) !== change.expected)
    throw new Error('Another tab changed this tournament. Reopen it to see the latest results.')
  if (change.discard) return null
  const result = { ...change.progress, revision: crypto.randomUUID() }
  if (change.rewind) {
    if (
      change.manifest?.mode !== 'all' ||
      !previous ||
      previous.standingsOnly ||
      !(change.pairs instanceof Uint8Array) ||
      !change.pairs.length ||
      change.pairs.length > pairLimit(previous) ||
      result.state.done !== BigInt(change.pairs.length) ||
      result.state.done >= previous.state.done
    )
      throw new Error('Invalid tournament rewind.')
    return checkpoint(null, { ...change, rewind: false, expected: null })
  }
  if (result.state.depth !== undefined) {
    if (change.retained) {
      const heroes = result.state.rows[0].length - 2
      const saved = retainedCount(heroes, result.state, change.retained)
      const start = change.replaceScores ? 0 : previous?.savedPairs
      if (
        previous?.standingsOnly ||
        !(change.pairs instanceof Uint8Array) ||
        (previous && result.state.done <= previous.state.done) ||
        (!change.replaceScores && JSON.stringify(change.retained) !== JSON.stringify(previous?.retained)) ||
        saved - start !== change.pairs.length
      )
        throw new Error('The saved matchups do not cover this checkpoint.')
      return { ...result, retained: change.retained, savedPairs: saved }
    }
    if (previous?.retained || change.replaceScores) throw new Error('Missing tournament details.')
    // Imported standings have no contiguous score log. A later batch
    // cannot fill the gap, even if the run is below the recording limit.
    if (previous?.standingsOnly || (!previous && change.manifest?.standingsOnly)) result.standingsOnly = true
    const limit = result.standingsOnly ? 0 : pairLimit(previous)
    const start = Math.min(Number(previous?.state.done ?? 0), limit)
    const end = Math.min(Number(result.state.done), limit)
    if (end - start !== (change.pairs?.length ?? 0))
      throw new Error('The saved matchups do not cover this checkpoint.')
    if (end) result.savedPairs = end
  }
  return result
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
      const range = exportRevision && IDBKeyRange.upperBound(Infinity)
      const offsets = range && store.getAllKeys(range)
      const chunks = range && store.getAll(range)
      const manifest = change || chunks ? null : store.get('manifest')
      let result
      tx.oncomplete = () => {
        if (!chunks)
          return resolve(change ? result : result && { progress: result, manifest: manifest.result })
        try {
          resolve(
            pairingChunks(
              offsets.result,
              chunks.result,
              result.state.discoveries
                ? 0
                : result.retained
                  ? result.savedPairs
                  : Math.min(Number(result.state.done), pairLimit(result)),
            ),
          )
        } catch (error) {
          reject(error)
        }
      }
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
            if (change.rewind) store.clear()
            else if (change.replaceScores) store.delete(IDBKeyRange.upperBound(Infinity))
            if (change.manifest) store.put(change.manifest, 'manifest')
            if (change.pairs?.length)
              store.put(
                change.pairs,
                change.rewind || change.replaceScores
                  ? 0
                  : (progress.result?.savedPairs ?? Number(progress.result?.state.done ?? 0)),
              )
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
