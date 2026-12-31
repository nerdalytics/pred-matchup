// Arriving from base gives time- and movement-based items time to charge.
// Damage stores such as Lunaria must be earned in the fight. Each profile
// supplies primitive starting values, copied once per trial, never per bout.
const momentum = { id: 'momentum', max: 100 }
export const openingCharges = {
  'rapid-rapier': momentum,
  'lightning-hawk': momentum,
  'storm-breaker': momentum,
  omen: momentum,
  'gaia-greaves': { id: 'tremor', max: 100 },
  'galaxy-greaves': { id: 'zeroG', max: 100 },
  'tainted-scepter': { id: 'malice', max: 15 },
  solstice: { id: 'pendulum', max: 100 },
}

// Patch 1.13.2 reduced all four Momentum effects from 15 to 12.
export const momentumPerHit = 12

// Estimated until a measured rate is available (question 50). Retain
// fractional distance across short steps so tick frequency doesn't matter.
export const unitsPerCharge = 10

export function gainCharges(current, gain) {
  const next = current + gain
  return next >= 100 - 1e-9 ? 100 : next
}

export function chargeTravel(a, distance) {
  if (a.recovering || !(distance > 0)) return
  const gain = distance / unitsPerCharge
  if (a.momentum < 100) a.momentum = gainCharges(a.momentum, gain)
  if (a.tremor < 100) a.tremor = gainCharges(a.tremor, gain)
  if (a.zeroG < 100) a.zeroG = gainCharges(a.zeroG, gain)
}
