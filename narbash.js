import { applyControl } from './cc.js'
import { hitValue } from './fight-profile.js'
import { gap } from './position.js'

// Healing stance for the selected fight. Distances other than the passive's
// 1,700 units are estimates. See data/narbash.md.
const inSong = (a, ally) => ally.hp > 0 && gap(a, ally) <= 1000

export function narbashAura(a, allies, enemies, t, dt, heal) {
  const anthem = a.p.augment === 'war-anthem'
  if (!a.hp) {
    if (a.drums) {
      a.drums(t)
      a.drums = null
    }
    if (anthem) for (const ally of allies) ally.anthem = 0
    return
  }
  // Manual nearby stacks are already in the build. Never count them twice.
  if (!a.p.conditions.nearby) {
    const nearby = (other) => other !== a && other.hp > 0 && gap(a, other) <= 1700
    const count = allies.filter(nearby).length + enemies.filter(nearby).length
    a.mosh = count * hitValue(a.passive, a, a)
  }
  for (const ally of allies) {
    if (!ally.hp) continue
    const march = ally.march
    const singing = a.song && inSong(a, ally)
    if (anthem) {
      ally.anthem = (singing ? 3 + 2 * a.p.ranks.secondary : 0) + (march?.until > t ? march.power : 0)
    }
    if (!t) continue
    const regen = (singing ? hitValue(a.song, a, ally) : 0) + (march?.until >= t ? march.regen : 0)
    if (regen) heal(ally, dt * regen * (anthem ? 0.5 : 1), t, a)
    if (march?.until <= t) ally.march = null
  }
}

function march(a, allies, spell, t) {
  const regen = hitValue(spell.rows[0], a, a)
  const until = t + 3 + 0.25 * (spell.rank - 1)
  for (const ally of allies) {
    if (inSong(a, ally)) ally.march = { regen, until, power: 5 + 9 * spell.rank }
  }
}

function shred(a, target, time) {
  if (a.p.augment !== 'percussive-tear') return
  target.tearStacks = target.tearUntil > time ? Math.min(10, target.tearStacks + 1) : 1
  target.tearUntil = time + 3
}

export function narbashCast(a, _b, spell, t, rng, accuracy, allies, enemies, effects) {
  if (spell.slot === 'primary') return march(a, allies, spell, t)
  const { hit, spellEffects, immobilize } = effects
  const hits = new Map()
  const held = new Map()
  let beat = 0
  function strike(target, time, final) {
    const row = spell.rows[final ? 1 : 0]
    const raw = hitValue(row, a, target) / (final ? 1 : 10)
    const dealt = hit(a, target, raw, 'magical', time, spell.slot)
    if (!dealt) return
    const count = (hits.get(target) ?? 0) + 1
    hits.set(target, count)
    if (count === 1) spellEffects(a, target, spell, time)
    shred(a, target, time)
    if (!target.hp || target.immuneUntil > time) return
    if (final) {
      if (applyControl(a, target, spell, time)) immobilize(a, target, time)
    } else if (count < 5) {
      target.slow = 0.05 * count
      target.slowUntil = time + 2
      target.slowDuration = 0
    } else if (count === 5 && time < t + 3) {
      target.slowUntil = time
      const previous = target.ccUntil
      if (applyControl(a, target, { stun: t + 3 - time }, time)) {
        a.interactions?.add('Drums mesmerized a hero')
        if (target.ccUntil > previous) held.set(target, { previous, until: target.ccUntil })
        immobilize(a, target, time)
      }
    }
  }
  a.drums = (time) => {
    if (a.ccUntil > time || a.silenceUntil > time || a.buff.stasis || !a.hp) {
      // Preserve later control applied independently of this channel.
      for (const [target, { previous, until }] of held)
        if (target.ccUntil === until && until > time) target.ccUntil = Math.max(time, previous)
      return false
    }
    if (time < t + ((beat + 1) * 3) / 10) return true
    beat++
    for (const target of enemies) {
      if (!target.hp || target.hidden > time || target.buff.stasis || gap(a, target) > 550) continue
      if (rng() < accuracy) strike(target, time, false)
      if (beat === 10 && target.hp && rng() < accuracy) strike(target, time, true)
    }
    return beat < 10
  }
}
