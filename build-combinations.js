import { isCandidate } from './advice.js'
import { synergyPairs } from './build-synergies.js'

const contains = (player, pair) => pair.items.every((id) => player.items.includes(id))

export function interactions(db, player) {
  const shown = new Set()
  return synergyPairs(db, player)
    .filter((pair) => {
      if (!contains(player, pair) || shown.has(pair.items[0])) return false
      shown.add(pair.items[0])
      return true
    })
    .slice(0, 3)
    .map((pair) => pair.reason)
}

// Insert a whole interaction at once. Enumerate the outgoing slots, not the
// purchase order. Removing both before checking conflicts allows replacing
// an exclusive passive, while a recorded copy can never be displaced.
function combinations(db, locked, plan, required) {
  const { player } = plan
  const add = [...new Set(required)].filter((id) => !player.items.includes(id))
  if (!add.length) return [plan]
  const available = player.items.flatMap((id, i) => (!locked[i] && !required.includes(id) ? [i] : []))
  const result = []
  function choose(start, slots) {
    if (slots.length < add.length) {
      const remaining = add.length - slots.length
      for (let i = start; i <= available.length - remaining; i++) choose(i + 1, [...slots, available[i]])
      return
    }
    const candidate = { ...player, items: player.items.slice() }
    for (const slot of slots) candidate.items[slot] = ''
    for (const [i, id] of add.entries()) {
      if (!isCandidate(db, candidate, db.items.get(id))) return
      candidate.items[slots[i]] = id
    }
    result.push({ ...plan, player: candidate })
  }
  choose(0, [])
  return result
}

// Screen complete combinations in combat even when neither component would
// win a single-slot comparison. Without a goal, start by keeping the early
// core purchases, then try the same pair with a different supporting set.
export function pairOptions(db, saved, plan, value) {
  const pairs = []
  const candidates = []
  const uses = new Map()
  if (!saved.items.includes('')) return { pairs, candidates }
  for (const pair of synergyPairs(db, plan.player)) {
    if (pair.items.every((id) => saved.items.includes(id))) continue
    if (pair.items.some((id) => !saved.items.includes(id) && uses.get(id) >= 2)) continue
    const options = combinations(db, saved.items, plan, pair.items)
    if (!options.length) continue
    for (const id of pair.items) uses.set(id, (uses.get(id) ?? 0) + 1)
    pairs.push(pair)
    if (value) options.sort((a, b) => value(b.player) - value(a.player))
    else options.reverse()
    candidates.push(options[0])
    if (options.length > 1) candidates.push(options[Math.floor(options.length / 2)])
    if (pairs.length === 6) break
  }
  return { pairs, candidates }
}

// Preserve a successful interaction while adding another. This also handles
// overlapping pairs (three items), and a pair completed by a locked purchase.
export function extendPairs(db, saved, plan, pairs, value) {
  const keep = pairs.find((pair) => contains(plan.player, pair))
  const variants = []
  for (const pair of pairs) {
    if (contains(plan.player, pair)) continue
    const ids = [...(keep?.items ?? []), ...pair.items]
    const options = combinations(db, saved.items, plan, ids)
    if (!options.length) continue
    if (value) options.sort((a, b) => value(b.player) - value(a.player))
    else options.reverse()
    variants.push(options[0])
  }
  return variants
}
