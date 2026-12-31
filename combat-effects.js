import {
  critChance,
  critMultiplier,
  imperatorPoints,
  plasmaDuration,
  plasmaStacks,
  rollAbilityCrit,
} from './critical.js'
import { pactHit, updatePact } from './akeron.js'
import { wukong } from './wukong.js'
import { shiftEden, edenContact, edenHeat, edenOnHit } from './eden.js'
import { releaseTome, storeTome } from './faith.js'
import { shieldBlocks } from './steel.js'
import { gainSoul, reflectSouls, soulAura } from './sevarog.js'
import { checkTraps, placeTrap, spendTrap } from './static-trap.js'
import { creditAid } from './aid.js'
import {
  rotations,
  rotationTick,
  relentless,
  windBarrier,
  growth,
  infusionCooldown,
} from './hero-rotations.js'
import { abilities } from './hero-spells.js'
import { combos } from './hero-combos.js'
import { active, context, schedule, tickTimeline, log, slow } from './hero-timing.js'
import * as hero from './hero-events.js'
import * as support from './hero-support.js'
import { towerArmor, towerAggro, suppressTower } from './tower.js'
import { blockSpell, contribution, inverter, pierce, pulsefire, sentrySpeed } from './attack-chains.js'
import { auroraBasic, auroraCast, auroraTick } from './aurora.js'
import { applyControl, cleanse, immobilized, thresholdCleanse } from './cc.js'
import { activateCrest, crestHit, crestTick } from './crest-combat.js'
import * as gear from './fight-items.js'
import { circuitReset, refundSlot } from './cooldowns.js'
import { triggerItems } from './fight-items.js'
import * as blessings from './fight-blessings.js'
import { basicHit, drainRatio, hitsPerCast, hitValue, lunariOnHit } from './fight-profile.js'
import { howitzerBasic, howitzerCast, howitzerUpkeep } from './howitzer.js'
import { khaimeraBasic, khaimeraCast, khaimeraUpkeep, unleashing } from './khaimera.js'
import { xyrisFactor } from './kills.js'
import { curseTarget, dagger, morigeshCast, morigeshTick } from './morigesh.js'
import { narbashCast } from './narbash.js'
import { phaseCast, phaseReady, phaseUpkeep } from './phase.js'
import { buckshotRange, gap } from './position.js'
import { potionTick } from './potions.js'
import { dissonance, missile, skylarCast, starfire } from './skylar.js'
import { penetratedArmor } from './targets.js'
import { bounce, hallowedSpeed, yureiCast } from './yurei.js'

const handlers = { ...abilities, ...combos, ...rotations, ...support.supportCasts, wukong }

const itemEffects = { hit, heal, protect, burn, wearerArmor }
const addedHit = { ...itemEffects, extraOnHit: true }
const repeatedHit = { ...addedHit, repeatOnHit: true }
const secondBullet = { ...repeatedHit, followUpBullet: true }
const heroEffects = { ...itemEffects, immobilize, onHit: extraOnHit }
const physicalRiders = (a, b) => (a.buff.onHit ?? 0) + gear.basicItemBonus(a, b)

function extraOnHit(a, b, t, factor = 1, crit = false, effects = addedHit) {
  if (!b.hp) {
    if (!effects.repeatOnHit) {
      mechadrive(a, t, factor)
      triggerItems(a, b, t, 'basic', hit, burn, factor, crit, effects)
    }
    return
  }
  const damage = hit(a, b, physicalRiders(a, b) * factor, 'physical', t)
  onBasic(a, b, t, damage, crit, factor)
  triggerItems(a, b, t, 'basic', hit, burn, factor, crit, effects, a.foes ?? [b])
  stackAttackItems(a, t, crit)
  // Use one unmodified basic as the basis for percentage on-hit effects.
  // The skill has already dealt its own damage.
  blessings.blessingBasic(a, b, t, basicHit(a, b), factor, a.rng, hit, heal)
}
const fraction = (a) => a.hp / a.max
const minor = (a, id) => a.p.minors.includes(id)
const item = (a, id) => a.p.items.includes(id)
const eternal = (a, id) => a.p.eternal === id
const low = (a, b) => (fraction(a) < fraction(b) ? a : b)

function clearAntiHeal(target) {
  target.blight = target.smallBlight = target.oathUntil = target.nullifiedUntil = 0
  return target
}

export function heal(a, n, t, source, options) {
  if (a.hp <= 0 || !n) return
  // A protected heal still receives bonuses. Keep active debuffs for subsequent heals.
  const target = options?.ignoreAntiHeal ? clearAntiHeal({ ...a }) : a
  if (a.pact) {
    updatePact(a, t)
    n *= 1 + 0.0025 * (a.pact?.hunger ?? 0)
  }
  n *= support.supportHealing(target, t)
  n = gear.itemHealing(target, n, t, source === a ? target : source)
  n *= blessings.blessingAid(source, a, t)
  const restored = Math.min(a.max - a.hp, n * (target.oathUntil > t ? 0.5 : target.blight > t ? 0.55 : 1))
  a.hp += restored
  a.healing += restored
  creditAid(source, a, 'healing', restored)
  if (restored && source && source !== a) gear.itemAid(source, a, t, itemEffects)
}
function protect(a, n, t, source, now = source?.now ?? a.now ?? 0) {
  if (a.hp <= 0 || !(n > 0)) return
  n *= support.supportShield(a, now)
  if (source && source !== a && item(source, 'devotion') && a.hp < a.max * 0.4) n *= 1.1
  n *= blessings.blessingAid(source ?? a, a, now)
  a.shields.push({ amount: n, until: t })
  creditAid(source, a, 'shielding', n)
  if (source && source !== a) gear.itemAid(source, a, now, itemEffects)
}
function healthLoss(a, n) {
  let left = n
  for (const shield of a.shields) {
    const blocked = Math.min(shield.amount, left)
    shield.amount -= blocked
    left -= blocked
    if (a.absorbed != null) a.absorbed += blocked
  }
  const loss = Math.min(a.hp, left)
  a.hp -= loss
  return loss
}

export function onRetreatCast(a, dash, t) {
  gear.itemCast(a, dash, t, a.foes, itemEffects)
  blessings.blessingCast(a, dash, t, a.allies, a.foes, protect)
}

// A structure can finish a hero and trigger revivals or assists. It has
// no hero on-hit effects and never earns a player's damage credit.
const towerSource = { p: { conditions: {}, items: [] } }
export function towerHit(a, raw, t) {
  const armor = targetArmor(towerSource, a, 'physical', 'tower', t)
  const terror = minor(a, 'terror') ? 0.75 : 1
  const lost = healthLoss(a, (raw * terror * 100) / (100 + 0.55 * armor))
  if (lost && a.p.hero === 'sevarog') reflectSouls(a, null, lost, t, reflect)
  if (!a.hp) contribution(towerSource, a, t, heal)
  return lost
}

// Vengeance belongs to a particular Kira and target, and expires between ticks.
export function vengeance(a, b, t) {
  const mark = a.vengeance?.get(b)
  return mark?.until > t ? mark.stacks : 0
}

function multiplier(a, b, t, kind, slot) {
  if (kind === 'true') return 1
  let factor = (1 - (a.debuff.weaken ?? 0)) * (1 - (b.buff.reduction ?? 0))
  if (a.fixedDuel || b.duelists?.get(a) > t) factor *= 1.05
  if ((b.fixedDuel && a.p.hero) || a.duelists?.get(b) > t) factor *= 0.95
  factor *= support.supportReduction(b, t)
  if (b.cycleUntil > t && b.channelUntil > t) factor *= 1 - b.cycleGuard
  if (a.tomeUntil > t) factor *= 1 - a.tome
  if (b.pact?.awakenedUntil > t) factor *= 1 - (0.05 + 0.0075 * (b.p.level - 1))
  if (b.vineUntil > t) factor *= 1 - b.vineDefense
  if (b.barrierUntil > t) factor *= 1 - b.barrierDefense
  if (b.swarm?.until > t) factor *= 1 - b.swarm.reduction
  if (a.phaseBlinkBuff > t) factor *= 1.15
  if (b.soulstorm?.until > t) factor *= 1 - b.soulstorm.reduction
  if (b.debuff.owner === a) factor *= 1 + (b.debuff.expose ?? 0)
  if (kind === 'magical') factor *= 1 + (b.debuff.magicExpose ?? 0)
  if (minor(b, 'brace') && b.braceUntil > t) factor *= 0.9
  if (minor(a, 'frost-snap') && immobilized(b, t)) factor *= 1.1
  if (b.dynamoUntil > t) factor *= 1.08
  if (b.braveryUntil > t) factor *= 0.75
  if (b.everbloomUntil > t) factor *= 0.95
  if (minor(a, 'eviscerate') && fraction(b) > 0.8) factor *= 1.15
  if (minor(a, 'melting-point') && b.stats.physicalArmor > 125) factor *= 1.1
  if (minor(a, 'the-tenth-seal') && a.p.level >= 10 && slot === 'ultimate') factor *= 1.05
  if (eternal(a, 'xyris')) factor *= xyrisFactor(a.p)
  if (a.vengeance) factor *= 1 + 0.0075 * vengeance(a, b, t)
  if (a.mark === b && a.markUntil > t) factor *= 1.03 + 0.004 * a.p.level
  if (b.mark === a && b.markUntil > t) factor *= 1 - (0.015 + 0.0035 * b.p.level)
  return factor
}

function targetArmor(a, b, kind, slot, t, critical) {
  // The preview already multiplied starting armor. Fold in armor gained
  // after loading the build before scaling the total in either mode.
  const bolster = b.p.augment === 'bolster-bearicade'
  const fixed = bolster && b.p.conditions['augment-boris-bolster-bearicade-active']
  const start = (kind === 'physical' ? b.stats.physicalArmor : b.stats.magicalArmor) / (fixed ? 1.15 : 1)
  let armor = (start + blessings.blessingArmor(b, kind, t) + (b.mosh ?? 0)) * (1 + (b.buff.armor ?? 0))
  if (b.tower) armor *= towerArmor(b)
  if (fixed || (bolster && b.cells === 4 && b.cellsUntil > t)) armor *= 1.15
  if (b.mawUntil > t) armor *= 1 - b.mawShred
  if (b.tearUntil > t && !a.p.conditions['augment-narbash-percussive-tear']) armor *= 1 - 0.025 * b.tearStacks
  if (b.chilledUntil > t && !a.p.conditions['augment-aurora-hypothermia-active']) armor *= 0.85
  if (b.undyingUntil > t && !b.p.conditions.undying) armor *= 1.25
  if (b.terraUntil > t && !b.p.conditions.unyielding) armor += b.terraArmor
  if (b.rustUntil > t && !a.p.conditions.rust) armor *= 1 - b.rust
  if (kind === 'physical') {
    if (a.beam?.until > t && slot === 'basic') armor -= Math.max(0, armor - b.base.physicalArmor) * 0.25
    if (a.p.augment === 'hellfire-blast' && slot === 'basic' && fourthRound(a))
      armor -= 0.3 * Math.max(0, armor - b.base.physicalArmor)
    if (b.buckshotUntil > t) armor *= 0.85
    if (b.breach > t && !a.p.conditions.breach) armor *= 0.65
    if (b.lens > t && !a.p.conditions['augment-eden-focal-lens-active']) armor *= 0.75
    if (b.corrodeUntil > t && !a.p.conditions.corrode) armor *= 1 - 0.045 * b.corrode
  } else if (b.magnifyUntil > t && !a.p.conditions.magnify) armor *= 1 - 0.06 * b.magnify
  if (kind === 'magical' && b.shredUntil > t && !a.p.conditions['augment-morigesh-spirit-shred'])
    armor *= 1 - 0.035 * b.shredStacks
  if (kind === 'magical' && soulAura(a, b)) armor *= 0.85
  armor = support.supportArmor(b, t, armor, kind)
  if (kind === 'physical') {
    if (b.whirlUntil > t) armor *= 1 - b.whirlShred
    if (b.rendUntil > t) armor *= 1 - b.rend
  } else if (b.teslaUntil > t) armor *= 1 - 0.04 * b.tesla
  armor = gear.itemArmor(a, b, t, kind, armor, slot, critical)
  // A manual target modifier already applies in effectiveArmor for Boris.
  // His allies still need the reduction on the marked enemy.
  if (kind === 'physical' && b.savageShredUntil > t && !a.p.conditions['augment-boris-savage-shred-active'])
    armor *= 0.65
  return armor
}

// A wearer's current physical armor includes buffs and debuffs. No
// attacker's penetration or attack-specific reduction enters this value.
const neutralSource = { p: { conditions: {}, items: [] } }
function wearerArmor(actor, t) {
  return targetArmor(neutralSource, actor, 'physical', 'effect', t, false)
}

function mitigation(a, b, kind, slot, t, critical) {
  if (kind === 'true' || (a.p.hero === 'murdock' && slot === 'ultimate')) return 1
  const armor = targetArmor(a, b, kind, slot, t, critical)
  const net = penetratedArmor(a.p, a.build, kind, armor, a.armorMods)
  return 100 / (100 + Math.max(0, net - blessings.blessingPenetration(a, kind)))
}

function reflect(source, target, amount, t) {
  if (target.stoneUntil > t || target.buff.stasis) return
  const reflected = healthLoss(target, amount)
  if (!reflected) return
  source.damage += reflected
  contribution(source, target, t, heal)
  crestHit(source, target, t, 'true', 'effect', reflected, hit, heal)
}

// Resolve shield damage separately from the triggering hit's type. The
// bonus can consume the shield, but cannot itself spill into health.
function shieldDamage(a, b, raw, t) {
  const rate = gear.shieldBonus(a)
  if (!rate) return 0
  const shield = b.shields.reduce((total, s) => total + (s.until > t ? s.amount : 0), 0)
  if (!shield) return 0
  if (item(a, 'demon-edge')) a.demonicUntil = t + 2
  const power =
    raw *
    rate *
    blessings.blessingFactor(a, b, t, 'magical', 'effect') *
    multiplier(a, b, t, 'magical', 'effect')
  const afterArmor = power * mitigation(a, b, 'magical', 'effect', t, false)
  return Math.min(shield, gear.itemImpact(a, b, t, 'magical', 'effect', afterArmor))
}

function hit(a, b, raw, kind, t, slot = 'effect', critical = false, hide) {
  if (!raw || b.stoneUntil > t || b.hp <= 0 || b.buff.stasis) return 0
  // Flight avoids incoming strikes. Existing burns still tick.
  if (b.flightUntil > t && slot !== 'effect') return 0
  if (b.pact) updatePact(b, t)
  if (a.p.augment === 'critical-override' && slot !== 'basic' && slot !== 'effect') {
    const factor = rollAbilityCrit(a, slot, t, a.rng)
    raw *= factor
    critical = factor > 1
  }
  if (minor(b, 'brace') && b.braceUntil == null) b.braceUntil = t + 2.5
  let power = raw * blessings.blessingFactor(a, b, t, kind, slot) * multiplier(a, b, t, kind, slot)
  if (slot !== 'effect' && minor(b, 'thick-hide')) {
    // Blessing 23182 applies once per ability against each target. Carry
    // unused reduction into the next hit, before armor and shields.
    const remaining = hide?.get(b) ?? 5 + b.p.level
    const blocked = Math.min(power, remaining)
    hide?.set(b, remaining - blocked)
    power -= blocked
  }
  const mitigated = power * mitigation(a, b, kind, slot, t, critical)
  // Armor prevention and spent shield capacity only. Lost HP, deferred
  // damage and the unused part of each shield earn no absorption credit.
  if (b.absorbed != null) b.absorbed += power - mitigated
  let incoming = gear.itemImpact(a, b, t, kind, slot, mitigated, critical)
  if (incoming > 0 && b.shields.length) incoming += shieldDamage(a, b, raw, t)
  // Acacia's true damage bypasses physical modifiers. Combine before
  // shields so one swing applies Thorns and damage-triggered items once.
  if (slot === 'basic' && a.p.hero === 'adele')
    incoming += hitValue(a.basics[1], a, b) * blessings.blessingFactor(a, b, t, 'true', slot)
  if (incoming > 0 && a.tower) towerAggro(a, b, t)
  if (incoming > 0 && b.p.hero === 'steel') b.steelAt = t + 10 - Math.floor((b.p.level - 1) / 5)
  const lost = healthLoss(b, blessings.blessingDelay(a, b, incoming, t, slot))
  // Capture the lethal hit before attached item damage or executes run.
  const soulKill = !b.hp && a.p.hero === 'sevarog' && slot !== 'basic' && slot !== 'effect'
  if (lost) {
    if (a.p.hero === 'akeron') pactHit(a, t, slot, !b.hp)
    if (b.p.hero === 'akeron') pactHit(b, t, 'received')
    blessings.blessingDamage(a, b, t, kind, slot, lost, protect)
  }
  a.damage += lost
  if (a.p.hero === 'kira' && a.p.ranks.primary && lost && slot !== 'effect' && slot !== 'primary') {
    a.vengeance ??= new Map()
    const stacks = vengeance(a, b, t) + (slot === 'alternative' ? 3 : 1)
    a.vengeance.set(b, { stacks, until: t + 3.5 })
  }
  if (a.primal && lost && b.hp > 0 && slot !== 'effect') {
    b.blazeOwner = a
    b.blazeUntil = t + 4
  }
  thresholdCleanse(b, t)
  if (b.buff.reflect && a.hp > 0) reflect(b, a, power * b.buff.reflect, t)
  if (b.hp > 0 && item(a, 'vanquisher') && fraction(b) < 0.05) {
    a.damage += b.hp
    b.hp = 0
  }
  if (lost) {
    if (b.howl?.until > t) b.howl.loss += lost
    if (slot !== 'effect') support.supportDamage(a, b, t, kind, slot, lost, heroEffects)
    hero.heroDamage(a, b, t, slot, lost, heroEffects)
    if (!b.hp && !b.reviveAt && !b.revivalAt) support.supportRevive(b, t)
    if (!b.revivalAt) gear.itemDamage(a, b, t, kind, slot, lost, itemEffects)
  }
  if ((lost || !b.hp) && !b.revivalAt) contribution(a, b, t, heal)
  if (soulKill && b.takedownAt === t) gainSoul(a)
  if (lost || slot === 'basic') crestHit(a, b, t, kind, slot, lost, hit, heal, hide)
  heal(a, lost * drainRatio(a, kind, slot, t), t)
  if (lost && b.p.hero === 'sevarog') reflectSouls(b, a, lost, t, reflect)
  if (a.p.hero === 'eden' && slot === 'basic') edenHeat(a, t, slot, lost)
  return lost
}

function proc(a, b, t) {
  blessings.blessingRust(a, b, t)
  if (a.corrodes) {
    b.corrode = b.corrodeUntil > t ? Math.min(6, b.corrode + 1) : 1
    b.corrodeUntil = t + gear.corrodeDuration
  }
  if (eternal(a, 'weald') && fraction(b) < 0.3 && (a.ready.get(b) ?? 0) <= t) {
    hit(
      a,
      b,
      (4 + Math.floor(Math.max(0, a.stats.attackSpeed - a.base.attackSpeed) / 30)) * (7 + a.p.level),
      'true',
      t,
    )
    a.ready.set(b, t + 10)
  }
}

function mechadrive(a, t, onHit) {
  if (minor(a, 'mechadrive') && refundSlot(a, t, 'secondary', null, 0.1 * onHit))
    a.refunds = (a.refunds ?? 0) + 1
}

function onBasic(a, b, t, damage, crit, onHit) {
  if (eternal(a, 'vermis')) {
    a.combo = a.combo.filter((r) => r.time >= t - 2.5 && r.target === b)
    a.combo.push({ time: t, target: b })
    if (a.combo.length >= 3) {
      hit(a, b, (25 + 7 * a.p.level) * onHit, 'physical', t)
      a.procs++
      a.combo = []
    }
  }
  if (eternal(a, 'thraex')) {
    a.mark = b
    a.markUntil = t + 3
  }
  if (eternal(a, 'krix') && (a.ready.get(b) ?? 0) <= t) {
    const scale = a.melee ? 1 : 0.4
    a.max += 5 * scale
    const amount = Math.max(0.02 * a.max, 10 + (50 * (a.p.level - 1)) / 17) * scale
    heal(a, hit(a, b, amount, 'true', t), t)
    a.ready.set(b, t + 8 - (4 * (a.p.level - 1)) / 17)
  }
  if (minor(a, 'iron-will')) heal(a, damage * (crit ? 0.06 : 0.03), t)
  mechadrive(a, t, onHit)
  if (item(a, 'tainted-rounds')) b.blight = Math.max(b.blight ?? 0, t + 3)
  if (item(b, 'tainted-guard')) {
    a.blight = Math.max(a.blight ?? 0, t + 3)
    // Blighted Thorns (86541) deals magic damage. Patch 1.10 specifies bonus armor.
    const armor = Math.max(0, wearerArmor(b, t) - (b.base.physicalArmor ?? 0))
    burn(a, b, 'thorns', (30 + 0.3 * armor) * (b.itemFactor ?? 1), t, 3, 'magical')
  }
  if (a.p.hero === 'grux') {
    burn(b, a, 'bleed', hitValue(a.passive, a, b), t, 5, 'physical', 6)
    if (a.hasteUntil > t) hero.warlord(a, b, t)
  }
  if (a.p.hero === 'sparrow') relentless(a, b, t, hit)
  a.last = b
  proc(a, b, t)
}

// A hit and its damage riders see the same pre-hit crit chance. Dust Devil
// and Plasma Blade both refresh a three-second timer on hero contact.
function stackAttackItems(a, t, crit) {
  const active = a.stackUntil > t
  if (item(a, 'dust-devil')) a.dust = Math.min(5, (active ? a.dust : 0) + (crit ? 2 : 1))
  if (item(a, 'plasma-blade')) a.plasma = Math.min(plasmaStacks, (active ? a.plasma : 0) + 1)
  a.stackUntil = t + plasmaDuration
}

function burn(target, owner, key, total, t, duration, kind, limit = 1) {
  const existing = target.burns.filter((x) => x.key === key && x.owner === owner)
  if (existing.length >= limit) target.burns.splice(target.burns.indexOf(existing[0]), 1)
  target.burns.push({ owner, key, kind, dps: total / duration, until: t + duration })
}

// A miss still empties a chamber. Direct hits outside the timed fight
// have no separate attempt counter.
function fourthRound(a) {
  return (a.attempts || a.shots) % 4 === 0
}

export function basic(a, b, t, random, enemies = []) {
  a.now = t
  a.rng ??= random
  if (!b.hp || b.buff.stasis || b.stoneUntil > t || b.flightUntil > t) return
  if (!a.melee && (shieldBlocks(a, b, t, enemies, 'basic') || windBarrier(a, b, t, hit))) return
  if (hero.deflect(b, t)) return
  gear.itemBasicReceived(b, t)
  a.shots++
  const beam = a.beam?.until > t
  const fourth = a.p.hero === 'revenant' && fourthRound(a)
  const crit = !beam && gear.itemCrit(a, b, t, fourth || random() < critChance(a, t))
  const unleashed = unleashing(a, t)
  const triple = a.burstUntil > t
  const pair = a.p.hero === 'twinblast' && !triple
  const normal = pair ? lunariOnHit : a.p.hero === 'eden' ? edenOnHit(a) : 1
  const onHit = triple ? 0.6 : unleashed ? 0.65 : beam ? 0.14 : normal
  const base = unleashed ? hitValue(a.unleash.row, a, b) : basicHit(a, b)
  const critFactor = crit ? critMultiplier(a.p) : 1
  const hellfireRank = a.p.ranks.alternative ?? 0
  const core = base * (triple ? 1.425 : 1)
  let raw = core * critFactor
  if (!beam) {
    a.combatCritAttempts = (a.combatCritAttempts ?? 0) + 1
    if (crit) {
      a.combatCritHits = (a.combatCritHits ?? 0) + 1
      // Precision alone on basic damage, before armor, on-hits and flat riders.
      if (item(a, 'imperator')) {
        const boost = fourth && a.p.augment === 'hellfire-blast' ? 1.07 : 1
        a.imperatorBonus = (a.imperatorBonus ?? 0) + (core * imperatorPoints * boost) / 100
      }
    }
  }
  if (fourth) {
    raw += (b.max - b.hp) * (0.05 + 0.01 * hellfireRank + 0.0002 * (a.stats.magicalPower ?? 0))
    if (a.p.augment === 'hellfire-blast') raw *= 1.07
    a.attackSlowUntil = t
    const boost = a.formulas?.find((row) => row.label === 'Fourth-shot movement speed (%)')
    if (boost && !a.p.minors.includes('broken-wings')) {
      a.fourthSpeed = boost.value / 100
      a.fourthSpeedUntil = t + 2
    }
    log(a, 'Fourth round critically struck')
  }
  if (a.p.hero === 'skylar') raw = starfire(a, b, t, raw)
  const grim = a.p.hero === 'grim-exe'
  if (grim) raw = inverter(a, b, t, raw, critFactor, enemies, hit)
  const empowered = a.hallowed > 0
  if (empowered) {
    a.hallowed--
    raw += hitValue(a.passive, a, b)
  }
  const bounceDamage = raw
  if (a.p.hero === 'murdock' && a.shots % 6 === 0) {
    raw += hitValue(a.passive, a, b)
    a.interactions?.add('Shots Fired charged hit')
    if (a.p.augment === 'justices-reach') pierce(a, b, t, raw, enemies, hit)
  }
  // Snapshot current health before the hit. Eviscerator, Sky Splitter and
  // Resolution are physical procs, even on a critical hit or Grim's Inverter.
  const rider = physicalRiders(a, b) * onHit
  const damage = hit(a, b, raw, grim ? 'magical' : 'physical', t, 'basic', crit)
  if (rider) hit(a, b, rider, 'physical', t)
  if (a.libellus?.length) releaseTome(a, b, t, hit)
  if (grim && damage) pulsefire(a, b, t, hit)
  if (a.p.hero === 'skylar' && damage) missile(a, b, t, hit)
  if (a.p.hero === 'aurora') auroraBasic(a, b, t, damage, enemies, hit)
  if (a.p.hero === 'howitzer') howitzerBasic(a, b, t, enemies, hit)
  if (a.p.hero === 'morigesh' && damage) dagger(a, b, t)
  onBasic(a, b, t, damage, crit, onHit)
  triggerItems(a, b, t, 'basic', hit, burn, onHit, crit, itemEffects, enemies)
  if (!pair) stackAttackItems(a, t, crit)
  if (a.p.hero === 'khaimera') khaimeraBasic(a, b, t, enemies, bounceDamage, hit)
  blessings.blessingBasic(a, b, t, raw, onHit, random, hit, heal, pair ? 1 : onHit)
  if (pair && b.hp && a.hp) {
    // The core already includes both bullets. Re-read health and item
    // charges for the second on-hit before granting per-attack stacks.
    hit(a, b, physicalRiders(a, b) * onHit, 'physical', t)
    mechadrive(a, t, onHit)
    triggerItems(a, b, t, 'basic', hit, burn, onHit, crit, secondBullet, enemies)
    blessings.blessingBasic(a, b, t, raw, onHit, random, hit, heal, 0)
  }
  if (pair) stackAttackItems(a, t, crit)
  if (triple) {
    a.burstUntil = 0
    extraOnHit(a, b, t, 0.6, crit, repeatedHit)
    extraOnHit(a, b, t, 0.6, crit, repeatedHit)
    log(a, 'Triple burst applied on-hits')
  }
  hero.heroBasic(a, b, t, crit, damage, heroEffects, enemies)
  if (empowered) bounce(a, b, bounceDamage, t, enemies, hit)
}

function immobilize(a, b, t) {
  if (a.replicaReady > t) a.replicaReady = Math.max(t, a.replicaReady - 4)
  gear.itemControl(a, b, t, itemEffects)
  if (minor(a, 'crush') && (a.ready.get(b) ?? 0) <= t) {
    hit(a, b, 0.08 * b.max, 'physical', t)
    a.ready.set(b, t + 8)
  }
  if (minor(a, 'festering-wounds')) b.blight = t + 3
  if (item(a, 'spectral-schematics')) hit(a, b, (40 + 0.05 * b.hp) * a.itemFactor, 'magical', t)
  if (item(a, 'dynamo')) b.dynamoUntil = t + 2.5
  if (item(b, 'absolution') && !(b.braveryReady > t)) {
    b.braveryUntil = t + 3
    b.braveryReady = t + 45
  }
  if (item(b, 'unbroken-will')) b.undyingUntil = t + 2.5
  if (b.p.hero === 'rampage') b.rampageUntil = t + 4
  if (minor(b, 'resonant-repair')) b.repairUntil = t + 4
}

export function crest(a, b, t, allies, enemies = [b]) {
  a.now = t
  return activateCrest(a, b, t, allies, enemies, { hit, heal, protect, immobilize })
}

function resetSkills(a, t) {
  for (const key of ['primary', 'secondary', 'alternative']) a.cd[key] = t
  a.doubleCharges = undefined
  a.restock = undefined
  a.grenades = undefined
  a.resets++
}

function creditBlessingDamage(from, to, time) {
  contribution(from, to, time, heal)
}

export function upkeep(a, t, dt, enemies = []) {
  rotationTick(a, t)
  a.now = t
  if (a.pact) updatePact(a, t)
  gear.itemTick(a, t, dt, enemies, itemEffects)
  if (a.explosions?.length) dissonance(a, t, enemies, hit)
  if (a.heat && a.decayAt <= t) a.heat = Math.max(0, a.heat - dt * 30)
  // Heal for the interval that just elapsed, including the final tick of
  // Nyr Warboots. Other buff effects expire before the next action.
  const crestRegen = a.buff.regen ?? 0
  if (a.buffs.length) {
    a.buff = {}
    a.buffs = a.buffs.filter((buff) => {
      if (buff.until > t) {
        Object.assign(a.buff, buff.values)
        return true
      }
      if (buff.values.reset) {
        resetSkills(a, t)
        a.mana += 0.2 * ((a.stats.mana ?? 0) - a.mana)
      }
      return false
    })
  }
  if (a.debuffUntil <= t) a.debuff = {}
  if (a.shields.length) a.shields = a.shields.filter((s) => s.until > t && s.amount > 0)
  if (a.burns.length) {
    for (const burn of a.burns)
      if (t <= burn.until && hit(burn.owner, a, burn.dps * dt, burn.kind, t))
        blessings.blessingDot(burn.owner, a, t)
    a.burns = a.burns.filter((s) => s.until > t)
  }
  if (a.blazeUntil >= t && a.blazeOwner) {
    const dps = (30 + 2 * a.blazeOwner.p.level) * (a.hp < a.max * 0.25 ? 1.5 : 1)
    hit(a.blazeOwner, a, dps * dt, 'true', t)
  }
  if (a.rampageUntil >= t) heal(a, (a.max * 0.03 * dt) / 4, t)
  if (a.repairUntil >= t) heal(a, (a.max * 0.035 * dt) / 4, t)
  thresholdCleanse(a, t)
  if (t > 0) heal(a, ((a.stats.healthRegen ?? 0) + blessings.blessingRegen(a) + crestRegen) * dt, t)
  if (eternal(a, 'aion')) a.aion = a.aion.filter((until) => until > t)
  a.mana = Math.min(
    a.stats.mana ?? 0,
    a.mana + ((a.stats.manaRegen ?? 0) + Math.max(0, a.aion.length - (a.p.conditions.aionCasts ?? 0))) * dt,
  )
  potionTick(a, t, dt, heal)
  blessings.blessingTick(a, t, dt, heal, protect, healthLoss, creditBlessingDamage)
  crestTick(a, t, dt, enemies, hit, heal)
  if (a.blooms?.length) {
    const plant = a.spells.find((s) => s.slot === 'alternative')
    for (const seed of a.blooms) {
      growth(context(a, seed, plant, seed.at, a.rng, 1, a.allies ?? [a], enemies, castEffects(a.minute ?? 0)))
      log(a, 'Nature’s Vengeance spawned Untamed Growth')
    }
    a.blooms = []
  }
  tickTimeline(a, t)
  hero.heroTick(a, t, dt, heroEffects)
  if (a.freeHeresies && a.hp && !a.buff.stasis) {
    // Resolve only the pickups already earned. A kill from this pulse
    // may grant another activation on the next tick, never recursively.
    const count = a.freeHeresies
    a.freeHeresies = 0
    const spell = a.spells.find((s) => s.slot === 'ultimate')
    for (let i = 0; i < count && spell && a.hp; i++) {
      const effects = castEffects(a.minute ?? 0)
      combos.serath(context(a, a, spell, t, a.rng, 1, a.allies ?? [a], enemies, effects))
      log(a, 'Fallen Grace activated Heresy')
    }
  }
  if (a.trapOwners?.size) checkTraps(a, t)
  if (a.pendingHits?.length) {
    a.pendingHits = a.pendingHits.filter(({ at, impact }) => {
      if (at > t) return true
      if (a.hp && !a.buff.stasis) impact(t)
      return false
    })
  }
  if (a.p.hero === 'khaimera') khaimeraUpkeep(a, t, dt, heal)
  if (a.curse || a.swarm || a.pestilence) morigeshTick(a, t, hit)
  if (a.phaseLink || a.flux || a.catalyst || a.lance) phaseUpkeep(a, t, dt, heal)
  if (a.drums && !a.drums(t)) a.drums = null
  if (a.frost || a.iceEvents || a.ring) auroraTick(a, t, dt, hit)
  if (a.p.hero === 'howitzer') howitzerUpkeep(a, t)
  a.grenade?.(t)
  if (a.soulstorm) {
    if (!a.hp || a.buff.stasis || a.ccUntil > t || a.silenceUntil > t) a.soulstorm = null
    else a.soulstorm.tick(t)
  }
}

export function pulses(a, b, t, distance) {
  if (item(a, 'fire-blossom') && distance < 550 && t >= a.flame) {
    const damage = 15 + 0.01 * (a.max - a.base.health)
    hit(a, b, damage * (1 + 0.05 * Math.min(8, a.flames++)) * a.itemFactor, 'magical', t)
    a.flame = t + 1
  }
}

// The simulator can direct these skills to one ally. Team crests always
// use all living teammates and self-only effects never transfer.
export function canDirectAid(p, slot) {
  if (p.augment === 'wardens-leash' && (slot === undefined || slot === 'alternative')) return true
  if (p.hero === 'maco') return slot !== 'secondary'
  return (
    ['muriel', 'faith', 'zinx', 'phase'].includes(p.hero) ||
    (p.hero === 'dekker' && p.augment === 'polarity-strike')
  )
}

export function preferredRecipient(a, allies, spell) {
  if (a.aidFocus == null || !spell.sustain || !canDirectAid(a.p, spell.slot)) return
  const recipient = allies.find((x) => x !== a && x.index === a.aidFocus && x.hp > 0)
  if (recipient && (recipient.hp < recipient.max || spell.rows.some((r) => r.kind === 'shield')))
    return recipient
}

function allyTarget(a, allies, spell) {
  const preferred = preferredRecipient(a, allies, spell)
  if (preferred) return preferred
  const infuse = a.p.hero === 'zinx' && spell.slot === 'alternative'
  if (!infuse && (!a.support || !canDirectAid(a.p, spell.slot))) return a
  const candidates = allies.filter((x) => x.hp > 0 && (!infuse || x !== a))
  return candidates.length ? candidates.reduce(low) : null
}

function aid(a, recipient, row, value, t) {
  if (!recipient) return
  if (row.kind === 'heal') {
    const infuse = a.p.hero === 'zinx' && row.slot === 'alternative'
    heal(recipient, value * (infuse ? 1 + 0.5 * (1 - fraction(recipient)) : 1), t, a)
  } else {
    const duration =
      a.p.hero === 'maco' || a.p.augment === 'polarity-strike'
        ? 3.5
        : a.p.hero === 'muriel'
          ? row.slot === 'ultimate'
            ? 2.5
            : 4
          : 3
    protect(recipient, value, t + duration, a, t)
    if (a.p.augment === 'circuit-reset' && row.slot === 'secondary') circuitReset(recipient, t)
  }
  if (a !== recipient && item(a, 'everbloom')) recipient.everbloomUntil = t + 2
}

// Ricochet finds the next closest live hero from the last impact. All
// bounces share the first hit roll and resolve within that simulation tick.
function ricochet(a, b, spell, t, enemies, effects) {
  const maxRange = a.p.augment === 'disc-of-demise' ? 650 * 1.25 : 650
  const bounce = { ...spell, stun: spell.stun / 2 }
  const seen = new Set([b])
  let last = b
  while (seen.size < 6) {
    let next
    let range = Infinity
    for (const candidate of enemies) {
      if (seen.has(candidate) || !candidate.hp || candidate.hidden > t || candidate.buff.stasis) continue
      const distance = gap(candidate, last)
      if (distance <= maxRange && distance < range) {
        next = candidate
        range = distance
      }
    }
    if (!next) return
    seen.add(next)
    resolveSpell(a, next, bounce, t, { landed: true }, effects)
    last = next
  }
}

// Delayed impacts keep their cast's own budget even if the same spell
// is already casting again. Basics and item procs still use hit directly.
function castEffects(minute) {
  const hide = new Map()
  let first = true
  // Keep the first on-hit separate from the first spell hit. One cast
  // can land on several heroes or keep firing after another cast starts.
  let riders = addedHit
  let targets
  // Resolve Energy Shield at first hostile contact. Reuse that decision
  // for marks, control, follow-up hits and delayed phases on the same target.
  let contacts
  const blocked = (target, time) => {
    if (target.flightUntil > time) return true
    if (contacts?.has(target)) return contacts.get(target)
    if (target.p.hero !== 'grim-exe' && !gear.canWard(target) && !(target.fengWard > time)) return false
    contacts ??= new Map()
    if (!contacts.has(target))
      contacts.set(
        target,
        hero.parry(target, time) || blockSpell(target, time, heal) || gear.itemWard(target, time),
      )
    return contacts.get(target)
  }
  return {
    protect,
    burn,
    onHit(a, b, t, factor, crit) {
      extraOnHit(a, b, t, factor, crit, riders)
      riders = repeatedHit
    },
    effect: hit,
    blocked,
    hit(a, b, raw, kind, t, slot, critical) {
      if (slot && blocked(b, t)) return 0
      const damage = hit(a, b, raw, kind, t, slot, critical, hide)
      if (damage && slot && slot !== 'effect' && slot !== 'basic') {
        if (first && a.p.hero === 'gadget') hero.gainFDA(a, 5)
        blessings.blessingSpell(a, b, t, first, heal)
        first = false
      }
      // Vesh scales with each actual ability hit, even on a channel.
      // Item triggers still run once per spell and target.
      if (damage && slot && slot !== 'effect' && slot !== 'basic' && eternal(a, 'vesh')) {
        targets ??= new Set()
        const extra = targets.has(b) ? 0 : blessings.mindRot(a, b)
        targets.add(b)
        burn(b, a, 'vesh', damage * (0.07 + 0.0035 * minute) + extra, t, 3, 'true', Infinity)
      }
      return damage
    },
    healthLoss,
    heal,
    clearAntiHeal,
    spellEffects,
    immobilize,
  }
}

export function cast(a, b, spell, t, rng, accuracy, allies, minute, enemies) {
  a.now = t
  a.rng ??= rng
  const { slot, cost, cooldown } = spell
  if (a.p.hero === 'morigesh' && slot === 'ultimate') {
    b = curseTarget(a)
    if (!b) return
  }
  const phase = a.p.hero === 'phase'
  if (phase && slot === 'alternative' && !phaseReady(a, spell, b, t, allies)) return
  const dusk = a.p.hero === 'kira' && slot === 'primary'
  if (dusk && !vengeance(a, b, t)) return
  if (!hero.canStart(a, spell, t)) return
  if (slot === 'ultimate' && a.reloadUntil > t) a.reloadUntil = 0
  const effects = castEffects(minute)
  const free = a.p.hero === 'feng-mao' && slot === 'ultimate' && a.shatterUntil > t
  if (free) a.shatterUntil = 0
  const waltz = a.p.augment === 'kinetic-waltz' && a.melee && slot === 'primary'
  const duration = a.p.augment === 'natural-infusion' ? infusionCooldown(a, spell, t) : cooldown
  const trap = a.p.hero === 'murdock' && slot === 'primary'
  if (trap) spendTrap(a, t, duration)
  else a.cd[slot] = t + duration * (waltz ? 0.7 : 1)
  a.casts++
  if (a.castsBySlot) a.castsBySlot[slot] = (a.castsBySlot[slot] ?? 0) + 1
  if (a.openingCasts?.length < 4) {
    const event = { slot, time: t - a.arrival }
    if (a.p.hero === 'eden') event.form = (slot === 'secondary' ? !a.melee : a.melee) ? 'Melee' : 'Ranged'
    if (a.p.hero === 'wukong') event.form = a.spells[0]?.spirit ? 'Spirit' : 'Body'
    a.openingCasts.push(event)
  }
  if (a.p.hero === 'eden' && slot === 'ultimate') {
    a.heat = 0
    log(a, 'Limit Break · 300 Heat')
    if (a.p.augment === 'limit-break-echo') {
      resetSkills(a, t)
      log(a, 'Limit Break reset basic cooldowns')
    }
  } else if (!free) a.mana = Math.max(0, a.mana - cost)
  if (eternal(a, 'aion') && a.aion.length < 5) a.aion.push(t + 8)
  if (a.p.hero === 'faith' && a.p.augment === 'libellus') storeTome(a, t)
  gear.itemCast(a, spell, t, enemies ?? [b], itemEffects)
  blessings.blessingCast(a, spell, t, allies, enemies ?? [b], protect)
  hero.prepareCast(a, b, spell, t, enemies)
  if (a.tower && a.p.hero === 'terra' && slot === 'ultimate') suppressTower(a, t, spell.rank)
  if (a.hp <= 0) return
  if (a.p.hero === 'eden' && slot === 'secondary') return shiftEden(a)
  if (shieldBlocks(a, b, t, enemies, slot)) return
  const recipient = spell.sustain ? allyTarget(a, allies, spell) : a
  const healingGem =
    a.p.hero === 'maco' &&
    slot === 'primary' &&
    (a.support || recipient !== a) &&
    recipient.hp < recipient.max
  if (a.p.hero === 'grim-exe' && slot === 'alternative') {
    a.energyShield = { until: t + 1.5, rows: spell.rows }
    return
  }
  // Count only primary attempts, excluding healing gems and secondary bounces.
  const friendly =
    (a.p.hero === 'wukong' && (slot === 'ultimate' || slot === 'primary')) ||
    (phase && (slot === 'alternative' || slot === 'ultimate')) ||
    (a.p.hero === 'skylar' && (slot === 'alternative' || slot === 'secondary')) ||
    (a.p.hero === 'murdock' && slot === 'secondary') ||
    (a.p.hero === 'narbash' && slot === 'primary') ||
    (a.p.hero === 'khaimera' && slot === 'primary')
  if (a.targets && !friendly && !spell.healOnly && !healingGem && spell.control?.kind !== 'cleanse')
    a.targets[b.index]++
  if (a.p.hero === 'narbash')
    return narbashCast(a, b, spell, t, rng, accuracy, allies, enemies ?? [b], effects)
  if (a.p.hero === 'aurora') return auroraCast(a, b, spell, t, rng, accuracy, enemies ?? [b], effects)
  if (a.p.hero === 'howitzer') return howitzerCast(a, b, spell, t, rng, accuracy, enemies ?? [b], effects)
  if (a.p.hero === 'skylar') return skylarCast(a, b, spell, t, rng, accuracy, enemies ?? [b], effects)
  if (a.p.hero === 'murdock' && slot === 'secondary') {
    a.sirens = a.sirenUntil > t ? Math.min(5, a.sirens + 1) : 1
    a.haste = hitValue(spell.rows[0], a, a) * a.sirens
    a.sirenUntil = a.hasteUntil = t + 4
    return
  }
  if (phase) return phaseCast(a, b, spell, t, rng, accuracy, allies, enemies ?? [b], effects)
  if (a.p.hero === 'khaimera') return khaimeraCast(a, b, spell, t, rng, accuracy, enemies ?? [b], effects)
  if (a.p.hero === 'morigesh') return morigeshCast(a, b, spell, t, rng, accuracy, enemies ?? [b], effects)
  if (a.p.hero === 'yurei') return yureiCast(a, b, spell, t, rng, accuracy, enemies ?? [b], effects)
  if (dusk) {
    let killed = false
    for (const target of enemies ?? [b]) {
      const stacks = vengeance(a, target, t)
      if (!stacks || !target.hp || target.buff.stasis) continue
      // One damage event per marked hero. Apply flat defenses only once.
      const raw = spell.rows.reduce(
        (sum, row) => sum + hitValue(row, a, target) * (row.perVengeanceStack ? stacks : 1),
        0,
      )
      if (!effects.blocked(target, t)) slow(target, t, 0.3, 1.5)
      const dealt = effects.hit(a, target, raw, 'physical', t, slot)
      a.vengeance.delete(target)
      if (!target.hp && target.takedownAt === t) killed = true
      if (dealt) spellEffects(a, target, spell, t)
    }
    if (killed) {
      a.cd.primary = t
      a.mana = Math.min(a.stats.mana, a.mana + 0.35 * cost)
      a.resets++
    }
    return
  }
  const handler = handlers[a.p.hero]
  if (handler) {
    const ctx = context(a, b, spell, t, rng, accuracy, allies, enemies ?? [b], effects)
    if (handler({ ...ctx, recipient, healingGem })) return
  }
  // GTFO and melee Talon Drive lock onto a hero. Axiom Strike's
  // nearby spins can still connect when the aimed lightning misses.
  const claws = a.p.hero === 'eden' && a.melee
  const targeted = (a.p.hero === 'grim-exe' && slot === 'ultimate') || (claws && slot === 'alternative')
  const landed = targeted || (rng() < accuracy && !healingGem)
  const impact = (time, target = b) =>
    resolveSpell(a, target, spell, time, { landed, recipient, healingGem, waltz }, effects)
  if (slot === 'ultimate' && (a.p.hero === 'murdock' || a.p.hero === 'grim-exe' || a.p.hero === 'eden')) {
    // Murdock's time to fire comes from 1.4. GTFO and Limit Break
    // describe a short channel without a duration, so estimate those.
    const eden = a.p.hero === 'eden'
    const until = t + (eden ? 0.25 : a.p.hero === 'murdock' ? 0.667 : 0.5)
    schedule(
      a,
      until,
      (time) => {
        if (eden) a.channelUntil = time + (a.melee ? 2.4 : 1)
        if (active(b, time)) impact(time)
      },
      1,
      0,
      { until, slot },
    )
    return
  }
  if (trap) {
    if (landed) placeTrap(a, b, enemies ?? [b], spell, t, (target, time) => impact(time, target))
    return
  }
  if (spell.control?.delay) {
    if (landed) {
      const travel = spell.control.speed ? gap(a, b) / spell.control.speed : 0
      b.pendingHits ??= []
      b.pendingHits.push({ at: t + spell.control.delay + travel, impact })
    }
    return
  }
  impact(t)
  if (landed && a.p.hero === 'zinx' && slot === 'primary' && enemies?.length > 1)
    ricochet(a, b, spell, t, enemies, effects)
}

function resolveSpell(
  a,
  b,
  spell,
  t,
  { landed, recipient = undefined, healingGem = undefined, waltz = undefined },
  effects,
) {
  const { slot, cooldown, rows } = spell
  const spin = a.p.hero === 'eden' && a.melee && slot === 'primary' && gap(a, b) <= 550
  if (
    (landed || spin) &&
    (spell.stun ||
      (spell.control && spell.control.kind !== 'cleanse') ||
      rows.some((row) => ['magical', 'physical', 'true'].includes(row.kind))) &&
    effects.blocked(b, t)
  )
    return
  if (spell.control?.kind === 'cleanse') {
    cleanse(a, t)
    if (a.p.hero === 'terra') {
      a.terraUntil = t + spell.control.duration[Math.min(spell.rank, 3) - 1]
      a.terraTenacity = rows.find((row) => row.label === 'Active tenacity')?.value ?? 0
      a.terraArmor = rows.find((row) => row.label === 'Active armor')?.value ?? 0
    }
  }
  if (landed) {
    if (a.p.hero === 'eden') edenContact(a, b, slot, t)
    if (applyControl(a, b, spell, t)) immobilize(a, b, t)
    if (slot === 'primary' && a.p.augment === 'disc-of-demise') a.cd.primary -= (a.cd.primary - t) * 0.12
    if (slot === 'primary' && a.p.augment === 'photon-efficiency') a.cd.primary -= cooldown * 0.15
  }
  let dealt = 0
  for (const row of rows) {
    if (row.kind === 'heal' || row.kind === 'shield') {
      if (a.p.hero === 'maco' && (slot === 'primary' ? !healingGem : !landed)) continue
      if (recipient) aid(a, recipient, row, hitValue(row, a, recipient), t)
      continue
    }
    const value = hitValue(row, a, b)
    if (row.label.toLowerCase().includes('attack speed')) {
      a.haste = value
      a.hasteUntil = t + (a.p.hero === 'zarus' ? 3.5 : 4)
    }
    const contact = row.label === 'Melee spin' ? spin : landed
    if (contact && ['magical', 'physical', 'true'].includes(row.kind)) {
      const buckshot = a.p.hero === 'murdock' && slot === 'alternative'
      const falloff = buckshot ? 1 - 0.5 * Math.min(1, gap(a, b) / buckshotRange) : 1
      const hits = hitsPerCast(a, spell, row)
      const damage = effects.hit(a, b, value * hits * falloff * (waltz ? 0.9 : 1), row.kind, t, slot)
      dealt += damage
      if (a.p.hero === 'eden') edenHeat(a, t, slot, damage, hits)
      if (buckshot) b.buckshotUntil = t + 4
    }
  }
  if (dealt) spellEffects(a, b, spell, t, waltz)
}

function spellEffects(a, b, spell, t, waltz) {
  const { slot, cooldown } = spell
  if (a.p.hero === 'grim-exe') pulsefire(a, b, t, hit)
  if (a.p.augment === 'focal-lens' && !a.melee && slot === 'primary') {
    b.lens = t + 4
    a.cd.primary -= 0.1 * cooldown
  }
  if (waltz && !a.p.conditions['augment-eden-kinetic-waltz-active']) a.waltzUntil = t + 1.5
  if (slot === 'ultimate' && minor(a, 'breach')) b.breach = t + 4
  if (a.extra) hit(a, b, a.extra, 'magical', t)
  if (item(a, 'megacosm')) burn(b, a, 'star', gear.megacosmDamage(b) * a.itemFactor, t, 3, 'magical')
  if (item(a, 'magnify')) {
    b.magnify = b.magnifyUntil > t ? Math.min(5, b.magnify + 1) : 1
    b.magnifyUntil = t + gear.magnifyDuration
  }
  proc(a, b, t)
  triggerItems(a, b, t, 'ability', hit, burn, 1, false, itemEffects, a.foes ?? [b], slot)
  // Instant Reload also counts kills from the orb's immediate effects
  // (including Combustion). The execute threshold applies to GTFO itself.
  if (a.p.augment === 'instant-reload' && slot === 'ultimate' && !b.hp && b.takedownAt === t) {
    a.reloadUntil = t + 8
    log(a, 'GTFO kill unlocked a recast')
  }
}

export function attackInterval(a, t) {
  if (a.beam?.until > t) return 0.1
  if (unleashing(a, t)) return 1 / (item(a, 'cursed-ring') ? 4 : 3)
  // Undo the preview multiplier locally so live bonuses enter the same
  // calculation as earned stacks. The shared loadout stays untouched.
  if (a.fixedSpeed > 1) a = { ...a, stats: { ...a.stats, attackSpeed: a.stats.attackSpeed / a.fixedSpeed } }
  let speed =
    (a.cycloneSpeed ?? 0) +
    (a.buff.speed ?? 0) +
    (a.hasteUntil > t ? a.haste : 0) +
    (a.stackUntil > t ? 3 * a.dust : 0)
  if (a.flux?.until > t) speed += a.flux.speed
  if (a.sentry) speed += sentrySpeed(a, t)
  if (
    a.frost?.until > t &&
    a.p.augment === 'frozen-fury' &&
    !a.p.conditions['augment-aurora-frozen-fury-active']
  )
    speed += 10 + 8 * Math.floor((a.p.level - 1) / 5)
  if (a.hallowed > 0) speed += hallowedSpeed(a)
  if (minor(a, 'furor') && t < 4 && !a.p.conditions['minor-xyris-0-furor-active'])
    speed += 0.175 * a.stats.attackSpeed
  if (['eden', 'revenant', 'legion'].includes(a.p.hero))
    return 1 / (a.stats.attackRate ?? 1) / (a.rallySelf && a.rallyUntil > t ? 1 + a.rallySpeed / 100 : 1)
  speed = gear.itemSpeed(a, t, speed) + hero.heroSpeed(a, t)
  let stacks = a.crossUntil > t ? 0.075 * a.crossStacks : a.shellsUntil > t ? 0.04 * a.shells : 0
  if (a.p.augment === 'red-mist' && !(a.fixedSpeed > 1)) stacks = hero.redMist(a, t)
  const total = (a.stats.attackSpeed + speed) * (a.fixedSpeed > 1 ? a.fixedSpeed : 1 + stacks)
  const chill = a.chilledUntil > t ? 0.8 : 1
  return (
    1 /
    Math.min(
      item(a, 'cursed-ring') ? 4 : 3,
      (total * blessings.blessingSpeed(a, t) * support.supportSpeed(a, t) * chill) /
        100 /
        a.stats.basicAttackTime,
    )
  )
}
