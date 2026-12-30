import { killBonuses, xyrisFactor } from './kills.js'

// Read balances at the moment the rule awards stacks. Later purchases can
// change the player again, and a recorded zero is a valid observation.
function bonusText(id, n, p) {
  const c = p.conditions
  switch (id) {
    case 'gadget':
      return `${n} FDA · +${Math.floor(n / 6)} magical power`
    case 'renna':
      return `${n} Essence · ${3 + Math.floor(n / 50)} Soulfire waves`
    case 'sevarog':
      return `${n} souls · tier ${Math.min(4, Math.floor(n / 40))}`
    case 'feng-mao':
      return `${n}/5 different heroes taken down`
    case 'akeron':
      return `+${n} HP from Consume`
    case 'zarus':
      return `+${n} physical power from Coliseum`
    case 'nothin-but-net':
      return `${n} hits · +${2 * n} magical power`
    case 'soul-shards':
      return `${n} groups of 5 · +${2 * n}% heal and shield power`
    case 'hold-this':
      return `${n} hits · +${5 * n} explosion damage`
    case 'ram':
      return `${n} retained stacks · +${5 * n} magical power`
    case 'spectral-bounty':
      return `${n} Reckoning kills · +${4 * n} to both powers`
    case 'endless-hunt':
      return `+${n} physical penetration`
    case 'sanguine-banquet':
      return `+${2 * n} mana`
    case 'the-ascended':
      return `+${5 * n} HP · +${n} physical power`
    case 'xyris':
      return `${n} unit kills · +${Number(((xyrisFactor(p) - 1) * 100).toFixed(1))}% damage`
    case 'krix':
      return `${n} qualifying basic hits`
    case 'nihil':
      return `${n} takedowns for Doom scaling`
    case 'satariel':
      return `${n}/6 Fearless stacks`
    case 'lotus':
      return `Rolls · ${c.lotusDamage} damage · ${c.lotusHealth} HP · ${c.lotusHaste} haste · ${c.lotusSpeed} speed`
    case 'bone-collector':
      return n >= 100 ? '+10% crit chance' : `${100 - n} kills to unlock`
    case 'glacier':
      return `+${n} magical armor`
    case 'memory-leak':
      return `+${n}/400 mana${n === 400 ? ' · +4% movement speed' : ''}`
    case 'bottomless-vial':
      return `${n} river buffs · +${5 * n} magical power`
    case 'cannibalism':
      return `${n} takedowns · +${25 * n} HP`
    case 'tithe-of-death':
      return `+${2 * Math.min(15, n)} ability haste`
    case 'growing-threat':
      return n >= 16 ? '+12% damage · +5% omnivamp' : `${16 - n} min to unlock`
    case 'manta-scythe': {
      const power = killBonuses(p).harvest
      return `${power * 2} stacks · +${power} physical power`
    }
    case 'overlord': {
      const { stacks, health } = killBonuses(p)
      return `${stacks} stacks · +${health} HP`
    }
    case 'luxforge-lantern':
      return `+${killBonuses(p).lumos}/30 physical power`
    case 'soulbinder':
      return `+${c.farseer} magical power`
    case 'malady':
      return `${c.demise} stacks · +${4 * c.demise} Demise damage`
    case 'obelisk':
      return `${n} souls · +${n} magical power · +${6 * n} Condemn damage`
    case 'ortus':
      return `${n} stacks · +${3 * n} physical power`
    case 'saphirs-mantle':
      return `+${n} permanent HP`
    default:
      return null
  }
}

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
  if (final && start != null) {
    const when = `${id !== final ? `→ ${name(final)} · ` : ''}from ${Number(start.toFixed(1))}m`
    const bonus = value == null ? null : bonusText(final, value, p)
    return bonus ? `${when} · ${bonus}` : when
  }
  if (detail.pool)
    return `${detail.pool === 'font' ? killBonuses(p).magic : killBonuses(p).physical}/400 mana`
  return bonusText(final ?? id, value, p) ?? '—'
}
