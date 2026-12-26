import { lanes } from './lanes.js'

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
  for (const slot of items) {
    const item = db.items.get(slot.id)
    if (item && db.recipes[item.id]?.tier === 3) add('item', item.id, item.name, slot, slot.accepted)
  }
  return { side: row.side, hero: row.hero.id, enabled: row.hero.accepted, box: row.hero, fields }
}

export function selection(rows) {
  return rows
    .filter((r) => r.enabled)
    .map(({ side, hero, fields }) => {
      const row = { side, hero, items: [] }
      for (const field of fields) {
        if (!field.selected) continue
        if (field.key === 'item') row.items.push(field.id)
        else row[field.key] = field.id
      }
      return row
    })
}
