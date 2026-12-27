import { effectiveArmor } from './targets.js'
import { calculate } from './scaling.js'
import { buildStats } from './stats.js'
import { suggestItems } from './advice.js'
import { buildAlternatives, planBuild } from './build-plan.js'
import { duelSeats, fightRanks, profileFor, sampleTeams } from './fight-profile.js'
import { sequence, skirmish } from './fight.js'
import { scoreboardMatch } from './lanes.js'

// Fixed work per search. A worker can be terminated at any time without
// touching the user's match. Every variant sees exactly the same opposition.
const screening = 4
const validation = 12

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
  let totalTeam = 0
  let totalFocus = 0
  for (const { roster, seed, split } of scenarios) {
    const profiles = roster.with(seat, tested)
    let paired = 0
    for (const reverse of [false, true]) {
      const team = perspective(
        points(skirmish(profiles, match.fight, seed, undefined, { split, reverse }), 5, 5),
      )
      const selected = perspective(
        points(
          skirmish(profiles, match.fight, seed, focus, { split, reverse }),
          left,
          focus.seats.length - left,
        ),
      )
      totalTeam += team
      totalFocus += selected
      paired += (team + selected) / 4
    }
    pairs.push(paired)
  }
  const n = scenarios.length * 2
  return {
    plan,
    team: totalTeam / n,
    focus: totalFocus / n,
    score: (totalTeam + totalFocus) / (2 * n),
    pairs,
  }
}

function slotPicks(db, match, seat, player, slot) {
  const empty = { ...player, items: player.items.with(slot, '') }
  return suggestItems(db, replace(match, seat, empty), seat)
}

// A different Eternal or purchase can invalidate an earlier synergy explanation.
// Explain the revised item set against what the player would actually have.
function explain(db, match, seat, { player, reasons }) {
  const updated = { ...reasons }
  for (const [slot, id] of player.items.entries()) {
    if (match.players[seat].items[slot]) continue
    const choice = slotPicks(db, match, seat, player, slot).find((p) => p.entry.id === id)
    updated[slot] = choice?.reason ?? db.items.get(id)?.hint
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
    const choices = slotPicks(db, match, seat, player, slot).filter((p) => p.entry.id !== player.items[slot])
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
  const alternatives = [planBuild(db, projected, seat)]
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

function changes(a, b) {
  return a.items.some((id, i) => b.items[i] !== id)
}

function improves(current, base) {
  // Don't select an apparent improvement driven by one lucky seed or a
  // material regression in either engagement.
  return (
    current.score > base.score + 1 &&
    current.team >= base.team - 3 &&
    current.focus >= base.focus - 3 &&
    current.pairs.filter((score, i) => score > base.pairs[i]).length > base.pairs.length / 2
  )
}

export function searchBuild(db, input, seat, plan, onProgress = () => {}) {
  const match = scoreboardMatch(db, { ...input, fight: { ...input.fight, peak: true } })
  const focus = focusGroup(match, seat)
  onProgress(0)
  const { projected, trials } = opponents(db, match, seat, plan.player)
  const scouts = trials(11731, screening)
  const results = new Map()
  const probe = (candidate) => {
    const key = signature(candidate)
    if (!results.has(key)) results.set(key, compare(db, match, seat, focus, scouts, candidate))
  }
  const options = [
    plan,
    ...buildChallenges(db, projected, seat, plan),
    ...itemOptions(db, match, seat, plan),
    ...choices(db, match, seat, plan),
  ].slice(0, 15)
  for (const [i, option] of options.entries()) {
    probe(option)
    onProgress(Math.round(5 + (50 * (i + 1)) / options.length))
  }
  const ranked = () => [...results.values()].sort((a, b) => b.score - a.score)
  const bestItem = ranked().find((p) => changes(p.plan.player, plan.player))?.plan
  if (bestItem) {
    // Re-evaluate the other slots and draft options with the new item
    // present. Do not combine independent mutations blindly.
    const extra = itemOptions(db, match, seat, bestItem).filter(
      (candidate) => !results.has(signature(candidate)),
    )
    const other = choices(db, match, seat, bestItem)
    for (const option of [...extra.slice(0, 1), ...other.slice(0, 2)]) probe(option)
  }
  onProgress(65)
  const fresh = trials(97739, validation)
  const finalists = ranked()
    .filter((row) => row.plan !== plan)
    .slice(0, 2)
  const baseline = compare(db, match, seat, focus, fresh, plan)
  let winner = baseline
  onProgress(78)
  for (const [i, contestant] of finalists.entries()) {
    const current = compare(db, match, seat, focus, fresh, contestant.plan)
    if (current.score > winner.score && improves(current, baseline)) winner = current
    onProgress(88 + 10 * i)
  }
  const scores = (row) => ({ team: row.team, focus: row.focus })
  const sampled = match.players.filter((p) => !p.hero).length
  const filled = match.players.filter(
    (p, i) =>
      i !== seat && (!p.crest || !p.eternal || !p.augment || p.minors.includes('') || p.items.includes('')),
  ).length
  const reasons = winner === baseline ? plan.reasons : explain(db, match, seat, winner.plan)
  onProgress(100)
  return {
    ...winner.plan,
    reasons,
    search: {
      tested: results.size,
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
