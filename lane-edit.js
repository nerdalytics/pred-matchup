import { lanes, laneSeats, recordedRole } from './lanes.js'

// Only roles move. A drop onto another hero swaps the two displayed lanes,
// even if one of the heroes was still unconfirmed. Blank rows stay blank.
export function placeInLane(m, seat, role, db) {
  if (!Number.isInteger(seat) || seat < 0 || seat >= 10) return false
  if (role === '' && seat !== 0 && recordedRole(m, seat)) {
    m.players[seat].role = ''
    return true
  }
  if (!lanes.includes(role)) return false

  const rows = laneSeats(m, Math.floor(seat / 5), db)
  const from = lanes[rows.indexOf(seat)]
  const other = rows[lanes.indexOf(role)]
  const swap = other !== seat && (m.players[other].hero || recordedRole(m, other))
  let changed = false
  for (const n of rows) {
    const current = recordedRole(m, n)
    let next = current
    if (n === seat) next = role
    else if (n === other && swap) next = from
    // Drop stale duplicate claims only on rows touched by this move.
    else if (current === role || (swap && current === from)) next = ''
    if (current === next) continue
    if (n === 0) m.role = next
    else m.players[n].role = next
    changed = true
  }
  return changed
}
