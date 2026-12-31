# Attacks, marks and takedowns

The [combat model](../combat-effects.js) uses the [1.19.1 community export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json) for the ability descriptions below. The [formulas](scaling.json) also use the [patch history](patch-history.json). The [tests](../test/attack-chains.test.js) check range, timing, damage and resets.

## Legion

The [K-75 Storm Rifle](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L21515-L21521) starts at 20 damage and reaches 48.05 at level 18. The [preview and fight](../scaling.js) use the export’s 18 base values. Each shot adds [17% of bonus physical power](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3). Each point of physical penetration increases that sum by 1.35% before the [armor calculation](targets.md).

[Heavy Caliber](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) triples the full shot. With no items at level 18, a noncritical shot deals 144.15 damage before armor. The [tests](../test/legion-basic.test.js) check both firing modes, temporary power and penetration. The [firing rate](../stats.js) assumes uninterrupted fire. The simulation omits magazine limits and reload time.

## Murdock

Abilities 73267–73272. Five landed basics charge the next shot. **Shots Fired** adds 400 range and [40/48/56/64% of physical power](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). Justice’s Reach adds 250 more range. The [pierce model](../attack-chains.js) hits other enemies within 100 units of the aim line, without repeating item effects.

**Hot Pursuit** gives four seconds of attack speed and a 25% movement bonus that decays to zero. A takedown resets the cooldown. Reactivation during the buff refreshes the duration and adds a stack, up to five. [Buckshot and Static Trap](combat.md) use distance and position. Static Trap stores two charges, or four with Sting Operation. Buckshot knockback and collateral sniper hits remain outside the model.

## Skylar

Abilities 73081–73086. The [beam](../skylar.js) replaces basic damage for five seconds and refreshes on takedowns. It fires ten times per second while in contact and rolls accuracy per shot. Missed opportunities during casts and disables are lost. The model omits critical strikes during the beam.

- The export separates [active beam damage](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-4-patchnotes) of 1/2.5/4/5.5/7 per hit from the 5/9/13/17/21 on-hit bonus for ordinary attacks. The [1.19 notes](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) call the latter Hypercharge damage without distinguishing the two.
- [Patch 1.18](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) gives 25% bonus armor penetration and 0.75% ramp per landed hit, up to 30. A one-second gap drops the stacks. The simulation uses the [1.15.3 on-hit modifier](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) of 14%. The export menu says 10%.
- **Plasma Grenade** attaches first and explodes 0.75 seconds later. The explosion checks nearby enemies again. **Air Assault** adds 100 range and fires missiles on damage. During Hypercharge the model assumes a half-second missile interval divided by one plus bonus attack speed as a fraction. The exact interval is unknown.
- **Atomiser** charges for 0.6 seconds (patch 1.4). **Atomised Artillery** releases three 60% blasts [0.65 seconds apart](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18). Patch 1.19 lists Atomiser as CC buffered. Crowd control still disables Skylar while her cast finishes. The model assumes this applies to all three blasts. Each orb rolls aim separately toward the chosen enemy at release, switching to the nearest visible enemy if the original target is unavailable.
- An orb travels in a straight line at [3,900 units per second](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19). Force Shield can stop it. The orb explodes on the first enemy hero it hits. Each enemy within 450 units takes damage based on their own missing health at impact. The simulator estimates a 100-unit hero collision radius and caps travel at one second in place of terrain collision.
- **Dissonance** triggers on Skylar's own kill, dealing triple unit explosion damage after 0.75 seconds. Assumed radii are 350 for the grenade and 450 for Dissonance. The model skips posthumous blasts, minions, vertical aiming and grenade bounces.

## GRIM.exe

[Pulsefire][grim] converts **The Inverter** to magical damage even before the secondary is learned. A basic attack scales with [67.5% bonus physical power](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16.4). The next basic or ability hit on the same target within four seconds consumes the mark for true damage. The [fight](../attack-chains.js) uses an [eight-second cooldown][grim-rework] per target. [Reboot.exe][grim-augments] refunds 25% of the remaining basic ability cooldowns on detonation. The item report credits only time removed by gear.

The [build estimate](../grim-estimates.js) and fight prefer **Assault Mode** whenever learned and affordable. This is a strategy assumption. They start without Sentry stacks and ignore toggle delay. Each landed Assault shot costs 30 mana, reaches 1,650 units and adds [10% total physical power plus 8% magical power](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) as magical damage. The bonus and cleave share the basic's crit roll. The fight assumes a 360-unit cleave radius without extra marks or on-hit triggers.

Below 30 mana, **Sentry Mode** restores eight mana per landed attack. Up to four [attack speed stacks](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-4-patchnotes) speed up the next shot, carry into Assault and expire individually after three seconds. [Patch 1.12][grim-rework] removed the native Assault slow. [Lightning Hawk](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L40782-L40788) can still slow by 20% for 0.75 seconds on a charged hit.

[Plasma Blade](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L52984-L53032) gives 20% initial crit chance and up to five stacks of four percentage points each. The model grants a stack after a landed hero hit and refreshes the stack timer for three seconds. Each roll and Tainted Rounds hit uses prior stacks. Nuclear Rounds uses active stacks at spell impact. The simulator treats [Sky Splitter](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L55236-L55242) and [Resolution](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L42438-L42444) as separate physical on-hit damage. The exact stacking order and conversion of item damage still need in-game confirmation. See the [interaction tests](../test/grim-combat.test.js).

**Energy Shield** lasts 1.5 seconds. The first enemy ability to connect consumes it, including any later pulses of that cast against GRIM.exe. A miss or basic attack leaves the shield active. The model takes 15/20/25/30/35% missing mana recovery from ability 73166. The wiki lists five points more. [System Restore][grim-augments] heals the wearer on a block and adds decaying movement speed. Shield timing uses the ordinary spell rotation.

[Instant Reload][grim-augments] executes a hero below 5% health after GTFO damage. Killing the target with the orb or [an immediate effect such as Combustion](https://www.predecessorgame.com/en-US/news/patch-notes/v1-6-2-patch-notes) opens an eight-second recast window. GTFO locks on to the chosen enemy without an aim roll. The model checks that the target is still available after the estimated 0.5-second interruptible charge. A spell ward can still block the orb. The simulation omits Displacement Blast knockback and GTFO interception.

[grim]: https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L33351-L33464
[grim-augments]: https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L33473-L33506
[grim-rework]: https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes

## Magical damage on basic attacks

[Patch 1.17](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17) gives **The Nephilim** 10% of Serath’s total physical power and **Shatter** 25% of Aurora’s magical power as extra magical damage. The 1.19.1 descriptions for [Serath](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L17599-L17605) and [Aurora](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L10454-L10460) show only those ratios, with zero flat damage. Serath gets this damage even without Heresy.

Lt. Belica gains [Pulsefire Rounds](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L3337-L3347) only with the augment. Its [magical on-hit damage](https://www.predecessorgame.com/en-US/news/patch-notes/v1-6-patch-notes) scales with [10% magical power](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) plus [12% bonus physical power](https://www.predecessorgame.com/en-US/news/patch-notes/v1.14.4_Patch_Notes). The model applies the [three-round burst](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) modifier of [36% per bullet](https://www.predecessorgame.com/en-US/news/patch-notes/v1-5-patch-notes) to that sum. A landed attack assumes all three rounds hit the same enemy, for 108% in total. Individual misses and per-bullet item triggers are outside this calculation.

The [combat tests](../test/magic-on-hit.test.js) check that magical armor mitigates the extra damage, only the physical attack benefits from a critical strike and Aurora gets one Frost Storm stack per landed attack.

## Serath’s spells and takedowns

**Wrath Unleashed** earns 0.75% attack speed for three seconds per basic hit, Heaven’s Fury strike or Chastise hit against heroes. Each stack expires separately. The [model](../test/wrath-unleashed.test.js) counts one contact even when several items apply on-hit effects. A positive entered stack count stays fixed.

[Chastise](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) deals magical damage and scales with both types of power. The model keeps The Nephilim’s innate bonus on basic attacks only. Whether Chastise and Heaven’s Fury also trigger this specific bonus remains unverified.

[Fallen Grace](https://www.predecessorgame.com/en-US/news/patch-notes/v1-6-2-patch-notes) reduces the remaining cooldown of each basic ability by 65%. [Serath must touch the visage within ten seconds](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L17715-L17719). The [simulation](../test/serath.test.js) places it where the enemy fell and estimates pickup distance using Serath’s melee reach. Pickup also triggers Vital Resonance if equipped. Once learned, Heresy activates for free during upkeep, leaving its mana and cooldown untouched. A kill from this pulse can trigger a new activation on the next tick.

## Shared triggers

- For Hot Pursuit, Hypercharge and Morigesh's Ritual of Death, the simulation credits kills and damage assists from living heroes in the past five seconds. This window is an estimate. It excludes healing-only assists and earlier scoreboard kills.
- The [blessing tests](../test/thick-hide.test.js) cover Thick Hide (23182), Vermis (22972) and Mechadrive (23222). One cast shares one pre-armor Thick Hide deduction for each target across hits. Each basic has its own deduction, including each beam shot. Vermis damage and Mechadrive cooldown refunds use the beam or Unleash on-hit modifier. Other on-hit effects remain partial.
- Vesh burns for 7% plus 0.35 percentage points per match minute of each ability hit's damage over three seconds. Item triggers keep their own activation rules.

## Adele’s Acacia

[Patch 1.13](https://www.predecessorgame.com/en-US/news/patch-notes/V1-13-patchnotes) gives both parts of the attack a 30% physical power ratio. [Patch 1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) lowered the true damage to 5 at level one, increasing by 1 each level. The [1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L35972-L35978) lists 5 through 22.

The true damage estimate uses **bonus physical power**, following the [general basic attack scaling rule](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-patch-v-0-6). It assumes only the physical portion can crit. The Acacia sources leave both points open. The [combat tests](../test/acacia.test.js) check that true damage bypasses armor and that shields, deflection, item triggers and Thorns resolve once per swing.

## Steel and TwinBlast

[Steel’s Punch](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L7810-L7816) alternates a light hit of 25 plus 36% bonus physical power with a heavy hit of 69 plus 100% bonus physical power. The [fight](../fight-profile.js) starts with the light hit and counts each landed punch separately.

[TwinBlast’s LUNARI 4.0](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L27424-L27430) lists 33 plus [45% bonus physical power](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) per bullet. The ability card shows one bullet. Both ordinary bullets apply on-hit effects at [55% each](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes). The [fight](../combat-effects.js) checks remaining health, stacks and charges before the second application. A repeatable effect like Composite Bow can deal 110% in total. The model grants one Plasma Blade stack and one scaled Ashbringer refund per ordinary attack.

The fight still assumes both bullets land together on one target, combines their base damage and shares one critical roll. Separate misses, independent crits and the exact order of individual item triggers need confirmation. The [quick item comparison](../item-goals.js) uses ordinary attacks. The timed fight separately models [Gunslinger](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L27538-L27544) with three 60% on-hit applications after a cast.

The export gives one starting damage value for each punch and bullet. It gives a full physical power progression for [Steel](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L7665-L7685) and [TwinBlast](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L27063-L27083). Above level one, the [shared formula](../scaling.js) estimates base damage by multiplying the starting value by current base physical power divided by level-one base power. The **≈** marker flags this assumption. The exact attack damage progression remains unverified.

The [tests](../test/chain-basics.test.js) check both heroes at levels 1, 10 and 18. An item that only adds power leaves the estimated base unchanged, so the damage difference comes from the bonus ratio alone. [Cursed Ring](modifiers.json) reduces the entire attack by 25%, so its damage difference also depends on the estimated base.
