import { profileNames } from './tournament-profiles.js'
import { projectBuild } from './progression-rules.js'
import { profileFor } from './fight-profile.js'
import { sequence, skirmish } from './fight.js'
import { fightSettings, player } from './match-rules.js'
import { purchasesAt } from './progress-timeline.js'

const stages = {
  early: { duration: 8, level: 6 },
  mid: { duration: 18, level: 12 },
  late: { duration: 30, level: 18 },
  behind: { duration: 30, level: 15, factor: 0.6 },
}

// Each stage starts at the beginning of the match. Applying the completed
// build and then reducing its level would keep future stacks and evolutions.
export function evolutionProfile(db, input, stage) {
  const { duration, level, factor = 1 } = stages[stage]
  let items = input.items
  if (stage === 'behind') items = items.slice(0, 4).concat('', '')
  else if (stage !== 'late') items = purchasesAt(db, items, duration, factor)
  const options = { saved: player(input.hero), minute: 0, role: input.role, duration, level }
  const projected = projectBuild(db, { ...input, items }, options, factor)
  return profileFor(db, projected.player)
}

const support = {
  seats: [0, 1, 5, 6],
  plans: { 0: { style: 'protect', aid: 1 }, 5: { target: 1 }, 6: { target: 1 } },
}
// Keep fighter-level mitigation accounting for the two duelists.
const tank = { seats: [0, 5], plans: {} }
const mixed = {
  seats: [0, 1, 5, 6],
  plans: { 0: { style: 'pressure' }, 5: { target: 0 }, 6: { target: 0 } },
}
const lineups = { support, tank, 'tank-mixed': mixed }
const fraction = (n) => Math.min(1, Math.max(0, n))

function points(goal, profiles, { score, ours, theirs, fighters }) {
  const me = profiles[0]
  if (goal === 'support') {
    const aid = fighters[0].aid.find((link) => link.seat === 1)
    const given = aid ? aid.healing + aid.shielding : 0
    return 0.4 * score + 0.2 * Number(fighters[1].survived) + 0.4 * fraction(given / profiles[1].stats.health)
  }
  if (goal === 'tank' || goal === 'tank-mixed') {
    const self = fighters[0]
    const teamSize = goal === 'tank' ? 1 : 2
    return (
      0.4 * score +
      0.2 * Number(self.survived) +
      0.2 * fraction(ours.health / teamSize) +
      0.2 * fraction(self.absorbed / me.base.health)
    )
  }
  if (goal === 'burst' || goal === 'anti-tank') return 0.5 * score + 0.5 * fraction(1 - theirs.health)
  if (goal === 'sustain')
    return 0.5 * score + 0.25 * fraction(ours.health) + 0.25 * fraction(ours.healing / me.stats.health)
  return 0.7 * score + 0.3 * fraction((1 + ours.health - theirs.health) / 2)
}

// The same two partners face every candidate on a given seed. Prefer carries
// and distinct heroes, allowing mirrors only for very small test rosters.
function partner(roster, excluded, rng) {
  const available = roster.filter((p) => !excluded.includes(p.hero))
  const carries = available.filter((p) => p.role === 'Carry')
  const choices = carries.length ? carries : available
  return choices[Math.floor(rng() * choices.length)]
}

// Choose the second attacker before assigning the ally. Hybrid rivals already
// have a physical tag, so pair them with a mage. Use catalogue order so the
// report can reproduce each partner without regenerating the opening builds.
export function mixedPartner(db, candidateHero, opponentHero, seed) {
  const physical = db.heroes.get(opponentHero).tags.includes('physical')
  const wanted = physical ? 'magical' : 'physical'
  const other = physical ? 'physical' : 'magical'
  const build = physical ? 'mage' : 'marksman'
  const available = [...db.heroes.values()].filter((h) => h.id !== candidateHero && h.id !== opponentHero)
  const tagged = available.filter((h) => h.tags.includes(wanted))
  const pure = tagged.filter((h) => !h.tags.includes(other))
  const specialists = pure.filter((h) => h.build === build)
  const choices = [specialists, pure, tagged, available].find((list) => list.length)
  return choices?.[Math.floor(sequence(seed)() * choices.length)].id
}

export function evolutionFights(db, groups, seconds) {
  const roster = groups.map((group) => group[0].player)
  const opponents = new Map(groups.map((group) => [group[0].player.hero, group]))
  const field = { heroes: new Map([...db.heroes].filter(([id]) => opponents.has(id))) }
  const settings = Object.fromEntries(
    Object.entries(stages).map(([stage, { duration }]) => [
      stage,
      fightSettings({ seconds, minute: duration }),
    ]),
  )
  const burst = { ...settings.late, seconds: 5 }
  const sustain = { ...settings.late, seconds: Math.max(30, settings.late.seconds) }
  // Only immutable builds are keys. Old generations can be collected while
  // frequently used opponents retain their projections across all trials.
  const cache = new WeakMap()
  function profile(p, stage = 'late') {
    if (!cache.has(p)) cache.set(p, {})
    const snapshots = cache.get(p)
    snapshots[stage] ??= evolutionProfile(db, p, stage)
    return snapshots[stage]
  }
  return (candidate, opponentHero, goal, seed, winner) => {
    if (goal === 'opponent' && winner?.hero !== opponentHero)
      throw new Error('Counter requires the opposing hero’s winning build.')
    const group = opponents.get(opponentHero)
    const rival =
      goal === 'anti-tank' ? group.find(({ name }) => name.split(' · ').includes(profileNames.frontline)) : group[0]
    if (!rival) throw new Error('An anti-tank trial requires a Tank opponent build.')

    function paired(stage) {
      const profiles = [profile(candidate, stage)]
      const enemy = profile(goal === 'opponent' ? winner : rival.player, stage === 'behind' ? 'late' : stage)
      const team = lineups[goal]
      if (team === mixed) {
        const id = mixedPartner(field, candidate.hero, opponentHero, seed)
        const foe = opponents.get(id)?.[0].player ?? candidate
        const ally = partner(roster, [candidate.hero, opponentHero, foe.hero], sequence(seed)) ?? rival.player
        profiles[1] = profile(ally)
        profiles[5] = enemy
        profiles[6] = profile(foe)
      } else if (team === support) {
        const rng = sequence(seed)
        const others = [candidate.hero, opponentHero]
        const ally = partner(roster, others, rng) ?? rival.player
        const foe =
          partner(roster, [...others, ally.hero], rng) ?? roster.find((p) => p.hero !== opponentHero)
        profiles[1] = profile(ally)
        profiles[5] = enemy
        profiles[6] = profile(foe)
      } else if (team === tank) profiles[5] = enemy
      else profiles[1] = enemy
      const fight = goal === 'burst' ? burst : goal === 'sustain' ? sustain : settings[stage]
      const trial = (reverse) => points(goal, profiles, skirmish(profiles, fight, seed, team, { reverse }))
      return (trial(false) + trial(true)) / 2
    }

    if (goal === 'scaling') return (paired('early') + paired('mid') + paired('late')) / 3
    return paired(goal === 'comeback' ? 'behind' : 'late')
  }
}
