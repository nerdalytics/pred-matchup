import { supportRevive } from './hero-support.js'
import { interruptChannel } from './cc.js'
import { itemDefeat } from './item-events.js'
import { heroTakedown } from './hero-events.js'
import { itemTakedown } from './fight-items.js'
import { blessingTakedown } from './fight-blessings.js'
import { hitValue } from './fight-profile.js'
import { refund } from './cooldowns.js'
import { gap } from './position.js'

// Grant a reset once per defeat. The five-second damage-assist window is a
// simulation assumption. Do not copy previous kills from the scoreboard.
export function contribution(a, b, t, heal) {
  // Spirit transfer, reflection and delayed damage also reach this path.
  // Neural Regenesis prevents the takedown. Rebirth revives after it.
  if (!b.hp) {
    if (b.channel) interruptChannel(b, t)
    if (b.takedownAt === t || supportRevive(b, t)) return
    b.takedownAt = t
    itemDefeat(b, t)
  }
  if (!b.hp && a.p.hero === 'skylar') {
    a.explosions ??= []
    a.explosions.push({ at: t + 0.75, x: b.x, y: b.y })
  }
  if (a.p.hero) {
    b.contributors ??= new Map()
    b.contributors.set(a, t)
  }
  if (b.hp || !b.contributors) return
  for (const [source, last] of b.contributors) {
    if (!source.hp || t - last > 5) continue
    heroTakedown(source, b, t, heal, source === a)
    itemTakedown(source, b, t, source === a)
    blessingTakedown(source, source === a, t, heal)
    const { cd, p } = source
    if (p.hero === 'murdock' && cd.secondary > t) {
      cd.secondary = t
      source.resets++
      source.interactions?.add('Hot Pursuit reset')
    }
    if (p.augment === 'ritual-of-death' && cd.ultimate > t) {
      cd.ultimate = Math.max(t, cd.ultimate - 20)
      source.interactions?.add('Curse cooldown reduced')
    }
    if (source.beam?.until > t) {
      source.beam.until = t + 5
      source.interactions?.add('Hypercharge refreshed')
    }
  }
  b.contributors.clear()
}

export function charged(a) {
  return a.p.hero === 'murdock' && a.shots % 6 === 5
}

export const assaultCost = 30
export const pulsefireDuration = 4
export const pulsefireCooldown = 8

export function gunRange(a, t) {
  if (charged(a)) return a.range + (a.p.augment === 'justices-reach' ? 650 : 400)
  if (a.airAssault && a.hoverUntil > t) return a.range + 100
  if (a.assault && a.mana >= assaultCost) return 1650
  return a.range
}

// Justice's Reach pierces along the aim line, without repeating item procs.
export function pierce(a, b, t, raw, enemies, hit) {
  const distance = gap(a, b)
  if (!distance) return
  const dx = (b.x - a.x) / distance
  const dy = (b.y - a.y) / distance
  for (const other of enemies) {
    if (other === b || !other.hp || other.hidden > t || other.buff.stasis) continue
    const x = other.x - a.x
    const y = other.y - a.y
    const depth = dx * x + dy * y
    if (depth > 0 && depth <= a.range + 650 && Math.abs(dx * y - dy * x) <= 100)
      hit(a, other, raw, 'physical', t)
  }
}

// GRIM.exe alternates between applying Pulsefire and consuming the same
// attacker's mark. A basic's cleave and the true damage cannot retrigger it.
export function pulsefire(a, b, t, hit) {
  if (!b.hp) return
  a.pulsefire ??= new Map()
  const mark = a.pulsefire.get(b)
  if (mark?.ready > t) return
  if (!(mark?.until > t)) {
    a.pulsefire.set(b, { until: t + pulsefireDuration })
    return
  }
  a.pulsefire.set(b, { ready: t + pulsefireCooldown })
  hit(a, b, hitValue(a.passive, a, b), 'true', t)
  a.interactions?.add('Pulsefire detonated')
  if (a.p.augment === 'reboot-exe' && refund(a, t, null, 0.25))
    a.interactions?.add('Reboot.exe shortened basic cooldowns')
}

// Both the shortlist and the fight prefer Assault for range and damage.
// Only landed attacks spend mana or earn Sentry stacks. Neither mode casts
// a second spell or grants item procs for toggling.
export function assaultShot(a, t) {
  if (!a.assault) return false
  if (a.mana >= assaultCost) {
    a.mana -= assaultCost
    return true
  }
  a.mana = Math.min(a.stats.mana, a.mana + 8)
  a.sentry = (a.sentry ?? []).filter((until) => until > t).slice(-3)
  a.sentry.push(t + 3)
  return false
}

export function sentrySpeed(a, t) {
  if (!a.sentry) return 0
  return a.sentry.filter((until) => until > t).length * (3.5 + 2.5 * a.p.ranks.secondary)
}

export function inverter(a, b, t, base, critFactor, enemies, hit) {
  if (!assaultShot(a, t)) {
    if (a.assault) a.interactions?.add('Sentry restored mana and gained attack speed')
    return base
  }
  a.interactions?.add('Assault empowered magical basic attacks')
  const rank = a.p.ranks.secondary
  const shot = base + hitValue(a.assault, a, b) * critFactor
  for (const other of enemies) {
    if (other !== b && other.hp && !(other.hidden > t) && gap(b, other) <= 360)
      hit(a, other, shot * rank * 0.2, 'magical', t, 'effect', critFactor > 1)
  }
  return shot
}

export function blockSpell(target, time, heal) {
  const shield = target.energyShield
  if (!(shield?.until > time) || !target.hp || target.buff.stasis) return false
  target.energyShield = null
  target.mana += ((target.stats.mana - target.mana) * hitValue(shield.rows[0], target, target)) / 100
  const restore = shield.rows.find((row) => row.kind === 'heal')
  if (restore) {
    heal(target, hitValue(restore, target, target), time)
    target.restoreUntil = time + 2
  }
  target.interactions?.add('Energy Shield blocked a spell')
  return true
}
