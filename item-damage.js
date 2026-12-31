// Display and search index for the 1.19.1 catalogue (see data/fight-items.md).
// A tooltip's damage tag decides the output. The icons *inside* the formula
// describe inputs. Keep these separate from both the trigger and shop stats.
export const damageTypes = {
  physical: 'Physical damage',
  magical: 'Magical damage',
  true: 'True damage',
  execute: 'Execute',
  modifier: 'Damage modifier',
}
export const damageTriggers = {
  basic: 'Basic attack',
  ability: 'Ability',
  active: 'Active',
  reactive: 'Taking a hit',
  passive: 'Passive',
}
export const damageScales = {
  physicalPower: 'Physical power',
  magicalPower: 'Magical power',
  critChance: 'Crit chance',
  health: 'Own health',
  targetHealth: 'Target health',
  mana: 'Own mana',
  targetMana: 'Target mana',
  physicalArmor: 'Physical armor',
  targetArmor: 'Target armor',
  physicalPenetration: 'Physical pen.',
  abilityHaste: 'Ability haste',
  level: 'Level',
  damage: 'Other damage',
}

// Only direct formula inputs go into "Scales with". A hit that can crit is
// different from one whose damage uses the number of crit chance points.
function effect(type, trigger, text, ...scales) {
  return { type, triggers: trigger.split(' '), text, scales }
}

const effects = {
  // On-hit and charged attacks
  'bandits-toll': effect(
    'true',
    'basic',
    '15 plus 4% total physical power per basic ability on cooldown.',
    'physicalPower',
  ),
  'barbaric-cleaver': effect(
    'physical',
    'basic',
    'Cleave hits nearby enemies for up to 25% total physical power.',
    'physicalPower',
  ),
  'berserkers-axe': effect(
    'physical',
    'basic',
    'After a dash or leap, add 50 + 35% bonus physical power.',
    'physicalPower',
  ),
  'claw-of-hermes': [
    effect('true', 'basic', '75% of the mana drained from the target.', 'targetMana'),
    effect(
      'modifier',
      'ability',
      'Up to 12% more magical ability damage as the target loses mana.',
      'targetMana',
    ),
  ],
  'composite-bow': effect('physical', 'basic', '15 per hit.'),
  'cursed-scroll': effect(
    'physical',
    'basic',
    '20 + 2% max health to the target and yourself. Self-damage stops at 35% health.',
    'health',
  ),
  'fist-of-razuul': [
    effect(
      'magical',
      'basic',
      'At four stacks, add 2.5% max health. Multiply by 1.5 against heroes and monsters.',
      'health',
    ),
    effect('modifier', 'passive', 'Increases damage to minions by 25%.'),
  ],
  'gaia-greaves': effect(
    'physical',
    'basic',
    'At full Tremor, add 40 + 60% base physical power + 4% bonus health.',
    'physicalPower',
    'health',
  ),
  'heretics-blade': effect(
    'physical',
    'basic',
    '20 + 1 per level. Multiply by 1.5 against slowed or immobilized targets.',
    'level',
  ),
  kingsbane: effect('physical', 'basic', '25 per hit, increasing by 4 on consecutive hero hits up to 80.'),
  'lightning-hawk': effect(
    'magical',
    'basic',
    'At full Momentum, add 40 + 20% bonus physical power.',
    'physicalPower',
  ),
  marshal: effect('magical', 'basic', '10 + 1 per level for you and nearby allies.', 'level'),
  mindrazor: effect(
    'physical',
    'basic',
    'Cleave hits nearby enemies for up to 40% total physical power.',
    'physicalPower',
  ),
  omen: effect('physical', 'basic', 'At full Momentum, add 30 + 20% bonus physical power.', 'physicalPower'),
  'onixian-quiver': effect(
    'physical',
    'basic',
    'Ranged attacks fire two extra shots for 10–35% physical power each. They can crit. Extra shots are omitted in fights.',
    'physicalPower',
  ),
  overlord: [
    effect('physical', 'basic', 'Add 1% max health to the primary hit.', 'health'),
    effect(
      'physical',
      'basic',
      'Cleave adds up to 30% total physical power + 2.5% max health nearby.',
      'physicalPower',
      'health',
    ),
  ],
  prophecy: effect('magical', 'basic', '20 + 15% magical power.', 'magicalPower'),
  'rapid-rapier': effect('physical', 'basic', 'At full Momentum, add 30.'),
  rapture: effect(
    'physical',
    'basic',
    'Within 475 units, add 20 + 2.5% bonus health + 15% bonus physical power.',
    'health',
    'physicalPower',
  ),
  resolution: effect('physical', 'basic', '2.5% max mana.', 'mana'),
  ruination: effect(
    'true',
    'basic',
    '80% of mana drained over four seconds. Ability damage refreshes the bleed.',
    'targetMana',
  ),
  scattershot: effect(
    'physical',
    'basic',
    'Two secondary shots each deal 40% total physical power and can crit. Copied on-hit effects retain their types at half strength.',
    'physicalPower',
  ),
  shadebinder: effect(
    'magical',
    'basic',
    'Every third hit deals 25 + 25% magical power + 100% item ability haste in an area.',
    'magicalPower',
    'abilityHaste',
  ),
  'sky-splitter': effect(
    'physical',
    'basic',
    '5% of current target health, or 3.5% for ranged heroes. Minimum 12.',
    'targetHealth',
  ),
  solstice: effect(
    'physical',
    'basic',
    '10 + 0–35% total physical power from charges. Double the result at full charge.',
    'physicalPower',
  ),
  spectra: effect(
    'magical',
    'basic',
    'Every third hit deals 60 + 3 per level, increasing by up to 75% with missing target health.',
    'level',
    'targetHealth',
  ),
  'storm-breaker': effect(
    'magical',
    'basic',
    'At full Momentum, each of up to seven targets takes 70 + 20% total physical power. Copied on-hit effects keep their damage types.',
    'physicalPower',
  ),
  'tainted-rounds': effect(
    'magical',
    'basic',
    '10% bonus physical power + 0.2 per crit chance point. Up to double as the target loses health.',
    'physicalPower',
    'critChance',
    'targetHealth',
  ),

  // An ability primes these attacks. Damage is delivered by the hit.
  augmentation: effect('physical', 'basic', 'After a cast, add 90% base physical power.', 'physicalPower'),
  crescelia: effect('magical', 'basic', 'After a cast, add 50 + 20% magical power.', 'magicalPower'),
  elafrost: effect('magical', 'basic', 'After a cast, deal 50 + 2% bonus health in an area.', 'health'),
  oathkeeper: effect('magical', 'basic', 'After a cast, add 65 + 35% magical power.', 'magicalPower'),
  solaris: effect(
    'physical',
    'basic',
    'After a cast, add 45 + 35% bonus physical power. This hit can crit.',
    'physicalPower',
  ),
  'spell-slasher': effect('physical', 'basic', 'After a cast, add 45.'),

  // Spells, mixed triggers, area and reactive effects
  'astral-catalyst': effect(
    'magical',
    'basic ability',
    '40% bonus damage against shields, capped by the remaining shield.',
    'damage',
  ),
  brimstone: effect('magical', 'passive', '10 each second to nearby enemies.'),
  combustion: effect(
    'magical',
    'ability',
    '50 + 18% magical power to the target and nearby enemies.',
    'magicalPower',
  ),
  'demon-edge': effect(
    'magical',
    'basic ability',
    '45% bonus damage against shields, capped by the remaining shield.',
    'damage',
  ),
  entropy: effect('magical', 'ability', '3 + 3.5% magical power per trigger.', 'magicalPower'),
  'fire-blossom': effect(
    'magical',
    'passive',
    '15 + 1% bonus health per second, increasing by up to 40%.',
    'health',
  ),
  'frosted-lure': effect('true', 'passive', 'After four seconds nearby, deal 80 + 4% max health.', 'health'),
  'gaussian-greaves': effect(
    'magical',
    'passive',
    'Landing after a double jump deals 120 + 70% magical power.',
    'magicalPower',
  ),
  infernum: effect(
    'physical',
    'basic ability',
    'Four stacks burn for 4% of target max health over two seconds. Each 100 bonus physical power adds 1.5 percentage points. Each point of enemy bonus physical armor increases this damage by 0.8%.',
    'physicalPower',
    'targetHealth',
    'targetArmor',
  ),
  inquisition: effect('magical', 'ability', 'Casting releases a wave for 45 + 1.5% bonus health.', 'health'),
  malady: [
    effect(
      'physical',
      'basic ability',
      'Below 40% target health, add 20 + 15% bonus physical power + 4 per Demise stack.',
      'physicalPower',
    ),
    effect(
      'physical',
      'passive',
      'A killed unit explodes based on its max health. This explosion is outside the duel model.',
      'targetHealth',
    ),
  ],
  megacosm: effect(
    'magical',
    'ability',
    '2.5% of target max health over three seconds. Against heroes, add 6% of their bonus health.',
    'targetHealth',
  ),
  mutilator: effect(
    'physical',
    'basic ability',
    '1% target max health per hit. A damaging ability applies 3.5 times that amount once.',
    'targetHealth',
  ),
  noxia: effect(
    'magical',
    'ability',
    'A second, distinct ability deals 6% of target max health.',
    'targetHealth',
  ),
  'spectral-schematics': effect(
    'magical',
    'passive',
    'Immobilizing an enemy deals 40 + 5% of its current health.',
    'targetHealth',
  ),
  stigmata: effect('magical', 'ability', '5 every 0.75 seconds for three seconds.'),
  'tainted-guard': effect(
    'magical',
    'reactive',
    'When a basic attack hits you, the attacker bleeds for 30 + 30% bonus physical armor over three seconds.',
    'physicalArmor',
  ),
  'tainted-scepter': effect(
    'magical',
    'ability',
    'Malice adds 1.5 + 1% magical power per charge. The simulator assumes magical damage.',
    'magicalPower',
  ),
  'truesilver-bracelet': effect(
    'magical',
    'ability',
    'When the ultimate shield ends, it deals 40% of its original value, based on bonus health.',
    'health',
  ),
  vanquisher: effect('execute', 'basic ability', 'Taking a hero below 5% health triggers an execute.'),
  voidbinder: effect(
    'magical',
    'ability',
    '30 + 6% magical power over three seconds, up to double against wounded heroes.',
    'magicalPower',
    'targetHealth',
  ),
  'vyzar-carapace': effect('physical', 'basic ability', 'Three stacks deal 60–170 based on level.', 'level'),

  // These change damage already being dealt. They do not add a separate hit.
  alternata: effect('modifier', 'ability', 'Alternate ability damage increases by 15%.'),
  alternator: effect('modifier', 'ability', 'Alternate ability damage increases by 15%.'),
  caustica: effect(
    'modifier',
    'ability',
    'If the target has more than half health, magical ability damage increases by 0.2% per point of their bonus magical armor.',
    'targetArmor',
  ),
  'cursed-ring': effect('modifier', 'basic', 'Basic attacks deal 25% less damage.'),
  dynamo: effect('modifier', 'passive', 'Immobilized targets take 8% more damage.'),
  earthshaker: effect('modifier', 'ability', 'Each Battleborn stack increases ability damage by 1.25%.'),
  'echelon-cloak': effect(
    'modifier',
    'passive',
    'Camouflage increases damage by 8% through three seconds after leaving it.',
  ),
  envy: effect(
    'modifier',
    'basic',
    'After a dash, leap or leaving camouflage, the next attack can gain a guaranteed crit.',
  ),
  'flux-matrix': effect('modifier', 'passive', 'Nearby enemy heroes take 10% more magical damage.'),
  imperator: effect(
    'modifier',
    'basic ability',
    'Critical strikes gain 30 percentage points of crit damage.',
  ),
  'lucky-feather': effect('modifier', 'passive', 'Increases damage to monsters and minions by 5%.'),
  'manta-scythe': effect(
    'modifier',
    'passive',
    'Deal 8% more damage to isolated targets. Basic attacks deal 50% more damage to minions and small monsters.',
  ),
  necrosis: effect('modifier', 'ability', 'Ultimate damage increases by 15%.'),
  'nether-shard': effect('modifier', 'ability', 'Increases ability damage to monsters by 12%.'),
  'nuclear-rounds': effect(
    'modifier',
    'ability',
    'Crit chance raises ability damage by 10–20%. The ability keeps its original damage type.',
    'critChance',
  ),
  orion: effect('modifier', 'basic', 'On-hit attacks increase damage against that target by up to 16%.'),
  overseer: effect('modifier', 'ability', 'Ultimate damage increases by 15%.'),
  soulbinder: effect('modifier', 'ability', 'At 1,450 units or farther, abilities deal 8% more damage.'),
  'spear-of-desolation': effect(
    'modifier',
    'ability',
    'Casting an ultimate increases damage by 10% for six seconds.',
  ),
  'spirit-of-amir': effect('modifier', 'ability', 'Increases ability damage to monsters by 12%.'),
  'tainted-blade': effect(
    'modifier',
    'ability',
    'Ability damage makes blighted targets take 5% more damage.',
  ),
  'tainted-trident': effect(
    'modifier',
    'ability',
    'Abilities against blighted targets deal 3% more damage plus 0.06% per point of physical penetration.',
    'physicalPenetration',
  ),
  viper: effect('modifier', 'basic ability', 'Eroded targets take 10% more on-hit and ability damage.'),
  'void-crystal': effect(
    'modifier',
    'passive',
    'Magical damage increases by 2% per stack, up to four stacks.',
  ),
  'world-breaker': effect(
    'modifier',
    'passive',
    'Magical damage increases by 2% per stack, up to six stacks.',
  ),
  'wraith-leggings': effect(
    'modifier',
    'ability',
    'Magical abilities deal 12% more damage to heroes below 40% health.',
  ),

  // Crests
  'consort-crest': effect('magical', 'basic ability', 'With an ally nearby, a charge adds 10 damage.'),
  'keeper-crest': effect('magical', 'basic ability', 'With an ally nearby, a charge adds 15 damage.'),
  pacifier: effect(
    'physical',
    'basic ability',
    'On the next physical hit after dashing, add 30 + 25% bonus physical power. Multiply by 2.5 below 20% target health.',
    'physicalPower',
  ),
  eviscerator: effect(
    'physical',
    'basic',
    'During the active, add 10% total physical power on hit. The simulator assumes physical damage.',
    'physicalPower',
  ),
  exodus: [
    effect('magical', 'active', 'Terrain impact deals 90 + 80% bonus physical power.', 'physicalPower'),
    effect('modifier', 'active', 'Knocked-back heroes take 20% more damage from you for one second.'),
  ],
  nex: effect(
    'physical',
    'active',
    'The dash deals 100% bonus physical power plus stored damage.',
    'physicalPower',
    'damage',
  ),
  witchstalker: effect(
    'true',
    'basic ability',
    'The next hit deals 4% target max health, doubled after a successful cleanse.',
    'targetHealth',
  ),
  'abyssal-dart': [
    effect('true', 'active', 'The marking dart deals 10.'),
    effect('physical', 'active', 'Teleporting deals 80 + 20% bonus physical power.', 'physicalPower'),
  ],
  judgement: effect('magical', 'active', '70 + 40% total physical power in an area.', 'physicalPower'),
  gravitum: effect('true', 'active', '80 + 20% bonus physical power.', 'physicalPower'),
  voidgazer: [
    effect('magical', 'active', '100 + 35% magical power.', 'magicalPower'),
    effect('modifier', 'active', 'Targets take 15% more damage from you for three seconds.'),
  ],
  obelisk: effect(
    'magical',
    'basic',
    'The next attack adds 50 + 15% magical power + 6 per soul.',
    'magicalPower',
  ),
  tempest: effect(
    'magical',
    'active',
    '15 + 15% magical power per strike, reduced to 20% on repeat hits.',
    'magicalPower',
  ),
  'winters-fury': [
    effect('magical', 'active', '100 + 20% magical power in an area.', 'magicalPower'),
    effect('modifier', 'active', 'Targets take 10% more magical damage for three seconds.'),
  ],
  razorback: effect('true', 'reactive', 'Reflect 15% of incoming hero damage before mitigation.', 'damage'),
  'saphirs-mantle': effect('true', 'active', '60 + 1.25% bonus health in an area.', 'health'),
  'gamma-gloop': effect('magical', 'active', 'Landing deals 80 + 3% bonus health.', 'health'),
  silentium: effect(
    'magical',
    'active',
    '50 + 20% magical power + 20% bonus physical power.',
    'magicalPower',
    'physicalPower',
  ),

  // Outside hero-only fights
  hunt: [
    effect('true', 'active', 'Slay deals 600 to a minion or monster.'),
    effect('true', 'passive', 'Forest Dweller burns monsters for three seconds.'),
  ],
  'wild-hunt': [
    effect('true', 'active', 'Slay deals 1,200 to a minion or monster.'),
    effect('true', 'passive', 'Forest Dweller burns monsters for three seconds.'),
  ],
  'catalytic-drive': [
    effect('execute', 'basic', 'Executes a minion or small monster.'),
    effect('magical', 'basic', 'The execution deals 60 + 5% health to nearby enemies.', 'health'),
  ],
  'cybernetic-drive': [
    effect('execute', 'basic', 'Executes a minion or small monster.'),
    effect('magical', 'basic', 'The execution deals 80 + 5% health to nearby enemies.', 'health'),
  ],
}

export const itemDamage = Object.fromEntries(
  Object.entries(effects).map(([id, value]) => [id, [value].flat()]),
)
