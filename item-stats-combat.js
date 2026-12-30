import { interruptChannel } from './cc.js'
import { critPoints } from './critical.js'
import { activeAbility, has, hasEnemy, inRange, missing, shielded, stacks, tracked } from './item-helpers.js'
import { gap } from './position.js'

export const canWard = (a) => has(a, 'mesmer') || has(a, 'spellbreaker')
export function itemWard(a, t) {
  if (!canWard(a) || a.veilReady > t || !a.hp || a.buff.stasis) return false
  a.veilReady = t + 60
  tracked(a, 'Spell shield blocked a cast')
  return true
}

export function itemCrit(a, b, t, rolled) {
  if (a.envyUntil > t) {
    a.envyUntil = 0
    if (
      !(a.hushReady > t) &&
      !(b.immuneUntil > t) &&
      !(b.reprisal?.amount > 0 && b.reprisal.until > t) &&
      !b.buff.stasis
    ) {
      b.silenceUntil = Math.max(t + 0.8, b.silenceUntil ?? 0)
      interruptChannel(b, t)
      a.hushReady = t + 60
    }
    rolled = true
  }
  return rolled
}

export function itemArmor(a, b, t, kind, armor, slot, critical = false) {
  const c = b.p.conditions ?? {}
  const physical = kind === 'physical'
  if (b.guardianAura) armor += 15
  if (physical) {
    if (has(b, 'citadel') && !c.citadel && !c.intimidation)
      armor += 5 * (b.foes?.filter((f) => inRange(b, f, 550)).length ?? 0)
    if (!c.golem) armor += 4 * (b.stoneSkin ?? 0)
    armor -= 3 * stacks(b.virulent, t)
    if (
      !a.p.conditions?.intimidation &&
      (hasEnemy(b, 'citadel') || (has(a, 'citadel') && inRange(a, b, 550)))
    )
      armor *= 0.8
    if ((slot === 'basic' || critical) && has(a, 'demolisher'))
      armor -= 0.3 * Math.max(0, armor - (b.base.physicalArmor ?? 0))
    armor -= 2 * stacks(a.splice, t) + (a.echoPenUntil > t ? 8 : 0)
  } else {
    if (!c.cuirass) armor += 5 * stacks(b.celestite, t)
    if (has(b, 'mistmeadow-buckler') && !c.mistwood && (b.bark ?? 100) >= 100) armor += 15
  }
  if (has(b, 'aegis-of-agawar')) {
    const start = b.p.hp < 40 ? 1.2 : 1.1
    armor *= (b.hp < 0.4 * b.max ? 1.2 : 1.1) / start
  }
  if (!c.pride) {
    const n = stacks(b.vanity, t)
    armor *= 1 + 0.005 * n + (n === 10 ? 0.12 : 0)
  }
  if (!c.ionizing && has(b, 'transference') && shielded(b, t)) armor *= 1.1
  return Math.max(0, armor)
}

export function itemImpact(a, b, t, kind, slot, value, critical = false) {
  if (kind === 'true') return value
  const physical = kind === 'physical'
  const skill = activeAbility(slot)
  if (a.spearUntil > t) value *= 1.1
  if (a.camoBoost > t) value *= 1.08
  if (a.debilitated?.until > t) value *= 1 - 0.025 * a.debilitated.count
  if (a.interstellar?.get(b)?.until > t) value *= 1 + 0.02 * a.interstellar.get(b).count
  if (b.hexUntil > t) value *= 1.05
  if (
    has(a, 'manta-scythe') &&
    !b.frontline &&
    gap(a, b) <= 2500 &&
    !b.allies?.some((c) => c !== b && inRange(b, c))
  )
    value *= 1.08
  if (!physical) {
    value *= 1 + 0.02 * stacks(a.fiend, t)
    if (b.matrixAura) value *= 1.1
  }
  if (skill) {
    value *= 1 + 0.0125 * stacks(a.battleborn, t)
    if (has(a, 'nuclear-rounds')) value *= 1.1 + Math.min(100, critPoints(a, t)) / 1000
    if (has(a, 'claw-of-hermes') && b.stats.mana) value *= 1 + 0.12 * (1 - b.mana / b.stats.mana)
    if (has(a, 'caustica') && b.hp > b.max * 0.5)
      value *= 1 + 0.002 * Math.max(0, (b.stats.magicalArmor ?? 0) - (b.base.magicalArmor ?? 0))
    if (has(a, 'soulbinder') && gap(a, b) >= 1450) value *= 1.08
    if (has(a, 'wraith-leggings') && !physical && b.hp < b.max * 0.4) value *= 1.12
    if (has(a, 'tainted-trident') && b.blight > t) value *= 1.03 + 0.0006 * (a.stats.physicalPenetration ?? 0)
  }
  if (has(a, 'viper') && b.corrodeUntil > t && b.corrode >= 6 && (skill || slot === 'basic')) value *= 1.1
  if (b.giantUntil > t) value *= 0.92
  if (has(b, 'tainted-bastion')) value *= a.blight > t ? 0.93 : 0.965
  if (b.melee && has(b, 'onixian-quiver')) value *= 1 - 0.01 * Math.floor(10 * missing(b))
  if (critical && has(b, 'wardens-faith')) value *= 0.8
  if (slot === 'basic' && has(b, 'hexbound-bracers')) value = Math.max(0, value - 8 - b.p.level)
  if (physical) {
    if (has(b, 'stonewall'))
      value *= Math.max(
        0,
        0.95 - 0.0005 * Math.max(0, (b.stats.physicalArmor ?? 0) - (b.base.physicalArmor ?? 0)),
      )
  } else {
    if (has(b, 'devotion') && value > 150) value *= 0.85
    if (has(b, 'dread')) {
      if (!(b.dreadReady > t)) b.dreadUntil = t + 3
      if (b.dreadUntil > t) value *= 0.75
    }
    if (has(b, 'mistmeadow-buckler')) {
      b.bark ??= 100
      const blocked = Math.min(b.bark, value * 0.5)
      value -= blocked
      b.bark -= blocked
    }
  }
  if (has(b, 'dread')) b.dreadReady = t + 15
  if (has(a, 'astral-catalyst') || has(a, 'demon-edge')) {
    const shield = b.shields.reduce((total, s) => total + (s.until > t ? s.amount : 0), 0)
    if (shield > 0) {
      if (has(a, 'demon-edge')) a.demonicUntil = t + 2
      value += Math.min(
        shield,
        value * ((has(a, 'astral-catalyst') ? 0.4 : 0) + (has(a, 'demon-edge') ? 0.45 : 0)),
      )
    }
  }
  return Math.max(0, value)
}

export function itemSpeed(a, t, speed) {
  speed += stacks(a.crusader, t) * 30
  speed += has(a, 'marshal') || a.marshalAura ? 15 : 0
  speed -= stacks(a.stifled, t) * (a.stifled?.rate ?? 0)
  if (has(a, 'cursed-scroll')) speed += 1.5 * Math.floor((a.max - a.hp) / 100)
  if (a.duplicateUntil > t && a.duplicates > 0) speed += 0.3 * ((a.stats.attackSpeed ?? 0) + speed)
  return Math.max(speed, 1 - (a.stats.attackSpeed ?? 0))
}

export function itemMovement(a, t) {
  let bonus = 0
  if (!a.itemCombat) {
    if (has(a, 'polar-treads')) bonus += 0.05
    if (has(a, 'gaussian-greaves') || has(a, 'galaxy-greaves') || has(a, 'luxforge-lantern')) bonus += 0.07
  }
  if (a.tremor) bonus += (0.4 * a.tremor) / (a.stats.movementSpeed || 1)
  if (a.windUntil > t) bonus += 0.08
  if (a.demonicUntil > t) bonus += 0.2
  if (a.erosionUntil > t) bonus += 0.08
  if (a.stackUntil > t && a.dust >= 5) bonus += 0.12
  if (a.tyrantUntil > t) bonus += 0.3 * Math.max(0, (a.tyrantUntil - t - 4) / 4)
  if (!a.p.conditions?.cuirass && stacks(a.celestite, t) === 5) bonus += 0.12
  if (!a.p.conditions?.ionizing && has(a, 'transference') && shielded(a, t)) bonus += 0.08
  if (a.charmed) bonus -= 0.12
  bonus += 0.02 * stacks(a.splice, t)
  if (a.swell) bonus += (a.swell * 3.5) / (a.stats.movementSpeed || 1)
  return 1 + bonus
}

export function itemHealing(a, value, t, source) {
  if (!(a.blight > t) && a.smallBlight > t) value *= 0.65
  if (source && a !== source && has(source, 'devotion') && a.hp < a.max * 0.4) value *= 1.1
  if (has(a, 'void-helm')) value *= 1.2
  value *= 1 + 0.02 * stacks(a.surgeHealing, t)
  return value
}
