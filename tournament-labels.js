import { icon } from './icons.js'
import { isGrowthItem } from './item-growth.js'
import { buildLabel } from './ranking-labels.js'
import { esc } from './ui.js'

// This suffix is already part of the recorded entrant name. A late purchase
// alone doesn't identify an experiment, especially in older tournaments.
const suffix = ' · Purchase timing'
export const isTiming = (name) => name.endsWith(suffix)
export const timingBadge = `<span class="timing-badge">${icon('clock', 14)}Timing experiment</span>`

export function buildTitle(name) {
  if (!isTiming(name)) return esc(buildLabel(name))
  return `${esc(buildLabel(name.slice(0, -suffix.length)))} ${timingBadge}`
}

export function purchaseOrder(db, { name, player }) {
  const slots = []
  let delayed = false
  for (const [i, id] of player.items.entries()) {
    if (!isGrowthItem(id)) continue
    if (i !== slots.length) delayed = true
    slots.push(`${esc(db.items.get(id).name)} in slot ${i + 1}`)
  }
  const timing = isTiming(name)
  if (!slots.length || (!timing && !delayed)) return ''
  return `<span class="save-meta purchase-order">${timing ? 'Tested' : 'Recorded'} ${slots.join(' · ')}</span>`
}
