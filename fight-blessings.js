import { basicSlots, refundSlot } from './cooldowns.js'
import { gap } from './position.js'

// Additional effects live on the trial actor, never on a saved build or
// shared profile. Entered stack totals have already passed through buildStats.
const has = (a, id) => a.p.minors?.includes(id)
const count = (a, key) => a.p.conditions?.[key] ?? 0
const tier = (a) => Math.floor((a.p.level - 1) / 5)
const fraction = (a) => a.hp / a.max
const nearby = (a, b, r) => b.hp > 0 && gap(a, b) <= r
const team = (a) => a.allies ?? [a]
const foes = (a) => a.foes ?? []
const active = (slot) => slot === 'ultimate' || basicSlots.includes(slot)
const minute = (a) => a.p.conditions?.minutes ?? a.minute ?? 0
const event = (a, label) => a.interactions?.add(label)
const missing = (a) => Math.max(0, (a.stats.mana ?? 0) - a.mana)
const mana = (a, amount) => {
  if (a.stats.mana) a.mana += Math.min(missing(a), amount)
}
const power = (a, key) => a.stats[key] ?? 0
const levelAmount = (a, start, step) => start + step * a.p.level
function reduceCooldown(a, slot, t, value) {
  refundSlot(a, t, slot, null, 0, value)
}
function forTeam(a, allies, radius, callback) {
  for (const ally of allies) if (nearby(a, ally, radius)) callback(ally)
}
function onTimer(a, key, t, seconds) {
  if (a[key] > t) return false
  a[key] = t + seconds
  return true
}
function timedStacks(a, key, t, duration, max) {
  const stack = a[key]
  const n = stack?.until > t ? Math.min(max, stack.n + 1) : 1
  a[key] = { n, until: t + duration }
  return n
}
const stacks = (a, key, t) => (a[key]?.until > t ? a[key].n : 0)
function healParty(a, amount, t, heal) {
  forTeam(a, team(a), 1000, (ally) => heal(ally, amount, t, a))
}
function restoration(a, key, t, duration, health, mp) {
  a[key] = { until: t + duration, hp: health / duration, mp: mp / duration }
}
function restore(a, key, t, dt, heal) {
  const effect = a[key]
  if (!effect) return
  const slice = Math.min(dt, Math.max(0, effect.until - (t - dt)))
  if (slice > 0) {
    if (effect.hp) heal(a, slice * effect.hp, t)
    if (effect.mp) mana(a, slice * effect.mp)
  }
  if (effect.until <= t) a[key] = null
}

export function tickBlessings(p) {
  const ids = p.minors ?? []
  return {
    brokenWings: ids.includes('broken-wings'),
    patina: ids.includes('patina'),
    abyss: ids.includes('from-the-abyss'),
    masterpiece: ids.includes('masterpiece'),
    omnipresent: ids.includes('omnipresent'),
    leech: ids.includes('leech'),
    resonance: ids.includes('arcane-resonance'),
    perfection: ids.includes('perfection'),
    tithe: ids.includes('tithe-of-death'),
  }
}

export function blessingAid(source, a, t) {
  if (source?.p.eternal === 'exarch' && a.hp > 0) {
    a.exarchUntil = t + 4
    event(source, 'Exarch empowered a recipient')
  }
  return has(a, 'preservation') ? 1.1 : 1
}

export function blessingDash(a, t) {
  if (has(a, 'wind-rider')) a.windUntil = t + 4
  for (const enemy of foes(a)) {
    if (!has(enemy, 'inescapable') || !nearby(a, enemy, 800) || a.immuneUntil > t) continue
    a.inescapableUntil = t + 1.75
    event(enemy, 'Inescapable slowed a dash')
    break
  }
}

export function blessingCast(a, spell, t, allies, enemies, protect) {
  const { slot, cost, type } = spell
  if (type === 'MOBILITY') blessingDash(a, t)
  if (has(a, 'rite')) a.hp = Math.max(1, a.hp - levelAmount(a, 5, 2.5))
  if (has(a, 'revelation')) for (const skill of basicSlots) reduceCooldown(a, skill, t, 0.3)
  if (has(a, 'harmonic-currents'))
    restoration(a, 'harmonic', t, 3, 0.025 * (a.max - a.hp), 0.025 * missing(a))
  if (has(a, 'memory-leak') && cost && a.stats.mana) {
    a.manaCharges = Math.min(400, (a.manaCharges ?? count(a, 'manaCharges')) + cost * 0.04)
  }
  if (a.p.eternal === 'pilow') {
    const diffusion = has(a, 'diffusion')
    for (const enemy of enemies) {
      if (!nearby(a, enemy, diffusion ? 975 : 650)) continue
      timedStacks(enemy, 'pilow', t, diffusion ? 5 : 3.5, 3)
      enemy.pilow.source = a
      event(a, 'Pilow weakened a nearby hero')
    }
  }
  if (slot !== 'ultimate') return
  if (has(a, 'peal') && onTimer(a, 'pealReady', t, 20)) a.pealUntil = t + 4
  if (has(a, 'phylactery') && onTimer(a, 'phylacteryReady', t, 20)) {
    a.phylacteryUntil = t + 4
    protect(a, 0.12 * (a.stats.mana ?? 0), t + 4, a, t)
    event(a, 'Phylactery accelerated cooldowns')
  }
  if (has(a, 'rallying-roar') && onTimer(a, 'roarReady', t, 20)) {
    forTeam(a, allies, 1500, (ally) => {
      ally.roarUntil = t + 4
    })
    event(a, 'Rallying Roar accelerated allies')
  }
}

export function blessingSpell(a, b, t, first, heal) {
  if (has(a, 'sacrifice')) restoration(a, 'sacrifice', t, 5, 0, 0.03 * missing(a))
  if (has(a, 'flawless') && first) {
    healParty(a, 8 + 0.1 * power(a, 'magicalPower'), t, heal)
    event(a, 'Flawless healed on first hit')
  }
  if (has(a, 'mana-siphon') && b.stats.mana && a.stats.mana) {
    const stolen = Math.min(b.mana, 10 + 0.01 * b.stats.mana)
    b.mana -= stolen
    mana(a, stolen)
  }
}

export function mindRot(a, b) {
  return has(a, 'mind-rot') ? 0.02 * b.hp : 0
}

export function blessingRust(a, b, t) {
  if (a.p.eternal !== 'knell') return
  const prev = b.rustUntil > t ? b.rustStacks : count(a, 'rust')
  b.rustStacks = a.pealUntil > t ? 4 : Math.min(4, prev + 1)
  b.rust = b.rustStacks * levelAmount(a, 0.02, 0.002)
  b.rustUntil = t + 4
  b.rustSource = a
  a.rusted ??= new Set()
  a.rusted.add(b)
  if (b.rustStacks === 4) event(a, 'Rust reached four stacks')
}
function frequency(a, t) {
  if (!a.rusted || !has(a, 'frequency')) return 0
  let sum = 0
  for (const b of a.rusted) if (b.hp && b.rustSource === a && b.rustUntil > t) sum += b.rustStacks
  return Math.max(0, sum - count(a, 'rust'))
}

// A follow-up bullet applies on-hit effects but carries no new basic attack.
export function blessingBasic(a, b, t, raw, onHit, random, hit, heal, attackFactor = onHit) {
  if (a.exarchUntil > t || count(a, 'major-exarch-active')) hit(a, b, 0.1 * raw * onHit, 'magical', t)
  if (has(a, 'tri-core'))
    hit(a, b, 0.05 * raw * onHit, ['physical', 'magical', 'true'][Math.floor(random() * 3)], t)
  if (has(a, 'hellfire-strikes')) hit(a, b, levelAmount(a, 1.5, 1.25) * onHit, 'true', t)
  if (attackFactor && has(a, 'the-maw') && fraction(b) < 0.45) hit(a, b, raw * 0.1 * attackFactor, 'true', t)
  if (has(a, 'savage-strikes')) {
    const amount = (1.5 + 0.4 * (a.p.level - 1)) * (1 + stacks(a, 'savage', t))
    heal(a, hit(a, b, amount * onHit, 'physical', t), t)
    if (attackFactor) timedStacks(a, 'savage', t, 3, 3)
  }
  if (attackFactor && has(a, 'fervour'))
    healParty(a, (levelAmount(a, 2, 0.5) + 0.05 * power(a, 'magicalPower')) * attackFactor, t, heal)
  if (has(a, 'taproot'))
    heal(a, (1 + 0.06 * Math.max(0, a.stats.physicalPower - a.base.physicalPower)) * onHit, t)
  if (has(a, 'dryads-boon')) for (const slot of basicSlots) reduceCooldown(a, slot, t, 0.15 * onHit)
  if (!attackFactor) return
  if (has(a, 'icy-touch')) timedStacks(b, 'icy', t, 3, 4)
  if (has(a, 'lil-sucker')) {
    timedStacks(b, 'siphoned', t, 3, 3)
    timedStacks(a, 'siphoning', t, 3, 3)
  }
  if (has(b, 'cold-hearted')) timedStacks(a, 'cold', t, 2, 4)
  if (b.hp && has(b, 'barkskin') && onTimer(b, 'barkReady', t, 1)) {
    hit(b, a, 3 + b.p.level, 'physical', t)
    event(b, 'Barkskin returned damage')
  }
}

export function blessingDelay(a, b, n, t, slot) {
  if (!(n > 0) || !active(slot) || !has(b, 'delayed-fate')) return n
  b.fate ??= []
  b.fate.push({ source: a, until: t + 3, rate: (n * 0.2) / 3 })
  event(b, 'Delayed Fate deferred damage')
  return 0.8 * n
}

export function blessingPenetration(a, kind) {
  if (!has(a, 'diamond-tip')) return 0
  return 0.04 * (a.finishedItems ?? 0) * (power(a, `${kind}Penetration`) + power(a, 'hybridPenetration'))
}

export function blessingDot(a, b, t) {
  if (has(a, 'festering-wounds')) b.blight = t + 3
  if (has(a, 'taste-of-iron')) a.ironUntil = t + 3
}

export function blessingRegen(a) {
  let n = 0
  const leech = a.tickBlessings?.leech ?? has(a, 'leech')
  for (const b of foes(a)) {
    const drained = b.tickBlessings?.leech ?? has(b, 'leech')
    if ((!leech && !drained) || !nearby(a, b, 550)) continue
    if (leech) n += 2 * (b.base.healthRegen ?? 0)
    if (drained) n -= 2 * (a.base.healthRegen ?? 0)
  }
  return Math.max(-(a.stats.healthRegen ?? 0), n)
}

// An actor stays in hero combat for five seconds after the last damage
// exchange. No minions or previous takedowns are inferred.
function contact(a, t) {
  if (!(a.combatEnd > t)) {
    a.combatStart = t
    a.plating = null
  }
  a.combatEnd = t + 5
}

export function blessingDamage(a, b, t, kind, _slot, lost, protect) {
  contact(a, t)
  contact(b, t)
  b.lastHurt = t
  if (has(a, 'bioluminescence')) b.bioUntil = t + 4
  if (has(a, 'blood-bank')) {
    a.blood ??= []
    a.blood.push({ amount: lost, until: t + 3 })
  }
  if (a.p.eternal === 'nihil') {
    if (!(a.doomUntil >= t)) a.doomNext = t + 3
    a.doomUntil = t + 3
  }
  if (!b.hp) return
  if (has(b, 'mending')) restoration(b, 'mending', t, 3, (0.025 + 0.01 * tier(b)) * (b.max - b.hp), 0)
  if (has(b, 'adaptive-plating') && kind !== 'true') {
    b.plating ??= {}
    const key = `${kind}Plating`
    b.plating[key] = Math.min(10 - count(b, key), (b.plating[key] ?? 0) + 1)
  }
  if (b.p.eternal === 'idrisil' && fraction(b) < 0.3 && b.hp + lost >= b.max * 0.3 && !idrisilCooling(b, t)) {
    const armor =
      b.stats.physicalArmor +
      b.stats.magicalArmor +
      blessingArmor(b, 'physical', t, true) +
      blessingArmor(b, 'magical', t, true)
    protect(b, 1.5 * armor, t + 4, b, t)
    b.idrisilReady = t + 75 - 2.5 * (b.p.level - 1)
    event(b, 'Idrisil shielded below 30% health')
  }
}

function idrisilCooling(a, t) {
  return a.idrisilReady > t || a.p.conditions?.['major-idrisil-ready'] === 0
}

function roll(a) {
  const result = Math.floor(a.rng() * 4)
  if (result === 0) a.lotusDamage = (a.lotusDamage ?? 0) + 0.01
  if (result === 1) a.lotusHaste = (a.lotusHaste ?? 0) + 4
  if (result === 2) a.lotusSpeed = (a.lotusSpeed ?? 0) + 0.0075
  if (result === 3) {
    a.lotusGrant ??= (0.0125 * a.max) / (1 + 0.0125 * count(a, 'lotusHealth'))
    a.max += a.lotusGrant
  }
  event(a, 'Lotus granted a random bonus')
}

function fearless(a) {
  const prior = count(a, 'fearless') + (a.fearGain ?? 0)
  if (prior >= 6) return
  const cost = a.melee ? 0.065 : 0.075
  a.max *= 1 - cost / (0.94 - cost * prior)
  a.hp = Math.min(a.max, a.hp)
  a.fearGain = (a.fearGain ?? 0) + 1
  event(a, 'Satariel gained Fearless')
}
function fearBonus(a) {
  return (0.04 * (a.fearGain ?? 0)) / (1.04 + 0.04 * count(a, 'fearless'))
}

export function blessingTakedown(a, kill, t, heal) {
  a.earnedTakedowns = (a.earnedTakedowns ?? 0) + 1
  if (a.p.eternal === 'satariel') fearless(a)
  if (a.p.eternal === 'lotus' && a.rng) roll(a)
  if (has(a, 'masterpiece')) {
    const prior =
      a.masterpieceUntil > t || a.masterpieceUntil == null ? (a.masterpiece ?? count(a, 'masterpiece')) : 0
    a.masterpiece = Math.min(5, prior + 1)
    a.masterpieceUntil = t + 12
  }
  if (has(a, 'tithe-of-death')) mana(a, 0.15 * a.stats.mana)
  if (has(a, 'cannibalism')) a.max += 25 * (has(a, 'bulk') ? levelAmount(a, 1.03, 0.002) : 1)
  if (has(a, 'dominance') && heal) heal(a, 100 + 0.15 * (a.max - a.hp), t)
  if (!kill) return
  if (has(a, 'roses')) a.rosesUntil = t + 8
  if (has(a, 'sacrifice')) restoration(a, 'sacrifice', t, 5, 0, 0.25 * missing(a))
  if (has(a, 'voracity') && heal) heal(a, a.max * 0.0075, t)
  if (has(a, 'cull-the-weak')) mana(a, 0.0125 * missing(a))
}

function doom(a) {
  if (a.p.eternal !== 'nihil') return 0
  const start = count(a, 'doom')
  const extra = a.earnedTakedowns ?? 0
  const scale = 1 + 0.175 * (a.p.level - 1 + count(a, 'takedowns') + extra)
  return (a.doomEarned ?? 0) * scale + start * 0.175 * extra
}

function cooldowns(a, t, dt, effects) {
  let progress = 0
  if (effects.resonance) {
    const regen = power(a, 'manaRegen') + Math.max(0, (a.aion?.length ?? 0) - count(a, 'aionCasts'))
    progress += Math.min(0.5, regen * 0.006)
  }
  let haste = a.lotusHaste ?? 0
  if (effects.perfection) haste += 25 * (Number(fraction(a) > 0.85) - Number(a.p.hp > 85))
  if (effects.tithe) haste += 2 * Math.max(0, Math.min(15 - count(a, 'takedowns'), a.earnedTakedowns ?? 0))
  haste += 2 * frequency(a, t)
  if (a.phylacteryUntil >= t) {
    progress += 0.75
    reduceCooldown(a, 'ultimate', t, 0.75 * dt)
  }
  if (progress || haste)
    for (const key of basicSlots) {
      const rating = a.hasteAtCast?.[key] ?? power(a, 'abilityHaste')
      reduceCooldown(a, key, t, dt * (progress + haste / (100 + rating)))
    }
}

function patina(a, t, protect) {
  if (a.patina?.amount > 0) return
  const initial = count(a, 'minor-knell-0-patina-active') && !a.patina
  if (!initial && t - Math.max(a.lastHurt ?? a.arrival ?? 0, a.lastPatina ?? 0) < 10) return
  protect(a, 30 + 10 * (a.p.level - 1), Infinity, a, t)
  a.lastPatina = t
  a.patina = a.shields.at(-1)
  event(a, 'Patina gained a shield')
}

export function blessingTick(a, t, dt, heal, protect, healthLoss, contribution) {
  if (!a.hp) return
  if (a.fate) {
    for (const entry of a.fate) {
      const slice = Math.min(dt, Math.max(0, entry.until - t + dt))
      const dealt = healthLoss(a, slice * entry.rate)
      entry.source.damage += dealt
      if (dealt) contribution(entry.source, a, t)
      if (!a.hp) return
    }
    a.fate = a.fate.filter((entry) => entry.until > t)
    if (!a.fate.length) a.fate = null
  }
  if (a.blood) a.blood = a.blood.filter((entry) => entry.until > t)
  if (!a.p.eternal) return
  const effects = a.tickBlessings ?? tickBlessings(a.p)
  if (effects.patina) patina(a, t, protect)
  if (t <= 0) return
  if (a.doomNext <= t && a.doomNext <= a.doomUntil) {
    a.doomEarned = (a.doomEarned ?? 0) + 1
    a.doomNext += 3
    event(a, 'Nihil gained a Doom stack')
  }
  if (effects.abyss && (a.combatEnd > t || a.hidden > t)) heal(a, dt * 0.002 * (1 + tier(a)) * a.max, t)
  restore(a, 'mending', t, dt, heal)
  restore(a, 'sacrifice', t, dt, heal)
  restore(a, 'harmonic', t, dt, heal)
  cooldowns(a, t, Math.min(dt, Math.max(0, t - (a.haltedUntil ?? 0))), effects)
}

function masterpiece(a, t) {
  if (!has(a, 'masterpiece')) return 0
  return (a.masterpieceUntil ?? 12) > t ? (a.masterpiece ?? count(a, 'masterpiece')) : 0
}

export function blessingMove(a, t) {
  const effects = a.tickBlessings ?? tickBlessings(a.p)
  let factor = 1 - 0.03 * stacks(a, 'cold', t)
  factor *= 1 + 0.02 * (stacks(a, 'siphoning', t) - stacks(a, 'siphoned', t))
  if (a.roarUntil > t && !count(a, 'minor-thraex-1-rallying-roar-active')) factor *= 1.25
  if (a.inescapableUntil > t && !(a.immuneUntil > t)) factor *= 0.75
  if (a.lotusSpeed) factor *= 1 + a.lotusSpeed / (1 + 0.0075 * count(a, 'lotusSpeed'))
  if (effects.masterpiece) factor *= (1 + 0.05 * masterpiece(a, t)) / (1 + 0.05 * count(a, 'masterpiece'))
  if (a.manaCharges === 400 && count(a, 'manaCharges') < 400) factor *= 1.04
  if (effects.patina)
    factor *= (a.patina?.amount > 0 ? 1.03 : 1) / (count(a, 'minor-knell-0-patina-active') ? 1.03 : 1)
  if (effects.omnipresent)
    factor *= (a.combatEnd > t ? 1 : 1.07) / (count(a, 'minor-exarch-1-omnipresent-active') ? 1.07 : 1)
  return factor
}

export function blessingArmor(a, kind, t, prior = false) {
  const key = `${kind}Armor`
  const base = power(a, key)
  let armor = doom(a)
  if (a.p.eternal === 'idrisil') {
    const initial = a.p.hp > 30 && a.p.conditions?.['major-idrisil-ready'] !== 0
    const ready = (prior || fraction(a) > 0.3) && !idrisilCooling(a, t)
    armor += base * ((ready ? 1.15 : 1) / (initial ? 1.15 : 1) - 1)
  }
  if (a.rusted)
    for (const target of a.rusted) {
      if (target.rustSource === a && target.hp && target.rustUntil > t)
        armor += 0.7 * power(target, key) * target.rust
    }
  if (has(a, 'convection') && !count(a, 'convection')) {
    for (const b of foes(a)) if (b.hp && b.pilow?.source === a) armor += 4 * stacks(b, 'pilow', t)
  }
  if (a.plating && a.combatEnd > t) {
    const stack = `${kind}Plating`
    armor += (base * 0.01 * (a.plating[stack] ?? 0)) / (1 + 0.01 * count(a, stack))
  }
  return armor
}

export function blessingPower(a, kind) {
  const key = `${kind}Power`
  let gain = doom(a) * (kind === 'magical' ? 2 : 1)
  if (a.fearGain) gain += power(a, key) * fearBonus(a)
  if (kind === 'magical' && has(a, 'runic-focus') && a.stats.mana) {
    gain +=
      power(a, key) * ((1 + (0.15 * a.mana) / a.stats.mana) / (1 + 0.0015 * count(a, 'currentMana')) - 1)
  }
  return gain
}

// Areas in 1.19.1 hero ability descriptions. A slot can qualify even if
// only one enemy is present. See data/fight-blessings.md for limitations.
const areas = {
  adele: 'pasu',
  akeron: 'pau',
  argus: 'ps',
  aurora: 'pasu',
  bayle: 'pasu',
  boris: 'asu',
  countess: 'pas',
  crunch: 'ps',
  dekker: 'pau',
  drongo: 'pau',
  eden: 'pau',
  faith: 'pau',
  'feng-mao': 'asu',
  gadget: 'pasu',
  gideon: 'pau',
  greystone: 'pau',
  'grim-exe': 'p',
  grux: 'pasu',
  howitzer: 'pasu',
  'iggy-scorch': 'asu',
  ikra: 'psu',
  kaelen: 'pasu',
  kallari: 'u',
  khaimera: 'u',
  kira: 'pu',
  kwang: 'pasu',
  legion: 'pasu',
  'lt-belica': 'pa',
  maco: 'pasu',
  morigesh: 'ps',
  mourn: 'psu',
  murdock: 'au',
  muriel: 'pau',
  neon: 'psu',
  narbash: 'au',
  phase: 'p',
  rampage: 'pas',
  renna: 'pasu',
  revenant: 'p',
  riktor: 'su',
  scarlett: 'pasu',
  serath: 'pasu',
  sevarog: 'pasu',
  shinbi: 'pas',
  skylar: 'pu',
  sparrow: 'pau',
  steel: 'pasu',
  terra: 'pas',
  'the-fey': 'pau',
  twinblast: 'pa',
  valmont: 'pu',
  wraith: 'p',
  wukong: 'as',
  yin: 'a',
  yurei: 'pasu',
  zarus: 'pau',
  zinx: 's',
}
export const area = (a, slot) => active(slot) && areas[a.p.hero]?.includes(slot[0])

export function blessingFactor(a, b, t, kind, slot) {
  if (kind === 'true') return has(a, 'fragrance') && gap(a, b) <= 800 ? 1.12 : 1
  let factor = 1
  if (has(a, 'bloatware')) factor *= 1 + 0.005 * a.p.items.filter(Boolean).length
  if (has(b, 'bloatware')) factor *= 1 - 0.0075 * b.p.items.filter(Boolean).length
  if (has(b, 'dampening') && gap(a, b) > 1100) factor *= 0.9
  if (
    has(a, 'fracture') &&
    ((b.rustSource === a && b.rustUntil > t && b.rustStacks === 4) || count(a, 'rust') === 4)
  )
    factor *= levelAmount(a, 1.03, 0.002)
  if (has(a, 'prima-donna')) factor *= 1.1
  if (has(b, 'prima-donna')) factor *= 1.06
  if (has(b, 'immaculate') && fraction(b) > 0.85) factor *= 0.9
  if (has(a, 'fragrance') && kind === 'magical' && gap(a, b) <= 800) factor *= 1.04
  if (a.p.eternal === 'lotus') factor *= 1 + 0.01 * count(a, 'lotusDamage') + (a.lotusDamage ?? 0)
  if (has(a, 'masterpiece')) factor *= 1 + 0.04 * masterpiece(a, t)
  if (a.ironUntil > t) factor *= 1.06
  if (has(a, 'jealousy')) factor *= 1.01 + 0.07 * Math.min(1, (1 - fraction(a)) / 0.8)
  if (has(a, 'growing-threat') && minute(a) >= 16) factor *= 1.12
  if (b.bioUntil > t) factor *= 1.03
  if (a.pilow?.until > t) factor *= 1 - 0.04 * a.pilow.n
  if (b.pilow?.until > t && has(b.pilow.source, 'neurotoxin')) factor *= 1 + 0.015 * b.pilow.n
  if (has(a, 'psychosis')) {
    const closer = foes(a).some((other) => other !== b && other.hp && gap(a, other) < gap(a, b))
    factor *= closer ? 0.9 : levelAmount(a, 1.03, 0.003)
  }
  if (has(a, 'alphas-court') && !team(a).some((other) => other !== a && nearby(a, other, 800))) factor *= 1.06
  if (has(b, 'golden-mane') && slot !== 'effect' && !area(a, slot)) factor *= 0.92
  if (has(b, 'sub-surface') && area(a, slot)) factor *= 0.93
  if (has(a, 'millennia') && slot === 'ultimate') factor *= 1 + 0.0075 * Math.floor(minute(a))
  return factor
}

export function blessingSpeed(a, t) {
  let factor = 1 - 0.03 * stacks(a, 'icy', t)
  if (a.exarchUntil > t && !count(a, 'major-exarch-active')) factor *= 1.1
  if (a.fearGain) factor *= 1 + fearBonus(a)
  if (a.rusted) factor *= 1 + (0.02 * frequency(a, t)) / (1 + 0.02 * count(a, 'rust'))
  if (has(a, 'ferocity') && a.combatEnd > t)
    factor *= 1 + (0.01 * Math.floor(t - a.combatStart)) / (1 + 0.01 * count(a, 'ferocity'))
  let flat = 0
  if (has(a, 'feeding-frenzy') && !count(a, 'nearbyHeroes'))
    flat += 10 * foes(a).filter((b) => nearby(a, b, 1200)).length
  if (a.windUntil > t && !count(a, 'minor-weald-1-wind-rider-active')) flat += levelAmount(a, 15, 1)
  return factor * (1 + flat / (a.stats.attackSpeed || 100))
}

export function blessingLifesteal(a, t) {
  let value = power(a, 'lifesteal')
  if (a.blood) {
    let total = 0
    for (const entry of a.blood) if (entry.until > t) total += entry.amount
    value += 0.75 * Math.floor(total / 100)
  }
  return value
}

export function marrowRatio(a, slot, t) {
  if (
    a.p.eternal === 'satariel' &&
    has(a, 'risen') &&
    count(a, 'fearless') < 3 &&
    count(a, 'fearless') + (a.fearGain ?? 0) >= 3
  )
    return 0.15
  if (has(a, 'growing-threat') && count(a, 'minutes') < 16 && minute(a) >= 16) return 0.05
  if (a.p.eternal !== 'marrow') return 0
  const minimum = 0.06 + 0.01 * tier(a)
  const maximum = 0.15 + 0.05 * tier(a)
  return (
    (minimum + (maximum - minimum) * (1 - fraction(a))) *
    (area(a, slot) ? 0.65 : 1) *
    (a.rosesUntil > t ? 1.5 : 1)
  )
}
