import { tournament } from './tournament-engine.js'
import { fullSpace } from './tournament-space.js'
import { streamTournament } from './tournament-stream.js'

// Recreate the schedule from its frozen opening builds. No saved builds,
// match edits or live recommendations enter a run after preparation.
export function createRun(db, { groups, fight, mode }) {
  if (mode === 'all') {
    const spaces = groups.map((group) => fullSpace(db, group[0].player.hero, group))
    if (spaces.length < 2 || spaces.some((s) => !s.length)) throw new Error('Missing hero loadouts')
    const engine = streamTournament(db, spaces, fight)
    return { ...engine, builds: spaces.reduce((sum, s) => sum + s.length, 0n) }
  }
  if (!['fit', 'profiles'].includes(mode)) throw new Error('Unknown build pool')
  const entries = groups.flat()
  return { ...tournament(db, entries, fight), builds: entries.length, entrant: (index) => entries[index] }
}
