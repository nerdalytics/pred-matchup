import { makeTower, towerTick, towerRetreat } from './tower.js'
import { chooseWukong, wukongReady, wukongEngageDistance } from './wukong.js'
import { prepareEden } from './eden.js'
import { belicaReady } from './belica.js'
import { wolfRange } from './line-tempo.js'
import { attackPace, keepDistance, startAttackMovement } from './combat-movement.js'
import { arcaneMoveSpeed, argusReady } from './argus.js'
import { steelReady, steelEngageDistance } from './steel.js'
import { grabDelay, gruxEngageDistance, gruxReady } from './grux.js'
import { boulderReach, pounceReach, rumbleRadius } from './rampage.js'
import { rushRange } from './sevarog.js'
import { watchTraps } from './static-trap.js'
import { addAid } from './aid.js'
import { combatMatch, scoreboardMatch } from './lanes.js'
import {
  blackHoleRadius,
  canExecute,
  eventideReach,
  grabReach,
  lashRange,
  tornSpaceReach,
  vineRadius,
} from './hero-spells.js'
import { ascendRange, guillotineRange, purgeInRange } from './hero-combos.js'
import { assassinMovement, canStart } from './hero-events.js'
import { snipeRange, wraithReady } from './hero-rotations.js'
import { abductDelay, abductRange, supportFence, supportMove, supportReturn } from './hero-support.js'
import { itemJump, itemMovement, itemRebirth } from './fight-items.js'
import { tickItems } from './item-events.js'
import { armorModifiers } from './targets.js'
import { blessingMove, blessingDash, tickBlessings } from './fight-blessings.js'
import { gunRange } from './attack-chains.js'
import { canChain, trackControl } from './cc.js'
import {
  attackInterval,
  basic,
  cast,
  crest,
  heal,
  preferredRecipient,
  pulses,
  onRetreatCast,
  towerHit,
  upkeep,
  vengeance,
} from './combat-effects.js'
import { duelSeats, profileFor, sampleTeams } from './fight-profile.js'
import { unleashing } from './khaimera.js'
import { approachMark, curseTarget, markRange, moveSwarm } from './morigesh.js'
import { narbashAura } from './narbash.js'
import { fluxMovement, phaseBlink, phaseReady, tryPhasePull } from './phase.js'
import { hookSpeed, riktorReady, riplashRange, riplashReady } from './riktor.js'
import { buckshotRange, canDisplace, elevated, formation, gap, openingTargets, travel } from './position.js'

// Eighth-second ticks allow a separate chance to hit for every Eden round.
// The seed makes sharing and comparing small changes reproducible.
const step = 1 / 8
export const recoverySeconds = 10
// Web Shot range from Omeda 1.9.2, distinct from the terrain leap.
const webRange = 1575
export function sequence(seed) {
  let n = seed
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}

function combatant(profile, index, side, settings, plan = {}) {
  const { p, stats } = profile
  return {
    ...profile,
    // Equipment stays fixed during a fight, including form changes. Snapshot
    // membership here so editing a reusable profile takes effect next fight.
    armorMods: armorModifiers(p, profile.build),
    tickItems: tickItems(p),
    tickBlessings: tickBlessings(p),
    index,
    arrival: plan.at ?? 0,
    style: plan.style ?? 'auto',
    focus: plan.target,
    aidFocus: plan.aid,
    targets: Array(10).fill(0),
    pad: false,
    side,
    settings,
    hp: (stats.health * p.hp) / 100,
    max: stats.health,
    mana: stats.mana ?? 0,
    support:
      plan.style === 'protect' ||
      (plan.style !== 'pressure' &&
        (p.role === 'Support' ||
          (!p.role && ['muriel', 'zinx', 'maco', 'narbash', 'faith'].includes(p.hero)))),
    x: 0,
    y: 0,
    blinked: false,
    cover: false,
    hidden: 0,
    itemFactor: p.eternal === 'demiurge' ? 1.1 : 1,
    corrodes: p.items.some((id) => ['basilisk', 'viper', 'ruthless-broadsword'].includes(id)),
    cd: {},
    ccUntil: 0,
    silenceUntil: 0,
    crestReady: 0,
    shields: [],
    burns: [],
    buffs: [],
    buff: {},
    debuff: {},
    combo: [],
    ready: new Map(),
    aion: [],
    heat: 0,
    shots: 0,
    casts: 0,
    damage: 0,
    healing: 0,
    procs: 0,
    resets: 0,
    refunds: 0,
    activations: 0,
    dust: 0,
    plasma: 0,
    flame: 0,
    flames: 0,
    pierce: 0,
    attempts: 0,
  }
}

function attackRange(a, t) {
  if (a.hallowed > 0) return a.p.augment === 'hallowed-reverberation' ? 1000 : 850
  if (a.lashUntil > t) return 1100
  return gunRange(a, t)
}

function closest(a, targets, t, team) {
  let ward = a
  if (a.support && targets.length > 1) {
    for (const ally of team) {
      if (ally.hp && ally !== a && (ward === a || ally.hp / ally.max < ward.hp / ward.max)) ward = ally
    }
  }
  let best
  let comboTarget
  let casting
  let score = Infinity
  for (const other of targets) {
    if (!other.hp || other.hidden > t || other.buff.stasis) continue
    if (
      a.melee &&
      !a.hallowed &&
      other.airborne > t &&
      !(a.p.hero === 'riktor' && riplashReady(a, t) && gap(a, other) <= riplashRange) &&
      a.p.hero !== 'mourn' &&
      a.p.hero !== 'adele'
    )
      continue
    if (targets.length === 1 || a.focus === other.index || (t < 3 && a.opening === other.index)) return other
    // A real interrupt can take precedence over a closer target. Finish
    // scanning for explicit orders before switching targets.
    if (
      !casting &&
      other.channel &&
      targets.length > 1 &&
      a.style === 'auto' &&
      t >= a.castReady &&
      t >= a.silenceUntil &&
      t >= a.ccUntil &&
      !(a.channelUntil > t) &&
      counterSpell(a, other, t, gap(a, other), team)
    )
      casting = other
    // Keep a reachable combo target unless the player gave an explicit order.
    if (a.shredder?.target === other) comboTarget = other
    if (a.setup?.target === other && a.setup.until > t && gap(a, other) <= a.setup.reach) comboTarget = other
    if (a.rushFocus === other && a.rushFollowUntil > t && gap(a, other) <= 550) comboTarget = other
    if (a.gadgetFocus?.target === other && a.gadgetFocus.until > t && gap(a, other) <= a.range)
      comboTarget = other
    if (a.snipe?.target === other && a.snipe.until > t && gap(a, other) <= snipeRange) comboTarget = other
    const weight =
      a.support && ward !== a
        ? gap(ward, other) + 0.25 * gap(a, other)
        : gap(a, other) + ((a.style === 'pressure' ? 1250 : 450) * other.hp) / other.max
    // Prefer a reachable opponent, but a hovering target can still be hit
    // by ranged abilities even if the caster has a melee basic attack.
    const priority = weight + (outOfReach(a, other, t) ? 3000 : 0)
    if (priority < score) {
      score = priority
      best = other
    }
  }
  return casting ?? comboTarget ?? best
}

function outOfReach(a, b, t) {
  return a.melee && !a.hallowed && elevated(b, t)
}

function engageDistance(a, t) {
  // Automatic Blink should not spend a second gap closer while an
  // available leap or dash already covers the distance.
  const ready = (slot) => a.p.ranks[slot] && !(a.cd[slot] > t)
  if (
    a.p.hero === 'kallari' &&
    a.spells.some(
      (s) => (s.slot === 'secondary' || s.slot === 'ultimate') && ready(s.slot) && s.cost <= a.mana,
    )
  )
    return guillotineRange
  if (
    (a.p.hero === 'boris' || a.p.hero === 'bayle') &&
    ready('ultimate') &&
    a.spells.some((s) => s.slot === 'ultimate' && s.cost <= a.mana)
  )
    return grabReach(a.p.hero)
  if (a.p.hero === 'riktor' && (a.riplashUntil > t || riplashReady(a, t))) return riplashRange
  if (a.p.hero === 'mourn' && a.abductUntil > t) return abductRange
  if (
    (a.p.hero === 'mourn' || a.p.hero === 'adele') &&
    ready('alternative') &&
    a.spells.some((s) => s.slot === 'alternative' && s.cost <= a.mana)
  )
    return a.p.hero === 'mourn' ? abductRange : lashRange
  if (a.p.hero === 'shinbi' && ready('primary') && a.spells.find((s) => s.slot === 'primary')?.cost <= a.mana)
    return wolfRange
  if (a.p.hero === 'akeron' && ready('secondary')) return webRange
  if (a.p.hero === 'eden' && a.melee && ready('alternative')) return 1300
  if (a.p.hero === 'wukong') return wukongEngageDistance(a, t)
  // When both halves of a short trade are ready, close with Auto Blink
  // and save Reaping Dash for the exit.
  if (a.p.hero === 'feng-mao' && a.style === 'auto' && !a.tower && ready('secondary') && ready('alternative'))
    return 550
  if (a.p.hero === 'countess' || a.p.hero === 'feng-mao') {
    const dash = a.p.hero === 'countess' ? 'primary' : 'alternative'
    if (ready(dash) && a.spells.find((s) => s.slot === dash)?.cost <= a.mana) {
      // Walk the last step into Shadow Slip range before spending Blink.
      return a.p.hero === 'countess' ? 900 + step * a.stats.movementSpeed : 900
    }
  }
  if (a.p.hero === 'steel') return steelEngageDistance(a, t)
  if (a.p.hero === 'grux') return gruxEngageDistance(a, t)
  if (a.p.hero === 'serath' || a.p.hero === 'rampage' || a.p.hero === 'sevarog') {
    const slot = a.p.hero === 'serath' ? 'secondary' : 'alternative'
    if (ready(slot) && a.spells.some((s) => s.slot === slot && s.cost <= a.mana)) {
      if (a.p.hero === 'serath') return ascendRange
      return a.p.hero === 'rampage' ? pounceReach(a, t) : rushRange
    }
  }
  if (a.p.hero === 'khaimera' && ready('alternative')) return a.p.augment === 'feral-ambush' ? 1265 : 1150
  if (
    a.p.hero === 'yurei' &&
    ready('secondary') &&
    a.spells.find((s) => s.slot === 'secondary')?.cost <= a.mana
  )
    return 900
  return attackRange(a, t)
}

function readyBlackHole(a, t) {
  if (a.cd.ultimate > t) return
  return a.spells.find((s) => s.slot === 'ultimate' && s.cost <= a.mana)
}

// A ranged opening can otherwise back Gideon out of his own portal combo.
// Only commit to closing the gap when he can afford the follow-up.
function approachBlackHole(a, b, t, pace) {
  if (a.silenceUntil > t || a.diveExitUntil > t) return false
  const ult = readyBlackHole(a, t)
  if (!ult) return false
  const distance = gap(a, b)
  if (!(a.cd.secondary > t || a.debuff.ground)) {
    const portal = a.spells.find((s) => s.slot === 'secondary')
    if (portal && a.mana >= portal.cost + ult.cost) {
      if (distance > tornSpaceReach(portal.rank)) travel(a, b, pace)
      return true
    }
  }
  // Follow the target between the portal and the next cast. Without a
  // portal, hold if a target is close enough and otherwise kite normally.
  if (a.portalUntil > t) {
    travel(a, b, pace)
    return true
  }
  return distance <= blackHoleRadius
}

function move(a, b, t, terrain) {
  if (a.rootUntil > t || a.airborne > t || a.curse || a.rushUntil > t) return
  if (a.dashExitUntil > t && !canExecute(a, b)) return
  if (a.shadowRetreat > t && a.cd.primary > t && a.cd.alternative > t) return
  if ((a.p.hero === 'gideon' || a.p.hero === 'murdock' || a.p.hero === 'muriel') && a.channelUntil > t) return
  if (a.obliteratorUntil > t && a.channelUntil > t) return
  const engage = a.settings.blink === 'engage' || (a.settings.blink === 'auto' && a.melee)
  const phase = a.p.hero === 'phase'
  const canBlink = phase ? a.mana >= 40 && !(a.phaseBlinkReady > t) : !a.blinked && !(a.warpLock > t)
  if (
    !(a.diveExitUntil > t) &&
    canBlink &&
    !(a.channelUntil > t) &&
    a.settings.blink !== 'off' &&
    !a.debuff.ground &&
    a.silenceUntil <= t
  ) {
    const threshold = a.settings.blink === 'engage' ? step * a.stats.movementSpeed : engageDistance(a, t)
    if (engage && gap(a, b) > threshold) {
      travel(a, b, 700)
      if (phase) phaseBlink(a, t)
      blessingDash(a, t)
      a.blinked = true
    } else if (!engage && a.hp < a.max * 0.3) {
      travel(a, b, -700)
      if (phase) phaseBlink(a, t)
      blessingDash(a, t)
      a.blinked = true
      a.hidden = t + 0.5
      return
    }
  }
  if (terrain === 'pads' && !a.pad && !a.debuff.ground && a.hp < a.max * 0.4) {
    a.pad = true
    a.airborne = t + 1
    travel(a, b, -600)
    return
  }
  if (terrain === 'cliffs' && !a.cover && !a.debuff.ground && a.hp < a.max * 0.4) {
    a.cover = true
    a.hidden = t + 1.25
    travel(a, b, -350)
    return
  }
  const speed = a.stats.movementSpeed + arcaneMoveSpeed(a, t)
  let pace = step * speed * (a.braveryUntil > t ? 1.4 : 1) * (a.waltzUntil > t ? 1.35 : 1)
  pace *= itemMovement(a, t) * supportMove(a, t) * (1 + (a.strideUntil > t ? a.stride : 0))
  pace *= 1 + (a.buff.crestMove ?? 0) + (a.bootsUntil > t ? 0.1 * (a.bootsUntil - t) : 0)
  pace *= blessingMove(a, t)
  if (a.berserkUntil > t) pace *= 1.04 + 0.005 * (a.p.level - 1)
  if (a.surgeUntil > t) pace *= 1 + 0.1 * (a.surgeUntil - t)
  if (a.restoreUntil > t) pace *= 1 + 0.1 * (a.restoreUntil - t)
  if (a.soulstorm) pace *= 0.6
  if (a.sirenUntil > t) pace *= 1 + (0.25 * (a.sirenUntil - t)) / 4
  if (a.drums) pace *= 0.7
  if (a.hoverUntil > t) pace *= a.hoverSpeed ?? 1
  if (a.rage >= 50) pace *= 1.08
  if (a.flux || a.lanceSlow) pace *= fluxMovement(a, t)
  pace *= assassinMovement(a, t)
  if (a.tickBlessings.brokenWings) pace = step * a.base.movementSpeed
  if (!a.buff.slowImmune && a.slowUntil > t && !(a.immuneUntil > t))
    pace *= 1 - a.slow * (a.slowDuration ? (a.slowUntil - t) / a.slowDuration : 1)
  pace *= attackPace(a, t, step)
  if (a.diveExitUntil > t && towerRetreat(a, t, pace, onRetreatCast)) return
  if (a.swarm?.until > t) return moveSwarm(a, b, t, pace)
  if (a.p.hero === 'morigesh' && approachMark(a, b, t, pace)) return
  if (a.p.hero === 'gideon' && approachBlackHole(a, b, t, pace)) return
  const range = gunRange(a, t)
  // Avoid backing out of Purge just to reach normal ranged attack spacing.
  if (a.p.hero === 'kira' && a.channelUntil > t && purgeInRange(a, t)) return
  if (gap(a, b) > range) travel(a, b, pace)
  else keepDistance(a, b, range, pace, t)
}

function canCast(a, spell, b, t, distance, team) {
  const reversal = a.p.hero === 'muriel' && spell.slot === 'ultimate'
  const shatter = a.p.hero === 'feng-mao' && spell.slot === 'ultimate' && a.shatterUntil > t
  const spareTrap = spell.slot === 'primary' && a.trapCharges > 0
  const leap =
    ((a.p.hero === 'countess' || a.p.hero === 'boris' || a.p.hero === 'bayle' || a.p.hero === 'kallari') &&
      spell.slot === 'ultimate') ||
    (a.p.hero === 'serath' && spell.slot === 'primary')
  if (
    ((a.cd[spell.slot] ?? 0) > t &&
      !(spell.slot === 'ultimate' && a.reloadUntil > t) &&
      !shatter &&
      !spareTrap) ||
    ((a.debuff.ground || a.rootUntil > t) && (spell.type === 'MOBILITY' || leap)) ||
    (!reversal && !canChain(spell, b, t))
  )
    return false
  if (!canStart(a, spell, t)) return false
  if (a.diveExitUntil > t && spell.slot === 'alternative') return false
  if (a.p.hero === 'greystone' && spell.slot === 'ultimate' && a.hp > a.max * 0.35) return false
  // The chosen ally determines the landing. The current enemy's range
  // and existing control cannot prevent a global rescue.
  if (reversal) return a.mana >= spell.cost && team.some((x) => x !== a && x.hp)
  if (a.p.hero === 'zinx' && spell.slot === 'ultimate')
    return a.mana >= spell.cost && team.some((x) => x.hp > 0 && x.hp < x.max * 0.4)
  const usesHeat = a.p.hero === 'eden' && spell.slot === 'ultimate'
  if (!usesHeat && !shatter && a.mana < spell.cost && a.stats.mana) return false
  if (
    a.tower &&
    a.side !== a.tower.side &&
    a.p.hero === 'terra' &&
    spell.slot === 'ultimate' &&
    gap(a, a.tower) <= 1650
  )
    return true
  if (spell.slot === 'ultimate') {
    if (a.p.hero === 'boris' || a.p.hero === 'bayle') return distance <= grabReach(a.p.hero)
    if (a.p.hero === 'kallari') return distance <= guillotineRange
    if (a.p.hero === 'scarlett') return distance <= 960
    if (a.p.hero === 'drongo') return distance <= 1550
    if (a.p.hero === 'murdock') return b.hp > 0
  }
  if (a.p.hero === 'scarlett' && spell.slot === 'primary') return distance <= 560
  if (a.p.hero === 'riktor') return riktorReady(a, spell, b, t, distance, team)
  if (a.p.hero === 'mourn' && spell.slot === 'alternative') return distance <= abductRange
  if (a.p.hero === 'adele' && spell.slot === 'alternative') return distance <= lashRange
  if (a.p.hero === 'adele' && spell.slot === 'ultimate') return distance <= 550
  if (a.p.hero === 'phase') return phaseReady(a, spell, b, t, team)
  if (a.p.hero === 'wraith') return wraithReady(a, spell, b, t, distance)
  if (a.p.hero === 'countess' && spell.slot === 'secondary') return distance <= eventideReach
  if (a.p.hero === 'feng-mao' && spell.slot === 'primary') return distance <= 900
  if (a.p.hero === 'serath' && spell.slot === 'secondary') return distance <= ascendRange && b.hp > 0
  if (a.p.hero === 'sevarog' && spell.slot === 'alternative') return distance <= rushRange && b.hp > 0
  if (outOfReach(a, b, t) && !spell.healOnly && spell.type !== 'RANGED') {
    const ranged = spell.slot === 'alternative' && (a.p.hero === 'narbash' || a.p.hero === 'khaimera')
    if (!ranged) return false
  }
  if (a.p.hero === 'eden' && a.melee && spell.slot === 'alternative') return distance <= 1300
  if (a.p.hero === 'shinbi' && spell.slot === 'primary') return distance <= wolfRange && b.hp > 0
  if (a.p.hero === 'akeron' && spell.slot === 'secondary') return distance <= webRange && b.hp > 0
  if (a.p.hero === 'gideon') {
    if (spell.slot === 'ultimate') return distance <= blackHoleRadius
    if (spell.slot === 'secondary')
      return (
        distance <= tornSpaceReach(spell.rank) && a.mana >= spell.cost + (readyBlackHole(a, t)?.cost ?? 0)
      )
  }
  if (a.p.hero === 'lt-belica') return belicaReady(a, spell, b, t, distance)
  if (a.p.hero === 'the-fey') {
    if (spell.slot === 'secondary') return distance <= 1800
    if (spell.slot === 'alternative') return distance <= 1400
  }
  if (a.p.hero === 'argus') return argusReady(a, spell, b, t, distance)
  if (a.p.hero === 'wukong') return wukongReady(a, spell, b, t, distance)
  if (a.p.hero === 'steel') return steelReady(a, spell, b, t, distance)
  if (a.p.hero === 'grux') return gruxReady(a, spell, b, t, distance)
  if (a.p.hero === 'rampage') {
    if (spell.slot === 'alternative') return distance <= pounceReach(a, t)
    if (spell.slot === 'primary') return distance <= boulderReach
    if (spell.slot === 'secondary') return distance <= rumbleRadius
  }
  if (a.p.hero === 'gadget' && spell.slot === 'secondary' && distance > a.range)
    return (
      distance <= 1750 &&
      !a.spells.some(
        (s) => (s.slot === 'alternative' || s.slot === 'primary') && !(a.cd[s.slot] > t) && a.mana >= s.cost,
      )
    )
  if (a.p.hero === 'adele' && spell.slot === 'secondary') return distance <= vineRadius
  if (a.p.hero === 'aurora' && spell.slot === 'primary' && a.p.augment !== 'glacial-thorns')
    return distance > a.range && distance <= 900
  if (a.p.hero === 'skylar' && spell.slot === 'alternative' && a.beam?.until > t) return false
  if (a.p.hero === 'skylar' && spell.slot === 'secondary') return distance <= a.range + 100
  if (a.p.hero === 'murdock' && spell.slot === 'primary') return distance <= 1550
  if (a.p.hero === 'murdock' && spell.slot === 'secondary') return distance <= gunRange(a, t)
  if (a.p.hero === 'grim-exe' && spell.slot === 'alternative') return distance <= gunRange(a, t)
  if (a.p.hero === 'howitzer' && spell.slot === 'primary') return distance <= 2000
  if (a.p.hero === 'sevarog' && spell.slot === 'ultimate') return distance <= 425 && b.hp > 0
  if (a.p.hero === 'narbash') {
    if (spell.slot === 'primary')
      return team.some((ally) => ally.hp > 0 && ally.hp < ally.max && gap(a, ally) <= 1000)
    if (spell.slot === 'alternative') return distance <= 1500
  }
  if (a.p.hero === 'morigesh') {
    if (spell.slot === 'ultimate') return !!curseTarget(a)
    if (spell.slot === 'alternative') return distance <= markRange && b.hp > 0
    if (spell.slot === 'primary')
      return distance <= a.range * (a.p.augment === 'cursed-infestation' ? 1.1 : 1) && b.hp > 0
  }
  if (a.p.hero === 'khaimera') {
    // Close the gap before starting Unleash. Save Invigorate for a cleanse
    // (handled before normal casts) or until the heal is useful.
    if (spell.slot === 'primary') return distance <= a.range
    if (spell.slot === 'secondary') return a.hp < a.max * 0.6
    if (spell.slot === 'alternative')
      return (
        distance <= (a.p.augment === 'feral-ambush' ? 1265 : 1150) &&
        (distance > a.range || (!unleashing(a, t) && b.hp < b.max * 0.5))
      )
    if (unleashing(a, t) && distance <= a.range) return false
  }
  if (
    spell.type === 'HEALING' &&
    spell.healOnly &&
    a.p.hero !== 'maco' &&
    !a.support &&
    a.hp > 0.9 * a.max &&
    !preferredRecipient(a, team, spell)
  )
    return false
  if (a.p.hero === 'kira' && spell.slot === 'primary') return b.hp > 0 && vengeance(a, b, t) > 0
  if (a.p.hero === 'kira' && spell.slot === 'ultimate') return purgeInRange(a, t)
  if (a.p.hero === 'yurei' && spell.slot === 'alternative') return distance <= 1580 && b.hp > 0
  if (a.p.hero === 'zarus' && spell.slot === 'alternative') return distance <= 2100 && b.hp > 0
  if (a.p.hero === 'murdock' && spell.slot === 'alternative') return distance <= buckshotRange && b.hp > 0
  const aug = a.p.augment
  if (spell.slot === 'primary' && aug === 'wild-growth') return distance <= 1.3 * Math.max(a.range, 1200)
  if (spell.slot === 'alternative' && aug === 'lunge-crunch') return distance <= 1035
  if (spell.slot === 'alternative' && aug === 'infinite-impact') return true
  return distance <= (spell.type === 'MOBILITY' ? 900 : a.melee ? 550 : Math.max(a.range, 1200)) && b.hp > 0
}

// Estimate contact with the current target. A hook can still be dodged
// or intercepted after the decision. Passive and conditional procs do
// not justify changing the rotation.
function interruptDelay(a, spell, b, t, distance) {
  const hero = a.p.hero
  const { slot, control, stun } = spell
  if (hero === 'adele' && slot === 'ultimate') return 0
  if (hero === 'drongo' && slot === 'ultimate' && canDisplace(b, t)) return 0
  if (hero === 'crunch' && slot === 'alternative') return 0.25
  if (slot === 'alternative' && (hero === 'riktor' || hero === 'mourn')) {
    if (!canDisplace(b, t) || (hero === 'riktor' && a.p.augment === 'wardens-leash' && a.aidFocus != null))
      return Infinity
    return hero === 'riktor' ? distance / hookSpeed : abductDelay(distance)
  }
  if (hero === 'muriel') return slot === 'alternative' && distance > 500 ? 1.1 : Infinity
  if (
    !(
      stun ||
      ['stun', 'silence', 'suppress', 'suspend', 'restrain', 'mesmerize', 'fear'].includes(control?.kind)
    )
  )
    return Infinity
  if (hero === 'mourn') return distance <= 250 ? 0 : 1.5
  if (hero === 'grux' && slot === 'primary') return grabDelay(distance)
  if (hero === 'lt-belica' && slot === 'primary') return spell.windup + (distance * 0.3) / 1300
  if (hero === 'narbash') return slot === 'alternative' ? distance / 3500 : 1.5
  if (hero === 'renna' || hero === 'zarus') return 1.5
  if (hero === 'howitzer') return Math.max(0.17, distance / 2400)
  if (hero === 'maco' && slot === 'ultimate') return 1
  if (hero === 'terra') return 1.25
  if (hero === 'boris') return 2.5
  if (hero === 'aurora' || hero === 'faith' || hero === 'kaelen') return Infinity
  return spell.windup
}

function counterSpell(a, b, t, distance, team) {
  if (
    !b.channel ||
    b.immuneUntil > t ||
    (b.reprisal?.amount > 0 && b.reprisal.until > t) ||
    b.fengWard > t ||
    b.energyShield?.until > t ||
    a.p.hero === 'wukong'
  )
    return
  let best
  let fastest = Math.min(b.channel.until, b.channelUntil) - t
  for (const s of a.spells) {
    const delay = Math.ceil(interruptDelay(a, s, b, t, distance) / step) * step
    if (delay < fastest && canCast(a, s, b, t, distance, team)) {
      best = s
      fastest = delay
      if (!delay) break
    }
  }
  return best
}

function act(a, team, enemies, t, rng, fight) {
  if (!a.hp || a.hidden > t || a.buff.stasis) return
  const b = closest(a, enemies, t, team)
  if (!b) return
  if (a.p.crest && a.crestReady <= t) crest(a, b, t, team, enemies)
  if (!a.hp || !b.hp || a.buff.stasis) return
  if (!(a.restrainUntil > t) && (a.ccUntil > t || a.silenceUntil > t || a.rootUntil > t)) {
    const release = a.spells.find(
      (s) => s.control?.kind === 'cleanse' && (a.cd[s.slot] ?? 0) <= t && (!a.stats.mana || a.mana >= s.cost),
    )
    if (release) {
      cast(a, b, release, t, rng, 1, team, fight.minute, enemies)
      a.castReady = Math.max(t + 0.75, a.castReady)
      return
    }
  }
  if (a.ccUntil > t) return
  move(a, b, t, fight.terrain)
  supportFence(a, t)
  if (a.channelUntil > t) return
  if (a.hidden > t || a.airborne > t) return
  const distance = gap(a, b)
  pulses(a, b, t, distance)
  const accuracy = a.settings.aim / 100
  if (t >= a.castReady && t >= a.silenceUntil) {
    if (a.p.hero === 'phase' && tryPhasePull(a, b, t, enemies)) {
      a.castReady = t + 0.75
      a.next = Math.max(a.next, t + 0.25)
      return
    }
    const hurt = a.support && team.some((ally) => ally.hp > 0 && ally.hp < 0.82 * ally.max)
    // Take the execute or enhanced Feast before another cast can lose the
    // window. Save Earth Shatter while healthy unless time is running out.
    const feng = a.p.hero === 'feng-mao'
    const finish = feng ? distance <= 550 && canExecute(a, b) : a.hemorrhage?.get(b) > t
    const trade = feng && a.style === 'auto' && !a.tower && distance <= 550
    const expiring = a.shatterUntil > t && a.shatterUntil <= t + 1
    const hold = feng && !finish && !expiring && a.hp > 0.35 * a.max && fight.seconds - t > 1
    const ready = (s) =>
      !(hold && s.slot === 'ultimate') &&
      canCast(a, s, b, t, distance, team) &&
      (a.p.hero !== 'zinx' ||
        s.slot !== 'alternative' ||
        team.some((ally) => ally !== a && ally.hp > 0 && ally.hp < ally.max))
    const spell =
      a.p.hero === 'wukong'
        ? chooseWukong(a, b, t, distance, ready)
        : (finish && a.spells.find((s) => s.slot === 'ultimate' && ready(s))) ||
          (b.channel && counterSpell(a, b, t, distance, team)) ||
          (trade && a.spells.find((s) => (s.slot === 'primary' || s.slot === 'secondary') && ready(s))) ||
          (a.tower &&
            a.side !== a.tower.side &&
            a.p.hero === 'terra' &&
            a.spells.find((s) => s.slot === 'ultimate' && ready(s))) ||
          (a.edenOther && prepareEden(a, b, t, distance)) ||
          (a.soulRip?.get(b) > t && a.spells.find((s) => s.slot === 'secondary' && ready(s))) ||
          (hurt &&
            (a.spells.find((s) => s.sustain && ready(s)) ||
              a.spells.find((s) => (s.stun || (s.control && s.control.kind !== 'cleanse')) && ready(s)))) ||
          (a.style === 'pressure' && a.spells.find((s) => !s.healOnly && ready(s))) ||
          a.spells.find((s) => ready(s) && (hurt || !a.support || !s.healOnly))
    if (spell) {
      if (a.swapWukong) {
        cast(a, b, a.swapWukong, t, rng, accuracy, team, fight.minute, enemies)
        a.swapWukong = null
        if (!a.hp || !b.hp) return
      }
      cast(a, b, spell, t, rng, accuracy, team, fight.minute, enemies)
      // Start placing Void Bomb as Seismic Assault begins to erupt.
      const spacing =
        a.p.hero === 'lt-belica' &&
        spell.slot === 'primary' &&
        a.spells.some((s) => s.slot === 'alternative' && !(a.cd.alternative > t) && a.mana >= s.cost)
          ? 0.375
          : 0.75
      a.castReady = t + spacing
      a.next = Math.max(a.next, t + 0.25)
      return
    }
  }
  if (distance <= attackRange(a, t) && b.hp) shoot(a, b, t, rng, accuracy, enemies)
}

export function shoot(a, b, t, rng, accuracy, enemies) {
  if (a.next > t || outOfReach(a, b, t)) return
  const interval = attackInterval(a, t)
  const dodging = b.settings.jumps && !(b.ccUntil > t || b.rootUntil > t || b.debuff.ground)
  if (dodging) {
    itemJump(b, t)
    if (outOfReach(a, b, t)) return
  }
  // Preserve fractional shot times for a 10 Hz beam on an 8 Hz simulation.
  // Lost contact, stuns and casts never bank extra shots.
  if (a.next <= t - step) a.next = interval < step ? t : t - step
  do {
    const sentry = a.sentry
    a.attempts++
    startAttackMovement(a, t)
    a.targets[b.index]++
    if (rng() < accuracy - (dodging ? 0.1 : 0)) basic(a, b, t, rng, enemies)
    else if (a.hallowed > 0) a.hallowed--
    // A landed Sentry shot speeds up the wait for the very next attack.
    a.next += a.sentry === sentry ? interval : attackInterval(a, t)
  } while (interval > 0 && interval < step && a.next <= t && a.hp && b.hp && !b.buff.stasis)
}

function summary(team) {
  const totals = {
    alive: 0,
    arrivals: 0,
    disabled: 0,
    interrupted: 0,
    longestCC: 0,
    pads: 0,
    towerShots: 0,
    towerDamage: 0,
    replicaShots: 0,
    health: 0,
    damage: 0,
    healing: 0,
    casts: 0,
    shots: 0,
    procs: 0,
    activations: 0,
    blinks: 0,
    resets: 0,
    refunds: 0,
  }
  for (const a of team) {
    for (const k of ['damage', 'healing', 'casts', 'shots', 'procs', 'activations', 'resets', 'refunds'])
      totals[k] += a[k]
    totals.arrivals += Number(a.arrival > 0)
    totals.disabled += a.disabled ?? 0
    totals.interrupted += a.interrupted ?? 0
    totals.longestCC = Math.max(totals.longestCC, a.longestCC ?? 0)
    totals.pads += Number(a.pad)
    totals.towerShots += a.towerShots ?? 0
    totals.towerDamage += a.towerDamage ?? 0
    totals.replicaShots += a.replicaShots ?? 0
    totals.alive += Number(a.hp > 0)
    totals.blinks += Number(a.blinked)
    totals.health += a.hp / a.max
  }
  return totals
}

function readyAt(actor, t, rng) {
  actor.next = t + step * Math.floor(rng() * 4)
  actor.castReady = t + step * Math.floor(rng() * 5)
}

// Stay clear of proximity effects and deployed traps. An already committed
// dash or rewind can move a fighter during upkeep, so separate them every tick.
function disengage(actor) {
  actor.recovering = true
  actor.x = 0
  actor.y = actor.side ? 10000 : -10000
}

function regroup(actors, t, rng) {
  formation(actors, rng)
  for (const actor of actors) {
    actor.recovering = false
    actor.next = Math.max(actor.next, t)
    actor.castReady = Math.max(actor.castReady, t)
    // Neither Wraith's rewind nor Wukong's followers should refer to a
    // position used only to keep the two sides apart during recovery.
    if (actor.trail) actor.trail.length = 0
    if (actor.clones)
      for (const clone of actor.clones) {
        clone.x = actor.x
        clone.y = actor.y
      }
  }
}

export function skirmish(
  profiles,
  settings,
  seed,
  group,
  { split = false, reverse = false, track, reengage = false } = {},
) {
  const rng = sequence(seed)
  const lineup = group?.seats ?? profiles.map((_, i) => i)
  const boundary = group ? 5 : profiles.length / 2
  // Give the other side the first set of random draws on the paired trial.
  // Plans and target IDs stay attached to their original seats.
  const order = reverse
    ? [...lineup.filter((i) => i >= boundary), ...lineup.filter((i) => i < boundary)]
    : lineup
  const tower = makeTower(settings.terrain, settings.minute)
  const roster = order.map((i) => {
    const side = Number(i >= boundary)
    const actor = combatant(profiles[i], i, side, settings.sides[side], group?.plans[i])
    if (tower) actor.tower = tower
    if (group || i === track) actor.castsBySlot = {}
    if (group) {
      actor.absorbed = 0
      actor.interactions = new Set()
      actor.openingCasts = []
    }
    return actor
  })
  // Back It Up can reach into the two seconds before Wraith joins a fight.
  const snipers = roster.filter((a) => a.p.hero === 'wraith')
  for (const actor of roster) actor.trackPosition = snipers.some((s) => s.side !== actor.side)
  // A later arrival must not change the fight before they join.
  const starters = roster.filter((a) => !a.arrival)
  for (const actor of starters) readyAt(actor, 0, rng)
  formation(starters, rng)
  const splitTargets = split && starters.length > 2 && openingTargets(starters, rng)
  const teams = [[], []]
  const actors = []
  const pending = roster.slice().sort((a, b) => a.arrival - b.arrival)
  const resumeAt = settings.seconds + recoverySeconds
  const end = reengage ? resumeAt + settings.seconds : settings.seconds
  const noEnemies = []
  let bout = settings
  for (let t = 0; t < end; t += step) {
    const recovering = t >= settings.seconds && t < resumeAt
    if (t === resumeAt) {
      regroup(actors, t, rng)
      // Cast decisions use the absolute deadline of the current exchange.
      bout = { ...settings, seconds: end }
    }
    while (pending.length && pending[0].arrival <= t) {
      const entrant = pending.shift()
      if (t) {
        const foe = closest(entrant, teams[1 - entrant.side], t, teams[entrant.side])
        // A rotating player arrives just beyond their target's position.
        if (foe) {
          entrant.x = foe.x + (entrant.side ? -1 : 1) * Math.min(entrant.range, 500)
          entrant.y = foe.y
        }
        readyAt(entrant, t, rng)
      }
      entrant.allies = teams[entrant.side]
      entrant.foes = teams[1 - entrant.side]
      if (t) for (const owner of entrant.foes) if (owner.traps?.length) watchTraps(entrant, owner)
      entrant.terrain = settings.terrain
      entrant.rng = rng
      entrant.minute = settings.minute
      teams[entrant.side].push(entrant)
      actors.push(entrant)
    }
    for (const actor of actors) {
      actor.now = t
      if (recovering) disengage(actor)
      // A late burn can keep combat active into the second exchange. Restore
      // out-of-combat item bonuses only after the last damage has expired.
      if (reengage && actor.itemCombat && !(actor.combatEnd > t)) actor.itemCombat = false
      if (actor.revivalAt) supportReturn(actor, t)
      if (actor.reviveAt) itemRebirth(actor, t)
    }
    for (const actor of actors)
      if (actor.p.hero === 'narbash')
        narbashAura(actor, teams[actor.side], recovering ? noEnemies : teams[1 - actor.side], t, step, heal)
    // Keep the same actors and clock for cooldowns, regeneration, delayed
    // hits and revivals. Only the two active windows can start new attacks.
    for (const actor of actors)
      if (actor.hp > 0) upkeep(actor, t, step, recovering ? noEnemies : teams[1 - actor.side])
    if (!recovering) {
      // Shuffle initiative every tick so scoreboard position grants no priority.
      for (let i = actors.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        const swap = actors[j]
        actors[j] = actors[i]
        actors[i] = swap
      }
      for (const actor of actors) act(actor, teams[actor.side], teams[1 - actor.side], t, rng, bout)
      if (tower) towerTick(tower, actors, t, towerHit)
    }
    for (const actor of actors) if (actor.hp > 0) trackControl(actor, t, step)
    if (teams.some((team) => team.every((a) => a.hp <= 0 && !a.reviveAt && !a.revivalAt))) break
  }
  const [ours, theirs] = teams.map(summary)
  const outcome = Math.sign(ours.alive - theirs.alive || (reengage ? 0 : ours.health - theirs.health))
  if (group && reverse) roster.sort((a, b) => lineup.indexOf(a.index) - lineup.indexOf(b.index))
  const fighters = group
    ? roster.map((a) => ({
        seat: a.index,
        joined: actors.includes(a),
        survived: actors.includes(a) && a.hp > 0,
        absorbed: a.absorbed,
        disabled: a.disabled ?? 0,
        interrupted: a.interrupted ?? 0,
        longest: a.longestCC ?? 0,
        damage: a.damage,
        healing: a.healing,
        aid: Object.values(a.given ?? {}),
        interactions: [...a.interactions],
        openingCasts: a.openingCasts,
        gear: gearResult(a),
        towerShots: a.towerShots ?? 0,
        towerDamage: a.towerDamage ?? 0,
        replicaShots: a.replicaShots ?? 0,
        targets: a.targets,
      }))
    : undefined
  return {
    ours,
    theirs,
    fighters,
    gear: track == null ? undefined : gearResult(roster.find((a) => a.index === track)),
    split: splitTargets,
    score: 0.5 + 0.5 * outcome,
    elimination: !ours.alive || !theirs.alive,
  }
}

function gearResult(a) {
  if (!a?.castsBySlot) return
  return {
    eligible: !!(a.stats.critChance > 0 || a.combatCritHits || a.imperatorBonus),
    hits: a.combatCritAttempts ?? 0,
    crits: a.combatCritHits ?? 0,
    bonus: a.imperatorBonus ?? 0,
    refunds: a.itemRefunds ?? {},
    casts: a.castsBySlot,
  }
}

// Include trials with no procs or an early death in the denominator.
// Keep each timer separate. Parallel cooldowns cannot be added into one
// measure of how much longer the hero could act.
export function gearMeans(trials) {
  const crits = trials.some((row) => row?.eligible && row.hits)
  if (!crits && !trials.some((row) => row && Object.keys(row.refunds).length)) return
  const total = { hits: 0, crits: 0, bonus: 0, refunds: {}, casts: {} }
  for (const result of trials) {
    if (!result) continue
    for (const key of ['hits', 'crits', 'bonus']) total[key] += result[key] / trials.length
    for (const key of ['refunds', 'casts']) {
      for (const [slot, value] of Object.entries(result[key]))
        total[key][slot] = (total[key][slot] ?? 0) + value / trials.length
    }
  }
  if (!crits) total.hits = 0
  return total
}

function fighterMeans(results) {
  return results[0].fighters.map(({ seat }, i) => {
    const total = {
      seat,
      joined: 0,
      survived: 0,
      disabled: 0,
      interrupted: 0,
      longest: 0,
      towerShots: 0,
      towerDamage: 0,
      replicaShots: 0,
      damage: 0,
      healing: 0,
    }
    const gear = gearMeans(results.map((trial) => trial.fighters[i].gear))
    if (gear) total.gear = gear
    const counts = Array(10).fill(0)
    const events = new Map()
    const openings = new Map()
    const aid = {}
    for (const trial of results) {
      const f = trial.fighters[i]
      if (f.openingCasts.length) {
        const key = f.openingCasts.map((c) => c.slot + (c.form ?? '')).join(',')
        const opening = openings.get(key) ?? {
          count: 0,
          casts: f.openingCasts.map((c) => ({ ...c, time: 0 })),
        }
        opening.count++
        for (const [j, cast] of f.openingCasts.entries()) opening.casts[j].time += cast.time
        openings.set(key, opening)
      }
      for (const event of f.interactions) events.set(event, (events.get(event) ?? 0) + 1)
      for (const k of [
        'joined',
        'survived',
        'disabled',
        'interrupted',
        'longest',
        'damage',
        'healing',
        'towerShots',
        'towerDamage',
        'replicaShots',
      ])
        total[k] += Number(f[k]) / results.length
      f.targets.forEach((v, j) => {
        counts[j] += v
      })
      for (const link of f.aid) addAid(aid, link, results.length)
    }
    const opening = [...openings.values()].sort((a, b) => b.count - a.count)[0]
    if (opening) {
      for (const cast of opening.casts) cast.time /= opening.count
      total.opening = { casts: opening.casts, share: opening.count / results.length }
    }
    total.aid = Object.values(aid)
    if (events.size)
      total.interactions = Object.fromEntries([...events].map(([label, n]) => [label, n / results.length]))
    const most = Math.max(...counts)
    total.target = most ? counts.indexOf(most) : -1
    return total
  })
}

function aggregate(results) {
  const means = (side) =>
    Object.fromEntries(
      Object.keys(results[0][side]).map((k) => [
        k,
        results.reduce((n, x) => n + x[side][k], 0) / results.length,
      ]),
    )
  const total = (key) => results.reduce((sum, r) => sum + Number(r[key]), 0)
  const points = total('score')
  // Round the leader's share once so swapping sides also swaps the labels
  // when the underlying split is, for example, 67.5 to 32.5.
  const other = results.length - points
  const leading = Math.round((Math.max(points, other) * 100) / results.length)
  const split = results.filter((r) => r.split)
  const splitPoints = split.reduce((sum, r) => sum + r.score, 0)
  return {
    points,
    win: points >= other ? leading : 100 - leading,
    openings:
      split.length && split.length < results.length
        ? {
            nearby: { points: points - splitPoints, trials: results.length - split.length },
            split: { points: splitPoints, trials: split.length },
          }
        : undefined,
    eliminated: Math.round((total('elimination') * 100) / results.length),
    ours: means('ours'),
    theirs: means('theirs'),
  }
}

// Only the selected fight changes during a drag. Retain one full-team
// result in the worker, scoped to this catalogue and number of trials.
export function createSimulator(db, trials = 120) {
  let previous, baseline
  return (input) => {
    const match = scoreboardMatch(db, input)
    const { players, role, bans, fight } = match
    const key = JSON.stringify([players, role, bans, { ...fight, group: undefined, expanded: false }])
    const result = runTrials(db, match, trials, previous === key ? baseline : undefined)
    previous = key
    baseline = result.team
    return result
  }
}

export function simulate(db, match, trials = 120) {
  return runTrials(db, scoreboardMatch(db, match), trials)
}

function runTrials(db, match, trials, baseline) {
  const { fight } = match
  const group = fight.group ?? { seats: duelSeats(match), plans: {} }
  const roster = combatMatch(db, match)
  const cache = new Map()
  const duels = [],
    team = []
  const rng = sequence(12702)
  for (let trial = 0; trial < trials; trial++) {
    const profiles = sampleTeams(db, roster, rng).map((player, i) => {
      const key = `${i}:${player.hero}:${player.role}`
      if (!cache.has(key))
        cache.set(
          key,
          profileFor(
            db,
            i === 0 ? { ...player, role: match.role } : player,
            fight.objectives,
            i,
            fight.minute,
          ),
        )
      return cache.get(key)
    })
    const seed = Math.imul(Math.floor(trial / 2) + 1, 2654435761) >>> 0
    const opening = { split: trial % 4 >= 2, reverse: trial % 2 === 1 }
    if (!baseline) team.push(skirmish(profiles, match.fight, seed, undefined, opening))
    duels.push(skirmish(profiles, fight, seed, group, opening))
  }
  return {
    team: baseline ?? aggregate(team),
    duel: { ...aggregate(duels), fighters: fighterMeans(duels) },
    trials,
  }
}
