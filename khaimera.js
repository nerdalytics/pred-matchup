import { applyControl, cleanse } from './cc.js'
import { hitValue } from './fight-profile.js'
import { gap } from './position.js'

// Ancestral Fury, ability 73236. See data/khaimera.md for timing and sources.
const perRage = [
  0.1, 0.14, 0.18, 0.2, 0.26, 0.32, 0.38, 0.44, 0.5, 0.56, 0.66, 0.76, 0.86, 0.96, 1.06, 1.22, 1.38, 1.54,
]

function gain(a, t, amount) {
  a.rage = Math.min(100, (a.rage ?? 0) + amount)
  if (a.rage >= 50) a.interactions?.add('Rage reached 50')
  a.decayAt = t + 2.5
}

function regeneration(a) {
  if (!a.rage) return 0
  const tier = Math.floor((a.p.level - 1) / 5)
  const factor = a.p.augment === 'lane-lurker' ? [0.75, 0.85, 0.95, 1][tier] : 1
  return a.rage * (perRage[a.p.level - 1] + a.passive.value) * factor
}

export function unleashing(a, t) {
  return a.unleash?.until > t
}

const available = (b, t) => b.hp > 0 && !b.buff.stasis && !(b.hidden > t || b.airborne > t)

export function khaimeraBasic(a, b, t, enemies, raw, hit) {
  gain(a, t, 4)
  if (!unleashing(a, t)) return
  for (const other of enemies)
    if (other !== b && available(other, t) && gap(b, other) <= a.range)
      hit(a, other, 0.75 * raw, 'physical', t)
  if (--a.unleash.left === 0) {
    a.interactions?.add('Unleash used all hits')
    // The cooldown starts now, so release any unused part of the window.
    a.cd.primary -= a.unleash.until - t
    a.unleash = null
  }
}

function slow(b, t, amount) {
  if (b.immuneUntil > t) return
  b.slow = amount
  b.slowDuration = 0
  b.slowUntil = t + 1.5
}

// Approximate the forward cone with a 90° arc facing the chosen target.
function inFront(a, b, target) {
  const distance = gap(a, target)
  if (distance > 550) return false
  if (target === b || !distance) return true
  const dx = target.x - a.x
  const dy = (target.y ?? 0) - (a.y ?? 0)
  const aim = gap(a, b)
  const dot = aim ? (b.x - a.x) * dx + ((b.y ?? 0) - (a.y ?? 0)) * dy : dx * (a.side ? -1 : 1)
  return dot >= Math.SQRT1_2 * distance * (aim || 1)
}

function cull(a, b, spell, t, enemies, { hit, spellEffects, immobilize, blocked }) {
  const row = spell.rows[0]
  const targets = enemies.filter(
    (target) => available(target, t) && inFront(a, b, target) && !blocked(target, t),
  )
  for (const target of targets) {
    if (applyControl(a, target, spell, t)) immobilize(a, target, t)
    gain(a, t, 20)
  }
  // The damage row covers the entire channel. Reserve the recorded final
  // strike bonus and trigger spell effects only once per enemy.
  const finalBonus = (row.terms.find((term) => term.field === 'bonusPower')?.amount ?? 0) * row.factor
  let strikes = 0
  a.cull = (time) => {
    while (strikes < 6 && time >= t + (strikes + 1) * 0.25) {
      strikes++
      for (const target of targets) {
        if (!available(target, time) || gap(a, target) > 550) continue
        const portion = (hitValue(row, a, target) - finalBonus) / 6
        const damage = hit(
          a,
          target,
          portion + (strikes === 6 ? finalBonus : 0),
          'physical',
          time,
          'ultimate',
        )
        if (damage && strikes === 1) spellEffects(a, target, spell, time)
        if (strikes === 6) slow(target, time, 0.25)
      }
    }
    if (strikes === 6) a.cull = null
  }
}

export function khaimeraCast(a, b, spell, t, rng, accuracy, enemies, effects) {
  const row = spell.rows[0]
  if (spell.slot === 'primary') {
    a.unleash = { until: t + 3, left: 5 + Math.floor((a.stats.magicalPower ?? 0) / 30), row }
    a.cd.primary += 3
    return
  }
  if (spell.slot === 'secondary') {
    cleanse(a, t)
    a.immuneUntil = t + 0.25
    // The calculated row already includes baseline and equipment regen.
    const bonus = 4 * (regeneration(a) + (a.buff.regen ?? 0)) * row.factor
    effects.heal(a, hitValue(row, a, a) + bonus, t)
    return
  }
  if (rng() >= accuracy) return
  if (spell.slot === 'ultimate') return cull(a, b, spell, t, enemies, effects)
  a.x = b.x
  a.y = b.y
  if (effects.blocked(b, t)) return
  const amount = hitValue(row, a, b) * (2 - b.hp / b.max)
  const dealt = effects.hit(a, b, amount, 'physical', t, spell.slot)
  gain(a, t, 15)
  slow(b, t, 0.45)
  if (dealt) effects.spellEffects(a, b, spell, t)
}

export function khaimeraUpkeep(a, t, dt, heal) {
  if (a.cull) {
    if (!a.hp || a.buff.stasis || a.ccUntil > t || a.silenceUntil > t) a.cull = null
    else a.cull(t)
  }
  if (t <= 0 || !a.rage) return
  heal(a, regeneration(a) * dt, t)
  // Deadlines move earlier only for cooldowns that were actually running.
  const progress = 0.005 * a.rage * Math.min(dt, Math.max(0, t - (a.haltedUntil ?? 0)))
  for (const slot of Object.keys(a.cd)) {
    if (slot === 'primary' && a.unleash?.until >= t) continue
    if (a.cd[slot] > t) a.cd[slot] = Math.max(t, a.cd[slot] - progress)
  }
  if (t > a.decayAt) a.rage = Math.max(0, a.rage - 25 * Math.min(dt, t - a.decayAt))
}
