import { canChain, trackControl } from './cc.js'
import {
  attackInterval,
  basic,
  cast,
  crest,
  preferredRecipient,
  pulses,
  upkeep,
  vengeance,
} from './combat-effects.js'
import { duelSeats, profileFor, sampleTeams } from './fight-profile.js'
import { buckshotRange, formation, gap, openingTargets, travel } from './position.js'

// Eighth-second ticks allow a separate chance to hit for every Eden round.
// The seed makes sharing and comparing small changes reproducible.
const step = 1 / 8
function sequence(seed) {
  let n = seed
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}

function combatant(profile, index, side, settings, plan = {}) {
  const { p, stats } = profile
  return {
    ...profile,
    index,
    arrival: plan.at ?? 0,
    style: plan.style ?? 'auto',
    focus: plan.target,
    aidFocus: plan.aid,
    targets: Array(10).fill(0),
    pad: false,
    side,
    settings,
    hp: (stats.health * p.hp) / 100,
    max: stats.health,
    mana: stats.mana ?? 0,
    support:
      plan.style === 'protect' ||
      (plan.style !== 'pressure' &&
        (p.role === 'Support' ||
          (!p.role && ['muriel', 'zinx', 'maco', 'narbash', 'faith'].includes(p.hero)))),
    x: 0,
    y: 0,
    blinked: false,
    cover: false,
    hidden: 0,
    itemFactor: p.eternal === 'demiurge' ? 1.1 : 1,
    corrodes: p.items.some((id) => ['basilisk', 'viper', 'ruthless-broadsword'].includes(id)),
    cd: {},
    ccUntil: 0,
    silenceUntil: 0,
    crestReady: 0,
    shields: [],
    burns: [],
    buffs: [],
    buff: {},
    debuff: {},
    combo: [],
    ready: new Map(),
    aion: [],
    heat: 0,
    shots: 0,
    casts: 0,
    damage: 0,
    healing: 0,
    procs: 0,
    resets: 0,
    refunds: 0,
    activations: 0,
    dust: 0,
    plasma: 0,
    flame: 0,
    flames: 0,
    pierce: 0,
    attempts: 0,
  }
}

function attackRange(a) {
  if (a.hallowed > 0) return a.p.augment === 'hallowed-reverberation' ? 1000 : 850
  return a.range
}

function closest(a, targets, t, team) {
  let ward = a
  if (a.support) {
    for (const ally of team) {
      if (ally.hp && ally !== a && (ward === a || ally.hp / ally.max < ward.hp / ward.max)) ward = ally
    }
  }
  let best
  let score = Infinity
  for (const other of targets) {
    if (!other.hp || other.hidden > t || other.buff.stasis || (a.melee && !a.hallowed && other.airborne > t))
      continue
    if (a.focus === other.index || (t < 3 && a.opening === other.index)) return other
    const weight =
      a.support && ward !== a
        ? gap(ward, other) + 0.25 * gap(a, other)
        : gap(a, other) + ((a.style === 'pressure' ? 1250 : 450) * other.hp) / other.max
    if (weight < score) {
      score = weight
      best = other
    }
  }
  return best
}

function move(a, b, t, terrain) {
  if (a.rootUntil > t || a.airborne > t) return
  const engage = a.settings.blink === 'engage' || (a.settings.blink === 'auto' && a.melee)
  if (!a.blinked && a.settings.blink !== 'off' && !a.debuff.ground && a.silenceUntil <= t) {
    const threshold = a.settings.blink === 'engage' ? step * a.stats.movementSpeed : a.range * 0.65
    if (engage && gap(a, b) > threshold) {
      travel(a, b, 700)
      a.blinked = true
    } else if (!engage && a.hp < a.max * 0.3) {
      travel(a, b, -700)
      a.blinked = true
      a.hidden = t + 0.5
      return
    }
  }
  if (terrain === 'pads' && !a.pad && !a.debuff.ground && a.hp < a.max * 0.4) {
    a.pad = true
    a.airborne = t + 1
    travel(a, b, -600)
    return
  }
  if (terrain === 'cliffs' && !a.cover && !a.debuff.ground && a.hp < a.max * 0.4) {
    a.cover = true
    a.hidden = t + 1.25
    travel(a, b, -350)
    return
  }
  let pace = step * a.stats.movementSpeed * (a.braveryUntil > t ? 1.4 : 1) * (a.waltzUntil > t ? 1.35 : 1)
  if (a.surgeUntil > t) pace *= 1 + 0.1 * (a.surgeUntil - t)
  if (a.soulstorm) pace *= 0.6
  if (gap(a, b) > a.range) travel(a, b, pace)
  else if (!a.melee && gap(a, b) < 0.6 * a.range) travel(a, b, -pace * 0.45)
}

function canCast(a, spell, b, t, distance, team) {
  if (
    (a.cd[spell.slot] ?? 0) > t ||
    ((a.debuff.ground || a.rootUntil > t) && spell.type === 'MOBILITY') ||
    !canChain(spell, b, t)
  )
    return false
  if (a.p.hero === 'eden' && spell.slot === 'ultimate') {
    if (a.heat < 300) return false
  } else if (a.mana < spell.cost && a.stats.mana) return false
  if (
    spell.type === 'HEALING' &&
    spell.healOnly &&
    a.p.hero !== 'maco' &&
    !a.support &&
    a.hp > 0.9 * a.max &&
    !preferredRecipient(a, team, spell)
  )
    return false
  if (a.p.hero === 'grux' && spell.slot === 'alternative' && a.hp === a.max && t < 1) return false
  if (a.p.hero === 'kira' && spell.slot === 'primary') return b.hp > 0 && vengeance(a, b, t) > 0
  if (a.p.hero === 'yurei' && spell.slot === 'alternative') return distance <= 1580 && b.hp > 0
  if (a.p.hero === 'murdock' && spell.slot === 'alternative') return distance <= buckshotRange && b.hp > 0
  return distance <= (spell.type === 'MOBILITY' ? 900 : a.melee ? 550 : Math.max(a.range, 1200)) && b.hp > 0
}

function channelDuration(a, spell) {
  if (spell.slot !== 'ultimate') return 0
  if (a.p.hero === 'eden') return a.melee ? 2.4 : 1
  if (a.p.hero === 'riktor') return 1.3
  if (a.p.hero === 'yurei') return 1.5
  return 0
}

function act(a, team, enemies, t, rng, fight) {
  if (!a.hp || a.hidden > t || a.buff.stasis) return
  const b = closest(a, enemies, t, team)
  if (!b) return
  if (a.p.crest && a.crestReady <= t && gap(a, b) <= 1500) crest(a, b, t, team)
  if (!a.hp || !b.hp || a.buff.stasis) return
  if (!(a.restrainUntil > t) && (a.ccUntil > t || a.silenceUntil > t || a.rootUntil > t)) {
    const release = a.spells.find(
      (s) => s.control?.kind === 'cleanse' && (a.cd[s.slot] ?? 0) <= t && (!a.stats.mana || a.mana >= s.cost),
    )
    if (release) {
      cast(a, b, release, t, rng, 1, team, fight.minute, enemies)
      a.castReady = Math.max(t + 0.75, a.castReady)
      return
    }
  }
  if (a.ccUntil > t) return
  move(a, b, t, fight.terrain)
  if (a.hidden > t || a.airborne > t) return
  const distance = gap(a, b)
  pulses(a, b, t, distance)
  const accuracy = a.settings.aim / 100
  if (t >= a.castReady && t >= a.silenceUntil) {
    const hurt = a.support && team.some((ally) => ally.hp > 0 && ally.hp < 0.82 * ally.max)
    const ready = (s) =>
      canCast(a, s, b, t, distance, team) &&
      (a.p.hero !== 'zinx' ||
        s.slot !== 'alternative' ||
        team.some((ally) => ally !== a && ally.hp > 0 && ally.hp < ally.max))
    const spell =
      (a.soulRip?.get(b) > t && a.spells.find((s) => s.slot === 'secondary' && ready(s))) ||
      (hurt &&
        (a.spells.find((s) => s.sustain && ready(s)) ||
          a.spells.find((s) => (s.stun || (s.control && s.control.kind !== 'cleanse')) && ready(s)))) ||
      (a.style === 'pressure' && a.spells.find((s) => !s.healOnly && ready(s))) ||
      a.spells.find((s) => ready(s) && (hurt || !a.support || !s.healOnly))
    if (spell) {
      cast(a, b, spell, t, rng, accuracy, team, fight.minute, enemies)
      const channel = channelDuration(a, spell)
      a.castReady = t + Math.max(channel, 0.75)
      a.next = Math.max(a.next, t + Math.max(channel, 0.25))
      return
    }
  }
  if (a.next > t || distance > attackRange(a) || !b.hp) return
  const interval = attackInterval(a, t)
  a.next = Math.max(t - step, a.next) + interval
  a.attempts++
  a.targets[b.index]++
  const dodging = b.settings.jumps && !(b.ccUntil > t || b.rootUntil > t)
  if (rng() < accuracy - (dodging ? 0.1 : 0)) basic(a, b, t, rng, enemies)
  else if (a.hallowed > 0) a.hallowed--
}

function summary(team) {
  const totals = {
    alive: 0,
    arrivals: 0,
    disabled: 0,
    interrupted: 0,
    longestCC: 0,
    pads: 0,
    health: 0,
    damage: 0,
    healing: 0,
    casts: 0,
    shots: 0,
    procs: 0,
    activations: 0,
    blinks: 0,
    resets: 0,
    refunds: 0,
  }
  for (const a of team) {
    for (const k of ['damage', 'healing', 'casts', 'shots', 'procs', 'activations', 'resets', 'refunds'])
      totals[k] += a[k]
    totals.arrivals += Number(a.arrival > 0)
    totals.disabled += a.disabled ?? 0
    totals.interrupted += a.interrupted ?? 0
    totals.longestCC = Math.max(totals.longestCC, a.longestCC ?? 0)
    totals.pads += Number(a.pad)
    totals.alive += Number(a.hp > 0)
    totals.blinks += Number(a.blinked)
    totals.health += a.hp / a.max
  }
  return totals
}

function readyAt(actor, t, rng) {
  actor.next = t + step * Math.floor(rng() * 4)
  actor.castReady = t + step * Math.floor(rng() * 5)
}

export function skirmish(profiles, settings, seed, group, { split = false, reverse = false } = {}) {
  const rng = sequence(seed)
  const lineup = group?.seats ?? profiles.map((_, i) => i)
  const boundary = group ? 5 : profiles.length / 2
  // Give the other side the first set of random draws on the paired trial.
  // Plans and target IDs stay attached to their original seats.
  const order = reverse
    ? [...lineup.filter((i) => i >= boundary), ...lineup.filter((i) => i < boundary)]
    : lineup
  const roster = order.map((i) => {
    const side = Number(i >= boundary)
    return combatant(profiles[i], i, side, settings.sides[side], group?.plans[i])
  })
  // A later arrival must not change the fight before they join.
  const starters = roster.filter((a) => !a.arrival)
  for (const actor of starters) readyAt(actor, 0, rng)
  formation(starters, rng)
  const splitTargets = split && starters.length > 2 && openingTargets(starters, rng)
  const teams = [[], []]
  const actors = []
  const pending = roster.slice().sort((a, b) => a.arrival - b.arrival)
  for (let t = 0; t < settings.seconds; t += step) {
    while (pending.length && pending[0].arrival <= t) {
      const entrant = pending.shift()
      if (t) {
        const foe = closest(entrant, teams[1 - entrant.side], t, teams[entrant.side])
        // A rotating player arrives just beyond their target's position.
        if (foe) {
          entrant.x = foe.x + (entrant.side ? -1 : 1) * Math.min(entrant.range, 500)
          entrant.y = foe.y
        }
        readyAt(entrant, t, rng)
      }
      teams[entrant.side].push(entrant)
      actors.push(entrant)
    }
    for (const actor of actors) if (actor.hp > 0) upkeep(actor, t, step)
    // Shuffle initiative every tick so scoreboard position grants no priority.
    for (let i = actors.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      const swap = actors[j]
      actors[j] = actors[i]
      actors[i] = swap
    }
    for (const actor of actors) act(actor, teams[actor.side], teams[1 - actor.side], t, rng, settings)
    for (const actor of actors) if (actor.hp > 0) trackControl(actor, t, step)
    if (teams.some((team) => team.every((a) => a.hp <= 0))) break
  }
  const [ours, theirs] = teams.map(summary)
  const outcome = Math.sign(ours.alive - theirs.alive || ours.health - theirs.health)
  if (group && reverse) roster.sort((a, b) => lineup.indexOf(a.index) - lineup.indexOf(b.index))
  const fighters = group
    ? roster.map((a) => ({
        seat: a.index,
        joined: actors.includes(a),
        survived: actors.includes(a) && a.hp > 0,
        disabled: a.disabled ?? 0,
        interrupted: a.interrupted ?? 0,
        longest: a.longestCC ?? 0,
        damage: a.damage,
        healing: a.healing,
        aid: Object.values(a.given ?? {}),
        targets: a.targets,
      }))
    : undefined
  return {
    ours,
    theirs,
    fighters,
    split: splitTargets,
    score: 0.5 + 0.5 * outcome,
    elimination: !ours.alive || !theirs.alive,
  }
}

function fighterMeans(results) {
  return results[0].fighters.map(({ seat }, i) => {
    const total = {
      seat,
      joined: 0,
      survived: 0,
      disabled: 0,
      interrupted: 0,
      longest: 0,
      damage: 0,
      healing: 0,
    }
    const counts = Array(10).fill(0)
    const aid = {}
    for (const trial of results) {
      const f = trial.fighters[i]
      for (const k of ['joined', 'survived', 'disabled', 'interrupted', 'longest', 'damage', 'healing'])
        total[k] += Number(f[k]) / results.length
      f.targets.forEach((v, j) => {
        counts[j] += v
      })
      for (const link of f.aid) {
        aid[link.seat] ??= { seat: link.seat, healing: 0, shielding: 0 }
        aid[link.seat].healing += link.healing / results.length
        aid[link.seat].shielding += link.shielding / results.length
      }
    }
    total.aid = Object.values(aid)
    const most = Math.max(...counts)
    total.target = most ? counts.indexOf(most) : -1
    return total
  })
}

function aggregate(results) {
  const means = (side) =>
    Object.fromEntries(
      Object.keys(results[0][side]).map((k) => [
        k,
        results.reduce((n, x) => n + x[side][k], 0) / results.length,
      ]),
    )
  const total = (key) => results.reduce((sum, r) => sum + Number(r[key]), 0)
  const points = total('score')
  // Round the leader's share once so swapping sides also swaps the labels
  // when the underlying split is, for example, 67.5 to 32.5.
  const other = results.length - points
  const leading = Math.round((Math.max(points, other) * 100) / results.length)
  const split = results.filter((r) => r.split)
  const splitPoints = split.reduce((sum, r) => sum + r.score, 0)
  return {
    points,
    win: points >= other ? leading : 100 - leading,
    openings:
      split.length && split.length < results.length
        ? {
            nearby: { points: points - splitPoints, trials: results.length - split.length },
            split: { points: splitPoints, trials: split.length },
          }
        : undefined,
    eliminated: Math.round((total('elimination') * 100) / results.length),
    ours: means('ours'),
    theirs: means('theirs'),
  }
}

// Only the selected fight changes during a drag. Retain one full-team
// result in the worker, scoped to this catalogue and number of trials.
export function createSimulator(db, trials = 120) {
  let previous, baseline
  return (match) => {
    const { players, role, bans, fight } = match
    const key = JSON.stringify([players, role, bans, { ...fight, group: undefined, expanded: false }])
    const result = runTrials(db, match, trials, previous === key ? baseline : undefined)
    previous = key
    baseline = result.team
    return result
  }
}

export function simulate(db, match, trials = 120) {
  return runTrials(db, match, trials)
}

function runTrials(db, match, trials, baseline) {
  const { fight } = match
  const group = fight.group ?? { seats: duelSeats(match), plans: {} }
  const cache = new Map()
  const duels = [],
    team = []
  const rng = sequence(12702)
  for (let trial = 0; trial < trials; trial++) {
    const profiles = sampleTeams(db, match, rng).map((player, i) => {
      const key = `${i}:${player.hero}:${player.role}`
      if (!cache.has(key))
        cache.set(
          key,
          profileFor(
            db,
            i === 0 ? { ...player, role: match.role } : player,
            fight.objectives,
            i,
            fight.minute,
          ),
        )
      return cache.get(key)
    })
    const seed = Math.imul(Math.floor(trial / 2) + 1, 2654435761) >>> 0
    const opening = { split: trial % 4 >= 2, reverse: trial % 2 === 1 }
    if (!baseline) team.push(skirmish(profiles, match.fight, seed, undefined, opening))
    duels.push(skirmish(profiles, fight, seed, group, opening))
  }
  return {
    team: baseline ?? aggregate(team),
    duel: { ...aggregate(duels), fighters: fighterMeans(duels) },
    trials,
  }
}
