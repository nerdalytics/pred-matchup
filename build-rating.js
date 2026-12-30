import { suggestItems } from './advice.js'
import { interactions } from './build-combinations.js'
import { planBuild } from './build-plan.js'
import { forecasts, progressionReport } from './build-progression.js'
import { skirmish } from './fight.js'
import { profileFor } from './fight-profile.js'
import { isGrowthItem } from './item-growth.js'
import { combatMatch } from './lanes.js'
import { prune } from './loadout.js'
import { newMatch, player, restore } from './match.js'
import { buildKeys, pickValue, syncPlanned } from './planned.js'
import { endMinute, scenarioFactors } from './progress-timeline.js'
import { isGoal } from './shop.js'

const fields = {
  eternal: 'Eternal',
  first: 'First blessing',
  second: 'Second blessing',
  augment: 'Augment',
  crest: 'Crest',
}
function assumptions(p) {
  const missing = buildKeys.filter((key) => !pickValue(p, key) || p.planned?.[key])
  return [...(p.role ? [] : ['Role']), ...missing.map((key) => fields[key] ?? `Item ${Number(key) + 1}`)]
}

// Compare the time available to stack, without promising an improvement or
// simulating a second inventory with hypothetical counters in place of real ones.
function timing(db, p, forecast) {
  const { slots, rows } = forecast(p)
  const notes = []
  for (const [index, id] of p.items.entries()) {
    if (!isGrowthItem(id) || !rows.has(id) || rows.get(id).source === 'recorded') continue
    if (id === 'manta-scythe' && p.role === 'Support') {
      notes.push('Support assumes no last hits on siege minions or camp leaders for Manta Scythe.')
      continue
    }
    if (!index) continue
    const first = forecast({ ...p, items: [id, ...p.items.filter((item) => item !== id)] })
    const minutes = slots[index].minutes
    const extra = first.slots[0].minutes - minutes
    if (extra > 0)
      notes.push(
        `${db.items.get(id).name} has about ${minutes.toFixed(1)} min to stack in slot ${index + 1}. Buying first adds ${extra.toFixed(1)} min.`,
      )
  }
  return notes
}

// The same seeds and both initiative orders at each farming pace. Each arm
// faces the exact same opponent profiles, including projected evolutions.
const pairsPerPace = 4
const trials = scenarioFactors.length * pairsPerPace * 2
function measure(db, fight, opponents, input, forecast, answers, subject) {
  const right = subject >= 5
  let pair = 0
  let wins = 0,
    draws = 0,
    damage = 0,
    healing = 0,
    health = 0,
    enemyHealth = 0
  for (const [factor, enemy] of opponents) {
    const actor = profileFor(db, forecast(input, factor).player, fight.objectives, subject, fight.minute)
    for (let i = 0; i < pairsPerPace; i++) {
      pair++
      const seed = Math.imul(pair, 2654435761) >>> 0
      for (const reverse of [false, true]) {
        const result = skirmish(right ? [enemy, actor] : [actor, enemy], fight, seed, undefined, { reverse })
        const ours = right ? result.theirs : result.ours
        const theirs = right ? result.ours : result.theirs
        const score = right ? 1 - result.score : result.score
        if (score === 1) wins++
        if (score === 0.5) draws++
        damage += ours.damage
        healing += ours.healing
        health += ours.health
        enemyHealth += theirs.health
      }
    }
  }
  const p = forecast(input).player
  return {
    player: p,
    items: input.items,
    wins,
    draws,
    damage: damage / trials,
    healing: healing / trials,
    health: (100 * health) / trials,
    enemyHealth: (100 * enemyHealth) / trials,
    progression: progressionReport(db, input, forecast),
    synergies: interactions(db, p),
    counters: input.items.map((id) => answers.get(id)).filter(Boolean),
    timing: timing(db, input, forecast),
  }
}

export function rateBuild(db, match, build, enemyId) {
  const hero = db.heroes.get(build?.data?.hero)
  if (!hero) throw new Error('Choose a hero for this build.')
  const source = restore(db, { trial: build.data }).trial
  if (build.data.items?.length !== 6 || !source.items.every((id) => db.items.get(id)?.tier === 'complete'))
    throw new Error('Choose six finished items to compare builds.')
  const opponent = db.heroes.get(enemyId)
  if (!opponent) throw new Error('Choose an opponent to compare builds.')
  // The selected player keeps their actual seat for objective buffs, team
  // settings and tower ownership. Standalone imports represent the user.
  const subject = build.seat ?? 0
  const right = subject >= 5
  const index = match.players.findIndex((p, i) => (right ? i < 5 : i >= 5) && p.hero === enemyId)
  const enemyRecorded = index >= 0
  const seat = enemyRecorded ? index : right ? 0 : 5
  const foe = enemyRecorded ? match.players[seat] : player(enemyId)
  const lineup = combatMatch(db, match)
  const lane = (i) => (i === 0 ? match.role : lineup.players[i].role)
  const enemyRole = (enemyRecorded && lane(seat)) || opponent.roles[0]
  const role =
    source.role ||
    (build.seat != null && lane(subject)) ||
    (hero.roles.includes(match.role) ? match.role : hero.roles[0])
  const goal = typeof build.goal === 'string' && isGoal(build.goal) ? build.goal : 'fit'

  // Neither item list can influence the missing enemy purchases. Limit advice
  // to this duel and share the quick build's draft choices across both arms.
  const duel = newMatch()
  duel.role = subject === 0 ? role : seat === 0 ? enemyRole : match.role
  duel.fight = {
    ...match.fight,
    peak: true,
    ally: right ? seat : subject,
    enemy: right ? subject : seat,
    group: undefined,
  }
  if (!enemyRecorded && duel.fight.objectives) {
    // A sample hero has the team's buffs, without another player's losses or Mini Prime.
    const o = { ...duel.fight.objectives }
    if (o.mini === `p${seat}`) delete o.mini
    for (const key of ['primeLost', 'primalLost']) if (o[key]) o[key] = o[key].filter((i) => i !== seat)
    duel.fight.objectives = o
  }
  const base = { ...source, role, level: 18, items: player().items }
  syncPlanned(base)
  prune(db, base)
  duel.players[subject] = base
  duel.players[seat] = { ...foe, role: enemyRole, level: 18 }
  const quick = planBuild(db, duel, subject, goal)
  const saved = { ...quick.player, items: source.items }
  const enemyBuild = planBuild(db, duel, seat)
  // Six-item alternatives are forecasts from scratch. Source progress,
  // including explicit zeroes, follows any item common to both builds.
  const forecast = forecasts(db, duel, subject, quick.futureCrest, source)
  const projectEnemy = forecasts(db, duel, seat, enemyBuild.futureCrest)
  const enemy = projectEnemy(enemyBuild.player).player
  const fight = { ...duel.fight, minute: endMinute(duel.fight.minute) }
  const opponents = new Map()
  for (const factor of scenarioFactors) {
    const p = projectEnemy(enemyBuild.player, factor).player
    opponents.set(factor, profileFor(db, p, fight.objectives, seat, fight.minute))
  }
  const visible = {
    ...duel,
    players: duel.players.with(seat, enemy).with(subject, { ...quick.player, items: base.items }),
  }
  const answers = new Map()
  for (const { entry, answers: reasons } of suggestItems(db, visible, subject)) {
    const answer = reasons.find((r) => r.kind === 'Counter')
    if (answer) answers.set(entry.id, `${entry.name} · ${answer.reason}`)
  }
  return {
    hero: hero.id,
    subject,
    role,
    goal,
    enemyId,
    enemyRecorded,
    enemy,
    enemyFilled: assumptions(foe),
    filled: assumptions(source),
    minute: fight.minute,
    seconds: fight.seconds,
    fight,
    trials,
    enemyProgression: progressionReport(db, enemyBuild.player, projectEnemy),
    saved: measure(db, fight, opponents, saved, forecast, answers, subject),
    quick: measure(db, fight, opponents, quick.player, forecast, answers, subject),
  }
}
