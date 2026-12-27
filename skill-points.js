// Skill points, independent of how many distinct damage/cost values we know.
export function rankLimit(hero, slot, level = 18) {
  if (slot === 'ultimate') return hero === 'wukong' ? 0 : Math.floor((level - 1) / 5)
  if (hero === 'wukong' && level >= 10) return 6
  return Math.min(5, Math.ceil(level / 2))
}
