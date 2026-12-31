import { evolution } from './evolution.js'
import { fightSettings, roles } from './match-rules.js'
import { tournament } from './tournament-engine.js'
import { adaptiveRun } from './tournament-adaptive.js'
import { crestChoices } from './tournament-loadouts.js'

// Recreate the schedule from its frozen opening builds. No saved builds,
// match edits or live recommendations enter a run after preparation.
export function createRun(db, config, report) {
  const { groups, fight, mode, balance } = config
  // Frozen pools, including fit/profile checkpoints and Evolution opponents,
  // can enter a duel without passing through the loadout enumerator.
  const crests = new Map(roles.map((role) => [role, crestChoices(db, role)]))
  for (const group of groups)
    if (group.some(({ player }) => !crests.get(player.role)?.includes(player.crest)))
      throw new Error('Invalid tournament crest for the selected role.')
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
    const engine = adaptiveRun(db, groups, fight, lookup)
    entrant = engine.entrant
    return engine
  }
  if (!['fit', 'profiles'].includes(mode)) throw new Error('Unknown build pool')
  const entries = groups.flat()
  entrant = (index) => entries[index]
  return { ...tournament(db, entries, fight, lookup), builds: entries.length, entrant }
}
