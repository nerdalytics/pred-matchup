import { skirmish } from './fight.js'

// Share the expensive roster portion of the key across candidates. Bound both
// levels so editing a match never leaves an unbounded history on the device.
function recent(map, key, value, limit) {
  map.delete(key)
  map.set(key, value)
  if (map.size > limit) map.delete(map.keys().next().value)
  return value
}

const finiteValues = (record) => record && Object.values(record).every(Number.isFinite)
function usable(result, tracked) {
  if (!result || ![0, 0.5, 1].includes(result.score)) return false
  for (const team of [result.ours, result.theirs])
    if (!Number.isInteger(team?.alive) || !Number.isFinite(team.health)) return false
  const g = result.gear
  return tracked
    ? typeof g?.eligible === 'boolean' &&
        [g.hits, g.crits, g.bonus].every(Number.isFinite) &&
        finiteValues(g.casts) &&
        finiteValues(g.refunds)
    : g === undefined
}

const summary = ({ alive, health }) => ({ alive, health })

export function replayFights(seat, history = new Map(), simulate = skirmish) {
  const counts = { reused: 0, simulated: 0 }
  function fight(profiles, settings, seed, group, options) {
    // The chosen group is passed to the engine separately. Changing a duel
    // target must not invalidate an otherwise identical full-team fight.
    const { ally, enemy, expanded, group: selection, ...rules } = settings
    const lineup = group?.seats ?? profiles.map((_, i) => i)
    const others = lineup.map((i) => (i === seat ? null : profiles[i].p))
    const key = JSON.stringify([seat, seed, options.split, options.track, group, rules, others])
    const found = history.get(key)
    const variants = recent(history, key, found instanceof Map ? found : new Map(), 44)
    const candidate = JSON.stringify([profiles[seat].p, options.reverse])
    const hit = variants.get(candidate)
    if (usable(hit, options.track != null)) {
      counts.reused++
      return recent(variants, candidate, hit, 512)
    }
    counts.simulated++
    const { score, ours, theirs, gear } = simulate(profiles, settings, seed, group, options)
    return recent(variants, candidate, { score, ours: summary(ours), theirs: summary(theirs), gear }, 512)
  }
  return { fight, counts }
}

// Keep this optional cache separate from the user's saved builds and paused
// tournaments. A blocked or full database must never break a live search.
async function transaction(hero, record) {
  let timeout
  let expired = false
  try {
    return await new Promise((resolve, reject) => {
      timeout = setTimeout(() => {
        expired = true
        resolve()
      }, 2000)
      const open = indexedDB.open('pred-matchup-build-fights-v1', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('heroes').createIndex('time', 'time')
      open.onerror = open.onblocked = () => reject(new Error('Fight cache unavailable'))
      open.onsuccess = () => {
        const storage = open.result
        try {
          if (expired) return
          const tx = storage.transaction('heroes', record ? 'readwrite' : 'readonly')
          const store = tx.objectStore('heroes')
          tx.onabort = () => reject(tx.error)
          if (!record) {
            const load = store.get(hero)
            tx.oncomplete = () => resolve(load.result)
            return
          }
          store.put(record, hero)
          const keys = store.index('time').getAllKeys()
          keys.onsuccess = () => {
            for (const old of keys.result.slice(0, -4)) store.delete(old)
          }
          tx.oncomplete = () => resolve()
        } catch (error) {
          reject(error)
        } finally {
          storage.close()
        }
      }
    })
  } catch {
    return undefined
  } finally {
    expired = true
    clearTimeout(timeout)
  }
}

export async function fightHistory(hero, balance) {
  const record = await transaction(hero)
  const history = record?.balance === balance && record?.history instanceof Map ? record.history : new Map()
  return {
    history,
    save: () => transaction(hero, { balance, history, time: Date.now() }),
  }
}
