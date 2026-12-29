import { fightsPerPair } from './tournament-engine.js'

// At a round boundary every build faces the same number of builds per
// opponent. Integer half-points keep ties exact. Re-score the older builds
// against the same field as the challenger, including this round's opponents.
function compare(earned, heroCount) {
  const round = earned.length / heroCount
  const gains = []
  const start = earned.length - heroCount
  if (round > 1) {
    for (let hero = 0; hero < heroCount; hero++) {
      let best = hero
      for (let i = hero + heroCount; i < start; i += heroCount) if (earned[i] > earned[best]) best = i
      const extra = earned[start + hero] - earned[best]
      if (extra > 0) gains.push([hero, Math.floor(best / heroCount) + 1, extra])
    }
  }
  return { round, gains }
}

export function roundImprovements(rows, heroCount) {
  return compare(
    rows.map(([wins, draws]) => wins * 2 + draws),
    heroCount,
  )
}

// Portable files contain validated, unique pairings but need not store them
// in schedule order. Bucket each result by the round its later build entered.
// Never infer a history from a sparse matchup list or an unfinished round.
export function importImprovements(builds, pairs, heroCount) {
  if (heroCount < 2) return []
  const perRound = (heroCount * (heroCount - 1)) / 2
  const rounds = Math.min(
    Math.floor(builds.length / heroCount),
    Math.floor(Math.sqrt(pairs.length / perRound)),
  )
  if (!rounds) return []
  const roster = builds.slice(0, heroCount).map(([id]) => id)
  if (new Set(roster).size !== heroCount || builds.some(([id], i) => id !== roster[i % heroCount])) return []
  const counts = new Uint32Array(rounds)
  const additions = Array.from({ length: rounds }, (_, r) => new Uint32Array((r + 1) * heroCount))
  for (const [i, j, wins, draws] of pairs) {
    const r = Math.floor(Math.max(i, j) / heroCount)
    if (r >= rounds) continue
    const points = 2 * wins + draws
    additions[r][i] += points
    additions[r][j] += 2 * fightsPerPair - points
    counts[r]++
  }
  const history = []
  for (const [r, scores] of additions.entries()) {
    if (counts[r] !== perRound * (2 * r + 1)) break
    if (r) {
      const previous = additions[r - 1]
      for (let i = 0; i < previous.length; i++) scores[i] += previous[i]
    }
    history.push(compare(scores, heroCount))
  }
  return history
}
