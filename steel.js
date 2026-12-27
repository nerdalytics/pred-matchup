import { active, log, schedule, slow } from './hero-timing.js'
import { gap, travel } from './position.js'

const point = (a) => ({ x: a.x ?? 0, y: a.y ?? 0 })
const rushReach = 900
const slamReach = (a) => (a.p.augment === 'colossal-crash' ? 1430 : 1300)

function direction(a, b) {
  const d = gap(a, b)
  return d
    ? { x: ((b.x ?? 0) - (a.x ?? 0)) / d, y: ((b.y ?? 0) - (a.y ?? 0)) / d }
    : { x: a.side ? -1 : 1, y: 0 }
}
function offset(a, dir, n) {
  return { x: (a.x ?? 0) + dir.x * n, y: (a.y ?? 0) + dir.y * n }
}

function available(a, slot, t) {
  return !(a.cd[slot] > t) && a.spells.some((s) => s.slot === slot && a.mana >= s.cost)
}

export function steelEngageDistance(a, t) {
  if (available(a, 'ultimate', t)) return slamReach(a)
  if (available(a, 'primary', t)) return rushReach
  return a.range
}

export function steelReady(a, s, b, t, distance) {
  const bashNext =
    a.rushFollowUntil > t && a.rushFocus === b && distance <= 550 && available(a, 'alternative', t)
  if (s.slot === 'ultimate')
    return !bashNext && distance <= slamReach(a) && !(a.rootUntil > t || a.debuff.ground)
  if (s.slot === 'primary') {
    if (distance > rushReach) return false
    if (available(a, 'ultimate', t) && !a.debuff.ground && !(a.rootUntil > t)) {
      const setup = flank(a, b, a.allies ?? [], t)
      if (setup && gap(a, setup) > distance) return false
    }
    return true
  }
  if (s.slot === 'alternative') return distance <= 550
  return !bashNext && distance <= 1300 && !(a.forceWall?.until > t)
}

// Only direct projectiles. Piercing and multi-shot casts test the actual
// segment of each shot instead of cancelling an entire cast on launch.
const missiles = {
  argus: 'p',
  dekker: 'a',
  drongo: 'pa',
  gadget: 'p',
  'grim-exe': 'p',
  howitzer: 'p',
  'iggy-scorch': 'a',
  kallari: 'a',
  kira: 'a',
  legion: 'a',
  morigesh: 'p',
  mourn: 'a',
  muriel: 'a',
  narbash: 'a',
  rampage: 'p',
  riktor: 'a',
  skylar: 'p',
  'the-fey': 's',
  zinx: 'p',
}

function crosses(w, from, to) {
  const u = (from.x - w.x) * w.dir.x + ((from.y ?? 0) - w.y) * w.dir.y
  const v = (to.x - w.x) * w.dir.x + ((to.y ?? 0) - w.y) * w.dir.y
  if (u * v > 0 || u === v) return false
  const f = u / (u - v)
  const dx = from.x - w.x + f * (to.x - from.x)
  const dy = (from.y ?? 0) - w.y + f * ((to.y ?? 0) - (from.y ?? 0))
  return dx * dx + dy * dy <= w.halfWidth ** 2
}

export function shieldBlocks(a, b, t, enemies, slot) {
  if (slot === 'basic') {
    if (a.melee || a.beam?.until > t) return false
  } else if (slot !== 'projectile' && !missiles[a.p.hero]?.includes(slot[0])) return false
  const defenders = a.foes ?? b.allies ?? (enemies?.length ? enemies : [b])
  for (const owner of defenders) {
    const wall = owner.forceWall
    if (owner.hp && wall?.until > t && crosses(wall, a, b)) {
      log(owner, 'Force Shield · projectile blocked')
      return true
    }
  }
  return false
}

// Use the same ally for the approach and the landing. A protector tries
// to put Steel between the attacker and the ally. A pressure opener can
// instead jump behind that attacker to push them toward the team.
function flank(a, b, allies, t) {
  if (!(a.support || a.style === 'pressure')) return
  let ally
  for (const x of allies) {
    if (x === a || !active(x, t)) continue
    if (!ally || (a.support ? x.hp / x.max < ally.hp / ally.max : gap(b, x) < gap(b, ally))) ally = x
  }
  if (!ally || !gap(ally, b)) return
  return offset(b, direction(ally, b), a.support ? -180 : 180)
}

function movable(x, time) {
  return !(
    x.immuneUntil > time ||
    (x.reprisal?.amount > 0 && x.reprisal.until > time) ||
    (x.obliteratorUntil > time && x.channelUntil > time)
  )
}

function follow(a, b, time) {
  a.rushFocus = b
  a.rushFollowUntil = time + 1.875
}

function slam({ a, b, t, s, allies, roll, area, lock, strike, effects }) {
  const center = point(a)
  const setup = available(a, 'primary', t) && flank(a, b, allies, t)
  travel(center, setup || point(b), slamReach(a))
  const crash = a.p.augment === 'colossal-crash'
  const landed = roll()
  a.airborne = t + s.windup
  schedule(a, a.airborne, (time) => {
    Object.assign(a, center)
    if (!landed) return
    for (const x of area(center, crash ? 770 : 700, time)) {
      if (effects.blocked(x, time)) continue
      const before = x.ccUntil
      lock(x, time)
      if (crash && movable(x, time)) travel(x, a, -200)
      strike(x, time)
      if (x === b) follow(a, b, time)
      if (x.ccUntil > before) log(a, 'Shield Slam · landing stun')
    }
  })
}

function rush({ a, b, s, t, roll, lock, strike, enemies, effects }) {
  const start = point(a)
  const dir = direction(a, b)
  const length = Math.min(rushReach, gap(a, b) + 250)
  const aimed = roll()
  const struck = new Set()
  // Sweep in three steps. Victims stay in front of the charging shield,
  // with their lateral offset intact. Each can be hit and stunned once.
  a.rushUntil = a.channelUntil = t + s.windup
  a.immuneUntil = Math.max(a.immuneUntil ?? 0, a.rushUntil)
  schedule(
    a,
    t + 0.125,
    (time, i) => {
      const progress = (length * i) / 3
      Object.assign(a, offset(start, dir, progress))
      if (!aimed) return
      for (const x of enemies) {
        if (!active(x, time)) continue
        const dx = (x.x ?? 0) - start.x,
          dy = (x.y ?? 0) - start.y
        const along = dx * dir.x + dy * dir.y
        if (Math.abs(dx * dir.y - dy * dir.x) > 150) continue
        if (!struck.has(x)) {
          if (along < progress - length / 3 - 1e-8 || along > progress + 1e-8) continue
          struck.add(x)
          if (effects.blocked(x, time)) continue
          lock(x, time)
          strike(x, time)
          if (x === b) follow(a, b, time)
        }
        if (!x.hp || !movable(x, time) || effects.blocked(x, time) || along > progress + 125) continue
        Object.assign(x, offset(x, dir, progress + 125 - along))
        log(a, 'Bull Rush · pushed along charge')
      }
    },
    3,
    0.125,
  )
}

function bash({ a, b, t, roll, area, lock, strike, effects }) {
  if (!roll()) return
  const dir = direction(a, b)
  for (const x of area(a, 550)) {
    if (((x.x ?? 0) - (a.x ?? 0)) * dir.x + ((x.y ?? 0) - (a.y ?? 0)) * dir.y < 0 || effects.blocked(x, t))
      continue
    const before = x.ccUntil
    const chained = x === a.rushFocus && a.rushFollowUntil > t && before > t
    lock(x, t)
    strike(x, t)
    if (x.ccUntil > before) log(a, chained ? 'Shield Bash · chained stun' : 'Shield Bash · frontal stun')
  }
}

function forceShield({ a, b, s, r, t, enemies, strike, effects }) {
  const adaptive = a.p.augment === 'adaptive-force'
  if (adaptive) {
    // Store charge deadlines separately. The next cast can spend a spare
    // charge while the first one recovers.
    a.wallCharges = (a.wallCharges ?? []).filter((at) => at > t)
    a.wallCharges.push(t + s.cooldown)
    a.cd.secondary = a.wallCharges.length < 2 ? t : Math.min(...a.wallCharges)
  }
  const dir = direction(a, b)
  const center = offset(a, dir, Math.min(300, gap(a, b) / 2))
  const wall = { ...center, dir, halfWidth: adaptive ? 250 : 500, until: t + 4 }
  a.forceWall = wall
  const positions = new Map(enemies.map((x) => [x, point(x)]))
  const crossed = new Set()
  schedule(
    a,
    t + 0.125,
    (time) => {
      if (a.forceWall !== wall || time >= wall.until) return false
      for (const x of enemies) {
        if (crossed.has(x)) continue
        const start = positions.get(x)
        positions.set(x, point(x))
        if (!start || !active(x, time) || !crosses(wall, start, x)) continue
        crossed.add(x)
        if (effects.blocked(x, time)) continue
        strike(x, time)
        slow(x, time, (20 + 5 * r) / 100, 1)
        log(a, 'Force Shield · first crossing')
      }
    },
    31,
    0.125,
  )
}

export function steel(ctx) {
  if (ctx.slot === 'primary') rush(ctx)
  else if (ctx.slot === 'alternative') bash(ctx)
  else if (ctx.slot === 'secondary') forceShield(ctx)
  else slam(ctx)
  return true
}
