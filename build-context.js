import { scoreboardMatch } from './lanes.js'
import { owner, selectedSeat, conflicts } from './match.js'
import { changeChoice, prune } from './loadout.js'
import { buildKeys, draftKeys, itemKeys, pickValue, syncPlanned } from './planned.js'

export function adviceSeat(m) {
  const seat = m.view === 'Draft' ? m.draftSeat : selectedSeat(m)
  if (m.view === 'In game') return m.players[m.active].hero ? m.active : 0
  return owner(m, seat)?.hero ? seat : 0
}

export function trialRole(db, m) {
  const roles = db.heroes.get(m.trial.hero).roles
  return m.trial.role || (roles.includes(m.role) ? m.role : roles[0])
}

// A test hero is an independent stand-in. Don't change the actual player,
// inferred lane, pick order, or the roster when opening a preview.
export function buildContext(db, m, seat = adviceSeat(m)) {
  if (seat === 'trial') {
    const players = m.players.slice()
    players[0] = m.trial
    const role = trialRole(db, m)
    return { match: { ...m, view: 'Draft', players, role, active: 0 }, seat: 0 }
  }
  const input = m.view === 'Heroes' ? { ...m, view: 'In game' } : m
  return { match: scoreboardMatch(db, input), seat }
}

export function recorded(db, p, keys = buildKeys) {
  const next = { ...p, minors: [...p.minors], items: [...p.items] }
  syncPlanned(next)
  if (!next.planned) return next
  for (const key of keys) {
    if (!next.planned[key]) continue
    if (itemKeys.includes(key)) next.items[key] = ''
    else if (key === 'first' || key === 'second') next.minors[key === 'first' ? 0 : 1] = ''
    else next[key] = ''
  }
  syncPlanned(next)
  prune(db, next)
  return next
}

// Only copy choices. Keep level, role, plans, progress and every real purchase.
// An item locked in another slot can also invalidate a proposed unique group.
export function fillBuild(db, p, proposal, keys = buildKeys) {
  if (!proposal || proposal.hero !== p.hero || !p.hero) return p
  const next = recorded(db, p, keys)
  const planned = { ...next.planned }
  for (const key of keys) {
    const id = pickValue(proposal, key)
    if (!id || pickValue(next, key)) continue
    if (draftKeys.includes(key)) {
      if ((key === 'first' || key === 'second') && next.eternal !== proposal.eternal) continue
      changeChoice(db, next, key, id)
    } else {
      const item = db.items.get(id)
      if (!item) continue
      if (key === 'crest') {
        if (item.tier !== 'crest') continue
        next.crest = id
      } else {
        if (item.tier !== 'complete' || item.evolvesFrom || conflicts(db, next, item)) continue
        next.items[key] = id
      }
    }
    if (pickValue(next, key) === id) planned[key] = id
  }
  syncPlanned(next, planned)
  prune(db, next, p.conditions)
  return next
}

export function planningContext(db, m, seat) {
  const context = buildContext(db, m, seat)
  const players = context.match.players.slice()
  players[context.seat] = recorded(db, players[context.seat])
  return { ...context, match: { ...context.match, players, active: context.seat } }
}

// A photograph can confirm a planned purchase. Compare it against the real
// inventory, then keep any unrelated plans that still fit after the import.
export function scanBase(db, m) {
  return { ...m, players: m.players.map((p) => (p.planned ? recorded(db, p) : p)) }
}

export function mergeScan(db, before, after) {
  const players = after.players.map((p, i) => {
    const prior = before.players[i]
    if (!prior.planned || prior.hero !== p.hero) return p
    const next = fillBuild(db, p, prior, Object.keys(prior.planned))
    prune(db, next, { ...prior.conditions, ...p.conditions })
    return next
  })
  return { ...after, players }
}
