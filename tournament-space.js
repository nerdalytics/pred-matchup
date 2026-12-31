import { conflicts, player, roles } from './match-rules.js'
import { loadouts } from './tournament-loadouts.js'
import { deferManta, growthFirst, isGrowthItem } from './item-growth.js'
import { affordableFirst } from './purchase-costs.js'

const slots = 6
const positions = Array.from({ length: slots }, (_, i) => i)

// A recorded build can give growth items specific slots. For generation,
// count each set of six purchases once, regardless of purchase order.
export function inventories(db, hero, setsOnly = false, role) {
  const p = player(hero)
  const groups = new Map()
  for (const item of db.items.values()) {
    if (item.tier !== 'complete' || item.evolvesFrom || conflicts(db, p, item)) continue
    if (item.id === 'manta-scythe' && deferManta(db, p, role)) continue
    const key = item.group || item.id
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push({ id: item.id, growth: !setsOnly && isGrowthItem(item.id) })
  }
  const buckets = [...groups.values()]
  const memo = new Map()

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
  function walk(rank, items) {
    const free = positions.slice()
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
    if (setsOnly) return growthFirst(affordableFirst(db, ordinary))
    const ordered = affordableFirst(db, ordinary)
    let next = 0
    for (const slot of positions) if (!result[slot]) result[slot] = ordered[next++]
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

// A coprime stride visits each unreserved rank in the range exactly once.
function shuffledRange(hero, length, holes) {
  const size = length - BigInt(holes.length)
  const offset = (BigInt(heroSeed(hero)) * size) / 2n ** 32n
  let stride = size > 1n ? (size * 618033988749894848n) / 1000000000000000000n : 1n
  while (size > 1n && gcd(stride, size) !== 1n) stride++
  return {
    size,
    at(index) {
      let rank = (index * stride + offset) % size
      for (const skip of holes) if (rank >= skip) rank++
      return rank
    },
  }
}

// A frozen build keeps its original slots. Reserve the entire set and draft
// in the remaining search so changing purchase order never earns another trial.
export function fullSpace(db, hero, preferred = []) {
  const ordinary = inventories(db, hero, true)
  let length = 0n
  const fields = roles.map((role) => {
    const drafts = loadouts(db, hero, role)
    const gear = role === 'Support' ? inventories(db, hero, true, role) : ordinary
    const start = length
    const stride = BigInt(drafts.length)
    length += gear.length * stride
    return { role, drafts, gear, start, end: length, stride }
  })
  const manual = inventories(db, hero)
  const reserved = new Set()
  const seen = new Set()
  const labels = []
  for (const { name, player: p } of preferred) {
    const field = fields.find((field) => field.role === p.role)
    if (!field) continue
    const i = manual.indexOf(p.items)
    const j = field.drafts.indexOf(p)
    const key = `${p.role}/${i}/${j}`
    if (i < 0n || j < 0 || seen.has(key)) continue
    seen.add(key)
    labels.push({ field, i, j, name })
    const rank = field.gear.indexOf(p.items)
    if (rank >= 0n) reserved.add(field.start + rank * field.stride + BigInt(j))
  }
  const holes = [...reserved].sort((a, b) => (a < b ? -1 : 1))
  const prefix = BigInt(labels.length)
  const remaining = shuffledRange(hero, length, holes)
  length = prefix + remaining.size
  function at(index) {
    if (index < 0n || index >= length) return
    if (index < prefix) {
      const { field, i, j, name } = labels[Number(index)]
      const p = field.drafts.at(j)
      p.items = manual.at(i)
      return { player: p, name }
    }
    const rank = remaining.at(index - prefix)
    const { drafts, gear, start, stride } = fields.find(({ end }) => rank < end)
    const p = drafts.at(Number((rank - start) % stride))
    p.items = gear.at((rank - start) / stride)
    return { player: p, name: `Build ${index + 1n}` }
  }
  return { length, prefix: labels.length, at }
}
