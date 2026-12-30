import { active, control, log, schedule } from './hero-timing.js'
import { gap } from './position.js'

const waveReach = 1300
const waveWidth = 145
const radius = 420

export function belicaReady(a, spell, _b, t, distance) {
  if (spell.slot === 'ultimate') return distance <= 1800
  if (distance > waveReach) return false
  if (spell.slot !== 'secondary') return true
  // Keep the stun and bomb affordable. A drone by itself cannot force a zap.
  const followUp = a.spells.filter(
    (s) => (s.slot === 'primary' || s.slot === 'alternative') && !(a.cd[s.slot] > t),
  )
  return !followUp.length || a.mana >= spell.cost + followUp.reduce((total, s) => total + s.cost, 0)
}

function deploy({ a, b, t, r, area, repeat, strike }) {
  const drone = {
    x: b.x,
    y: b.y,
    until: t + 12,
    radius: 1000,
    fire(x, time, casting = false) {
      if (strike(x, time)) {
        x.mana = Math.max(0, x.mana - (x.stats.mana ?? 0) * (r === 5 ? 0.06 : 0.025))
        log(a, casting ? 'Void Drone punished a cast' : 'Void Drone followed up ability damage')
      }
    },
  }
  a.drone = drone
  a.setup = { target: b, until: t + 2, reach: waveReach }
  repeat(12, 1, (time) => {
    if (a.drone !== drone) return false
    for (const x of area(drone, drone.radius, time)) x.mana *= 1 - (0.0125 + 0.0075 * r)
  })
}

function zap(a, x, time) {
  if (a.drone?.until > time && gap(x, a.drone) <= a.drone.radius) a.drone.fire(x, time)
}

function wave({ a, b, t, r, enemies, roll, strike, effects }) {
  a.setup = { target: b, until: t + 2, reach: waveReach }
  if (!roll()) return
  const origin = { x: a.x ?? 0, y: a.y ?? 0 }
  const d = gap(origin, b)
  const dx = d ? ((b.x ?? 0) - origin.x) / d : a.side ? -1 : 1
  const dy = d ? ((b.y ?? 0) - origin.y) / d : 0
  const visited = new Set()
  let previous = 0
  // Keep the line fixed in the world. Check the strip swept since the
  // last tick so a sidestep can miss and no victim gets hit twice.
  const advance = (time) => {
    const front = waveReach * Math.min(1, Math.max(0, (time - t - 0.35) / 0.3))
    for (const x of enemies) {
      if (visited.has(x) || !active(x, time)) continue
      const u = (x.x ?? 0) - origin.x,
        v = (x.y ?? 0) - origin.y
      const along = u * dx + v * dy
      if (along < previous || along > front || Math.abs(u * dy - v * dx) > waveWidth) continue
      visited.add(x)
      if (effects.blocked(x, time)) continue
      const damaged = strike(x, time)
      if (x.hp) {
        const before = x.ccUntil
        control(a, x, time, 'stun', r === 5 ? 1.5 : 1.2, effects.immobilize)
        if (x.ccUntil > before) {
          a.waveHits ??= new Map()
          a.waveHits.set(x, x.ccUntil)
          log(a, 'Seismic Assault stunned a hero')
        }
      }
      if (damaged) zap(a, x, time)
    }
    previous = front
    return front < waveReach
  }
  schedule(a, t + 0.35, advance, 4, 0.125)
}

function bomb({ a, b, t, r, roll, strike, area, rows }) {
  if (!roll()) return
  const center = { x: b.x, y: b.y }
  const explode = (time, second) => {
    const targets = area(center, radius, time)
    const isolated = a.p.augment === 'devastating-bombs' && targets.length === 1
    const applied = rows[0].factors?.some((factor) => factor.sourceId === 'augment-lt-belica-devastating-bombs')
    for (const x of targets) {
      const struckDuringStun = a.waveHits?.get(x) > time && x.ccUntil > time
      const extra = second ? 80 + 0.3 * (a.stats.magicalPower ?? 0) : 0
      if (
        !strike(
          x,
          time,
          rows[0],
          second ? 0 : isolated && !applied ? 1.15 : 1,
          extra * (isolated || applied ? 1.15 : 1),
        )
      )
        continue
      a.mana = Math.min(a.stats.mana, a.mana + 5 + r)
      if (struckDuringStun) log(a, 'Void Bomb hit during Seismic Assault')
      zap(a, x, time)
    }
  }
  schedule(a, t + 1, (time) => explode(time, false))
  if (r === 5) schedule(a, t + 1.9, (time) => explode(time, true))
}

export function belica(ctx) {
  const { a, b, t, slot, r, roll, lock, strike, rows } = ctx
  if (slot === 'secondary') deploy(ctx)
  else if (slot === 'primary') wave(ctx)
  else if (slot === 'alternative') bomb(ctx)
  else if (roll()) {
    const extra = b.stats.mana
      ? (b.stats.mana - b.mana) * (0.2 + 0.05 * r)
      : (b.max - b.hp) * (0.15 + 0.05 * r)
    lock(b, t)
    if (strike(b, t, rows[0], 1, Math.max(0, extra))) {
      zap(a, b, t)
      if (r === 3 && !b.hp && !b.revivalAt) {
        a.cd.ultimate = t
        a.resets++
        log(a, 'Neural Disruptor reset on takedown')
      }
    }
  }
  return true
}
