// Pick order maps draft positions to permanent player IDs. Combat plans,
// equipment and scoreboard roles always point at those original IDs.
const teamOf = (seat) => Math.floor(seat / 5)

export function pickOrder(input) {
  const seats = Array.from({ length: 10 }, (_, i) => i)
  if (!Array.isArray(input) || input.length !== seats.length) return seats
  for (const [i, seat] of input.entries()) {
    if (!seats.includes(seat) || input.indexOf(seat) !== i || teamOf(i) !== teamOf(seat)) return seats
  }
  return [...input]
}

export function swapPicks(m, from, to) {
  if (m.mode !== 'Ranked' || m.view !== 'Draft' || from === to) return false
  const order = m.pickOrder
  const a = order.indexOf(from)
  const b = order.indexOf(to)
  if (a < 0 || b < 0 || teamOf(a) !== teamOf(b)) return false
  order[a] = to
  order[b] = from
  return true
}

// A pair is a single window. Either member can be recorded first.
export const rounds = [[1], [2, 3], [4, 5], [6, 7], [8, 9], [10]]
const windows = rounds.flatMap((picks, i) => picks.map(() => i))

// Keep the firstPick field so older links still describe the right side.
export function faction(m, team) {
  if (m.mode !== 'Ranked' || !m.firstPick) return ''
  return (m.firstPick === 'us') === (team === 0) ? 'Dawn' : 'Dusk'
}

export function draftTurn(m) {
  const us = faction(m, 0)
  const mine = us === 'Dawn' ? 0 : 1
  const ownPicks = windows.flatMap((w, index) => (w % 2 === mine ? [index + 1] : []))
  const position = m.pickOrder.indexOf(0)
  const overall = us ? ownPicks[position] : null
  const ourWindow = overall ? windows[overall - 1] : undefined
  const bans = m.bans.filter(Boolean).length
  const allies = m.players.slice(0, 5).filter((p) => p.hero).length
  const enemies = m.players.slice(5).filter((p) => p.hero).length
  const locks = allies + enemies
  // The number of locks can be reliable even when the user missed a swap.
  const expected = ownPicks.filter((pick) => pick <= locks).length
  const next = us && (locks || bans === 4) && allies === expected ? windows[locks] : undefined
  const ourTurn = next != null && next % 2 === mine
  const yourTurn = ourTurn && ourWindow === next && !m.players[0].hero
  // Only opponents with a later pick can react. If some are already
  // recorded, never count more than the open seats on their team.
  const later = overall ? windows.slice(overall).filter((w) => w % 2 !== mine).length : 0
  const laterEnemies = Math.min(5 - enemies, later)
  return { overall, ourWindow, bans, locks, next, ourTurn, yourTurn, laterEnemies }
}
