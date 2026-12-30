// Scoreboard order is independent of draft order and of the combat seat IDs.
export const lanes = ['Offlane', 'Jungle', 'Midlane', 'Support', 'Carry']

export const recordedRole = (m, seat) => (seat === 0 ? m.role : m.players[seat].role)

// Place confirmed roles first. A shared match from an older version may have
// duplicates. The first seat keeps that row and the others stay visible.
export function laneSeats(m, side, db) {
  if (side !== 0 && side !== 1) return []
  if (m.laneOrder) return m.laneOrder.slice(side * 5, side * 5 + 5)
  const seats = lanes.map((_, i) => side * 5 + i)
  const rows = lanes.map((role) => seats.find((seat) => recordedRole(m, seat) === role))
  const open = seats.filter((seat) => !rows.includes(seat))
  if (!db || open.length < 2 || !open.some((seat) => m.players[seat].hero))
    return rows.map((seat) => seat ?? open.shift())

  // At most 5! layouts. Maximize listed role matches across the team before
  // using first-listed roles to break ties. Never record guesses as choices.
  const hints = new Map(open.map((seat) => [seat, db.heroes.get(m.players[seat].hero)?.roles ?? []]))
  let best
  let highest = -1
  function fill(row, score) {
    if (row === rows.length) {
      if (score > highest) {
        highest = score
        best = [...rows]
      }
      return
    }
    if (rows[row] !== undefined) return fill(row + 1, score)
    for (const [seat, roles] of hints) {
      if (rows.includes(seat)) continue
      rows[row] = seat
      const rank = roles.indexOf(lanes[row])
      fill(row + 1, score + (rank < 0 ? 0 : lanes.length + Number(rank === 0)))
      rows[row] = undefined
    }
  }
  fill(0, 0)
  return best
}

// Resolve once for a read-only view or a batch of trials. Keep seat IDs stable
// for builds, objectives and orders. Only the original match is saved or scanned.
export function scoreboardMatch(db, m) {
  if (m.view !== 'In game' || m.laneOrder) return m
  const laneOrder = [...laneSeats(m, 0, db), ...laneSeats(m, 1, db)]
  const players = m.players.slice()
  for (const [index, seat] of laneOrder.entries()) {
    const p = players[seat]
    const role = lanes[index % lanes.length]
    if (!p.hero) continue
    if (seat === 0) players[seat] = { ...p, role: m.role }
    else if (p.role !== role) players[seat] = { ...p, role, suggestedLane: true }
  }
  return { ...m, players, laneOrder }
}

// Combat needs a concrete role for skill orders and potions even during
// Draft. Share the scoreboard's suggested lanes without recording them or
// changing Draft's duel selection / seat order. Vacancies are sampled later.
export function combatMatch(db, m) {
  if (m.view === 'In game') return scoreboardMatch(db, m)
  if (m.players.every((p, i) => !p.hero || (i === 0 ? p.role === m.role : p.role))) return m
  const { players } = scoreboardMatch(db, { ...m, view: 'In game' })
  return { ...m, players }
}
