import { conflicts } from './match.js'

// Plan an upgrade without changing the inventory used for previews.
export function assembly(db, p, id, slot) {
  const item = db.items.get(id)
  const recipe = db.recipes?.[id]
  if (!item || !recipe?.parts.length || conflicts(db, p, item)) return null
  if (slot !== undefined && (!Number.isInteger(slot) || slot < 0 || slot >= p.items.length)) return null

  const available = [...p.items]
  const needed = [...recipe.parts]
  const consumed = []
  let remaining = item.cost
  while (needed.length) {
    const part = needed.shift()
    const index = available[slot] === part ? slot : available.indexOf(part)
    if (index === -1) {
      // Only expand missing parts. A finished component already includes its own inputs.
      needed.push(...db.recipes[part].parts)
      continue
    }
    available[index] = ''
    consumed.push(index)
    remaining -= db.items.get(part).cost
  }

  if (!consumed.length || available[slot]) return null
  return { slot: slot ?? consumed[0], consumed, remaining }
}
