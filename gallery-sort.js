import { coverageFor, coverageLabels } from './coverage-view.js'
import { abilities, format, stats } from './stats-view.js'

const slots = ['passive', 'basic', 'primary', 'secondary', 'alternative', 'ultimate']
const reviewed = new Set(['augment', 'eternal', 'minor', 'crest', 'item'])
const gold = new Set(['cost', 'fee', 'first', 'largest'])
const byName = new Intl.Collator('en').compare

export function sortOptions(rows) {
  const options = { name: 'Name' }
  const kind = rows[0]?.kind
  const oneKind = rows.every((row) => row.kind === kind)
  if (oneKind && rows.some((row) => Number.isFinite(row.entry.cost))) options.cost = 'Price'
  if (oneKind && rows.some((row) => row.components?.length && Number.isFinite(row.fee)))
    options.fee = 'Finish fee'
  if (oneKind && rows.some((row) => row.purchase)) {
    options.first = 'Cheapest start · Tier 3'
    options.largest = 'Largest payment · Tier 3'
  }
  if (oneKind && kind === 'ability') {
    options.slot = 'Ability slot'
    if (rows.some((row) => Number.isFinite(row.combat?.cooldown?.[0]))) options.cooldown = 'Cooldown · Rank 1'
  }
  if (oneKind && kind === 'minor') options.blessingRow = 'Blessing row'
  if (oneKind && reviewed.has(kind)) options.coverage = 'Fight model'
  if (rows.some((row) => row.note) && rows.some((row) => !row.note)) options.stacking = 'Stacking'
  // Combining a hero's base value and a gear bonus in one sort is misleading.
  if (oneKind && ['item', 'crest', 'hero'].includes(kind)) {
    const keys = new Set()
    for (const row of rows) {
      const pairs = row.stats ?? Object.entries(row.heroStats?.base ?? {})
      for (const [key, number] of pairs) if (Number.isFinite(number)) keys.add(key)
    }
    for (const [key, label] of Object.entries(stats))
      if (keys.has(key)) options[key] = kind === 'hero' ? `${label} · Lv 1` : label
  }
  return options
}

export function ascendingSort(key) {
  return gold.has(key) || ['name', 'slot', 'cooldown', 'blessingRow', 'coverage'].includes(key)
}

function attribute(row, key) {
  if (key === 'name') return row.entry.name
  if (key === 'stacking') return row.note ? 1 : 0
  if (key === 'coverage')
    return row.utility ? undefined : coverageLabels[coverageFor(row.kind, row.entry).status]
  if (key === 'cost') return row.entry.cost
  if (key === 'fee') return row.components?.length ? row.fee : undefined
  if (key === 'first' || key === 'largest') return row.purchase?.[key]
  if (key === 'slot') return row.slot && slots.indexOf(row.slot)
  if (key === 'cooldown') return row.combat?.cooldown?.[0]
  if (key === 'blessingRow') return row.blessingRow
  if (Object.hasOwn(stats, key)) return row.heroStats?.base[key] ?? row.stats?.find(([k]) => k === key)?.[1]
}

export function sortValue(row, key) {
  if (key === 'name') return ''
  const value = attribute(row, key)
  if (value == null) return ''
  if (gold.has(key)) return `${value.toLocaleString('en')}g`
  if (key === 'cooldown') return `${value}s`
  if (key === 'slot') return abilities[row.slot]
  if (key === 'blessingRow') return `Row ${value}`
  if (key === 'stacking') return value ? 'Stacks' : ''
  if (key === 'coverage') return value
  return format(key, value)
}

export function sortIcons(rows, key = 'name', reverse = false) {
  const direction = ascendingSort(key) !== reverse ? 1 : -1
  const ranked = rows.map((row) => ({ row, value: attribute(row, key) }))
  ranked.sort(({ row: a, value: left }, { row: b, value: right }) => {
    // Unknowns and absent stats go last in either direction. A known zero counts.
    if ((left == null) !== (right == null)) return left == null ? 1 : -1
    if (left !== right) {
      const diff = typeof left === 'string' ? byName(left, right) : left - right
      if (diff) return direction * diff
    }
    return byName(a.entry.name, b.entry.name)
  })
  return ranked.map(({ row }) => row)
}
