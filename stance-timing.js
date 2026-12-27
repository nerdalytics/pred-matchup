// The combat export has a single set of timings per slot, corresponding
// to Body or Ranged. See data/wukong.md and Omeda patch 1.14.
export function stanceSource(hero, slot, source, other) {
  if (!other) return source
  if (hero === 'eden' && (slot === 'primary' || slot === 'alternative'))
    return { ...source, cooldown: slot === 'primary' ? [16, 14, 12, 10, 8] : [18, 17, 16, 15, 14] }
  if (hero !== 'wukong') return source
  if (slot === 'primary') return { ...source, cooldown: [24, 23, 22, 21, 20, 19], type: 'UTILITY' }
  if (slot === 'secondary')
    return {
      ...source,
      cooldown: [21, 20, 19, 18, 17, 16],
      cost: [75],
      type: 'RANGED',
      stun: [1.25],
      windup: 1.1,
    }
  if (slot === 'alternative') return { ...source, cost: [50, 55, 60, 65, 70, 75], type: 'MOBILITY', stun: [] }
  return source
}
