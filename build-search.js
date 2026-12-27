import { effectiveArmor } from './targets.js'
import { calculate } from './scaling.js'
import { buildStats } from './stats.js'
import { suggestItems } from './advice.js'
import { extendPairs, interactions, pairOptions } from './build-combinations.js'
import { itemGoal } from './item-goals.js'
import { buildAlternatives, planBuild } from './build-plan.js'
import { duelSeats, fightRanks, profileFor, sampleTeams } from './fight-profile.js'
import { sequence, skirmish } from './fight.js'
import { scoreboardMatch } from './lanes.js'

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
  let wins = 0
  let draws = 0
  let totalTeam = 0
  let totalFocus = 0
  for (const { roster, seed, split } of scenarios) {
    const profiles = roster.with(seat, tested)
    let paired = 0
    for (const reverse of [false, true]) {
      const fight = skirmish(profiles, match.fight, seed, undefined, { split, reverse })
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
  const { health, physicalArmor, magicalArmor, attackRate, critChance } = build.total
  const rows = calculate(db, p, build)
  const crit = 1 + Math.min(1, (critChance ?? 0) / 100) * (p.items.includes('imperator') ? 0.8 : 0.5)
  let damage = 0
  for (const target of opponents) {
    const slots = {}
    for (const row of rows) {
      if (!['physical', 'magical', 'true'].includes(row.kind) || !(row.raw > 0)) continue
      const armor = Math.max(0, effectiveArmor(p, build, row.kind, row.slot, target))
      const hits = row.slot === 'basic' ? (trade ? 4 : 1) * attackRate * crit : 1
      slots[row.slot] = Math.max(slots[row.slot] ?? 0, (hits * row.raw * 100) / (100 + armor))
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
  return JSON.stringify([p.crest, p.eternal, p.minors, p.augment, p.items.toSorted()])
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

function pairResults(pairs, rows, winner) {
  return pairs.map(({ items, reason }) => {
    const contains = (p) => items.every((id) => p.items.includes(id))
    const { wins, draws } = rows.find((row) => contains(row.plan.player))
    return { items, reason, wins, draws, trials: screening, selected: contains(winner.player) }
  })
}

export function searchBuild(db, input, seat, plan, onProgress = () => {}) {
  const match = scoreboardMatch(db, { ...input, fight: { ...input.fight, peak: true } })
  const focus = focusGroup(match, seat)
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
  const { pairs, candidates } = pairOptions(db, saved, plan, value)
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

  const rows = ranked()
  const contenders = rows.filter((row) => row.plan !== plan && eligible(row))
  const finalists = contenders.slice(0, 3)
  // Three draft tweaks on the same gear can otherwise crowd every actual
  // item combination out of the fresh trials.
  const introducesPair = ({ plan: candidate }) =>
    pairs.some(
      ({ items }) =>
        items.some((id) => !plan.player.items.includes(id)) &&
        items.every((id) => candidate.player.items.includes(id)),
    )
  if (!finalists.some(introducesPair)) {
    const combo = contenders.find(introducesPair)
    if (combo) finalists[2] = combo
  }
  const fresh = trials(97739, validation)
  const baseline = compare(db, match, seat, focus, fresh, plan)
  let winner = baseline
  onProgress(78)
  for (const [i, contestant] of finalists.entries()) {
    const current = compare(db, match, seat, focus, fresh, contestant.plan)
    if (rank(current, winner) < 0 && improves(current, baseline)) winner = current
    onProgress(84 + 6 * i)
  }
  const scores = ({ team, focus, wins, draws }) => ({ team, focus, wins, draws })
  const sampled = match.players.filter((p) => !p.hero).length
  const filled = match.players.filter(
    (p, i) =>
      i !== seat && (!p.crest || !p.eternal || !p.augment || p.minors.includes('') || p.items.includes('')),
  ).length
  const reasons = winner === baseline ? plan.reasons : explain(db, match, seat, winner.plan)
  const synergies = interactions(db, winner.plan.player)
  onProgress(100)
  return {
    ...winner.plan,
    reasons,
    synergies,
    search: {
      tested: results.size,
      itemSets: new Set(rows.map(({ plan }) => plan.player.items.toSorted().join(','))).size,
      goalFloor: minimum > 0 ? goalFloor : undefined,
      pairTests: pairResults(pairs, rows, winner.plan),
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
