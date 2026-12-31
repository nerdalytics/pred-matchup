import { openingCharges } from './item-charges.js'
import { hellfireCount, hellfireFactor } from './akeron-scaling.js'
import { bonusHealth } from './item-helpers.js'
import { applyObjectives, hasPrimal } from './objectives.js'
import { blessingLifesteal, blessingPower, marrowRatio } from './fight-blessings.js'
import { buildStats } from './stats.js'
import { abilityCost, calculate, cooldownTiming, specialEffects } from './scaling.js'
import { roles } from './match-rules.js'
import { combatMatch, scoreboardMatch } from './lanes.js'
import { stanceSource } from './stance-timing.js'
import { fightRanks } from './skill-order.js'
import { attackMovement } from './combat-movement.js'

export { fightRanks }

const rotation = ['primary', 'alternative', 'secondary', 'ultimate']
const setupFirst = ['secondary', 'primary', 'alternative', 'ultimate']
const castOrder = {
  phase: ['alternative', 'ultimate', 'primary', 'secondary'],
  ikra: setupFirst,
  'iggy-scorch': setupFirst,
  revenant: setupFirst,
  'lt-belica': setupFirst,
  drongo: setupFirst,
  sparrow: setupFirst,
  argus: ['primary', 'secondary', 'ultimate', 'alternative'],
  gadget: ['alternative', 'primary', 'secondary', 'ultimate'],
  steel: ['primary', 'alternative', 'ultimate', 'secondary'],
  'the-fey': ['primary', 'alternative', 'ultimate', 'secondary'],
}
const at = (values, n) => values[Math.min(values.length, n) - 1] ?? 0

export function duelSeats(input, db) {
  const match = scoreboardMatch(db, input)
  const { ally, enemy } = match.fight
  const side = match.players
  const first = (start, role) =>
    side.findIndex(
      (p, i) => i >= start && i < start + 5 && p.hero && (!role || (i === 0 ? match.role : p.role) === role),
    )
  const selected = side[match.active]?.hero ? match.active : -1
  // In game either column can start a lane comparison. Explicit pairings
  // and a Draft selection keep their original meaning.
  if (match.laneOrder && ally < 0 && enemy < 0 && selected >= 5) {
    const opposite = first(0, side[selected].role)
    if (opposite >= 0) return [opposite, selected]
  }
  const left = ally >= 0 ? ally : selected >= 0 && selected < 5 ? selected : Math.max(0, first(0))
  const lane = left === 0 ? match.role : side[left].role
  const right =
    enemy >= 5
      ? enemy
      : selected >= 5
        ? selected
        : Math.max(5, first(5, lane) >= 5 ? first(5, lane) : first(5))
  return [left, right]
}

export function assumedLevel(match) {
  const picked = match.players.filter((p) => p.hero)
  return match.fight.peak ? 18 : Math.round(picked.reduce((n, p) => n + p.level, 0) / picked.length) || 1
}

// Assign unreported slots for this trial only. A recorded role always wins.
export function sampleTeams(db, input, rng) {
  const match = combatMatch(db, input)
  const taken = new Set([...match.bans, ...match.players.map((p) => p.hero)].filter(Boolean))
  const all = [...db.heroes.values()].filter((h) => !taken.has(h.id))
  const level = assumedLevel(match)
  const sides = [0, 5].map((start) => {
    const players = match.players.slice(start, start + 5)
    const used = new Set(players.map((p, i) => (i + start === 0 ? match.role : p.role)).filter(Boolean))
    const available = roles.filter((r) => !used.has(r))
    return players.map((p, i) => {
      if (p.hero) return match.fight.peak ? { ...p, level: 18 } : p
      const role =
        i + start === 0 ? match.role : p.role || available.splice(Math.floor(rng() * available.length), 1)[0]
      const pool = all.filter((h) => !taken.has(h.id))
      const fits = pool.filter((h) => h.roles.includes(role))
      const choices = fits.length ? fits : pool
      const hero = choices[Math.floor(rng() * choices.length)].id
      taken.add(hero)
      return { ...p, hero, role: role ?? '', level: match.fight.peak || p.level === 1 ? level : p.level }
    })
  })
  return sides.flat()
}

function variants(p, slot, rows) {
  const melee = p.conditions.melee
  if (p.hero === 'eden') {
    if (slot === 'secondary') return []
    if (slot === 'ultimate') return melee ? rows.slice(1) : rows.slice(0, 1)
    return rows.filter((r) => (melee ? r.label.startsWith('Melee') : r.label.startsWith('Ranged')))
  }
  if (p.hero === 'wukong')
    return rows.filter((r) => r.label.startsWith(p.conditions.spirit ? 'Spirit' : 'Body'))
  if (p.hero === 'akeron' && slot === 'secondary') return rows.filter((r) => r.label === 'Web shot')
  // Alternate states and mutually exclusive damage amounts are not extra hits.
  const excluded = [
    'Empowered mine',
    'Amplified burst',
    'Blade placed',
    'Fully charged',
    'Maximum charge',
    'Side arrow',
    'Heal per minion',
    'Execute threshold',
    'Empowered',
    'Empowered Cindara bonus',
    'Resurrection',
    'Spirit stance',
    'Extra when isolated',
    'Mark detonation',
  ]
  return rows.filter((r) => !excluded.includes(r.label))
}

function ability(p, slot, source, rows, build) {
  source = stanceSource(p.hero, slot, source, p.hero === 'eden' ? p.conditions.melee : p.conditions.spirit)
  const rank = p.ranks[slot]
  const change = build.effects.find(
    (r) => r.scope === slot && (r.cooldownBase || r.cooldownFlat || r.cooldownMultiplier),
  )
  const start =
    (at(change?.cooldownBase ?? source.cooldown, rank) + (change?.cooldownFlat ?? 0)) *
    (change?.cooldownMultiplier ?? 1)
  const cooldown = cooldownTiming(build.total, slot, start).value
  const { value: cost } = abilityCost(build, slot, at(source.cost, rank))
  const spell = variants(
    p,
    slot,
    rows.filter((r) => r.slot === slot && r.kind !== 'cooldown'),
  )
  const control = p.augment === 'tyrant-of-thorns' && slot === 'primary' ? undefined : source.control
  const active =
    (slot === 'primary' && ['boris', 'feng-mao', 'kallari', 'wukong'].includes(p.hero)) ||
    (slot === 'secondary' && ['gideon', 'kira', 'wraith', 'twinblast', 'dekker'].includes(p.hero)) ||
    (slot === 'ultimate' && ['zinx', 'mourn', 'revenant', 'yin', 'wraith', 'grux'].includes(p.hero)) ||
    control ||
    source.stun ||
    spell.some(
      (r) =>
        ['physical', 'magical', 'true', 'heal', 'shield'].includes(r.kind) ||
        r.label.toLowerCase().includes('attack speed'),
    ) ||
    (p.hero === 'sparrow' && slot === 'secondary') ||
    (p.hero === 'narbash' && slot === 'primary') ||
    (p.hero === 'aurora' && slot === 'primary') ||
    (['phase', 'grim-exe'].includes(p.hero) && slot === 'alternative')
  if (!rank || !active || (cooldown < 1 && p.hero !== 'eden')) return null
  // System Restore heals the wearer only after a block. It must not turn
  // Energy Shield into an ally heal or wait for an injured ally.
  const sustain =
    (p.hero === 'zinx' && slot === 'ultimate') ||
    (p.hero !== 'grim-exe' && spell.some((r) => r.kind === 'heal' || r.kind === 'shield'))
  const healOnly = sustain && !spell.some((r) => ['physical', 'true', 'magical'].includes(r.kind))
  return {
    slot,
    rank,
    sustain,
    healOnly,
    rows: spell,
    cooldown,
    cost,
    ...(p.hero === 'wukong' ? { spirit: !!p.conditions.spirit } : {}),
    type: source.type,
    control,
    stun: at(source.stun ?? [], rank),
    windup:
      p.hero === 'steel' && slot === 'ultimate'
        ? 1
        : p.hero === 'steel' && slot === 'primary'
          ? 0.375
          : p.hero === 'lt-belica' && slot === 'primary'
            ? 0.35
            : (source.windup ?? control?.delay ?? 0),
  }
}

export function attackReach(p, stats) {
  // Conflicting range sources for two melee heroes. Keep the estimates
  // consistent in combat and item ranking. See data/hero-stats.md.
  const range = stats.attackRange ?? { adele: 250, shinbi: 300 }[p.hero]
  const melee = p.hero === 'eden' ? !!p.conditions?.melee : range < 1000
  return { range, melee }
}

export function combatBuild(db, player, objectives, seat, minute = 0) {
  const p = { ...player, ranks: fightRanks(player) }
  // A fixed mark changes incoming damage and item hits too. Use the same
  // impact multiplier as a live mark, leaving the ability preview independent.
  const key = 'augment-feng-mao-imperial-duelist-active'
  const fixedDuel = p.augment === 'imperial-duelist' && !!p.conditions[key]
  const build = buildStats(db, fixedDuel ? { ...p, conditions: { ...p.conditions, [key]: 0 } } : p)
  if (objectives) applyObjectives(build, objectives, seat, minute)
  const stats = build.total
  const { range, melee } = attackReach(p, stats)
  if (p.hero === 'eden' && melee && p.ranks.secondary) stats.movementSpeed += 30
  if (p.hero === 'eden' && !melee && p.ranks.secondary) stats.physicalPower += 5 + 7 * (p.ranks.secondary - 1)
  return { p, build, stats, range, melee, fixedDuel }
}

export function profileFor(db, player, objectives, seat, minute = 0) {
  const { p, build, stats, range, melee, fixedDuel } = combatBuild(db, player, objectives, seat, minute)
  const rows = calculate(db, { ...p, targetMax: 0 }, build, p.ranks)
  // Readiness and follow-ups are checked again every tick in fight.js.
  const order = castOrder[p.hero] ?? rotation
  const spells = order.map((slot) => ability(p, slot, db.combat[p.hero][slot], rows, build)).filter(Boolean)
  const basics = rows.filter((r) => r.slot === 'basic')
  const passive = rows.find((r) => r.slot === 'passive')
  const extra = specialEffects(build).reduce((sum, r) => sum + (r.amount ?? 0), 0)
  const profile = {
    p,
    fixedDuel,
    fixedSpeed: ['sniper-shells', 'combo-crunch', 'red-mist'].includes(p.augment)
      ? build.effects.find((r) => r.stat === 'attackSpeed' && r.multiplierPerStack)?.multiplier
      : undefined,
    formulas: rows,
    finishedItems: p.items.filter((id) => db.items?.get(id)?.tier === 'complete').length,
    primal: !!objectives && hasPrimal(objectives, seat),
    build,
    base: build.base,
    stats,
    spells,
    basics,
    passive,
    song:
      p.hero === 'narbash' && p.ranks.secondary
        ? rows.find((r) => r.slot === 'secondary' && r.label === 'Regeneration')
        : undefined,
    assault:
      p.hero === 'grim-exe' && p.ranks.secondary ? rows.find((r) => r.slot === 'secondary') : undefined,
    starfire:
      p.hero === 'skylar' && p.ranks.alternative
        ? rows.find((r) => r.label === 'Starfire on-hit')
        : undefined,
    extra,
    melee,
    attackMovement: attackMovement(db, p, melee),
    detonation: rows.find((r) => r.label === 'Mark detonation'),
    range: melee ? Math.min(range, 375) : range,
  }
  for (const item of p.items) {
    const pool = openingCharges[item]
    if (pool) profile[pool.id] = p.conditions[pool.id] ?? pool.max
  }
  if (p.hero === 'rampage' && p.ranks.secondary) {
    profile.rumblePower = rows.find((row) => row.label === 'Power from health')
    profile.heroPower = profile.rumblePower.value
  }
  if (p.hero === 'eden' && p.ranks.secondary && p.conditions.melee == null)
    profile.edenOther = profileFor(
      db,
      { ...player, conditions: { ...player.conditions, melee: 1 } },
      objectives,
      seat,
      minute,
    )
  if (p.hero === 'wukong' && p.conditions.spirit == null) {
    const spirit = { ...p, conditions: { ...p.conditions, spirit: 1 } }
    profile.wukongOther = order
      .map((slot) => ability(spirit, slot, db.combat[p.hero][slot], rows, build))
      .filter(Boolean)
  }
  return profile
}

// Re-evaluate the health inputs of the same formula on every hit.
// Candidate rotations pass no actor to keep the attacker's static inputs.
export function hitValue(row, a, b) {
  let amount = row.raw
  for (const term of row.terms) {
    if (!a && !term.field.startsWith('target')) continue
    let val
    switch (term.field) {
      case 'health':
        val = a.max
        break
      case 'bonusHealth':
        val = bonusHealth(a)
        break
      case 'missingHealth':
        val = a.max - a.hp
        break
      case 'targetHealth':
        val = b.max
        break
      case 'targetCurrentHealth':
        val = b.hp
        break
      case 'targetMissingHealth':
        val = b.max - b.hp
        break
      case 'power':
      case 'bonusPower':
        val =
          term.input +
          blessingPower(a, 'physical') +
          a.stats.physicalPower * ((a.buff.power ?? 0) + (a.linkPower ?? 0))
        val += a.heroPower ?? 0
        val += (a.ortusPower ?? 0) + (a.itemPower ?? 0) + (a.mosh ?? 0) + (a.anthem ?? 0)
        break
      case 'magicalPower':
        val =
          term.input +
          (a.heroMagic ?? 0) +
          (a.obeliskPower ?? 0) +
          (a.itemMagic ?? 0) +
          blessingPower(a, 'magical') +
          (a.stats.magicalPower ?? 0) * (a.linkPower ?? 0)
        break
      case 'bonusAttackSpeed':
        val = term.input + (a.flux?.speed ?? 0)
        break
      default:
        continue
    }
    amount += ((val - term.input) * term.rate) / 100
  }
  return Math.max(0, amount * row.factor)
}

// An ordinary LUNARI attack has one combined base and two scaled on-hit contacts.
export const lunariOnHit = 0.55

export function basicHit(a, b) {
  const { p, basics, shots } = a
  if (p.hero === 'eden')
    return hitValue(
      basics[p.conditions.melee ? ((shots - (a.edenMeleeStart ?? 0)) % 5 === 0 ? 2 : 1) : 0],
      a,
      b,
    )
  if (p.hero === 'steel') return hitValue(basics[shots % 2 === 0 ? 1 : 0], a, b)
  const value = hitValue(basics[0], a, b)
  if (p.hero === 'twinblast') return value * 2
  if (p.hero === 'lt-belica') return value * 3
  return value
}

// Per-hit formulas need their full cast count for the build comparison.
// The timed abilities use the same counts, with individual rolls in combat.
export function hitsPerCast(a, spell, row = spell) {
  if (a.p.hero === 'kaelen' && spell.slot === 'primary') {
    const hunt = a.p.augment === 'relentless-hunt'
    return 14 + (hunt ? Math.min(10, Math.floor(a.stats.attackSpeed / 20)) : 0)
  }
  if (a.p.hero === 'scarlett' && spell.slot === 'alternative') return 3
  if (spell.slot === 'ultimate') {
    if (a.p.hero === 'sparrow') return 10 + 2 * spell.rank + (a.p.augment === 'inner-fury' ? 2 : 0)
    if (a.p.hero === 'eden' && !a.melee) return 4
    if (a.p.hero === 'argus') return 2 + spell.rank
    if (a.p.hero === 'twinblast') return 30 + Math.floor(0.1 * a.stats.attackSpeed)
    if (row.label === 'Each of eight hits') return 8
  }
  if (row.label === 'Spin per hit') return 2
  if (a.p.hero === 'eden' && row.label === 'Melee spin') return 4
  if (a.p.hero === 'argus' && spell.slot === 'secondary') return 4
  return 1
}

// Components of one cast that can all hit the same target. Other rows
// compete so an estimate cannot combine mutually exclusive outcomes.
export function combinedCast(p, slot) {
  if (slot === 'primary') return ['adele', 'bayle', 'eden'].includes(p.hero)
  if (slot === 'secondary') return p.hero === 'zinx'
  return slot === 'ultimate' && ['akeron', 'bayle', 'eden'].includes(p.hero)
}

// Quick comparisons assume a single target in reach, all contacts landing,
// and no prior combo state. Timed fights resolve each handler separately.
export function castWeight(a, row) {
  const { hero, augment } = a.p
  const { slot, label } = row
  if (hero === 'akeron') {
    // At 200 units Maw gets its close bonus and one pull reaches a bite.
    // Roar instead pushes 90 per hit until the target leaves 550 range.
    if (label === 'Leap') return 0
    if (label === 'Cone') return 1.35
    if (slot === 'ultimate' && augment === 'roar-of-torment') return label === 'Pull per 0.25s' ? 4 * 3.75 : 0
    if (label === 'Fireball') {
      const count = hellfireCount(a.formulas.find((r) => r.label === 'Fireball count').value)
      let total = 0
      for (let n = 0; n < count; n++) total += hellfireFactor(n)
      return total
    }
  }
  if (!row.damage && row.kind !== 'true') return 1
  if (hero === 'eden' && slot !== 'basic') {
    if (a.melee !== label.startsWith('Melee')) return 0
  }
  if (hero === 'adele' && label === 'Vine per 0.5s') return 9
  if (hero === 'bayle' && slot === 'primary') return label === 'Each slash' ? 3 : 6
  if (hero === 'boris' && label === 'Each hit') return 2
  if (hero === 'drongo' && label === 'Each pass') return 2
  if (hero === 'feng-mao' && slot === 'secondary') return label === 'Each swing' ? 2 : 0
  if (hero === 'serath' && label === 'First hit') return 1 + 4 * 0.3
  if (hero === 'shinbi' && label === 'Each wolf') return 3
  if (hero === 'terra' && slot === 'primary') return label === 'Axe strike' ? 2 : 0
  if (hero === 'valmont' && label === 'Per blade') return 5
  return hitsPerCast(a, row)
}

// Fraction of damage that can heal the attacker, before healing modifiers
// and the cap at missing health. Item-specific triggers are handled separately.
export function drainRatio(a, kind, slot, t) {
  const life =
    slot === 'basic' ||
    (a.p.hero === 'kira' && (slot === 'ultimate' || slot === 'alternative')) ||
    (a.p.hero === 'scarlett' && slot === 'alternative')
  const vamp =
    (a.stats.omnivamp ?? 0) +
    (a.howl?.until > t ? a.howl.vamp : 0) +
    (a.shellsUntil > t ? 1.5 * a.shells : 0) +
    (a.buff.omnivamp ?? 0) +
    (life ? blessingLifesteal(a, t) : 0) +
    (kind === 'magical' ? (a.stats.magicalLifesteal ?? 0) + (a.buff.magicalLifesteal ?? 0) : 0)
  const eden = a.p.hero === 'eden' && a.melee && a.p.ranks.secondary ? 0.02 + 0.04 * a.p.ranks.secondary : 0
  return vamp / 100 + marrowRatio(a, slot, t) + eden
}
