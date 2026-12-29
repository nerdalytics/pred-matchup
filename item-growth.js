import { alternateFit } from './item-fit.js'
import { killBonuses } from './kills.js'
import { scoreboardMatch } from './lanes.js'
import { affordableFirst } from './purchase-costs.js'

// Compare opportunities to stack, not unlike units such as mana, XP and HP.
// An uncapped effect benefits from the entire ownership window. Overlord
// keeps gaining health beyond the one-time bonus at 100 stacks.
const growth = {
  malady: [Infinity, 'Damage a hero below 40% HP. Each Demise trigger adds 4 damage to later triggers.'],
  'manta-scythe': [
    Infinity,
    'Last-hit siege minions and camp leaders for +0.5 permanent physical power each.',
  ],
  soulbinder: [Infinity, 'Hit a hero with an ability from 1,450+ units for +1 magical power. Cooldown 8s.'],
  overlord: [Infinity, 'Earn 1 HP per stack and an extra 125 at 100. Keep stacking after 100.'],
  'azure-core': [100, 'Start with Alchemical Rod. Up to 100 ordinary kills for 400 mana.'],
  resolution: [100, 'Start with Soul Chalice. Up to 100 ordinary kills for 400 mana.'],
  'orb-of-growth': [Math.ceil(500 / 6), 'Earn 500 bonus XP, then return to base to evolve.'],
  'catalytic-drive': [20, 'Execute 20 units, then return to base to evolve.'],
  'luxforge-lantern': [15, 'Reach 30 power with 15 takedowns or ward kills.'],
  alternator: [15, 'Hit heroes with 15 alternate casts, then return to base to evolve.'],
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

export function growthNote(id) {
  if (id === 'alchemical-rod') return 'Carry up to 400 earned mana into Azure Core.'
  if (id === 'soul-chalice') return 'Carry up to 400 earned mana into Resolution.'
  return growth[id]?.[1]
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
  return growth[parent][0]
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
  const order = affordableFirst(db, timed, (i) => (growthNote(chosen[i]) ? undefined : chosen[i]))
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
  if (!growthNote(id)) return 0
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
