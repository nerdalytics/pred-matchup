import { planBuild } from './build-plan.js'

// Isolate the more expensive search from both the page and the normal fight
// worker. Keeping the original proposal here also lets us stop a search early.
let db, match, seat, plan, reference
self.onmessage = async ({ data }) => {
  if (data.db) {
    ;({ db, match, seat, reference } = data)
    // Keep an applied simulation result stable on review. Existing suggestions
    // are still editable in the simulation and can be replanned on demand.
    const input = data.keep
      ? { ...match, players: match.players.with(seat, { ...data.keep, role: match.players[seat].role }) }
      : match
    plan = planBuild(db, input, seat, data.goal)
    self.postMessage({ plan })
    return
  }
  try {
    const { searchBuild } = await import('./build-search.js')
    const result = searchBuild(db, match, seat, plan, (progress) => self.postMessage({ progress }), reference)
    self.postMessage({ plan: result })
  } catch {
    self.postMessage({ failed: true })
  }
}
