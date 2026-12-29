import { planningMinutes } from './item-growth.js'

// Scenario assumptions, not measured population averages. Rates are per
// minute. River is part of leaders, and kills are part of takedowns.
const rates = {
  Offlane: { units: 6.4, siege: 0.45, leaders: 0.3, river: 0.04, kills: 0.17, takedowns: 0.36, wards: 0.09 },
  Jungle: { units: 3, siege: 0.08, leaders: 1.55, river: 0.16, kills: 0.24, takedowns: 0.52, wards: 0.18 },
  Midlane: { units: 6.6, siege: 0.42, leaders: 0.36, river: 0.22, kills: 0.21, takedowns: 0.45, wards: 0.1 },
  Carry: { units: 7.3, siege: 0.48, leaders: 0.28, river: 0.04, kills: 0.24, takedowns: 0.45, wards: 0.08 },
  // Leave lane and jungle last hits to teammates unless the player records them.
  Support: { units: 0, siege: 0, leaders: 0, river: 0, kills: 0.08, takedowns: 0.55, wards: 0.3 },
}

export const scenarioFactors = [0.6, 1, 1.4]
export const endMinute = (minute) => Math.max(planningMinutes, minute)

function opportunities(role, factor, duration, observed) {
  const rate = rates[role] ?? rates.Midlane
  const total = Object.fromEntries(
    Object.entries(rate).map(([k, n]) => [k, Math.floor(n * factor * duration)]),
  )
  if (observed.takedowns != null) {
    total.takedowns = observed.takedowns
    total.kills = Math.round((total.takedowns * rate.kills) / rate.takedowns)
  }
  // An explicit overall count constrains the mix. It never adds to the
  // forecast. Individual item counters are handled first in project-items.
  if (observed.unitKills != null) {
    const n = observed.unitKills
    const sum = rate.units + rate.siege + rate.leaders + rate.kills
    // With no expected farm, the role proportions alone would classify
    // every reported kill as a hero. Keep the hero estimate and assign
    // the remainder to ordinary units. Only specific counts prove Harvest.
    total.kills =
      role === 'Support'
        ? Math.min(n, total.kills)
        : Math.min(total.takedowns, Math.round((n * rate.kills) / sum))
    total.siege = Math.floor((n * rate.siege) / sum)
    total.leaders = Math.floor((n * rate.leaders) / sum)
    total.units = n - total.siege - total.leaders - total.kills
  }
  total.river = observed.riverBuffs ?? Math.min(total.leaders, total.river)
  return (kind, minutes = duration) => Math.floor(total[kind] * Math.max(0, Math.min(1, minutes / duration)))
}

const components = { 'azure-core': 'alchemical-rod', resolution: 'soul-chalice' }
const incomePerMinute = (factor) => 600 * (1 + (factor - 1) * 0.35)

// Mid-match snapshots follow the planned order without borrowing future gold.
// The mana components are the purchases that begin stacking before completion.
export function purchasesAt(db, items, duration, factor = 1) {
  let gold = duration * incomePerMinute(factor)
  return items.map((id) => {
    const cost = db.items.get(id)?.cost ?? 0
    if (cost <= gold) {
      gold -= cost
      return id
    }
    const part = components[id]
    const affordable = db.items.get(part)?.cost <= gold
    gold = 0
    return affordable ? part : ''
  })
}

// Assume one completed build by the horizon. Existing gear comes first,
// even if an earlier slot was left open. An observed inventory at minute M
// must have been bought by M. New items only stack after that checkpoint.
export function timelineFor(db, p, saved, minute, factor, duration = endMinute(minute)) {
  const income = incomePerMinute(factor)
  const slots = []
  const cost = (id) => db.items.get(id)?.cost ?? 0
  const price = (id) => cost(db.items.get(id)?.evolvesFrom ?? id)
  let clock = 0
  const acquired = (i) => saved.items[i] && saved.items[i] === p.items[i] && !saved.planned?.[i]
  const indices = p.items.map((_, i) => i)
  const bought = indices.filter(acquired)
  const pending = indices.filter((i) => !acquired(i))
  const paid = bought.reduce((sum, i) => sum + price(saved.items[i]), 0)
  function purchase(i, pace) {
    const id = p.items[i]
    const full = price(id)
    // Font can start stacking on a component before the finished purchase.
    const start = Math.min(duration, clock + (cost(components[id]) || full) / pace)
    clock = Math.min(duration, clock + full / pace)
    slots[i] = { start, minutes: duration - start, complete: clock }
  }
  const pace = minute ? Math.max(income, paid / minute) : income
  for (const i of bought) purchase(i, pace)
  if (bought.length) clock = Math.max(clock, minute)
  for (const i of pending) purchase(i, income)
  return {
    duration,
    factor,
    slots,
    gold: Math.max(
      Math.round(income * duration),
      p.items.reduce((sum, id) => sum + price(id), 0),
    ),
    observed: new Set(Object.keys(p.conditions)),
    events: opportunities(p.role, factor, duration, p.conditions),
  }
}
