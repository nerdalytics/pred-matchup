import { orders, patch } from './leveling-charts.js'
import { rankLimit } from './skill-points.js'

const slots = { p: 'primary', s: 'secondary', a: 'alternative', u: 'ultimate' }

export function orderFor({ hero, role }) {
  const charts = orders[hero]
  const source = charts?.[role] ? role : charts?.defaultRole
  const { order, adjusted, tab, rate, matches } = charts?.[source] ?? { order: 'pasppupapauaassuss' }
  return {
    source,
    patch,
    tab,
    rate,
    matches,
    adjusted: !!adjusted,
    steps: [...(adjusted ?? order)].map((s) => slots[s]),
  }
}

export function fightRanks(player, peak = false) {
  const level = peak ? 18 : player.level
  const ranks = { ...player.ranks }
  // Manual choices are locks, even when testing a deliberately impossible
  // early unlock. Only distribute remaining points into unreported skills.
  let free = level - Object.values(ranks).reduce((sum, rank) => sum + rank, 0)
  if (free <= 0) return ranks
  for (const slot of orderFor(player).steps) {
    if (free <= 0) break
    if (player.ranks?.[slot] != null || (ranks[slot] ?? 0) >= rankLimit(player.hero, slot, level)) continue
    ranks[slot] = (ranks[slot] ?? 0) + 1
    free--
  }
  return ranks
}
