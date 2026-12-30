const side = (seat) => (seat < 5 ? 'us' : 'them')

export const seats = (team) => Array.from({ length: 5 }, (_, i) => (team === 'us' ? i : 5 + i))
export function holds(o, key, seat) {
  return o?.[key] === side(seat) && !o[`${key}Lost`]?.includes(seat)
}

// Preserve old links without introducing a populated nested object.
// Use absolute scoreboard positions even when only some players join.
export function objectiveSettings(input) {
  if (!input) return
  const result = {}
  for (const team of ['us', 'them']) {
    if (Number.isInteger(input[team]) && input[team] >= 1 && input[team] <= 3) result[team] = input[team]
  }
  for (const key of ['prime', 'primal', 'shaper']) {
    if (input[key] === 'us' || input[key] === 'them') result[key] = input[key]
  }
  for (const key of ['prime', 'primal']) {
    const list = `${key}Lost`
    if (result[key] && Array.isArray(input[list])) {
      const lost = seats(result[key]).filter((i) => input[list].includes(i))
      if (lost.length) result[list] = lost
    }
  }
  if (result.primal) result[result.primal] ??= 1
  if (typeof input.mini === 'string' && /^p[0-9]$/.test(input.mini)) result.mini = input.mini
  if (Object.keys(result).length) return result
}

export function hasPrimal(objectives, seat) {
  return holds(objectives, 'primal', seat)
}

// Buff values are estimates for the usual 5v5 map. See data/objectives.md
// for sources, conflicting descriptions and the interpolation assumption.
export function applyObjectives(build, objectives, seat, minute = 0) {
  if (!objectives) return build
  const team = side(seat)
  const { total } = build
  const orb = holds(objectives, 'prime', seat)
  const mini = objectives.mini === `p${seat}`
  if (orb || mini) {
    const start = orb ? 20 : 7
    const ratio = Math.min(1, Math.max(0, (minute - start) / (36 - start)))
    total.physicalPower += 15 + ratio * 20
    total.magicalPower = (total.magicalPower ?? 0) + 20 + ratio * 40
    total.physicalArmor *= orb ? 1.2 : 1.05
    total.magicalArmor *= orb ? 1.2 : 1.05
  }
  if (objectives[team] === 3) {
    for (const stat of ['physicalPower', 'magicalPower', 'physicalArmor', 'magicalArmor']) {
      if (total[stat]) total[stat] *= 1.08
    }
  }
  return build
}
