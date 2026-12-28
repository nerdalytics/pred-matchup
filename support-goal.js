import { timewarpPeriod, timewarpSeconds } from './cooldowns.js'
import { crestAction } from './crest-combat.js'
import { hitValue } from './fight-profile.js'
import { bonusHealth, has, levelScale, magic } from './item-helpers.js'

// Compare aid delivered to one wounded teammate at a fixed level of pressure.
// This keeps weapon DPS from becoming a substitute for ally protection.
// The paired fights handle actual positioning, hit timing and missing HP.
function pressureOnAlly(db, targets, seconds) {
  let healing = 1
  let disables = 0
  for (const { p, spells, formulas, melee } of targets) {
    if (!spells) continue
    if (p.augment === 'tainted-oath' && spells.some((spell) => spell.slot === 'secondary')) healing = 0.5
    const deals = (kind) => formulas.some((row) => row.kind === kind && row.value > 0)
    for (const id of p.items) {
      const entry = db.items.get(id)
      if (!entry?.tags.includes('antiheal')) continue
      if (['tainted-scepter', 'spiked-birch'].includes(id) && !deals('magical')) continue
      if (['tainted-trident', 'tainted-blade', 'serrated-blade'].includes(id) && !deals('physical')) continue
      if (id === 'tainted-charm' && !melee) continue
      healing = Math.min(healing, entry.tier === 'component' ? 0.65 : 0.55)
    }
    for (const { stun, control, cooldown } of spells) {
      if (
        control?.kind === 'augment'
          ? p.augment !== 'crushing-descent'
          : !stun && (!control || ['silence', 'cleanse', 'center'].includes(control.kind))
      )
        continue
      disables += Math.ceil(seconds / cooldown)
      if (p.minors.includes('festering-wounds')) healing = Math.min(healing, 0.55)
    }
  }
  return { healing, disables }
}

// Use trained spells and their haste-adjusted cooldowns. As in the damage
// profiles, allow the opening cast and average subsequent rotations.
function abilityAid(a, ally, seconds, pressure, aid) {
  const { hero, augment } = a.p
  const ult = a.spells.find((s) => s.slot === 'ultimate')
  const bloom = ult && has(a, 'elysia') ? 0.5 * Math.min(seconds, 6) : 0
  const warp = has(a, 'timewarp') ? Math.floor((seconds - 0.001) / timewarpPeriod) * timewarpSeconds : 0
  const tyranny = ult && has(a, 'tyranny') ? 20 * Math.min(seconds, 8) : 0
  const flux = ult && hero === 'phase' ? ult.rows[1].value * Math.min(seconds, 8) : 0
  const extra =
    bloom + warp + (tyranny + flux + seconds * (a.tearHaste ?? 0)) / (100 + (a.stats.abilityHaste ?? 0))
  const casts = (spell) => Math.max(1, (seconds + (spell === ult ? 0 : extra)) / spell.cooldown)
  const value = (row) => hitValue(row, a, ally)
  const primary = a.spells.find((s) => s.slot === 'primary')
  const echo = (hero === 'mourn' || augment === 'sacrosanct') && ult ? casts(ult) : 0
  if (hero === 'narbash') {
    const march = primary
      ? value(primary.rows[0]) * Math.min(seconds, casts(primary) * (3 + 0.25 * (primary.rank - 1)))
      : 0
    const song = a.song ? value(a.song) * seconds : 0
    aid.grant(
      'heal',
      (march + song) * (augment === 'war-anthem' ? 0.5 : 1),
      a.song ? seconds : primary ? casts(primary) : 0,
    )
    return
  }
  if (hero === 'phase') {
    const link = a.spells.find((s) => s.slot === 'alternative')
    if (!link) return
    const linked = { ...a, linkPower: value(link.rows[0]) / 100 }
    const count = a.spells.reduce((n, spell) => n + (spell.slot === 'alternative' ? 1 : casts(spell)), 0)
    aid.grant('heal', count * hitValue(a.passive, linked, ally) * Math.min(1, seconds / 3), count)
    if (ult && augment === 'kindred-surge') aid.grant('heal', 0.012 * ally.max * Math.min(seconds, 8), 1)
    return
  }
  for (const spell of a.spells) {
    const { slot, rows } = spell
    const count = casts(spell)
    if (augment === 'court-of-roses' && slot === 'secondary') {
      // Iron Rose grants damage reduction, never shield HP or an aid proc.
      aid.reduce(0.2, 5 * count)
    }
    if (augment === 'communion' && slot === 'primary')
      aid.shared += pressure * Math.min(seconds, 4 * count) * (0.14 + 0.02 * spell.rank)

    // Choose ally rows explicitly. Maco Fly, Extract and dozens of other
    // heals or shields protect the caster alone. Resurrection needs a death.
    for (const row of rows) {
      if (row.kind !== 'heal' && row.kind !== 'shield') continue
      let uses = count + (spell === primary ? echo : 0)
      let factor = 1
      if (hero === 'muriel') {
        // The first zone pulse applies Sentinel before the healing ticks.
        if (row.kind === 'heal') factor = Math.min(1, seconds / 6) * (1.1 + 0.004 * a.p.level)
        if (spell === ult) aid.reduce(Math.min(1, 0.2 + 0.0005 * magic(a)), 2.5 * count)
      } else if (hero === 'faith') {
        if (row.label === 'Aura over 5.5s') factor = Math.min(1, seconds / 5.5)
      } else if (hero === 'maco' && row.kind === 'heal') {
        if (spell === ult) factor = Math.min(5, seconds) * 4
      } else if (hero === 'mourn' && spell === primary) {
        factor = Math.min(7, 1 + Math.floor(seconds * 2))
      } else if (hero === 'zinx' && slot === 'alternative') {
        if (augment === 'heal-matrix') uses++
        factor = 1 + 0.5 * (1 - ally.hp / ally.max)
      } else if (augment === 'verdant-embrace') factor = 2
      else if (augment === 'smog-therapy') factor = Math.min(1, seconds / 3)
      else if (augment !== 'polarity-strike') continue
      aid.grant(row.kind, value(row) * factor * uses, uses)
    }
  }
}

// Aid per second includes estimated physical and magical damage prevented.
// See docs/support-profile.md for the reference ally and trigger assumptions.
export function supportValue(db, hero, targets, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0
  const { stats } = hero
  const a = { ...hero, max: stats.health, hp: stats.health, mana: stats.mana, buff: {} }
  const max = levelScale(a, 600, 2000)
  const ally = { max, hp: 0.35 * max }
  const pressure = levelScale(a, 40, 100)
  const { healing, disables } = pressureOnAlly(db, targets, seconds)
  let aid = estimate(a, ally, pressure, disables, seconds)
  if (has(a, 'crystal-tear') && aid.events > 1) {
    // The first aid event starts the buff. Average its uptime on later
    // events without adding the bonus to the hero’s permanent stats.
    const active = Math.min(1, (5 * aid.events) / seconds) * (1 - 1 / aid.events)
    aid = estimate(
      { ...a, itemMagic: 30 * active, tearHaste: 15 * active },
      ally,
      pressure,
      disables,
      seconds,
    )
  }
  const direct = (aid.heal * healing + aid.shield) * (has(a, 'devotion') ? 1.1 : 1)
  return (direct + aid.shared * healing) / seconds + pressure * (1 - aid.remaining)
}

function estimate(a, ally, pressure, disables, seconds) {
  const { p } = a
  const aid = {
    heal: 0,
    shield: 0,
    shared: 0,
    events: 0,
    remaining: 1,
    grant(kind, amount, events) {
      if (!(amount > 0)) return
      this[kind] += amount
      this.events += events
    },
    reduce(ratio, duration) {
      this.remaining *= 1 - ratio * Math.min(1, duration / seconds)
    },
  }
  abilityAid(a, ally, seconds, pressure, aid)
  if (['tranquility', 'sanctification'].includes(p.crest)) {
    const action = crestAction(a, null, 0, [ally])
    const count = Math.ceil(seconds / action.cooldown)
    if (action.heal) {
      aid.grant('heal', action.heal * count, count)
      const last = seconds - (count - 1) * action.cooldown
      aid.reduce(action.buff.reduction, (count - 1) * action.duration + Math.min(last, action.duration))
    } else aid.grant('shield', action.shield * count, count)
  }

  const shields = (amount, count) => aid.grant('shield', amount * count, count)
  if (has(a, 'xenia')) shields(50 + 0.1 * bonusHealth(a) + 5 * p.level, Math.ceil(seconds / 10))
  if (has(a, 'enras-blessing'))
    shields(50 + 0.3 * magic(a) + 0.08 * bonusHealth(a), Math.min(disables, Math.ceil(seconds / 15)))
  if (has(a, 'lifecore')) {
    // At 100 charge the next damaging hit releases the wisp.
    const count = Math.floor((0.15 * pressure * (seconds - 0.001)) / 100)
    aid.grant('heal', (100 + 0.4 * magic(a)) * count, count)
  }
  if (has(a, 'lunaria')) aid.heal += Math.min(0.25 * pressure * seconds, levelScale(a, 100, 250) * aid.events)
  if (has(a, 'everbloom')) aid.reduce(0.05, 2 * aid.events)
  if (has(a, 'void-conduit')) aid.shared += 0.06 * pressure * seconds
  if (has(a, 'vanguardian')) aid.reduce(15 / (100 + levelScale(a, 30, 70) + 15), seconds)
  return aid
}
