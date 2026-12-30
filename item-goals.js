import { scoreGoal } from './goal-score.js'

export const goalLabels = {
  overpower: 'Overpower enemy',
  burst: 'Burst damage',
  sustain: 'Sustain',
  defend: 'Survive burst',
  // Published match links already use 'tank' for Anti-tank.
  tank: 'Anti-tank',
  frontline: 'Tank',
  support: 'Support',
  utility: 'Utility',
}

function describe(db, { order, seconds, peak, foes, tank }) {
  const tankName = tank?.example
    ? 'example tank (Steel)'
    : (db.heroes.get(tank?.hero)?.name ?? 'custom target')
  const versus = tank
    ? `${tankName} · ${Math.round(tank.health)} HP`
    : foes.length === 1
      ? db.heroes.get(foes[0]).name
      : foes.length
        ? `${foes.length} enemies`
        : order === 'defend' || order === 'frontline'
          ? 'mixed damage'
          : 'no armor'
  const focus =
    order === 'support'
      ? ' · Nearby ally'
      : order === 'utility' && !foes.length
        ? ' · No enemies entered'
        : ` vs ${versus}`
  const context = `${seconds}s${focus}${peak ? ' · Lv 18' : tank?.example ? ' · target Lv 18' : ''}`
  return context
}

export function goalLabel(db, { gain, scope }) {
  const { order } = scope
  const unit = { sustain: ' HP/s', support: ' aid/s', utility: ' utility pts' }[order]
  const n = Number(gain.toFixed(1))
  const label =
    (n > 0 ? '+' : n < 0 ? '−' : '') +
    Math.abs(n) +
    (unit ?? (order === 'frontline' ? '% effective HP' : order === 'defend' ? '% durability' : '% damage'))
  return { gain, label, context: describe(db, scope) }
}

const cache = new WeakMap()
export function itemGoal(db, input, seat, order) {
  const goal = scoreGoal(db, input, seat, order)
  if (!goal) return null
  if (!cache.has(goal))
    cache.set(goal, {
      context: describe(db, goal.scope),
      evaluate: (slot, entry) => goalLabel(db, goal.evaluate(slot, entry)),
      value: goal.value,
    })
  return cache.get(goal)
}
