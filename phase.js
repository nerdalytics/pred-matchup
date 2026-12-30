import { creditAid } from './aid.js'
import { applyControl, beginChannel, immobilized } from './cc.js'
import { hitValue } from './fight-profile.js'
import { basicSlots, refundSlot } from './cooldowns.js'
import { canDisplace, gap } from './position.js'

// See data/phase.md for range sources and the estimated beam tick interval.
const inFlare = (a, target) => gap(a, target) <= 400
const lanceRange = (a) => (a.p.augment === 'final-flash' ? 1610 : 2300)
const available = (b, t) => b.hp > 0 && !b.buff.stasis && !(b.hidden > t)
const pullDuration = 0.7

function partner(a, allies, t) {
  let best
  for (const ally of allies) {
    if (ally === a || !available(ally, t) || gap(a, ally) > 1565) continue
    if (a.aidFocus != null) {
      if (ally.index === a.aidFocus) return ally
      continue
    }
    const carry = ally.p.role === 'Carry'
    if (!best || (carry !== (best.p.role === 'Carry') ? carry : ally.hp / ally.max < best.hp / best.max))
      best = ally
  }
  return best
}

// Both ends share one tether, so either survivor can notice a death.
function linked(a, t) {
  const link = a.phaseLink
  if (!link) return
  const { owner, ally } = link
  const distance = gap(owner, ally)
  if (distance <= 1700) link.outside = undefined
  else link.outside ??= t
  if (!owner.hp || !ally.hp || distance >= 2100 || (link.outside != null && t >= link.outside + 1)) {
    if (link.pull && ally.airborne === link.pull.until) ally.airborne = t
    owner.linkPower = ally.linkPower = 0
    owner.phaseLink = ally.phaseLink = null
    return
  }
  return ally
}

// Check every nearby opponent. Pulling away from the focused hero can
// otherwise put a wounded teammate within a second enemy's reach.
function safer(a, ally, enemies, t) {
  let before = Infinity
  let after = Infinity
  let threatened = false
  for (const x of enemies) {
    if (!available(x, t)) continue
    const reach = Math.max(550, x.range)
    const from = gap(ally, x)
    const to = gap(a, x)
    if (from <= reach) threatened = true
    if (to <= reach) return false
    before = Math.min(before, from)
    after = Math.min(after, to)
  }
  return threatened && after >= before + 300
}

function engage(a, ally, b, enemies, t) {
  if (a.style === 'protect' || ally.style === 'protect' || ally.support) return false
  if (a.hp < 0.5 * a.max || ally.hp < 0.65 * ally.max || ally.diveExitUntil > t) return false
  if ((a.focus != null && a.focus !== b.index) || (ally.focus != null && ally.focus !== b.index)) return false
  if (!available(b, t) || b.airborne > t || (ally.melee && b.hoverUntil > t)) return false
  // Auto waits for a vulnerable opponent. Pressure can open a fight.
  if (a.style !== 'pressure' && b.hp > 0.5 * b.max && !immobilized(b, t)) return false
  const landing = gap(a, b)
  if (landing > ally.range || gap(ally, b) < ally.range + 300) return false
  if (!ally.melee && landing < 0.6 * ally.range) return false
  return !enemies.some(
    (x) => x !== b && available(x, t) && (gap(a, x) <= Math.max(550, x.range) || gap(ally, x) <= ally.range),
  )
}

export function tryPhasePull(a, b, t, enemies) {
  const ally = linked(a, t)
  const link = a.phaseLink
  if (!ally || link.owner !== a || link.pull || (link.pulled && a.cd.alternative > t)) return false
  if (!available(a, t) || a.channelUntil > t || a.silenceUntil > t || a.ccUntil > t || a.airborne > t)
    return false
  if (!available(ally, t) || immobilized(ally, t) || !canDisplace(ally, t)) return false
  if (ally.airborne > t || ally.channelUntil > t || ally.debuff.ground) return false
  if (a.tower && a.side !== a.tower.side && gap(a, a.tower) <= 1600) return false
  const rescue = ally.hp <= (a.style === 'protect' ? 0.5 : 0.4) * ally.max
  if (rescue ? !safer(a, ally, enemies, t) : !engage(a, ally, b, enemies, t)) return false

  // Reactivate the paid link. A second pull must wait out the cooldown
  // even when the two heroes stay linked for the entire fight.
  a.cd.alternative = t + link.cooldown
  link.pulled = true
  ally.airborne = t + pullDuration
  link.pull = { x: ally.x, y: ally.y, toX: a.x, toY: a.y, until: ally.airborne, rescue }
  return true
}

function fly(link, t) {
  const { owner, ally, pull } = link
  if (
    ally.airborne !== pull.until ||
    ally.debuff.ground ||
    !available(ally, t) ||
    immobilized(ally, t) ||
    !canDisplace(ally, t)
  ) {
    if (ally.airborne === pull.until) ally.airborne = t
    link.pull = null
    return
  }
  // Commit to Phase's position at activation. A later Blink cannot redirect
  // a teammate who has already left the ground.
  const f = 1 - Math.max(0, pull.until - t) / pullDuration
  ally.x = pull.x + (pull.toX - pull.x) * f
  ally.y = pull.y + (pull.toY - pull.y) * f
  if (t < pull.until) return
  link.pull = null
  if (pull.rescue) creditAid(owner, ally, 'rescue')
  owner.interactions?.add(pull.rescue ? 'Telekinetic Link · rescue' : 'Telekinetic Link · engage')
}

export function phaseReady(a, spell, b, t, team) {
  const ally = linked(a, t)
  if (spell.slot === 'alternative') return !ally && !!partner(a, team, t)
  if (spell.slot === 'primary') return inFlare(a, b) || !!(ally && inFlare(ally, b))
  if (spell.slot === 'secondary') return gap(a, b) <= lanceRange(a)
  return gap(a, b) <= a.range || !!(ally && gap(ally, b) <= ally.range)
}

export function phaseBlink(a, t) {
  a.mana -= 40
  a.phaseBlinkReady = t + 60
  a.phaseBlinkBuff = t + 3
}

export function fluxMovement(a, t) {
  const boost = a.flux?.until > t ? (a.flux.movement * (a.flux.until - t)) / 8 : 0
  const slow = a.lanceSlow?.until > t && !(a.immuneUntil > t) ? a.lanceSlow.stacks * 0.03 : 0
  return (1 + boost) * (1 - slow)
}

function catalyst(a, recipient, health, t) {
  const mana =
    recipient !== a && a.p.augment === 'psychic-support'
      ? Math.max(0, (recipient.stats.mana ?? 0) - recipient.mana) * 0.12
      : 0
  recipient.catalyst ??= []
  recipient.catalyst.push({ source: a, until: t + 3, health, mana })
}

function hyperflux(a, recipient, rows, t) {
  const kindred = a.p.augment === 'kindred-surge'
  recipient.flux = {
    source: a,
    until: t + 8,
    speed: hitValue(rows[0], a, recipient),
    haste: hitValue(rows[1], a, recipient),
    regen: kindred ? 0.012 * recipient.max : 0,
    movement: kindred ? 0.45 : 0.35,
  }
}

function lance(a, b, spell, t, rng, accuracy, effects) {
  beginChannel(a, t + 2.5, () => {
    a.lance = null
  })
  let triggered = false
  let rooted = false
  let pulses = 0
  a.lance = (time) => {
    if (!a.hp || a.buff.stasis || a.ccUntil > time || a.silenceUntil > time || !b.hp) return false
    if (time < t + (pulses + 1) / 4) return true
    pulses++
    if (available(b, time) && gap(a, b) <= lanceRange(a) && rng() < accuracy && !effects.blocked(b, time)) {
      const amount = hitValue(spell.rows[0], a, b) / 10
      const dealt = effects.hit(a, b, amount, 'magical', time, spell.slot)
      if (dealt && !triggered) {
        effects.spellEffects(a, b, spell, time)
        triggered = true
      }
      if (!rooted && b.hp && !(b.immuneUntil > time)) {
        const stacks = b.lanceSlow?.until > time ? b.lanceSlow.stacks + 1 : 1
        b.lanceSlow = { stacks, until: time + 0.6 }
        if (stacks >= 8) {
          rooted = true
          b.lanceSlow = null
          if (applyControl(a, b, spell, time)) {
            a.interactions?.add('Lance rooted a hero')
            effects.immobilize(a, b, time)
          }
        }
      }
    }
    return pulses < 10
  }
}

export function phaseCast(a, b, spell, t, rng, accuracy, allies, enemies, effects) {
  const { slot, rows } = spell
  let ally = linked(a, t)
  if (slot === 'alternative') {
    ally = partner(a, allies, t)
    if (!ally) return
    a.phaseLink = ally.phaseLink = { owner: a, ally, cooldown: spell.cooldown }
    a.linkPower = ally.linkPower = hitValue(rows[0], a, ally) / 100
    // The Link card allows a double tap at selection. Otherwise save the
    // reactivation until the partner needs help or a target becomes exposed.
    tryPhasePull(a, b, t, enemies)
  }
  const health = hitValue(a.passive, a, a)
  catalyst(a, a, health, t)
  if (ally) catalyst(a, ally, health, t)
  if (slot === 'ultimate') {
    hyperflux(a, a, rows, t)
    if (ally) {
      hyperflux(a, ally, rows, t)
      a.interactions?.add('Hyperflux shared through Link')
    }
  }
  if (slot === 'secondary') lance(a, b, spell, t, rng, accuracy, effects)
  if (slot !== 'primary' || rng() >= accuracy) return
  for (const target of enemies) {
    if (!available(target, t)) continue
    const self = inFlare(a, target)
    const echo = ally && inFlare(ally, target)
    if (!self && !echo) continue
    const raw = hitValue(rows[0], a, target) * (self && echo ? 1.4 : 1)
    const damage = effects.hit(a, target, raw, 'magical', t, slot)
    if (!damage) continue
    if (self && echo) a.interactions?.add('Flare hit twice')
    effects.spellEffects(a, target, spell, t)
    if (a.phaseBlinkReady > t + 2.5) a.phaseBlinkReady = t + 2.5
  }
}

export function phaseUpkeep(a, t, dt, heal) {
  if (a.phaseLink && linked(a, t) === a && a.phaseLink.pull) fly(a.phaseLink, t)
  if (a.lance && !a.lance(t)) {
    a.lance = null
    a.channel = null
    a.channelUntil = t
  }
  if (a.catalyst) {
    for (const effect of a.catalyst) {
      if (t > effect.until) continue
      heal(a, (effect.health * dt) / 3, t, effect.source)
      if (effect.mana) a.mana = Math.min(a.stats.mana, a.mana + (effect.mana * dt) / 3)
    }
    a.catalyst = a.catalyst.filter((effect) => effect.until > t)
    if (!a.catalyst.length) a.catalyst = null
  }
  const flux = a.flux
  if (!flux) return
  if (t <= flux.until) {
    if (flux.regen) heal(a, flux.regen * dt, t, flux.source)
    // Deadlines already incorporate permanent haste. Advance only the extra
    // portion earned while this buff is active and the timer is running.
    if (!(a.haltedUntil > t)) {
      for (const slot of basicSlots) {
        const rating = a.hasteAtCast?.[slot] ?? a.stats.abilityHaste ?? 0
        refundSlot(a, t, slot, null, 0, (dt * flux.haste) / (100 + rating))
      }
    }
  }
  if (t >= flux.until) a.flux = null
}
