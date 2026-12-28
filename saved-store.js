import { restore } from './match.js'
import { isGoal } from './shop.js'

// Each save has its own key. A failed write cannot remove an older snapshot
// and other tabs can add independent builds without rewriting a shared index.
export const savePrefix = 'pred-matchup-save-v1:'

function access(operation) {
  try {
    return operation()
  } catch (error) {
    if (error?.name === 'QuotaExceededError') {
      throw new Error('Browser storage is full. Free up space and try again.')
    }
    throw new Error('Browser storage is unavailable. Allow site data and try again.')
  }
}

function snapshot(db, { kind, name, data, goal, notes }) {
  const title = typeof name === 'string' ? name.trim() : ''
  if (!title || title.length > 60) throw new Error('Enter a name between 1 and 60 characters.')
  const player = (p) => Array.isArray(p?.items) && p.items.length === 6
  if (kind === 'build' && player(data) && db.heroes.has(data.hero)) {
    const profile = goal === 'fit' || (typeof goal === 'string' && isGoal(goal))
    const text = typeof notes === 'string' ? notes.trim() : ''
    if (text.length > 600) throw new Error('Build notes can contain up to 600 characters.')
    return {
      kind,
      name: title,
      data: restore(db, { trial: data }).trial,
      ...(profile && { goal }),
      ...(text && { notes: text }),
    }
  }
  if (
    kind === 'match' &&
    Array.isArray(data?.players) &&
    data.players.length === 10 &&
    data.players.every(player) &&
    player(data.trial) &&
    Array.isArray(data.bans) &&
    data.bans.length === 4
  ) {
    return { kind, name: title, data: restore(db, data) }
  }
  throw new Error('Choose a valid hero build or match.')
}

export function listSaves(db, storage) {
  const records = []
  let invalid = 0
  const length = access(() => storage.length)
  for (let i = 0; i < length; i++) {
    const key = access(() => storage.key(i))
    if (!key?.startsWith(savePrefix)) continue
    const revision = access(() => storage.getItem(key))
    if (revision === null) continue
    try {
      const id = key.slice(savePrefix.length)
      const entry = JSON.parse(revision)
      const updated = entry.updated
      if (
        !/^[0-9a-f-]{36}$/.test(id) ||
        !Number.isSafeInteger(updated) ||
        updated < 0 ||
        Number.isNaN(new Date(updated).getTime())
      ) {
        invalid++
        continue
      }
      records.push({ id, updated, ...snapshot(db, entry), revision })
    } catch {
      invalid++
    }
  }
  records.sort((a, b) => b.updated - a.updated)
  return { records, invalid }
}

// Compare the exact stored string, since restore can drop obsolete IDs and
// two different edits can have the same timestamp.
function currentKey(storage, previous) {
  const key = savePrefix + previous?.id
  if (typeof previous?.revision !== 'string' || access(() => storage.getItem(key)) !== previous.revision) {
    throw new Error('This save changed in another tab. Reopen your saves and try again.')
  }
  return key
}

export function writeSave(db, storage, input, previous) {
  const entry = snapshot(db, input)
  if (previous && entry.kind !== previous.kind) throw new Error('Choose a save of the same type.')
  const id = previous ? previous.id : crypto.randomUUID()
  const updated = Date.now()
  const revision = JSON.stringify({ ...entry, updated })
  const key = previous ? currentKey(storage, previous) : savePrefix + id
  access(() => storage.setItem(key, revision))
  return { id, updated, ...entry, revision }
}

export function deleteSave(storage, previous) {
  const key = currentKey(storage, previous)
  access(() => storage.removeItem(key))
}
