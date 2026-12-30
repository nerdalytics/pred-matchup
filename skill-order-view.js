import { patch, sources } from './leveling-sources.js'
import { skillOrder } from './skill-order.js'

export function orderFor(player) {
  const { source, steps } = skillOrder(player)
  const { original, tab, rate, matches } = sources[player.hero]?.[source] ?? {}
  return { source, patch, tab, rate, matches, adjusted: !!original, steps }
}
