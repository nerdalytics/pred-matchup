import {defaultLayout, isLayout} from './controls.js'
import {syncPlanned} from './planned.js'
import {catalog, conflicts, fightSettings as defaults, player, roles, simulationMatch} from './match-rules.js'
import {pickOrder} from './ranked.js'
import {restoreShops} from './shop.js'
import {changeChoice,prune} from './loadout.js'
import {maxLevel} from './stats.js'

export {catalog, conflicts, player, roles}
export const modes = ['Ranked', 'Standard', 'Other']
export const teamName = ['Your team', 'Enemy team']

// A potion has its own slot. A stored purchase can be inactive after a lane swap.
export const potionChoices = {
  refillable: 'Refillable ×2',
  'refillable-1': 'Refillable ×1',
  divine: 'Divine ×2',
  'divine-1': 'Divine ×1',
  none: 'No charges',
}

export function owner(m, seat) {
  return seat === 'trial' ? m.trial : m.players[seat]
}

export function selectedSeat(m) {
  return m.view === 'Heroes' && (m.trying || !m.players[m.active].hero) ? 'trial' : m.active
}

// The panel state only matters when editing a live or restored match.
export function fightSettings(input) {
  return {...defaults(input), expanded:input?.expanded===true}
}

export function newMatch() {
  return {
    ...simulationMatch('Carry'),
    mode: 'Ranked', explain:true, layout:defaultLayout, shops: {}, firstPick:'', pickOrder:pickOrder(), view: 'Draft', active: 0,
    trial: player('murdock'), trying: false, draftSeat: 0,
  }
}

// A slot is a seat, never a guess about a player's lane.
export function blocked(match, id, seat, banning = false) {
  if (match.mode === 'Ranked' && match.bans.some((ban, i) => ban === id && (!banning || i !== seat))) return 'Banned'
  const idx = match.players.findIndex(({hero}, i) =>
    hero === id && (banning || (i !== seat && (match.mode === 'Ranked' || Math.floor(i / 5) === Math.floor(seat / 5)))))
  if (idx >= 0) return idx < 5 ? 'Ally pick' : 'Enemy pick'
  return ''
}

export function mirrors(match) {
  const ours = new Set(match.players.slice(0, 5).map(p => p.hero).filter(Boolean))
  return match.players.slice(5).filter(p => ours.has(p.hero)).map(p => p.hero)
}

// Restore only known catalogue IDs. Partial data from older patches is safe to drop.
export function restore(db, data) {
  const m = newMatch()
  if (!data || typeof data !== 'object') return m
  m.fight=fightSettings(data.fight)
  m.explain=data.explain!==false
  if (isLayout(data.layout)) m.layout=data.layout
  if (typeof data.showAll==='boolean') m.showAll=data.showAll
  if (['us','them'].includes(data.firstPick)) m.firstPick=data.firstPick
  m.pickOrder = pickOrder(data.pickOrder)
  m.shops = restoreShops(db, data.shops, modes)
  if (modes.includes(data.mode)) m.mode = data.mode
  if (roles.includes(data.role)) m.role = data.role
  if (['In game','Heroes'].includes(data.view)) m.view = data.view
  m.trying = data.trying === true
  if (Number.isInteger(data.active) && m.players[data.active]) m.active = data.active
  if (Number.isInteger(data.draftSeat) && m.players[data.draftSeat]) m.draftSeat=data.draftSeat
  for (const i of [...m.players.keys(), 'trial']) {
    const p = owner(m, i)
    const raw = i === 'trial' ? data.trial : data.players?.[i]
    if (!raw) continue
    if (roles.includes(raw.role)) p.role=raw.role
    if (typeof raw.potion==='string' && Object.hasOwn(potionChoices,raw.potion)) p.potion=raw.potion
    if (db.heroes.has(raw.hero) && (i === 'trial' || !blocked(m, raw.hero, i))) p.hero = raw.hero
    if (Number.isInteger(raw.level) && raw.level >= 1 && raw.level <= maxLevel) p.level = raw.level
    for (const key of ['hp','targetHp','targetMax']) {
      const limit = key === 'targetMax' ? 100000 : 100
      if (Number.isInteger(raw[key]) && raw[key] >= 1 && raw[key] <= limit) p[key] = raw[key]
    }
    for (const slot of ['primary','secondary','alternative','ultimate']) {
      const rank = raw.ranks?.[slot]
      if (Number.isInteger(rank) && rank >= 1 && rank <= 6) p.ranks[slot] = rank
    }
    if (db.eternals.has(raw.eternal)) p.eternal = raw.eternal
    if (raw.opponent === 'manual' || (db.heroes.has(raw.opponent) && typeof raw.opponent==='string')) p.opponent=raw.opponent
    p.peak = raw.peak === true
    changeChoice(db,p,'first',raw.minors?.[0] ?? '')
    changeChoice(db,p,'second',raw.minors?.[1] ?? '')
    changeChoice(db,p,'augment',raw.augment ?? '')
    if (db.items.get(raw.crest)?.tier === 'crest') p.crest = raw.crest
    for (const j of p.items.keys()) {
      const item = db.items.get(raw.items?.[j])
      if (item && item.tier !== 'crest' && !conflicts(db, p, item)) p.items[j] = item.id
    }
    syncPlanned(p,raw.planned)
    prune(db,p,raw.conditions)
  }
  if (m.mode === 'Ranked') {
    for (const i of m.bans.keys()) {
      const id = data.bans?.[i]
      if (db.heroes.has(id) && !blocked(m, id, i, true)) m.bans[i] = id
    }
  }
  return m
}

export function searchText(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '')
}
