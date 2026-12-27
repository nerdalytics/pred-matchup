// Healing and shield capacity are amounts. A barrier, rescue or revival is
// an event. Count it once per recipient per trial, even after a second cast.
export function creditAid(source, recipient, kind, amount = 1) {
  if (!source || source === recipient || !(amount > 0) || recipient.index == null) return
  const seat = recipient.index
  source.given ??= {}
  source.given[seat] ??= { seat, healing: 0, shielding: 0 }
  const link = source.given[seat]
  if (kind === 'healing' || kind === 'shielding') link[kind] += amount
  else link[kind] = 1
}

export function addAid(totals, link, trials) {
  totals[link.seat] ??= { seat: link.seat, healing: 0, shielding: 0 }
  const row = totals[link.seat]
  for (const key of ['healing', 'shielding', 'barrier', 'rescue', 'revival']) {
    if (link[key]) row[key] = (row[key] ?? 0) + link[key] / trials
  }
}
