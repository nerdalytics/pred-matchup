import { data, patch } from './coverage-sources.js'
import { measurements } from './coverage-measurements.js'

// Public references. Append new numbers, never renumber or reuse one. When
// evidence settles a question, keep its number and add the answer and sources.
const growth =
  'Use no bonus power. Record a noncritical hit at two levels, the level and the target’s armor each time. Separate the hits in a clip.'
const delay =
  'Use zero haste. Pick up or trigger the refund early, then late in the same cooldown on another cast. Record the timer immediately before and after each trigger.'
const reach =
  'Use a stationary target. Record the last hit and first miss, with a distance marker or another ability of known range in view.'
const assist =
  'augment:endless-hunt augment:execution-mandate augment:ritual-of-death augment:flow-state crest:ortus'
const mercy = 'hero:kira item:solaris'

const open = [
  [
    166,
    'hero:akeron',
    'How does power change Consume’s execute threshold?',
    'The model starts at 10% of target max HP and adds 0.03 percentage points per bonus physical power and 0.02 per magical power. This interprets later patch percentages using the per-point wording in 1.8. Record the execute indicator at fixed rank and target HP, changing one power stat at a time.',
    {
      likely: true,
      sources: [
        ['Patch 1.8', patch('v1-8-patch-notes')],
        ['Patch 1.12', patch('v1-12-patch-notes')],
        ['Patch 1.14.4', patch('v1.14.4_Patch_Notes')],
        ['Patch 1.18.2', patch('Patch_Notes_1.18.2')],
        ['Patch 1.19', patch('PatchNotes_1.19')],
        ['1.19.1 export', data('12445-L12451')],
      ],
    },
  ],
  [
    167,
    'hero:akeron',
    'Does the bite heal scale with missing or maximum health?',
    'The model uses missing health. Patch 1.8 and the 1.19.1 export agree. Patch 1.15.3 labels the adjustment as maximum health. Compare two nonlethal bites at different starting HP. Keep maximum HP and bite damage fixed, avoid overhealing and record the recovery.',
    {
      likely: true,
      sources: [
        ['Patch 1.8', patch('v1-8-patch-notes')],
        ['Patch 1.15.3', patch('Patch_Notes_1.15.3')],
        ['1.19.1 export', data('12445-L12451')],
      ],
    },
  ],
  [
    168,
    'hero:greystone',
    'How does missing HP change the heal between its minimum and maximum?',
    'The heal rises from 14/16/18% to 35/40/45% of maximum HP. Record starting, maximum and restored HP at several starting health fractions. Keep rank and power fixed. The model uses a straight line.',
    {
      sources: [
        ['Patch 1.4.5', patch('v1-4-5-patch-notes')],
        ['Patch 1.15.3', patch('Patch_Notes_1.15.3')],
        ['1.19.1 export', data('24232-L24238')],
      ],
    },
  ],
  [
    163,
    'hero:kallari',
    'Does Death Mark gain 4 or 5 base damage per level?',
    'Patch 1.11.2 lowered growth to 4. The export still shows 5. Capture the passive card at two levels with no bonus power.',
  ],
  [
    164,
    'hero:greystone',
    'How does magical power affect Stone Forged Soul’s heal?',
    'At fixed max HP and missing HP, compare healing at two magical power values. Record both power values and the actual HP restored, avoiding overheal.',
  ],
  [
    1,
    'hero:adele',
    'Does Acacia’s true damage scale with bonus or total physical power?',
    'At level 1 with 43 physical power and no bonuses, hit once. Look for 5 true damage with bonus scaling or about 18 with total scaling. Record the true portion separately.',
  ],
  [
    2,
    'hero:adele',
    'Can Acacia’s true damage crit?',
    'Use some crit chance without on-hit damage. Compare the true number on a crit and a normal swing at identical power. The model keeps it constant.',
  ],
  [
    3,
    'hero:adele',
    'How far does Acacia reach?',
    `The sources list 250 and 1,300 units. Use the melee basic. Imperial Lash is a separate attack. ${reach}`,
  ],
  [
    4,
    'hero:adele',
    'What is Queen’s Garden’s base cooldown at rank 2 or 3?',
    'The model uses 120/100/80s. Patches 1.13.2 and 1.14 both start from 115/95/75s, but 1.14 gives 120/95/75s. The 1.19.1 export and wiki agree with 1.13.2. Record rank 2 or 3 with zero haste.',
    {
      likely: true,
      sources: [
        ['Patch 1.13.2', patch('1.13.2_Patch_Notes')],
        ['Patch 1.14', patch('Patch_notes_1.14')],
        ['1.19.1 export', data('36064-L36076')],
        ['Wiki · Adele', 'https://predecessor.wiki.gg/wiki/Adele'],
      ],
    },
  ],
  [
    5,
    'augment:court-of-roses',
    'Is there a distance limit for the nearest ally?',
    'Team footage is enough. With Iron Rose learned, show the nearest ally’s distance and whether the tether appears when the effect triggers. The old 2,000-unit rule covered multiple allies.',
  ],
  [
    11,
    'hero:countess',
    'How much magical power adds one point of percentage damage to Feast?',
    'Keep the rank, target health and magic armor fixed. Record magical power and damage at two power values on fresh targets without Haemorrhage.',
  ],
  [
    12,
    'hero:dekker',
    'Does rank 3 Stasis Bomb start at 110 or 120 damage?',
    'The model uses 120, as listed in the 1.19.1 export and CheckTheMeta. Patch 1.12 and the wiki give 110. The wiki also retains an older stun duration. Show the rank 3 ability card at zero magical power.',
    {
      likely: true,
      sources: [
        ['Patch 1.12', patch('v1-12-patch-notes')],
        ['Patch 1.12.6', patch('v1-12-6-patchnotes')],
        ['Patch 1.19', patch('PatchNotes_1.19')],
        ['1.19.1 export', data('16956-L16962')],
        ['CheckTheMeta · Dekker', 'https://checkthemeta.com/predecessor/heroes/dekker'],
        ['Wiki · Dekker', 'https://predecessor.wiki.gg/wiki/Dekker'],
      ],
    },
  ],
  [
    13,
    'hero:kira',
    'Does Mercy apply 65% effectiveness only to the extra crit damage?',
    'With partial crit chance and no Imperator or on-hit items, compare Mercy’s normal and critical damage at identical power and Vengeance stacks.',
  ],
  [
    14,
    mercy,
    'Do Mercy and Solarblade share a crit roll?',
    'Give Kira Solaris and partial crit chance. Record both numbers on the same cast. One mixed normal and critical pair would disprove a shared roll.',
  ],
  [
    15,
    'hero:kwang',
    'Does a fully shielded bolt trigger Energized?',
    'From a replay, show a bolt absorbed entirely by a damage shield and the running cooldown before and after. Separate it from a projectile block.',
  ],
  [
    16,
    'hero:kwang',
    'Does Light of the Heavens cost 70 or 75 mana?',
    'Show the skill card or mana immediately before and after a cast without a mana refund or cost reduction.',
  ],
  [
    17,
    'hero:narbash',
    'Can Song of My People switch again after 0.5s or 1s?',
    'Record the earliest accepted second toggle with zero haste. The fight does not switch stances. A block window measures something else.',
  ],
  [
    18,
    'hero:neon',
    'Does Final Thread’s recast scale linearly with missing health?',
    'The recast bonus caps at 90%. Compare the same explosion at full, half and low HP with unchanged armor and power. Record HP just before each explosion and the damage.',
    {
      sources: [
        ['Patch 1.12', patch('v1-12-patch-notes')],
        ['Patch 1.12.6', patch('v1-12-6-patchnotes')],
        ['1.19.1 export', data('36722-L36727')],
      ],
    },
  ],
  [
    19,
    'hero:sevarog',
    'Is rank 1 Siphon’s cooldown 6.6s or 7s?',
    'At zero haste, capture the time from the first cast to ready. Only ranks 1–4 differ.',
  ],
  [
    20,
    'hero:shinbi',
    'How far does Shinbi’s melee basic Kiba reach?',
    'The model uses the wiki’s 300 units for Kiba. The export describes a melee attack but lists 1,300 under ATTACK_RANGE. Line Tempo is a separate spell. Its wolf travels 1,650 units in patch 1.19. Show Kiba’s last hit and first miss against a stationary target with a distance marker.',
    {
      sources: [
        ['Patch 1.19', patch('PatchNotes_1.19')],
        ['Patch 1.19.1', patch('Patch_Notes_1.19.1')],
        ['Range stat', data('34977-L34980')],
        ['Kiba', data('35314-L35320')],
        ['Line Tempo', data('35354-L35361')],
        ['Wiki hero data', 'https://predecessor.wiki.gg/wiki/Module%3AHeroes/data'],
      ],
    },
  ],
  [21, 'hero:steel', 'How does the light punch scale with level?', growth],
  [22, 'hero:steel', 'How does the heavy punch scale with level?', growth],
  [
    23,
    'hero:the-fey',
    'Does a new Natural Infusion stack refresh all stacks?',
    'Land two qualifying hits four seconds apart. Record haste just after the first stack would expire at six seconds. A partial drop means separate timers.',
  ],
  [24, 'hero:twinblast', 'How does one LUNARI 4.0 bullet scale with level?', growth],
  [
    25,
    'hero:zinx',
    'Is there a cap on simultaneous Refibrillator burns?',
    'Record closely spaced hits on one target. Show each application and the overlapping tick numbers before the earliest burn expires.',
  ],
  [
    26,
    'augment:apex-hunter',
    'Is the swipe bonus 70% or 80% below 20% HP?',
    'Chrono Swipe deals 70% extra damage below 20% HP. Patch 1.7.3 updated the bonus under “Swipe” after 1.6.2. Patch 1.8 changed the threshold. The 1.19.1 description confirms both.',
    [
      ['Patch 1.6.2', patch('v1-6-2-patch-notes')],
      ['Patch 1.7.3', patch('v1-7-3-patch-notes')],
      ['Patch 1.8', patch('v1-8-patch-notes')],
      ['1.19.1 export', data('25616-L25617')],
    ],
  ],
  [
    27,
    'augment:libellus',
    'Does one landed basic release one or both stored tomes?',
    'Cast Binding Verse and Sacred Tome away from the target. Land one basic within five seconds. Record the tome count and the two running timers.',
  ],
  [
    28,
    'augment:libellus',
    'Which stored tome is spent first?',
    'Store two tomes three seconds apart, then hit once. If one remains, show when it expires relative to each cast.',
  ],
  [
    29,
    'augment:libellus',
    'Can a third cast refresh a full pair of tomes?',
    'Cast three times within five seconds without attacking. Show each cast time and when each stored tome expires.',
  ],
  [
    30,
    'augment:seismic-smash',
    'How long is the launch?',
    'In a side view, time Earth Shatter from liftoff to landing. Include the frame rate.',
  ],
  [
    31,
    'augment:seismic-smash',
    'How long does the stun prevent actions?',
    'Use footage with the target’s control indicator visible. Record the stun interval and tenacity separately from time airborne.',
  ],
  [
    32,
    'augment:eureka',
    'At 500 FDA stacks, is the jump bonus 60% or 65%?',
    'A versioned ability description or a height comparison from the same starting point would help. Vertical movement is omitted from fights.',
  ],
  [
    33,
    'augment:lust-for-blood',
    'Does healing at six bleeds cap at 13.5% or 11.3%?',
    'The model uses 5–13.5% at full stacks. Patch 1.13.2 explicitly raised the maximum from 11.3%. The 1.19.1 export combines the new minimum with the older maximum. At level 18, show the six active bleeds and healing stat.',
    {
      likely: true,
      sources: [
        ['Patch 1.8', patch('v1-8-patch-notes')],
        ['Patch 1.13.2', patch('1.13.2_Patch_Notes')],
        ['1.19.1 export', data('32199-L32200')],
      ],
    },
  ],
  [
    34,
    'augment:deadly-finesse',
    'Does a hero hit refund 1.25s or 1.5s?',
    'At zero haste, record Crippling Dagger hitting a hero and the cooldown change. Use frame timing if the display rounds.',
  ],
  [
    35,
    'augment:bringer-of-mercy',
    'Which running cooldowns receive the 0.75s refund?',
    'The wording covers running ability cooldowns, including Purge. Mercy’s own timer may start too late. Put Purge and a basic ability on cooldown. Hit an unshielded hero with Mercy without Ashbringer. Show each timer around the hit, including Mercy.',
    {
      sources: [
        ['Patch 1.6', patch('v1-6-patch-notes')],
        ['Patch 1.14', patch('Patch_notes_1.14')],
        ['1.19.1 export', data('19700-L19701')],
      ],
    },
  ],
  [
    36,
    'augment:bringer-of-mercy',
    'Does Mercy need to remove HP to trigger the refund?',
    'In a replay, compare the timers on a fully shielded hit and an unshielded hit. Leave Ashbringer off.',
  ],
  [
    37,
    'augment:lenore',
    'Does the raven gain 20% or 30% of physical power?',
    'Record raven damage at two physical power values with the same target, level and stacks. Keep the attack damage separate.',
  ],
  [38, 'augment:nightmare-extractor', 'Does the 20% refund use Extract’s full or remaining cooldown?', delay],
  [
    39,
    'augment:war-anthem',
    'Does rank 5 March grant 5 or 50 power?',
    'The model uses 50. The 1.19.1 export lists 14/23/32/41/50. The rework note ends in 5. The separate aura grants 5/7/9/11/13. Show physical power before and during rank 5 March in healing stance.',
    {
      likely: true,
      sources: [
        ['Patch 1.15.3', patch('Patch_Notes_1.15.3')],
        ['1.19.1 export', data('3989-L3990')],
      ],
    },
  ],
  [
    40,
    'augment:crescendo',
    'Is the final strike’s bonus physical power ratio 25% or 30%?',
    'Keep magical power and armor fixed. Compare final strikes before and after adding only physical power. Record bonus power and both hits.',
  ],
  [
    41,
    assist,
    'How long after the last damage does an assist count?',
    'Use existing match footage. Show the last damage, time of death and credited assist or reset. The simulator allows five seconds. No second console needed.',
  ],
  [
    42,
    'augment:endless-hunt',
    'Does Endless Hunt reset abilities before item refunds?',
    'A normal reset hides the order. A combat event trace or developer explanation could distinguish it.',
  ],
  [
    43,
    'augment:heavy-metal',
    'Does the physical term use total or bonus armor?',
    'At the same level with no bonus armor, compare Shield Bash with and without the augment. Record both armors, power and target armor so the magical term can be separated.',
  ],
  [44, 'augment:axe-retrieval', 'Does the 45% refund use the full or remaining cooldown?', delay],
  [
    45,
    'item:ashbringer augment:bringer-of-mercy',
    'Which applies first on Mercy, Bringer of Mercy or Ashbringer?',
    'One refund is flat and the other is a percentage. With both equipped, show a long running basic cooldown just before Mercy hits, the hit’s crit result and the exact frame the skill becomes ready. A rounded timer can hide the difference.',
  ],
  [
    46,
    'item:giants-ring',
    'Does a basic absorbed entirely by a damage shield trigger Retribution?',
    'Use a replay with a running cooldown, one fully absorbed basic and no other hit within half a second. Show the timer change.',
  ],
  [
    47,
    'item:giants-ring',
    'Does a projectile stopped by a barrier trigger Retribution?',
    'Look for a single blocked basic with a running cooldown. Record the barrier and timer. A shield on the wearer tests a different mechanic.',
  ],
  [
    48,
    'item:imperator',
    'Does Precision add 30 percentage points to a normal crit?',
    'Compare a normal and a critical basic with Imperator, identical stats and no extra damage procs. Record both numbers and the hero.',
  ],
  [
    49,
    'item:imperator hero:kira',
    'Does Mercy scale Imperator’s bonus before or after adding it?',
    'Compare normal and critical Mercy hits with Imperator at identical stacks. The simulator scales the entire bonus and predicts a 1.52× crit.',
  ],
  [
    50,
    'item:omen',
    'How quickly does movement charge Momentum?',
    'Start near zero and Blink the full 700 units without attacking. Record the charge change. Repeat on foot over the same distance. The simulator estimates 70 charges for each trip.',
  ],
  [
    51,
    'item:solaris',
    'Can a lethal opening hit still heal through Solarblade?',
    'Start below full HP. Kill with the initial hit, with no other healing sources. Record HP and the Solarblade indicator immediately before and after.',
  ],
  [
    52,
    'item:enras-blessing',
    'Whose maximum health determines Enra’s shield?',
    'The shield includes 8% of maximum health, including base health. The model assumes the wearer’s HP. Compare shields after changing only the wearer’s health, with magical power and the recipient’s HP fixed.',
    {
      sources: [
        ['Patch 1.10', patch('v1-10-echoes-of-immortals-patch-notes')],
        ['1.19.1 export', data('45303-L45308')],
      ],
    },
  ],
  [
    53,
    'item:shadebinder',
    'Which haste bonuses increase the release damage?',
    'Shadebinder adds 100% of item ability haste. The model counts permanent item and crest stats. Compare releases with and without a temporary item haste bonus at the same power and target armor.',
    {
      sources: [
        ['Patch 1.18.2', patch('Patch_Notes_1.18.2')],
        ['1.19.1 export', data('52696-L52701')],
      ],
    },
  ],
  [
    54,
    'minor:mending',
    'Does one application heal over 3s or 8s?',
    'Take one enemy hero hit while missing health. Avoid further hits. Record the last healing tick above ordinary regeneration. Patch 1.14 gives 3s and the export gives 8s.',
  ],
  [
    55,
    'minor:hellfire-strikes',
    'Which base value does the true damage use?',
    'The notes list 1.5 and the export lists 3. Record the isolated true damage at multiple levels and the number of hits. A rounded level 1 hit alone cannot separate the formulas.',
  ],
  [
    56,
    'minor:masterpiece',
    'Does an assist without a kill grant a stack?',
    'Use match footage with an assist, no kill and the buff bar visible. The model includes assists. The export says kills.',
  ],
  [
    57,
    'hero:wraith',
    'Can a single mark detonate more than once?',
    'Show the mark icon and separate damage numbers across two quick follow-ups without applying a new mark.',
  ],
  [
    58,
    'hero:grim-exe item:sky-splitter',
    'Does Pulsefire convert Sky Splitter’s on-hit damage to magic?',
    'Record the item damage type separately from the attack, or compare damage at matched current HP with only physical armor changed.',
  ],
  [
    59,
    'hero:grim-exe item:resolution',
    'Does Pulsefire convert Resolution’s on-hit damage to magic?',
    'Show the separate item damage type or compare hits at fixed mana and magical armor with only physical armor changed.',
  ],
  [
    60,
    'hero:grim-exe item:plasma-blade',
    'Does the hit earning a Plasma Blade stack benefit from it?',
    'Use a clip with the stack counter and a crit-dependent effect such as Tainted Rounds. Show its separate damage on the first and next hits.',
  ],
  [
    61,
    'hero:grim-exe',
    'How much missing mana does Energy Shield restore?',
    'Blocking an ability restores 15/20/25/30/35% of missing mana by rank. Patch 1.7.3 fixed the scaling beyond rank 1.',
    [
      ['Patch 1.7.3', patch('v1-7-3-patch-notes')],
      ['Patch 1.14', patch('Patch_notes_1.14')],
      ['1.19.1 export', data('33363-L33369')],
    ],
  ],
  [
    62,
    'hero:serath',
    'Does Chastise trigger The Nephilim’s innate bonus?',
    'Chastise applies on-hit effects at 100%. The Nephilim describes its bonus as an on-hit effect. With no on-hit items, record physical power and each damage type on a single Chastise.',
    {
      sources: [
        ['Patch 1.12', patch('v1-12-patch-notes')],
        ['Patch 1.17', patch('Patch_Notes_1.17')],
        ['The Nephilim', data('17599-L17605')],
        ['Chastise', data('17613-L17619')],
      ],
    },
  ],
  [
    63,
    'hero:serath',
    'Does Heaven’s Fury trigger The Nephilim’s innate bonus?',
    'Each strike applies on-hits at 35%. The Nephilim calls its bonus an on-hit effect. With no on-hit items, record physical power and each damage type on one target during Heaven’s Fury.',
    {
      sources: [
        ['Patch 1.16', patch('Patch_Notes_1.16')],
        ['Patch 1.17', patch('Patch_Notes_1.17')],
        ['The Nephilim', data('17599-L17605')],
        ['Heaven’s Fury', data('17639-L17645')],
      ],
    },
  ],
  [
    64,
    'hero:twinblast',
    'Can the two bullets of a basic crit independently?',
    'Use partial crit chance. A pair with one normal hit and one crit would rule out the simulator’s shared roll.',
  ],
  [
    65,
    'hero:twinblast',
    'Does each bullet trigger on-hit effects separately?',
    'Each ordinary LUNARI bullet applies on-hit effects at 55%. Item cooldowns and once-per-attack limits still apply. The model assumes both bullets land together and share a critical roll.',
    [
      ['Patch 1.12', patch('v1-12-patch-notes')],
      ['1.19.1 export', data('27424-L27430')],
    ],
  ],
  [
    66,
    'hero:grim-exe',
    'Does Assault’s bonus damage share the basic crit roll?',
    'With partial crit chance, look for a normal basic and critical bonus or the reverse. Record the two damage numbers on the same attack.',
  ],
  [
    67,
    'augment:libellus',
    'Does a blocked projectile spend the tome?',
    'Look for a basic intercepted by a wall with the tome counter visible before and after. A missed attack alone cannot establish this.',
  ],
  [
    68,
    'augment:libellus',
    'Does hitting a damage shield count as a tome hit?',
    'Use a clip of a fully absorbed hit. Show stored tomes and current basic cooldowns before and after.',
  ],
]

const resolved = [
  [
    165,
    'hero:greystone',
    'Can anti-heal reduce Stone Forged Soul’s recovery?',
    'No. Casting removes anti-heal and the ultimate heal is immune even if a reduction is applied during stone form.',
    [
      ['Patch 1.4.5', patch('v1-4-5-patch-notes')],
      ['Patch 1.19', patch('PatchNotes_1.19')],
    ],
  ],
  [
    6,
    'hero:wukong',
    'Why do the mana costs differ?',
    'Force Push costs 55–80 mana in Body. The flat 50 in patch 1.12 applied to Spirit’s Windsurge. Patch 1.17 changed Windsurge to 50–75. Comparing the two stances caused a false conflict.',
    [
      ['Patch 1.12', patch('v1-12-patch-notes')],
      ['Patch 1.17', patch('Patch_Notes_1.17')],
    ],
  ],
  [
    7,
    'hero:the-fey',
    'Does Harvest Nettles refund 40% or 75%?',
    '40%. Patch 1.4 reduced the old 75% refund. The in-game text agrees with the change, while the menu retained the old value.',
    [
      ['Patch 1.4', patch('v1-4-patch-notes')],
      ['Ability text', data('28803-L28823')],
    ],
  ],
  [
    8,
    'hero:countess',
    'Does Feast benefit from existing Haemorrhage?',
    'Yes. Against an already bleeding target, the fight adds 50% damage and heals for the damage dealt. The base preview excludes this conditional effect.',
    [
      ['Patch 1.4', patch('v1-4-patch-notes')],
      ['Ability text', data('24895-L24896')],
    ],
  ],
  [
    9,
    'augment:roar-of-torment',
    'Is Consume’s tick damage 2.75× or 3.75×?',
    'The text specifies a 275% increase, so the fight uses 3.75×. Patch 1.15.3 raised the earlier 200% increase to 275%.',
    [
      ['Patch 1.8', patch('v1-8-patch-notes')],
      ['Patch 1.15.3', patch('Patch_Notes_1.15.3')],
      ['Augment text', data('12511-L12512')],
    ],
  ],
  [
    10,
    'augment:tyrant-of-thorns',
    'Can Adele trigger her own Thorns?',
    'Yes, at 400% effectiveness. The fight still omits this trigger.',
    [
      ['Patch 1.16.4', patch('Patch_Notes_1.16.4')],
      ['Augment text', data('36101-L36135')],
    ],
  ],
  [
    69,
    'augment:tyrant-of-thorns',
    'How much speed does Royal Flourish grant?',
    'The augment grants 50% movement speed. The fight omits the boost.',
    [['Augment text', data('36101-L36135')]],
  ],
  [
    70,
    'augment:seeds-of-dominion',
    'How strong is the thornbush slow?',
    'The thornbush slows enemies inside it by 10%.',
    [['Augment text', data('36101-L36135')]],
  ],
  [
    71,
    'augment:seeds-of-dominion',
    'How does the thornbush punish movement?',
    'It deals 2 true damage per 35 units traveled inside the thornbush.',
    [['Augment text', data('36101-L36135')]],
  ],
]

const radius =
  'Show the center and the nearest target outside the effect alongside the farthest one affected. Include a range marker or known distance.'
const travel =
  'Show the cast, impact and distance on level ground. Include timestamps or the recording frame rate.'
const repeat =
  'Record several successive hits on one stationary target. Include the rank, attack speed and timestamps or frame rate.'
const estimates = [
  [
    169,
    'hero:adele',
    'What is Queen’s Garden’s damage radius?',
    'The model uses 550 units. Show the cast center and the nearest target outside the garden alongside the farthest one affected.',
  ],
  [
    170,
    'hero:gadget',
    'How wide is Tesla Dome on the first pulse?',
    'Tesla Dome begins at 500 units and grows to 800 in 2s. Show the first damage pulse separately from the cast, with a distance marker and timestamp.',
    {
      sources: [
        ['Patch 1.4', patch('v1-4-patch-notes')],
        ['1.19.1 export', data('9891-L9895')],
      ],
    },
  ],
  [
    171,
    'hero:feng-mao',
    'How far does each Hamstring swing reach for the isolation check?',
    'Each swing checks whether it hit exactly one target. The remaining uncertainty is the reach of that swing. Move a second enemy across its edge and record both enemies’ damage on each swing.',
    {
      sources: [
        ['Patch 1.4', patch('v1-4-patch-notes')],
        ['1.19.1 export', data('18980-L18984')],
      ],
    },
  ],
  [
    172,
    'hero:twinblast',
    'How far does Rocket Dash travel?',
    'The model uses 400 units. Show the start and end on open ground with a distance reference.',
  ],
  [
    173,
    'hero:legion',
    'How wide is the mine spread?',
    'Saturation Charge spreads ten mines within a 220-unit radius. The model estimates the landing pattern and each mine’s blast radius separately.',
    [
      ['Patch 1.19', patch('PatchNotes_1.19')],
      ['1.19.1 export', data('21557-L21561')],
    ],
  ],
  [
    174,
    'hero:legion',
    'How fast can Orbital Beam track a moving target?',
    'Record a target moving at a known speed along a straight path and the beam’s position over time.',
  ],
  [
    175,
    'hero:renna',
    'How wide is Mortal Coil before bonuses?',
    'Show the edge of the effect, starting Essence and whether Communion is equipped.',
  ],
  [176, 'hero:shinbi', 'How far apart do the wolves hit during All-Kill?', repeat],
  [
    177,
    'hero:serath',
    'How long do Heaven’s Fury strikes take?',
    'Heaven’s Fury delivers five strikes over a 1s attack phase. The exact spacing between strikes remains an estimate.',
    [
      ['Patch 1.9', patch('v1-9-tempest-of-shadows-patch-notes')],
      ['1.19.1 export', data('17641-L17645')],
    ],
  ],
  [
    178,
    'hero:drongo',
    'What is the radius of the gas cloud?',
    'The initial Gag Grenade explosion reaches 375 units. The model estimates 350 for the lingering cloud. Show the outermost target taking a later tick and the nearest one missed.',
    {
      sources: [
        ['Patch 1.19', patch('PatchNotes_1.19')],
        ['Gag Grenade', data('37326-L37330')],
        ['Smog Therapy', data('37446-L37448')],
      ],
    },
  ],
  [72, 'hero:argus', 'How far apart are Particle Shredder hits?', repeat],
  [73, 'augment:smog-therapy', 'How far from the gas center can allies heal?', radius],
  [
    74,
    'hero:eden',
    'How much Heat does each Nova Repeater hit grant?',
    'Record Heat and HP damage from isolated rounds at two damage values and the same Limit Break rank.',
  ],
  [
    75,
    'hero:eden',
    'How fast does Heat drain once decay starts?',
    'Record the Heat counter between two timestamps after decay starts. Keep Eden out of combat.',
  ],
  [
    76,
    'hero:feng-mao',
    'What area does Earth Shatter cover?',
    'Patch 1.4 gives a width of 200 units. The model estimates a forward reach of 550. Show the farthest hit and nearest miss along the center line with a distance marker.',
    {
      sources: [
        ['Patch 1.4', patch('v1-4-patch-notes')],
        ['1.19.1 export', data('19006-L19010')],
      ],
    },
  ],
  [
    77,
    'hero:gadget augment:auto-lock-amp',
    'How fast does the Seek and Destroy droid travel?',
    'Record time and distance to a stationary target and whether Auto-Lock Amp is equipped.',
  ],
  [
    78,
    'hero:gadget augment:blast-zone',
    'What is Sticky Mine’s base blast radius?',
    `Leave Blast Zone off. Check the explosion separately from attachment range. ${radius}`,
  ],
  [79, 'hero:gadget', 'How far does a droid pulse reach?', radius],
  [
    80,
    'hero:gadget',
    'At what distance does the droid acquire a target?',
    'Show its first change of direction and the distance to the only nearby enemy.',
  ],
  [81, 'hero:iggy-scorch', 'How often does one turret fire?', repeat],
  [
    82,
    'hero:ikra',
    'What is the bubble’s hit radius?',
    'Hydroclasm starts at 520 units. The Gloom adds up to 25% over 3s, reaching 650. The model assumes even growth.',
    [
      ['Hydroclasm', data('5243-L5247')],
      ['The Gloom', data('5322-L5323')],
    ],
  ],
  [83, 'hero:kira', 'Which targets are within Purge’s radius?', radius],
  [
    84,
    'hero:lt-belica',
    'How fast does the wave travel?',
    'The wave starts after 0.35s and crosses its full length in 0.30s. Record the end of the line with a distance marker to establish speed in units per second.',
    {
      sources: [
        ['Patch 1.19', patch('PatchNotes_1.19')],
        ['Patch 1.19.1', patch('Patch_Notes_1.19.1')],
        ['1.19.1 export', data('3234-L3238')],
      ],
    },
  ],
  [
    85,
    'hero:lt-belica',
    'How long before the bomb explodes?',
    'Void Bomb detonates after 1s. Innovation adds a second explosion 0.9s later. Patch 1.19.1 changes the radius to 420 units.',
    [
      ['Patch 1.19', patch('PatchNotes_1.19')],
      ['Patch 1.12', patch('v1-12-patch-notes')],
      ['Patch 1.19.1', patch('Patch_Notes_1.19.1')],
      ['1.19.1 export', data('3208-L3212')],
    ],
  ],
  [86, 'hero:lt-belica', 'How far does Void Drone reach?', radius],
  [87, 'augment:shatterbloom', 'What is the healing field’s radius?', radius],
  [
    88,
    'hero:mourn',
    'How wide is Extract’s cleave?',
    'Show the aim line and the two targets on either side of the hit boundary.',
  ],
  [89, 'hero:muriel', 'How long does Reversal take to arrive?', travel],
  [90, 'hero:muriel', 'What is Reversal’s impact radius?', radius],
  [
    91,
    'hero:narbash',
    'How close must Narbash get to collect the drumstick?',
    'Record the pickup and a distance reference just before the cooldown changes.',
  ],
  [92, 'augment:the-rumbling', 'How far from each pulse can a hit reset Rumble?', radius],
  [
    93,
    'hero:sevarog augment:gravebreaker',
    'How far does Colossal Blow push before Soul bonuses?',
    'Use flat terrain with no nearby wall. Show the start and end points, Soul tier and augment.',
  ],
  [94, 'augment:assault-mk-ii', 'How does attack speed change missile timing during Hypercharge?', repeat],
  [95, 'augment:plasma-barrage', 'What is the explosion radius?', radius],
  [
    96,
    'hero:steel augment:adaptive-force',
    'How wide is Force Shield?',
    'Adaptive Force leaves 30% of the original width. Measure the gap between wall ends with a distance reference. Specify whether Adaptive Force is equipped.',
    {
      sources: [
        ['Patch 1.6', patch('v1-6-patch-notes')],
        ['Force Shield', data('7878-L7882')],
        ['Adaptive Force', data('7942-L7943')],
      ],
    },
  ],
  [
    97,
    'augment:colossal-crash',
    'How far does Shield Slam push?',
    'Show the target before and after the impact on flat ground away from a wall.',
  ],
  [98, 'augment:verdant-embrace', 'How far from Untamed Growth can an ally heal?', radius],
  [99, 'hero:wraith', 'How far can Wraith throw the grenade?', reach],
  [
    100,
    'hero:wraith',
    'How wide is the snipe’s hit area?',
    'Knock, Knock! has a projectile radius of 45 units, or a diameter of 90. The target’s collision size can widen the effective hit area.',
    [
      ['Patch 1.19', patch('PatchNotes_1.19')],
      ['1.19.1 export', data('4516-L4520')],
    ],
  ],
  [151, 'hero:wukong', 'How far can Body’s staff strike reach?', reach],
  [152, 'hero:wukong', 'How long is the staff windup?', travel],
  [153, 'hero:grim-exe', 'How far does Assault’s cleave reach?', radius],
  [154, 'hero:narbash', 'How far does Song of My People reach?', radius],
  [155, 'hero:narbash', 'How far does March reach?', radius],
  [
    156,
    'hero:wraith',
    'What is the grenade’s blast radius?',
    'Peekaboo! explodes within 325 units. This measures the blast around the impact point.',
    [
      ['Patch 1.19', patch('PatchNotes_1.19')],
      ['1.19.1 export', data('4542-L4546')],
    ],
  ],
  [157, 'hero:eden', 'How far can Plasma Claws reach?', reach],
  [158, 'hero:lt-belica augment:pulsefire-rounds', 'How far apart are the three bullets in a burst?', repeat],
  [
    159,
    'hero:sparrow',
    'How wide is the volley?',
    'Show the aim line and outermost hits, with the target distance visible.',
  ],
  [
    160,
    'hero:twinblast',
    'How wide is Ventilate’s spread?',
    'Show the aim line, target distance and outermost hits during one channel.',
  ],
  [
    161,
    'minor:ferocity minor:omnipresent minor:adaptive-plating',
    'How long after the last hit does combat end?',
    'Time the final hit to the buff change. Include the blessing and who dealt damage. Keep assist credit separate.',
  ],
  [
    162,
    'minor:golden-mane minor:sub-surface',
    'Which abilities count as area damage?',
    'The model counts Thunk, Sacred Tome, Final Thread’s bomb and Rimefang as area damage based on their area or piercing descriptions. Internal tags remain uncertain. Name the ability and component. Show matching hits with and without the blessing, keeping the target’s armor the same.',
    {
      sources: [
        ['Patch 1.12', patch('v1-12-patch-notes')],
        ['Patch 1.18', patch('PatchNotes_1.18')],
        ['Patch 1.19', patch('PatchNotes_1.19')],
        ['Export L3864', data('3864-L3869')],
        ['Export L8482', data('8482-L8487')],
        ['Export L9138', data('9138-L9143')],
        ['Export L36722', data('36722-L36727')],
        ['Export L58219', data('58219-L58220')],
        ['Export L59608', data('59608-L59609')],
        ['Export L60514', data('60514-L60515')],
      ],
    },
  ],
]

const byEntry = new Map()
export const questions = []
function add(rows, kind) {
  for (const [number, entries, title, detail, evidence] of rows) {
    // A source can establish one part of a mechanic without settling the question.
    const resolved = Array.isArray(evidence)
    const question = {
      number,
      title,
      detail,
      sources: resolved ? evidence : evidence?.sources,
      likely: evidence?.likely === true,
      kind: resolved ? 'resolved' : kind,
    }
    questions.push(question)
    for (const key of entries.split(' ')) {
      if (!byEntry.has(key)) byEntry.set(key, [])
      byEntry.get(key).push(question)
    }
  }
}

add(open, 'source')
add(estimates, 'estimate')
add(measurements, 'estimate')
add(resolved, 'resolved')

export function questionsFor(type, id) {
  return byEntry.get(`${type}:${id}`) ?? []
}
