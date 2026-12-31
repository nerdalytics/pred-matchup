import { gap, moveTo, travel } from './position.js'

// Omeda 1.9, Basic Attack Combat Penalty. Eden has one row for both
// stances. A few minimal catalogues don't include movement data.
export function attackMovement(db, p, melee) {
  const stat = db.movement?.heroes?.[p.hero]?.find((r) => r.label === 'Basic attack move penalty')
  const base = typeof stat?.value === 'number' ? stat.value : melee ? 30 : 35
  const factor =
    p.items.includes('bandits-toll') && !p.minors.includes('broken-wings') ? (melee ? 0.5 : 0.8) : 1
  // 1.12 supplies only Nova Repeater's endpoints. Interpolate by level.
  // Its former 0.9s duration is a proxy for the other basics (question 179).
  const duration = p.hero === 'eden' && !melee ? 0.8 - (0.4 * (p.level - 1)) / 17 : 0.9
  return { penalty: (base * factor) / 100, duration }
}

export function startAttackMovement(a, t) {
  // Lock in the attack's stance. Subsequent attempts refresh without stacking.
  a.attackSlow = a.attackMovement.penalty
  a.attackSlowUntil = t + a.attackMovement.duration
}

export function attackPace(a, t, step) {
  // Walking is resolved before this tick's attacks. Only penalize the part
  // of the elapsed step for which the previous attack was still slowing us.
  const remaining = a.attackSlowUntil - (t - step)
  const fraction = remaining > 0 ? Math.min(1, remaining / step) : 0
  const bonus = a.fourthSpeedUntil >= t ? (a.fourthSpeed ?? 0) : 0
  return (1 + bonus) * (fraction ? 1 - a.attackSlow * fraction : 1)
}

// Stay a little inside firing range. If a closer melee hero dives a shooter
// focusing someone else, step away from the diver without losing the target.
export function keepDistance(a, target, range, pace, t) {
  if (a.melee || a.settings.kite === false || pace <= 0) return
  const preferred = range * 0.9
  let threat = target
  let distance = gap(a, target)
  for (const foe of a.foes) {
    if (!foe.melee || !foe.hp || foe.hidden > t || foe.buff.stasis) continue
    const d = gap(a, foe)
    if (d < distance) {
      threat = foe
      distance = d
    }
  }
  if (distance >= preferred) return
  // Leave room for a ranged opponent to backpedal during a telegraphed
  // combo. A melee diver still takes priority over holding position.
  // Giving ground to a longer-ranged shooter also gives them a free hit.
  if (!threat.melee && (target.range > range || (a.setup?.target === target && a.setup.until > t))) return
  const retreat = Math.min(pace, preferred - distance)
  if (threat === target) return travel(a, target, -retreat)
  // Limit the retreat to the intersection with the circle around the
  // selected target. A focus order always takes priority over retreating.
  const dx = distance ? (a.x - threat.x) / distance : a.side ? 1 : -1
  const dy = distance ? (a.y - threat.y) / distance : 0
  const x = a.x - target.x
  const y = a.y - target.y
  const along = dx * x + dy * y
  const margin = Math.max(0, range * range - x * x - y * y)
  const limit = Math.sqrt(along * along + margin) - along
  const length = Math.min(retreat, limit)
  moveTo(a, { x: a.x + dx * length, y: a.y + dy * length })
}
