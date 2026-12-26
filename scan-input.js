import { lanes } from './lanes.js'
import { conflicts } from './match.js'
import { availableLane, canEvolve, purchaseTier } from './scan-match.js'

// Use the fixed row order only when one complete team establishes the grid.
// Align partial opponents by height so a missing row never shifts later roles.
export function scanLanes(rows) {
  const anchors = [0, 1].map((side) =>
    rows
      .filter((r) => r.side === side)
      .map((r) => r.slots[0])
      .toSorted((a, b) => a.y - b.y),
  )
  const reference = anchors.find(
    (team) =>
      team.length === lanes.length &&
      team.every((r, i) => {
        if (!i) return true
        const gap = (r.y - team[i - 1].y) / r.h
        return gap > 1.8 && gap < 3.65
      }),
  )
  return rows.map(({ slots }) => {
    if (!reference) return ''
    const crest = slots[0]
    const row = reference.findIndex((r) => Math.abs(r.y - crest.y) < r.h * 0.95)
    return lanes[row] ?? ''
  })
}

// Green highlighting runs along the bottom of the player's scoreboard row.
// Count columns, not pixels, so a small green item cannot claim the seat.
export function highlighted(canvas, row) {
  if (row.side) return false
  const start = row.slots[0],
    end = row.slots.at(-1)
  const width = Math.round(end.x - start.x)
  const height = Math.round(start.h * 0.45)
  const image = canvas
    .getContext('2d')
    .getImageData(Math.round(start.x), Math.round(start.y + start.h * 0.48), width, height)
  let hits = 0
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = 4 * (y * width + x)
      const g = image.data[i + 1]
      if (g > 140 && g - image.data[i] > 66 && g - image.data[i + 2] > 46) {
        hits++
        break
      }
    }
  }
  return hits > width * 0.55
}

// Keep unsure matches off until the player taps the candidate. A recognized
// component never contributes a Tier 3 alternative to the review.
export function scanOptions(db, row, lane, level) {
  const fields = []
  const add = (key, id, label, box, selected = true) => fields.push({ key, id, label, box, selected })
  if (lane) add('lane', lane, lane)
  if (level) add('level', level, `Lv. ${level}`)
  const [crest, ...items] = row.slots
  const entry = db.items.get(crest.id)
  if (entry?.tier === 'crest') add('crest', entry.id, entry.name, crest, crest.accepted)
  const eternal = db.eternals.get(row.eternal.id)
  if (eternal) add('eternal', eternal.id, eternal.name, row.eternal, row.eternal.accepted)
  const found = { hero: row.hero.id, items: [] }
  let inventoryComplete = row.inventoryComplete === true && items.length === 6
  for (const [index, slot] of items.entries()) {
    if (slot.empty) continue
    const item = db.items.get(slot.id)
    const tier = purchaseTier(db, slot.id)
    // Unknown slots or duplicate finished items cannot establish a sale.
    if (!tier || conflicts(db, found, item)) {
      inventoryComplete = false
      continue
    }
    if (!slot.accepted) inventoryComplete = false
    if (tier === 3) {
      fields.push({
        key: 'item',
        id: item.id,
        label: item.name,
        box: slot,
        selected: slot.accepted,
        slot: index + 1,
      })
      found.items.push(item.id)
    }
  }
  return {
    side: row.side,
    hero: row.hero.id,
    enabled: row.hero.accepted,
    box: row.hero,
    fields,
    inventoryComplete,
  }
}

// Compare the entire observation before a review checkbox can hide a value.
// The scoreboard can reorder purchases or interleave them with components.
function purchases(db, p, observed, complete) {
  const absent = p.items.filter((id) => purchaseTier(db, id) === 3 && !observed.some((f) => f.id === id))
  const incoming = observed.filter((f) => !p.items.includes(f.id))
  // Seeing the base of an equipped evolution can indicate an older photo.
  if (absent.some((id) => incoming.some((f) => db.items.get(id).evolvesFrom === f.id))) complete = false
  const retained = { ...p, items: p.items.filter((id) => !absent.includes(id)) }
  const held =
    absent.length > 0 && (!complete || incoming.some((f) => conflicts(db, retained, db.items.get(f.id))))
  const missing = held ? [] : absent
  const changes = []
  const additions = []
  function exchange(field, i) {
    const [from] = missing.splice(i, 1)
    const label = `${db.items.get(from).name} → ${field.label}`
    changes.push({ ...field, from, label })
  }
  // Pair mutually exclusive purchases first, e.g. one cursed item for another.
  for (const field of incoming) {
    const item = db.items.get(field.id)
    if (!conflicts(db, p, item)) additions.push(field)
    else {
      const i = missing.findIndex((id) => !conflicts(db, p, item, p.items.indexOf(id)))
      if (i !== -1) exchange(field, i)
    }
  }
  for (const field of additions) {
    if (missing.length) exchange(field, 0)
    else if (p.items.includes('')) changes.push({ ...field, label: `+ ${field.label}` })
  }
  for (const from of missing)
    changes.push({ key: 'item', id: '', from, label: `Sold ${db.items.get(from).name}`, selected: true })
  return { changes, held }
}

// Only the hero and side are stable across photos. Never match by row number
// or use a missing row as an instruction to clear a player.
export function reviewChanges(db, match, observations) {
  const rows = []
  let held = 0
  const ambiguous = new Set()
  for (const [index, row] of observations.entries()) {
    if (!db.heroes.has(row.hero)) continue
    if (
      observations.some(
        (r, i) => i !== index && r.hero === row.hero && (r.side === row.side || match.mode === 'Ranked'),
      )
    ) {
      ambiguous.add(`${row.side}:${row.hero}`)
      continue
    }
    const seat = match.players.findIndex((p, i) => p.hero === row.hero && Math.floor(i / 5) === row.side)
    if (seat < 0) {
      rows.push(row)
      continue
    }
    const p = match.players[seat]
    const fields = []
    let complete = row.inventoryComplete
    for (const f of row.fields) {
      if (f.key === 'lane' && seat !== 0 && !p.role && availableLane(match, seat, f.id)) fields.push(f)
      if (f.key === 'level') {
        if (f.id > p.level) fields.push({ ...f, label: `Lv. ${p.level} → ${f.id}` })
        if (f.id < p.level) complete = false
      }
      if (f.key === 'eternal' && !p.eternal) fields.push(f)
      if (f.key === 'crest' && canEvolve(db, p.crest, f.id)) {
        const label = p.crest ? `${db.items.get(p.crest).name} → ${f.label}` : f.label
        fields.push({ ...f, label })
      }
    }
    const diff = purchases(
      db,
      p,
      row.fields.filter((f) => f.key === 'item'),
      complete,
    )
    if (diff.held) held++
    fields.push(...diff.changes)
    if (fields.length) rows.push({ ...row, fields })
  }
  return { rows, held, ambiguous: ambiguous.size }
}

export function selection(rows) {
  return rows
    .filter((r) => r.enabled)
    .map(({ side, hero, fields }) => {
      const row = { side, hero, items: [] }
      for (const field of fields) {
        if (!field.selected) continue
        if (field.from) {
          row.trades ??= []
          row.trades.push({ from: field.from, to: field.id })
        } else if (field.key === 'item') row.items.push(field.id)
        else row[field.key] = field.id
      }
      return row
    })
}
