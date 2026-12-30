import { hitValue } from './fight-profile.js'
import { active, log, slow, speed } from './hero-timing.js'
import { gap, travel } from './position.js'
import { shieldBlocks } from './steel.js'
import { effectiveArmor } from './targets.js'

// Treat the zero-cooldown, zero-cost ultimate as instant. Switch only to
// cast a learned, affordable, ready ability in the destination stance.
const toggle = { slot: 'ultimate', type: 'UTILITY', cost: 0, cooldown: 0, rank: 1, rows: [] }

const dashReach = 850
const vaultReach = 750
const pushDistance = 1000

export function wukongEngageDistance(a, t) {
  function reach(spells, cd) {
    const s = spells?.find((skill) => skill.type === 'MOBILITY')
    if (!s || cd?.[s.slot] > t || s.cost > a.mana) return a.range
    return s.spirit ? dashReach : vaultReach
  }
  return Math.max(reach(a.spells, a.cd), reach(a.wukongOther, a.wukongReserve))
}

function canDisplace(b, t) {
  return !(
    b.immuneUntil > t ||
    (b.reprisal?.amount > 0 && b.reprisal.until > t) ||
    (b.obliteratorUntil > t && b.channelUntil > t)
  )
}

// After spending both gap closers, an automatic shove can strand Wukong
// and his clones outside melee range. Keep the explicit Body rotation.
function usefulPush(a, s, b, t) {
  if (!a.wukongOther || a.support || b.channelUntil > t || !canDisplace(b, t)) return true
  // Estimate a finishing hit using permanent armor and current shields.
  const raw = hitValue(s.rows[0], a, b)
  if (b.hp <= raw) {
    const armor = effectiveArmor(a.p, a.build, 'physical', s.slot, b.stats)
    const shield = b.shields.reduce((sum, x) => sum + (x.until > t ? x.amount : 0), 0)
    if (b.hp + shield <= (raw * 100) / (100 + Math.max(0, armor))) return true
  }
  if (a.allies?.length > 1) {
    const end = { x: b.x, y: b.y, side: b.side }
    travel(end, a, -pushDistance)
    return a.allies.some((x) => x !== a && active(x, t) && gap(x, b) > x.range && gap(x, end) <= x.range)
  }
  return false
}

export function wukongReady(a, s, b, t, distance) {
  if (s.spirit) {
    if (s.slot === 'primary') return distance > a.range
    if (s.slot === 'secondary') return distance <= 1200
    return distance <= dashReach
  }
  if (s.slot === 'primary') return distance <= vaultReach
  return distance <= 550 && (s.slot !== 'alternative' || usefulPush(a, s, b, t))
}

// Close gaps with Windsurge, guard against incoming channels with Cyclebreaker,
// then vault and slam. Protectors can push sooner to make space.
function priority(a, s, b, t, distance) {
  if (s.spirit) {
    if (s.slot === 'primary') return 1
    if (s.slot === 'secondary') return a.hp < a.max / 2 || b.channelUntil > t ? 9 : 6
    return distance > a.range ? 8 : 3
  }
  if (s.slot === 'primary') return 5
  if (s.slot === 'secondary') return a.hasteUntil > t ? 7 : 4
  return a.support ? 10 : 2
}

// An inactive stance retains absolute deadlines. Every trial owns both
// cooldown maps but can share immutable spell profiles with other trials.
export function chooseWukong(a, b, t, distance, ready) {
  if (a.castReady > t || a.silenceUntil > t || a.ccUntil > t || a.channelUntil > t || a.buff.stasis) return
  let choice
  let best = 0
  function consider(spells) {
    for (const s of spells) {
      const score = priority(a, s, b, t, distance)
      if (score <= best || !ready(s)) continue
      choice = s
      best = score
    }
  }
  consider(a.spells)
  if (!a.wukongOther) return choice
  const current = a.cd
  a.cd = a.wukongReserve ??= {}
  consider(a.wukongOther)
  if (!choice || !a.wukongOther.includes(choice)) {
    a.cd = current
    return choice
  }
  a.wukongReserve = current
  const previous = a.spells
  a.spells = a.wukongOther
  a.wukongOther = previous
  a.swapWukong = toggle
  return choice
}

function cyclebreaker({ a, b, s, t, roll, repeat, strike, lock, rows, enemies }) {
  a.cycleGuard = Math.min(1, hitValue(rows[1], a, b) / 100)
  a.cycleUntil = t + s.windup
  repeat(
    1,
    s.windup,
    (time) => {
      if (a.ccUntil > time || a.silenceUntil > time || a.buff.stasis) return
      if (!active(b, time) || gap(a, b) > 1200 || !roll() || shieldBlocks(a, b, time, enemies, 'projectile'))
        return
      lock(b, time)
      strike(b, time)
    },
    true,
  )
}

// Aim just through the opponent so a later Force Push can send them back.
function windsurge({ a, b, t, roll, strike }) {
  const d = gap(a, b)
  if (d) {
    const travelFactor = Math.min(dashReach, d + 120) / d
    a.x += (b.x - a.x) * travelFactor
    a.y = (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * travelFactor
  }
  if (roll() && strike(b, t)) slow(b, t, 0.4, 0.5)
}

export function wukong(ctx) {
  const { a, b, t, s, slot, rows, roll, strike, lock, effects } = ctx
  if (slot === 'ultimate') log(a, a.spells[0]?.spirit ? '84000 Hairs · Spirit' : '84000 Hairs · Body')
  else if (s.spirit) {
    if (slot === 'primary') speed(a, t, hitValue(rows[0], a, b) / 100, 4)
    if (slot === 'secondary') cyclebreaker(ctx)
    if (slot === 'alternative') windsurge(ctx)
  } else if (slot === 'primary') {
    a.haste = hitValue(rows[0], a, b)
    a.hasteUntil = t + 4
    if (gap(a, b) > a.range) travel(a, b, Math.min(500, gap(a, b) - a.range / 2))
  } else if (roll()) {
    if (slot === 'secondary') {
      if (strike(b, t)) slow(b, t, 0.4, 0.75)
    } else if (!effects.blocked(b, t)) {
      lock(b, t)
      strike(b, t)
      if (b.hp && canDisplace(b, t)) {
        slow(b, t, 0.3, 0.75)
        travel(b, a, -pushDistance)
      }
    }
  }
  return true
}
