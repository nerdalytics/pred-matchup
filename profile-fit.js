import { profileFor } from './fight-profile.js'
import { canProtectAlly } from './item-impact.js'
import { player } from './match.js'
import { supportValue } from './support-goal.js'

// Use the same approximate single-item stat amounts as item-fit.js.
// Take one row per slot so alternate forms, ticks and finishers cannot
// outweigh a whole kit. Cap any one spell's contribution for the same reason.
function scaling(rows, fields, amount) {
  const best = {}
  for (const row of rows) {
    for (const { field, rate } of row.terms ?? []) {
      if (!fields.includes(field)) continue
      const gain = (rate * row.factor * amount) / 100
      best[row.slot] = Math.max(best[row.slot] ?? 0, Math.min(40, gain))
    }
  }
  return Object.values(best).reduce((sum, gain) => sum + gain, 0)
}

// Compare the hero's own kit at full training. Items bought for a profile
// must not make that profile appear to be a better fit on the next visit.
export function profileFits(db, p, role) {
  const hero = db.heroes.get(p?.hero)
  if (!hero || !db.scaling?.[p.hero] || !db.combat?.[p.hero] || !db.heroStats?.[p.hero]) return {}
  const lane = role || p.role || hero.roles[0]
  const { melee, spirit } = p.conditions ?? {}
  const kit = profileFor(db, {
    ...player(p.hero),
    role: lane,
    level: 18,
    augment: p.augment,
    conditions: { melee, spirit },
  })
  const damage = kit.formulas.filter((row) => row.damage || row.kind === 'true')
  const spells = damage.filter((row) => row.slot !== 'basic')
  const effects = [...damage, ...kit.formulas.filter((row) => ['heal', 'shield'].includes(row.kind))]
  const power = Math.max(scaling(spells, ['bonusPower', 'power'], 45), scaling(spells, ['magicalPower'], 80))
  const armor = scaling(
    effects,
    ['bonusPhysicalArmor', 'physicalArmor', 'bonusMagicalArmor', 'magicalArmor'],
    45,
  )
  const health = scaling(effects, ['bonusHealth', 'health'], 350)
  const spellPower = power >= 80
  const sturdy = armor >= 20 || health >= 20
  const vsHealth = damage.some((row) =>
    row.terms.some(
      ({ field, rate }) => rate > 0 && (field === 'targetHealth' || field === 'targetCurrentHealth'),
    ),
  )
  const has = (tag) => hero.tags.includes(tag)
  const frontline = has('tank') || hero.build === 'tank'
  const carry = hero.build === 'marksman'
  const caster = hero.build === 'mage'
  const assassin = hero.build === 'assassin'
  const aid = supportValue(db, kit, [], 20) > 0
  const protection = aid || canProtectAlly(db, kit.p)
  const addedAid =
    aid && !canProtectAlly(db, player(p.hero)) && db.augments?.[p.hero]?.find((a) => a.id === p.augment)

  // Keep ally heals and shields out of the personal recovery and burst
  // checks. Dual-use effects are left to the actual fight.
  const healing = !protection && (has('heal') || effects.some((row) => row.kind === 'heal'))
  const shield = !protection && (has('shield') || effects.some((row) => row.kind === 'shield'))
  const attacks = has('attacks') || has('crit')
  const support = lane === 'Support'
  const jungle = lane === 'Jungle'
  const solo = jungle || lane === 'Offlane'
  const control = has('cc') || has('peel')
  const dive = has('dive') || has('engage')
  const choices = []
  function add(id, score, reason) {
    choices.push({ id, score, reason })
  }

  function offense(id, score, reason) {
    if (support) score -= 2
    add(id, score, support && score < 4 ? 'Competes with protecting your carry' : reason)
  }

  add(
    'support',
    protection ? 4 + 3 * support + aid : support || hero.build === 'enchanter' ? 1 : 0,
    addedAid
      ? `${addedAid.name} can protect a teammate`
      : aid
        ? 'Can heal or shield nearby teammates'
        : protection
          ? 'Ally healing needs a specific trigger'
          : 'Needs items to heal or shield allies',
  )
  add(
    'frontline',
    4 * frontline + 3 * sturdy + (kit.melee && (support || solo)) + dive,
    sturdy
      ? armor >= health
        ? 'Abilities scale with armor'
        : 'Abilities scale with health'
      : frontline
        ? 'Built to hold the front line'
        : kit.melee
          ? 'Limited gains from health and armor'
          : 'Ranged kit with little defensive scaling',
  )
  add(
    'utility',
    2 * control + has('peel') + has('poke') + 2 * support + (control && lane === 'Midlane'),
    control
      ? has('peel')
        ? 'More chances to protect teammates'
        : 'Haste brings control spells back sooner'
      : has('poke')
        ? 'Haste helps repeated poke'
        : 'Few control or team effects to repeat',
  )
  add(
    'sustain',
    4 * healing + (healing && lane === 'Offlane') + attacks + (attacks && solo),
    healing
      ? 'Personal healing helps in long fights'
      : attacks
        ? 'Repeated attacks can fuel lifesteal'
        : 'Limited personal recovery in this kit',
  )
  add(
    'defend',
    Math.max(1, 3 * shield + 2 * dive + kit.melee + (solo && dive)),
    shield
      ? 'A personal shield helps absorb burst'
      : dive
        ? 'Needs to survive after engaging'
        : 'Depends on enemy burst damage',
  )
  offense(
    'tank',
    3 * vsHealth + 2 * has('shred') + 2 * attacks + (carry && lane === 'Carry'),
    vsHealth
      ? 'Damage scales with enemy health'
      : has('shred')
        ? 'Can pressure armored targets'
        : attacks
          ? 'Can keep attacking durable targets'
          : 'Little built-in pressure against high HP',
  )
  offense(
    'overpower',
    3 * carry +
      2 * attacks +
      (carry && lane === 'Carry') +
      spellPower +
      2 * (attacks && has('scaling')) +
      2 * caster +
      (caster && !has('burst')),
    attacks || carry
      ? 'Basic attacks add sustained damage'
      : spellPower
        ? 'Several spells scale with power'
        : 'Limited sustained damage scaling',
  )
  offense(
    'burst',
    3 * has('burst') +
      3 * assassin +
      spellPower +
      (jungle && dive) +
      (caster && lane === 'Midlane') +
      (has('burst') && dive),
    assassin || has('burst')
      ? 'Can concentrate damage in a short combo'
      : spellPower
        ? 'Power boosts several damaging spells'
        : 'Limited scaling for a short combo',
  )

  // Surface only the two strongest specialties. Other viable goals stay
  // available for particular matchups without claiming a measured win rate.
  choices.sort((a, b) => b.score - a.score)
  return Object.fromEntries(
    choices.map(({ id, score, reason }, index) => [
      id,
      { fit: score <= 0 ? 'poor' : score >= 4 && index < 2 ? 'good' : 'neutral', reason },
    ]),
  )
}
