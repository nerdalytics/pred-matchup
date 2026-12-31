import { beginChannel } from './cc.js'
import { hitValue } from './fight-profile.js'
import { active } from './hero-timing.js'
import { gap, travel } from './position.js'

// See data/morigesh.md for source IDs and the assumed channel and contact radius.
export const curseDuration = 1
export const markRange = 1220
const swarmDuration = 3.5
const touch = 100

// Basic attacks reach farther than Mark. Stopping at their range can
// leave Morigesh unable to start her Mark → Curse combo against a kiter.
export function approachMark(a, b, t, pace) {
  if (a.cd.alternative > t || a.silenceUntil > t || a.diveExitUntil > t || gap(a, b) <= markRange)
    return false
  if (!a.spells.some((s) => s.slot === 'alternative' && s.cost <= a.mana)) return false
  travel(a, b, pace)
  return true
}

export function curseTarget(a) {
  const b = a.doll
  return b?.hp > 0 && !b.buff.stasis ? b : null
}

// Each victim carries a separate timer for each Morigesh. A refresh extends
// the stack lifetime without postponing a tick already in flight.
function infection(a, b, t) {
  const active = b.pestilence?.get(a)
  return active?.until > t ? active : null
}

function infect(a, b, t) {
  const effect = infection(a, b, t) ?? { stacks: 0, next: t + 0.5 }
  effect.stacks = Math.min(4, effect.stacks + 1)
  effect.until = t + 3
  b.pestilence ??= new Map()
  b.pestilence.set(a, effect)
}

export function dagger(a, b, t) {
  const effect = infection(a, b, t)
  if (effect) effect.until = t + 3
  if (a.p.augment === 'spirit-shred') {
    b.shredStacks = b.shredUntil > t ? Math.min(5, b.shredStacks + 1) : 1
    b.shredUntil = t + 4
  }
}

export function morigeshTick(a, t, hit) {
  if (a.pestilence) {
    for (const [source, effect] of a.pestilence) {
      while (a.hp && effect.next <= t && effect.next <= effect.until) {
        hit(source, a, effect.stacks * hitValue(source.passive, source, a), 'magical', effect.next)
        effect.next += 0.5
      }
      if (t >= effect.until) a.pestilence.delete(source)
    }
  }
  if (a.swarm) {
    if (t >= a.swarm.until) a.swarm = null
    else if (a.hp && !a.buff.stasis) a.swarm.contact(t)
  }
  if (a.curse) {
    if (!a.hp || a.buff.stasis || a.ccUntil > t || a.silenceUntil > t) a.curse = null
    else if (t >= a.curse.at) {
      a.curse.finish(t)
      a.curse = null
    }
  }
}

export function moveSwarm(a, b, t, pace) {
  const speed = pace * (1 + (0.5 * (a.swarm.until - t)) / swarmDuration)
  if (!a.swarm.crossed.has(b)) travel(a, b, speed)
  else if (gap(a, b) < 0.6 * a.range) travel(a, b, -speed * 0.45)
  a.swarm.contact(t)
}

export function morigeshCast(a, b, spell, t, rng, accuracy, enemies, effects) {
  const { hit, heal, spellEffects } = effects
  const { slot, rows } = spell
  const damage = (target, time, raw = hitValue(rows[0], a, target)) => {
    const dealt = hit(a, target, raw, 'magical', time, slot)
    if (dealt) {
      if (target.hp) infect(a, target, time)
      spellEffects(a, target, spell, time)
    }
    return dealt
  }
  if (slot === 'ultimate') {
    // The target was resolved before spending mana. Losing the channel
    // consumes the Mark just as a successful cast does.
    a.doll = null
    beginChannel(a, t + curseDuration, () => {
      a.curse = null
    })
    a.curse = {
      at: t + curseDuration,
      finish(time) {
        const dealt = damage(b, time)
        if (dealt) a.interactions?.add('Curse hit a marked hero')
        if (a.p.augment === 'ritual-of-death') heal(a, dealt * (0.6 + 0.1 * spell.rank), time)
      },
    }
    return
  }
  if (slot === 'secondary') {
    a.swarm = {
      until: t + swarmDuration,
      reduction: hitValue(rows[1], a, a) / 100,
      crossed: new Set(),
      contact(time) {
        for (const target of enemies) {
          if (!target.hp || target.buff.stasis || target.hidden > time || target.airborne > time) continue
          if (this.crossed.has(target) || gap(a, target) > touch) continue
          this.crossed.add(target)
          const raw = hitValue(rows[0], a, target)
          if (damage(target, time, raw)) {
            this.until = time + swarmDuration
            heal(a, 0.3 * raw, time)
          }
        }
      },
    }
    a.swarm.contact(t)
    return
  }
  if (slot === 'alternative') {
    if (!active(b, t)) return
    const stacks = infection(a, b, t)?.stacks ?? 0
    if (!damage(b, t)) return
    a.doll = b.hp ? b : null
    heal(a, hitValue(rows[1], a, a) * (1 + 0.15 * stacks), t)
    if (!b.hp && b.takedownAt === t) {
      a.mana = Math.min(a.stats.mana, a.mana + 0.65 * spell.cost)
      a.cd.alternative -= spell.cooldown * 0.5
    }
    return
  }
  if (rng() >= accuracy) return
  for (const target of enemies) {
    if (!target.hp || target.buff.stasis || target.hidden > t || gap(target, b) > 320) continue
    if (damage(target, t) && !(target.immuneUntil > t)) {
      target.slow = 0.5
      target.slowUntil = t + 3
      target.slowDuration = 3
    }
  }
}
