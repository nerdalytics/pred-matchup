import { applyControl, beginChannel } from './cc.js'
import { hitValue } from './fight-profile.js'
import { canDisplace, displace, gap } from './position.js'

const available = (b, t) => b.hp > 0 && !b.buff.stasis && !(b.hidden > t)
const point = (b) => ({ x: b.x ?? 0, y: b.y ?? 0 })
const nearby = (targets, center, radius, t) =>
  targets.filter((b) => available(b, t) && gap(center, b) <= radius)

export function howitzerBasic(a, b, t, enemies, hit) {
  if (a.salvoReady > t) return
  a.salvoReady = t + 16 - 0.5 * (a.p.level - 1)
  let mana = 0
  for (const target of nearby(enemies.length ? enemies : [b], b, 200, t)) {
    mana += hit(a, target, hitValue(a.passive, a, target), 'magical', t)
  }
  if (mana) a.interactions?.add('Armed Salvo hit')
  a.mana = Math.min(a.stats.mana, a.mana + mana)
}

// One central mine and an estimated perimeter. Moving through the ring
// can hit another mine even after the first enemy has left.
const ring = Array.from({ length: 10 }, (_, i) => ({
  x: 320 * Math.cos((i * Math.PI) / 5),
  y: 320 * Math.sin((i * Math.PI) / 5),
}))

export function howitzerCast(
  a,
  b,
  spell,
  t,
  rng,
  accuracy,
  enemies,
  { hit, spellEffects, immobilize, blocked },
) {
  a.salvoReady = Math.max(t, (a.salvoReady ?? t) - 5)
  const { slot, rows, rank } = spell
  const procs = new Set()
  function damage(target, time, portion = 1, row = rows[0]) {
    const dealt = hit(a, target, portion * hitValue(row, a, target), 'magical', time, slot)
    if (dealt && !procs.has(target)) {
      procs.add(target)
      spellEffects(a, target, spell, time)
    }
  }

  function cancel(time) {
    a.hoverUntil = time
    a.charge = a.barrage = null
  }
  if (slot === 'ultimate') {
    a.hoverUntil = t + 4
    beginChannel(a, a.hoverUntil, cancel)
    a.hoverSpeed = 0.8 + (a.p.augment === 'combat-thrusters' ? [0.3, 0.6, 1.15][rank - 1] : 0)
    let fired = 0
    a.barrage = (time) => {
      while (fired < 4 && time >= t + fired + 1) {
        fired++
        let focus = b
        if (!available(focus, time)) {
          focus = enemies.filter((target) => available(target, time)).sort((x, y) => gap(b, x) - gap(b, y))[0]
        }
        if (!focus) continue
        let hits = 0
        for (let i = 0; i < 8; i++) if (rng() < accuracy) hits++
        if (hits) for (const target of nearby(enemies, focus, 200, time)) damage(target, time, hits / 32)
      }
      if (fired === 4) a.barrage = null
    }
    return
  }

  if (slot === 'primary') {
    a.hoverUntil = t + 0.6
    beginChannel(a, a.hoverUntil, cancel)
    a.hoverSpeed = 0.6
    let previous = gap(a, b)
    a.charge = (time) => {
      // Release early if the target is about to leave range.
      const distance = gap(a, b)
      if (time < t + 0.6 && distance + (distance - previous) <= 2000) {
        previous = distance
        return
      }
      a.charge = a.channel = null
      a.channelUntil = a.hoverUntil = time
      if (!available(b, time) || distance > 2000 || rng() >= accuracy) return
      const center = point(b)
      const portion = 0.65 + 0.35 * Math.min(1, (time - t) / 0.6)
      const arrival = time + distance / 4000
      a.rocket = (now) => {
        if (now < arrival) return
        a.rocket = null
        for (const target of nearby(enemies, center, 320, now)) damage(target, now, portion)
      }
    }
    return
  }

  if (rng() >= accuracy) return
  const center = point(b)
  if (slot === 'secondary') {
    const arrival = t + gap(a, center) / 2400
    a.landMine = (time) => {
      if (time < Math.max(t + 0.17, arrival)) return
      const targets = nearby(enemies, center, 380, time)
      if (!targets.length && time < arrival + 2.5) return
      a.landMine = null
      for (const target of targets) {
        if (blocked(target, time)) continue
        if (applyControl(a, target, spell, time)) immobilize(a, target, time)
        damage(target, time)
        if (target.hp && canDisplace(target, time))
          displace(target, gap(target, center) ? center : a, a.p.augment === 'blast-off' ? -715 : -550)
      }
    }
    return
  }

  const touched = new Set()
  function explode(targets, time) {
    for (const target of targets) {
      if (blocked(target, time)) continue
      damage(target, time, 1, touched.has(target) ? rows[1] : rows[0])
      touched.add(target)
      if (target.immuneUntil > time) continue
      target.slow = 0.3 + 0.04 * (rank - 1)
      target.slowDuration = 0
      target.slowUntil = time + 1.5
    }
  }
  explode(nearby(enemies, center, 90, t), t)
  let mines = ring.map((p) => ({ x: center.x + p.x, y: center.y + p.y }))
  a.cluster = (time) => {
    if (time >= t + 7) {
      a.cluster = null
      return
    }
    mines = mines.filter((mine) => {
      const targets = nearby(enemies, mine, 90, time)
      if (targets.length) explode(targets, time)
      return !targets.length
    })
    if (!mines.length) a.cluster = null
  }
}

export function howitzerUpkeep(a, t) {
  if ((a.barrage || a.charge) && (!a.hp || a.buff.stasis || a.ccUntil > t || a.silenceUntil > t)) {
    a.hoverUntil = t
    a.charge = a.barrage = null
  }
  a.charge?.(t)
  a.rocket?.(t)
  a.barrage?.(t)
  a.landMine?.(t)
  a.cluster?.(t)
}
