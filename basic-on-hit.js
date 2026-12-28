import { hitValue } from './fight-profile.js'

// One basic attack covers the entire OA-S3000 burst. Each round applies
// 36% of the on-hit effect (patches 1.4 and 1.5, data/attack-chains.md).
export function basicMagicScale(hero) {
  return hero === 'lt-belica' ? 3 * 0.36 : 1
}

export function basicMagicOnHit(a, b) {
  const row = a.basics.find((r) => r.label === 'On-hit bonus')
  if (!row) return 0
  return hitValue(row, a, b) * basicMagicScale(a.p.hero)
}

// A quick comparison spreads shots uniformly through the window. Only
// the elapsed portion of each three-second burn contributes before it ends.
export function burnShare(seconds) {
  return seconds <= 3 ? seconds / 6 : 1 - 1.5 / seconds
}

export function terminalBonus(p, healthFraction) {
  return p.augment === 'terminal-treatment' ? 0.25 * (1 - healthFraction) : 0
}
