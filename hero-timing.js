import { ccBuffered } from './cc-buffering.js'
import { rollAbilityCrit } from './critical.js'
import { applyControl, beginChannel, interruptChannel } from './cc.js'
import { hitValue } from './fight-profile.js'
import { gap } from './position.js'

export const log = (a, event) => a.interactions?.add(event)
export const tier = (a) => Math.floor((a.p.level - 1) / 5)
export const active = (target, t) => target.hp > 0 && !target.buff.stasis && !(target.hidden > t)
export const field = (a, label) => a.formulas?.find((r) => r.label === label)
export const value = (a, b, label) => {
  const row = field(a, label)
  return row ? hitValue(row, a, b) : 0
}
export function slow(b, t, amount, duration) {
  if (b.immuneUntil > t || b.buff.slowImmune || (b.reprisal?.amount > 0 && b.reprisal.until > t)) return
  b.slow = amount
  b.slowDuration = 0
  b.slowUntil = t + duration
}
export function refund(a, slot, t, share) {
  if (a.cd[slot] > t) a.cd[slot] -= (a.cd[slot] - t) * share
}
export function speed(a, t, amount, duration) {
  a.stride = amount
  a.strideUntil = t + duration
}
export function control(a, b, t, kind, duration, immobilize) {
  const ability = { control: { kind, duration: [duration] }, rank: 1, slot: 'effect' }
  if (applyControl(a, b, ability, t)) immobilize(a, b, t)
}

// Timers belong to this fighter in this trial. Nominal deadlines never
// accumulate tick-rounding drift. Callbacks scheduled during a tick wait
// until the next tick, and a new cast does not inherit old callbacks.
export function schedule(a, time, run, count = 1, period = 0, cast) {
  a.timeline ??= []
  const event = { time, run, count, period, index: 0 }
  if (cast && ccBuffered(a, cast.slot)) {
    // Finish this cast under CC. The hero remains disabled for the full
    // normal duration and cannot start another ability during the cast.
    a.channelUntil = cast.until
    event.buffered = true
  } else if (cast)
    event.channel = beginChannel(a, cast.until, (t) => {
      event.cancelled = true
      cast.onInterrupt?.(t)
    })
  a.timeline.push(event)
}
export function tickTimeline(a, t) {
  if (a.channel && (a.ccUntil > t || a.silenceUntil > t || a.buff.stasis)) interruptChannel(a, t)
  if (a.channel && (a.channel.until <= t || a.channelUntil <= t)) a.channel = null
  if (!a.timeline?.length) return
  const tasks = a.timeline
  a.timeline = []
  for (const event of tasks) {
    if (event.buffered && a.buff.stasis) continue
    while (!event.cancelled && event.time <= t + 1e-8 && event.index < event.count && a.hp) {
      event.index++
      if (event.run(t, event.index) === false) {
        event.index = event.count
        break
      }
      event.time += event.period
    }
    if (a.hp && !event.cancelled && event.index < event.count) a.timeline.push(event)
    else if (event.channel && a.channel === event.channel) {
      a.channel = null
      a.channelUntil = t
    }
  }
}

export function context(a, b, s, t, rng, aim, allies, enemies, effects) {
  const procs = new Set()
  const roll = () => rng() < aim
  const area = (origin, radius, time = t) =>
    enemies.filter((x) => active(x, time) && gap(origin, x) <= radius)
  function strike(target, time, row = s.rows[0], factor = 1, extra = 0, kind = row?.kind, critical = false) {
    if (!row || !target.hp || target.buff.stasis) return 0
    const raw = hitValue(row, a, target) * factor + extra
    const damage = effects.hit(a, target, raw, kind, time, s.slot, critical)
    if (damage && !procs.has(target)) {
      procs.add(target)
      effects.spellEffects(a, target, s, time)
    }
    return damage
  }
  function criticalHit(target, time, row = s.rows[0], factor = 1) {
    const multiplier = rollAbilityCrit(a, s.slot, time, rng)
    const critical = multiplier > 1
    const damage = strike(target, time, row, factor * multiplier, 0, row?.kind, critical)
    return { damage, critical }
  }
  function lock(target, time, skill = s) {
    if (!target.hp || effects.blocked(target, time)) return
    if (applyControl(a, target, skill, time)) effects.immobilize(a, target, time)
  }
  function repeat(count, period, run, channel = false, delay = period, onInterrupt) {
    const cast = channel ? { until: t + delay + period * (count - 1), slot: s.slot, onInterrupt } : undefined
    schedule(a, t + delay, run, count, period, cast)
  }
  return {
    a,
    b,
    s,
    t,
    rng,
    allies,
    enemies,
    effects,
    slot: s.slot,
    r: s.rank,
    rows: s.rows,
    roll,
    area,
    strike,
    criticalHit,
    lock,
    repeat,
  }
}

// A revival starts a new life. Do not fast-forward a channel through the
// time spent dead or replay queued damage when this fighter returns.
export function cancelCasts(a, t) {
  interruptChannel(a, t)
  a.channel = null
  a.shredder?.stop(t)
  a.timeline = []
  a.channelUntil = t
  a.pendingHits = []
  a.cull = a.drums = a.lance = a.soulstorm = a.curse = a.swarm = a.beam = a.grenade = null
  a.mine = a.pop = a.drone = a.drumstick = null
  a.setup = a.gadgetFocus = a.rushFocus = a.forceWall = null
  a.rushUntil = a.airborne = a.hoverUntil = a.highJumpUntil = a.flightUntil = 0
  a.boulder = null
  a.fury = null
  a.freeHeresies = 0
  a.blooms = a.growth = a.pulled = a.waveHits = null
  a.infusionUntil = 0
  a.libellus = a.arcaneEngine = null
  a.crossUntil = a.shellsUntil = 0
  a.attackSlowUntil = a.fourthSpeedUntil = 0
  a.punch = false
  a.pact = null
  a.duelists?.clear()
  a.turrets = []
}
