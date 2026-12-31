import { active, control, log, slow } from './hero-timing.js'
import { canDisplace, facing, gap, inPath, moveTo, projection } from './position.js'
import { soulHealth, soulTier } from './stats.js'

// Keep the existing estimated mobility range. The 1.12 patch gives
// reflection a 500-unit radius. Use that estimate for the armor aura too.
export const rushRange = 900
const auraRadius = 500
// Obelisk tracks its own counter in actor.souls.
const souls = (a) => a.reaperSouls ?? a.p.conditions.souls ?? 0

export function gainSoul(a) {
  const count = souls(a)
  if (!a.hp || count >= 9999) return
  a.reaperSouls = count + 1
  const health = soulHealth(count + 1) - soulHealth(count)
  a.max += health
  a.hp += health
  // Fighter profiles are shared across repeat trials.
  a.stats = { ...a.stats, health: a.stats.health + health }
  if (count === 39) a.stats.omnivamp = (a.stats.omnivamp ?? 0) + 5
  a.build = { ...a.build, total: a.stats }
  log(a, 'Reaper of Souls · Soul gained')
}

function shreds(a, target) {
  return a.p.hero === 'sevarog' && a.hp > 0 && souls(a) >= 80 && gap(a, target) <= auraRadius
}

export function soulAura(a, target) {
  if (shreds(a, target)) return true
  if (a.allies?.length > 1) for (const ally of a.allies) if (shreds(ally, target)) return true
  return false
}

// Use actual health lost, after armor and shields. Resolve like reflection
// from Razorback without generating another hit or a second reflection.
export function reflectSouls(a, attacker, lost, t, reflect) {
  if (souls(a) < 160) return
  const enemies = a.foes ?? attacker?.allies ?? (attacker ? [attacker] : [])
  for (const x of enemies)
    if (active(x, t) && !(x.stoneUntil > t) && gap(a, x) <= auraRadius) reflect(a, x, lost * 0.1, t)
}

export function sevarog({ a, b, t, r, slot, roll, enemies, area, repeat, rows, strike, effects, lock }) {
  const tier = soulTier(souls(a))
  const dir = facing(a, b)
  const pursuit = a.p.augment === 'unholy-pursuit'
  if (slot === 'alternative') {
    // Movement commits even on a missed aim roll. Test each hero against
    // the original segment, with an estimated 150-unit half-width.
    const origin = { x: a.x, y: a.y }
    moveTo(a, { x: (a.x ?? 0) + rushRange * dir.x, y: (a.y ?? 0) + rushRange * dir.y })
    log(a, 'Phantom Rush · dashed through')
    if (!roll()) return true
    let contacts = 0
    for (const x of enemies) {
      if (!active(x, t) || !inPath(origin, dir, x, 0, rushRange, 150)) continue
      lock(x, t)
      if (strike(x, t)) contacts++
    }
    if (pursuit) for (let i = 0; i < contacts; i++) gainSoul(a)
    return true
  }
  if (slot === 'ultimate') {
    if (!roll()) return true
    // 1.17.2 specifies a 425-unit reach and a 120-degree cone. No base
    // knockback distance is published, so estimate displacement at one reach.
    const reach = 425
    const grave = a.p.augment === 'gravebreaker'
    const displacement = reach * (grave ? 1.15 + 0.35 * tier : 1)
    for (const x of area(a, reach)) {
      if (projection(a, dir, x) < gap(a, x) * 0.5 || effects.blocked(x, t)) continue
      if (pursuit) a.cd.alternative = t
      strike(x, t)
      if (!x.hp || !canDisplace(x, t)) continue
      x.x += dir.x * displacement
      x.y = (x.y ?? 0) + dir.y * displacement
      log(a, grave ? 'Gravebreaker · Soul tier knockback' : 'Colossal Blow · knockback')
    }
    return true
  }
  if (slot === 'primary') {
    if (!roll()) return true
    for (const x of area(a, 550))
      if (projection(a, dir, x) >= 0 && strike(x, t) && x.hp) {
        if (a.p.augment === 'grim-harvest' && x.hp < x.max * 0.06) {
          effects.effect(a, x, x.hp, 'true', t)
          if (!x.hp) {
            if (x.takedownAt === t) {
              gainSoul(a)
              log(a, 'Grim Harvest · Siphon execute')
            }
            continue
          }
        }
        const amount = x.max * (0.016 + 0.002 * r)
        x.max -= amount
        x.hp = Math.min(x.hp, x.max)
        const gain = tier >= 3 ? 2 * amount : amount
        a.max += gain
        a.hp += gain
        log(a, 'Siphon stole maximum health')
        // Restore each side independently, including when the opponent dies.
        for (const actor of [a, x]) {
          actor.maxChanges ??= []
          actor.maxChanges.push({ until: t + 15, amount: actor === a ? -gain : amount })
        }
      }
  } else if (slot === 'secondary') {
    if (!roll()) return true
    const center = { x: b.x, y: b.y }
    for (const x of area(center, 400))
      if (strike(x, t)) {
        slow(x, t, 0.3, 2)
        repeat(16, 0.125, (time) => {
          if (gap(center, x) <= 400) return
          if (strike(x, time, rows[0], 0, 60 + 15 * r + 0.6 * (a.stats.magicalPower ?? 0)))
            control(a, x, time, 'stun', 1.4, effects.immobilize)
          return false
        })
      }
  } else return false
  return true
}
