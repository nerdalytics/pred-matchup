import { isCandidate, suggestItems } from './advice.js'
import { synergyPairs } from './build-synergies.js'
import {
  basicCritRate,
  critChance,
  critDamage,
  imperatorPoints,
  plasmaStacks,
  plasmaDuration,
} from './critical.js'
import { ashRefund } from './fight-items.js'
import { fightRanks, profileFor } from './fight-profile.js'
import { deferManta } from './item-growth.js'
import { itemFit } from './item-fit.js'
import { newMatch } from './match.js'

const contains = (player, pair) => pair.items.every((id) => player.items.includes(id))

const percent = (fraction) => `${Number((fraction * 100).toFixed(1))}%`

// Show the marginal benefit of Precision at the proposed build's crit
// chance, separate from the item's power and 20 points of chance.
export function interactions(db, player) {
  const shown = new Set()
  const reasons = []
  const plasma = player.items.includes('plasma-blade') && !player.minors.includes('cursed-corrupted')
  if (plasma || player.items.includes('imperator') || player.items.includes('ashbringer')) {
    const profile = profileFor(db, { ...player, level: 18 })
    const rate = basicCritRate(profile.p, critChance(profile))
    const opening = plasma ? 'opening ' : ''
    if (plasma) {
      const full = basicCritRate(
        profile.p,
        critChance({ ...profile, plasma: plasmaStacks, stackUntil: plasmaDuration }),
      )
      const ramp =
        rate < full
          ? `Plasma Blade raises basic crit chance from ${percent(rate)} to ${percent(full)} after ${plasmaStacks} hero hits. Keep hitting within ${plasmaDuration}s to maintain stacks.`
          : 'Basic crit chance is already capped before Plasma Blade gains stacks.'
      const grim =
        player.hero === 'grim-exe' ? ' Assault scales with both power stats and its bonus can crit.' : ''
      reasons.push(ramp + grim)
    }
    if (player.items.includes('imperator') && rate > 0) {
      const damage = critDamage(profile.p)
      reasons.push(
        `Imperator raises crit damage from ${damage - imperatorPoints}% to ${damage}%. With ${percent(rate)} ${opening}basic crits, Precision alone adds ${percent((rate * imperatorPoints) / 100)} of a normal hit on average before armor.`,
      )
      shown.add('imperator')
    }
    if (player.items.includes('ashbringer') && profile.spells.some((s) => s.slot !== 'ultimate'))
      reasons.push(
        `Ashbringer refunds ${percent(ashRefund(0))} of remaining basic cooldowns on a hit and ${percent(ashRefund(1))} on a crit. With ${percent(rate)} ${opening}basic crits, that averages ${percent(ashRefund(rate))} per full-strength hit.`,
      )
  }
  for (const pair of synergyPairs(db, player)) {
    if (!contains(player, pair) || shown.has(pair.items[0])) continue
    shown.add(pair.items[0])
    reasons.push(pair.reason)
  }
  return reasons.slice(0, 4)
}

// Insert a whole interaction at once. Enumerate the outgoing slots, not the
// purchase order. Removing both before checking conflicts allows replacing
// an exclusive passive, while a recorded copy can never be displaced.
function combinations(db, locked, plan, required) {
  const { player } = plan
  const add = [...new Set(required)].filter((id) => !player.items.includes(id))
  if (!add.length) return [plan]
  const available = player.items.flatMap((id, i) => (!locked[i] && !required.includes(id) ? [i] : []))
  const result = []
  function choose(start, slots) {
    if (slots.length < add.length) {
      const remaining = add.length - slots.length
      for (let i = start; i <= available.length - remaining; i++) choose(i + 1, [...slots, available[i]])
      return
    }
    const candidate = { ...player, items: player.items.slice() }
    for (const slot of slots) candidate.items[slot] = ''
    for (const [i, id] of add.entries()) {
      if (!isCandidate(db, candidate, db.items.get(id))) return
      candidate.items[slots[i]] = id
    }
    result.push({ ...plan, player: candidate })
  }
  choose(0, [])
  return result
}

// Keep the most useful supporting purchases when inserting a pair. With no
// explicit combat goal, reuse the hero's stat and kit priorities. Each
// candidate is measured once, even when the value function runs a rotation.
function fitValue(db, player) {
  const fit = itemFit(db, player)
  return (p) => p.items.reduce((sum, id) => sum + fit(db.items.get(id)), 0)
}

function best(options, value) {
  let choice, score
  for (const candidate of options) {
    const current = value(candidate.player)
    if (!choice || current > score) {
      choice = candidate
      score = current
    }
  }
  return choice
}

// Rebuild around both purchases together, independently of the original
// six. A projected match can contain all ten players' finished builds.
// Keep that snapshot untouched and rank against a new inventory per pair.
function seeded(db, saved, plan, pair, projected, seat, value) {
  const player = {
    ...plan.player,
    items: saved.items.slice(),
    level: 18,
    ranks: fightRanks(plan.player, true),
  }
  for (const id of pair.items) {
    if (player.items.includes(id)) continue
    const slot = player.items.indexOf('')
    if (slot < 0 || !isCandidate(db, player, db.items.get(id))) return
    player.items[slot] = id
  }
  const match = { ...projected, players: projected.players.with(seat, player) }
  for (const [slot, id] of player.items.entries()) {
    if (id) continue
    const options = suggestItems(db, match, seat, undefined, saved)
    if (!options.length) return
    let pick = options[0].entry.id
    if (value) {
      // A full goal ranking would run over a hundred rotations at each
      // step. Keep the hero shortlist and all legal purchases from the
      // original goal-specific plan, including unconventional choices.
      const pool = options.filter(({ entry }, rank) => rank < 8 || plan.player.items.includes(entry.id))
      const candidates = pool.map(({ entry }) => ({
        player: { ...player, items: player.items.with(slot, entry.id) },
      }))
      pick = best(candidates, value).player.items[slot]
    }
    player.items[slot] = pick
  }
  return { ...plan, player: { ...plan.player, items: player.items } }
}

const key = (option) => option.player.items.toSorted().join(',')

// For each interaction compare its own supporting set with the strongest
// legal insertion into the original plan. Slot permutations count only once.
export function pairOptions(db, saved, plan, value, projected = newMatch(), seat = 0) {
  const pairs = []
  const candidates = []
  const uses = new Map()
  if (!saved.items.includes('')) return { pairs, candidates }
  const hero = seat === 0 ? { ...plan.player, role: projected.role } : plan.player
  const score = value ?? fitValue(db, hero)
  const seen = new Set()
  // All fully recorded interactions share the very same starting inventory.
  // Rebuild around them once so they don't crowd out new purchases.
  const deferred = !saved.items.includes('manta-scythe') && deferManta(db, saved, hero.role)
  const interactions = synergyPairs(db, hero).filter(
    (pair) => !deferred || !pair.items.includes('manta-scythe'),
  )
  const held = interactions.find((pair) => contains(saved, pair))
  const optionsToTest = interactions.filter((pair) => !contains(saved, pair))
  if (held) optionsToTest.unshift(held)
  for (const pair of optionsToTest) {
    if (pair.items.some((id) => !saved.items.includes(id) && uses.get(id) >= 2)) continue
    const options = combinations(db, saved.items, plan, pair.items)
    if (!options.length) continue
    for (const id of pair.items) uses.set(id, (uses.get(id) ?? 0) + 1)
    pairs.push(pair)
    const rebuilt = seeded(db, saved, plan, pair, projected, seat, value)
    if (rebuilt && !seen.has(key(rebuilt))) {
      seen.add(key(rebuilt))
      candidates.push(rebuilt)
    }
    const inserted = best(
      options.filter((option) => !seen.has(key(option))),
      score,
    )
    if (inserted) {
      seen.add(key(inserted))
      candidates.push(inserted)
    }
    if (pairs.length === 6) break
  }
  return { pairs, candidates }
}

// Preserve a successful interaction while adding another. This also handles
// overlapping pairs (three items), and a pair completed by a locked purchase.
export function extendPairs(db, saved, plan, pairs, value) {
  const keep = pairs.find((pair) => !contains(saved, pair) && contains(plan.player, pair))
  const score = value ?? fitValue(db, plan.player)
  const variants = []
  for (const pair of pairs) {
    if (contains(plan.player, pair)) continue
    const ids = [...(keep?.items ?? []), ...pair.items]
    const options = combinations(db, saved.items, plan, ids)
    if (!options.length) continue
    variants.push(best(options, score))
  }
  return variants
}
