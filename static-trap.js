import { log } from './hero-timing.js'
import { gap } from './position.js'

// Keep the next recharge in the ordinary cooldown map so refunds and
// cooldown pauses affect it. Charges refill in sequence, even while idle.
export function spendTrap(a, t, cooldown) {
  const capacity = a.p.augment === 'sting-operation' ? 4 : 2
  let charges = a.trapCharges ?? capacity
  let next = a.cd.primary ?? t
  while (charges < capacity && next <= t) {
    charges++
    next += cooldown
  }
  a.cd.primary = charges === capacity ? t + cooldown : next
  a.trapCharges = charges - 1
}

export function watchTraps(target, owner) {
  target.trapOwners ??= new Set()
  target.trapOwners.add(owner)
}

// Each trap belongs to the ground, with one trigger shared by all enemies.
// The aim roll determines placement. Entering a placed trap needs no roll.
export function placeTrap(owner, target, enemies, spell, t, trigger) {
  const { delay, speed } = spell.control
  const lands = t + gap(owner, target) / speed
  owner.traps ??= []
  const traps = owner.traps
  const limit = 3 + Math.floor((spell.rank - 1) / 2)
  if (traps.length >= limit) traps.shift()
  traps.push({
    x: target.x,
    y: target.y,
    radius: owner.p.augment === 'sting-operation' ? 180 : 150,
    armed: lands + delay,
    expires: lands + 35 + 5 * spell.rank,
    trigger,
  })
  for (const enemy of enemies) watchTraps(enemy, owner)
}

export function checkTraps(target, t) {
  for (const owner of target.trapOwners) {
    const traps = owner.traps
    for (let i = 0; i < traps.length; ) {
      const trap = traps[i]
      if (t >= trap.expires) traps.splice(i, 1)
      else if (
        t >= trap.armed &&
        target.hp &&
        !target.buff.stasis &&
        !(target.airborne > t || target.hoverUntil > t) &&
        gap(trap, target) <= trap.radius
      ) {
        traps.splice(i, 1)
        log(owner, 'Static Trap triggered')
        trap.trigger(target, t)
      } else i++
    }
    if (!traps.length) target.trapOwners.delete(owner)
  }
}
