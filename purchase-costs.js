// Treat a recipe as separate gold payments. A component with its own inputs
// costs only its upgrade fee once those inputs have been bought. Visit both
// copies of a repeated component, even if they lead to the same item.
function payments(db, id, parentTier, steps) {
  const recipe = db.recipes?.[id]
  const item = db.items.get(id)
  if (!item || !recipe || recipe.tier >= parentTier) return false
  for (const part of recipe.parts) if (!payments(db, part, recipe.tier, steps)) return false
  const fee = recipe.parts.length > 0
  const cost = fee ? recipe.fee : item.cost
  if (cost) steps.push({ id, cost, fee })
  return true
}

function analyze(db, id) {
  if (db.recipes?.[id]?.tier !== 3) return
  const steps = []
  if (!payments(db, id, 4, steps)) return
  const total = steps.reduce((sum, step) => sum + step.cost, 0)
  if (!total || total !== db.items.get(id).cost) return
  const first = Math.min(...steps.filter((step) => !step.fee).map((step) => step.cost))
  const largest = Math.max(...steps.map((step) => step.cost))
  // Weight each payment by its share of total gold. A long stretch of saving
  // matters more than a short one, even when both builds start cheaply.
  const weighted = steps.reduce((sum, step) => sum + step.cost ** 2, 0) / total
  return { first, largest, total, steps, weighted }
}

const cache = new WeakMap()

export function purchaseCosts(db, id) {
  if (!cache.has(db)) cache.set(db, new Map())
  const costs = cache.get(db)
  if (!costs.has(id)) costs.set(id, analyze(db, id))
  return costs.get(id)
}

// Sort only the entries with a complete recipe. Keep reserved slots, missing
// data and exact ties stable. The input may be item IDs or slot indices.
export function affordableFirst(db, entries, itemId = (id) => id) {
  const choices = entries.map((entry) => ({ entry, cost: purchaseCosts(db, itemId(entry)) }))
  const ranked = choices.filter(({ cost }) => cost)
  ranked.sort(({ cost: a }, { cost: b }) => a.first - b.first || a.weighted - b.weighted || a.total - b.total)
  let next = 0
  return choices.map(({ entry, cost }) => (cost ? ranked[next++].entry : entry))
}
