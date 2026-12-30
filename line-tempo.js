import { active, schedule } from './hero-timing.js'
import { gap } from './position.js'
import { shieldBlocks } from './steel.js'

// Omeda 1.19, Line Tempo. Kiba's melee reach is a separate stat.
// Interpret the size as a radius, following the projectile radius in 1.12.
export const wolfRange = 1650
const step = 0.125
const epsilon = 1e-8

export function lineTempo(ctx) {
  lineProjectile(ctx, wolfRange, 3800, 95)
}

export function lineProjectile(
  { a, b, t, enemies, defenders = a.foes ?? enemies, roll, strike },
  reach,
  speed,
  radius,
  firstOnly = false,
) {
  if (!roll()) return
  const stride = speed * step
  const origin = { x: a.x ?? 0, y: a.y ?? 0 }
  const d = gap(origin, b)
  const dx = d ? ((b.x ?? 0) - origin.x) / d : a.side ? -1 : 1
  const dy = d ? ((b.y ?? 0) - origin.y) / d : 0
  const point = (s) => ({ x: origin.x + s * dx, y: origin.y + s * dy })
  const project = (target) => {
    const x = (target.x ?? 0) - origin.x
    const y = (target.y ?? 0) - origin.y
    return { along: x * dx + y * dy, across: x * dy - y * dx }
  }
  const positions = new Map(enemies.map((target) => [target, project(target)]))
  const hit = new Set()

  // Interpolate both positions to the instant the projectile passes the target.
  // Stop partway through the final tick, even if a target moves into range later.
  function advance(time, index) {
    const start = (index - 1) * stride
    const front = Math.min(reach, start + stride)
    const from = point(start)
    const contacts = []
    for (const target of enemies) {
      if (hit.has(target)) continue
      const now = project(target)
      const before = positions.get(target) ?? now
      positions.set(target, now)
      if (!active(target, time)) continue
      const closing = stride - (now.along - before.along)
      const offset = before.along - start
      if (Math.abs(closing) < epsilon && Math.abs(offset) > epsilon) continue
      const fraction = Math.abs(closing) < epsilon ? 0 : offset / closing
      const distance = start + stride * fraction
      if (distance < start - epsilon || distance > front + epsilon) continue
      const across = before.across + fraction * (now.across - before.across)
      if (Math.abs(across) > radius + epsilon) continue
      contacts.push({ target, distance })
    }
    contacts.sort((x, y) => x.distance - y.distance)
    // A hook stops at the first body, even if a spell shield absorbs it.
    // A wall behind that hero never receives the projectile.
    const end = firstOnly && contacts.length ? contacts[0].distance : front
    const wall = shieldBlocks(from, point(end), time, defenders, 'projectile')
    // A once-only item proc belongs to the first hit along the path.
    for (const { target, distance } of contacts) {
      if (wall && shieldBlocks(from, point(distance), time, defenders, 'projectile')) break
      hit.add(target)
      strike(target, time)
      if (firstOnly) return false
    }
    return !wall
  }
  schedule(a, t + step, advance, Math.ceil(reach / stride), step)
}
