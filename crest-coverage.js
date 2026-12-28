const partial = (note) => ({ status: 'partial', note })
const modeled = (note) => ({ status: 'modeled', note })
const stages = (note) => partial(`${note} Quest progress and income are outside the fight.`)
const marksman = stages('Basic hits restore health.')
const rogue = stages('Ability hits restore health.')
const warrior = stages('Damage refreshes healing over time based on physical power.')
const magician = stages('Ability hits restore mana.')
const titan = stages('Damage taken refreshes healing over time based on max health.')
const consort = stages(
  'Assumes three charges at entry. Damage near an ally consumes a charge for bonus damage.',
)
const guardian = stages('Assumes three charges at entry. Damage near an ally consumes a charge for healing.')

export const crestCoverage = {
  'marksman-crest': marksman,
  'sharpshooter-crest': marksman,
  'rogue-crest': rogue,
  'assassin-crest': rogue,
  'warrior-crest': warrior,
  'champion-crest': warrior,
  'magician-crest': magician,
  'wizard-crest': magician,
  'occult-crest': rogue,
  'warlock-crest': rogue,
  'titan-crest': titan,
  'goliath-crest': titan,
  'consort-crest': consort,
  'keeper-crest': consort,
  'guardian-crest': guardian,
  'warden-crest': guardian,
  pacifier: partial(
    'Dash distance estimated. Next physical hit tests the execute threshold. A kill enables a recast.',
  ),
  liberator: modeled('Cleanse and temporary shield.'),
  eviscerator: modeled('Attack speed, omnivamp and on-hit damage for six seconds.'),
  exodus: partial(
    'Assumed terrain impact, blast radius and knockback. Applies a stun and caster-only damage increase.',
  ),
  nex: partial(
    'Stores recent damage, then dashes, hits and slows nearby enemies. Area classification and reach estimated.',
  ),
  ortus: partial(
    'Enter starting Ortus stacks in Stacks & active effects. Takedowns during Limit Breaker refresh it. Assumes a five-second assist window.',
  ),
  witchstalker: modeled('Cleanse empowers the next damage instance. Actual damage controls healing.'),
  'abyssal-dart': partial(
    'Dart travel, mark, teleport, damage and slow. Assumes a clear projectile path and first available recast.',
  ),
  brutallax: modeled('Cleanse and tenacity. Successful basic hits extend the active duration.'),
  'iceskorn-talons': partial('Field grants power and speed to allies and slows enemies. Estimated radius.'),
  judgement: partial(
    'Area damage with reduced healing after the first hero. Estimated radius and cooldown interpolation.',
  ),
  gravitum: partial('True damage and grounding. Assumes a clear line to the chosen hero.'),
  epoch: modeled('Stasis at low health.'),
  soulbearer: modeled('Temporary shield, magical lifesteal and movement speed.'),
  'time-flux-band': modeled('Speed, position rewind, basic ability resets and missing mana restoration.'),
  voidgazer: partial('Damage, slow and caster-only exposure. Assumes a clear projectile path.'),
  obelisk: partial(
    'Enter starting souls in Stacks & active effects. Gain a soul when the marked hero dies within 3s of the enhanced basic. Farming is outside the fight.',
  ),
  tempest: partial('Seven pulses, reduced repeat hits and healing based on damage. Estimated reach.'),
  typhoon: partial('On-hit stacks grant attack speed. Dash distance and direction estimated.'),
  'winters-fury': partial(
    'Chillrend expands to 800 units over 3s. The model assumes a constant expansion speed.',
  ),
  'nyr-warboots': modeled('Decaying movement speed and regeneration.'),
  razorback: modeled('Both armor bonuses and reflection of pre-mitigation damage.'),
  'saphirs-mantle': partial(
    'Temporary and permanent health growth. Estimated radius. No collision size changes.',
  ),
  'gamma-gloop': partial('Impact damage, grounding and slow field. Midair steering omitted.'),
  reclamation: partial('Party cleanse within an estimated radius.'),
  silentium: modeled('Damage and silence on one hero.'),
  tranquility: partial('Heal and damage reduction within an estimated radius.'),
  'pygmy-dust': partial('Enemy version slows and reduces damage. Ally and self modes omitted.'),
  leafsong: partial('Movement speed and slow immunity within an estimated radius. No collision model.'),
  'rift-walkers': partial('Dash and pull. Estimated dash length and pull endpoint.'),
  sanctification: partial('Shield grants tenacity while intact. Estimated team radius.'),
  florescence: partial(
    'The model bounces low-health heroes within 110 units on placement. Later contact, airtime and travel are estimates.',
  ),
}
