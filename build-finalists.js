import { growthNote } from './stacking.js'
import { isCandidate } from './advice.js'
import { buildAlternatives, planBuild } from './build-plan.js'
import { deferManta, isGrowthItem } from './item-growth.js'
import { scoreboardMatch } from './lanes.js'
import { choices } from './loadout.js'

// Reserve timing-sensitive purchases first. A recorded item can displace a
// stacker, but should never move one whose original slot is still available.
function purchases(db, player, items, deferred) {
  const priority = (slot) => (isGrowthItem(items[slot]) ? Number(Boolean(player.items[slot])) : 2)
  const order = [...items.keys()].sort((a, b) => priority(a) - priority(b))
  for (const index of order) {
    const id = items[index]
    if (deferred && id === 'manta-scythe') continue
    const slot = isGrowthItem(id) && !player.items[index] ? index : player.items.indexOf('')
    if (slot < 0) break
    if (isCandidate(db, player, db.items.get(id))) player.items[slot] = id
  }
}

// Only import the build. The current seat owns level, lane, recorded progress,
// consumables and all other fight settings. Never transfer tournament scores.
export function finalistPlans(db, match, seat, plan, rows) {
  const saved = match.players[seat]
  const finalists = rows.filter((row) => row.player.hero === saved.hero)
  if (!finalists.length) return []
  const role = seat === 0 ? match.role : scoreboardMatch(db, match).players[seat].role
  const deferred = deferManta(db, saved, role)
  // Reuse the search's legal crest pool, including locked quest branches.
  // A dashed crest from an older role is neither a lock nor a safe fallback.
  const baseline = { ...plan.player, crest: saved.crest }
  const crests = buildAlternatives(db, match, seat, baseline, plan.futureCrest).filter(
    ({ key }) => key === 'crest' || key === 'futureCrest',
  )
  const plans = []
  for (const { player: source, goal, opponents } of finalists) {
    const player = structuredClone(saved)
    player.augment ||= source.augment
    if (!player.eternal && !player.minors.some(Boolean)) player.eternal = source.eternal
    if (player.eternal === source.eternal)
      player.minors = player.minors.map((id, i) => id || source.minors[i])
    const crest = crests.find((c) => (c.futureCrest?.id ?? c.player.crest) === source.crest)
    if (crest) player.crest = crest.player.crest
    purchases(db, player, source.items, deferred)

    // Fill only the holes left by conflicts, using the requested profile
    // and counting confirmed purchases alone for the support farming rule.
    const working = { ...match, players: match.players.with(seat, player) }
    const built = planBuild(db, working, seat, plan.goal, saved)
    if (!built.player.items.every(Boolean)) continue
    if (plan.futureCrest) built.futureCrest = crest?.futureCrest ?? plan.futureCrest
    const { reasons } = built
    const { deity, minors, augment } = choices(db, built.player)
    if (crest?.key === 'crest') reasons.crest = crest.reason
    if (!saved.eternal) reasons.eternal ??= deity.text
    if (!saved.minors[0]) reasons.first ??= minors[0].text
    if (!saved.minors[1]) reasons.second ??= minors[1].text
    if (!saved.augment) reasons.augment ??= augment.text
    for (const [slot, id] of player.items.entries()) {
      if (!saved.items[slot] && id) reasons[slot] = growthNote(id) ?? db.items.get(id).hint
    }
    const opponent = goal === 'opponent' ? opponents[0][0] : ''
    plans.push({ ...built, tournament: { goal, opponent } })
  }
  return plans
}
