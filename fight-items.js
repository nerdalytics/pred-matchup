import { gainCharges, momentumPerHit } from './item-charges.js'
import { critMultiplier, critPoints, expectedCrit } from './critical.js'
import {
  bonusHealth,
  bonusPower,
  has,
  levelScale,
  magic,
  near,
  physical,
  shield,
  slow,
  stack,
  tracked,
} from './item-helpers.js'
import { basicSlots, refund } from './cooldowns.js'
import { gap } from './position.js'

export const corrodeDuration = 3
export const magnifyDuration = 3.5
export const solarCooldown = 1.5
export const solarDamage = (a, chance) => (45 + 0.35 * bonusPower(a)) * expectedCrit(a.p, chance)
export const ashRefund = (chance) => 0.08 + 0.04 * chance

// The fight and the planner share the trigger rules. The planner supplies
// estimated contact times, while the fight uses the actual sequence.
export const megacosmDamage = (b) => 0.025 * b.max + 0.06 * (b.max - b.base.health)
export function noxiaMark(a, b, t, slot) {
  if (a.darkReady > t) return 0
  a.eyes ??= new Map()
  const mark = a.eyes.get(b)
  if (mark?.until > t && mark.slot !== slot) {
    a.darkReady = t + 8
    a.eyes.clear()
    return 0.06 * b.max
  }
  a.eyes.set(b, { slot, until: t + 3 })
  return 0
}

// A successful hit can be lethal. These effects change the attacker
// even when there is no target left for damage riders to strike.
function hitRefunds(a, t, onHit, crit, effects) {
  if (has(a, 'ashbringer') && !effects.repeatOnHit)
    refund(a, t, 'Ashbringer refunded cooldowns', ashRefund(Number(crit)) * onHit)
  if (a.momentum == null) return false
  const charges = a.momentum
  // Reaching 100 on bullet one empowers the next attack.
  const charged = charges === 100 && !effects.followUpBullet
  a.momentum = gainCharges(charged ? 0 : charges, momentumPerHit * onHit)
  if (charged) {
    tracked(a, 'Momentum empowered a basic attack')
    if (has(a, 'omen')) refund(a, t, 'Omen shortened cooldowns', 0.2)
  }
  return charged
}

export function triggerItems(
  a,
  b,
  t,
  source,
  hit,
  burn,
  onHit = 1,
  crit = false,
  effects = {},
  enemies = a.foes ?? [b],
  slot,
) {
  if (b.buff.stasis || b.stoneUntil > t) return
  if (!b.hp && source !== 'basic') return
  const scale = (a.itemFactor ?? 1) * onHit
  const strike = (value, kind = 'physical', target = b, critical = false) =>
    hit(a, target, value * scale, kind, t, 'effect', critical)
  const area = (origin, radius) => near(origin, enemies.length ? enemies : [b], radius)
  if (source === 'basic') basicEffects(a, b, t, onHit, crit, strike, area, effects)
  else spellTriggers(a, b, t, slot, strike, area, burn)
  if (!b.hp) return
  // A cast or attack with several on-hit applications still adds just one Scorn.
  if (!effects.extraOnHit && has(a, 'vyzar-carapace') && !(a.smashReady > t)) {
    a.scorn ??= new Map()
    const n = (a.scorn.get(b) ?? 0) + 1
    a.scorn.set(b, n)
    if (n >= 3) {
      a.scorn.clear()
      a.smashReady = t + 15
      strike(levelScale(a, 60, 170))
      shield(a, 50 + 0.1 * a.max, t + 3)
      tracked(a, 'Vyzar Carapace triggered Shell Smash')
    }
  }
  if (!b.hp) return
  if (a.p.items.includes('mutilator')) {
    const raw = b.max * 0.01 * (source === 'basic' ? 1 : 3.5)
    hit(a, b, raw * a.itemFactor * onHit, 'physical', t)
  }
  if (b.hp && !effects.followUpBullet && has(a, 'infernum')) {
    const raw = kindle(a, b, t)
    if (raw) burn(b, a, 'cinder', raw * a.itemFactor, t, 2, 'physical')
  }
}

export function kindle(a, b, t) {
  // Each attacker's stacks are separate. A burning target cannot accumulate
  // more stacks until the damage ends. See data/fight-items.md.
  if (b.cinderUntil > t) return 0
  b.kindling ??= new Map()
  const stacks = (b.kindling.get(a) ?? []).filter((until) => until > t)
  stacks.push(t + 2.5)
  if (stacks.length < 4) {
    b.kindling.set(a, stacks)
    return 0
  }
  b.kindling.clear()
  b.cinderUntil = t + 2
  const bonusArmor = Math.max(0, b.stats.physicalArmor - b.base.physicalArmor)
  return b.max * ((4 + 0.015 * bonusPower(a)) / 100) * (1 + 0.008 * bonusArmor)
}
export {
  itemAid,
  itemBasicReceived,
  itemCast,
  itemControl,
  itemDamage,
  itemJump,
  itemRebirth,
  itemTakedown,
  itemTick,
} from './item-events.js'
export {
  canWard,
  itemArmor,
  itemCrit,
  itemHealing,
  itemImpact,
  itemMovement,
  itemSpeed,
  itemWard,
  shieldBonus,
} from './item-stats-combat.js'

// Curse of Pain (86396) is physical on both sides. Resolve the wearer's
// share directly so self-damage cannot trigger the hit or lifesteal again.
export const scrollPain = (a) => 20 + 0.02 * a.max
export function scrollCost(a, raw, armor) {
  return Math.min(Math.max(0, a.hp - a.max * 0.35), (raw * 100) / (100 + Math.max(0, armor)))
}

// Damage-only riders are safe to copy. Secondary projectiles cannot
// recursively fire other projectiles or spend a charged strike twice.
export function basicItemBonus(a, b) {
  const mana = has(a, 'resolution') ? 0.025 * (a.stats.mana ?? 0) : 0
  const health = has(a, 'sky-splitter') ? Math.max(12, b.hp * (a.melee ? 0.05 : 0.035)) : 0
  return (mana + health) * (a.itemFactor ?? 1)
}

export function repeatableHits(a, b, t, strike) {
  if (has(a, 'prophecy')) strike(20 + 0.15 * magic(a), 'magical')
  if (has(a, 'composite-bow')) strike(15)
  if (a.marshalAura || has(a, 'marshal')) strike(10 + a.p.level, 'magical')
  if (has(a, 'heretics-blade')) {
    const disabled = b.slowUntil > t || b.ccUntil > t || b.rootUntil > t
    strike((20 + a.p.level) * (disabled ? 1.5 : 1))
    if (a.coldSteelUntil > t) slow(b, t, a.melee ? 0.25 : 0.125, 1.25)
  }
  if (has(a, 'tainted-rounds'))
    strike((0.1 * bonusPower(a) + 0.2 * critPoints(a, t)) * (2 - b.hp / b.max), 'magical')
  if (has(a, 'rapture') && gap(a, b) <= 475) strike(20 + 0.025 * bonusHealth(a) + 0.15 * bonusPower(a))
}

function secondaryHits(a, b, t, strike, ratio) {
  if (!b.hp) return
  const rider = (amount, kind) => strike(amount * ratio, kind, b)
  repeatableHits(a, b, t, rider)
  if (has(a, 'mutilator')) rider(0.01 * b.max)
  if (has(a, 'sky-splitter')) rider(Math.max(12, b.hp * (a.melee ? 0.05 : 0.035)))
  if (has(a, 'resolution')) rider(0.025 * (a.stats.mana ?? 0))
}

function basicEffects(a, b, t, onHit, crit, strike, area, effects) {
  const charged = hitRefunds(a, t, onHit, crit, effects)
  const tremor = a.tremor
  if (tremor) {
    a.tremor = 0
    tracked(a, 'Gaia Greaves spent Tremor charges')
  }
  // The next hit spends the charge even if its base damage finishes the target.
  const blade = a.bladeUntil > t
  if (blade) {
    a.bladeReady = t + solarCooldown
    a.bladeUntil = 0
    tracked(a, 'Cast empowered a basic attack')
  }
  if (!b.hp) return
  const heal = (amount) => effects.heal?.(a, amount, t)
  const ad = physical(a)
  const ap = magic(a)
  // Reserve timed charges before any attached damage can refill them on a takedown.
  const pendulum = a.pendulum
  if (pendulum != null) {
    a.pendulum = 0
    a.pendulumSince = t
  }
  if (a.duplicates > 0) a.duplicates--
  if (tremor) strike(((40 + 0.6 * a.base.physicalPower + 0.04 * bonusHealth(a)) * tremor) / 100)
  if (charged) {
    if (has(a, 'rapid-rapier')) strike(30)
    if (has(a, 'omen')) strike(30 + 0.2 * bonusPower(a))
    if (has(a, 'lightning-hawk')) {
      strike(40 + 0.2 * bonusPower(a), 'magical')
      slow(b, t, 0.2, 0.75)
    }
    if (has(a, 'storm-breaker')) {
      // Since 1.19 each link starts at the last target, up to 500 units away.
      const seen = new Set()
      let c = b
      while (c && seen.size < 7) {
        seen.add(c)
        strike(70 + 0.2 * ad, 'magical', c)
        secondaryHits(a, c, t, strike, 1)
        c = area(c, 500)
          .filter((target) => !seen.has(target))
          .sort((x, y) => gap(x, c) - gap(y, c))[0]
      }
    }
  }
  if (has(a, 'kingsbane')) {
    const n = a.regicideUntil > t ? Math.min(80, a.regicide + 4) : 25
    a.regicide = n
    a.regicideUntil = t + 2.5
    strike(n)
  }
  repeatableHits(a, b, t, strike)
  if (!effects.followUpBullet && has(a, 'dawnstar')) stack(b, 'debilitated', t, 5, 3, a.melee ? 2 : 1)
  if (has(a, 'deathstalker')) stack(b, 'virulent', t, 4, 3)
  if (has(a, 'bandits-toll')) {
    const cooldowns = basicSlots.filter((slot) => a.cd[slot] > t).length
    strike(15 + 0.04 * ad * cooldowns, 'true')
  }
  if (has(a, 'cursed-scroll')) {
    const pain = scrollPain(a)
    strike(pain)
    a.hp -= scrollCost(a, pain * onHit, effects.wearerArmor(a, t))
  }
  if (has(a, 'claw-of-hermes') && b.stats.mana) {
    const drain = Math.min(b.mana, b.stats.mana * (b.melee ? 0.025 : 0.04) * (a.melee ? 1 : 0.5) * onHit)
    b.mana -= drain
    if (onHit > 0) strike((0.75 * drain) / onHit, 'true')
  }
  if (has(a, 'ruination') && b.stats.mana && !(a.bleedReady > t)) {
    a.bleedReady = t + 15
    b.spiritBleed = { source: a, rate: ((30 + 0.08 * b.stats.mana) * onHit) / 4, until: t + 4 }
  }
  if (pendulum != null) heal(1.35 * strike((10 + ad * 0.0035 * pendulum) * (pendulum === 100 ? 2 : 1)))
  if (a.razuul === 4) {
    a.razuul = 0
    heal(0.5 * strike(a.max * 0.0375, 'magical'))
  }
  if (has(a, 'orion')) {
    a.interstellar ??= new Map()
    const previous = a.interstellar.get(b)
    const count = previous?.until > t ? previous.count : 0
    a.interstellar.set(b, { until: t + 3.5, count: Math.min(8, count + onHit) })
  }
  if (blade) {
    if (has(a, 'augmentation')) strike(0.9 * a.base.physicalPower)
    if (has(a, 'crescelia')) strike(50 + 0.2 * ap, 'magical')
    if (has(a, 'spell-slasher')) strike(45)
    if (has(a, 'oathkeeper')) strike(65 + 0.35 * ap, 'magical')
    if (has(a, 'solaris')) heal(0.5 * strike(solarDamage(a, Number(crit)), 'physical', b, crit))
    if (has(a, 'elafrost')) {
      for (const c of area(b, 350)) {
        strike(50 + 0.02 * bonusHealth(a), 'magical', c)
        slow(c, t, 0.35, 1.5)
      }
    }
  }
  if (a.blitzUntil > t) {
    a.blitzReady = t + 8
    a.blitzUntil = 0
    strike(50 + 0.35 * bonusPower(a))
    slow(b, t, 0.55, 1)
  }
  if (has(a, 'overlord')) strike(a.max * 0.01)
  const cleave =
    (has(a, 'mindrazor') ? 0.4 * ad : 0) +
    (has(a, 'barbaric-cleaver') ? 0.25 * ad : 0) +
    (has(a, 'overlord') ? 0.3 * ad + 0.025 * a.max : 0)
  if (cleave)
    for (const c of area(b, 350)) {
      if (c === b) continue
      strike(cleave * (1 - gap(b, c) / 700), 'physical', c)
      tracked(a, 'Cleave hit a nearby hero')
    }
  if (has(a, 'spectra') || has(a, 'shadebinder')) {
    a.prisma = (a.prismaUntil > t ? a.prisma : 0) + onHit
    a.prismaUntil = t + 3
    if (a.prisma >= 3) {
      a.prisma = 0
      // The threshold already accounts for reduced on-hit effects.
      if (has(a, 'spectra'))
        strike(((60 + 3 * a.p.level) * (1 + 0.75 * (1 - b.hp / b.max))) / onHit, 'magical')
      if (has(a, 'shadebinder'))
        for (const c of area(b, 250))
          strike((25 + 0.25 * ap + a.build.itemAbilityHaste) / onHit, 'magical', c)
      tracked(a, 'Three on-hit charges released')
    }
  }
  if (has(a, 'scattershot') && !(a.scatterReady > t)) {
    const nearby = area(b, 700)
      .filter((c) => c !== b)
      .sort((x, y) => gap(x, b) - gap(y, b))
      .slice(0, 2)
    if (nearby.length) {
      a.scatterReady = t + 0.65
      for (const c of nearby) {
        strike(0.4 * ad * (crit ? critMultiplier(a.p) : 1), 'physical', c, crit)
        secondaryHits(a, c, t, strike, 0.5)
      }
    }
  }
}

function spellTriggers(a, b, t, slot, strike, area, burn) {
  const ap = magic(a)
  const malice = a.malice
  if (malice > 0) {
    a.malice = 0
    a.maliceSince = t
  }
  if (b.spiritBleed?.source === a) b.spiritBleed.until = t + 4
  if (has(a, 'combustion') && !(a.pyroReady > t)) {
    a.pyroReady = t + 15
    for (const other of area(b, 350)) strike(50 + 0.18 * ap, 'magical', other)
    tracked(a, 'Combustion triggered Pyro')
  }
  if (has(a, 'noxia')) {
    const damage = noxiaMark(a, b, t, slot)
    if (damage) {
      strike(damage, 'magical')
      tracked(a, 'Noxia detonated a mark')
    }
  }
  if (has(a, 'voidbinder'))
    burn(b, a, 'voidfire', (30 + 0.06 * ap) * (2 - b.hp / b.max) * (a.itemFactor ?? 1), t, 3, 'magical')
  if (has(a, 'stigmata')) {
    b.hexfire ??= new Map()
    const previous = b.hexfire.get(a)
    b.hexfire.set(a, { next: previous?.next ?? t + 0.75, until: t + 3 })
  }
  if (has(a, 'dreambinder')) slow(b, t, 0.3, 1)
  if (has(a, 'the-perforator')) slow(b, t, 0.1, 1)
  if (malice > 0) strike((1.5 + 0.01 * ap) * malice, 'magical')
}
