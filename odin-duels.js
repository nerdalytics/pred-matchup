// The accelerator never chooses builds, opponents, trials or survivors.
// An unverified balance or rules change automatically uses the JS engine.
import { profileFor } from './fight-profile.js'
import { fightSettings, player } from './match-rules.js'
import { packProfile } from './odin-profile.js'
import { endMinute, scenarioFactors } from './progress-timeline.js'
import { projectBuild } from './progression-rules.js'
import { fightsPerPair } from './tournament-engine.js'
import { fightEvaluator } from './tournament-evaluator.js'
import { createRun } from './tournament-run.js'

export const certifiedBalance = 'e35169822a48f3d3a6e2749bbd4f97b463edb6af779cd61634d88ed0b9f7f4a6'
// A worker can outlive a deployment. Check the binary as well as the
// page's balance before reusing a cached module or a downloaded addon.
export const duelSignature = `duels-v1-${certifiedBalance}`
export const summarySize = 40
export const browserProfiles = 128

export function supportsDuel({ mode, fight }) {
  if (mode === 'endgame') return true
  if (!['all', 'profiles', 'fit'].includes(mode)) return false
  const preset = fightSettings({ seconds: fight?.seconds, minute: 30, peak: true })
  return JSON.stringify(fight) === JSON.stringify(preset)
}

// A cache slot owns the three farm projections of exactly one entrant.
// Touch the first participant before looking up the second so even a cache
// with two slots cannot overwrite one participant in the middle of a duel.
export function odinDuels(db, config, host, limit) {
  const { groups, mode } = config
  const shared = mode === 'endgame'
  const entrant = shared
    ? (i) => groups[i % groups.length][Math.floor(i / groups.length)]
    : createRun(db, config).entrant
  const seconds = shared ? 0 : config.fight.seconds
  const minute = endMinute(30)
  const { layout } = host
  const cache = new Map()
  function profiles(index) {
    if (cache.has(index)) {
      const row = cache.get(index)
      cache.delete(index)
      cache.set(index, row)
      return row
    }
    const { player: p, futureCrest } = entrant(index)
    const options = { saved: player(p.hero), role: p.role, minute: 0, futureCrest }
    const slot = cache.size < limit ? host.slot(cache.size) : cache.get(cache.keys().next().value).slot
    if (cache.size === limit) cache.delete(cache.keys().next().value)
    const row = { slot, hero: p.hero, ready: false }
    cache.set(index, row)
    for (const [i, factor] of scenarioFactors.entries()) {
      const { player: projected } = projectBuild(db, p, options, factor)
      const pr = profileFor(db, projected, undefined, 0, minute)
      const start = i * layout.length
      try {
        packProfile(layout, slot.subarray(start, start + layout.length), pr)
      } catch (error) {
        if (error instanceof RangeError) return row
        throw error
      }
    }
    row.ready = true
    return row
  }
  return (i, j, trial = 0) => {
    const a = profiles(i),
      b = profiles(j)
    if (!a.ready || !b.ready || !Number.isInteger(trial) || trial < 0 || trial > 0xffffffff) return
    const swapped = a.hero > b.hero
    const out = host.run(swapped ? b.slot : a.slot, swapped ? a.slot : b.slot, trial, seconds)
    if (!out) return
    let wins = 0,
      draws = 0,
      doubleKOs = 0
    for (let d = 0; d < fightsPerPair; d++) {
      const score = out[d * summarySize]
      if (score === 1) wins++
      else if (score === 0.5) {
        draws++
        if (out[d * summarySize + 1]) doubleKOs++
      } else if (score !== 0) throw new Error('Invalid Odin duel score.')
    }
    const result = { wins: swapped ? fightsPerPair - wins - draws : wins, draws }
    if (shared) result.doubleKOs = doubleKOs
    return result
  }
}

// Keep preparation, special scenarios and out-of-contract profiles on the
// existing evaluator. A new configuration always starts with an empty cache.
export function duelEvaluator(db, host, limit, verify = false) {
  const evaluate = fightEvaluator(db, limit)
  if (!host) return evaluate
  let duel, generation, checked
  return (request) => {
    if (request.type === 'configure') {
      const ready = evaluate(request)
      duel = supportsDuel(request.config)
        ? odinDuels(db, request.config, host, limit ?? browserProfiles)
        : undefined
      generation = request.generation
      checked = 0
      return ready
    }
    if (!duel || request.type !== 'score' || generation !== request.generation) return evaluate(request)
    return request.tasks.map((task) => {
      const score = duel(...task)
      if (!score) return evaluate({ ...request, tasks: [task] })[0]
      // Test a real pair at worker startup and periodically thereafter.
      // Abort publication on any divergence, including a changed double KO.
      if (verify && checked++ % 2048 === 0) {
        const [reference] = evaluate({ ...request, tasks: [task] })
        if (
          score.wins !== reference.wins ||
          score.draws !== reference.draws ||
          score.doubleKOs !== reference.doubleKOs
        )
          throw new Error(`Odin and JavaScript disagree on duel ${task.join('/')}`)
      }
      return score
    })
  }
}
