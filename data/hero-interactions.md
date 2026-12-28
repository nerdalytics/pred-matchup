# Hero interactions in simulated fights

[The coverage table](../hero-coverage.js) records a scope note for every [hero](heroes.json). Each kit is partial. A listed mechanic can influence a simulated fight even when its geometry, trigger order or related passive remains approximate. The [coverage test](../test/hero-coverage.test.js) checks that the table has exactly the roster’s IDs and individual notes. That check measures catalog coverage only. Fight percentages have no calibration against recorded match outcomes.

## Evidence and mechanics

The [pinned 1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json) supplies ability descriptions, including recasts and multi-hit interactions. [Patch evidence](evidence.json), [ability formulas](scaling.json), [rank costs and cooldowns](combat.json) and [control rules](cc.md) supply local values. See [scaling assumptions](scaling.md) for missing units and unresolved coefficients.

- [Fight profiles](../fight-profile.js) use entered levels, ranks and build conditions. Unspecified ranks follow a [hero and role order](skill-orders.md). Conditional values and previous stacks require evidence from the build. The simulation does not reconstruct the earlier match.
- [The fight loop](../fight.js) resolves actions every 0.125 seconds. [The timer queue](../hero-timing.js) keeps nominal deadlines for pulses and channel checks. Two events closer together than a step can resolve together. [Combat effects](../combat-effects.js) handle armor, shielding and healing. A multi-hit cast can damage the same target several times while sharing a spell ward decision and item triggers.
- [Hero events](../hero-events.js) track per-target marks, empowered basics and takedown benefits. [Spell handlers](../hero-spells.js), [combos](../hero-combos.js), [support mechanics](../hero-support.js) and [rotations](../hero-rotations.js) extend individual slots. Other slots can use the shared damage and control rules. Some kits have dedicated files such as [Yurei](../yurei.js) and [Phase](../phase.js).
- Positions and targets are estimated on a plane. Exact aim, height, collision, vision and terrain paths remain unknown. Area sizes and projectile timing without published values are model assumptions. A chosen target can escape a zone or die before a delayed hit lands. [Blessings](fight-blessings.md) can modify attack timing, armor, healing and damage during the same encounter.

## Examples and limits

[Regression tests](../test/hero-spells.test.js) exercise successful and missed casts as well as the interactions below. Their numerical expectations check these implementations against the selected rules. They cannot establish game-client parity.

| Interaction | Simulated behavior | Approximation or gap |
| --- | --- | --- |
| Adele | Iron Rose tethers enemies within 800 units and breaks beyond 1,000. [Court of Roses](#adele-and-court-of-roses) adds an ally barrier. Queen’s Garden tracks movement in 35-unit increments. | The garden uses one estimated 550-unit radius. Travel between samples is a straight line. |
| Akeron | Consume checks for a bite during the pull. A successful execution grants 100, 125 or 150 max health and multiplies bite recovery by 2.5. Roar of Torment pushes without biting. | The base 10% execute threshold omits unverified power units. Healing uses missing health as stated in the export. An older patch labels this term as maximum health. [Roar](augments.md#sources-and-discrepancies) increases each tick by 275%. |
| [Argus](argus.md) | Particle Shredder spends mana per shot. Disintegration stacks per target for two seconds. | Four shots per second is an estimate. Ether Crystal omits the initial lift. |
| Bayle and Boris | Cursed Edge checks all three slashes for a bleed. Chrono Swipe can apply two on-hit triggers. | Slashes and swipes focus one target. Roar uses its full duration. |
| Countess and Crunch | Feast checks for existing Haemorrhage before its delay. Re-Crunch repeats a stored ability and checks Turbo. | Feast includes 5% max health. The 2.5% magical power coefficient has no verified input unit. Punches use one target. |
| Drongo | Rad Rounds refresh on another shot. Old Rusty and Shrapnel Cannon can force an early detonation. | Gas uses an estimated radius. A returning boomerang tests the original target. |
| Faith and Feng Mao | Interrupting Kindred Light prevents its completion heal. [Libellus](faith.md) stores tomes for follow-up basics. Earth Shatter executions unlock a free recast. | Tome expansion is linear. Hamstring counts heroes in an estimated radius. |
| [Gadget](gadget.md) and Gideon | The drone slows before Sticky Mine. Security Gate can root targets inside the dome. Black Hole continues after its channel completes. | The dome uses an estimated initial radius. Portal mana contributes to spell and attack scaling without recomputing the full build or allied portal use. |
| Greystone | Make Way stacks physical armor shred. Stone Forged Soul [clears anti-heal on cast](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-5-patch-notes). The [heal remains immune](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) if a debuff returns before landing. | Recovery interpolates linearly with missing health. Its magical power unit is unresolved. |
| Iggy & Scorch | Spew redirects up to three turrets. Fire ignites Slick and oil pools. Repeated ignitions preserve the next damage tick. | The assumed one-second turret interval accelerates by 40% against heroes. Turrets have no independent health or incoming attacks. |

### Adele and Court of Roses

Select **Court of Roses** and include a teammate. Adele must learn **Iron Rose** (Secondary). The [Support order](skill-orders.md) unlocks it at level 3. If she learned it first, set Secondary to rank 1. The [fight loop](../fight.js) waits until her enemy target is within 800 units before casting.

On each cast, [Iron Rose](../hero-spells.js) automatically protects the nearest eligible teammate for 5s. A preferred ally cannot override this choice. The barrier [reduces physical and magical damage](../combat-effects.js) by 20%. True damage bypasses it. It grants no shield HP. Vines around that teammate deal 75% of normal damage. The [source notes](augments.md#sources-and-discrepancies) explain why the model leaves the distance between Adele and the teammate uncapped.

The [green arrows](../lineup-view.js) show who received support. Each recipient’s percentage counts [trials with at least one barrier](../aid.js), even if the recipient took no damage. Different casts can protect different teammates in a single trial.

### Returning, chasing and stacking

- **Countess** attempts a Shadow Slip return at or below 35% health while free to act in the 3.5-second window. This is a tactical assumption. Shadow Echo repeats damage around the departure point without applying another slow.
- **Faith** can recover a missed Sacred Tome with Book Buddy. The model places a miss 300 units beyond its aim point. Until the rank-dependent timer expires, it looks for a hero within 300 units. Contact or 2.5 seconds of pursuit starts one five-pulse field. The tome moves at Faith's base speed as an estimate. Wall bounces and reveal are omitted.
- **Gadget** gets five FDA stacks once per damaging cast, 20 per takedown and three per mine empowered with Blast Zone. New stacks carry forward the entered remainder toward six stacks per magical power. Recorded power stays in the build. Seek and Destroy moves toward the nearest visible enemy within basic range every half second. It uses Gadget's base pace as an estimate and [Auto-Lock Amp](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2) increases that pace by 20%. The slow lasts [one second](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19).
- **Sevarog** uses Colossal Blow in a 120° cone with [425 units of reach](evidence.json). The model uses that reach as an estimate of the unpublished knockback distance. Gravebreaker adds 15% plus 35% for each 40 Souls up to four tiers. The third tier doubles Sevarog's gain from Siphon without doubling the target's loss. The [tests](../test/augment-combos.test.js) separate these Souls from Obelisk charges.

## Timing and targets

[Combo tests](../test/hero-combos.test.js) check the following sequences. All radii and delays below are model assumptions unless explicitly listed in the [1.19.1 ability descriptions](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json). Other kits use the [support](support.md), [rotation](hero-rotations.md) and [linked ability](combat.md#linked-abilities) rules.

| Fighter | What can change the result | Remaining assumption |
| --- | --- | --- |
| Grux | Double Pain applies two on-hits. Warlord steals power on basic hits and extends on full bleeds. | For ability-driven on-hits, percentage blessings use one unmodified basic hit as their basis, then apply the skill's on-hit factor. The base hit itself is never added again. |
| Ikra | Time until the bubble pops changes damage. [Sovereigns shorten Hydroclasm and Harbinger hits refund Brine](hero-refunds.md#ikra--herald). | The model checks proximity to the bubble. It does not trace a ray through water. |
| Kaelen | Razorstorm continues through control. Frostbite empowers the next dash and enables a root. | Rimeglass is sampled as a zone, without a terrain trail. |
| Kallari | Death Mark samples missing health when it detonates. Shadow Dance checks the mark on impact. | The base uses the [archived scaling row](scaling.json), which differs from the export. Critical Override subtracts 35 percentage points from the critical multiplier. |
| Kira | Mercy and Purge can crit and lifesteal. Mercy applies [on-hit effects](fight-items.md#ashbringer-and-solaris). Nevermore, Vengeance, Shadow Glide and takedowns affect follow-ups. | Kira starts Purge with an enemy inside its estimated 800-unit radius. It uses ten pulses over 2.5 seconds. Kira holds position while an enemy remains inside. The model omits Shadow Glide during Purge. |
| Kwang | A planted blade replaces the held shield with true damage. [Energized bolts refund running basic abilities](hero-refunds.md#kwang--strike-of-the-heavens) when a bolt damages health. | A short root represents the tether. |
| Legion | Repeated mine hits have reduced damage. The standard checks distance. Orbital Beam follows nearby enemies. | Mine spread and beam tracking speed are estimates. |
| [Lt. Belica](combos.md) | Void Drone punishes casts and Seismic Assault can hold enemies for Void Bomb. | Estimated wave travel and drone radius. Only immediate finisher kills reset the ultimate. |
| Neon | Threads and System Overdrive change orb and bomb behavior. The dash empowers a later basic. | The model assumes a return path and automatic recast. |
| Rampage | Behemoth grants temporary health, scales recovery with nearby enemies and [shortens Rumble](hero-refunds.md#rampage--rumble). | The number of nearby heroes is sampled each second. |
| Renna | [Starting Essence](../docs/project-heroes.md) extends Abyssal Rift, adds Soulfire waves, increases Stupor damage and raises Mortal Coil’s radius and execute threshold. Communion trades the execute for allied healing. | The orb center stays fixed. The fight omits additional Essence pickups. Communion multiplies the estimated radius by 1.2. |
| Revenant | Scar directs missiles. Four mark triggers root. Every fourth shot crits. Reckoning transfers power. | The model groups the reload into regular attack timing and omits realm isolation. |
| Riktor | Riplash moves a target. Skewer suppresses enemies in front, then hits again after the channel. | The chosen aid target receives Warden’s Leash. Facing uses the direction to the attack target. |
| Scarlett | Outer hits empower the following attack. All three stabs roll separately. | Distance estimates the edge of the swing. |
| Serath | Five strikes distribute damage and reduced on-hits. Basics can refresh Heresy’s burn. | Strikes take one second in the model. |
| Sevarog | Siphon transfers maximum health temporarily. Leaving the chain area triggers damage and a stun. | The chain checks a 400-unit radius. |
| Shinbi | The ultimate requires eight Track stacks. Each marked hero receives its own pack of wolves. | The pack lands at quarter-second intervals. |
| Sparrow | [Endless Hunt](hero-refunds.md#sparrow--endless-hunt) resets basic abilities and adds penetration on takedowns. | The simulator credits damage assists within five seconds. |
| [Steel](steel.md) | Bull Rush pushes into Shield Bash. Slam lands after a second. Force Shield can intercept shots and slow enemies crossing it. | Wall width, push distance, projectile coverage and positioning are approximate. |
| [Wukong](wukong.md) | Auto uses both kits. Five damaging hits can spawn a clone. Masterful Mimicry raises the cap. | Clones mirror basic attacks. They cannot choose targets or die independently. [Cap breakpoints](skill-orders.md) are estimates. |

## Augments and equipment

The [scope registry](../fight-scope.js) and its [test](../test/hero-coverage.test.js) account for all 171 [augments](augments.json). Of these, 131 have fight-specific logic, 32 use build rules alone and 8 have no simulated effect. A fight-specific rule can cover only one part of an augment. For example, Gravebreaker changes knockback, but the model omits damage to [towers](tower.md). An entered stack count can replace an automatic estimate. The [source comparison](augments.md#sources-and-discrepancies) records conflicting values and which ones the model uses, including Lenore’s raven damage, Deadly Finesse’s cooldown refund and Lust for Blood’s healing.

Timed effects include [Argus, Crunch and Feng Mao](augments.md#effects-triggered-during-a-fight), [Boris’s armor changes](boris.md), [Howitzer’s Sniper Shells](howitzer.md), [System Restore](attack-chains.md#grimexe) and [Dekker and Serath’s gains](support.md). A positive count holds Arcane Engine, Combo Crunch or Sniper Shells fixed. Permanent gains such as earlier Stasis Bomb hits are starting values.

[Flow State](hero-refunds.md#zarus--flow-state) resets Evade on a credited takedown. [Axe Retrieval](augments.json) gives Highland Hurl its damage bonus. The simulator still omits pickup until we know whether the game subtracts 45% of the original or remaining cooldown and how long the axe stays available.

The [item audit](fight-items.md), [crest paths](crest-paths.md) and [blessing rules](fight-blessings.md) describe their own scope. Rebirth and Neural Regenesis discard interrupted casts before the fighter returns. Missing equipment remains empty. No trial estimates unobserved skill, gold, player deaths before the fight or future objectives.
