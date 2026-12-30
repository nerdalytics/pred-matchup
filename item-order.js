import { syncPlanned } from './planned.js'
import { stackDescription } from './ui.js'

// Apply the same permutation to the items and their proposed markers.
// Keep old references intact for Undo. Progress belongs to the item itself.
export function reorderItems(p, from, to) {
  const { items, planned } = p
  const valid = (slot) => Number.isInteger(slot) && slot >= 0 && slot < items.length
  if (!valid(from) || !valid(to) || from === to || !items[from]) return false

  const order = items.map((_, slot) => slot)
  if (items[to]) {
    order.splice(from, 1)
    order.splice(to, 0, from)
  } else {
    order[from] = to
    order[to] = from
  }
  // Identical components can occupy adjacent slots.
  if (order.every((old, i) => items[old] === items[i] && planned?.[old] === planned?.[i])) return false

  p.items = order.map((old) => items[old])
  if (planned) {
    const next = { ...planned }
    for (const [i, old] of order.entries()) next[i] = planned[old]
    syncPlanned(p, next)
  }
  return true
}

export function slotAttributes(p, slot) {
  if (!p.items[slot]) return ''
  const proposed = p.planned?.[slot] ? 'Proposed · ' : ''
  const description = stackDescription(p.items[slot], `${proposed}Drag or use left and right arrows to reorder`)
  return `data-movable ${proposed ? 'data-planned ' : ''}aria-keyshortcuts="ArrowLeft ArrowRight"${description}`
}
