import { conflicts, player } from './match-rules.js'
import { loadouts } from './tournament-loadouts.js'
import { isGrowthItem } from './item-growth.js'
import { affordableFirst } from './purchase-costs.js'

const slots = 6

// Choose at most one Tier 3 purchase from each exclusive group. Ordinary
// items form an unordered set. Each growth item claims a specific slot.
// With s growth items in a set, this visits 6! / (6 - s)! placements.
export function inventories(db, hero) {
  const p = player(hero)
  const groups = new Map()
  for (const item of db.items.values()) {
    if (item.tier !== 'complete' || item.evolvesFrom || conflicts(db, p, item)) continue
    const key = item.group || item.id
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push({ id: item.id, growth: Boolean(isGrowthItem(item.id)) })
  }
  const buckets = [...groups.values()]
  const memo = new Map()

  // Count suffixes without enumerating sets. Open slots include those that
  // will be filled by already chosen ordinary items once all stacks are placed.
  function count(i, left, open) {
    if (!left) return 1n
    if (buckets.length - i < left) return 0n
    const key = (i * 7 + left) * 7 + open
    if (memo.has(key)) return memo.get(key)
    let n = count(i + 1, left, open)
    for (const { growth } of buckets[i])
      n += growth ? BigInt(open) * count(i + 1, left - 1, open - 1) : count(i + 1, left - 1, open)
    memo.set(key, n)
    return n
  }

  const length = count(0, slots, slots)
  // The inventory rank identifies a set and its growth positions. Apply the
  // same affordable order to its remaining slots before any simulation.
  function walk(rank, items) {
    const free = Array.from({ length: slots }, (_, i) => i)
    const result = Array(slots)
    const ordinary = []
    let left = slots
    for (let i = 0; i < buckets.length && left; i++) {
      for (const { id, growth } of buckets[i]) {
        const ways = count(i + 1, left - 1, free.length - Number(growth))
        const span = ways * BigInt(growth ? free.length : 1)
        if (items ? !items.includes(id) : rank >= span) {
          rank += items ? span : -span
          continue
        }
        if (!ways) return -1n
        if (growth) {
          const index = items ? free.indexOf(items.indexOf(id)) : Number(rank / ways)
          if (items) rank += BigInt(index) * ways
          else rank %= ways
          result[free.splice(index, 1)[0]] = id
        } else ordinary.push(id)
        left--
        break
      }
    }
    if (left) return -1n
    if (items) return rank
    const ordered = affordableFirst(db, ordinary)
    for (const [i, slot] of free.entries()) result[slot] = ordered[i]
    return result
  }
  return {
    length,
    at: (index) => (index >= 0n && index < length ? walk(index) : undefined),
    indexOf: (items) => (Array.isArray(items) && items.length === slots ? walk(0n, items) : -1n),
  }
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b]
  return a
}

// FNV-1a on the hero ID keeps sampling independent of worker and roster order.
// Scale the seed across the whole space below so even the high item ranks vary.
export function heroSeed(hero) {
  let n = 2166136261
  for (const character of hero) n = Math.imul(n ^ character.charCodeAt(0), 16777619)
  return n >>> 0
}

// Bring the quick builds to the front. Each later rank still
// occurs exactly once. A coprime stride mixes gear, roles and draft choices
// instead of repeating one inventory for tens of thousands of duels.
export function fullSpace(db, hero, preferred = []) {
  const gear = inventories(db, hero)
  const drafts = loadouts(db, hero)
  const n = BigInt(drafts.length)
  const length = gear.length * n
  const reserved = new Set()
  const labels = []
  for (const entry of preferred) {
    const i = gear.indexOf(entry.player.items)
    const j = drafts.indexOf(entry.player)
    if (i < 0n || j < 0) continue
    const rank = i * n + BigInt(j)
    if (reserved.has(rank)) continue
    reserved.add(rank)
    labels.push({ rank, name: entry.name })
  }
  const holes = [...reserved].sort((a, b) => (a < b ? -1 : 1))
  const prefix = BigInt(labels.length)
  const rest = length - prefix
  const offset = (BigInt(heroSeed(hero)) * rest) / 2n ** 32n
  let stride = rest > 1n ? (rest * 618033988749894848n) / 1000000000000000000n : 1n
  while (rest > 1n && gcd(stride, rest) !== 1n) stride++
  function at(index) {
    if (index < 0n || index >= length) return
    let rank
    if (index < prefix) rank = labels[Number(index)].rank
    else {
      rank = ((index - prefix) * stride + offset) % rest
      for (const skip of holes) if (rank >= skip) rank++
    }
    const p = drafts.at(Number(rank % n))
    p.items = gear.at(rank / n)
    return { player: p, name: labels[Number(index)]?.name ?? `Build ${(index + 1n).toString()}` }
  }
  return { length, prefix: labels.length, at }
}
