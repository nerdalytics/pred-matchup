import { icon } from './icons.js'
import { lanes, laneSeats } from './lanes.js'
import { conflicts } from './match.js'
import { reorderItems, slotAttributes } from './item-order.js'
import { syncPlanned } from './planned.js'
import { who } from './profile.js'
import { goalDelta } from './shop.js'
import { art, esc, selected, stackDescription } from './ui.js'

export function nextEmpty(items, after = -1) {
  for (let step = 1; step <= items.length; step++) {
    const index = (after + step) % items.length
    if (!items[index]) return index
  }
  return -1
}

export function teamSeat(match, side) {
  if (Math.floor(match.active / 5) === side) return match.active
  if (!side) return 0
  const enemy = match.players.findIndex((p, i) => i >= 5 && p.hero)
  return enemy === -1 ? 5 : enemy
}

// The quick shop has a separate undo stack per player. Purchases, moves
// and confirmations replace their data, so the old references stay valid.
function snapshot(p, slot) {
  return { items: p.items, conditions: p.conditions, planned: p.planned, slot }
}

export function quickMove(db, match, target, from, to) {
  const { seat, slot, session } = target
  const p = match.players[seat]
  const previous = snapshot(p, slot)
  if (!reorderItems(p, from, to)) return false
  session[seat] ??= []
  session[seat].push({ previous, label: `Move ${db.items.get(p.items[to]).name} to slot ${to + 1}` })
  target.slot = to
  return true
}

export function quickRecord(db, match, target) {
  const { seat, slot, session } = target
  const p = match.players[seat]
  if (!p.planned?.[slot]) return false
  const previous = snapshot(p, slot)
  const remaining = { ...p.planned }
  delete remaining[slot]
  syncPlanned(p, remaining)
  session[seat] ??= []
  session[seat].push({ previous, label: `Record ${db.items.get(p.items[slot]).name}` })
  return true
}

export function quickEdit(db, match, target, id, equip) {
  const { seat, slot, session } = target
  const p = match.players[seat]
  const entry = db.items.get(id)
  if (!Number.isInteger(slot) || slot < 0 || slot >= p.items.length || p.items[slot] === id) return false
  if (id !== '' && (!entry || entry.tier === 'crest' || conflicts(db, p, entry, slot))) return false
  session[seat] ??= []
  const history = session[seat]
  const previous = snapshot(p, slot)
  const recent = equip(p, slot, id)
  history.push({ previous, recent, label: recent.label })
  target.slot = id ? nextEmpty(p.items, slot) : slot
  return true
}

export function undoEdit(match, target) {
  const change = target.session[target.seat]?.pop()
  if (!change) return false
  const { items, conditions, slot } = change.previous
  Object.assign(match.players[target.seat], { items, conditions })
  if (change.previous.planned) match.players[target.seat].planned = change.previous.planned
  else delete match.players[target.seat].planned
  target.slot = slot
  return true
}

export function quickStatus(db, m, target) {
  const { seat, slot, session } = target
  const p = m.players[seat]
  const name = db.heroes.get(p.hero)?.name
  const current = db.items.get(p.items[slot])
  const action =
    slot === -1 ? 'Full · Select a slot' : current ? `Replace #${slot + 1}` : `Item ${slot + 1} of 6`
  const undo = session[seat]?.at(-1)
  const slots = p.items
    .map((id, i) => {
      const entry = db.items.get(id)
      const label = `Slot ${i + 1} · ${entry?.name ?? 'Empty'}`
      return `<button data-quick-slot="${i}" ${slotAttributes(p, i)} ${selected(i === slot)} aria-label="${esc(label)}" title="${esc(label)}">
      ${entry ? art(entry) : icon('plus', 18)}</button>`
    })
    .join('')
  const message =
    target.single && slot >= 0 && !current
      ? 'Add one · Back to board'
      : name
        ? `${who(seat)} · ${action}`
        : action
  const undoTitle = undo ? `Undo · ${undo.label}` : ''
  const inventory = `<div class="quick-slots" role="group" aria-label="Inventory">${slots}</div>
    ${current ? `<div class="quick-current"><span>${p.planned?.[slot]?'Proposed':'Replace'} ${esc(current.name)}</span>${p.planned?.[slot]?'<button data-confirm-item>Record</button>':''}<button class="remove" data-value="">Remove</button></div>` : ''}`
  return { message, undoTitle, inventory }
}

export function quickHeader(db, m, target) {
  const { seat } = target
  const name = db.heroes.get(m.players[seat].hero)?.name
  const { message, undoTitle, inventory } = quickStatus(db, m, target)
  const team = (start) =>
    laneSeats(m, start / 5, db)
      .map((n, i) => {
        const player = m.players[n]
        const hero = db.heroes.get(player.hero)
        const label = [who(n), hero?.name, lanes[i]].filter(Boolean).join(' · ')
        return `<button data-quick-seat="${n}" ${selected(n === seat)} aria-label="${esc(label)}" title="${esc(label)}">
      ${hero ? art(hero) : ''}<span>${n === 0 ? 'You' : lanes[i]}</span></button>`
      })
      .join('')
  return `<div class="quick-header ${seat < 5 ? 'allies' : 'enemy'}">
    <div class="quick-titlebar">
      <div aria-live="polite" aria-atomic="true">
        <small>${message}</small>
        <h2 id="dialog-title">${esc(name ?? who(seat))}</h2>
      </div>
      <button data-undo-item aria-label="Undo" title="${esc(undoTitle || 'Undo')}" ${undoTitle ? '' : 'disabled'}>${icon('undo', 18)}Undo</button>
      <button class="quick-done" data-do="close">${icon('check', 16)}Done</button>
    </div>
    <div class="quick-teams">
      <div class="allies" role="group" aria-label="Your team">${team(0)}</div>
      <div class="enemy" role="group" aria-label="Enemy team">${team(5)}</div>
    </div>
    <div class="quick-inventory">${inventory}</div>
  </div>`
}

export function quickTile(entry, goal) {
  const description = stackDescription(entry.id, goal?.label)
  return `<button data-value="${entry.id}" title="${esc(entry.name)}"${description}>${art(entry)}${goalDelta(goal,true)}<span>${esc(entry.name)}</span></button>`
}

// Keep tiles in place as the next slot changes. Only conflict and ownership
// indicators need to change, so the list can retain focus and scroll position.
export function syncTiles(box, db, p, slot) {
  for (const tile of box.querySelectorAll('button[data-value]')) {
    const entry = db.items.get(tile.dataset.value)
    const owned = p.items.includes(entry.id)
    tile.classList.toggle('owned', owned)
    const disabled = slot < 0 || p.items[slot] === entry.id || conflicts(db, p, entry, slot)
    if (tile.disabled !== disabled) tile.disabled = disabled
    const label = entry.name + (owned ? ' · Equipped' : disabled && slot >= 0 ? ' · Unavailable' : '')
    if (tile.getAttribute('aria-label') !== label) tile.setAttribute('aria-label', label)
  }
}
