import { alternateFit } from './item-fit.js'
import { killBonuses } from './kills.js'
import { scoreboardMatch } from './lanes.js'
import { affordableFirst } from './purchase-costs.js'

// Compare opportunities to stack, not unlike units such as mana, XP and HP.
// An uncapped effect benefits from the entire ownership window. Overlord
// keeps gaining health beyond the one-time bonus at 100 stacks.
const growth = {
  malady: Infinity,
  'manta-scythe': Infinity,
  soulbinder: Infinity,
  overlord: Infinity,
  'azure-core': 100,
  resolution: 100,
  'orb-of-growth': Math.ceil(500 / 6),
  'catalytic-drive': 20,
  'luxforge-lantern': 15,
  alternator: 15,
}
const upgrades = { 'alchemical-rod': 'azure-core', 'soul-chalice': 'resolution' }
export const planningMinutes = 30

// Only actual finished purchases signal that a support is shopping for
// the last item. A proposed sixth slot can still be a minute-zero plan.
export function deferManta(db, buyer, role = buyer.role) {
  if (role !== 'Support') return false
  const confirmed = buyer.items.filter(
    (id, i) => db.items.get(id)?.tier === 'complete' && buyer.planned?.[i] !== id,
  )
  return confirmed.length < 5
}

// An old plan can predate a role change. Never invalidate a confirmed purchase.
export function staleMantaSlot(db, buyer, role) {
  const slot = buyer.items.indexOf('manta-scythe')
  return slot >= 0 && buyer.planned?.[slot] === 'manta-scythe' && deferManta(db, buyer, role) ? slot : -1
}

export function isGrowthItem(id) {
  return Object.hasOwn(growth, id) || Object.hasOwn(upgrades, id)
}

// Keep the relative order of stacking purchases chosen by the planner.
export function growthFirst(items) {
  return items.toSorted((a, b) => Number(isGrowthItem(b)) - Number(isGrowthItem(a)))
}

function events(db, p, id) {
  const parent = upgrades[id] ?? id
  if (!growth[parent]) return 0
  if (parent === 'azure-core' || parent === 'resolution') {
    // Scarlett converts item mana to power even though she has no mana bar.
    if (!db.heroStats?.[p.hero]?.base.mana && p.hero !== 'scarlett') return 0
    // Upgrading does not start a second counter or earn the same priority again.
    if (p.items.some((owned) => (upgrades[owned] ?? owned) === parent)) return 0
  }
  return growth[parent]
}

// Planning weights never change the displayed stats or award future stacks.
// The fit lists have different score scales, so return a shared 0–1 fraction.
export function earlyPurchases(db, p, minute = 0) {
  const hero = db.heroes.get(p.hero)
  const bought = p.items.filter((id) => db.items.get(id)?.tier === 'complete').length
  const remaining = (1 - minute / planningMinutes) * Math.max(0, 1 - bought / 3)
  if (!hero || remaining <= 0) return () => 0
  const { build, tags } = hero
  return (entry) => {
    const id = entry.id
    const count = events(db, p, id)
    if (!count || p.items.includes(id)) return 0
    const poke = tags.includes('poke')
    const burst = tags.includes('burst') && tags.includes('physical')
    const physical = build === 'marksman' || build === 'fighter' || build === 'assassin'
    const caster = build === 'mage' || (p.role === 'Midlane' && tags.includes('magical'))
    if (p.role === 'Support' && !['soulbinder', 'luxforge-lantern'].includes(id)) return 0
    if (id === 'soulbinder') return caster && poke ? remaining : 0
    if (id === 'malady') return burst || build === 'assassin' ? remaining : 0
    if (id === 'manta-scythe')
      return physical && (entry.builds.includes(build) || p.role === 'Jungle') ? remaining : 0
    if (id === 'alternator') {
      const synergy = physical && alternateFit(db, p, id)
      return synergy ? remaining * (0.5 + 0.003 * count) * synergy.priority : 0
    }
    if (!entry.builds.includes(build) && !(caster && entry.builds.includes('mage'))) return 0
    return remaining * (count === Infinity ? 1 : 0.5 + 0.003 * count)
  }
}

// Keep purchases already in the match fixed. The search sometimes tests a
// specific growth order. In that case only order the ordinary purchases.
export function purchaseOrder(db, match, seat, plan, keepGrowth = false) {
  const saved = scoreboardMatch(db, match).players[seat]
  const chosen = plan.player.items
  const slots = chosen.flatMap((id, i) => (id && !saved.items[i] ? [i] : []))
  if (slots.length < 2) return plan
  let timed = slots
  if (!keepGrowth) {
    const buyer = seat === 0 ? { ...saved, role: match.role } : saved
    const early = earlyPurchases(db, { ...buyer, augment: plan.player.augment }, match.fight.minute)
    const counts = chosen.map((id) => (id && early(db.items.get(id)) ? events(db, buyer, id) : 0))
    timed = slots.toSorted((a, b) => (counts[a] === counts[b] ? 0 : counts[b] - counts[a]))
  }
  const order = affordableFirst(db, timed, (i) => (isGrowthItem(chosen[i]) ? undefined : chosen[i]))
  if (order.every((key, i) => key === slots[i])) return plan
  const items = plan.player.items.slice()
  const reasons = { ...plan.reasons }
  for (const [i, slot] of slots.entries()) {
    items[slot] = plan.player.items[order[i]]
    reasons[slot] = plan.reasons[order[i]]
  }
  return { ...plan, player: { ...plan.player, items }, reasons }
}

function invested(p, id) {
  const c = p.conditions ?? {}
  if (id === 'alternator') return c.alternatorHits
  if (id === 'catalytic-drive') return c.driveExecutions
  if (id === 'malady') return c.demise
  if (id === 'soulbinder') return c.farseer
  if (id === 'orb-of-growth') return c.growthUnits || c.growthLeaders || c.growthTakedowns
  if (!isGrowthItem(id)) return 0
  const b = killBonuses(p)
  return {
    overlord: b.stacks,
    'manta-scythe': b.harvest,
    'luxforge-lantern': b.lumos,
    'azure-core': b.magic,
    resolution: b.physical,
  }[upgrades[id] ?? id]
}

// A mana component and its finished item share a single stack pool.
export function losesProgress(p, slot, replacement) {
  const id = p.items[slot]
  if (!invested(p, id)) return false
  const pool = upgrades[id] ?? id
  return !p.items.some((owned, i) => {
    const next = i === slot ? replacement : owned
    return (upgrades[next] ?? next) === pool
  })
}
