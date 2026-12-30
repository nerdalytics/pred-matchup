import { orders } from './leveling-charts.js'
import { rankLimit, startingRank } from './skill-points.js'

const slots = { p: 'primary', s: 'secondary', a: 'alternative', u: 'ultimate' }

export function skillOrder({ hero, role }) {
  const charts = orders[hero]
  const source = charts?.[role] ? role : charts?.defaultRole
  const order = charts?.[source] ?? 'pasppupapauaassuss'
  return { source, steps: [...order].map((s) => slots[s]) }
}

export function fightRanks(player, peak = false) {
  const level = peak ? 18 : player.level
  const ranks = { ...player.ranks }
  const initial = startingRank(player.hero, 'ultimate')
  if (initial) ranks.ultimate ??= initial
  // Manual choices are locks, even when testing a deliberately impossible
  // early unlock. Only distribute remaining points into unreported skills.
  let free = level
  for (const [slot, rank] of Object.entries(ranks))
    free -= Math.max(0, rank - startingRank(player.hero, slot))
  if (free <= 0) return ranks
  for (const slot of skillOrder(player).steps) {
    if (free <= 0) break
    if (player.ranks?.[slot] != null || (ranks[slot] ?? 0) >= rankLimit(player.hero, slot, level)) continue
    ranks[slot] = (ranks[slot] ?? 0) + 1
    free--
  }
  return ranks
}
