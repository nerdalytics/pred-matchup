import { profileFor, sampleTeams, duelSeats } from './fight-profile.js'
import { attackInterval, basic, cast, crest, pulses, upkeep } from './combat-effects.js'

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

function combatant(profile, index, side, settings, rng) {
  const { p, stats } = profile
  return {
    ...profile,
    index,
    side,
    settings,
    hp: (stats.health * p.hp) / 100,
    max: stats.health,
    mana: stats.mana ?? 0,
    x: (side ? 1 : -1) * (500 + 200 * rng()),
    support: p.role === 'Support' || ['muriel', 'zinx', 'maco'].includes(p.hero),
    next: step * Math.floor(rng() * 4),
    castReady: step * Math.floor(rng() * 5),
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

const gap = (a, b) => Math.abs(a.x - b.x)
function closest(a, targets, t) {
  let best
  let score = Infinity
  for (const other of targets) {
    if (!other.hp || other.hidden > t || other.buff.stasis) continue
    const weight = gap(a, other) + (450 * other.hp) / other.max
    if (weight < score) {
      score = weight
      best = other
    }
  }
  return best
}

function move(a, b, t, terrain) {
  const direction = a.x < b.x ? 1 : -1
  const engage = a.settings.blink === 'engage' || (a.settings.blink === 'auto' && a.melee)
  if (!a.blinked && a.settings.blink !== 'off' && !a.debuff.ground) {
    if (engage && gap(a, b) > a.range * 0.65) {
      a.x += direction * Math.min(gap(a, b), 700)
      a.blinked = true
    } else if (!engage && a.hp < a.max * 0.3) {
      a.x -= direction * 700
      a.blinked = true
      a.hidden = t + 0.5
    }
  }
  if (terrain === 'cliffs' && !a.cover && !a.debuff.ground && a.hp < a.max * 0.4) {
    a.cover = true
    a.hidden = t + 1.25
    a.x -= direction * 350
  }
  const pace = step * a.stats.movementSpeed * (a.waltzUntil > t ? 1.35 : 1)
  if (gap(a, b) > a.range) a.x += direction * Math.min(pace, gap(a, b))
  else if (!a.melee && gap(a, b) < 0.6 * a.range) a.x -= direction * pace * 0.45
}

function canCast(a, spell, b, t, distance) {
  if ((a.cd[spell.slot] ?? 0) > t || (a.debuff.ground && spell.type === 'MOBILITY')) return false
  if (a.p.hero === 'eden' && spell.slot === 'ultimate') {
    if (a.heat < 300) return false
  } else if (a.mana < spell.cost && a.stats.mana) return false
  if (spell.type === 'HEALING' && !a.support && a.hp > 0.9 * a.max) return false
  if (a.p.hero === 'grux' && spell.slot === 'alternative' && a.hp === a.max && t < 1) return false
  return distance <= (spell.type === 'MOBILITY' ? 900 : a.melee ? 550 : Math.max(a.range, 1200)) && b.hp > 0
}

function act(a, team, enemies, t, rng, fight) {
  if (!a.hp || a.hidden > t || a.buff.stasis) return
  const b = closest(a, enemies, t)
  if (!b) return
  if (a.p.crest && a.crestReady <= t && gap(a, b) <= 1500) crest(a, b, t, team)
  if (!a.hp || !b.hp || a.ccUntil > t || a.buff.stasis) return
  move(a, b, t, fight.terrain)
  if (a.hidden > t) return
  const distance = gap(a, b)
  pulses(a, b, t, distance)
  const accuracy = a.settings.aim / 100
  if (t >= a.castReady && t >= a.silenceUntil) {
    const spell = a.spells.find((s) => canCast(a, s, b, t, distance))
    if (spell) {
      cast(a, b, spell, t, rng, accuracy, team, fight.minute)
      const channel = a.p.hero === 'eden' && spell.slot === 'ultimate' ? (a.melee ? 2.4 : 1) : 0
      a.castReady = t + Math.max(channel, 0.75)
      a.next = Math.max(a.next, t + Math.max(channel, 0.25))
      return
    }
  }
  if (a.next > t || distance > a.range || !b.hp) return
  const interval = attackInterval(a, t)
  a.next = Math.max(t - step, a.next) + interval
  a.attempts++
  if (rng() < accuracy - (b.settings.jumps ? 0.1 : 0)) basic(a, b, t, rng)
}

function summary(team) {
  const totals = {
    alive: 0,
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
    totals.alive += Number(a.hp > 0)
    totals.blinks += Number(a.blinked)
    totals.health += a.hp / a.max
  }
  return totals
}

export function skirmish(profiles, settings, seed) {
  const rng = sequence(seed)
  const actors = profiles.map((a, i) => {
    const side = Number(i >= profiles.length / 2)
    return combatant(a, i, side, settings.sides[side], rng)
  })
  const teams = [actors.slice(0, actors.length / 2), actors.slice(actors.length / 2)]
  for (let t = 0; t < settings.seconds; t += step) {
    for (const actor of actors) if (actor.hp > 0) upkeep(actor, t, step)
    // Shuffle initiative every tick so scoreboard position grants no priority.
    for (let i = actors.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      const swap = actors[j]
      actors[j] = actors[i]
      actors[i] = swap
    }
    for (const actor of actors) act(actor, teams[actor.side], teams[1 - actor.side], t, rng, settings)
    if (teams.some((team) => team.every((a) => a.hp <= 0))) break
  }
  const [ours, theirs] = teams.map(summary)
  const outcome = Math.sign(ours.alive - theirs.alive || ours.health - theirs.health)
  return { ours, theirs, score: 0.5 + 0.5 * outcome, elimination: !ours.alive || !theirs.alive }
}

function aggregate(results) {
  const means = (side) =>
    Object.fromEntries(
      Object.keys(results[0][side]).map((k) => [
        k,
        results.reduce((n, x) => n + x[side][k], 0) / results.length,
      ]),
    )
  const pct = (key) =>
    Math.round((results.reduce((sum, r) => sum + Number(r[key]), 0) * 100) / results.length)
  return { win: pct('score'), eliminated: pct('elimination'), ours: means('ours'), theirs: means('theirs') }
}

export function simulate(db, match, trials = 120) {
  const pair = duelSeats(match)
  const cache = new Map()
  const duels = [],
    team = []
  const rng = sequence(12702)
  for (let trial = 0; trial < trials; trial++) {
    const profiles = sampleTeams(db, match, rng).map((player, i) => {
      const key = `${i}:${player.hero}`
      if (!cache.has(key)) cache.set(key, profileFor(db, i === 0 ? { ...player, role: match.role } : player))
      return cache.get(key)
    })
    const seed = Math.imul(trial + 1, 2654435761) >>> 0
    team.push(skirmish(profiles, match.fight, seed))
    duels.push(
      skirmish(
        pair.map((i) => profiles[i]),
        match.fight,
        seed,
      ),
    )
  }
  return { team: aggregate(team), duel: aggregate(duels), trials }
}
