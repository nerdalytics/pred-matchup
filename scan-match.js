import { lanes, laneSeats } from './lanes.js'
import { prune } from './loadout.js'
import { blocked, conflicts, player } from './match.js'
import { maxLevel } from './stats.js'

// An unpicked seat can already have gear, a lane, or counters. Only use it
// for a new hero if every field still has its initial value.
const defaults = Object.entries(player())
function empty(p) {
  return defaults.every(([key, value]) => JSON.stringify(p[key]) === JSON.stringify(value))
}

function seatFor(db, m, row, own) {
  const seats = laneSeats(m, row.side, db)
  const existing = seats.find((n) => m.players[n].hero === row.hero)
  if (own) {
    if (existing === 0 || (existing === undefined && empty(m.players[0]))) return 0
    return undefined
  }
  if (existing !== undefined) return existing
  const free = seats.filter((n) => n !== 0 && empty(m.players[n]))
  const preferred = seats[lanes.indexOf(row.lane)]
  return free.includes(preferred) ? preferred : free[0]
}

export function availableLane(m, seat, role) {
  return (
    lanes.includes(role) &&
    !m.players.some(
      (other, i) =>
        i !== seat && Math.floor(i / 5) === Math.floor(seat / 5) && (i === 0 ? m.role : other.role) === role,
    )
  )
}

// A scan can miss the middle stage. A final choice is permanent.
export function canEvolve(db, from, to) {
  if (db.items.get(to)?.tier !== 'crest') return false
  if (!from) return true
  return db.crestPaths.some(
    (path) =>
      (from === path.start && to === path.middle) ||
      ((from === path.start || from === path.middle) && path.finals.includes(to)),
  )
}

// Evolved purchases have icons of their own but only their base has a recipe.
export function purchaseTier(db, id) {
  const item = db.items.get(id)
  if (item && item.tier !== 'crest') return db.recipes[item.evolvesFrom || id]?.tier
}

// Each checked exchange is one operation. Never free the old slot before
// verifying the incoming purchase, even if the build already has six items.
function trade(db, p, { from, to }) {
  const slot = p.items.indexOf(from)
  if (slot < 0 || purchaseTier(db, from) !== 3 || from === to) return false
  if (to !== '') {
    const item = db.items.get(to)
    if (purchaseTier(db, to) !== 3 || db.items.get(from).evolvesFrom === to || conflicts(db, p, item, slot))
      return false
  }
  p.items[slot] = to
  return true
}

function applyRow(db, m, seat, row, skip) {
  const p = m.players[seat]
  const fresh = !p.hero
  let changed = fresh
  p.hero = row.hero
  const role = seat === 0 ? m.role : p.role
  if (row.lane && row.lane !== role) {
    if (!availableLane(m, seat, row.lane) || (role && !fresh)) skip('Lane unavailable')
    else {
      if (seat === 0) m.role = row.lane
      else p.role = row.lane
      changed = true
    }
  }

  if (row.level != null && row.level !== p.level) {
    if (Number.isInteger(row.level) && row.level > p.level && row.level <= maxLevel) {
      p.level = row.level
      changed = true
    } else skip(`Kept level ${p.level}`)
  }
  for (const key of ['crest', 'eternal']) {
    const id = row[key]
    if (!id || id === p[key]) continue
    const valid = key === 'crest' ? canEvolve(db, p.crest, id) : !p.eternal && db.eternals.has(id)
    if (!valid) skip(key === 'crest' ? 'Crest skipped' : 'Eternal skipped')
    else {
      p[key] = id
      changed = true
    }
  }
  for (const change of row.trades ?? []) {
    if (trade(db, p, change)) changed = true
    else skip('Kept existing item')
  }
  for (const id of new Set(row.items ?? [])) {
    if (!id || p.items.includes(id)) continue
    const item = db.items.get(id)
    const gap = p.items.indexOf('')
    if (purchaseTier(db, id) !== 3) skip('Only Tier 3 items can be added')
    else if (conflicts(db, p, item)) skip(`${item.name} conflicts with this build`)
    else if (gap === -1) skip(`No space for ${item.name}`)
    else {
      p.items[gap] = id
      changed = true
    }
  }
  if (changed && (row.crest || row.trades?.length)) prune(db, p)
  return changed
}

// Resolve your own row first, since it can free the initial Carry lane.
// Preserve the input indexes so the review can identify each changed row.
export function scanPlan(db, match, rows, selfId = '') {
  const next = structuredClone(match)
  const applied = []
  const skipped = []
  const seen = new Set()
  const pending = rows.map((row, index) => ({ row, index, own: row?.side === 0 && row.hero === selfId }))
  pending.sort((a, b) => Number(b.own) - Number(a.own) || Number(!!b.row?.lane) - Number(!!a.row?.lane))
  for (const { row, index, own } of pending) {
    const hero = db.heroes.get(row?.hero)
    if (!hero || (row.side !== 0 && row.side !== 1)) {
      skipped.push(`Row ${index + 1} needs a valid hero and team`)
      continue
    }
    const skip = (reason) => skipped.push(`${hero.name} · ${reason}`)
    const key = `${row.side}:${row.hero}`
    const seat = seatFor(db, next, row, own)
    if (seen.has(key)) skip('Duplicate row')
    else if (seat === undefined) skip(own ? 'Your seat is already in use' : 'No empty seat')
    else if (blocked(next, row.hero, seat)) skip('Banned or already picked')
    else {
      seen.add(key)
      if (applyRow(db, next, seat, row, skip)) applied.push(index)
    }
  }
  return { next, applied: applied.sort((a, b) => a - b), skipped }
}
