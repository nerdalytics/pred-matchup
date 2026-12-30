import { replayFights } from './build-fight-cache.js'
import { finalistPlans } from './build-finalists.js'
import { goalLabels as rankingLabels } from './ranking-labels.js'
import { openRankings } from './published-rankings.js'
import { deferManta, isGrowthItem, purchaseOrder, staleMantaSlot } from './item-growth.js'
import { buildSignature, forecasts, progressionReport } from './build-progression.js'
import { endMinute, scenarioFactors } from './progress-timeline.js'
import { candidateRotation } from './rotation-estimate.js'
import { buildStats } from './stats.js'
import { cores, patch } from './community-cores.js'
import { isCandidate, suggestItems } from './advice.js'
import { extendPairs, interactions, pairOptions } from './build-combinations.js'
import { itemGoal } from './item-goals.js'
import { planBuild } from './build-plan.js'
import { loadoutCounts, loadoutFields, refineLoadouts } from './build-loadouts.js'
import { castWeight, duelSeats, fightRanks, profileFor, sampleTeams } from './fight-profile.js'
import { gearMeans, sequence } from './fight.js'
import { combatMatch, scoreboardMatch } from './lanes.js'

// Fixed work per search. A worker can be terminated at any time without
// touching the user's match. Every variant sees exactly the same opposition.
const [slow, typical, fast] = scenarioFactors
const screening = scenarioFactors
const validation = [slow, typical, fast, typical, typical, fast, typical, slow]
const goalFloor = 0.8

function focusGroup(match, seat) {
  const { group, ...fight } = match.fight
  if (group?.seats.includes(seat)) return group
  if (seat < 5) fight.ally = -1
  else fight.enemy = -1
  return { seats: duelSeats({ ...match, active: seat, fight }), plans: {} }
}

// The historical profile key 'tank' means Anti-tank in shared match links.
const rankingGoals = {
  burst: ['burst'],
  sustain: ['sustain'],
  tank: ['anti-tank'],
  frontline: ['tank', 'tank-mixed'],
  defend: ['tank'],
  support: ['support'],
}

export async function rankingFinalists(db, input, seat, goal, balance, open = openRankings) {
  const match = scoreboardMatch(db, input)
  const hero = match.players[seat].hero
  const targets = new Set()
  for (const i of focusGroup(match, seat).seats) {
    const opponent = match.players[i].hero
    if (seat < 5 !== i < 5 && opponent && hero !== opponent) targets.add(opponent)
  }
  const timer = new AbortController()
  const timeout = setTimeout(() => timer.abort(), 5000)
  try {
    const published = await open(db, balance, timer.signal)
    if (!published) return []
    const requests = (rankingGoals[goal] ?? ['overall']).map((id) => [id, ''])
    for (const id of targets) requests.push(['opponent', id])
    const reports = await Promise.allSettled(
      requests.map(([id, opponent]) => published.load(id, opponent, timer.signal)),
    )
    return reports.flatMap((report) =>
      report.status === 'fulfilled' ? report.value.rows.filter((row) => row.player.hero === hero) : [],
    )
  } catch {
    // An offline, unpublished or incompatible index only removes extra candidates.
    return []
  } finally {
    clearTimeout(timeout)
  }
}

function replace(match, seat, player) {
  return { ...match, players: match.players.with(seat, player) }
}

// Evaluate at level 18, retaining all reported purchases and draft choices.
// Plan known heroes against the same visible information as the control.
// An unknown hero receives a new profile for each matched pair.
function opponents(db, match, seat, control, fight) {
  const visible = replace({ ...match, players: match.players.map((p) => ({ ...p, level: 18 })) }, seat, {
    ...control,
    level: 18,
  })
  function prepare(context, i) {
    const plan = planBuild(db, context, i)
    const project = forecasts(db, context, i, plan.futureCrest)
    const projected = new Map()
    return {
      typical: project(plan.player).player,
      profile(factor) {
        if (!projected.has(factor)) {
          const { player } = project(plan.player, factor)
          projected.set(factor, profileFor(db, player, fight.objectives, i, fight.minute))
        }
        return projected.get(factor)
      },
    }
  }
  const fixed = visible.players.map((p, i) => (i !== seat && p.hero ? prepare(visible, i) : undefined))
  const projected = { ...match, players: match.players.map((p, i) => fixed[i]?.typical ?? p) }
  const trials = (seed, paces) => {
    const rng = sequence(seed)
    // Each pair shares both the roster and pace. Validation gives each
    // extreme two pairs (one split and one grouped) and typical play four.
    return paces.map((factor, index) => {
      const players = sampleTeams(db, match, rng)
      const context = replace({ ...match, players }, seat, { ...control, level: 18 })
      const roster = players.map((_, i) => {
        if (i === seat) return undefined
        return (fixed[i] ?? prepare(context, i)).profile(factor)
      })
      return { roster, factor, seed: Math.floor(rng() * 4294967296), split: index % 2 === 1 }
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

function compare(db, fightSettings, seat, focus, scenarios, plan, forecast, skirmish) {
  const tested = new Map()
  const left = focus.seats.filter((i) => i < 5).length
  const perspective = (n) => (seat < 5 ? n : 100 - n)
  const pairs = []
  const gear = []
  let wins = 0
  let draws = 0
  let totalTeam = 0
  let totalFocus = 0
  for (const { roster, seed, split, factor } of scenarios) {
    if (!tested.has(factor)) {
      const { player } = forecast(plan.player, factor)
      tested.set(factor, profileFor(db, player, fightSettings.objectives, seat, fightSettings.minute))
    }
    const profiles = roster.with(seat, tested.get(factor))
    let paired = 0
    for (const reverse of [false, true]) {
      const fight = skirmish(profiles, fightSettings, seed, undefined, { split, reverse, track: seat })
      gear.push(fight.gear)
      const team = perspective(points(fight, 5, 5))
      if (fight.score === 0.5) draws++
      else if (fight.score === Number(seat < 5)) wins++
      const selected = perspective(
        points(
          skirmish(profiles, fightSettings, seed, focus, { split, reverse }),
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
  return suggestItems(db, replace(match, seat, empty), seat, goal, match.players[seat])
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

// Check spell ratios, not damage colors or a class label. Ordinary basic
// attacks alone would make nearly every mage look like a hybrid.
function hybridPowers(db, player) {
  const a = profileFor(db, { ...player, level: 18 })
  const inputs = new Set()
  for (const spell of a.spells) {
    for (const row of spell.rows) {
      if (!(row.damage || row.kind === 'true') || !castWeight(a, row)) continue
      for (const term of row.terms) if (term.rate > 0) inputs.add(term.field)
    }
  }
  return inputs.has('magicalPower') && (inputs.has('power') || inputs.has('bonusPower'))
    ? ['physicalPower', 'magicalPower']
    : []
}

// Probe every unlocked slot once. Prefer distinct challengers so that a
// single high-ranked sword doesn't consume all six experiments. Re-rank
// against the other five items to retain conflicts and passive exclusions.
export function itemOptions(db, match, seat, plan) {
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
  if (!pools.length) return options
  let missing = hybridPowers(db, player)
  // With only one or two empty slots compare several purchases per slot.
  while (options.length < 6) {
    const start = options.length
    for (const { slot, choices } of pools) {
      // Use the last probes for an overlooked power if needed, within the
      // same six-swap budget. All candidates still compete in paired fights.
      const fresh = (p) => !seen.has(p.entry.id)
      const hybrid =
        options.length + missing.length >= 6 &&
        choices.find((p) => fresh(p) && missing.some((key) => db.itemStats[p.entry.id]?.[key] > 0))
      const choice = hybrid || choices.find(fresh)
      if (!choice) continue
      seen.add(choice.entry.id)
      missing = missing.filter((key) => !(db.itemStats[choice.entry.id]?.[key] > 0))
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
      for (const { entry } of suggestItems(db, match, seat, undefined, saved)) {
        const candidate = { ...player, items: player.items.with(slot, entry.id) }
        const value = candidateRotation(db, candidate, opponents, trade)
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

// Give a second stacking purchase the first window. If there is only
// one, compare an early purchase with a late one. Leave locked slots alone.
export function alternateOrder(saved, plan) {
  const { player } = plan
  const open = player.items.flatMap((id, i) => (id && !saved.items[i] ? [i] : []))
  const stacking = open.filter((i) => isGrowthItem(player.items[i]))
  if (open.length < 2 || !stacking.length) return
  const a = open[0]
  const b = stacking.find((i) => i !== a) ?? open.at(-1)
  const items = player.items.with(a, player.items[b]).with(b, player.items[a])
  const reasons = { ...plan.reasons, [a]: plan.reasons[b], [b]: plan.reasons[a] }
  return { ...plan, player: { ...player, items }, reasons }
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
function goalValue(db, match, seat, goal, forecast) {
  const meter = itemGoal(db, match, seat, goal)
  if (!meter) return
  const values = new WeakMap()
  return (player) => {
    if (!values.has(player)) values.set(player, meter.value(forecast(player).player))
    return values.get(player)
  }
}

// These are challengers, with no popularity or win-rate bonus. Fill the
// unreported purchases with the selected profile, never a union of slot stats.
export function communityPlans(db, match, seat, plan) {
  const saved = match.players[seat]
  const plans = []
  const role = seat === 0 ? match.role : scoreboardMatch(db, match).players[seat].role
  const deferred = !saved.items.includes('manta-scythe') && deferManta(db, saved, role)
  const observed = cores[saved.hero] ?? []
  for (const core of observed) {
    if (deferred && core.items.includes('manta-scythe')) continue
    const player = { ...plan.player, items: saved.items.slice() }
    for (const id of core.items) {
      if (player.items.includes(id)) continue
      const slot = player.items.indexOf('')
      if (slot < 0 || !isCandidate(db, player, db.items.get(id))) break
      player.items[slot] = id
    }
    if (!core.items.every((id) => player.items.includes(id))) continue
    const built = planBuild(db, replace(match, seat, player), seat, plan.goal, saved)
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
  // Keep the strongest alternative on each draft axis visible even when
  // several item sets with the same draft lead the screen.
  for (const read of Object.values(loadoutFields)) {
    const other = contenders.find(({ plan }) => read(plan) !== read(initial.plan))
    if (other) finalists.add(other)
  }
  for (const row of benchmarks) finalists.add(row)
  return [...finalists]
}

export function searchBuild(
  db,
  input,
  seat,
  plan,
  onProgress = () => {},
  reference,
  { rows: published = [], history } = {},
) {
  const { fight: runFight, counts } = replayFights(seat, history)
  const match = combatMatch(db, { ...input, fight: { ...input.fight, peak: true } })
  const focus = focusGroup(scoreboardMatch(db, input), seat)
  const saved = match.players[seat]
  onProgress(0)
  const fight = { ...match.fight, minute: endMinute(match.fight.minute) }
  const known = reference?.hero === saved.hero ? reference : undefined
  const project = forecasts(db, match, seat, plan.futureCrest, known)
  // From scratch, the entered build still has an observed inventory and
  // may have a different crest path from the alternative shopping lists.
  let enteredPlan, fromInventory
  // Do not call a revised suggestion "Current gear" after a role change.
  if (
    known?.items?.length === 6 &&
    known.items.every(Boolean) &&
    !saved.items.some(Boolean) &&
    staleMantaSlot(db, known, saved.role) < 0
  ) {
    const entered = replace(match, seat, { ...known, role: saved.role })
    enteredPlan = planBuild(db, entered, seat, plan.goal)
    fromInventory = forecasts(db, entered, seat, enteredPlan.futureCrest)
  }
  // A recorded starter or intermediate crest stays equipped. Project each
  // possible final on its own path without putting it into the saved build.
  const paths = new WeakMap()
  const forecast = (p, factor) =>
    (p === enteredPlan?.player ? fromInventory : (paths.get(p) ?? project))(p, factor)
  const keys = new WeakMap()
  const signature = ({ player, futureCrest }) => {
    if (futureCrest && futureCrest.id !== plan.futureCrest?.id && !paths.has(player))
      paths.set(player, forecasts(db, match, seat, futureCrest, known))
    if (!keys.has(player)) keys.set(player, buildSignature(player, forecast))
    return keys.get(player)
  }
  const { projected, trials } = opponents(db, match, seat, plan.player, fight)
  const scouts = trials(11731, screening)
  onProgress(10)
  const value = goalValue(db, { ...projected, fight }, seat, plan.goal, forecast)
  const minimum = value && goalFloor * value(plan.player)
  const eligible = (row) => !(minimum > 0) || value(row.plan.player) >= minimum
  const results = new Map()
  const probe = (inputPlan, keepGrowth = false) => {
    // A user's original build is the control. Preserve the entire entered
    // order even when cheaper first buys are available in the same six.
    const candidate =
      inputPlan === plan || inputPlan === enteredPlan
        ? inputPlan
        : purchaseOrder(db, match, seat, inputPlan, keepGrowth)
    const key = signature(candidate)
    if (!results.has(key))
      results.set(key, compare(db, fight, seat, focus, scouts, candidate, forecast, runFight))
    return results.get(key)
  }
  const { pairs, candidates } = pairOptions(db, saved, plan, value, projected, seat)
  const options = [
    plan,
    ...candidates,
    ...buildChallenges(db, projected, seat, plan),
    ...itemOptions(db, match, seat, plan),
  ]
  for (const [i, option] of options.entries()) {
    probe(option)
    onProgress(Math.round(15 + (25 * (i + 1)) / options.length))
  }

  // Let observed cores compete for refinement on the same terms as the
  // other inventories. Retain the original benchmarks for validation.
  const benchmarks = new Map()
  for (const candidate of communityPlans(db, projected, seat, plan)) {
    benchmarks.set(probe(candidate), { community: candidate.community })
  }
  // Source labels belong to exact adapted finalists, never to mutations
  // produced by the live search. Duplicate builds share their trials.
  const sources = new Map()
  for (const { tournament, ...candidate } of finalistPlans(db, projected, seat, plan, published)) {
    const row = probe(candidate, true)
    if (!sources.has(row)) sources.set(row, { ...tournament, label: rankingLabels[tournament.goal] })
  }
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
    onProgress(42 + i * 3)
  }

  // Use the best eligible gear after extensions as the common control.
  // Include a community challenger even if it missed the first cut.
  const sorted = ranked()
  const top = sorted.find(eligible)
  const core = sorted.find((row) => benchmarks.has(row))
  const gear = [...new Set([top, ...leaders, core].filter(Boolean).map((row) => row.plan))]
  onProgress(50)
  refineLoadouts(db, projected, seat, gear, probe, rank, (fraction) =>
    onProgress(50 + Math.round(15 * fraction)),
  )
  onProgress(65)

  // Compare entered gear from scratch without disturbing the current match.
  // Never bring it into a search that must keep individual recorded picks.
  const reorder = alternateOrder(saved, plan)
  if (reorder) {
    const before = results.size
    const row = probe(reorder, true)
    if (results.size > before) benchmarks.set(row, {})
  }
  for (const { plan: lead } of leaders.slice(0, 2)) {
    const other = alternateOrder(saved, lead)
    if (other) probe(other, true)
  }
  if (enteredPlan) {
    const row = probe(enteredPlan)
    // The same set may already be in the search under a different purchase
    // order. Share its trials, but show the recorded plan in Current gear.
    benchmarks.set(row, { ...benchmarks.get(row), reference: enteredPlan })
  }
  for (const [row, tournament] of sources) benchmarks.set(row, { ...benchmarks.get(row), tournament })
  const rows = ranked()
  const finalists = shortlist(rows, results.get(signature(plan)), pairs, benchmarks.keys(), eligible)
  const fresh = trials(97739, validation)
  const compared = finalists.map((row, i) => {
    const current = compare(db, fight, seat, focus, fresh, row.plan, forecast, runFight)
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
    const displayed = row.reference ?? row.plan
    const { player } = displayed
    const reasons = { ...row.plan.reasons, ...displayed.reasons }
    if (row !== baseline || row.reference) {
      // Only the recommendation needs the expensive slot-by-slot analysis.
      // Avoid stale explanations on previews that replaced a synergy partner.
      if (row === winner) Object.assign(reasons, explain(db, match, seat, displayed))
      else for (const [i, id] of player.items.entries()) reasons[i] = db.items.get(id)?.hint
    }
    return {
      player,
      reasons,
      futureCrest: displayed.futureCrest,
      progression: progressionReport(db, player, forecast),
      synergies: interactions(db, player),
      gear: row.gear,
      ...scores(row),
      eligible: row.eligible,
      initial: row === baseline,
      recommended: row === winner,
      reference: !!row.reference,
      community: row.community,
      tournament: row.tournament,
      pairs: pairs.filter((pair) => contains(row, pair)).map(({ items, reason }) => ({ items, reason })),
    }
  })
  const recommended = comparisons.find((row) => row.recommended)
  onProgress(100)
  return {
    ...(winner.reference ?? winner.plan),
    reasons: recommended.reasons,
    synergies: recommended.synergies,
    search: {
      tested: results.size,
      tournament: sources.size,
      fights: counts,
      loadouts: loadoutCounts(rows),
      itemSets: new Set(rows.map(({ plan }) => plan.player.items.toSorted().join(','))).size,
      goalFloor: minimum > 0 ? goalFloor : undefined,
      comparisons,
      trials: validation.length * 2,
      changed: winner !== baseline,
      original: winner === baseline ? undefined : (baseline.reference ?? baseline.plan).player,
      before: scores(baseline),
      after: scores(winner),
      focusSeats: [...focus.seats],
      sampled,
      filled,
    },
  }
}
