import { applyControl, cleanse } from './cc.js'
import {
  crestArea,
  crestFields,
  crestHit,
  crestTick,
  grant,
  impair,
  living,
  pinned,
  slow,
} from './crest-events.js'
import { blessingPower } from './fight-blessings.js'
import { gap, travel } from './position.js'

export { crestCoverage } from './crest-coverage.js'
export { crestHit, crestTick }

// Patch 1.19.1. See data/crest-paths.md for power bases, hit assumptions
// and timing policies. The fight loop owns cooldowns and expiring effects.
const physical = (actor) =>
  (actor.stats.physicalPower ?? 0) * (1 + (actor.buff.power ?? 0) + (actor.linkPower ?? 0)) +
  blessingPower(actor, 'physical') +
  (actor.itemPower ?? 0) +
  (actor.ortusPower ?? 0) +
  (actor.anthem ?? 0) +
  (actor.mosh ?? 0)
const magical = (actor) =>
  (actor.stats.magicalPower ?? 0) * (1 + (actor.linkPower ?? 0)) +
  (actor.obeliskPower ?? 0) +
  (actor.itemMagic ?? 0) +
  blessingPower(actor, 'magical')
const bonusPower = (actor) => Math.max(0, physical(actor) - (actor.base.physicalPower ?? physical(actor)))
const bonusHealth = (actor) => Math.max(0, actor.max - (actor.base.health ?? actor.max))
const low = (actor, fraction) => actor.hp <= actor.max * fraction

function impaired(actor, time) {
  const d = actor.debuff
  return (
    actor.ccUntil > time ||
    actor.rootUntil > time ||
    actor.silenceUntil > time ||
    actor.slowUntil > time ||
    actor.blight > time ||
    Boolean(d.ground || d.weaken || d.expose || d.magicExpose)
  )
}

// Each activation describes one targeted hit or one timed effect. A null
// result reserves the active for a later tick without starting its cooldown.
const actions = {
  pacifier(actor, target, time) {
    const execute = target.hp < target.max * 0.2
    if (!execute && time < 3 && !(actor.recastUntil > time)) return null
    return { cooldown: 135, kind: 'physical', damage: (30 + 0.25 * bonusPower(actor)) * (execute ? 2.5 : 1) }
  },
  liberator(actor, _target, time) {
    if (!impaired(actor, time) && !low(actor, 0.5)) return null
    return { cooldown: 180, cleanse: true, shield: 80 + bonusPower(actor), shieldSeconds: 2.5 }
  },
  eviscerator(actor) {
    return { cooldown: 90, duration: 6, buff: { speed: 20, omnivamp: 8, onHit: 0.1 * physical(actor) } }
  },
  exodus(actor) {
    return {
      cooldown: 100,
      kind: 'magical',
      damage: 90 + 0.8 * bonusPower(actor),
      stun: 0.1,
      enemyBuff: { expose: 0.2, owner: actor },
      enemyDuration: 1,
    }
  },
  nex(actor, _target, time) {
    return {
      cooldown: 90,
      kind: 'physical',
      damage: bonusPower(actor) + (actor.sow ?? []).reduce((n, s) => n + (s.until > time ? s.amount : 0), 0),
    }
  },
  ortus() {
    return { cooldown: 90, duration: 7, buff: { power: 0.1, crestMove: 0.2 } }
  },
  witchstalker(actor, target, time) {
    const cleanse = impaired(actor, time)
    if (!cleanse && !low(actor, 0.5)) return null
    const damage = target.max * (cleanse ? 0.08 : 0.04)
    return {
      cooldown: 165,
      cleanse: true,
      kind: 'true',
      damage,
      heal: damage,
      empowered: cleanse ? 0.08 : 0.04,
    }
  },
  'abyssal-dart'(actor) {
    return { cooldown: 90, kind: 'physical', damage: 80 + 0.2 * bonusPower(actor), extraTrue: 10 }
  },
  brutallax(actor, _target, time) {
    if (!impaired(actor, time)) return null
    return { cooldown: 165, cleanse: true, duration: 4, buff: { tenacity: 100 } }
  },
  'iceskorn-talons'() {
    return { cooldown: 45, team: true, duration: 3, buff: { power: 0.12, crestMove: 0.12 } }
  },
  judgement(actor) {
    if (!low(actor, 0.8)) return null
    return {
      cooldown: 24 - 14 * ((actor.p.level - 1) / 17),
      kind: 'magical',
      damage: 70 + 0.4 * physical(actor),
      heal: 0.3 * bonusPower(actor) + 0.08 * (actor.max - actor.hp),
    }
  },
  gravitum(actor) {
    return {
      cooldown: 100,
      kind: 'true',
      damage: 80 + 0.2 * bonusPower(actor),
      enemyBuff: { ground: true },
      enemyDuration: 2,
    }
  },
  epoch(actor) {
    if (!low(actor, 0.25)) return null
    return { cooldown: 165, duration: 2.5, buff: { stasis: true } }
  },
  soulbearer(actor) {
    if (!low(actor, 0.8)) return null
    return {
      cooldown: 120,
      shield: 80 + 0.3 * magical(actor) + 0.05 * (actor.stats.mana ?? 0),
      shieldSeconds: 8,
      duration: 8,
      buff: { magicalLifesteal: 20, crestMove: 0.1 },
    }
  },
  'time-flux-band'() {
    return { cooldown: 120, duration: 4, buff: { reset: true, crestMove: 0.15 } }
  },
  voidgazer(actor) {
    return {
      cooldown: 90,
      kind: 'magical',
      damage: 100 + 0.35 * magical(actor),
      enemyBuff: { expose: 0.15, owner: actor },
      enemyDuration: 3,
    }
  },
  obelisk(actor) {
    const souls = (actor.p.conditions?.obeliskSouls ?? 0) + (actor.souls ?? 0)
    return { cooldown: 12, kind: 'magical', damage: 50 + 0.15 * magical(actor) + 6 * souls }
  },
  tempest(actor) {
    return { cooldown: 90, duration: 7, buff: { pulse: 15 + 0.15 * magical(actor) } }
  },
  typhoon(actor, _target, time) {
    if (!(actor.cycloneUntil > time) || actor.cyclone < 4) return null
    return { cooldown: 45 }
  },
  'winters-fury'(actor) {
    return {
      cooldown: 105,
      kind: 'magical',
      damage: 100 + 0.2 * magical(actor),
      enemyBuff: { magicExpose: 0.1 },
      enemyDuration: 3,
    }
  },
  'nyr-warboots'(actor) {
    if (!low(actor, 0.8)) return null
    return { cooldown: 75, duration: 5, buff: { regen: 0.03 * actor.max } }
  },
  razorback() {
    return { cooldown: 100, duration: 5, buff: { armor: 0.2, reflect: 0.15 } }
  },
  'saphirs-mantle'(actor) {
    return { cooldown: 75, kind: 'true', damage: 60 + 0.0125 * bonusHealth(actor) }
  },
  'gamma-gloop'(actor) {
    return {
      cooldown: 120,
      kind: 'magical',
      damage: 80 + 0.03 * bonusHealth(actor),
      enemyBuff: { ground: true },
      enemyDuration: 1.5,
    }
  },
  reclamation(actor, _target, time, allies = []) {
    if (!impaired(actor, time) && !allies.some((ally) => ally.hp > 0 && impaired(ally, time))) return null
    return { cooldown: 180, team: true, cleanse: true }
  },
  silentium(actor) {
    return {
      cooldown: 135,
      silence: 0.75,
      kind: 'magical',
      damage: 50 + 0.2 * magical(actor) + 0.2 * bonusPower(actor),
    }
  },
  tranquility(actor, _target, _time, allies = []) {
    if (!low(actor, 0.8) && !allies.some((x) => x.hp > 0 && low(x, 0.8))) return null
    return {
      cooldown: 40,
      team: true,
      heal: 150 + 0.7 * magical(actor),
      duration: 2,
      buff: { reduction: 0.1 },
    }
  },
  'pygmy-dust'() {
    return { cooldown: 120, enemyBuff: { weaken: 0.3 }, enemyDuration: 3.5 }
  },
  leafsong() {
    return { cooldown: 100, team: true, buff: { crestMove: 0.3, slowImmune: true }, duration: 4 }
  },
  'rift-walkers'() {
    return { cooldown: 120 }
  },
  florescence(actor, _target, _time, allies = []) {
    if (!low(actor, 0.4) && !allies.some((x) => x.hp > 0 && low(x, 0.4))) return null
    return { cooldown: 65 }
  },
  sanctification(actor, _target, _time, allies = []) {
    if (!low(actor, 0.8) && !allies.some((x) => x.hp > 0 && low(x, 0.8))) return null
    return {
      cooldown: 120,
      team: true,
      shield: 150 + 0.08 * actor.max,
      shieldSeconds: 3,
    }
  },
}

export const combatCrests = new Set(Object.keys(actions))

export function crestAction(actor, target, time, allies) {
  const { crest } = actor.p
  if (time < actor.crestReady || !combatCrests.has(crest)) return null
  return actions[crest](actor, target, time, allies)
}

const dashes = new Set(['nex', 'pacifier', 'rift-walkers', 'typhoon'])
const radius = {
  'abyssal-dart': 2350,
  gravitum: Infinity,
  'gamma-gloop': 550,
  judgement: 550,
  'saphirs-mantle': 550,
  'iceskorn-talons': 700,
  'rift-walkers': 1025,
  nex: 950,
  tempest: 900,
}

function aid(a, t, action, allies, { heal, protect }) {
  for (const ally of action.team ? allies : [a]) {
    if (!ally.hp) continue
    if (action.cleanse) cleanse(ally, t)
    if (action.heal) heal(ally, action.heal, t, a)
    if (action.shield) {
      const pos = ally.shields.length
      protect(ally, action.shield, t + action.shieldSeconds, a, t)
      if (a.p.crest === 'sanctification' && ally.shields[pos]) ally.shields[pos].sanctified = true
    }
    if (action.buff) grant(ally, action.buff, t + action.duration, a.p.crest)
  }
}

export function activateCrest(a, b, t, allies, enemies, effects) {
  const id = a.p.crest
  if (!combatCrests.has(id) || a.restrainUntil > t || a.buff.stasis || !a.hp) return
  if (gap(a, b) > (radius[id] ?? 1500) || (dashes.has(id) && pinned(a, t))) return
  const nearby = allies.filter((x) => x.hp && gap(a, x) <= 1000)
  const action = crestAction(a, b, t, nearby)
  if (!action || ((a.ccUntil > t || a.silenceUntil > t) && !action.cleanse)) return
  if (id === 'pacifier' && a.recastUntil <= t && a.originalReady > t) return
  if (id === 'nex' && !a.sow?.length && t < 2) return
  if (id === 'typhoon' && !low(a, 0.4) && gap(a, b) <= a.range) return
  a.crestReady = t + action.cooldown
  a.activations++
  const { hit } = effects
  if (dashes.has(id)) travel(a, b, low(a, 0.4) && (id === 'typhoon' || id === 'pacifier') ? -400 : 400)
  switch (id) {
    case 'pacifier':
      a.pacifier = { until: t + 3, raw: 30 + 0.25 * bonusPower(a) }
      a.killWindow = t + 3
      if (a.recastUntil > t) a.crestReady = a.originalReady
      a.originalReady = a.crestReady
      a.recastUntil = undefined
      return
    case 'witchstalker':
      cleanse(a, t)
      a.witch = { until: t + 8, rate: action.empowered }
      return
    case 'obelisk':
      a.obelisk = action.damage
      return
    case 'abyssal-dart':
      a.dart = { impact: t + gap(a, b) / 5250, target: b, action }
      return
    case 'judgement':
    case 'saphirs-mantle':
    case 'nex':
    case 'rift-walkers':
    case 'exodus':
      return crestArea(a, b, t, enemies, action, effects)
    case 'iceskorn-talons':
    case 'gamma-gloop':
    case 'winters-fury':
    case 'tempest':
    case 'florescence':
      return crestFields(a, t, allies, enemies, action, effects)
    case 'typhoon':
      a.interactions?.add('Typhoon dash at four stacks')
      return
    case 'nyr-warboots':
      a.bootsUntil = t + 5
      break
    case 'time-flux-band':
      a.rewind = { at: t + 4, x: a.x, y: a.y }
      break
  }
  aid(a, t, action, nearby, effects)
  if (!living(b, t)) return
  if (action.damage) hit(a, b, action.damage, action.kind, t)
  if (!b.hp) return
  if (action.enemyBuff) impair(b, action.enemyBuff, t + action.enemyDuration)
  if (id === 'pygmy-dust') slow(b, t, 0.4, 3.5)
  if (id === 'voidgazer') slow(b, t, 0.35, 2)
  if (action.silence)
    applyControl(a, b, { control: { kind: 'silence', duration: [action.silence] }, rank: 1 }, t)
}
