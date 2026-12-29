import { basicMagicScale, burnShare, terminalBonus } from './basic-on-hit.js'
import { abilityCritEffect, basicSequence, critChance, critMultiplier, expectedCrit } from './critical.js'
import { castWeight, combatBuild, combinedCast, hitValue, profileFor } from './fight-profile.js'
import { grimSequence } from './grim-estimates.js'
import { calculate } from './scaling.js'
import { effectiveArmor } from './targets.js'

// One attack can include multiple bullets or be part of a repeating chain.
// Conditional splashes and augment procs are separate from the crit base.
function basicWeight(p, row) {
  if (row.augment) return 0
  if (p.hero === 'lt-belica') return 3
  if (p.hero === 'twinblast') return 2
  if (p.hero === 'steel') return 0.5
  if (p.hero !== 'eden') return 1
  if (!p.conditions.melee) return row.label === 'Ranged round' ? 1 : 0
  if (row.label === 'Light strike') return 0.8
  return row.label === 'Heavy strike' ? 0.2 : 0
}

// This generates challengers. Paired skirmishes decide whether to recommend
// them. A stationary target receives one rotation and one or four seconds of
// attacks. Exclusive forms compete within each slot. Extra hits add separately.
export function candidateRotation(db, player, opponents, trade) {
  const grim = player.hero === 'grim-exe' ? profileFor(db, player) : null
  const { p, build, melee, fixedDuel } = grim ?? combatBuild(db, player)
  const { health, physicalArmor, magicalArmor, attackRate } = build.total
  const rows = grim ? grim.formulas : calculate(db, p, build, p.ranks)
  const actor = { p, stats: build.total, melee, formulas: rows }
  const chance = critChance(actor)
  const seconds = trade ? 4 : 1
  // Melee Eden has no published attack rate. Mirror the timed fight's fallback.
  const attacks = seconds * (attackRate ?? 1)
  const damageSpells = grim?.spells.filter((s) => s.rows.some((row) => row.damage))
  const sequence = grim
    ? grimSequence(
        grim,
        attacks,
        seconds,
        damageSpells.length,
        damageSpells.reduce((sum, s) => sum + s.cost, 0),
      )
    : basicSequence({ p, stats: build.total }, attacks, seconds)
  const shots = sequence.shots ?? attacks
  const crit = expectedCrit(p, sequence.rate)
  let damage = 0
  for (const target of opponents) {
    // Keep the selected HP fraction while using each projected enemy's
    // maximum health for every hit of a health-scaling spell.
    const receiver =
      target.health == null ? null : { max: target.health, hp: (target.health * p.targetHp) / 100 }
    const slots = {}
    let followUp = 0
    for (const row of rows) {
      if (!['physical', 'magical', 'true'].includes(row.kind)) continue
      const amount = receiver ? hitValue(row, null, receiver) : row.value
      if (!(amount > 0)) continue
      const armor = Math.max(0, effectiveArmor(p, build, row.kind, row.slot, target))
      const value = (amount * (fixedDuel && row.kind !== 'true' ? 105 : 100)) / (100 + armor)
      if (grim && row.slot === 'secondary') {
        damage += value * (sequence.empowered + sequence.crits * (critMultiplier(p) - 1))
      } else if (grim && row.slot === 'passive') {
        damage += value * sequence.pulses
      } else if (row.label === 'Small tome' || row.label === 'Energized strike') {
        followUp = value
      } else if (row.slot === 'basic') {
        if (row.kind === 'true') damage += shots * value
        else if (row.label === 'On-hit bonus') damage += shots * value * basicMagicScale(p.hero)
        else if (row.label === 'On-hit over 3s')
          damage += shots * value * burnShare(seconds) * (1 + terminalBonus(p, p.targetHp / 100))
        else damage += shots * value * crit * basicWeight(p, row)
      } else {
        const effect = abilityCritEffect(p, row.slot)
        const total = value * castWeight(actor, row) * (effect ? expectedCrit(p, chance, effect) : 1)
        const previous = slots[row.slot] ?? 0
        slots[row.slot] = combinedCast(p, row.slot) ? previous + total : Math.max(previous, total)
      }
    }
    if (followUp) {
      const casts = ['primary', 'secondary', 'alternative', 'ultimate'].filter((slot) => slots[slot]).length
      damage += followUp * Math.min(casts, shots)
    }
    damage += Object.values(slots).reduce((a, b) => a + b, 0)
  }
  return trade ? (damage * health) / (50 / (100 + physicalArmor) + 50 / (100 + magicalArmor)) : damage
}
