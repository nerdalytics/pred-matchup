import { planBuild } from './build-plan.js'
import { inventories } from './tournament-space.js'
import { goalLabels } from './item-goals.js'
import { newMatch, player } from './match.js'

const profiles = { fit: 'Hero fit', ...goalLabels }

// Generate one hero per batch so the worker can yield between heroes.
// An opponent or a Ranked refresh must not change a paused preview.
export function* buildPool(db, mode, heroIds = [...db.heroes.keys()], role) {
  const neutral = { ...db, form: undefined }
  const goals = mode === 'profiles' ? Object.keys(profiles) : ['fit']
  for (const id of heroIds) {
    const match = newMatch()
    match.role = role ?? db.heroes.get(id).roles[0]
    match.players[0] = { ...player(id), role: match.role, level: 18 }
    const builds = new Map()
    const gear = inventories(db, id)
    for (const goal of goals) {
      const { player: p, futureCrest } = planBuild(neutral, match, 0, goal)
      // Use the same representative order as the exhaustive schedule.
      const items = gear.at(gear.indexOf(p.items))
      if (!items) throw new Error('A tournament build needs six different legal Tier 3 purchases.')
      p.items = items
      const key = JSON.stringify([p.items, p.crest, futureCrest?.id, p.eternal, p.minors, p.augment])
      const existing = builds.get(key)
      if (existing) existing.name += ` · ${profiles[goal]}`
      else builds.set(key, { player: p, futureCrest, name: profiles[goal] })
    }
    yield [...builds.values()]
  }
}

// Most rankings only need the Hero fit opponent. Generate the other eight
// profiles where they seed a population or supply tank opponents.
export function poolMode(mode, id, settings) {
  if (mode !== 'evolution') return mode === 'fit' ? 'fit' : 'profiles'
  const { hero, goal } = settings
  return hero === id || hero === 'all' || goal === 'all' || goal === 'opponent' || goal === 'anti-tank'
    ? 'profiles'
    : 'fit'
}
