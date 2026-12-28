import { data, patch as article } from './coverage-sources.js'

// Keep report numbers stable when measurements are resolved. Estimates come from
// fight-items.js, item-events.js, item-helpers.js, crest-combat.js and crest-events.js.
const cleaveRadius = [
  'How far from the main target does cleave reach?',
  'The model uses 350 units. Film one basic hit and show the farthest unit hit and the nearest one missed.',
]
const cleaveFalloff = [
  'Does cleave damage fall evenly with distance?',
  'Record splash damage on matching targets near the center, halfway out and at the edge. Keep power and armor fixed.',
]
const patch = (version, slug) => [[`Patch ${version}`, article(slug)]]
const supportAuras = patch('1.4', 'v1-4-patch-notes')
const frostguardAndConduit = patch('1.13.2', '1.13.2_Patch_Notes')

export const measurements = [
  [101, 'item:barbaric-cleaver', ...cleaveRadius],
  [102, 'item:barbaric-cleaver', ...cleaveFalloff],
  [
    103,
    'item:brimstone',
    'How far does Blaze burn enemies?',
    'The model uses 550 units. Step away from a stationary enemy and show where the damage ticks stop.',
  ],
  [
    104,
    'item:citadel',
    'How close must an enemy be to lose physical armor?',
    'The model uses 550 units. Record identical noncritical ranged hits on the same enemy just inside and outside the effect.',
  ],
  [
    105,
    'item:citadel',
    'How close must an enemy be to raise your armor?',
    'The model uses 550 units. Approach one enemy hero and show where your armor bonus appears.',
  ],
  [
    106,
    'item:combustion',
    'How far does Pyro splash from the first target?',
    'The model uses 350 units. Use a single-target spell with Pyro ready and show which nearby units take damage.',
  ],
  [
    107,
    'item:elafrost',
    'How far does Frostblade spread from the target?',
    'The model uses 350 units. Cast a skill, then land one basic and show the farthest unit slowed.',
  ],
  [
    108,
    'crest:exodus',
    'How far from the impact does the grenade hit?',
    'The model uses 350 units. Film the grenade hitting the ground beside a stationary enemy and show where damage stops.',
  ],
  [
    109,
    'crest:exodus',
    'How far does the grenade push a hero?',
    'The model uses 350 units. On open ground, show the target’s position before the hit and when the push ends.',
  ],
  [
    110,
    'crest:florescence',
    'How close must a jump land to trigger an existing Starshroom?',
    'The model uses 300 units after placement. Jump near the edge of a fresh pad and show a bounce and a miss.',
  ],
  [
    111,
    'crest:florescence',
    'How long does a Starshroom bounce last?',
    'The model uses 1 second. On flat ground, record lift-off and landing with no extra jump or dash.',
  ],
  [
    112,
    'crest:florescence',
    'How far can a hero travel sideways during a bounce?',
    'The model uses 600 units. Hold one direction and show takeoff, landing and the hero’s movement speed.',
  ],
  [
    113,
    'item:flux-matrix',
    'How far does the magic damage increase reach?',
    'The model uses 550 units. Compare the same spell against one hero at different distances. Show the damage and positions.',
  ],
  [
    114,
    'item:frosted-lure',
    'Does Frostwave start charging at its full damage range?',
    'The model uses 650 units for both. Stay just inside the edge for 4 seconds and show whether the wave fires.',
  ],
  [
    115,
    'item:gaussian-greaves',
    'How long after a double jump does System Shock hit?',
    'System Shock triggers on landing. On level ground, record the second jump, landing and first damage number. Keep the enemy close.',
    {
      sources: [
        ['Patch 1.10', article('v1-10-echoes-of-immortals-patch-notes')],
        ['1.19.1 export', data('54817-L54822')],
      ],
    },
  ],
  [
    116,
    'crest:iceskorn-talons',
    'Where does the ice field stop slowing enemies?',
    'The model uses 700 units from the cast point. Show an enemy crossing the edge and when the slow disappears.',
  ],
  [
    117,
    'item:inquisition',
    'How far does Psywave reach from the caster?',
    'The model uses 550 units. Cast a non-damaging skill and show the farthest enemy hit by the pulse.',
  ],
  [
    118,
    'crest:judgement',
    'How far does Thunder Cleaver reach?',
    'The model uses 550 units. Show a stationary target just inside and outside the damage area.',
  ],
  [
    119,
    'crest:judgement',
    'How does the cooldown change between levels 1 and 18?',
    'The model scales evenly from 24 to 10 seconds. Record your level and the first cooldown shown at two intermediate levels.',
  ],
  [
    120,
    'crest:leafsong',
    'How far away can an ally receive Phantom Rush?',
    'The model uses 1,000 units. Show the ally’s position at activation and whether they gain movement speed.',
  ],
  [121, 'item:mindrazor', ...cleaveRadius],
  [122, 'item:mindrazor', ...cleaveFalloff],
  [
    123,
    'crest:nex',
    'How far does Reap dash?',
    'The model uses 400 units. Activate on open ground and show the starting and ending positions against fixed landmarks.',
  ],
  [
    124,
    'crest:nex',
    'How far from the dash endpoint does Reap hit?',
    'The model uses 550 units. Show where the dash ends and which nearby heroes take damage.',
  ],
  [
    125,
    'crest:nex',
    'Does an area skill that hits one hero store 8% or 18%?',
    'Nex stores 8% from an area ability even if it hits only one hero. The 18% rate applies to single-target damage. See #162 for uncertain area classifications.',
    [
      ['Patch 0.12', article('early-access-patch-v0-12')],
      ['Patch 1.7.3', article('v1-7-3-patch-notes')],
      ['1.19.1 export', data('55719-L55724')],
    ],
  ],
  [126, 'item:overlord', ...cleaveRadius],
  [127, 'item:overlord', ...cleaveFalloff],
  [
    128,
    'crest:pacifier',
    'How far does Adrenalize dash?',
    'The model uses 400 units. Dash across open ground and show the start and end against fixed landmarks.',
  ],
  [
    129,
    'crest:reclamation',
    'How far can Purify reach an ally?',
    'The model uses 1,000 units. Show the ally’s position at activation and whether a fresh slow clears immediately.',
  ],
  [
    130,
    'crest:rift-walkers',
    'How far does Rift Snatcher dash?',
    'The model uses 400 units. Show the caster’s start and end positions on open ground, separate from the enemy pull.',
  ],
  [
    131,
    'crest:rift-walkers',
    'Where does a pulled enemy stop?',
    'The model pulls to the caster’s dash endpoint. Show both heroes as the pull finishes, away from walls.',
  ],
  [
    132,
    'crest:sanctification',
    'How far can Safeguard reach an ally?',
    'The model uses 1,000 units. Show the ally’s distance at activation and whether a shield appears.',
  ],
  [
    133,
    'crest:saphirs-mantle',
    'How far does Atlas deal true damage?',
    'The model uses 550 units. Show the caster and the most distant hero who takes damage on activation.',
  ],
  [
    134,
    'item:shadebinder',
    'How far does the third hit splash?',
    'Shadebinder’s third hit deals damage to the target and enemies within 250 units of it.',
    [
      ['Patch 1.18.2', article('Patch_Notes_1.18.2')],
      ['1.19.1 export', data('52696-L52701')],
    ],
  ],
  [
    135,
    'crest:tempest',
    'How far from the caster can Overcharge strike?',
    'The model uses 900 units. Move away from a single enemy during the effect and show where the pulses stop.',
  ],
  [
    136,
    'crest:tranquility',
    'How far away can Grace heal an ally?',
    'The model uses 1,000 units. Show a wounded ally’s position and health immediately before and after the cast.',
  ],
  [
    137,
    'item:truesilver-bracelet',
    'How far does Reprisal explode when the shield ends?',
    'The model uses 550 units. Show the caster and nearby enemies at shield loss, with the burst damage visible.',
  ],
  [
    138,
    'crest:typhoon',
    'How far does Mirage dash?',
    'The model uses 400 units. Build four stacks, then dash across open ground and show the start and end positions.',
  ],
  [
    139,
    'item:wardens-faith',
    'How far does Mocking Presence reduce enemy physical power?',
    'The model uses 550 units. From the enemy’s view, show physical power as the wearer moves closer.',
  ],
  [
    140,
    'crest:winters-fury',
    'How far does Chillrend reach at full size?',
    'Chillrend expands to 800 units over 3s. The model assumes even growth.',
    [
      ['Patch 1.10', article('v1-10-echoes-of-immortals-patch-notes')],
      ['1.19.1 export', data('50844-L50849')],
    ],
  ],
  [
    141,
    'item:marshal',
    'How far does Sheriff reach allies?',
    'Allies within 1,100 units gain attack speed and extra on-hit damage.',
    supportAuras,
  ],
  [
    142,
    'item:tainted-charm',
    'How far does Blighted Presence reach?',
    'The slow and healing reduction reach enemy heroes within 750 units.',
    supportAuras,
  ],
  [
    143,
    'item:vanguardian',
    'How far does Guardian grant armor?',
    'Allies within 850 units gain both armor bonuses.',
    supportAuras,
  ],
  [
    144,
    'item:gaussian-greaves',
    'How far does System Shock reach on landing?',
    'The wave hits enemies within 350 units of the landing point.',
    patch('1.10', 'v1-10-echoes-of-immortals-patch-notes'),
  ],
  [
    145,
    'crest:florescence',
    'How close must a hero be to bounce immediately on placement?',
    'The initial Starshroom bounce reaches 110 units. Later jumps have a separate contact check.',
    patch('1.12.6', 'v1-12-6-patchnotes'),
  ],
  [
    146,
    'item:frostguard',
    'How far do Chilling Presence pulses reach?',
    'The aura applies Stifle within 850 units. Incoming basic hits trigger it separately.',
    frostguardAndConduit,
  ],
  [
    147,
    'item:void-conduit',
    'How far does the Relativity aura reach?',
    'The wearer and allies within 1,100 units share the effect.',
    frostguardAndConduit,
  ],
  [
    148,
    'item:frosted-lure',
    'How far does Frostwave damage enemies?',
    'Frostwave deals damage within 650 units when it fires.',
    patch('1.15.3', 'Patch_Notes_1.15.3'),
  ],
  [
    149,
    'crest:consort-crest crest:keeper-crest',
    'How close must an ally be to spend a damage charge?',
    'The model uses 1,000 units. In match footage, show the crest stage, ally position and charge count before and after a hit.',
  ],
  [
    150,
    'crest:guardian-crest crest:warden-crest',
    'How close must an ally be to spend a healing charge?',
    'The model uses 1,000 units. In match footage, show the crest stage, ally position and charge count before and after a hit.',
  ],
]
