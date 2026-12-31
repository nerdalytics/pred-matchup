import { icon } from './icons.js'
import { purchaseCosts } from './purchase-costs.js'
import { buildIcon } from './build-icons.js'
import { esc } from './ui.js'

const gold = (cost) => cost.toLocaleString('en')
const choices = new Intl.ListFormat('en', { type: 'disjunction' })

function opening(db, { first, largest, steps }) {
  // If every part costs the same, the lines below already show each one.
  if (first === largest) return gold(first)
  const names = new Set(steps.filter((s) => !s.fee && s.cost === first).map((s) => db.items.get(s.id).name))
  return `${gold(first)} (${esc(choices.format(names))})`
}

// Name the biggest single payments. The finishing fee has its own line.
// Buying the same component twice still requires two separate payments.
function parts(db, id, { largest, steps }) {
  const peak = steps.filter((step) => step.id !== id && step.cost === largest)
  return Array.from(
    Map.groupBy(peak, (step) => step.id),
    ([key, group]) => {
      const item = db.items.get(key)
      const count = group.length
      const name = `${item.name}${group[0].fee ? ' upgrade fee' : ''}`
      const caption = `${count > 1 ? `${count} × ` : ''}${name} · ${gold(largest)} gold${count > 1 ? ' each' : ''}`
      return `<span class="purchase-part">${buildIcon(item, 'item', { caption })}</span>`
    },
  ).join('')
}

export function purchasePanel(db, items, recorded = []) {
  const rows = []
  let start
  for (const [slot, id] of items.entries()) {
    if (!id || recorded[slot]) continue
    const costs = purchaseCosts(db, id)
    if (!costs) continue
    const item = db.items.get(id)
    start ??= costs.first
    rows.push(`<li value="${slot + 1}">
      ${buildIcon(item, 'item')}<strong>${slot + 1} · ${esc(item.name)}</strong>
      <span class="cost">${icon('coin', 14)}${gold(costs.total)} gold</span>
      <span class="purchase-steps">Start ${opening(db, costs)} · Finish fee ${gold(db.recipes[id].fee ?? 0)}</span>
      ${parts(db, id, costs)}
    </li>`)
  }
  if (!rows.length) return ''
  const partial = recorded.some(Boolean)
  return `<details class="purchase-costs">
    <summary>Purchase costs · ${partial ? 'Open slots' : `Start at ${gold(start)} gold`}</summary>
    ${partial ? '<p>Full prices before credit for parts you own.</p>' : ''}
    <p class="tip">Cheaper starts and smaller payments usually come first so you can buy a part on an early recall. Items that need time to stack or evolve can take priority.</p>
    <ol>${rows.join('')}</ol>
  </details>`
}
