import { fillBuild, trialRole } from './build-context.js'
import { prune } from './loadout.js'
import { blocked, owner, selectedSeat } from './match.js'
import { isGoal, rememberShop, shopFor } from './shop.js'

export const buildSeat = (match) => (match.view === 'Draft' ? match.draftSeat : selectedSeat(match))

export function buildSource(db, match) {
  const seat = buildSeat(match)
  const p = owner(match, seat)
  if (!p.hero) return null
  const role = seat === 0 ? match.role : seat === 'trial' ? trialRole(db, match) : p.role
  const { order } = shopFor(match, 'item', seat)
  return { kind: 'build', data: { ...p, role }, goal: isGoal(order) ? order : 'fit' }
}

// Keep the destination's lane, including unconfirmed slots. A test build
// can use any hero without changing team membership or the draft's bans.
export function useBuild(match, { data, goal }, trial = false) {
  const seat = trial ? 'trial' : buildSeat(match)
  const current = owner(match, seat)
  if (seat !== 'trial' && ((current.hero && current.hero !== data.hero) || blocked(match, data.hero, seat)))
    return null
  const next = structuredClone(match)
  const player = structuredClone(data)
  if (seat === 'trial') {
    next.view = 'Heroes'
    next.trying = true
    next.trial = player
  } else {
    player.role = current.role
    next.players[seat] = player
  }
  if (goal) rememberShop(next, 'item', seat, { ...shopFor(next, 'item', seat), order: goal })
  return next
}

// Match the exact comparison selected, without the simulator's endgame levels
// or estimated stacks. Keep explicit progress for sources still in the build.
export function previewSource(db, context, original, shown, fresh, goal) {
  const { match, seat } = context
  const current = match.players[seat]
  const base = fresh && !shown.reference ? current : original
  const data = fillBuild(db, base, shown.player)
  prune(db, data, original.conditions)
  const role = seat === 0 ? match.role : current.role
  return { kind: 'build', data: { ...data, role }, goal }
}
