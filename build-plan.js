import { stackNote } from './stacking.js'
import { planningMinutes, purchaseOrder, staleMantaSlot } from './item-growth.js'
import { canProtectAlly, isCandidate, suggestItems } from './advice.js'
import { interactions } from './build-combinations.js'
import { goalLabels, itemGoal } from './item-goals.js'
import { scoreboardMatch } from './lanes.js'
import { pickValue, syncPlanned } from './planned.js'
import { xyrisFactor } from './kills.js'

// These weights order candidates for a quick plan. They are never combat
// multipliers or probabilities. Rank by stable catalogue IDs, not tooltip text.
function rank(rows, weights, reason = (entry) => entry.text) {
  return rows
    .filter((entry) => entry && (weights[entry.id] ?? 0) > 0)
    .map((entry) => ({ id: entry.id, reason: reason(entry), score: weights[entry.id] }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id, 'en'))
}

function context(db, match, seat, player) {
  const m = scoreboardMatch(db, match)
  const hero = db.heroes.get(player.hero)
  const role = seat === 0 ? m.role : m.players[seat].role
  const side = seat < 5 ? 0 : 5
  const team = m.players.slice(side, side + 5).filter((_, i) => side + i !== seat)
  const enemies = m.players.slice(5 - side, 10 - side)
  const tags = (p) =>
    [
      db.heroes.get(p.hero),
      db.eternals.get(p.eternal),
      db.items.get(p.crest),
      ...p.items.map((id) => db.items.get(id)),
    ].flatMap((e) => e?.tags ?? [])
  const threat = enemies.map(tags)
  const gear = player.items.map((id) => db.items.get(id)).filter(Boolean)
  const has = (tag) => hero.tags.includes(tag)
  const count = (...signals) => threat.filter((row) => signals.some((tag) => row.includes(tag))).length
  const kit = Object.values(db.scaling[player.hero] ?? {}).flat()
  const spells = Object.values(db.combat[player.hero] ?? {})
  const uses = (stat) => kit.some((row) => Object.hasOwn(row.terms, stat))
  const owns = (tag) => gear.some((e) => e.tags.includes(tag))
  const stats = db.heroStats[player.hero]?.base
  const ranged = player.hero === 'eden' ? !player.conditions.melee : stats?.attackRange >= 1300
  const support = role === 'Support' || (!role && hero.build === 'enchanter')
  const mage =
    uses('magicalPower') && (has('magical') || owns('magical') || player.augment === 'mystic-marksman')
  // A physical hit can still scale strongly with magical power (Vaporize).
  // Admit an Occult route without treating every physical carry as a mage.
  const primary = db.scaling[player.hero]?.primary ?? []
  const hybrid = primary.some((row) => row.kind === 'physical' && row.terms.magicalPower >= 100)
  const tank = has('tank') || hero.build === 'tank'
  const jungle = role === 'Jungle' || (!role && hero.roles.length === 1 && hero.roles[0] === 'Jungle')
  const attacks =
    has('attacks') || owns('onHit') || (hero.id === 'legion' && player.augment !== 'scorched-earth')
  return {
    hero,
    player,
    support,
    mage,
    stackMagic: (mage || hybrid) && !support && m.fight.minute < planningMinutes,
    tank,
    jungle,
    ranged,
    attacks,
    melee: !ranged,
    physical: has('physical'),
    // Pulsefire changes the damage type, but Grim still scales with both powers.
    physicalCarry: has('physical') || (hero.build === 'marksman' && uses('bonusPower')),
    poke: has('poke'),
    dive: has('dive'),
    burst: has('burst'),
    caster: role === 'Midlane' || support || (!attacks && has('poke')),
    hasMana: (stats?.mana ?? 0) > 0,
    health: uses('health') || uses('bonusHealth') || owns('health'),
    stun: spells.some((x) => x.stun || ['root', 'stun', 'mesmerize', 'knockup'].includes(x.control?.kind)),
    mobility: has('mobile') || spells.some((x) => x.type === 'MOBILITY'),
    ultDamage: db.scaling[player.hero]?.ultimate?.some((row) =>
      ['physical', 'magical', 'true'].includes(row.kind),
    ),
    armor: count('armor'),
    magicResist: count('magicResist'),
    healing: count('heal', 'allyHeal'),
    armored: count('tank', 'armor', 'magicResist'),
    highHP: count('tank', 'health'),
    divers: count('dive', 'engage'),
    mobile: count('mobile'),
    cc: count('cc'),
    control: enemies.filter((p) =>
      Object.values(db.combat[p.hero] ?? {}).some(
        (s) =>
          s.stun ||
          ['suppress', 'restrain', 'suspend', 'fear', 'mesmerize', 'distance', 'stun'].includes(
            s.control?.kind,
          ),
      ),
    ).length,
    antiheal: count('antiheal'),
    basics: count('attacks'),
    magic: count('magical'),
    spike: count('burst'),
    harass: count('poke'),
    carries: team.filter((p) => tags(p).includes('attacks')).length,
    allyHeal: canProtectAlly(db, player),
    onHit: owns('onHit'),
    crit: owns('crit') || has('crit'),
    penetration: owns('physicalPen'),
    gear: gear.length,
    teamFight: enemies.filter((p) => p.hero).length >= 3,
    long: match.fight.seconds >= 15,
    minute: Math.max(match.fight.minute, player.conditions.minutes ?? 0),
    offlane: role === 'Offlane',
    terrain: match.fight.terrain,
  }
}

// Spell-specific tradeoffs. Prefer a conditional benefit only when the
// trigger fits this fight. Unsupported terrain and economic effects remain
// available to choose manually.
function augments(db, c) {
  const rows = db.augments[c.hero.id] ?? []
  const weights = Object.fromEntries(rows.map((a) => [a.id, 1]))
  function prefer(ids, score) {
    for (const id of ids.split(/\s+/))
      if (Object.hasOwn(weights, id)) weights[id] = Math.max(weights[id], score)
  }
  // Start with damage, uptime or protection available without an assumed
  // kill count or preloaded stacks. Situational effects can outrank them.
  prefer(
    `seeds-of-dominion death-from-above mana-catalyst glacial-thorns
    frenzied-fighter apex-hunter shadow-echo combo-crunch photon-efficiency
    shred-spree limit-break-echo libellus imperial-duelist blast-zone
    abyssal-mantle close-cut reboot-exe lust-for-blood blast-off turret-maniac
    cascade last-winter deadly-finesse feral-ambush lenore slayer-of-the-heavens
    heavy-caliber devastating-bombs longshot cursed-infestation nightmare-extractor
    justices-reach circuit-reset ghost-in-the-machine thonk kindred-surge rock-awe
    netherward quickdraw wanton-warden scarlet-dawn vital-resonance grim-harvest
    allegro plasma-barrage inner-fury heavy-metal axe-retrieval natural-infusion
    grenadier rupturing-fangs masterful-mimicry storm-of-salvation
    hallowed-reverberation terminal-treatment`,
    2,
  )
  if (c.minute > 0) prefer('the-ascended', 3)
  if (c.antiheal) prefer('red-mist', 5)
  if (c.penetration || c.magicResist > c.armor) prefer('snipers-bounty', 3)
  if (c.teamFight)
    prefer(
      'betrayers-requiem bring-the-boom seismic-smash red-mist badlands-belch percussive-tear encore sun-shards vein-splitter soul-weaver',
      4,
    )
  else prefer('sanguine-slash', 5)
  if (c.support)
    prefer(
      'court-of-roses polarity-strike smog-therapy soul-shards the-gloom aura-of-the-heavens shatterbloom sacrosanct wardens-leash communion verdant-embrace illusionist heal-matrix',
      6,
    )
  if (c.armored) prefer('savage-shred focal-lens spirit-shred percussive-tear hellfire-blast', 6)
  if (c.highHP) prefer('event-horizon', 6)
  if (c.healing) prefer('tainted-oath', 6)
  if (c.basics) prefer('hypothermia adaptive-force', 5)
  if (c.harass || c.mobile)
    prefer('infinite-obliteration lunge-crunch amplified-burst wild-growth energy-transfer', 4)
  if (c.divers)
    prefer('sting-operation scorched-earth combat-thrusters colossal-crash crushing-descent iron-resolve', 5)
  if (c.spike) prefer('bolster-bearicade system-restore siphoning-purge ritual-of-death soul-weaver', 5)
  if (c.jungle && c.terrain === 'jungle') prefer('jungle-invasion', 6)
  if (c.offlane) prefer('tyrant-of-thorns lane-lurker', 4)
  if (c.onHit && c.hero.id === 'legion') weights['heavy-caliber'] = 1
  if (c.crit) prefer('critical-override relentless-hunt', 5)
  if (c.onHit)
    prefer('swift-strikes sniper-shells pulsefire-rounds wrath-unleashed crescendo assault-mk-ii', 5)
  if (c.carries >= 2) prefer('press-the-advantage', 5)
  if (!c.support && (c.armor > c.magicResist || (c.mage && !c.magicResist && !c.penetration)))
    prefer('mystic-marksman', 7)
  if (c.terrain === 'cliffs') prefer('trapdoor-demon', 4)
  // The damage converted by Mystic Marksman is distinct from its scaling.
  // Describe that trade and the other high-impact triggers at the point of use.
  const tactics = {
    'mystic-marksman':
      c.armor > c.magicResist
        ? 'Knock, Knock! deals magical damage to bypass physical armor.'
        : 'Knock, Knock! deals magical damage. It still scales with both power types.',
    'snipers-bounty': 'Keep physical damage on Knock, Knock! and earn gold on last hits.',
    'heavy-caliber': 'Trade rapid fire for six triple-damage shots and 100 more range.',
    'scorched-earth': 'Leave napalm where enemies close in. Mines and grenades burn the area for 3s.',
    'red-mist': c.antiheal
      ? 'Against anti-heal, gain attack speed per nearby Bloodlust target.'
      : 'Spread Bloodlust to stack 10% total attack speed per nearby target.',
    'lust-for-blood': 'Focus one enemy. At full Bloodlust stacks, damage against them restores health.',
    'jungle-invasion': 'Gain physical power in the jungle, doubled on the enemy side.',
    'feral-ambush': 'Reach targets with Ambush from 10% farther away.',
  }
  return rank(rows, weights, (a) => tactics[a.id] ?? a.text)
}

function eternals(db, c) {
  const weights = {
    aion: c.hasMana && c.mage && c.poke ? 6 : 1,
    demiurge: c.gear >= 4 ? 8 : c.mage && c.physical ? 6 : 3,
    exarch: c.allyHeal ? 8 + Math.min(c.carries, 2) : c.search ? 1 : 0,
    idrisil: c.tank ? 6 + Math.min(c.spike, 2) : c.spike >= 2 ? 5 : 1,
    knell: c.armored ? 7 + Math.min(c.armored, 3) : 2,
    satariel: c.attacks && !c.spike && !c.control ? 3 : c.search ? 1 : 0,
    krix: c.melee && (c.health || c.tank) ? 7 : 1,
    lotus: c.mage ? 4 : 1,
    marrow: c.melee && c.long ? 5 : 2,
    nihil: c.melee && c.long ? 5 + (c.minute >= 16 ? 3 : 0) : 1,
    pilow: c.support && c.melee ? 7 : 2,
    thraex: c.attacks ? (c.offlane ? 8 : 6) : 2,
    vermis: c.attacks && c.physical ? (c.stun && c.highHP ? 9 : c.hero.id === 'legion' ? 7 : 5) : 1,
    vesh: c.caster || (c.mage && !c.attacks) ? 7 + (c.highHP ? 1 : 0) : 2,
    weald: c.onHit ? 8 : c.attacks ? 4 : 1,
    xyris: c.player.conditions.unitKills >= 100 ? 9 : c.attacks ? 5 : 3,
  }
  return rank(
    [...db.eternals.values()].filter((e) => db.blessings.eternals?.[e.id]),
    weights,
    (e) => {
      if (e.id === 'xyris') {
        const units = c.player.conditions.unitKills ?? 0
        const factor = xyrisFactor({ ...c.player, eternal: e.id })
        return `At ${units} unit kills, gain ${Number(((factor - 1) * 100).toFixed(1))}% damage.`
      }
      if (e.id === 'krix')
        return c.melee
          ? 'Periodically gain health on basic hits. Bonus true damage and healing scale with max health.'
          : 'Ranged basic hits give 40% of the usual damage and health gain.'
      if (e.id === 'thraex' && c.offlane)
        return 'Keep attacking your lane opponent to deal more damage to them and take less in return.'
      if (e.id === 'knell' && c.armored)
        return 'Strip both armor types with repeated hits and keep 70% of the armor removed.'
      if (e.id === 'vesh' && c.poke)
        return 'Follow each damaging ability with 3s of extra damage. The bonus grows with match time.'
      if (e.id === 'exarch' && c.carries)
        return 'Heal or shield an attacking ally to grant 10% total attack speed and extra on-hit damage for 4s.'
      return e.hint
    },
  )
}

function minors(db, c, id) {
  const ranks = {
    aion: {
      sacrifice: 4,
      philosopher: 1,
      'bottomless-vial': c.mage && c.player.conditions.riverBuffs ? 5 : 0,
      'arcane-resonance': 4,
      perfection: c.poke ? 5 : 2,
      'runic-focus': c.mage ? 6 : 0,
    },
    demiurge: {
      'tri-core': c.attacks ? 5 : 1,
      construct: 4,
      'bio-mechanical-fusion': c.mage && c.physicalCarry ? 5 : 0,
      bloatware: 6,
      'memory-leak': c.hasMana ? 3 : 0,
    },
    exarch: {
      illumination: 1,
      preservation: c.tank ? 5 : 3,
      revelation: 4,
      fervour: 5,
      'delayed-fate': c.spike >= 2 ? 6 : 2,
    },
    idrisil: {
      'cold-hearted': c.basics ? 4 : 1,
      mending: 3,
      'frost-snap': c.stun ? 5 : 1,
      'icy-touch': c.basics ? 5 : 1,
      glacier: c.magic ? 4 : 2,
      'diamond-tip': 3,
    },
    knell: {
      frequency: 5,
      patina: c.spike ? 6 : 2,
      dampening: c.harass ? 6 : 1,
      peal: c.long ? 5 : 3,
      fracture: c.attacks ? 6 : 4,
      'resonant-repair': c.cc ? 7 : 1,
    },
    krix: {
      voracity: 2,
      bulk: 4,
      'festering-wounds': c.stun && c.healing ? 6 : 0,
      cannibalism: c.player.conditions.takedowns ? 5 : 2,
      'feeding-frenzy': c.attacks ? 5 : 2,
      'thick-hide': c.basics ? 6 : 4,
    },
    lotus: {
      flawless: c.mage || c.support ? 5 : 3,
      masterpiece: 4,
      immaculate: 4,
      'prima-donna': !c.spike && !c.support ? 5 : 2,
      fragrance: c.mage && c.melee ? 6 : 1,
    },
    marrow: {
      leech: c.melee ? 5 : 0,
      'blood-bank': 3,
      'taste-of-iron': c.hero.id === 'grux' ? 6 : 1,
      roses: 2,
      jealousy: 4,
      'the-maw': c.attacks ? 5 : 2,
    },
    nihil: {
      'growing-threat': c.minute >= 16 ? 6 : 1,
      'from-the-abyss': 4,
      'mana-siphon': 3,
      'adaptive-plating': 4,
      inescapable: c.mobile ? 5 : 1,
      terror: c.jungle ? 2 : 1,
    },
    pilow: {
      bioluminescence: 4,
      'harmonic-currents': 3,
      diffusion: c.ranged ? 5 : 2,
      neurotoxin: 4,
      convection: c.divers ? 5 : 2,
      'lil-sucker': 1,
    },
    satariel: {
      'demonic-bargain': 1,
      risen: 2,
      'hellfire-strikes': c.attacks ? 5 : 3,
      rite: c.attacks ? 2 : 4,
      psychosis: c.attacks ? 5 : 3,
    },
    thraex: {
      'alphas-court': c.offlane ? 6 : 1,
      'savage-strikes': 5,
      'the-king': 1,
      ferocity: c.long ? 5 : 2,
      'rallying-roar': c.teamFight ? 5 : 2,
      'golden-mane': c.basics ? 6 : 3,
    },
    vermis: {
      brace: c.cc ? 5 : 2,
      crush: c.stun ? 6 : 0,
      mechadrive: c.attacks ? 4 : 2,
      'melting-point': c.armor ? 6 : 2,
      breach: c.physical && c.ultDamage ? 5 : 0,
      'sub-surface': 4,
    },
    vesh: {
      lich: c.mage ? 5 : 2,
      'tithe-of-death': 4,
      'the-tenth-seal': c.ultDamage && c.player.level >= 10 ? 6 : 1,
      'mind-rot': c.highHP ? 6 : 4,
      phylactery: c.hasMana ? 5 : 1,
      millennia: c.minute >= 20 && c.ultDamage ? 6 : 1,
    },
    weald: {
      forage: 1,
      'dryads-boon': 4,
      'natural-resistance': c.cc ? 6 : 2,
      'wind-rider': c.mobility ? 6 : 0,
      barkskin: c.basics ? 5 : 1,
      taproot: 4,
    },
    xyris: {
      furor: 4,
      dominance: 2,
      'iron-will': c.crit ? 6 : 3,
      'cull-the-weak': c.jungle ? 5 : 2,
      'bone-collector': c.player.conditions.unitKills >= 100 && c.crit ? 6 : 0,
      eviscerate: 4,
    },
  }
  return (db.blessings.eternals?.[id]?.minor ?? []).map((group) => rank(group, ranks[id] ?? {}))
}

// Consort and Guardian quests need nearby allies. Never send a solo hero to
// farm a support quest. An observed earlier crest locks in its own path.
function crests(db, c, path) {
  const starts = {
    'marksman-crest': c.physicalCarry && (c.ranged || c.attacks) ? (c.ranged ? 6 : 3) : 0,
    'rogue-crest': c.physical && (c.burst || c.poke) ? (c.attacks ? 4 : 6) : 0,
    'warrior-crest': c.physical && c.melee ? 6 : 0,
    'magician-crest': c.mage && c.hasMana ? (c.ranged ? 6 : 4) : 0,
    'occult-crest': c.stackMagic && c.ranged ? 5 : c.mage ? (c.melee || c.onHit ? 6 : 3) : 0,
    'titan-crest': c.tank ? 7 : c.melee ? 3 : 0,
    'consort-crest': c.support ? (c.ranged ? 9 : 7) : 0,
    'guardian-crest': c.support ? (c.melee ? 9 : 7) : 0,
  }
  const weights = {
    pacifier: c.mobile ? 3 : 1,
    liberator: c.control || c.cc >= 2 ? 5 : 1,
    eviscerator: c.attacks ? 4 : 1,
    exodus: c.divers ? 4 : 1,
    nex: c.melee ? 3 : 1,
    ortus: c.long ? 3 : 2,
    witchstalker: c.cc || c.highHP ? 4 : 2,
    'abyssal-dart': c.dive ? 3 : 1,
    brutallax: c.control || c.cc >= 2 ? 5 : 2,
    'iceskorn-talons': c.teamFight ? 4 : 2,
    judgement: c.long ? 3 : 2,
    gravitum: c.mobile ? 4 : 1,
    epoch: c.spike || c.divers ? 5 : 1,
    soulbearer: c.long ? 3 : 1,
    'time-flux-band': c.dive ? 4 : 1,
    voidgazer: c.poke ? 4 : 2,
    obelisk: c.stackMagic && c.ranged ? 5 : c.attacks ? 3 : 1,
    tempest: c.melee ? 4 : 1,
    typhoon: c.attacks ? 4 : 1,
    'winters-fury': c.divers ? 4 : 2,
    'nyr-warboots': c.mobile ? 3 : 1,
    razorback: c.basics || c.spike ? 4 : 2,
    'saphirs-mantle': c.health ? 3 : 1,
    'gamma-gloop': c.mobile ? 4 : 2,
    reclamation: c.control || c.cc >= 2 ? 5 : 2,
    silentium: c.spike ? 4 : 2,
    tranquility: 3,
    'pygmy-dust': c.carries ? 3 : 2,
    leafsong: 1,
    'rift-walkers': c.divers ? 3 : 2,
    sanctification: c.cc || c.spike ? 5 : 3,
    florescence: c.terrain === 'cliffs' ? 4 : 1,
  }
  const options = []
  for (const branch of path ? [path] : db.crestPaths) {
    const base = starts[branch.start]
    const supportQuest = ['consort-crest', 'guardian-crest'].includes(branch.start)
    if (!base && !path && (!c.search || supportQuest)) continue
    const stages = [branch.start, branch.middle].map((id) => db.items.get(id)?.name)
    if (!stages.every(Boolean)) continue
    for (const entry of rank(
      branch.finals.map((id) => db.items.get(id)),
      weights,
      (e) => stackNote(e.id) ?? e.hint,
    )) {
      options.push({
        ...entry,
        score: entry.score + (base ?? 0),
        reason: `${stages.join(' → ')} → ${db.items.get(entry.id).name}. ${entry.reason}`,
      })
    }
  }
  return options.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id, 'en'))
}

const minorKeys = ['first', 'second']
function apply(proposal, key, choice) {
  if (!choice) return
  const p = proposal.player
  if (minorKeys.includes(key)) p.minors[minorKeys.indexOf(key)] = choice.id
  else p[key] = choice.id
  proposal.reasons[key] = choice.reason
}

function fillMinors(db, context, proposal) {
  const p = proposal.player
  const groups = minors(db, context, p.eternal)
  for (const [i, key] of minorKeys.entries()) if (!p.minors[i]) apply(proposal, key, groups[i]?.[0])
}

// Re-score after every purchase. Items already in the match, including
// components and evolved items, remain in their exact slots.
export function planBuild(db, match, seat, goal, recorded = match.players[seat]) {
  const player = structuredClone(match.players[seat])
  const plan = { player, reasons: {} }
  if (!db.heroes.has(player?.hero)) return plan
  // Reopen only an obsolete dashed slot, leaving the saved match intact.
  if (player.planned) {
    const role = seat === 0 ? match.role : scoreboardMatch(db, match).players[seat].role
    const slot = staleMantaSlot(db, player, role)
    if (slot >= 0) {
      player.items[slot] = ''
      syncPlanned(player)
    }
  }
  const c = context(db, match, seat, player)
  if (!player.augment) apply(plan, 'augment', augments(db, c)[0])
  const kit = plan.reasons.augment ? context(db, match, seat, player) : c
  if (!player.eternal && !player.minors.some(Boolean)) apply(plan, 'eternal', eternals(db, kit)[0])
  fillMinors(db, kit, plan)
  if (!player.crest) apply(plan, 'crest', crests(db, kit)[0])
  else {
    const path = db.crestPaths.find((b) => b.start === player.crest || b.middle === player.crest)
    if (path) plan.futureCrest = crests(db, kit, path)[0]
  }
  // A plan compares completed builds. Use the same level as the fight search
  // even when a profile is selected before the first level-up.
  if (goal !== undefined) plan.goal = Object.hasOwn(goalLabels, goal) ? goal : 'fit'
  const working = {
    ...match,
    fight: { ...match.fight, peak: true },
    players: match.players.with(seat, player),
  }
  for (const [slot, id] of player.items.entries()) {
    if (id) continue
    const next = suggestItems(db, working, seat, plan.goal, recorded)[0]
    if (!next) break
    player.items[slot] = next.entry.id
    plan.reasons[slot] = next.goal ? `${next.goal.label} · ${next.goal.context}` : next.reason
  }
  const ordered = purchaseOrder(db, match, seat, plan)
  if (ordered !== plan && Object.hasOwn(goalLabels, plan.goal)) {
    // A gain describes the purchase at that point in the build. Recompute
    // against the preceding items if we changed the order of the purchases.
    player.items = match.players[seat].items.slice()
    for (const [slot, id] of ordered.player.items.entries()) {
      if (!id || player.items[slot]) continue
      const gain = itemGoal(db, working, seat, plan.goal)?.evaluate(slot, db.items.get(id))
      if (gain) ordered.reasons[slot] = `${gain.label} · ${gain.context}`
      player.items[slot] = id
    }
  }
  if (plan.goal) ordered.synergies = interactions(db, ordered.player)
  return ordered
}

// One candidate per field per round so a small simulation budget explores
// different choices. Switching an Eternal is one atomic three-part change.
export function buildAlternatives(db, match, seat, player, futureCrest) {
  const saved = match.players[seat]
  if (!db.heroes.has(player?.hero) || saved?.hero !== player.hero) return []
  // A low quick-plan weight must not hide a legal combination from combat.
  const c = { ...context(db, match, seat, { ...player, level: 18 }), search: true }
  const [first, second] = minors(db, c, player.eternal)
  const fields = { crest: crests(db, c), augment: augments(db, c), eternal: eternals(db, c), first, second }
  if (futureCrest) {
    const path = db.crestPaths.find((b) => b.start === saved.crest || b.middle === saved.crest)
    if (path) fields.futureCrest = crests(db, c, path)
  }
  const alternatives = []
  for (const [key, entries] of Object.entries(fields)) {
    if (!entries || pickValue(saved, key) || (key === 'eternal' && saved.minors.some(Boolean))) continue
    const current = key === 'futureCrest' ? futureCrest.id : pickValue(player, key)
    const others = entries.filter((option) => option.id !== current)
    for (const [i, choice] of others.entries()) {
      const variant = { key, player: structuredClone(player), reasons: {}, reason: choice.reason }
      if (key === 'futureCrest') variant.futureCrest = choice
      else apply(variant, key, choice)
      if (key === 'eternal') {
        variant.player.minors = ['', '']
        fillMinors(db, c, variant)
        if (variant.player.minors.some((id) => !id)) continue
      }
      // An augment can supply the only trigger for an ally-heal item.
      // Compare only variants that retain the proposed purchases' triggers.
      if (
        key === 'augment' &&
        variant.player.items.some((id, slot) => {
          if (!id || saved.items[slot]) return false
          const rest = { ...variant.player, items: variant.player.items.with(slot, '') }
          return !isCandidate(db, rest, db.items.get(id))
        })
      )
        continue
      alternatives[i] ??= []
      alternatives[i].push(variant)
    }
  }
  return alternatives.flat()
}
