import { killBonuses } from './kills.js'

// Each component and its finished purchase share one pool even if the player
// manually entered both. Progress starts with the longest ownership window.
const manaPools = {
  'alchemical-rod': 'font',
  'azure-core': 'font',
  'soul-chalice': 'potent',
  resolution: 'potent',
}

// Match-level observations constrain the estimates for these items. Direct
// reports about the item itself still win over every match-level estimate.
const fromFarm = new Set(['manta-scythe', 'overlord', 'orb-of-growth', 'catalytic-drive'])
const fromTakedowns = new Set(['malady', 'luxforge-lantern', 'overlord', 'orb-of-growth'])

// Use a representative mid-rank cooldown. Applying the full build's haste
// retrospectively would let a late purchase improve earlier spell frequency.
function castsPerMinute(db, p, slot) {
  const rows = db.scaling?.[p.hero]?.[slot]
  const cooldown = db.combat?.[p.hero]?.[slot]?.cooldown
  if (!cooldown?.length || !rows?.some((row) => ['physical', 'magical', 'true'].includes(row.kind))) return 0
  const rank = p.ranks?.[slot] ?? Math.ceil(cooldown.length / 2)
  if (!rank) return 0
  const seconds = cooldown[Math.min(cooldown.length, rank) - 1]
  return seconds > 0 ? 60 / seconds : 0
}

function farseerPerMinute(db, p, factor) {
  const poke = db.heroes.get(p.hero)?.tags.includes('poke')
  if (!poke && !(db.heroStats?.[p.hero]?.base.attackRange >= 1450)) return 0
  const casts = ['primary', 'secondary', 'alternative', 'ultimate'].reduce(
    (sum, slot) => sum + castsPerMinute(db, p, slot),
    0,
  )
  return Math.min(casts, 60 / 8, (poke ? 1 : 0.5) * factor)
}

// Only the search's scratch player is changed. Each recorded item group is
// authoritative as a whole. An omitted sibling of an entered counter means
// zero, so 99 ordinary kills cannot acquire a fabricated camp leader.
export function projectItems(db, p, timeline, record) {
  const { slots, observed, factor } = timeline
  const c = p.conditions
  for (const [slot, id] of p.items.entries()) {
    if (!id) continue
    const minutes = slots[slot].minutes
    const pool = manaPools[id]
    if (
      pool &&
      p.items.some(
        (other, i) =>
          manaPools[other] === pool &&
          (slots[i].minutes > minutes || (slots[i].minutes === minutes && i < slot)),
      )
    )
      continue
    const events = (kind) => timeline.events(kind, minutes)
    const ordinary = () => events('units') + events('siege')
    const project = (values, override) => {
      if ((override && observed.has(override)) || Object.keys(values).some((key) => observed.has(key)))
        return 'recorded'
      Object.assign(c, values)
      if (observed.has('unitKills') && (pool || fromFarm.has(id))) {
        // A Support's overall count contributes nothing to Harvest.
        if (id === 'manta-scythe' && p.role === 'Support') return 'estimated'
        return 'mixed'
      }
      if (observed.has('takedowns') && (pool || fromTakedowns.has(id))) return 'mixed'
      return 'estimated'
    }
    // A final shop visit is assumed after crossing a threshold. The proposed
    // shopping list still contains the base purchase and its original price.
    const evolve = (next, value, threshold, unit, source) => {
      const reached = value >= threshold
      if (reached) p.items[slot] = next
      const result = reached ? ` → ${db.items.get(next).name}` : ''
      record(id, `${Math.min(value, threshold)}/${threshold} ${unit}${result}`, source)
    }

    if (pool) {
      if (
        !db.heroStats?.[p.hero]?.base.mana &&
        p.hero !== 'scarlett' &&
        !observed.has(`${pool}Units`) &&
        !observed.has(`${pool}Leaders`)
      )
        continue
      const source = project({
        [`${pool}Units`]: ordinary() + events('kills'),
        [`${pool}Leaders`]: events('leaders'),
      })
      const b = killBonuses(p)
      const gained = pool === 'font' ? b.magic : b.physical
      record(id, `${gained}/400 mana`, source)
    } else if (id === 'manta-scythe') {
      const source = project({ mantaSiege: events('siege'), mantaLeaders: events('leaders') })
      const power = killBonuses(p).harvest
      record(id, `${power * 2} stacks · +${power} physical power`, source)
    } else if (id === 'overlord') {
      const source = project(
        { devourerUnits: ordinary(), devourerLeaders: events('leaders'), devourerHeroes: events('kills') },
        'overlord',
      )
      const { stacks, health } = killBonuses(p)
      record(id, `${stacks} stacks · +${health} HP`, source)
    } else if (id === 'luxforge-lantern') {
      const source = project({ lanternWards: events('wards'), lanternTakedowns: events('takedowns') })
      record(id, `+${killBonuses(p).lumos}/30 physical power`, source)
    } else if (id === 'soulbinder') {
      const source = project({ farseer: Math.floor(minutes * farseerPerMinute(db, p, factor)) })
      record(id, `+${c.farseer} magical power`, source)
    } else if (id === 'malady') {
      const takedowns = events('takedowns')
      const opportunities = Math.floor(takedowns / 2 + (minutes * factor) / 6)
      const source = project({ demise: Math.min(opportunities, Math.ceil((minutes * 60) / 45) + takedowns) })
      record(id, `${c.demise} stacks · +${4 * c.demise} Demise damage`, source)
    } else if (id === 'orb-of-growth') {
      const source = project({
        growthUnits: ordinary(),
        growthLeaders: events('leaders'),
        growthTakedowns: events('takedowns'),
      })
      const xp = 6 * (c.growthUnits ?? 0) + 15 * (c.growthLeaders ?? 0) + 50 * (c.growthTakedowns ?? 0)
      evolve('orb-of-enlightenment', xp, 500, 'XP', source)
    } else if (id === 'catalytic-drive') {
      const uses = Math.floor(minutes * Math.min(60 / 15, 2 * factor))
      const source = project({ driveExecutions: Math.min(20, ordinary(), uses) })
      evolve('cybernetic-drive', c.driveExecutions, 20, 'executions', source)
    } else if (id === 'alternator') {
      const casts = minutes * castsPerMinute(db, p, 'alternative')
      const source = project({ alternatorHits: Math.min(15, Math.floor(casts * Math.min(1, 0.2 * factor))) })
      evolve('alternata', c.alternatorHits, 15, 'casts', source)
    }
  }
}
