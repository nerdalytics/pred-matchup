import { evolution } from './evolution.js'
import { fightSettings } from './match.js'
import { tournament } from './tournament-engine.js'
import { fullSpace } from './tournament-space.js'
import { streamTournament } from './tournament-stream.js'

// Recreate the schedule from its frozen opening builds. No saved builds,
// match edits or live recommendations enter a run after preparation.
export function createRun(db, config, report) {
  const { groups, fight, mode, balance } = config
  if (mode === 'evolution') return evolution(db, config)
  // A published score can only stand in for the exact standard 1v1 preset.
  const preset = fightSettings({ seconds: fight?.seconds, minute: 30, peak: true })
  let entrant
  const indices = new Map()
  function index(i) {
    if (!indices.has(i)) indices.set(i, report.indexOf(entrant(i).player))
    return indices.get(i)
  }
  const lookup =
    report &&
    report.balance === balance &&
    report.seconds === preset.seconds &&
    JSON.stringify(fight) === JSON.stringify(preset)
      ? (i, j) => report.lookup(index(i), index(j))
      : undefined
  if (mode === 'all') {
    const spaces = groups.map((group) => fullSpace(db, group[0].player.hero, group))
    if (spaces.length < 2 || spaces.some((s) => !s.length)) throw new Error('Missing hero loadouts')
    const engine = streamTournament(db, spaces, fight, lookup)
    entrant = engine.entrant
    return { ...engine, builds: spaces.reduce((sum, s) => sum + s.length, 0n) }
  }
  if (!['fit', 'profiles'].includes(mode)) throw new Error('Unknown build pool')
  const entries = groups.flat()
  entrant = (index) => entries[index]
  return { ...tournament(db, entries, fight, lookup), builds: entries.length, entrant }
}
