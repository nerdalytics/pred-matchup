// Independent full-detail oracle for both the short CI probe and an
// optional offline archive replay. The real tournament retains only totals.
import { skirmish } from '../fight.js'
import { profileFor } from '../fight-profile.js'
import { fightSettings, player } from '../match-rules.js'
import { summarySize } from '../odin-duels.js'
import { endMinute, scenarioFactors } from '../progress-timeline.js'
import { projectBuild } from '../progression-rules.js'
import { fightsPerPair } from '../tournament-engine.js'
import { createRun } from '../tournament-run.js'

const totals = [
  'alive',
  'arrivals',
  'disabled',
  'interrupted',
  'longestCC',
  'pads',
  'towerShots',
  'towerDamage',
  'replicaShots',
  'health',
  'damage',
  'healing',
  'casts',
  'shots',
  'procs',
  'activations',
  'blinks',
  'resets',
  'refunds',
]
export function referenceDuel(db, config, observe) {
  const { groups } = config
  const reengage = config.mode === 'endgame'
  const fight = reengage ? fightSettings({ seconds: 20, minute: 30, peak: true }) : config.fight
  const entrant = reengage
    ? (index) => groups[index % groups.length][Math.floor(index / groups.length)]
    : createRun(db, config).entrant
  const cache = new Map()
  function profiles(index, seat) {
    if (!cache.has(index)) {
      const { player: p, futureCrest } = entrant(index)
      const inputs = scenarioFactors.map((factor) => {
        const { player: projected } = projectBuild(
          db,
          p,
          { saved: player(p.hero), role: p.role, minute: 0, futureCrest },
          factor,
        )
        return profileFor(db, projected, undefined, seat, endMinute(fight.minute))
      })
      cache.set(index, inputs)
    }
    return cache.get(index)
  }
  const details = new Float64Array(fightsPerPair * summarySize)
  return (i, j, trial = 0) => {
    let a = profiles(i, 0),
      b = profiles(j, 5)
    const swapped = a[0].p.hero > b[0].p.hero
    if (swapped) [a, b] = [b, a]
    let wins = 0,
      draws = 0,
      doubleKOs = 0,
      offset = 0
    for (const pace of scenarioFactors.keys()) {
      const seed = Math.imul(trial * scenarioFactors.length + pace + 1, 2654435761) >>> 0
      for (const reverse of [false, true]) {
        const { score, elimination, ours, theirs } = skirmish([a[pace], b[pace]], fight, seed, undefined, {
          reverse,
          reengage,
        })
        if (score === 0.5) {
          draws++
          if (elimination) doubleKOs++
        } else if (score === Number(!swapped)) wins++
        details[offset++] = score
        details[offset++] = +elimination
        for (const actor of [ours, theirs]) for (const key of totals) details[offset++] = actor[key]
      }
    }
    observe(details, a[0].p, b[0].p)
    return reengage ? { wins, draws, doubleKOs } : { wins, draws }
  }
}
