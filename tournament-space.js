import { conflicts, player } from './match-rules.js'
import { loadouts } from './tournament-loadouts.js'
import { isGrowthItem } from './item-growth.js'
import { affordableFirst } from './purchase-costs.js'

const slots = 6
const positions = Array.from({ length: slots }, (_, i) => i)

// Each of the 64 layouts specifies the slots occupied by growth items.
// The seven contiguous prefixes (including none and all) come first.
const layouts = Array.from({ length: 1 << slots }, (_, mask) => {
  const indices = positions.filter((i) => mask & (1 << i))
  return { indices, timing: indices.some((slot, i) => slot !== i) }
}).sort((a, b) => Number(a.timing) - Number(b.timing))

// Choose at most one Tier 3 purchase from each exclusive group. Ordinary
// items form an unordered set. Each growth item claims a specific slot.
// With s growth items in a set, this visits 6! / (6 - s)! placements.
export function inventories(db, hero, byLayout = false) {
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

  // With a fixed layout, every designated slot must take a growth item.
  // Otherwise ordinary items can fill any slots left over, as in old saves.
  function count(i, left, open) {
    if (open < 0 || (byLayout && open > left)) return 0n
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

  let length = 0n
  let early = 0n
  const ranges = (byLayout ? layouts : [{ indices: positions }]).map(({ indices, timing }) => {
    const start = length
    length += count(0, slots, indices.length)
    if (!timing) early = length
    return { start, end: length, indices }
  })
  // The inventory rank identifies a set and its growth positions. Apply the
  // same affordable order to its remaining slots before any simulation.
  function walk(rank, items) {
    const range = items
      ? ranges.find(
          ({ indices }) =>
            !byLayout || positions.every((i) => indices.includes(i) === isGrowthItem(items[i])),
        )
      : ranges.find(({ end }) => rank < end)
    const free = range.indices.slice()
    rank = items ? range.start : rank - range.start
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
    let next = 0
    for (const slot of positions) if (!result[slot]) result[slot] = ordered[next++]
    return result
  }
  return {
    length,
    early,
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

// A coprime stride visits each unreserved rank in the range exactly once.
function shuffledRange(hero, start, end, holes) {
  const size = end - start - BigInt(holes.length)
  const offset = (BigInt(heroSeed(hero)) * size) / 2n ** 32n
  let stride = size > 1n ? (size * 618033988749894848n) / 1000000000000000000n : 1n
  while (size > 1n && gcd(stride, size) !== 1n) stride++
  return {
    size,
    at(index) {
      let rank = start + ((index * stride + offset) % size)
      for (const skip of holes) if (rank >= skip) rank++
      return rank
    },
  }
}

// After the preferred builds, exhaust growth-first orders before testing
// delayed purchases. Keep the two sets disjoint even for reserved experiments.
export function fullSpace(db, hero, preferred = [], stackingFirst = true) {
  const gear = inventories(db, hero, stackingFirst)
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
  const split = gear.early * n
  const early = shuffledRange(
    hero,
    0n,
    split,
    holes.filter((rank) => rank < split),
  )
  const timing = shuffledRange(
    hero,
    split,
    length,
    holes.filter((rank) => rank >= split),
  )
  function at(index) {
    if (index < 0n || index >= length) return
    let rank,
      name = `Build ${index + 1n}`
    if (index < prefix) rank = labels[Number(index)].rank
    else if (index < prefix + early.size) rank = early.at(index - prefix)
    else {
      rank = timing.at(index - prefix - early.size)
      name += ' · Purchase timing'
    }
    const p = drafts.at(Number(rank % n))
    p.items = gear.at(rank / n)
    return { player: p, name: labels[Number(index)]?.name ?? name }
  }
  return { length, prefix: labels.length, at }
}
