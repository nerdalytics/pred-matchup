import { active, log, schedule, slow, value } from './hero-timing.js'
import { canDisplace, facing, gap, inPath, projection, travel } from './position.js'

// Smash 'n Grab ranges from patch 1.4, full charge time from 1.4.5.
// Patch 1.12 gives Stampede's distance. Estimate both half-widths using
// the same 150-unit corridor as Bull Rush.
const grabMin = 600
const grabMax = 1800
const chargeReach = 1350
const halfWidth = 150
const tick = 0.125

export function gruxEngageDistance(a, t) {
  const ready = (slot) => !(a.cd[slot] > t) && a.spells.some((s) => s.slot === slot && s.cost <= a.mana)
  if (ready('primary')) return grabMax
  if (ready('secondary')) return chargeReach
  return a.range
}

export function gruxReady(a, s, b, t, distance) {
  if (!b.hp) return false
  if (s.slot === 'primary') return distance <= grabMax
  if (s.slot === 'secondary') return distance <= chargeReach
  if (s.slot === 'alternative') return distance <= 450 && (a.hp < a.max || t >= 1)
  return distance <= 550
}

function grab({ a, b, enemies, roll, repeat, strike, lock, effects }) {
  const dir = facing(a, b)
  const reach = Math.min(grabMax, Math.max(grabMin, gap(a, b)))
  // Aim along the original bearing. Assume linear charge growth and release
  // as soon as the chosen distance is available on a combat tick.
  const duration = 0.3 + (0.9 * (reach - grabMin)) / (grabMax - grabMin)
  repeat(
    1,
    Math.ceil(duration / tick - 1e-8) * tick,
    (time) => {
      if (!roll()) return
      for (const x of enemies) {
        if (!active(x, time) || !inPath(a, dir, x, 0, reach, halfWidth) || effects.blocked(x, time)) continue
        lock(x, time)
        if (canDisplace(x, time)) travel(x, a, gap(a, x))
        strike(x, time)
      }
    },
    true,
  )
}

function stampede({ a, b, t, enemies, roll, strike, effects }) {
  const start = { x: a.x ?? 0, y: a.y ?? 0 }
  const dir = facing(a, b)
  const aimed = roll()
  const hit = new Set()
  const dragged = new Set()
  // Estimate one windup tick followed by three movement steps. A missed
  // charge still moves Grux. The drag itself grants no stun or immunity.
  const step = chargeReach / 3
  a.channelUntil = a.rushUntil = t + 4 * tick
  schedule(
    a,
    t + tick,
    (time, i) => {
      if (
        a.ccUntil > time ||
        a.silenceUntil > time ||
        a.rootUntil > time ||
        a.debuff.ground ||
        a.buff.stasis
      ) {
        a.channelUntil = a.rushUntil = time
        return false
      }
      if (i === 1) return
      const distance = (i - 1) * step
      a.x = start.x + dir.x * distance
      a.y = start.y + dir.y * distance
      if (!aimed) return
      for (const x of enemies) {
        if (!active(x, time)) {
          dragged.delete(x)
          continue
        }
        if (!hit.has(x)) {
          if (!inPath(start, dir, x, distance - step, distance, halfWidth)) continue
          hit.add(x)
          if (effects.blocked(x, time)) continue
          if (canDisplace(x, time)) dragged.add(x)
          strike(x, time)
          slow(x, time, 0.45, 1.5)
        }
        if (!dragged.has(x)) continue
        if (
          !x.hp ||
          !canDisplace(x, time) ||
          !inPath(start, dir, x, distance - step - halfWidth, distance, halfWidth)
        ) {
          dragged.delete(x)
          continue
        }
        // Move only along the charge axis, preserving the lateral offset.
        const shift = projection(x, dir, a)
        x.x = (x.x ?? 0) + dir.x * shift
        x.y = (x.y ?? 0) + dir.y * shift
      }
    },
    4,
    tick,
  )
}

export function grux(ctx) {
  const { a, b, t, slot, r, area, roll, strike, effects, lock } = ctx
  if (slot === 'primary') grab(ctx)
  else if (slot === 'secondary') stampede(ctx)
  else if (slot === 'ultimate') {
    a.haste = value(a, a, 'Attack speed (%)')
    a.hasteUntil = t + 6 + 2 * r
    for (const x of area(a, 550)) lock(x, t)
  } else if (roll()) {
    const dir = facing(a, b)
    for (const x of area(a, 450)) {
      if (projection(a, dir, x) < 0) continue
      if (effects.blocked(x, t)) continue
      strike(x, t)
      effects.heal(a, value(a, x, 'Heal per target'), t, a)
      effects.onHit(a, x, t)
      effects.onHit(a, x, t)
      log(a, 'Double Pain applied two on-hits')
    }
  }
  return true
}
