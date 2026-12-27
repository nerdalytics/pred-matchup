import { active, log, value } from './hero-timing.js'
import { gap, travel } from './position.js'

// One fixed outer tower per encounter. See data/tower.md for the patch
// sources and estimates, including timing and the assumed starting line.
const range = 1600
const inside = (a, tower) => gap(a, tower) <= range

export function makeTower(terrain, minute = 0) {
  if (terrain !== 'ally-tower' && terrain !== 'enemy-tower') return
  const side = Number(terrain === 'enemy-tower')
  return {
    side,
    x: side ? 900 : -900,
    y: 0,
    base: 180 + 16 * Math.min(14, Math.max(0, Math.floor(minute / 2))),
    until: 0,
  }
}

export function towerArmor(a) {
  return a.tower && a.p.hero === 'terra' && !a.p.conditions.tower && inside(a, a.tower) ? 1.1 : 1
}

function exposed(a, tower, t) {
  return a && a.side !== tower.side && active(a, t) && !(a.stoneUntil > t) && inside(a, tower)
}

// The first diver to hurt a defender takes priority over an idle intruder.
// Further hits cannot oscillate the tower's aim between two attackers.
export function towerAggro(a, b, t) {
  const tower = a.tower
  if (
    !tower ||
    tower.until > t ||
    b.side !== tower.side ||
    !inside(b, tower) ||
    !exposed(a, tower, t) ||
    exposed(tower.aggressor, tower, t)
  )
    return
  tower.aggressor = a
}

export function suppressTower(a, t, rank) {
  const tower = a.tower
  if (!tower || tower.side === a.side || a.p.hero !== 'terra' || gap(a, tower) > 1650) return
  tower.until = Math.max(tower.until, t + 3.5 + 0.5 * rank)
  tower.aggressor = tower.target = undefined
  log(a, 'Unstoppable Force · tower disabled')
}

function replica(a, t) {
  if (
    a.p.hero !== 'aurora' ||
    a.replicaReady > t ||
    a.ccUntil > t ||
    a.silenceUntil > t ||
    a.rootUntil > t ||
    a.debuff.ground ||
    a.channelUntil > t ||
    a.airborne > t
  )
    return
  const hp = value(a, a, 'Replica health')
  if (!(hp > 0)) return
  a.replicaReady = t + 25
  log(a, 'Frozen Simulacrum · drew tower fire')
  return { owner: a, hp, until: t + 8 }
}

function victim(tower, actors, t) {
  if (tower.decoy?.until > t && tower.decoy.hp > 0) return tower.decoy
  if (!exposed(tower.aggressor, tower, t)) tower.aggressor = undefined
  let a = tower.aggressor
  if (!a && !tower.target?.owner && exposed(tower.target, tower, t)) a = tower.target
  if (!a) {
    for (const x of actors) if (exposed(x, tower, t) && (!a || gap(x, tower) < gap(a, tower))) a = x
  }
  if (a) {
    tower.decoy = replica(a, t)
    return tower.decoy ?? a
  }
}

export function towerTick(tower, actors, t, towerHit) {
  if (tower.until > t) return
  const target = victim(tower, actors, t)
  if (target !== tower.target) {
    tower.target = target
    tower.next = t + 0.25
  }
  if (!target || tower.next > t) return
  tower.next = t + 1.25
  if (!(target.rampUntil > t)) target.towerRamp = 0
  const raw = tower.base * (1 + 0.4 * target.towerRamp)
  target.towerRamp = Math.min(4, target.towerRamp + 1)
  target.rampUntil = t + 3
  if (target.owner) {
    target.hp = Math.max(0, target.hp - raw)
    const a = target.owner
    a.replicaShots = (a.replicaShots ?? 0) + 1
    return
  }
  const lost = towerHit(target, raw, t)
  target.towerShots = (target.towerShots ?? 0) + 1
  target.towerDamage = (target.towerDamage ?? 0) + lost
  log(target, 'Outer tower · took fire')
}

// Takedowns already refund 80% of Reaping Dash's remaining cooldown.
// Retreat along the escape bearing and spend a real dash only once ready.
export function towerRetreat(a, t, pace, onRetreatCast) {
  const tower = a.tower
  if (!tower || tower.side === a.side || a.p.hero !== 'feng-mao' || !(a.diveExitUntil > t)) return false
  if (!inside(a, tower)) {
    a.diveExitUntil = 0
    return false
  }
  if (a.rootUntil > t || a.ccUntil > t || a.channelUntil > t || a.buff.stasis) return true
  const dash = a.spells.find((s) => s.slot === 'alternative')
  if (
    dash &&
    !(a.castReady > t || a.silenceUntil > t || a.debuff.ground || a.cd.alternative > t) &&
    a.mana >= dash.cost
  ) {
    travel(a, tower, -900)
    a.mana -= dash.cost
    a.cd.alternative = t + dash.cooldown
    a.castReady = t + 0.75
    a.next = Math.max(a.next ?? 0, t + 0.25)
    a.casts++
    if (a.castsBySlot) a.castsBySlot.alternative = (a.castsBySlot.alternative ?? 0) + 1
    if (a.openingCasts?.length < 4) a.openingCasts.push({ slot: 'alternative', time: t - a.arrival })
    onRetreatCast?.(a, dash, t)
    log(a, 'Reaping Dash · tower retreat')
  } else travel(a, tower, -pace)
  return true
}
