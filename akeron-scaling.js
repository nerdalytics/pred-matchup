// Count the homing fireball separately from the volley. Assume the
// Awakened multiplier applies before rounding and only to the volley.
export const hellfireCount = (baseCount, awakened = false) => Math.floor(baseCount * (awakened ? 1.5 : 1)) + 1

export const hellfireFactor = (priorHits) => Math.max(0.2, 1 - 0.2 * priorHits)
