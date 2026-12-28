import { xyrisFactor } from './kills.js'
import { choices } from './loadout.js'

// Starting conditions only. The simulation owns subsequent triggers, deaths
// and temporary buffs. Scenario assumptions are listed in docs/project-heroes.md.
export function projectHeroes(db, p, timeline, record) {
  const { observed, events, factor, duration, gold } = timeline
  const c = p.conditions
  const { augment, deity, minors } = choices(db, p)
  const pace = duration * factor
  const takedowns = events('takedowns')
  const farm = events('units') + events('siege') + events('leaders')
  const afterSix = Math.max(0, duration - 6)
  const fromKills = observed.has('unitKills')
  const fromTakedowns = observed.has('takedowns')
  const prior = fromKills || fromTakedowns
  function grant(id, key, estimate, describe, mixed = false) {
    const saved = observed.has(key)
    if (!saved) c[key] = estimate
    record(id, describe(c[key]), saved ? 'recorded' : mixed ? 'mixed' : 'estimated')
  }

  switch (p.hero) {
    case 'gadget': {
      const blast = augment?.id === 'blast-zone' ? 3 * Math.floor(pace / 2) : 0
      const stacks = farm + 5 * Math.floor(2 * pace) + 20 * takedowns + blast
      grant(p.hero, 'fda', stacks, (n) => `${n} FDA · +${Math.floor(n / 6)} magical power`, prior)
      break
    }
    case 'renna':
      // Omeda's 1.19 target includes Essence from all sources.
      grant(
        p.hero,
        'essence',
        Math.floor((100 * pace) / 16),
        (n) => `${n} Essence · ${3 + Math.floor(n / 50)} Soulfire waves`,
      )
      break
    case 'sevarog': {
      const dash = augment?.id === 'unholy-pursuit' ? Math.floor(pace / 2) : 0
      const souls = Math.round(0.65 * (farm + events('kills'))) + dash
      grant(p.hero, 'souls', souls, (n) => `${n} souls · tier ${Math.min(4, Math.floor(n / 40))}`, prior)
      break
    }
    case 'feng-mao': {
      // Expected distinct targets when each takedown has five equally likely opponents.
      const unique = Math.round(5 * (1 - 0.8 ** takedowns))
      grant(p.hero, 'uniqueTakedowns', unique, (n) => `${n}/5 different heroes taken down`, fromTakedowns)
      break
    }
    case 'akeron':
      if (augment?.id === 'roar-of-torment') break
      // Older records could include Consume in the general bonus HP field.
      if (observed.has('extraHealth') && !observed.has('consumeHealth')) {
        record(p.hero, `+${c.extraHealth} other HP · Consume estimate off`, 'recorded')
        break
      }
      grant(
        p.hero,
        'consumeHealth',
        125 * Math.round(events('kills', afterSix) / 3),
        (n) => `+${n} HP from Consume`,
        prior,
      )
      break
    case 'zarus':
      grant(
        p.hero,
        'coliseumPower',
        8 * Math.round(events('takedowns', afterSix) / 4),
        (n) => `+${n} physical power from Coliseum`,
        fromTakedowns,
      )
      break
  }

  const aug = augment?.id
  const key = `augment-${p.hero}-${aug}`
  switch (aug) {
    case 'nothin-but-net':
      grant(aug, key, Math.floor(pace), (n) => `${n} hits · +${2 * n} magical power`)
      break
    case 'soul-shards':
      grant(aug, key, Math.floor(pace / 5), (n) => `${n} groups of 5 · +${2 * n}% heal and shield power`)
      break
    case 'hold-this':
      grant(aug, 'molotovHits', Math.floor(pace), (n) => `${n} hits · +${5 * n} explosion damage`)
      break
    case 'ram':
      grant(
        aug,
        key,
        Math.floor(takedowns / 2),
        (n) => `${n} retained stacks · +${5 * n} magical power`,
        fromTakedowns,
      )
      break
    case 'spectral-bounty':
      grant(
        aug,
        key,
        Math.round(events('kills', afterSix) / 3),
        (n) => `${n} Reckoning kills · +${4 * n} to both powers`,
        prior,
      )
      break
    case 'endless-hunt':
      grant(aug, key, takedowns, (n) => `+${n} physical penetration`, fromTakedowns)
      break
    case 'sanguine-banquet': {
      const minions = events('siege') + (p.role === 'Jungle' ? 0 : events('units'))
      grant(aug, key, minions + 10 * events('kills'), (n) => `+${2 * n} mana`, prior)
      break
    }
    case 'the-ascended':
      grant(aug, key, Math.floor(duration), (n) => `+${5 * n} HP · +${n} physical power`)
      break
  }
  if (!deity) return

  switch (p.eternal) {
    case 'xyris':
      grant(
        p.eternal,
        'unitKills',
        Math.min(500, farm + events('kills')),
        (n) => `${n} unit kills · +${Number(((xyrisFactor(p) - 1) * 100).toFixed(1))}% damage`,
        fromTakedowns,
      )
      break
    case 'krix':
      grant(p.eternal, 'krixHits', Math.floor(1.5 * pace), (n) => `${n} qualifying basic hits`)
      break
    case 'nihil':
      grant(p.eternal, 'takedowns', takedowns, (n) => `${n} takedowns for Doom scaling`)
      break
    case 'satariel':
      grant(
        p.eternal,
        'fearless',
        Math.min(6, events('takedowns', 6)),
        (n) => `${n}/6 Fearless stacks`,
        fromTakedowns,
      )
      break
    case 'lotus':
      lotus(c, observed, Math.floor(duration / 2) + takedowns, record)
      break
  }
  for (const minor of minors) {
    const id = minor?.id
    switch (id) {
      case 'bone-collector':
        record(
          id,
          c.unitKills >= 100 ? '+10% crit chance' : `${100 - c.unitKills} kills to unlock`,
          fromKills ? 'recorded' : fromTakedowns ? 'mixed' : 'estimated',
        )
        break
      case 'glacier':
        grant(id, 'glacier', Math.floor(gold / 300), (n) => `+${n} magical armor`)
        break
      case 'memory-leak':
        if (db.heroStats[p.hero]?.base.mana || observed.has('manaCharges'))
          grant(
            id,
            'manaCharges',
            manaEarned(db.combat[p.hero], pace),
            (n) => `+${n}/400 mana${n === 400 ? ' · +4% movement speed' : ''}`,
          )
        break
      case 'bottomless-vial':
        grant(
          id,
          'riverBuffs',
          Math.min(30, events('river')),
          (n) => `${n} river buffs · +${5 * n} magical power`,
          fromKills,
        )
        break
      case 'cannibalism':
        grant(id, 'takedowns', takedowns, (n) => `${n} takedowns · +${25 * n} HP`)
        break
      case 'tithe-of-death':
        grant(id, 'takedowns', Math.min(15, takedowns), (n) => `+${2 * Math.min(15, n)} ability haste`)
        break
      case 'growing-threat':
        grant(id, 'minutes', Math.floor(duration), (n) =>
          n >= 16 ? '+12% damage · +5% omnivamp' : `${16 - n} min to unlock`,
        )
        break
    }
  }
}

function manaEarned(spells, pace) {
  const costs = ['primary', 'secondary', 'alternative']
    .flatMap((slot) => spells?.[slot]?.cost ?? [])
    .filter((n) => n > 0)
  if (!costs.length) return 0
  const mean = costs.reduce((a, b) => a + b, 0) / costs.length
  return Math.min(400, Math.floor(0.04 * mean * Math.floor(4 * pace)))
}

// Spread only the unaccounted rolls across the unrecorded outcomes. A
// recorded zero rules out the corresponding outcome just like any other count.
function lotus(c, observed, rolls, record) {
  const keys = ['lotusDamage', 'lotusHealth', 'lotusHaste', 'lotusSpeed']
  const pending = keys.filter((k) => !observed.has(k))
  const used = keys.reduce((n, k) => n + (observed.has(k) ? c[k] : 0), 0)
  const left = Math.max(0, rolls - used)
  for (const [i, key] of pending.entries())
    c[key] = Math.floor(left / pending.length) + Number(i < left % pending.length)
  const source = !pending.length
    ? 'recorded'
    : pending.length === keys.length && !observed.has('takedowns')
      ? 'estimated'
      : 'mixed'
  record(
    'lotus',
    `Rolls · ${c.lotusDamage} damage · ${c.lotusHealth} HP · ${c.lotusHaste} haste · ${c.lotusSpeed} speed`,
    source,
  )
}
