import { choices } from './loadout.js'
import { scenarioFactors } from './progress-timeline.js'
import { projectBuild as project } from './progression-rules.js'
import { progressionText } from './progression-text.js'

export function projectBuild(db, input, options, factor) {
  const rows = new Map()
  const record = (p, id, detail, source) => {
    const value = progressionText(db, p, id, detail)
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
  return { ...project(db, input, options, factor, record), rows }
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
