// Lineups use absolute scoreboard seats. A missing group means the original
// automatic duel (including explicit 1v1 seats in previously shared matches).
export const seats = Array.from({ length: 10 }, (_, i) => i)
export const allied = (a, b) => a < 5 === b < 5
export function canDelay(group, seat) {
  return group.seats.some((i) => i !== seat && allied(i, seat) && !group.plans[i]?.at)
}

export function normalizeGroup(input) {
  if (!Array.isArray(input?.seats)) return
  const chosen = seats.filter((i) => input.seats.includes(i))
  if (!chosen.length || chosen[0] >= 5 || chosen.at(-1) < 5) return
  const plans = {}
  for (const seat of seats) {
    const row = input.plans?.[seat]
    if (!row) continue
    const plan = {}
    if (Number.isInteger(row.at) && row.at > 0 && row.at < 60) plan.at = row.at
    if (row.style === 'pressure' || row.style === 'protect') plan.style = row.style
    if (seats.includes(row.target) && !allied(row.target, seat)) plan.target = row.target
    if (seats.includes(row.aid) && row.aid !== seat && allied(row.aid, seat)) plan.aid = row.aid
    if (Object.keys(plan).length) plans[seat] = plan
  }
  const group = { seats: chosen, edit: chosen.includes(input.edit) ? input.edit : chosen[0], plans }
  // A side eliminated before a rotation arrives loses immediately. Always
  // start with a live hero on each side, even after removing a starter.
  for (const i of chosen) {
    if (plans[i]?.at && !canDelay(group, i)) {
      delete plans[i].at
      if (!Object.keys(plans[i]).length) delete plans[i]
    }
  }
  return group
}
