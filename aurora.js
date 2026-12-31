import { applyControl } from './cc.js'
import { hitValue } from './fight-profile.js'
import { gap, travel } from './position.js'

// See data/aurora.md for measured timings and assumed areas.
const within = (a, b, t, radius) => b.hp && !b.buff.stasis && !(b.hidden > t) && gap(a, b) <= radius

function frostHit(a, t, enemies) {
  if (!a.hp) return
  a.frost ??= { hits: 0 }
  const frost = a.frost
  if (frost.until <= t) frost.hits = 0
  frost.hits++
  if (frost.hits < 4) return
  if (!(frost.until > t)) {
    frost.start = t
    a.interactions?.add('Frost Storm activated')
  }
  frost.until = t + 3
  frost.enemies = enemies
}

// Shatter's two damage types still count as one successful basic.
export function auroraBasic(a, b, t, damage, enemies, hit) {
  const magic = hit(a, b, hitValue(a.basics[1], a, b), 'magical', t)
  if (damage || magic) frostHit(a, t, enemies.length ? enemies : [b])
}

function later(owner, at, impact) {
  owner.iceEvents ??= []
  owner.iceEvents.push({ at, impact })
}

export function auroraTick(a, t, dt, hit) {
  const frost = a.frost
  if (frost?.hits >= 4) {
    if (t <= frost.until && t > frost.start && !a.buff.stasis) {
      for (const target of frost.enemies) {
        if (within(a, target, t, 550)) hit(a, target, hitValue(a.passive, a, target) * dt, 'magical', t)
      }
    }
    if (t >= frost.until) a.frost = null
  }
  if (a.ring) {
    if (t >= a.ring.until) a.ring = null
    else a.ring.check(t)
  }
  // An explosion can schedule a second one on the same target.
  if (a.iceEvents) {
    const queue = a.iceEvents
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].at > t) continue
      const [event] = queue.splice(i, 1)
      event.impact(t)
    }
    if (!queue.length) a.iceEvents = null
  }
}

function slow(target, t, amount, duration) {
  if (target.immuneUntil > t) return
  target.slow = amount
  target.slowDuration = 0
  target.slowUntil = t + duration
}

function cryoseism(a, spell, t, enemies, strike, control, blocked) {
  // Overlapping blasts cannot multiply a single phase's damage on one hero.
  const first = new Set()
  const second = new Set()
  function explode(center, time, secondary) {
    const hit = secondary ? second : first
    for (const target of enemies) {
      if (hit.has(target) || !within(center, target, time, 320)) continue
      hit.add(target)
      if (!strike(target, time, spell.rows[secondary ? 1 : 0]) || !target.hp || secondary) continue
      slow(target, time, 0.5, 0.5)
      later(target, time + 0.5, (next) => explode(target, next, true))
    }
  }
  for (const target of enemies) {
    if (!within(a, target, t, 550) || blocked(target, t)) continue
    slow(target, t, 0.5, 1.5)
    later(target, t + 1.5, (time) => {
      if (!target.hp || target.buff.stasis) return
      // Another hero's longer stun cannot postpone this explosion.
      const end = time + spell.stun
      const freezeEnds = control(target, time, spell) ? Math.min(target.ccUntil, end) : end
      later(target, freezeEnds, (next) => explode(target, next, false))
    })
  }
}

// The cone stays where it was aimed. Moving out avoids the second hit.
function sweep(a, b, spell, t, enemies, strike) {
  const origin = { x: a.x, y: a.y }
  const dy = b.y - a.y
  const dx = b.x - a.x || (dy ? 0 : a.side ? -1 : 1)
  const angle = Math.SQRT1_2 * Math.sqrt(dx * dx + dy * dy)
  function wave(time, row) {
    for (const target of enemies) {
      if (!within(origin, target, time, 550)) continue
      const dot = dx * (target.x - origin.x) + dy * (target.y - origin.y)
      if (dot < angle * gap(origin, target)) continue
      if (!strike(target, time, row)) continue
      if (row === spell.rows[0]) slow(target, time, 0.25 + 0.05 * spell.rank, 1.25)
      if (a.p.augment === 'hypothermia') target.chilledUntil = time + 3
    }
  }
  wave(t, spell.rows[0])
  later(a, t + 0.8, (time) => wave(time, spell.rows[1]))
}

function hoarfrost(a, spell, t, enemies, strike, control) {
  const center = { x: a.x, y: a.y }
  const reached = new Set()
  const previous = new Map()
  a.ring = {
    until: t + 2.5,
    check(time) {
      for (const target of enemies) {
        if (reached.has(target) || !(target.hp > 0)) continue
        const delta = gap(center, target) - 540
        const last = previous.get(target) ?? delta
        previous.set(target, delta)
        if (Math.abs(delta) > 50 && last * delta > 0) continue
        if (target.hidden > time || target.airborne > time || target.buff.stasis) continue
        reached.add(target)
        control(target, time, spell)
        strike(target, time, spell.rows[0])
      }
    },
  }
  a.ring.check(t)
}

export function auroraCast(a, b, spell, t, rng, accuracy, enemies, effects) {
  // Only Boreal Sweep aims a cone. The other casts originate at Aurora.
  if (spell.slot === 'alternative' && rng() >= accuracy) return
  const triggered = new Set()
  function strike(target, time, row) {
    const dealt = effects.hit(a, target, hitValue(row, a, target), 'magical', time, spell.slot)
    if (!dealt) return false
    frostHit(a, time, enemies)
    if (!triggered.has(target)) {
      triggered.add(target)
      effects.spellEffects(a, target, spell, time)
    }
    return true
  }
  function control(target, time, skill) {
    if (effects.blocked(target, time) || !applyControl(a, target, skill, time)) return false
    effects.immobilize(a, target, time)
    return true
  }
  if (spell.slot === 'alternative') return sweep(a, b, spell, t, enemies, strike)
  if (spell.slot === 'secondary') return hoarfrost(a, spell, t, enemies, strike, control)
  if (spell.slot === 'ultimate') return cryoseism(a, spell, t, enemies, strike, control, effects.blocked)
  // Only Glacial Thorns can inflict damage at the start of the charge.
  const crystal = spell.rows.find((row) => row.kind === 'magical')
  if (crystal) {
    for (const target of enemies) {
      if (!within(a, target, t, 150)) continue
      control(target, t, { control: { kind: 'root', duration: [0.5] }, rank: 1 })
      strike(target, t, crystal)
    }
  }
  travel(a, b, 900)
}
