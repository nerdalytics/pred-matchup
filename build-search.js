import { effectiveArmor } from './targets.js'
import { calculate } from './scaling.js'
import { buildStats } from './stats.js'
import { cores, patch } from './community-cores.js'
import { isCandidate, suggestItems } from './advice.js'
import { extendPairs, interactions, pairOptions } from './build-combinations.js'
import { itemGoal } from './item-goals.js'
import { buildAlternatives, planBuild } from './build-plan.js'
import { duelSeats, fightRanks, hitsPerCast, profileFor, sampleTeams } from './fight-profile.js'
import { abilityCritEffect, basicCritRate, critChance, expectedCrit } from './critical.js'
import { gearMeans, sequence, skirmish } from './fight.js'
import { combatMatch, scoreboardMatch } from './lanes.js'

// Fixed work per search. A worker can be terminated at any time without
// touching the user's match. Every variant sees exactly the same opposition.
const screening = 4
const validation = 16
const goalFloor = 0.8

function focusGroup(match, seat) {
  const { group, ...fight } = match.fight
  if (group?.seats.includes(seat)) return group
  if (seat < 5) fight.ally = -1
  else fight.enemy = -1
  return { seats: duelSeats({ ...match, active: seat, fight }), plans: {} }
}

function replace(match, seat, player) {
  return { ...match, players: match.players.with(seat, player) }
}

// Evaluate at level 18, retaining all reported purchases and draft choices.
// Plan known heroes against the same visible information as the control.
// An unknown hero receives a new profile for each matched pair.
function opponents(db, match, seat, control) {
  const visible = replace({ ...match, players: match.players.map((p) => ({ ...p, level: 18 })) }, seat, {
    ...control,
    level: 18,
  })
  const profile = (p, i) =>
    profileFor(
      db,
      { ...p, level: 18, role: i === 0 ? match.role : p.role },
      match.fight.objectives,
      i,
      match.fight.minute,
    )
  const players = visible.players.map((p, i) => (i !== seat && p.hero ? planBuild(db, visible, i).player : p))
  const fixed = players.map((p, i) => (i !== seat && p.hero ? profile(p, i) : undefined))
  const projected = { ...match, players: players.with(seat, match.players[seat]) }
  const trials = (seed, count) => {
    const rng = sequence(seed)
    return Array.from({ length: count / 2 }, (_, index) => {
      const players = sampleTeams(db, match, rng)
      const context = replace({ ...match, players }, seat, { ...control, level: 18 })
      const roster = players.map((_, i) => {
        if (i === seat) return undefined
        return fixed[i] ?? profile(planBuild(db, context, i).player, i)
      })
      return { roster, seed: Math.floor(rng() * 4294967296), split: index % 2 === 1 }
    })
  }
  return { projected, trials }
}

// Half the points come from the normal fight outcome, the other half from
// surviving numbers and remaining health. Matched time limits and near-wipes
// can differ even when every trial picks the same winner.
function points(result, left, right) {
  const { ours, theirs, score } = result
  return 50 * score + 25 + 12.5 * ((ours.alive + ours.health) / left - (theirs.alive + theirs.health) / right)
}

function compare(db, match, seat, focus, scenarios, plan) {
  const role = seat === 0 ? match.role : match.players[seat].role
  const tested = profileFor(
    db,
    { ...plan.player, role, level: 18 },
    match.fight.objectives,
    seat,
    match.fight.minute,
  )
  const left = focus.seats.filter((i) => i < 5).length
  const perspective = (n) => (seat < 5 ? n : 100 - n)
  const pairs = []
  const gear = []
  let wins = 0
  let draws = 0
  let totalTeam = 0
  let totalFocus = 0
  for (const { roster, seed, split } of scenarios) {
    const profiles = roster.with(seat, tested)
    let paired = 0
    for (const reverse of [false, true]) {
      const fight = skirmish(profiles, match.fight, seed, undefined, { split, reverse, track: seat })
      gear.push(fight.gear)
      const team = perspective(points(fight, 5, 5))
      if (fight.score === 0.5) draws++
      else if (fight.score === Number(seat < 5)) wins++
      const selected = perspective(
        points(
          skirmish(profiles, match.fight, seed, focus, { split, reverse }),
          left,
          focus.seats.length - left,
        ),
      )
      totalTeam += team
      totalFocus += selected
      paired += (3 * team + selected) / 8
    }
    pairs.push(paired)
  }
  const n = scenarios.length * 2
  return {
    plan,
    gear: gearMeans(gear),
    team: totalTeam / n,
    focus: totalFocus / n,
    score: (3 * totalTeam + totalFocus) / (4 * n),
    wins,
    draws,
    pairs,
  }
}

function slotPicks(db, match, seat, player, slot, goal) {
  const empty = { ...player, items: player.items.with(slot, '') }
  return suggestItems(db, replace(match, seat, empty), seat, goal)
}

// A different Eternal or purchase can invalidate an earlier synergy explanation.
// Explain the revised item set against what the player would actually have.
function explain(db, match, seat, { player, reasons, goal }) {
  const updated = { ...reasons }
  for (const [slot, id] of player.items.entries()) {
    if (match.players[seat].items[slot]) continue
    const choice = slotPicks(db, match, seat, player, slot, goal).find((p) => p.entry.id === id)
    updated[slot] = choice?.goal
      ? `${choice.goal.label} · ${choice.goal.context}`
      : (choice?.reason ?? db.items.get(id)?.hint)
  }
  return updated
}

// Probe every unlocked slot once. Prefer distinct challengers so that a
// single high-ranked sword doesn't consume all six experiments. Re-rank
// against the other five items to retain conflicts and passive exclusions.
function itemOptions(db, match, seat, plan) {
  const seen = new Set()
  const player = plan.player
  const options = []
  const pools = []
  for (const [slot, locked] of match.players[seat].items.entries()) {
    if (locked) continue
    const choices = slotPicks(db, match, seat, player, slot, plan.goal).filter(
      (p) => p.entry.id !== player.items[slot],
    )
    pools.push({ slot, choices })
  }
  // With only one or two empty slots compare several purchases per slot.
  while (options.length < 6) {
    const start = options.length
    for (const { slot, choices } of pools) {
      const choice = choices.find((p) => !seen.has(p.entry.id))
      if (!choice) continue
      seen.add(choice.entry.id)
      const items = player.items.with(slot, choice.entry.id)
      options.push({
        ...plan,
        player: { ...player, items },
        reasons: { ...plan.reasons, [slot]: choice.reason },
      })
      if (options.length === 6) break
    }
    if (options.length === start) break
  }
  return options
}

function choices(db, match, seat, plan) {
  return buildAlternatives(db, match, seat, plan.player).map((option) => ({
    ...plan,
    player: option.player,
    reasons: { ...plan.reasons, [option.key]: option.reason, ...option.reasons },
  }))
}

// Generate challengers, never score fights here. Estimate one rotation
// against the projected armor of each known opponent. Only count the
// strongest row per slot to avoid adding mutually exclusive skill forms.
function rotation(db, p, opponents, trade) {
  const build = buildStats(db, p)
  const { health, physicalArmor, magicalArmor, attackRate } = build.total
  const rows = calculate(db, p, build)
  const chance = critChance({ p, stats: build.total })
  const crit = expectedCrit(p, basicCritRate(p, chance))
  let damage = 0
  for (const target of opponents) {
    const slots = {}
    let tome = 0
    for (const row of rows) {
      if (!['physical', 'magical', 'true'].includes(row.kind) || !(row.value > 0)) continue
      const armor = Math.max(0, effectiveArmor(p, build, row.kind, row.slot, target))
      if (row.label === 'Small tome') {
        // A tome supplements the basic and cannot inherit its crit multiplier.
        tome = (row.value * 100) / (100 + armor)
        continue
      }
      const effect = abilityCritEffect(p, row.slot)
      const hits =
        row.slot === 'basic'
          ? (trade ? 4 : 1) * attackRate * crit
          : effect
            ? hitsPerCast({ p, stats: build.total }, row) * expectedCrit(p, chance, effect)
            : 1
      slots[row.slot] = Math.max(slots[row.slot] ?? 0, (hits * row.value * 100) / (100 + armor))
    }
    if (tome) {
      const casts = ['primary', 'secondary', 'alternative', 'ultimate'].filter((slot) => slots[slot]).length
      damage += tome * Math.min(casts, (trade ? 4 : 1) * attackRate)
    }
    damage += Object.values(slots).reduce((a, b) => a + b, 0)
  }
  // For a prolonged trade, prefer a mix of damage and effective health
  // under equal physical and magical pressure. Skirmishes resolve actual hits.
  return trade ? (damage * health) / (50 / (100 + physicalArmor) + 50 / (100 + magicalArmor)) : damage
}

// Compare complete sets, including a direct response to projected gear.
// Preserve every observed slot. Use the matchup ranker for eligibility and
// as a tie-breaker, then let the same paired trials decide between strategies.
export function buildChallenges(db, projected, seat, plan) {
  const saved = projected.players[seat]
  if (saved.items.filter((id) => !id).length < 2) return []
  const alternatives = [planBuild(db, projected, seat, plan.goal)]
  const side = seat < 5 ? 5 : 0
  const opponents = projected.players
    .slice(side, side + 5)
    .filter((p) => p.hero)
    .map((p) => buildStats(db, { ...p, level: 18 }).total)
  if (!opponents.length) return alternatives
  for (const trade of [false, true]) {
    const player = { ...plan.player, items: saved.items.slice(), level: 18, ranks: fightRanks(saved, true) }
    const match = replace(projected, seat, player)
    for (const [slot, id] of saved.items.entries()) {
      if (id) continue
      let best = -1
      for (const { entry } of suggestItems(db, match, seat)) {
        const candidate = { ...player, items: player.items.with(slot, entry.id) }
        const value = rotation(db, candidate, opponents, trade)
        if (value > best) {
          best = value
          player.items[slot] = entry.id
        }
      }
    }
    if (player.items.every(Boolean))
      alternatives.push({ ...plan, player: { ...plan.player, items: player.items } })
  }
  return alternatives
}

// Treat two purchase orders of the same completed build as one experiment.
function signature({ player: p }) {
  return JSON.stringify([p.crest, p.eternal, p.minors, p.augment, p.items.toSorted(), p.conditions])
}

function rank(a, b) {
  return b.wins - a.wins || b.draws - a.draws || b.score - a.score
}

// Only the held-out comparison can promote a build. On tied team outcomes
// require a consistent score improvement. A duel alone cannot offset a loss.
function improves(current, base) {
  if (current.wins !== base.wins) return current.wins > base.wins
  if (current.draws !== base.draws) return current.draws > base.draws
  return (
    current.team >= base.team &&
    current.score > base.score + 1 &&
    current.pairs.filter((score, i) => score > base.pairs[i]).length > base.pairs.length / 2
  )
}

// Keep the requested goal meaningful when a build with a very different
// playstyle happens to win a few more of the opening fights.
function goalValue(db, match, seat, goal) {
  const meter = itemGoal(db, match, seat, goal)
  if (!meter) return
  const values = new WeakMap()
  return (player) => {
    if (!values.has(player)) values.set(player, meter.value({ ...player, level: 18 }))
    return values.get(player)
  }
}

// These are challengers, with no popularity or win-rate bonus. Fill the
// unreported purchases with the selected profile, never a union of slot stats.
export function communityPlans(db, match, seat, plan) {
  const saved = match.players[seat]
  const plans = []
  const observed = cores[saved.hero] ?? []
  for (const core of observed) {
    const player = { ...plan.player, items: saved.items.slice() }
    for (const id of core.items) {
      if (player.items.includes(id)) continue
      const slot = player.items.indexOf('')
      if (slot < 0 || !isCandidate(db, player, db.items.get(id))) break
      player.items[slot] = id
    }
    if (!core.items.every((id) => player.items.includes(id))) continue
    const built = planBuild(db, replace(match, seat, player), seat, plan.goal)
    if (built.player.items.every(Boolean))
      plans.push({
        ...plan,
        player: built.player,
        community: {
          ...core,
          patch,
          url: `https://pred.gg/heroes/${saved.hero}`,
          popular: core === observed[0],
          highest: core === observed.at(-1) && core.matches >= 50,
        },
      })
  }
  return plans
}

const contains = (row, pair) => pair.items.every((id) => row.plan.player.items.includes(id))

// An interaction that lost the short screen still gets a full comparison.
// One complete build can represent more than one pair.
function shortlist(rows, initial, pairs, benchmarks, eligible) {
  const contenders = rows.filter((row) => row !== initial && eligible(row))
  const finalists = new Set([initial, ...contenders.slice(0, 3)])
  const different = (row) => row.plan.player.items.some((id) => !initial.plan.player.items.includes(id))
  const swap = contenders.find(different) ?? rows.find(different)
  if (swap) finalists.add(swap)
  for (const pair of pairs) {
    const matches = rows.filter((row) => contains(row, pair))
    finalists.add(matches.find(eligible) ?? matches[0])
  }
  for (const row of benchmarks) finalists.add(row)
  return [...finalists]
}

export function searchBuild(db, input, seat, plan, onProgress = () => {}, reference) {
  const match = combatMatch(db, { ...input, fight: { ...input.fight, peak: true } })
  const focus = focusGroup(scoreboardMatch(db, input), seat)
  const saved = match.players[seat]
  onProgress(0)
  const { projected, trials } = opponents(db, match, seat, plan.player)
  const scouts = trials(11731, screening)
  onProgress(10)
  const value = goalValue(db, match, seat, plan.goal)
  const minimum = value && goalFloor * value(plan.player)
  const eligible = (row) => !(minimum > 0) || value(row.plan.player) >= minimum
  const results = new Map()
  const probe = (candidate) => {
    const key = signature(candidate)
    if (!results.has(key)) results.set(key, compare(db, match, seat, focus, scouts, candidate))
  }
  const { pairs, candidates } = pairOptions(db, saved, plan, value, projected, seat)
  const options = [
    plan,
    ...candidates,
    ...buildChallenges(db, projected, seat, plan),
    ...itemOptions(db, match, seat, plan),
    ...choices(db, match, seat, plan).slice(0, 5),
  ]
  for (const [i, option] of options.entries()) {
    probe(option)
    onProgress(Math.round(15 + (35 * (i + 1)) / options.length))
  }

  // Retain winning sets, not just individual items. Try another interaction
  // alongside each and test a different draft choice with the resulting gear.
  const ranked = () => [...results.values()].sort(rank)
  const sets = new Set()
  const leaders = ranked()
    .filter(eligible)
    .filter(({ plan: option }) => {
      const key = option.player.items.toSorted().join(',')
      if (sets.has(key)) return false
      sets.add(key)
      return true
    })
    .slice(0, 3)
  for (const [i, lead] of leaders.entries()) {
    const extra = extendPairs(db, saved, lead.plan, pairs, value)
    const unseen = (option) => !results.has(signature(option))
    for (const variant of extra.filter(unseen).slice(0, 3)) probe(variant)
    const draft = choices(db, match, seat, lead.plan).find(unseen)
    if (draft) probe(draft)
    onProgress(55 + i * 5)
  }

  // Compare entered gear from scratch without disturbing the current match.
  // Never bring it into a search that must keep individual recorded picks.
  const benchmarks = new Map()
  for (const candidate of communityPlans(db, projected, seat, plan)) {
    probe(candidate)
    benchmarks.set(results.get(signature(candidate)), { community: candidate.community })
  }
  if (reference?.hero === saved.hero && reference.items.every(Boolean) && !saved.items.some(Boolean)) {
    const current = planBuild(db, replace(match, seat, { ...reference, role: saved.role }), seat, plan.goal)
    probe(current)
    const row = results.get(signature(current))
    benchmarks.set(row, { ...benchmarks.get(row), reference: true })
  }
  const rows = ranked()
  const finalists = shortlist(rows, results.get(signature(plan)), pairs, benchmarks.keys(), eligible)
  const fresh = trials(97739, validation)
  const compared = finalists.map((row, i) => {
    const current = compare(db, match, seat, focus, fresh, row.plan)
    onProgress(70 + Math.round((25 * (i + 1)) / finalists.length))
    return { ...current, ...benchmarks.get(row), eligible: eligible(row) }
  })
  const baseline = compared[0]
  compared.sort(rank)
  const winner = compared.find((row) => row.eligible && improves(row, baseline)) ?? baseline
  const scores = ({ team, focus, wins, draws }) => ({ team, focus, wins, draws })
  const sampled = match.players.filter((p) => !p.hero).length
  const filled = match.players.filter(
    (p, i) =>
      i !== seat && (!p.crest || !p.eternal || !p.augment || p.minors.includes('') || p.items.includes('')),
  ).length
  const comparisons = compared.map((row) => {
    const { player } = row.plan
    const reasons = { ...row.plan.reasons }
    if (row !== baseline) {
      // Only the recommendation needs the expensive slot-by-slot analysis.
      // Avoid stale explanations on previews that replaced a synergy partner.
      if (row === winner) Object.assign(reasons, explain(db, match, seat, row.plan))
      else for (const [i, id] of player.items.entries()) reasons[i] = db.items.get(id)?.hint
    }
    return {
      player,
      reasons,
      synergies: interactions(db, player),
      gear: row.gear,
      ...scores(row),
      eligible: row.eligible,
      initial: row === baseline,
      recommended: row === winner,
      reference: !!row.reference,
      community: row.community,
      pairs: pairs.filter((pair) => contains(row, pair)).map(({ items, reason }) => ({ items, reason })),
    }
  })
  const recommended = comparisons.find((row) => row.recommended)
  onProgress(100)
  return {
    ...winner.plan,
    reasons: recommended.reasons,
    synergies: recommended.synergies,
    search: {
      tested: results.size,
      itemSets: new Set(rows.map(({ plan }) => plan.player.items.toSorted().join(','))).size,
      goalFloor: minimum > 0 ? goalFloor : undefined,
      comparisons,
      trials: validation,
      changed: winner !== baseline,
      original: winner === baseline ? undefined : plan.player,
      before: scores(baseline),
      after: scores(winner),
      focusSeats: [...focus.seats],
      sampled,
      filled,
    },
  }
}
