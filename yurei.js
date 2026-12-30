import { beginChannel } from './cc.js'
import { contribution } from './attack-chains.js'
import { hitValue } from './fight-profile.js'
import { canDisplace, gap } from './position.js'

// Ability IDs 73364–73368 in the 1.19.1 export. See data/yurei.md for
// geometry assumptions and the separate cooldown and damage sources.
const tier = (a) => Math.floor((a.p.level - 1) / 5)
const vulnerable = (target, t) =>
  target.hp > 0 && !target.buff.stasis && !(target.hidden > t || target.airborne > t)

export function hallowedSpeed(a) {
  return 30 + 6 * tier(a)
}

// Each bounce hits a new hero. It does not consume an attack or repeat
// item on-hits, crit rolls or the primary target's damage mitigation.
export function bounce(a, b, raw, t, enemies, hit) {
  const extended = a.p.augment === 'hallowed-reverberation'
  const seen = new Set([b])
  const damage = raw * (0.15 + 0.05 * tier(a))
  let last = b
  for (let i = 0; i < (extended ? 4 : 2); i++) {
    let distance = extended ? 1000 : 850
    let next
    for (const enemy of enemies) {
      if (seen.has(enemy) || !vulnerable(enemy, t)) continue
      const d = gap(last, enemy)
      if (d <= distance) {
        next = enemy
        distance = d
      }
    }
    if (!next) return
    hit(a, next, damage, 'physical', t)
    seen.add(next)
    last = next
  }
}

function tear(a, target, t) {
  a.soulRip.delete(target)
  a.spirits ??= new Map()
  a.spirits.set(target, { hp: 0.08 * target.max, until: t + 4 })
}

// Assume a spirit inside the same area takes its host's post-armor damage.
// Only its remaining HP transfers, without another armor or proc pass.
function share(a, target, damage, t, healthLoss, heal) {
  const spirit = a.spirits?.get(target)
  if (!spirit || spirit.until <= t || !target.hp) return
  const lost = Math.min(damage, spirit.hp)
  spirit.hp -= lost
  const transfer = healthLoss(target, lost)
  a.damage += transfer
  if (transfer) contribution(a, target, t, heal)
  if (spirit.hp > 0) return
  a.spirits.delete(target)
  if (a.p.augment === 'ephemeral-surge') {
    a.mana = Math.min(a.stats.mana, a.mana + 0.03 * a.stats.mana)
    a.surgeUntil = t + 2.5
  }
}

// Distance to the segment traversed by Severance, including its endpoints.
function crossed(a, b, target) {
  const x = a.x ?? 0
  const y = a.y ?? 0
  const dx = (b.x ?? 0) - x
  const dy = (b.y ?? 0) - y
  const dot = ((target.x ?? 0) - x) * dx + ((target.y ?? 0) - y) * dy
  const at = Math.max(0, Math.min(1, dot / (dx * dx + dy * dy || 1)))
  return gap({ x: x + at * dx, y: y + at * dy }, target) <= 100
}

function reset(a, t) {
  if (a.cd.secondary > t) a.resets++
  a.cd.secondary = t
}

export function yureiCast(a, b, spell, t, rng, accuracy, enemies, effects) {
  const { hit, healthLoss, heal, spellEffects } = effects
  const { slot, rows } = spell
  a.hallowed = 2
  a.soulRip ??= new Map()
  const struck = new Set()
  function strike(target, row, time, count = 1, portion = 1) {
    let dealt = 0
    for (let i = 0; i < count && target.hp; i++) {
      const damage = hit(a, target, hitValue(row, a, target) * portion, row.kind, time, slot)
      if (damage) share(a, target, damage, time, healthLoss, heal)
      dealt += damage
    }
    if (dealt && !struck.has(target)) {
      struck.add(target)
      spellEffects(a, target, spell, time)
    }
  }
  if (slot === 'alternative') {
    let hits = 0
    for (let i = 0; i < 3; i++) if (rng() < accuracy) hits++
    if (!hits) return
    for (const target of enemies) {
      if (!vulnerable(target, t) || gap(b, target) > 310 || effects.blocked(target, t)) continue
      strike(target, rows[0], t, hits)
      if (hits === 3) a.interactions?.add('All three kunai landed')
      a.soulRip.set(target, t + 4)
    }
    return
  }
  const landed = rng() < accuracy
  if (slot === 'secondary') {
    if (landed) {
      for (const target of enemies) {
        if (!vulnerable(target, t) || !crossed(a, b, target) || effects.blocked(target, t)) continue
        strike(target, rows[0], t)
        if (a.soulRip.get(target) > t) {
          tear(a, target, t)
          a.interactions?.add('Severance reset on Soul Rip')
          reset(a, t)
        }
      }
    }
    a.x = b.x
    a.y = b.y
    return
  }
  const nearby = (time) =>
    landed
      ? enemies.filter(
          (target) => vulnerable(target, time) && gap(a, target) <= 550 && !effects.blocked(target, time),
        )
      : []
  if (slot === 'primary') {
    const targets = nearby(t)
    for (const target of targets) {
      strike(target, rows[0], t)
      a.soulRip.set(target, t + 4)
    }
    if (targets.length) heal(a, hitValue(rows[1], a, a) * (1 + 0.5 * (1 - a.hp / a.max)), t)
    return
  }
  const duration = 1.5
  let last = t
  beginChannel(a, t + duration, () => {
    a.soulstorm = null
  })
  a.soulstorm = {
    until: t + duration,
    reduction: a.p.augment === 'soul-weaver' ? 0.2 + 0.05 * nearby(t).length : 0,
    tick(time) {
      const portion = (Math.min(this.until, time) - last) / duration
      last = time
      const targets = nearby(time)
      for (const target of targets) {
        strike(target, rows[0], time, 1, portion)
        // Reflected damage can trigger a revival and cancel this cast mid-hit.
        if (a.soulstorm !== this) return
        a.soulRip.set(target, time + 4)
      }
      if (time < this.until) return
      a.interactions?.add('Soulstorm completed')
      reset(a, time)
      for (const target of targets) {
        if (!target.hp) continue
        if (canDisplace(target, time)) {
          target.x = a.x
          target.y = a.y
        }
        tear(a, target, time)
        strike(target, rows[1], time)
        if (a.soulstorm !== this) return
      }
      a.soulstorm = null
    },
  }
}
