import { choices, prune } from './loadout.js'
import { timelineFor, scenarioFactors } from './progress-timeline.js'
import { projectItems } from './project-items.js'
import { projectCrest } from './project-crests.js'
import { projectHeroes } from './project-heroes.js'

// A search forecasts disposable combat profiles. Neither the proposal the
// user can apply nor a saved player ever acquires this hypothetical progress.
export function projectBuild(
  db,
  input,
  { saved, minute, role, futureCrest, reference, level = 18, duration },
  factor = 1,
) {
  const p = { ...input, level, role, items: input.items.slice() }
  // From scratch drops inventory locks. Preserve observations whenever a
  // candidate uses the same source, and prune those that no longer apply.
  prune(db, p, { ...reference?.conditions, ...input.conditions, ...saved.conditions })
  const timeline = timelineFor(db, p, saved, minute, factor, duration)
  const rows = new Map()
  const record = (id, value, source) => {
    const previous = rows.get(id)
    rows.set(
      id,
      previous
        ? {
            value: `${previous.value} · ${value}`,
            source: previous.source === source ? source : 'mixed',
          }
        : { value, source },
    )
  }
  projectItems(db, p, timeline, record)
  projectHeroes(db, p, timeline, record)
  projectCrest(db, p, saved, minute, futureCrest?.id, timeline, record)
  return { player: p, rows, slots: timeline.slots, duration: timeline.duration }
}

// One cache per seat and search. All alternatives see the same opportunity
// schedule as their opponents. Repeated trials share only immutable inputs.
export function forecasts(db, match, seat, futureCrest, reference) {
  const saved = match.players[seat]
  const role = seat === 0 ? match.role : saved.role
  const settings = { saved, minute: match.fight.minute, role, futureCrest, reference }
  const cache = new WeakMap()
  return (input, factor = 1) => {
    if (!cache.has(input)) cache.set(input, new Map())
    const scenarios = cache.get(input)
    if (!scenarios.has(factor)) scenarios.set(factor, projectBuild(db, input, settings, factor))
    return scenarios.get(factor)
  }
}

// Include the combat outcome of purchase timing in deduplication. Equivalent
// permutations still share trials (e.g. swapping two non-stacking final items).
export function buildSignature(p, forecast) {
  const effects = scenarioFactors.map((factor) => {
    const { player } = forecast(p, factor)
    return [
      player.crest,
      player.items.toSorted(),
      Object.entries(player.conditions).sort(([a], [b]) => a.localeCompare(b, 'en')),
    ]
  })
  return JSON.stringify([p.crest, p.eternal, p.minors, p.augment, p.items.toSorted(), effects])
}

export function progressionReport(db, p, forecast) {
  const scenarios = scenarioFactors.map((factor) => forecast(p, factor))
  const { minors, augment } = choices(db, p)
  const names = new Map(
    [db.heroes.get(p.hero), db.eternals.get(p.eternal), augment, ...minors]
      .filter(Boolean)
      .map((e) => [e.id, e.name]),
  )
  const ids = new Set([...p.items.filter(Boolean), ...scenarios.flatMap((s) => [...s.rows.keys()])])
  const rows = [...ids].map((id) => {
    const index = p.items.indexOf(id)
    const name = names.get(id) ?? db.items.get(id)?.name ?? id
    const values = scenarios.map(({ rows, slots }) => {
      const row = rows.get(id)
      if (index === -1 || row?.source === 'recorded') return row?.value ?? '—'
      const slot = slots[index]
      const time = slot.start === slot.complete ? 'Buy' : 'Start stacking'
      const label = `${time} at ${Number(slot.start.toFixed(1))}m`
      return row ? `${label} · ${row.value}` : label
    })
    const sources = new Set(scenarios.map((s) => s.rows.get(id)?.source ?? 'estimated'))
    return {
      name: index === -1 ? name : `${index + 1} · ${name}`,
      source: sources.size === 1 ? [...sources][0] : 'mixed',
      values,
    }
  })
  return { duration: scenarios[0].duration, rows }
}
