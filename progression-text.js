import { killBonuses, xyrisFactor } from './kills.js'

// Read balances at the moment the rule awards stacks. Later purchases can
// change the player again, and a recorded zero is a valid observation.
const bonusText = {
  gadget: (n) => `${n} FDA · +${Math.floor(n / 6)} magical power`,
  renna: (n) => `${n} Essence · ${3 + Math.floor(n / 50)} Soulfire waves`,
  sevarog: (n) => `${n} souls · tier ${Math.min(4, Math.floor(n / 40))}`,
  'feng-mao': (n) => `${n}/5 different heroes taken down`,
  akeron: (n) => `+${n} HP from Consume`,
  zarus: (n) => `+${n} physical power from Coliseum`,
  'nothin-but-net': (n) => `${n} hits · +${2 * n} magical power`,
  'soul-shards': (n) => `${n} groups of 5 · +${2 * n}% heal and shield power`,
  'hold-this': (n) => `${n} hits · +${5 * n} explosion damage`,
  ram: (n) => `${n} retained stacks · +${5 * n} magical power`,
  'spectral-bounty': (n) => `${n} Reckoning kills · +${4 * n} to both powers`,
  'endless-hunt': (n) => `+${n} physical penetration`,
  'sanguine-banquet': (n) => `+${2 * n} mana`,
  'the-ascended': (n) => `+${5 * n} HP · +${n} physical power`,
  xyris: (n, p) => `${n} unit kills · +${Number(((xyrisFactor(p) - 1) * 100).toFixed(1))}% damage`,
  krix: (n) => `${n} qualifying basic hits`,
  nihil: (n) => `${n} takedowns for Doom scaling`,
  satariel: (n) => `${n}/6 Fearless stacks`,
  lotus: (_, { conditions: c }) =>
    `Rolls · ${c.lotusDamage} damage · ${c.lotusHealth} HP · ${c.lotusHaste} haste · ${c.lotusSpeed} speed`,
  'bone-collector': (n) => (n >= 100 ? '+10% crit chance' : `${100 - n} kills to unlock`),
  glacier: (n) => `+${n} magical armor`,
  'memory-leak': (n) => `+${n}/400 mana${n === 400 ? ' · +4% movement speed' : ''}`,
  'bottomless-vial': (n) => `${n} river buffs · +${5 * n} magical power`,
  cannibalism: (n) => `${n} takedowns · +${25 * n} HP`,
  'tithe-of-death': (n) => `+${2 * Math.min(15, n)} ability haste`,
  'growing-threat': (n) => (n >= 16 ? '+12% damage · +5% omnivamp' : `${16 - n} min to unlock`),
  'manta-scythe': (_, p) => {
    const power = killBonuses(p).harvest
    return `${power * 2} stacks · +${power} physical power`
  },
  overlord: (_, p) => {
    const { stacks, health } = killBonuses(p)
    return `${stacks} stacks · +${health} HP`
  },
  'luxforge-lantern': (_, p) => `+${killBonuses(p).lumos}/30 physical power`,
  soulbinder: (_, p) => `+${p.conditions.farseer} magical power`,
  malady: (_, { conditions: c }) => `${c.demise} stacks · +${4 * c.demise} Demise damage`,
  obelisk: (n) => `${n} souls · +${n} magical power · +${6 * n} Condemn damage`,
  ortus: (n) => `${n} stacks · +${3 * n} physical power`,
  'saphirs-mantle': (n) => `+${n} permanent HP`,
}
const bonuses = new Map(Object.entries(bonusText))
const units = { 'orb-of-growth': 'XP', 'catalytic-drive': 'executions', alternator: 'casts' }

export function progressionText(db, p, id, detail) {
  const { quest, current, value, threshold, next, final, start, extraHealth } = detail
  const name = (key) => db.items.get(key).name
  if (extraHealth != null) return `+${extraHealth} other HP · Consume estimate off`
  if (quest) return `${quest.value}/${quest.goal} ${quest.resource} · ${name(id)}`
  if (current) return `Still on ${name(current)}`
  if (threshold) {
    const result = next ? ` → ${name(next)}` : ''
    return `${Math.min(value, threshold)}/${threshold} ${units[id]}${result}`
  }
  const formatBonus = bonuses.get(final ?? id)
  if (final && start != null) {
    const when = `${id !== final ? `→ ${name(final)} · ` : ''}from ${Number(start.toFixed(1))}m`
    return value == null || !formatBonus ? when : `${when} · ${formatBonus(value, p)}`
  }
  if (detail.pool)
    return `${detail.pool === 'font' ? killBonuses(p).magic : killBonuses(p).physical}/400 mana`
  return formatBonus?.(value, p) ?? '—'
}
