export const timewarpPeriod = 8
export const timewarpSeconds = 1
export const alternataRefund = 0.12
export const energizedRefund = (p) => (p.augment === 'slayer-of-the-heavens' ? 0.625 : 0.5)
export const mercyRefund = (p, slot) =>
  slot === 'alternative' && p.augment === 'bringer-of-mercy' ? 0.75 : 0
export const volcanicaRefund = (hero, slot) =>
  (slot === 'ultimate' ? 1.5 : 0.5) * (hero === 'eden' || hero === 'wukong' ? 0.4 : 1)

// Inactive stances keep their own timers. A refund applies to the current
// abilities, including a recharging skill that still has a spare charge.
// The single displayed timer and a charge timer can describe the same wait.
export const basicSlots = ['primary', 'secondary', 'alternative']

// Shinbi, Adaptive Force and Heal Matrix can spend a second charge while
// the first one recovers. Keep both deadlines, including cast-time reductions.
export function spendCharge(a, t, slot, lockout = 0) {
  const times = (a.doubleCharges?.times ?? []).filter((at) => at > t)
  times.push(a.cd[slot])
  times.sort((x, y) => x - y)
  a.doubleCharges = { slot, times }
  a.cd[slot] = times.length < 2 ? t + lockout : times[0]
}

function reduced(a, t, slot, label, deadline, fraction, flat) {
  if (!(deadline > t) || !Number.isFinite(deadline)) return deadline
  const next = Math.max(t, deadline - flat - fraction * (deadline - t))
  // Blessings and hero rules use the same clocks without attributing
  // their effects to gear. Count only time actually removed.
  if (label && next < deadline) {
    a.itemRefunds ??= {}
    a.itemRefunds[slot] = (a.itemRefunds[slot] ?? 0) + (deadline - next)
    a.interactions?.add(label)
  }
  return next
}

// Helix applies to the new cast before it enters any charge queue.
export function refundCast(a, t, slot, label, fraction) {
  a.cd[slot] = reduced(a, t, slot, label, a.cd[slot], fraction, 0)
}

export function refundSlot(a, t, slot, label, fraction, flat = 0) {
  if (a.doubleCharges?.slot === slot) {
    // Only the next charge to return earns the reduction. A spare charge
    // can have a short recast lockout that isn't an ability cooldown.
    const { times } = a.doubleCharges
    const index = times.findIndex((at) => at > t)
    if (index < 0) return false
    const deadline = times[index]
    times[index] = reduced(a, t, slot, label, deadline, fraction, flat)
    if (index === 0 && times.length === 2) a.cd[slot] = times[0]
    return deadline !== times[index]
  }
  // Particle Shredder starts its cooldown on release.
  if (slot === 'alternative' && a.shredder) return false
  const restock = slot === 'alternative' && a.restock > t
  const deadline = restock ? a.restock : a.cd[slot]
  const next = reduced(a, t, slot, label, deadline, fraction, flat)
  if (deadline === next) return false
  if (restock) a.restock = next
  if (a.cd[slot] > t) a.cd[slot] = next
  return true
}

// Muriel's Circuit Reset can shorten the ultimate as well.
export function circuitReset(recipient, t) {
  for (const slot of Object.keys(recipient.cd)) refundSlot(recipient, t, slot, null, 0, 1.5)
}

export function pauseCooldowns(a, t, blocked) {
  for (const bank of [a.cd, a.wukongReserve, a.edenRest]) {
    if (!bank) continue
    for (const slot of Object.keys(bank)) {
      if (bank === a.cd && (a.doubleCharges?.slot === slot || (slot === 'alternative' && a.shredder)))
        continue
      if (bank[slot] > t) bank[slot] += blocked
    }
  }
  if (a.restock > t) a.restock += blocked
  if (a.doubleCharges) {
    const { slot, times } = a.doubleCharges
    for (let i = 0; i < times.length; i++) if (times[i] > t) times[i] += blocked
    if (times.length === 2 && times[0] > t) a.cd[slot] = times[0]
  }
}

export function refund(a, t, label, fraction, flat = 0, skip) {
  let changed = false
  for (const slot of basicSlots) {
    if (slot !== skip && refundSlot(a, t, slot, label, fraction, flat)) changed = true
  }
  return changed
}
