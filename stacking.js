import { openingCharges } from './item-charges.js'
import { choices } from './loadout.js'

const growth = {
  malady: 'Damage a hero below 40% HP. Each Demise trigger adds 4 damage to later triggers.',
  'manta-scythe': 'Last-hit siege minions and camp leaders for +0.5 permanent physical power each.',
  soulbinder: 'Hit a hero with an ability from 1,450+ units for +1 magical power. Cooldown 8s.',
  overlord: 'Earn 1 HP per stack and an extra 125 at 100. Keep stacking after 100.',
  'azure-core': 'Start with Alchemical Rod. Up to 100 ordinary kills for 400 mana.',
  resolution: 'Start with Soul Chalice. Up to 100 ordinary kills for 400 mana.',
  'orb-of-growth': 'Earn 500 bonus XP, then return to base to evolve.',
  'catalytic-drive': 'Execute 20 units, then return to base to evolve.',
  'luxforge-lantern': 'Reach 30 power with 15 takedowns or ward kills.',
  alternator: 'Hit heroes with 15 alternate casts, then return to base to evolve.',
}
export function growthNote(id) {
  if (id === 'alchemical-rod') return 'Carry up to 400 earned mana into Azure Core.'
  if (id === 'soul-chalice') return 'Carry up to 400 earned mana into Resolution.'
  return growth[id]
}

// Show the in-game counter. Kills can award different amounts of mana or XP,
// so the planner's estimate of ordinary kills is not a stack limit.
const mana = { value: 400, label: 'Maximum 400 bonus mana' }
const unlimited = { value: 999, label: 'Unlimited stacks' }
// These counters describe the icon, independently of purchase priority.
const charges = (value, label = `Maximum ${value} charges`) => ({ type: 'charges', value, label })
const combat = (value, label = `Maximum ${value} temporary stacks`) => ({ type: 'combat', value, label })
const limits = {
  malady: unlimited,
  'manta-scythe': unlimited,
  soulbinder: unlimited,
  overlord: unlimited,
  'alchemical-rod': mana,
  'azure-core': mana,
  'soul-chalice': mana,
  resolution: mana,
  'orb-of-growth': { value: 500, label: 'Evolves at 500 bonus XP' },
  'catalytic-drive': { value: 20, label: 'Evolves after 20 executions' },
  'luxforge-lantern': { value: 15, label: 'Maximum 15 stacks for 30 physical power' },
  alternator: { value: 15, label: 'Evolves after 15 alternate casts that hit heroes' },
  obelisk: unlimited,
  ortus: unlimited,
  'saphirs-mantle': unlimited,
  hunt: { value: 40, label: 'Evolves at 40 monster kills' },

  ...Object.fromEntries(Object.entries(openingCharges).map(([id, { max }]) => [id, charges(max)])),
  lifecore: charges(100),
  lunaria: charges(250, 'Maximum 100–250 charges by level'),
  'mistmeadow-buckler': charges(100),
  'refillable-potion': charges(2),
  'divine-potion': charges(2),
  'stealth-ward': charges(2),
  sentry: charges(2),
  solstone: charges(3),
  'solstone-drone': charges(3),
  'guardian-crest': charges(3),
  'warden-crest': charges(3),
  'consort-crest': charges(3),
  'keeper-crest': charges(3),

  'barbed-pauldron': combat(5),
  basilisk: combat(6),
  'crystalline-cuirass': combat(5),
  dawnstar: combat(5),
  deathstalker: combat(4),
  draconum: combat(10),
  'dust-devil': combat(5),
  earthshaker: combat(10),
  'fist-of-razuul': combat(4),
  frostguard: combat(5),
  'golems-gift': combat(5),
  infernum: combat(4, 'Ignites at 4 stacks'),
  magnify: combat(5),
  painweaver: combat(4),
  'plasma-blade': combat(5),
  'ruthless-broadsword': combat(6),
  typhoon: combat(4, 'Dash unlocks at 4 stacks'),
  vainglory: combat(10),
  viper: combat(6),
  'void-crystal': combat(4),
  'world-breaker': combat(6),

  // Keep the units on damage caps and describe hit thresholds explicitly.
  'fire-blossom': combat('40%', 'Up to 40% bonus burn damage'),
  forticus: combat(999, 'No stated limit while trading hits. Resets after 3s out of combat.'),
  kingsbane: combat('+80', 'Up to 80 bonus damage per hit'),
  noxia: combat(2, 'Hit with 2 different abilities within 3s'),
  orion: combat(8, 'Up to 8 stacks for 16% bonus damage'),
  shadebinder: combat(3, '3 hits at full on-hit effectiveness'),
  spectra: combat(3, '3 hits at full on-hit effectiveness'),
  'syonic-echo': combat(3, 'Empowers 3 attacks per cast'),
  'vyzar-carapace': combat(3, 'Triggers after 3 hits on one hero'),
}

export function stackLimit(id) {
  if (Object.hasOwn(limits, id)) return limits[id]
}

// The discovery filter includes match-long progression outside the six item
// slots. Temporary combat stacks and fixed stat conversions stay separate.
const crests = {
  obelisk:
    'Every 12s, empower a basic attack. If that target dies within 3s, gain 1 magical power and 6 damage on future Condemn hits per soul.',
  ortus:
    'Activate before a takedown. Each takedown in the 7s window adds 3 permanent physical power and restarts the window. Cooldown 90s.',
  'saphirs-mantle':
    'Hit nearby heroes with Atlas. After 6s, keep 20% of its damage as permanent max health. Cooldown 75s.',
}

const skills = {
  'gadget.passive':
    'Earn 1 FDA stack per minion or monster kill, 5 per ability cast that damages heroes and 20 per takedown. Every 6 stacks give 1 magical power.',
  'sevarog.passive':
    'Kill enemies with abilities. Each soul grants 2 health. Reach new tiers at 40, 80, 120 and 160 souls.',
  'feng-mao.passive':
    'Takedowns on 1, 3 and 5 different heroes grant 3, 7 and 12 bonus physical penetration respectively.',
  'akeron.ultimate':
    'Execute a hero with Consume for 100, 125 or 150 permanent max health, depending on rank.',
  'zarus.ultimate':
    'If the target dies during the 4s Coliseum, keep 5, 8 or 11 physical power, depending on rank.',
  'renna.passive': 'Collect Essence near fallen units to improve abilities. Heroes always drop Essence.',
}
const perks = new Set([
  'nothin-but-net',
  'soul-shards',
  'hold-this',
  'ram',
  'spectral-bounty',
  'endless-hunt',
  'sanguine-banquet',
  'the-ascended',
  'krix',
  'memory-leak',
  'growing-threat',
  'xyris',
  'lotus',
  'satariel',
  'nihil',
  'glacier',
  'bone-collector',
  'tithe-of-death',
  'cannibalism',
  'bottomless-vial',
])

export const campLeaders =
  'Count the largest monster in a camp, Red, Blue, Gold, Cyan, river buffs, Fangtooth, Primal Fangtooth, Mini Prime and Orb Prime. Seedlings and Shaper are unconfirmed.'

export function stackNote(id) {
  return growthNote(id) ?? crests[id] ?? skills[id]
}

export function perkNote(entry) {
  if (perks.has(entry?.id)) return entry.text
}

// Show the ratios by ability, even when the ability deals physical damage.
// A ratio does not imply the spell itself can activate Condemn.
export function magicRatios(db, hero) {
  const rows = []
  for (const [slot, parts] of Object.entries(db.scaling?.[hero] ?? {})) {
    const rates = parts
      .filter((row) => ['physical', 'magical', 'true'].includes(row.kind))
      .map((row) => row.terms.magicalPower)
      .filter((rate) => Number.isFinite(rate) && rate > 0)
    if (rates.length) rows.push([db.abilities[hero][slot].name, Math.max(...rates)])
  }
  return rows
}

export function stackSources(db, p) {
  const sources = []
  const add = (entry, kind, note) => {
    if (entry && note) sources.push({ entry, kind, note })
  }
  for (const [slot, ability] of Object.entries(db.abilities?.[p.hero] ?? {}))
    add(ability, 'ability', stackNote(`${p.hero}.${slot}`))
  for (const id of [p.crest, ...p.items]) {
    const note = stackNote(id)
    if (note) add(db.items.get(id), id === p.crest ? 'crest' : 'item', note)
  }
  const { minors, augment, deity } = choices(db, p)
  add(augment, 'augment', perkNote(augment))
  for (const entry of minors) add(entry, 'minor', perkNote(entry))
  if (deity) add(db.eternals.get(p.eternal), 'eternal', perkNote({ ...deity, id: p.eternal }))
  return sources
}
