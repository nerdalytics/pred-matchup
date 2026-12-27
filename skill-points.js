// Skill points, independent of how many distinct damage/cost values we know.
export function pointLimit(hero, slot, level = 18) {
  if (slot === 'ultimate') return hero === 'wukong' ? 0 : Math.floor((level - 1) / 5)
  if (hero === 'wukong' && level >= 10) return 6
  return Math.min(5, Math.ceil(level / 2))
}

// Pred.gg charts list points spent. Limit Break already has a tier before
// Eden spends the first point, so damage and Heat use one higher rank.
export function startingRank(hero, slot) {
  return Number(hero === 'eden' && slot === 'ultimate')
}

export function rankLimit(hero, slot, level = 18) {
  return startingRank(hero, slot) + pointLimit(hero, slot, level)
}
