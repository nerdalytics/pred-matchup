import { blocked } from './match.js'
import { draftTurn } from './ranked.js'
import { currentForm, winBonus } from './ranked-form.js'
import { rankItems, signals } from './item-priority.js'
import { fitLabel, itemReason, sourceName } from './item-reasons.js'
import { goalLabel } from './item-goals.js'

export { isCandidate } from './item-priority.js'
export { canProtectAlly } from './item-impact.js'

export function suggestHeroes(db, match) {
  const form = currentForm(db, match)
  const allies = signals(db, match.players.slice(1, 5))
  const enemy = signals(db, match.players.slice(5))
  const order = db.strategy.starters[match.role]
  const { laterEnemies } = draftTurn(match)
  const candidates = []
  for (const entry of db.heroes.values()) {
    if (
      !entry.roles.includes(match.role) ||
      blocked(match, entry.id, 0) ||
      entry.id === match.players[0].hero
    )
      continue
    const has = (tag) => entry.tags.includes(tag)
    const idx = order.indexOf(entry.id)
    let score = (idx < 0 ? 0 : (order.length - idx) / order.length) + winBonus(form, entry.id)
    // A small blind-pick bonus fades as the enemy runs out of replies.
    // Never invent an opponent or a lane for an unrevealed pick.
    if (laterEnemies) {
      if (has('cc')) score += laterEnemies / 10
      if (['mobile', 'peel', 'shield', 'tank'].some(has)) score += laterEnemies / 10
    }
    let reason = entry.hint
    let strongest = 0
    function fit(condition, weight, text) {
      if (!condition) return
      score += weight
      if (weight > strongest) {
        reason = text
        strongest = weight
      }
    }
    const dive = enemy('dive')
    const tank = enemy('tank').count ? enemy('tank') : enemy('health')
    const mobile = enemy('mobile')
    const poke = enemy('poke')
    fit(dive.count && has('peel'), 3 + dive.count, `Peel when ${sourceName(db, dive.source)} dives in.`)
    fit(dive.count && has('mobile'), 2.5, `Stay out of reach when ${sourceName(db, dive.source)} dives.`)
    fit(
      mobile.count && has('cc'),
      2 + mobile.count,
      `Use control to pin down ${sourceName(db, mobile.source)}.`,
    )
    fit(
      tank.count && (has('shred') || has('attacks')),
      (has('shred') ? 3 : 1) + tank.count,
      `Keep pressure on ${sourceName(db, tank.source)} in longer fights.`,
    )
    fit(
      poke.count && (has('engage') || has('dive')),
      2 + poke.count,
      `Close the gap on ${sourceName(db, poke.source)} before the next volley.`,
    )
    fit(
      enemy('burst').count && (has('tank') || has('shield')),
      2.5,
      `Absorb the opening burst from ${sourceName(db, enemy('burst').source)}.`,
    )
    fit(
      enemy('scaling').count && (has('burst') || has('poke')),
      1.8,
      `Pressure ${sourceName(db, enemy('scaling').source)} before they scale.`,
    )
    fit(
      allies('physical').count >= 2 && !allies('magical').count && has('magical'),
      3,
      'Add magic damage to a physical lineup.',
    )
    fit(
      allies('magical').count >= 2 && !allies('physical').count && has('physical'),
      3,
      'Add physical damage to a magic-heavy lineup.',
    )
    fit(
      allies('attacks').count && has('peel'),
      2.3,
      `Keep ${sourceName(db, allies('attacks').source)} free to attack.`,
    )
    fit(
      allies('cc').count && has('burst'),
      2,
      `Follow ${sourceName(db, allies('cc').source)}’s control with burst damage.`,
    )
    fit(
      allies('poke').count && !allies('tank').count && has('tank'),
      2,
      `Hold the front line for ${sourceName(db, allies('poke').source)}.`,
    )
    fit(
      allies('allyHeal').count && has('attacks'),
      1.5,
      `Stay in the fight with healing from ${sourceName(db, allies('allyHeal').source)}.`,
    )
    candidates.push({ entry, reason, score })
  }
  return candidates.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name, 'en'))
}

const answerNames = {
  antiheal: 'anti-heal',
  antiShield: 'anti-shield',
  antiCrit: 'crit protection',
  antiAttack: 'basic attack protection',
  physicalPen: 'physical penetration',
  magicPen: 'magic penetration',
  antiHealth: 'damage against high HP',
  cleanse: 'cleanse',
  tenacity: 'tenacity',
  peel: 'peel',
  shield: 'shielding',
  heal: 'sustain',
  armor: 'physical armor',
  magicResist: 'magical armor',
}

// Render copies only. The cached numerical shortlist is shared with the simulator.
export function suggestItems(db, ...args) {
  return rankItems(db, ...args).map((pick) => {
    const explain = (answer) => ({
      ...answer,
      reason: itemReason(db, pick.entry, answer),
      ...(answer.goal && { goal: goalLabel(db, answer.goal) }),
    })
    const result = explain(pick)
    result.answers = pick.answers.map(explain)
    if (pick.fit) result.fit = fitLabel(pick.fit)
    if (pick.swaps) {
      result.swaps = pick.swaps.map((option) => ({
        ...explain(option),
        lost: option.lost.map((key) => answerNames[key]),
      }))
      result.swap = pick.swap ? result.swaps[0] : null
    }
    return result
  })
}
