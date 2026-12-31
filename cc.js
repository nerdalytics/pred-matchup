import { pauseCooldowns } from './cooldowns.js'
import { gap } from './position.js'

// Durations in data/combat.json come from the patch archive and the 1.19.1
// ability export. See data/cc.md for resolution rules and approximations.
const minor = (a, id) => a.p.minors.includes(id)
const rankValue = (values, rank) => values[Math.min(rank, values.length) - 1]
export const immobilized = (a, t) => a.ccUntil > t || a.rootUntil > t

// Separate movement and cast locks from damage protection. An unstoppable
// caster can still be killed, and may already have a longer immunity.
export function commitUnstoppable(a, until) {
  a.rushUntil = a.channelUntil = until
  a.immuneUntil = Math.max(a.immuneUntil ?? 0, until)
}

// Only register the part of a cast that can still be stopped. Released
// projectiles and committed movement can outlive that window.
export function beginChannel(a, until, onInterrupt) {
  a.channelUntil = until
  a.channel = { until, onInterrupt }
  return a.channel
}

export function interruptChannel(a, t) {
  const channel = a.channel
  if (!channel || channel.until < t || a.channelUntil < t) return false
  a.channel = null
  a.channelUntil = t
  channel.onInterrupt?.(t)
  a.interactions?.add('Channel interrupted')
  return true
}

function durationFactor(a, t) {
  const active = a.p.conditions
  let rating = (a.stats.tenacity ?? 0) + (a.buff.tenacity ?? 0)
  if (a.shields?.some((s) => s.sanctified && s.amount > 0 && s.until > t)) rating += 50
  if (minor(a, 'brace') && t < (a.braceUntil ?? Infinity) && !active['minor-vermis-0-brace-active'])
    rating += 100
  if (a.repairUntil > t && !active['minor-knell-1-resonant-repair-active']) rating += 20
  if (a.berserkUntil > t) rating += 40
  if (a.rampageUntil > t) rating += 25
  if (a.everbloomUntil > t) rating += 20
  if (a.terraUntil > t && !active.unyielding) rating += a.terraTenacity
  if (
    minor(a, 'natural-resistance') &&
    a.hp < a.max * 0.25 &&
    !active['minor-weald-0-natural-resistance-active']
  )
    rating += 400
  if (a.matrixAura) rating *= 0.5
  return 100 / (100 + rating)
}

// A coordinated follow-up waits until the final simulation tick of a similar
// effect. A locked target is a special opportunity for a centered Ion Strike.
export function canChain(spell, b, t) {
  const kind = spell.control?.kind
  if (!spell.stun && !kind) return true
  if (kind === 'cleanse' || kind === 'augment') return true
  // A delayed effect must start before the current hold ends. Round the
  // impact to its first available simulation tick, as the timer queue does.
  const stop = t + 0.125 + Math.ceil((spell.windup ?? 0) * 8) / 8
  if (kind === 'center' && !immobilized(b, t)) return true
  if (b.ccUntil > stop) return false
  if (kind === 'root') return !(b.rootUntil > stop)
  if (kind === 'silence') return !(b.silenceUntil > stop)
  return true
}

// Apply a successful targeted effect. Never add overlapping durations.
export function applyControl(a, b, spell, t) {
  const { control, stun, rank } = spell
  if (
    (!control && !stun) ||
    (b.reprisal?.amount > 0 && b.reprisal.until > t) ||
    b.immuneUntil > t ||
    b.buff.stasis
  )
    return false
  const kind = control?.kind
  if (kind === 'cleanse' || (kind === 'augment' && a.p.augment !== 'crushing-descent')) return false
  if (kind === 'center' && !immobilized(b, t)) return false
  let duration = control ? rankValue(control.duration, rank) : stun
  if (kind === 'distance') {
    const distance = gap(a, b)
    duration = stun + (duration - stun) * Math.min(1, distance / control.maxRange)
  }
  if (kind !== 'suppress' && kind !== 'restrain') duration *= durationFactor(b, t)
  const until = t + duration
  if (kind === 'silence') b.silenceUntil = Math.max(b.silenceUntil, until)
  else if (kind === 'root') b.rootUntil = Math.max(b.rootUntil ?? 0, until)
  else {
    // A shorter stun can outlast an interrupted suppression even if it
    // didn't extend the original deadline.
    if (b.feastHold?.until > t) b.feastHold.other = Math.max(b.feastHold.other, until)
    b.ccUntil = Math.max(b.ccUntil, until)
    if (kind === 'restrain') b.restrainUntil = until
  }
  if ((kind !== 'root' || spell.interrupts) && duration > 0 && interruptChannel(b, t))
    a.interactions?.add('Interrupted an enemy channel')
  if (a.p.hero === 'riktor' && spell.slot) b.haltedUntil = Math.max(b.haltedUntil ?? 0, until)
  return kind !== 'silence'
}

function clearControl(a, t) {
  a.feastHold = null
  a.ccUntil = a.restrainUntil > t ? a.restrainUntil : 0
  a.silenceUntil = a.rootUntil = a.haltedUntil = a.slowUntil = 0
  a.lanceSlow = null
  if (a.debuff.ground) a.debuff.ground = false
}

export function cleanse(a, t) {
  clearControl(a, t)
  a.debuff = {}
  a.duelists?.clear()
  a.mawUntil = a.buckshotUntil = a.shredUntil = a.savageShredUntil = a.chilledUntil = a.tearUntil = 0
  a.blight = a.breach = a.rustUntil = a.corrodeUntil = a.magnifyUntil = a.lens = a.dynamoUntil = 0
}

export function thresholdCleanse(a, t) {
  if (a.hp <= 0 || a.hp >= a.max * 0.25 || a.resistanceReady > t || !minor(a, 'natural-resistance')) return
  clearControl(a, t)
  a.resistanceReady = t + 20
}

// At most one hero-second per second per living hero. Silence and root are
// reported separately from a full lock. Count only the occupied part of a tick.
export function trackControl(a, t, dt) {
  if (a.haltedUntil > t) {
    const blocked = Math.min(dt, a.haltedUntil - t)
    pauseCooldowns(a, t, blocked)
  }
  const lock = a.ccUntil > t ? Math.min(dt, a.ccUntil - t) : 0
  if (lock) {
    a.disabled = (a.disabled ?? 0) + lock
    a.chain = (a.chain ?? 0) + lock
    a.longestCC = Math.max(a.longestCC ?? 0, a.chain)
  }
  if (lock < dt) a.chain = 0
  if (a.rootUntil > t || a.silenceUntil > t) {
    const partial = Math.min(dt, Math.max(a.rootUntil ?? 0, a.silenceUntil) - t)
    a.interrupted = (a.interrupted ?? 0) + Math.max(0, partial - lock)
  }
}
