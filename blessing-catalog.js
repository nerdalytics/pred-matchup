// Reviewed against data/blessings.json and the 1.19.1 export.
// Notes describe the simulated scope. A partial entry states what is missing.
const modeled = (note) => ({ status: 'modeled', note })
const stats = (note) => ({ status: 'stats', note })
const partial = (note) => ({ status: 'partial', note })
const outside = (note) => ({ status: 'outside', note })

export const blessingCoverage = {
  aion: partial('Mana regeneration stacks on cast. Gold is outside the fight.'),
  philosopher: outside('Gold income only.'),
  sacrifice: partial('Mana over time. Later hits refresh the recovery window.'),
  'bottomless-vial': stats('River buff kills add magical power. Set remaining potion charges separately.'),
  'arcane-resonance': partial('Mana regeneration speeds basic cooldowns. No gold income.'),
  perfection: modeled('Basic cooldown progress tracks the health threshold.'),
  'runic-focus': partial(
    'Current mana modifies spell power scaling. Item conversions use the starting build.',
  ),

  demiurge: partial('Listed item stats and supported item damage. Other item passives vary.'),
  'tri-core': partial('Random damage type on each hit. Uses raw basic damage as the percentage base.'),
  construct: stats('Health and ability haste by level.'),
  'bio-mechanical-fusion': stats('Converts whole groups of magical power.'),
  'cursed-corrupted': stats('Converts critical chance to ability haste.'),
  'memory-leak': partial('Entered mana and the movement threshold. Midfight mana cap growth is omitted.'),
  bloatware: modeled('Outgoing and incoming damage by occupied item slots.'),

  exarch: partial(
    'Timed attack speed and on-hit damage for heal or shield recipients. Some self-heals have no source.',
  ),
  illumination: stats('Health regeneration from bonus mana regeneration.'),
  preservation: modeled('Amplifies incoming heals and shields.'),
  revelation: modeled('Casting reduces running basic cooldowns.'),
  fervour: modeled('Basic hits heal nearby allies and the attacker.'),
  omnipresent: partial('Movement bonus outside the assumed combat window.'),
  'delayed-fate': partial('Defers mitigated ability damage. Deferred ticks skip additional procs.'),

  idrisil: partial(
    'Armor becomes a shield at the threshold. Shield uses listed armor before temporary shreds.',
  ),
  'cold-hearted': modeled('Basic attackers lose stacking movement speed.'),
  mending: partial('Refreshes healing over time. Duration differs between sources.'),
  'frost-snap': modeled('Amplifies damage against immobilized targets.'),
  'icy-touch': modeled('Basic hits slow enemy attack speed.'),
  glacier: stats('Magical armor for entered gold increments.'),
  'diamond-tip': partial(
    'Boosts listed flat penetration per completed item. Percentage penetration stays separate.',
  ),

  knell: partial('Rust shreds and steals both armors. Multiple wielders share one target debuff.'),
  frequency: modeled('Active Rust stacks boost attack speed and basic cooldown progress.'),
  patina: modeled('Shield after a damage-free interval and movement while shielded.'),
  dampening: modeled('Reduces damage from distant attackers.'),
  peal: modeled('Ultimate haste and a timed maximum Rust window.'),
  fracture: modeled('Extra damage from the attacker at full Rust.'),
  'resonant-repair': modeled('Immobilization grants tenacity and healing over time.'),

  krix: modeled('Per-target health growth, true damage and healing with a ranged penalty.'),
  voracity: partial('Hero kills heal. Gold and nonhero kills are outside the fight.'),
  bulk: stats('Max health by level. Size does not affect aiming.'),
  'festering-wounds': partial(
    'Immobilization and tracked burns apply blight. Some hero-specific ticks are omitted.',
  ),
  cannibalism: modeled('Entered and simulated takedowns grant max health.'),
  'feeding-frenzy': modeled('Counts nearby living enemies unless a count was entered.'),
  'thick-hide': modeled('One flat reduction per basic or ability cast against each target.'),

  lotus: partial(
    'Entered stat rolls and random takedown rewards. No historical damage rolls or two-minute crossings.',
  ),
  'early-bloom': outside('The scoreboard supplies the actual hero level.'),
  flawless: modeled('First damaging hit of a cast heals the caster and nearby allies.'),
  masterpiece: modeled('Takedowns stack timed movement and damage.'),
  immaculate: modeled('Damage reduction above the health threshold.'),
  'prima-donna': modeled('Modifies damage dealt and received.'),
  fragrance: modeled('Close-range bonus to true and magical damage.'),

  marrow: partial('Missing health scales damage healing. Area classification uses spell descriptions.'),
  leech: partial('Steals nearby base regeneration. Victim regeneration bottoms out at zero.'),
  'blood-bank': modeled('Damage charges expire after three seconds and affect basic lifesteal.'),
  'taste-of-iron': partial('Tracked burns grant a damage bonus. Some hero-specific ticks are omitted.'),
  roses: partial('Hero kills boost Marrow. Gold is outside the fight.'),
  jealousy: modeled('Damage rises linearly as health drops.'),
  'the-maw': partial('Bonus true damage uses raw basic damage below the health threshold.'),

  nihil: partial(
    'Doom builds during sustained contact. Armor and power affect direct combat, without recalculating item conversions.',
  ),
  'growing-threat': modeled('Damage and omnivamp at the minute threshold.'),
  'from-the-abyss': partial('Max health regeneration during combat or modeled concealment. No vision map.'),
  'mana-siphon': modeled('Ability hits steal available mana.'),
  'adaptive-plating': partial('Separate armor stacks. Reset follows the estimated combat window.'),
  inescapable: partial('Slows nearby Blink and mobility casts. Some stance-specific movements are omitted.'),
  terror: partial('Reduces outer tower damage by 25%. Monsters and minions are absent.'),

  pilow: partial('Stacks a nearby cast debuff. Size does not affect aiming.'),
  bioluminescence: partial('Damage amplifies subsequent hits. Reveals do not change vision.'),
  'harmonic-currents': partial('Missing health and mana recovery refreshes on cast.'),
  diffusion: modeled('Increases Pilow range and duration.'),
  neurotoxin: modeled('Amplifies incoming damage for each Pilow stack.'),
  convection: modeled('Uses entered stacks or the caster’s active Pilow stacks.'),
  'lil-sucker': partial(
    'Movement stacks use a percentage on each participant, without matching absolute speeds.',
  ),

  satariel: partial(
    'Fearless modifies max health, attack speed and ability power scaling. No item recalculation or respawn.',
  ),
  'demonic-bargain': outside('Gold income only.'),
  risen: modeled('Applies omnivamp once at three Fearless stacks.'),
  'hellfire-strikes': partial('Level-based true damage. The base value differs between sources.'),
  'broken-wings': partial('Locks ordinary movement to base speed. Some forced movement and slows remain.'),
  rite: partial('Haste and health cost on cast. Health cost cannot kill the caster.'),
  psychosis: modeled('Compares distance to living enemy heroes for each hit.'),

  thraex: modeled('Last basic target deals less damage and receives more until the mark expires.'),
  'alphas-court': modeled('Damage bonus while isolated from living allies.'),
  'savage-strikes': modeled('Stacking bonus damage heals for the actual damage dealt.'),
  'the-king': outside('Gold income only.'),
  ferocity: partial('Attack speed stacks during the estimated combat window.'),
  'rallying-roar': modeled('Ultimate haste and a nearby movement buff on casting the ultimate.'),
  'golden-mane': partial('Reduces non-area basic and spell damage. Area tags are inferred.'),

  vermis: modeled('Three quick basic hits on one enemy trigger bonus damage.'),
  brace: partial('Opening damage reduction and tenacity. Re-entry into combat is omitted.'),
  crush: modeled('Immobilization triggers damage with a per-target cooldown.'),
  mechadrive: modeled('Basic hits shorten the remaining secondary cooldown.'),
  'melting-point': partial('Checks starting physical armor before temporary combat modifiers.'),
  breach: modeled('Damaging ultimates reduce physical armor for four seconds.'),
  'sub-surface': partial('Reduces damage from inferred area abilities.'),

  vesh: modeled('Every ability hit adds a burn scaled by match minute.'),
  lich: stats('Magical lifesteal by level.'),
  'tithe-of-death': modeled('Takedowns restore mana and stack basic haste to the cap.'),
  'the-tenth-seal': modeled('Ultimate haste and damage after reaching level ten.'),
  'mind-rot': partial('Adds current health damage once per cast on each target.'),
  phylactery: modeled('Ultimate grants a mana-based shield and accelerates running cooldowns.'),
  millennia: modeled('Ultimate damage by full match minute.'),

  weald: partial('Missiles deal true damage. Secondary on-hit effects are omitted.'),
  forage: outside('Minion and monster rewards only.'),
  'dryads-boon': modeled('Basic hits shorten running basic cooldowns.'),
  'natural-resistance': modeled('Low health grants tenacity and a timed cleanse.'),
  'wind-rider': partial(
    'Attack speed on Blink and mobility casts. Some movement and stealth exits are omitted.',
  ),
  barkskin: partial('Returns damage on a cooldown. Secondary on-hit effects are omitted.'),
  taproot: modeled('Basic hits heal from bonus physical power.'),

  xyris: modeled('Damage scales with entered unit kills, independently of creep score.'),
  furor: partial('Opening attack speed only. Re-entry into combat is omitted.'),
  dominance: modeled('Kills and recent damage assists restore missing health.'),
  'iron-will': modeled('Basic-hit healing increases on critical strikes.'),
  'cull-the-weak': partial(
    'Hero kills restore missing mana. Monster and minion damage is outside the fight.',
  ),
  'bone-collector': stats('Critical chance at 100 entered unit kills.'),
  eviscerate: modeled('Damage bonus above the target health threshold.'),
}
