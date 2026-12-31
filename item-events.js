import {
  refund,
  refundSlot,
  refundCast,
  basicSlots,
  alternataRefund,
  volcanicaRefund,
  timewarpPeriod,
  timewarpSeconds,
} from './cooldowns.js'
import { cleanse } from './cc.js'
import { cancelCasts } from './hero-timing.js'
import {
  activeAbility,
  bonusHealth,
  bonusPower,
  enraShield,
  has,
  hasAlly,
  hasEnemy,
  inRange,
  levelScale,
  magic,
  near,
  physical,
  shield,
  slow,
  stack,
  tracked,
} from './item-helpers.js'
import { killBonuses } from './kills.js'
import { elevated, gap } from './position.js'

const itemDamageScale = (a) => a.itemFactor ?? 1
const spellblades = ['augmentation', 'elafrost', 'crescelia', 'spell-slasher', 'solaris', 'oathkeeper']
const hasAny = (a, choices) => choices.some((id) => has(a, id))
const dynamicStoneSkin = (a) => has(a, 'golems-gift') && a.p.conditions?.golem == null
export function itemCast(a, spell, t, enemies, { hit }) {
  if (a.camoAnchor) leaveShadow(a, t)
  const { slot } = spell
  if (hasAny(a, spellblades) && !(a.bladeReady > t)) {
    a.bladeUntil = t + 4
  }
  if (has(a, 'syonic-echo')) {
    a.duplicates = 3
    a.duplicateUntil = t + 3
    if (a.melee) a.next = t
  }
  if (dynamicStoneSkin(a)) a.stoneSkin = Math.min(5, (a.stoneSkin ?? 5) + 1)
  if (has(a, 'painweaver')) stack(a, 'splice', t, 4, 4)
  if (has(a, 'volcanica'))
    refund(a, t, 'Volcanica shortened cooldowns', 0, volcanicaRefund(a.p.hero, slot), slot)
  if (slot === 'alternative' && has(a, 'alternata'))
    refund(a, t, 'Alternata shortened cooldowns', alternataRefund, 0, slot)
  if (has(a, 'orb-of-growth') || has(a, 'orb-of-enlightenment')) {
    a.fortitude ??= []
    a.fortitude.push({ until: t + 5, rate: ((a.max - a.hp) * 0.03) / 5 })
  }
  if (has(a, 'inquisition') && !(a.psywaveReady > t)) {
    a.psywaveReady = t + 1.5
    for (const other of near(a, enemies))
      hit(a, other, (45 + 0.015 * bonusHealth(a)) * itemDamageScale(a), 'magical', t)
  }
  // Movement speed boosts, hover and teleporting are distinct from a
  // leap or dash. The tags alone conflate them. See data/mobility.json.
  const teleport =
    (a.p.hero === 'gideon' && slot === 'secondary') || (a.p.hero === 'serath' && slot === 'primary')
  const mobile = spell.type === 'MOBILITY' && !['murdock', 'morigesh', 'skylar', 'gideon'].includes(a.p.hero)
  const dash =
    mobile ||
    (slot === 'ultimate' &&
      ['adele', 'bayle', 'boris', 'countess', 'kallari', 'steel', 'yurei', 'zarus'].includes(a.p.hero))
  if (dash || teleport) {
    if (dash && has(a, 'berserkers-axe') && !(a.blitzReady > t)) a.blitzUntil = t + 3
    if (dash && has(a, 'envy')) a.envyUntil = t + 2.5
    if (slot !== 'ultimate' && has(a, 'helix-treads') && !(a.echoReady > t)) {
      refundCast(a, t, slot, 'Helix Treads shortened a mobility cooldown', 0.5)
      a.echoReady = t + 15
      a.echoPenUntil = t + 5
    }
  }
  if (slot !== 'ultimate') return
  if (has(a, 'spear-of-desolation')) a.spearUntil = t + 6
  if (has(a, 'elysia') && !(a.bloomReady > t)) {
    a.bloomReady = t + 30
    a.bloomUntil = t + 6
  }
  if (has(a, 'tyranny') && !(a.oppressReady > t)) {
    a.tyrantUntil = t + 8
    a.oppressReady = t + 45
  }
  if (has(a, 'giants-ring') && !(a.giantReady > t)) {
    a.giantReady = t + 30
    a.giantUntil = t + 6
  }
  if (has(a, 'heretics-blade') && !(a.coldSteelReady > t)) {
    a.coldSteelUntil = t + 7
    a.coldSteelReady = t + 30
  }
  if (has(a, 'truesilver-bracelet') && !(a.reprisalReady > t)) {
    const amount = 100 + 0.18 * bonusHealth(a)
    a.reprisalReady = t + 40
    a.reprisal = { amount, until: t + 4, initial: amount }
    a.shields.push(a.reprisal)
    tracked(a, 'Truesilver protected an ultimate')
  }
}

// Retribution requires a basic attack landing. A damage shield can
// absorb all HP loss, while a deflection prevents the contact itself.
export function itemBasicReceived(a, t) {
  if (!has(a, 'giants-ring') || a.retributionReady > t) return
  a.retributionReady = t + 0.5
  refund(a, t, 'Giant’s Ring shortened cooldowns', 0, a.giantUntil > t ? 0.5 : 0.25)
}

export function itemControl(a, b, t, { protect }) {
  if (has(a, 'dawnstar')) {
    stack(a, 'crusader', t, 1, 3)
    stack(b, 'debilitated', t, 5, 3)
  }
  if (has(a, 'vortex-stone') && !(a.vortexReady > t)) {
    a.vortexReady = t + 12
    refund(a, t, 'Vortex Stone shortened cooldowns', 0.2)
    shield(a, a.max * (a.melee ? 0.1 : 0.05), t + 4)
  }
  for (const source of b.allies ?? []) {
    if (source === b || !has(source, 'enras-blessing') || !inRange(b, source)) continue
    source.enra ??= new Map()
    if (source.enra.get(b) > t) continue
    source.enra.set(b, t + 15)
    protect(b, enraShield(source), t + 3.5, source, t)
    tracked(source, 'Enra shielded a disabled ally')
  }
}

export function itemAid(a, b, t, { heal }) {
  if (!a || a === b || !b.hp) return
  if (has(a, 'everbloom')) b.everbloomUntil = t + 2
  if (has(a, 'tainted-totem')) b.touchUntil = t + 4
  if (has(a, 'crystal-tear')) a.tearBuffUntil = b.tearBuffUntil = t + 5
  if (has(a, 'windcaller')) {
    a.zephyr ??= new Map()
    if (!(a.zephyr.get(b) > t)) {
      a.zephyr.set(b, t + 8)
      a.windUntil = b.windUntil = t + 1.5
    }
  }
  if (a.incandescence > 0) {
    const n = a.incandescence
    a.incandescence = 0
    heal(b, n, t, a)
    tracked(a, 'Lunaria spent healing charges')
  }
}

export function itemTakedown(a, _b, t, killed) {
  if (!a.hp) return
  if (has(a, 'amulet-of-chaos')) {
    refund(a, t, 'Amulet refunded cooldowns', 0.65)
    if (a.stats.mana) a.mana += 0.35 * (a.stats.mana - a.mana)
  }
  if (has(a, 'penumbra')) refund(a, t, 'Penumbra shortened cooldowns', 0, 4)
  if (has(a, 'astral-catalyst') && a.cd.ultimate > t)
    refundSlot(a, t, 'ultimate', 'Astral Catalyst shortened the ultimate cooldown', killed ? 0.25 : 0.15)
  if (a.tyrantUntil > t) a.tyrantUntil = t + 8
  if (has(a, 'nightfall')) shield(a, levelScale(a, 200, 400), t + 3.5)
  if (has(a, 'draconum')) a.gearHeal?.(a, 1.2 * bonusPower(a) + 0.06 * (a.max - a.hp), t)
  if (has(a, 'tainted-scepter')) a.malice = 15
  if (has(a, 'solstice')) a.pendulum = 100
  if (has(a, 'malady')) a.demiseReady = t
  if (has(a, 'luxforge-lantern')) {
    a.lumos = Math.min(30 - killBonuses(a.p).lumos, (a.lumos ?? 0) + 2)
  }
  if (killed && has(a, 'overlord')) {
    const previous = a.devourer ?? killBonuses(a.p).stacks
    a.devourer = previous + 5
    const gain = 5 + (previous < 100 && a.devourer >= 100 ? 125 : 0)
    a.max += gain
    a.hp += gain
  }
}

export function itemRebirth(a, t) {
  if (a.hp || !(a.reviveAt <= t)) return
  a.reviveAt = undefined
  a.hp = Math.min(a.max, (a.base.health ?? a.max) * 0.5)
  a.mana = a.stats.mana ?? 0
  a.burns = []
  a.hexfire?.clear()
  a.spiritBleed = a.reprisal = null
  a.blazeUntil = a.smallBlight = a.hexUntil = 0
  a.shields = []
  a.buffs = []
  a.buff = {}
  a.hidden = t
  cleanse(a, t)
  tracked(a, 'Rebirth revived the hero')
}

function trade(a, t) {
  a.itemCombat = true
  if (has(a, 'vainglory') && !a.p.conditions?.pride && !(a.vanityReady > t)) {
    stack(a, 'vanity', t, 10, 4)
    a.vanityReady = t + 0.5
  }
  if (has(a, 'fist-of-razuul') || has(a, 'forticus')) {
    a.tradeUntil = t + 3
    a.tradeNext ??= t + 1
  }
}

export function itemDefeat(b, t) {
  if (has(b, 'rebirth') && !(b.rebirthReady > t)) {
    b.rebirthReady = t + 300
    b.reviveAt = t + 3
    cancelCasts(b, t)
  }
}
export const thresholdShield = {
  forticus: (b) => 0.06 * b.max,
  'azure-core': (b) => 100 + 0.1 * (b.stats.mana ?? 0),
  equinox: (b) => levelScale(b, 350, 750),
  salvation: (b) => b.max * (b.melee ? 0.25 : 0.125),
}

function threshold(b, t) {
  if (!b.hp) return
  if (has(b, 'forticus') && !(b.forticusReady > t)) {
    b.forticusReady = t + levelScale(b, 16, 10)
    shield(b, thresholdShield.forticus(b), t + 3)
  }
  if (b.hp >= b.max * 0.4) return
  if (has(b, 'legacy') && !(b.legacyReady > t)) {
    cleanse(b, t)
    b.immuneUntil = Math.max(b.immuneUntil ?? 0, t + 3)
    b.legacyReady = t + 60
    tracked(b, 'Legacy cleansed at low health')
  }
  if (has(b, 'azure-core') && !(b.spiritReady > t)) {
    shield(b, thresholdShield['azure-core'](b), t + 5)
    b.spiritReady = t + 90
  }
  if (has(b, 'equinox') && !(b.equinoxReady > t)) {
    shield(b, thresholdShield.equinox(b), t + 4)
    b.equinoxReady = t + 90
    tracked(b, 'Equinox granted a shield')
  }
  if (has(b, 'salvation') && b.hp < b.max * 0.3 && !(b.salvationReady > t)) {
    shield(b, thresholdShield.salvation(b), t + 6)
    b.salvationUntil = t + 6
    b.salvationReady = t + 60
  }
}

function blight(a, b, t, kind, skill) {
  if (has(a, 'tainted-totem') || a.touchUntil > t) b.blight = Math.max(b.blight ?? 0, t + 3)
  if (kind === 'physical') {
    if (has(a, 'tainted-blade') || has(a, 'tainted-trident')) b.blight = Math.max(b.blight ?? 0, t + 3)
    if (has(a, 'serrated-blade')) b.smallBlight = t + 3
  } else if (kind === 'magical') {
    if (has(a, 'tainted-scepter')) b.blight = t + 4
    if (has(a, 'spiked-birch')) b.smallBlight = t + 3
    if (has(b, 'tainted-bastion')) a.blight = Math.max(a.blight ?? 0, t + 3)
    if (has(b, 'loch-shawl')) a.smallBlight = t + 3
  }
  if (skill && has(a, 'tainted-blade') && b.blight > t) b.hexUntil = t + 3
}

// Incoming hit events can include item damage. None may dispatch another
// unconditional hit. Demise reserves its cooldown before applying the bonus.
export function itemDamage(a, b, t, kind, slot, lost, { hit, heal }) {
  const skill = activeAbility(slot)
  a.gearHeal = heal
  if (skill && has(a, 'soulbinder') && gap(a, b) >= 1450 && !(a.farseerReady > t)) {
    // Recorded stacks are already in the build. Only new power belongs to this fight.
    a.farseerPower = (a.farseerPower ?? 0) + (a.build?.magicalPowerFactor ?? 1)
    a.farseerReady = t + 8
  }
  if (has(a, 'basilisk') && b.corrodeUntil > t && b.corrode >= 6) a.erosionUntil = t + 2
  if (has(b, 'echelon-cloak')) {
    b.stillSince = t
    if (b.camoAnchor) leaveShadow(b, t)
  }
  trade(a, t)
  trade(b, t)
  blight(a, b, t, kind, skill)
  threshold(b, t)
  if (has(b, 'warp-stream')) b.warpLock = t + 2
  if (has(b, 'hexbound-bracers') && b.stats.mana) b.mana = Math.min(b.stats.mana, b.mana + 0.15 * lost)
  if (kind === 'physical' && dynamicStoneSkin(b)) b.stoneSkin = Math.max(0, (b.stoneSkin ?? 5) - 1)
  if (kind === 'magical') {
    if (has(b, 'crystalline-cuirass') && !b.p.conditions?.cuirass && !(b.crystalReady > t)) {
      stack(b, 'celestite', t, 5, 5)
      b.crystalReady = t + 0.5
    }
    if ((has(a, 'void-crystal') || has(a, 'world-breaker')) && !(a.fiendReady > t)) {
      stack(a, 'fiend', t, has(a, 'world-breaker') ? 6 : 4, 4.5)
      a.fiendReady = t + 1
    }
  }
  if (slot === 'basic') {
    if (has(b, 'horned-plate')) a.smallBlight = t + 3
    if (has(b, 'frostguard') || has(b, 'barbed-pauldron')) {
      stack(a, 'stifled', t, 5, 2.5)
      a.stifled.rate = has(b, 'frostguard') ? 3.5 : 2.5
    }
    if (has(a, 'terminus') && a.stats.lifesteal) {
      const overflow = Math.max(0, (lost * a.stats.lifesteal) / 100 - (a.max - a.hp))
      if (overflow) {
        if (!a.shields.includes(a.anon)) {
          a.anon = { amount: 0, until: Infinity }
          a.shields.push(a.anon)
        }
        a.anon.amount = Math.min(0.85 * physical(a), a.anon.amount + overflow)
      }
    }
  }
  if (has(a, 'earthshaker')) stack(a, 'battleborn', t, 10, 3, a.melee ? 2 : 1)
  if (has(a, 'draconum')) stack(a, 'surgeHealing', t, 10, 5)
  if (has(a, 'combustion') && a.pyroReady > t) a.pyroReady -= 0.5
  if (has(a, 'lunaria'))
    a.incandescence = Math.min(levelScale(a, 100, 250), (a.incandescence ?? 0) + 0.25 * lost)
  if (has(a, 'lifecore')) {
    if (a.wisp >= 100) {
      const target = a.allies
        ?.filter((c) => c !== a && inRange(a, c) && c.hp < c.max)
        .sort((x, y) => x.hp / x.max - y.hp / y.max)[0]
      if (target) {
        a.wisp = 0
        heal(target, 100 + 0.4 * magic(a), t, a)
        tracked(a, 'Lifecore healed an ally')
      }
    }
    a.wisp = Math.min(100, (a.wisp ?? 0) + 0.15 * lost)
  }
  if (a.conduit || a.salvationUntil > t)
    heal(a, lost * ((a.conduit ? 0.06 : 0) + (a.salvationUntil > t ? 0.1 : 0)), t)
  if (skill && has(a, 'nightfall')) heal(a, 0.06 * lost, t)
  if (slot === 'ultimate' && has(a, 'overseer')) heal(a, 0.25 * lost, t)
  if (kind === 'magical' && a.terrain === 'jungle' && has(a, 'spirit-of-amir')) heal(a, 0.08 * lost, t)
  if (kind === 'magical' && has(a, 'lifebinder'))
    heal(a, 0.01 * Math.floor(10 * (1 - a.hp / a.max)) * lost, t)
  if (b.hp && has(a, 'malady') && b.hp < b.max * 0.4 && !(a.demiseReady > t)) {
    a.demiseReady = t + 45
    a.demise = (a.demise ?? a.p.conditions?.demise ?? 0) + 1
    hit(a, b, (20 + 0.15 * bonusPower(a) + 4 * (a.demise - 1)) * itemDamageScale(a), 'physical', t)
    tracked(a, 'Malady triggered Demise')
  }
}

function trading(a, t) {
  if (!a.tradeUntil) return
  if (a.tradeUntil < t) {
    a.max -= a.swellHealth ?? 0
    a.hp = Math.min(a.max, a.hp)
    a.swellHealth = a.swell = a.tradeUntil = 0
    a.tradeNext = undefined
  } else if (t >= a.tradeNext) {
    a.tradeNext += 1
    if (has(a, 'fist-of-razuul')) a.razuul = Math.min(4, (a.razuul ?? 0) + 1)
    if (has(a, 'forticus') && !a.p.conditions?.forticus) {
      const bonus = 0.005 * a.base.health
      a.swell = (a.swell ?? 0) + 1
      a.swellHealth = (a.swellHealth ?? 0) + bonus
      a.max += bonus
      a.hp += bonus
    }
  }
}

// Only cache ownership. Power, health, cooldowns and proximity can change every tick.
export function tickItems(p) {
  return {
    golem: p.items.includes('golems-gift'),
    lifebinder: p.items.includes('lifebinder'),
    dynamo: p.items.includes('dynamo'),
    amir: p.items.includes('spirit-of-amir'),
    spellbreaker: p.items.includes('spellbreaker'),
    conduit: p.items.includes('void-conduit'),
    xenia: p.items.includes('xenia'),
    lure: p.items.includes('frosted-lure'),
    brimstone: p.items.includes('brimstone'),
    frostguard: p.items.includes('frostguard'),
    cloak: p.items.includes('echelon-cloak'),
    timewarp: p.items.includes('timewarp'),
    buckler: p.items.includes('mistmeadow-buckler'),
    raiment: p.items.includes('raiment-of-renewal'),
    scroll: p.items.includes('cursed-scroll'),
    bracers: p.items.includes('hexbound-bracers'),
    locket: p.items.includes('spirit-locket'),
    transference: p.items.includes('transference'),
  }
}

function powers(a, t, items) {
  if (items.golem && a.p.conditions?.golem == null && (a.stoneSkin == null || a.combatEnd <= t))
    a.stoneSkin = 5
  let ap = (a.farseerPower ?? 0) + 4 * (a.stoneSkin ?? 0) + (a.tearBuffUntil > t ? 30 : 0)
  let ad = a.lumos ?? 0
  if (items.lifebinder) ap += 2.5 * Math.floor(10 * (1 - a.hp / a.max))
  if (items.dynamo) {
    if ((a.stats.magicalPower ?? 0) > (a.stats.physicalPower ?? 0) - (a.base.physicalPower ?? 0)) ap += 30
    else ad += 20
  }
  if (a.terrain && a.terrain !== 'jungle' && items.amir) ap += 0.08 * ((a.stats.magicalPower ?? 0) + ap)
  if (items.spellbreaker && !(a.veilReady > t)) ap += 0.15 * ((a.stats.magicalPower ?? 0) + ap)
  if (a.foes && hasEnemy(a, 'wardens-faith')) ad -= 0.08 * ((a.stats.physicalPower ?? 0) + ad)
  a.itemPower = ad
  a.itemMagic = ap
}

function auras(a, t, enemies, { hit, protect }, items) {
  // A solo team contains just the actor. Recheck on each tick for late arrivals.
  if (a.allies?.length !== 1 || a.allies[0] !== a) {
    a.marshalAura = hasAlly(a, 'marshal', 1100)
    a.guardianAura = hasAlly(a, 'vanguardian', 850)
    a.conduit =
      hasAlly(a, 'void-conduit', 1100) ||
      (items.conduit && a.allies?.some((c) => c !== a && inRange(a, c, 1100)))
  } else {
    a.marshalAura = a.guardianAura = a.conduit = false
  }
  a.matrixAura = hasEnemy(a, 'flux-matrix')
  a.charmed = hasEnemy(a, 'tainted-charm', 750)
  if (a.charmed) a.blight = Math.max(a.blight ?? 0, t + 0.25)
  if (items.xenia) {
    a.xenia ??= new Map()
    for (const c of a.allies ?? []) {
      if (c === a || !inRange(a, c, 200) || a.xenia.get(c) > t) continue
      a.xenia.set(c, t + 10)
      const shieldAmount = (50 + 0.1 * bonusHealth(a) + 5 * a.p.level) * (c.xeniaUntil > t ? 0.5 : 1)
      c.xeniaUntil = t + 10
      protect(c, shieldAmount, t + 4, a, t)
    }
  }
  if (items.lure && !(a.lureReady > t)) {
    // Patch 1.15.3 gives the damage radius. Assume the charge checks the same area.
    const targets = near(a, enemies, 650)
    if (!targets.length) a.lureAt = undefined
    else a.lureAt ??= t + 4
    if (a.lureAt <= t) {
      a.lureReady = t + 45
      a.lureAt = undefined
      let dealt = 0
      for (const c of targets) {
        dealt += hit(a, c, (80 + 0.04 * a.max) * itemDamageScale(a), 'true', t)
        slow(c, t, 0.4, 1.5)
      }
      shield(a, 1.5 * dealt, t + 4)
    }
  }
  if (items.brimstone && !(a.blazeNext > t)) {
    a.blazeNext = t + 1
    for (const c of near(a, enemies)) hit(a, c, 10 * itemDamageScale(a), 'magical', t)
  }
  if (items.frostguard && !(a.stifleNext > t)) {
    a.stifleNext = t + 1
    for (const c of near(a, enemies, 850)) {
      stack(c, 'stifled', t, 5, 2.5)
      c.stifled.rate = 3.5
    }
  }
}

function leaveShadow(a, t) {
  a.camoAnchor = null
  a.camoBoost = t + 3
  a.shadowReady = t + 10
  if (has(a, 'envy')) a.envyUntil = t + 2.5
}

function shadow(a, t, dt, heal) {
  if (a.x !== a.lastShadowX || a.y !== a.lastShadowY) {
    a.lastShadowX = a.x
    a.lastShadowY = a.y
    a.stillSince = t
  }
  a.stillSince ??= t
  if (a.camoAnchor) {
    if (gap(a, a.camoAnchor) >= 800) leaveShadow(a, t)
  } else if (t - a.stillSince >= 2 && !(a.shadowReady > t)) {
    a.camoAnchor = { x: a.x, y: a.y }
    a.camoBoost = Infinity
    tracked(a, 'Echelon Cloak activated Unseen Threat')
  }
  if (a.camoBoost > t) {
    heal(a, 0.01 * (a.max - a.hp) * dt, t)
    if (a.stats.mana) a.mana += 0.01 * (a.stats.mana - a.mana) * dt
  }
}

function clocks(a, t, dt, heal, items) {
  if (items.cloak) shadow(a, t, dt, heal)
  if (items.timewarp) {
    a.chime ??= (a.arrival ?? 0) + timewarpPeriod
    if (t >= a.chime) {
      refund(a, t, 'Timewarp shortened cooldowns', 0, timewarpSeconds)
      a.chime += timewarpPeriod
    }
  }
  if (t <= 0) return
  if (a.fortitude?.length) {
    for (const f of a.fortitude) if (t <= f.until) heal(a, f.rate * dt, t)
    a.fortitude = a.fortitude.filter((f) => f.until > t)
  }
  if (items.buckler) a.bark = Math.min(100, (a.bark ?? 100) + 5 * dt)
  if (items.raiment) {
    const regen = (a.base.healthRegen ?? 0) * 0.05 * a.p.level
    heal(a, (regen + (a.itemCombat ? 0 : 0.03 * (a.max - a.hp))) * dt, t)
  }
  if (items.scroll) heal(a, (a.base.healthRegen ?? 0) * 0.2 * Math.floor((a.max - a.hp) / 100) * dt, t)
  if (a.stats.mana) {
    const missing = a.stats.mana - a.mana
    let regen = a.conduit ? 0.0125 * missing : 0
    if (items.bracers) regen += 1 + (2 * missing) / a.stats.mana
    if (items.locket) regen += 0.5 + (2 * missing) / a.stats.mana
    a.mana = Math.min(a.stats.mana, a.mana + regen * dt)
  }
  if (!(a.haltedUntil > t)) {
    if (a.bloomUntil >= t) refund(a, t, 'Elysia accelerated cooldowns', 0, dt * 0.5)
    if (a.tearBuffUntil >= t || a.tyrantUntil >= t) {
      for (const slot of basicSlots) {
        const rating = 100 + (a.hasteAtCast?.[slot] ?? a.stats.abilityHaste ?? 0)
        if (a.tearBuffUntil >= t)
          refundSlot(a, t, slot, 'Crystal Tear accelerated cooldowns', 0, (dt * 15) / rating)
        if (a.tyrantUntil >= t) refundSlot(a, t, slot, 'Tyranny accelerated cooldowns', 0, (dt * 20) / rating)
      }
    }
  }
  // Accrue whole charges from the spend time, including between exchanges.
  // A partial starting pool is equivalent to time spent charging before arrival.
  if (a.malice < 15) {
    a.maliceSince ??= (a.arrival ?? 0) - a.malice
    a.malice = Math.min(15, Math.floor(t - a.maliceSince))
  }
  if (a.pendulum < 100) {
    a.pendulumSince ??= (a.arrival ?? 0) - a.pendulum / 25
    a.pendulum = Math.min(100, Math.floor((t - a.pendulumSince) * 25 + 1e-9))
  }
}

// The simulator supplies an evasive jump event. Resolve the wave on
// the following simulation step, or when the jump-pad lift ends.
export function itemJump(a, t) {
  if (!a.hp || a.debuff?.ground || a.ccUntil > t || a.rootUntil > t) return
  // ZeroG is a jump, not a channel. Estimate half a second above melee
  // reach without making the wearer untargetable or preventing casts.
  if (a.zeroG === 100 && !elevated(a, t)) {
    a.zeroG = 0
    a.highJumpUntil = t + 0.5
    tracked(a, 'Galaxy Greaves spent ZeroG on a high jump')
  }
  if (!has(a, 'gaussian-greaves') || a.gaussianReady > t) return
  a.gaussianReady = t + 15
  a.systemShock = true
}

export function itemTick(a, t, dt, enemies, fx) {
  if (a.tremor && t > 0 && (a.ccUntil > t || a.rootUntil > t || a.slowUntil > t))
    a.tremor = Math.max(0, a.tremor - 50 * dt)
  if (a.systemShock && !elevated(a, t)) {
    a.systemShock = false
    for (const c of near(a, enemies, 350)) {
      fx.hit(a, c, (120 + 0.7 * magic(a)) * itemDamageScale(a), 'magical', t)
      slow(c, t, 0.5, 1.75)
      tracked(a, 'Gaussian Greaves released System Shock')
    }
  }
  if (a.hexfire)
    for (const [owner, fire] of a.hexfire) {
      while (fire.next <= t && fire.next <= fire.until) {
        fire.next += 0.75
        fx.hit(owner, a, 5 * itemDamageScale(owner), 'magical', t)
      }
      if (t >= fire.until) a.hexfire.delete(owner)
    }
  const items = a.tickItems ?? tickItems(a.p)
  powers(a, t, items)
  trading(a, t)
  clocks(a, t, dt, fx.heal, items)
  auras(a, t, enemies, fx, items)
  if (a.reprisal && (!a.reprisal.amount || a.reprisal.until <= t || !a.shields.includes(a.reprisal))) {
    const amount = a.reprisal.initial * 0.4
    a.reprisal = null
    for (const b of near(a, enemies)) fx.hit(a, b, amount * itemDamageScale(a), 'magical', t)
    tracked(a, 'Truesilver exploded')
  }
  if (a.spiritBleed) {
    const { source, rate, until } = a.spiritBleed
    if (until >= t) {
      const drain = Math.min(a.mana, rate * dt)
      a.mana -= drain
      if (drain > 0) fx.hit(source, a, drain * 0.8 * itemDamageScale(source), 'true', t)
    }
    if (until <= t) a.spiritBleed = null
  }
  if (items.transference) {
    for (const s of a.shields)
      if (s.until <= t && s.amount > 0) {
        a.fortitude ??= []
        a.fortitude.push({ until: t + 3, rate: (0.5 * s.amount) / 3 })
      }
  }
}
