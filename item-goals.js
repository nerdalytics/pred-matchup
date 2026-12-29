import { basicMagicOnHit, burnShare, terminalBonus } from './basic-on-hit.js'
import {
  blessingAid,
  blessingArmor,
  blessingFactor,
  blessingPenetration,
  blessingRegen,
} from './fight-blessings.js'
import {
  alternataRefund,
  energizedRefund,
  mercyRefund,
  timewarpPeriod,
  timewarpSeconds,
  volcanicaRefund,
} from './cooldowns.js'
import { abilityCritEffect, basicSequence, critChance, critMultiplier, plasmaDuration } from './critical.js'
import { libellusSeconds } from './faith.js'
import { edenOnHit } from './eden.js'
import { xyrisFactor } from './kills.js'
import {
  basicHit,
  castWeight,
  combinedCast,
  drainRatio,
  hitValue,
  lunariOnHit,
  profileFor,
} from './fight-profile.js'
import { grimSequence, pulsefireCount } from './grim-estimates.js'
import {
  basicItemBonus,
  repeatableHits,
  solarDamage,
  solarCooldown,
  ashRefund,
  kindle,
  corrodeDuration,
  magnifyDuration,
  megacosmDamage,
  noxiaMark,
} from './fight-items.js'
import { itemArmor, itemHealing, itemImpact } from './item-stats-combat.js'
import { thresholdShield } from './item-events.js'
import { combatMatch, scoreboardMatch } from './lanes.js'
import { prune } from './loadout.js'
import { player as newPlayer } from './match.js'
import { replaced } from './stats.js'
import { effectiveArmor } from './targets.js'
import { supportValue } from './support-goal.js'
import { utilityValue } from './utility-goal.js'

export const goalLabels = {
  overpower: 'Overpower enemy',
  burst: 'Burst damage',
  sustain: 'Sustain',
  defend: 'Survive burst',
  // Published match links already use 'tank' for Anti-tank.
  tank: 'Anti-tank',
  frontline: 'Tank',
  support: 'Support',
  utility: 'Utility',
}

function opponents(db, match, seat, order) {
  const tank = order === 'tank'
  const { players, fight } = match
  const p = players[seat]
  const role = (i) => (i === 0 ? match.role : players[i].role)
  const side = Math.floor(seat / 5)
  const foes = players.flatMap((other, i) =>
    Math.floor(i / 5) !== side && db.combat?.[other.hero] ? [i] : [],
  )
  if (['frontline', 'support', 'utility'].includes(order)) return foes
  const group = fight.group
  const focus = group?.seats.includes(seat) ? group.plans[seat]?.target : undefined
  const duel = group ? undefined : seat < 5 ? fight.enemy : fight.ally
  const target = [
    focus,
    duel,
    foes.find((i) => players[i].hero === p.opponent),
    tank ? undefined : foes.find((i) => role(seat) && role(i) === role(seat)),
  ].find((i) => foes.includes(i))
  if (target != null) return [target]
  return tank && p.opponent === 'manual' ? [] : foes
}

// Use the same mixed incoming damage as the defensive comparison. Select
// one complete opponent once so changing items cannot move the goalposts.
function mixedDamage({ physicalArmor, magicalArmor }) {
  return 50 / (100 + physicalArmor) + 50 / (100 + magicalArmor)
}

function tankTarget(db, p, targets) {
  if (targets.length) {
    const durability = ({ stats }) => stats.health / mixedDamage(stats)
    const target = targets.reduce((a, b) => (durability(b) > durability(a) ? b : a))
    return { target, name: db.heroes.get(target.p.hero).name }
  }
  const steel = newPlayer('steel')
  // With no opposing picks the HP field is editable even without switching
  // the target selector to Custom HP.
  if (p.opponent === 'manual' || p.targetMax !== steel.targetMax)
    return { target: neutralTarget(p), name: 'custom target' }
  steel.level = 18
  steel.items = ['stonewall', 'raiment-of-renewal', 'void-helm', 'unbroken-will', 'fire-blossom', 'overlord']
  return { target: profileFor(db, steel), name: 'example tank (Steel)', example: true }
}

// Shortlist estimates use the same trained spells and conversions as a fight.
// Never advance time, consume a shield, or spend a charge on a shared profile.
function actor(profile, x) {
  const { p, stats } = profile
  return {
    ...profile,
    max: stats.health,
    hp: (stats.health * p.hp) / 100,
    mana: stats.mana ?? 0,
    x,
    buff: {},
    shields: [],
    shots: 1,
    itemFactor: p.eternal === 'demiurge' ? 1.1 : 1,
  }
}

function shieldPool(actor) {
  return actor.p.items.reduce((sum, id) => sum + (thresholdShield[id]?.(actor) ?? 0), 0)
}

function averageBasic(a, b) {
  // Steel alternates light and heavy attacks. Eden finishes a five-hit chain.
  const length = a.p.hero === 'steel' ? 2 : a.p.hero === 'eden' && a.melee ? 5 : 1
  let sum = 0
  for (let shot = 1; shot <= length; shot++) {
    a.shots = shot
    sum += basicHit(a, b)
  }
  return sum / length
}

// The shortlist assumes one basic between damaging casts. In a timed fight
// Kwang can combine stacks, and a stored tome may expire before the next hit.
function castFollowUp(a) {
  if (a.p.hero === 'kwang') return { row: a.passive, refund: energizedRefund(a.p) }
  if (a.p.augment === 'libellus') {
    const row = a.basics.find((r) => r.label === 'Small tome')
    if (row) return { row, refund: libellusSeconds }
  }
}

function averageOnHit(a) {
  if (a.p.hero === 'twinblast') return lunariOnHit
  return a.p.hero === 'eden' ? (4 * edenOnHit(a) + edenOnHit({ ...a, shots: 5 })) / 5 : 1
}

// Each hit removes a fraction of the remaining wait. For fractional
// reductions k and flat reductions f per second, dR/dt = -(1 + f) - kR.
function cooldownEstimate(a, seconds, followUp, attackRate) {
  const has = (id) => a.p.items.includes(id)
  const ash = has('ashbringer') ? ashRefund(basicSequence(a, seconds * attackRate, seconds).rate) : 0
  const basics = ash * averageOnHit(a) * attackRate
  const reboot =
    a.p.augment === 'reboot-exe' ? (0.25 * pulsefireCount(attackRate * seconds, seconds)) / seconds : 0
  const pulse = has('timewarp')
    ? (Math.floor((seconds - 0.001) / timewarpPeriod) * timewarpSeconds) / seconds
    : 0
  let followUpRate = 0
  if (followUp) {
    for (const spell of a.spells)
      if (spell.cooldown >= 1 && spell.rows.some((row) => row.damage)) followUpRate += 1 / spell.cooldown
    followUpRate = Math.min(followUpRate, attackRate) * followUp.refund
  }
  const otherCasts = has('volcanica') || has('alternata') ? a.spells.filter((s) => s.cooldown >= 1) : []
  const mercy = a.p.hero === 'kira' && a.spells.find((s) => s.slot === 'alternative')
  const refund = mercy ? mercyRefund(a.p, mercy.slot) : 0
  function interval(spell, mercyRate) {
    const { slot, cooldown } = spell
    if (cooldown < 1) return cooldown
    if (slot === 'ultimate') return cooldown / (1 + refund * mercyRate)
    let flat = pulse + followUpRate + refund * mercyRate
    let fraction = basics + ash * mercyRate + reboot
    for (const other of otherCasts) {
      if (other.slot === slot) continue
      const castsPerSecond = other === mercy ? mercyRate : 1 / other.cooldown
      if (has('volcanica')) flat += volcanicaRefund(a.p.hero, other.slot) * castsPerSecond
      if (has('alternata') && other.slot === 'alternative') fraction += alternataRefund * castsPerSecond
    }
    // Mercy deals damage before its on-hit effects. Apply the flat refund
    // first, then take Ashbringer's share of the remaining wait.
    const wait = (spell === mercy ? (cooldown - refund) * (1 - ash) : cooldown) / (1 + flat)
    return fraction ? Math.log1p(fraction * wait) / fraction : wait
  }
  // Only other timers see Mercy as a stream of hits. Its own timer has
  // already received both refunds on the cast that started it.
  const mercyInterval = mercy ? interval(mercy, 0) : Infinity
  return (spell) => (spell === mercy ? mercyInterval : interval(spell, 1 / mercyInterval))
}

// Mean number of stacks before a hit, assuming evenly spaced hits. The
// first hit earns no reduction. A long enough gap loses the stack.
function priorStacks(hits, seconds, cap, duration) {
  if (hits <= 1 || seconds / hits >= duration) return 0
  return hits <= cap + 1 ? (hits - 1) / 2 : cap - (cap * (cap + 1)) / (2 * hits)
}

function shredEstimate(p, shots, casts, seconds) {
  const physical = p.items.some((id) => ['basilisk', 'viper', 'ruthless-broadsword'].includes(id))
  const magical = p.items.includes('magnify')
  if (!physical && !magical) return p
  const conditions = { ...p.conditions }
  if (physical && !conditions.corrode)
    conditions.corrode = priorStacks(shots + casts, seconds, 6, corrodeDuration)
  if (magical && !conditions.magnify) conditions.magnify = priorStacks(casts, seconds, 5, magnifyDuration)
  return { ...p, conditions }
}

// Only these three item effects need individual contact times. Use a
// single contact per damaging cast and space basics across the window.
// All timers and stacks live on throwaway actors, never the saved profile.
function pressureItems(a, b, attacks, shots, seconds, hit) {
  const infernum = a.p.items.includes('infernum')
  const noxia = a.p.items.includes('noxia')
  const megacosm = a.p.items.includes('megacosm')
  if (!infernum && !noxia && !megacosm) return
  const gap = seconds / shots
  let next = gap / 2
  function ignite(time) {
    const damage = kindle(a, b, time)
    if (damage) hit(damage * a.itemFactor, 'physical', 'effect', Math.min(1, (seconds - time) / 2))
  }
  function basicsUntil(end) {
    if (!infernum) return
    for (; next < end; next += gap) ignite(next)
  }
  let burnUntil = 0
  for (let t = 0; t < seconds; ) {
    const spell = attacks.find((s) => s.ready <= t)
    if (!spell) {
      t = Math.min(...attacks.map((s) => s.ready))
      continue
    }
    basicsUntil(t)
    spell.ready = t + spell.interval
    if (infernum) {
      ignite(t)
      // Like the fight, Mercy also delivers one on-hit contact.
      if (a.p.hero === 'kira' && spell.slot === 'alternative') ignite(t)
    }
    if (noxia) hit(noxiaMark(a, b, t, spell.slot) * a.itemFactor, 'magical', 'effect', 1)
    if (megacosm) {
      // Refreshing Star extends the burn without overlapping ticks.
      const end = Math.min(t + 3, seconds)
      hit(megacosmDamage(b) * a.itemFactor, 'magical', 'effect', (end - Math.max(t, burnUntil)) / 3)
      burnUntil = end
    }
    t += 0.75
  }
  basicsUntil(seconds)
}

// Hold the target at one health fraction to compare uninterrupted pressure.
function rotation(source, target, seconds, targetHp, recovery = false, frontline) {
  const a = actor(source, 0)
  const b = actor(target, a.melee ? 200 : Math.min(1500, a.range))
  b.hp = (b.max * targetHp) / 100
  // Do not assume a frontline target is isolated for Manta Scythe.
  if (frontline) b.frontline = true
  a.foes = [b]
  b.foes = [a]
  const { stats, p } = a
  let attacker = p
  const has = (id) => p.items.includes(id)
  const duel = (a.fixedDuel ? 1.05 : 1) * (b.fixedDuel ? 0.95 : 1)
  const chance = critChance(a)
  let damage = 0,
    healing = 0,
    magicalHit = false
  function hit(value, kind, slot, count, critical = false) {
    if (!(value > 0 && count > 0)) return
    const defense = (b.stats[`${kind}Armor`] ?? 0) + blessingArmor(b, kind, 0)
    const base = kind === 'true' ? 0 : itemArmor(a, b, 0, kind, defense, slot, critical)
    const armor = effectiveArmor(attacker, a.build, kind, slot, { [`${kind}Armor`]: base })
    const power = value * blessingFactor(a, b, 0, kind, slot) * (kind === 'true' ? 1 : xyrisFactor(p) * duel)
    const net = Math.max(0, armor - blessingPenetration(a, kind))
    const amount = itemImpact(a, b, 0, kind, slot, (power * 100) / (100 + net), critical) * count
    damage += amount
    if (frontline?.mix) frontline.mix[kind] += amount
    if (!recovery) return
    if (kind === 'magical' && amount > 0) magicalHit = true
    let drain = drainRatio(a, kind, slot, 0)
    if (slot === 'basic' && p.minors.includes('iron-will')) drain += critical ? 0.06 : 0.03
    if (slot !== 'basic' && slot !== 'effect' && has('nightfall')) drain += 0.06
    if (slot === 'ultimate' && has('overseer')) drain += 0.25
    healing += amount * drain
  }
  // Approximate repeat casts for the quick sort. The fight model handles
  // individual hits, misses, cast order, charges and actual proc timing.
  const followUp = castFollowUp(a)
  const attackRate = (stats.attackRate ?? 1) * (frontline?.contact ?? 1)
  const intervalFor = cooldownEstimate(a, seconds, followUp, attackRate)
  const attacks = []
  let casts = 0,
    spent = 0,
    mercyHits = 0
  for (const spell of a.spells) {
    const { slot, cooldown } = spell
    const combined = combinedCast(p, slot)
    const parts = []
    for (const row of spell.rows) {
      if (!['physical', 'magical', 'true'].includes(row.kind)) continue
      const value = hitValue(row, a, b) * castWeight(a, row)
      if (!(value > 0)) continue
      if (combined) parts.push({ value, kind: row.kind })
      else if (!parts.length || value > parts[0].value) parts[0] = { value, kind: row.kind }
    }
    if (!parts.length) continue
    const mercy = p.hero === 'kira' && slot === 'alternative'
    const interval = intervalFor(spell)
    const count = cooldown >= 1 ? Math.max(1, seconds / interval) : 1
    if (mercy) mercyHits += count
    casts += count
    spent += count * spell.cost
    attacks.push({ parts, slot, count, interval: cooldown >= 1 ? interval : seconds, ready: 0 })
  }
  // Allow a short cast animation before resuming fire. The simulator handles
  // actual interruptions, movement and combo timing separately.
  const expected = attackRate * Math.max(seconds * 0.25, seconds - 0.4 * casts)
  const grim = p.hero === 'grim-exe' && grimSequence(a, expected, seconds, casts, spent)
  const shots = grim ? grim.shots : expected
  const { rate, plasma } = grim || basicSequence(a, shots, seconds)
  if (frontline) attacker = shredEstimate(p, shots + mercyHits, casts, seconds)
  for (const { parts, slot, count } of attacks) {
    const effect = abilityCritEffect(p, slot)
    const probability = effect ? chance : 0
    // Apply each component's own armor, but only one cast cost and proc.
    for (const { value, kind } of parts) {
      hit(value, kind, slot, count * (1 - probability))
      if (probability) hit(value * critMultiplier(p, effect), kind, slot, count * probability, true)
    }
    hit(a.extra, 'magical', 'effect', count)
    if (has('mutilator')) hit(b.max * 0.035 * a.itemFactor, 'physical', 'effect', count)
  }
  if (frontline) pressureItems(a, b, attacks, shots, seconds, hit)
  // Both ordinary bullets apply repeatable damage. A charged strike or
  // Ashbringer refund can only fire on the first contact.
  const lunari = p.hero === 'twinblast'
  const onHit = lunari ? 2 * lunariOnHit : frontline ? averageOnHit(a) : 1
  const base = averageBasic(a, b)
  const multiplier = critMultiplier(p)
  const kind = grim ? 'magical' : 'physical'
  const rider = basicItemBonus(a, b) * onHit
  if (grim) {
    // Both modes use magical basics. The bonus shares the basic's crit
    // and mitigation, while Sky Splitter and Resolution stay physical.
    const sentryCrits = shots * rate - grim.crits
    hit(base, kind, 'basic', shots - grim.empowered - sentryCrits)
    hit(base * multiplier, kind, 'basic', sentryCrits, true)
    if (grim.empowered) {
      const combined = base + hitValue(a.assault, a, b)
      hit(combined, kind, 'basic', grim.empowered - grim.crits)
      hit(combined * multiplier, kind, 'basic', grim.crits, true)
    }
    hit(rider, 'physical', 'effect', shots)
    hit(hitValue(a.passive, a, b), 'true', 'effect', grim.pulses)
  } else {
    hit(base + rider, kind, 'basic', shots * (1 - rate))
    hit(base * multiplier + rider, kind, 'basic', shots * rate, true)
  }
  if (followUp) hit(hitValue(followUp.row, a, b), 'magical', 'effect', Math.min(casts, shots))
  if (p.hero === 'murdock') hit(hitValue(a.passive, a, b), kind, 'basic', Math.floor(shots / 6))
  if (p.hero === 'adele') {
    // The true portion stays flat but the entire swing contributes to lifesteal.
    const extra = hitValue(a.basics[1], a, b)
    hit(extra, 'true', 'basic', shots * (1 - rate))
    hit(extra, 'true', 'basic', shots * rate, true)
  }
  hit(basicMagicOnHit(a, b), 'magical', 'effect', shots)
  if (p.hero === 'zinx') {
    const burn = hitValue(a.basics[1], a, b) * (1 + terminalBonus(p, targetHp / 100))
    hit(burn, 'magical', 'effect', shots * burnShare(seconds))
  }
  const procs = shots * onHit + (frontline ? mercyHits : 0)
  if (frontline && mercyHits) hit(rider, 'physical', 'effect', mercyHits)
  // Tainted Rounds scales with uncapped chance at the time of each hit.
  if (plasma) {
    a.plasma = plasma
    a.stackUntil = plasmaDuration
  }
  repeatableHits(a, b, 0, (amount, type = 'physical') => hit(amount * a.itemFactor, type, 'effect', procs))
  if (has('mutilator')) hit(b.max * 0.01 * a.itemFactor, 'physical', 'effect', procs)
  if (has('overlord')) hit(a.max * 0.01 * a.itemFactor, 'physical', 'effect', procs)
  if (has('solaris')) {
    // At most one charge per cast. Mercy can consume its own charge.
    const charges =
      Math.min(casts, shots + mercyHits, Math.ceil(seconds / solarCooldown)) * (lunari ? lunariOnHit : 1)
    const before = damage
    hit(solarDamage(a, 0) * a.itemFactor, 'physical', 'effect', charges * (1 - rate))
    hit(solarDamage(a, 1) * a.itemFactor, 'physical', 'effect', charges * rate, true)
    healing += 0.5 * (damage - before)
  }
  const pain = has('cursed-scroll') ? 20 + 0.02 * a.max : 0
  if (pain) hit(pain * a.itemFactor, 'physical', 'effect', procs)
  const strain = Math.min(Math.max(0, a.hp - a.max * 0.35), pain * procs)
  const shields = shieldPool(b)
  if (has('demon-edge') || has('astral-catalyst'))
    damage += Math.min(shields, damage * (has('demon-edge') ? 0.45 : 0.4))
  if (!recovery) return { damage }
  const regen = (stats.healthRegen ?? 0) + blessingRegen(a)
  // Assume repeated attacks keep a known source of Blight active.
  const blight =
    b.p.minors?.includes('festering-wounds') ||
    (magicalHit && b.p.items.includes('tainted-bastion')) ||
    b.p.items.some((id) =>
      [
        'tainted-rounds',
        'tainted-blade',
        'tainted-trident',
        'tainted-scepter',
        'tainted-totem',
        'tainted-guard',
      ].includes(id),
    )
  const restored =
    itemHealing(a, regen + healing / seconds, 0) * blessingAid(undefined, a, 0) * (blight ? 0.55 : 1)
  return { damage, recovery: restored - strain / seconds }
}

function neutralTarget(p) {
  const stats = { health: p.targetMax, physicalArmor: 0, magicalArmor: 0 }
  return { p: { items: [], hp: 100, conditions: {} }, base: stats, stats }
}

// A caster spends less time in basic-attack range. Use the same contact
// assumption for Anti-tank pressure and the incoming mix for Tank.
function contact(db, p) {
  const build = db.heroes.get(p.hero).build
  return build === 'mage' || build === 'enchanter' ? 0.35 : 1
}

// Estimate a fixed mix from the enemy team's rotations against one
// unarmored target. Changing the candidate cannot change the weighting.
function teamPressure(db, p, targets, seconds) {
  const mix = { physical: 0, magical: 0, true: 0 }
  const target = neutralTarget(p)
  for (const enemy of targets)
    rotation(enemy, target, seconds, 100, false, { mix, contact: contact(db, enemy.p) })
  const total = mix.physical + mix.magical + mix.true
  if (!(total > 0)) return { physical: 0.5, magical: 0.5, true: 0 }
  return { physical: mix.physical / total, magical: mix.magical / total, true: mix.true / total }
}

function tankValue(hero, seconds, mix) {
  const { stats, base, p } = hero
  const fraction =
    (mix.physical * 100) / (100 + stats.physicalArmor) +
    (mix.magical * 100) / (100 + stats.magicalArmor) +
    mix.true
  // Count regeneration that persists while under fire. Raiment's extra
  // out-of-combat recovery, one-off shields and attack healing stay out.
  let regen = stats.healthRegen ?? 0
  if (p.items.includes('raiment-of-renewal')) regen += (base.healthRegen ?? 0) * 0.05 * p.level
  const restored = itemHealing(actor(hero, 0), regen, 0)
  return (stats.health + seconds * restored) / fraction
}

function cooldowns(source, seconds) {
  return cooldownEstimate(source, seconds, castFollowUp(source), source.stats.attackRate ?? 1)
}

// Bound the cache while the player types a search, changes slots or goes
// back to the same hero. The state key excludes filters and presentation.
const cache = new WeakMap()
export function itemGoal(db, input, seat, order) {
  if (!Object.hasOwn(goalLabels, order)) return null
  const match = combatMatch(db, input)
  const { fight, players } = match
  const p = players[seat]
  if (!db.combat?.[p?.hero] || !db.scaling?.[p.hero] || !db.heroStats?.[p.hero]) return null
  const peak = (match.view === 'Draft' && input.players[0] !== input.trial) || fight.peak
  const seconds = order === 'burst' || order === 'defend' ? 3 : fight.seconds
  const foes = opponents(db, scoreboardMatch(db, input), seat, order)
  const key = JSON.stringify([
    order,
    seat,
    p,
    foes.map((i) => [i, players[i]]),
    peak,
    seconds,
    fight.objectives,
    fight.minute,
  ])
  if (!cache.has(db)) cache.set(db, new Map())
  const recent = cache.get(db)
  if (recent.has(key)) return recent.get(key)
  const { objectives, minute } = fight
  const profile = (player, i) => ({
    ...profileFor(db, peak ? { ...player, level: 18 } : player, objectives, i, minute),
    minute,
  })
  const saved = structuredClone(p)
  const targets = foes.map((i) => profile(structuredClone(players[i]), i))
  const tank = order === 'tank' ? tankTarget(db, p, targets) : null
  if (tank) tank.contact = contact(db, p)
  const mix = order === 'frontline' ? teamPressure(db, p, targets, seconds) : null
  const versus = tank
    ? `${tank.name} · ${Math.round(tank.target.stats.health)} HP`
    : foes.length === 1
      ? db.heroes.get(players[foes[0]].hero).name
      : foes.length
        ? `${foes.length} enemies`
        : order === 'defend' || mix
          ? 'mixed damage'
          : 'no armor'
  const focus =
    order === 'support'
      ? ' · Nearby ally'
      : order === 'utility' && !foes.length
        ? ' · No enemies entered'
        : ` vs ${versus}`
  const context = `${seconds}s${focus}${peak ? ' · Lv 18' : tank?.example ? ' · target Lv 18' : ''}`
  const recovery = order === 'sustain'
  const defense = order === 'defend'
  const unit = { sustain: ' HP/s', support: ' aid/s', utility: ' utility pts' }[order]
  if (!tank && !targets.length && order !== 'support' && order !== 'utility') targets.push(neutralTarget(p))
  function value(player) {
    const hero = profile(player, seat)
    if (mix) return tankValue(hero, seconds, mix)
    if (order === 'support') return supportValue(db, hero, targets, seconds)
    if (order === 'utility') return utilityValue(db, hero, targets, seconds, cooldowns)
    if (tank) {
      // Sample both halves of the HP bar. A current-health rider cannot
      // keep dealing its opening damage for the entire fight.
      const pressure = (fraction) =>
        rotation(hero, tank.target, seconds, player.targetHp * fraction, false, tank).damage
      return (pressure(0.75) + pressure(0.25)) / 2
    }
    let total = 0
    for (const enemy of targets) {
      if (defense) {
        const { health } = hero.stats
        const incoming = enemy.spells
          ? rotation(enemy, hero, seconds, player.hp).damage
          : mixedDamage(hero.stats)
        total += (health + shieldPool(actor(hero, 0))) / Math.max(0.01, incoming)
      } else {
        const result = rotation(hero, enemy, seconds, player.targetHp, recovery)
        total += recovery ? result.recovery : result.damage
      }
    }
    return total / targets.length
  }
  const baseline = value(saved)
  const memo = new Map()
  function evaluate(slot, entry) {
    const id = `${slot}:${entry.id}`
    if (memo.has(id)) return memo.get(id)
    const next = replaced(saved, slot, entry.id)
    if (Object.keys(saved.conditions).length) prune(db, next)
    const change = value(next) - baseline
    const gain = unit ? change : (100 * change) / Math.max(0.01, baseline)
    const n = Number(gain.toFixed(1))
    const label =
      (n > 0 ? '+' : n < 0 ? '−' : '') +
      Math.abs(n) +
      (unit ?? (mix ? '% effective HP' : defense ? '% durability' : '% damage'))
    const result = { gain, label, context }
    memo.set(id, result)
    return result
  }
  const result = { context, evaluate, value }
  if (recent.size >= 8) recent.delete(recent.keys().next().value)
  recent.set(key, result)
  return result
}
