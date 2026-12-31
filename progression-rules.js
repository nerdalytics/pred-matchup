import { prune } from './loadout.js'
import { timelineFor } from './progress-timeline.js'
import { projectItems } from './project-items.js'
import { projectCrest } from './project-crests.js'
import { projectHeroes } from './project-heroes.js'

// A search forecasts disposable combat profiles. Neither the proposal the
// user can apply nor a saved player ever acquires this hypothetical progress.
export function projectBuild(
  db,
  input,
  { saved, minute, role, futureCrest = undefined, reference = undefined, level = 18, duration = undefined },
  factor = 1,
  record,
) {
  const p = { ...input, level, role, items: input.items.slice() }
  // From scratch drops inventory locks. Preserve observations whenever a
  // candidate uses the same source, and prune those that no longer apply.
  prune(db, p, { ...reference?.conditions, ...input.conditions, ...saved.conditions })
  const timeline = timelineFor(db, p, saved, minute, factor, duration)
  projectItems(db, p, timeline, record)
  projectHeroes(db, p, timeline, record)
  projectCrest(db, p, saved, minute, futureCrest?.id, timeline, record)
  return { player: p, slots: timeline.slots, duration: timeline.duration }
}
