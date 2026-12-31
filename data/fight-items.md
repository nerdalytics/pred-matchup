# Items in a fight

The [item audit](../item-coverage.js) covers all 219 non-crest entries in the [shop](items.json). It describes the implemented effect or missing detail for each item. Crests have their [own combat rules](../crest-combat.js).

| Status | Count | Interpretation |
| --- | ---: | --- |
| Modeled | 96 | The listed combat interaction has a rule in the simulation. The rule still shares the limitations below. |
| Partial | 59 | At least one effect uses an approximation or is missing. |
| Stats | 61 | Base stats, permanent conversions, penetration or recorded farm stacks apply. |
| Outside | 3 | The special effect needs minions, monsters or an economy. Equipped stats still apply. |

Sources include the [1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json), the [effect catalogue](modifiers.json), [item stats](item-stats.json) and the [patch archive](evidence.json). The [tests](../test/fight-items-events.test.js) check the ID list, exercise every item through combat and verify individual outcomes for selected interactions. The catalogue check catches missing entries but cannot establish numerical accuracy.

## Damage types and scaling

The [Icons index](../item-damage.js) covers the damage effects of the 1.19.1 shop, [crests](crest-paths.md) and [utility items](utility-icons.md). Of 281 entries, 78 have a damage effect or execute, 26 only modify existing damage and 177 have neither. The last group includes stat bonuses, armor changes, healing, debuffs and utility. A listed effect can require minions, additional targets or a condition outside a duel. The [filter tests](../test/gallery-filters.test.js) check the index against the catalogue. When updating a patch, check the exported damage markup, the stat icons inside each formula and the accompanying patch notes separately.

| Effect | Trigger | Amount before mitigation | Damage type |
| --- | --- | --- | --- |
| Lightning Hawk | Charged basic | 40 + 20% bonus physical power | Magical |
| Storm Breaker | Charged basic | 70 + 20% total physical power per target | Magical |
| Tainted Rounds | On hit | 10% bonus physical power + 0.2 per crit chance point, multiplied by one plus the target’s missing health fraction | Magical |
| Nuclear Rounds | Ability | 10% more damage plus 0.1 percentage points per crit chance point, capped at 20% | The ability keeps its type. True damage bypasses this multiplier. |
| Cursed Scroll | Basic attack | 20 + 2% of the wearer’s max health to each side, with a 35% health floor for the wearer | Physical |
| Tainted Guard | Receiving a basic hit | 30 + 30% bonus physical armor over three seconds | Magical |
| Abyssal Dart | Mark, then teleport | 10 on the dart, 80 + 20% bonus physical power on teleport | True, then physical |

The main basic hit normally faces physical armor. GRIM.EXE’s Inverter faces magical armor. Item and crest effects resolve separately on all heroes. Sky Splitter and Resolution still face physical armor when the attack crits. The model treats these as separate hits for critical-hit defenses and lifesteal. Basic attack lifesteal applies to the primary attack. Omnivamp can also heal from the item effects. For an example with 200 bonus physical power and 60 crit chance points, Tainted Rounds adds 32 raw magical damage to a full-health target or 48 to a half-health target. Both values apply before magical armor and any on-hit scaling.

[Patch 1.10](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes) specifies bonus armor for Blighted Thorns. The 1.19.1 export tags its output as magical. The model also follows the magical tag on Claw of Hermes’s Mindflare and treats Eviscerator’s untyped on-hit bonus as physical and Tainted Scepter’s Malice as magical. Crests read current power, including temporary buffs and penalties, when calculating their effects.

Curse of Pain labels both portions as physical in the 1.19.1 export. The simulator uses the wearer’s current physical armor for self-damage, independent of the target’s armor and either hero’s penetration. It treats this cost as a direct health deduction that bypasses shields and cannot trigger lifesteal or another attack. The quick estimate uses starting armor and blessings.

Astral Catalyst and Demon Edge deal bonus magical damage to shields. The simulation assumes 40% and 45% of the triggering raw hit respectively, applies magical defenses, then caps that extra amount at the active shield. Only the original hit can carry through to health. The export supplies the percentages and type. The exact order of operations is an estimate.

## Combat events

The [cooldown guide](item-refunds.md) lists triggers, timing, charge behavior and assumptions. The [critical damage guide](critical-damage.md) covers Imperator and ability-specific scaling.

- The [build](../stats.js) supplies permanent stats and recorded stacks. [Fighters](../fight.js) keep their own timers, charges and per-target marks. A new trial starts from the same input. Temporary bonuses from one trial never change the next trial’s build.
- The [combat engine](../combat-effects.js) applies [item hits](../fight-items.js) after a successful attack or damaging ability. A grouped spell triggers once on each affected target. Spell shields consume a cast. A spell's multiple damage rows cannot repeatedly trigger Noxia. Item damage can interact with defenses, blight and sustain without recursively replaying the attack.
- [Item events](../item-events.js) include casts, immobilization, trade timers, healing, shields, takedowns and delayed resurrection. [Defenses and multipliers](../item-stats-combat.js) use the current target's health, mana, armor, shields and debuffs. Ashbringer, Elysia and Timewarp affect basic abilities. Astral Catalyst shortens the remaining ultimate cooldown separately for a kill or assist. Assist credit follows the [simulator’s five-second window](../attack-chains.js).
- Truesilver protects the caster only while its shield holds. Removing it triggers a burst worth 40% of the initial shield on the next simulation tick. The shield uses [18% bonus health](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes). Flux Matrix [halves tenacity](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) before control duration is calculated.
- Marshal grants nearby allies attack speed and on-hit damage. Crystal Tear, Everbloom and Windcaller apply when an ally receives healing or a shield. Lunaria stores a share of damage dealt and spends the charge once. Tainted Totem lets aided allies apply blight. Multiple blights use the stronger penalty.

On-hit damage can cross several systems. Prophecy includes temporary magical power from heroes, crests, items and blessings. Scattershot copies selected on-hit damage at half strength onto the two closest secondary enemies. Storm Breaker hits up to seven heroes including the original target. Each bounce selects the closest new enemy within [500 units of the previous impact](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19). The two effects copy only the [listed damage rules](../fight-items.js) for Prophecy, Composite Bow, Marshal, Heretic’s Blade, Tainted Rounds, Rapture, Mutilator, Sky Splitter and Resolution. They cannot fire another projectile chain, consume a charge twice or reproduce every hero passive.

## Ashbringer and Solaris

[Mercy](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L19582-L19595) can crit and apply on-hit effects. In the [fight model](../combat-effects.js), a successful Mercy can spend the Solarblade charge it just primed. The model uses one crit roll for the shot and its item effects. The export does not specify whether those rolls are independent or exactly when the charge becomes available.

- [Ashbringer](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L40474-L40479) refunds 8% of the remaining cooldown of each basic ability on a hit against a hero, or 12% on a crit. The first eligible hit of a cast gets the refund, scaled by the ability’s on-hit effectiveness. Further hits from that cast cannot claim it again, even on another target.
- [Solaris](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L53651-L53656) primes one hit for four seconds. The hit adds 45 plus 35% of bonus physical power before crits and mitigation. It heals for half the damage dealt. The simulated 1.5-second cooldown starts when the charge is spent.

A finishing basic hit or damaging Mercy spends the charge even if the first damage already killed the target. That hit cannot carry Solarblade over to another enemy. The simulator resolves bonus damage after the main hit, so a target with no HP left grants no Solarblade healing. [Patch 1.3](https://www.predecessorgame.com/en-US/news/patch-notes/v1-3-patch-notes) ties healing to damage dealt. The order of damage on a killing blow remains an assumption. A miss or projectile block leaves the charge available until it expires. For Mercy, the model also requires [damage to health](hero-refunds.md#kira--bringer-of-mercy) to trigger on-hit effects.

The [controlled fight test](../test/ability-on-hit.test.js) holds stats constant and switches each passive on and off. This isolates the extra Mercy casts, damage and healing from changes in attack speed or haste.

## Inputs and approximations

The **Terrain** choice applies to the whole encounter. Spirit of Amir uses magic lifesteal in Jungle and magical power elsewhere, regardless of role. **Evasive jumps** lets Gaussian Greaves release a landing wave. The simulator resolves it on the next tick after the dodge or at the end of a jump-pad lift. The wave uses [1.19 damage and slow values](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19). It does not model height or projectile trajectories.

### Starting charges and recovery

The [fight profile](../fight-profile.js) assumes the hero has had time to walk from base. Momentum, Tremor, ZeroG, Malice and Pendulum start full, including in Endgame. Set a different starting count in **Stacks & active effects**. Enter **0** for an empty pool. Lifecore and Lunaria still need hero damage to build their stores.

- **Tainted Scepter** spends up to 15 Malice charges on damaging an enemy hero with an ability. Each adds 1.5 + 1% magical power as magical damage. It earns one charge per second after spending.
- **Solstice** spends up to 100 Pendulum charges on a basic hit and recovers 25 per second.
- A takedown fills both pools, even if the bonus damage itself finishes the enemy. [Recharge tests](../test/item-recharge.test.js) check both sequences.
- **Golem’s Gift** starts with five Stone Skin stacks. Physical hits remove one and casts restore one. Five seconds without dealing or receiving hero damage restores all five. A manually entered Stone Skin count stays fixed.

### Travel and attacks

[Movement charging](../item-charges.js) is an estimate based on a player’s observation that a full [700-unit Blink](movement.json) almost fills Momentum. The simulator uses **1 charge per 10 units** for Momentum, Tremor and ZeroG until their individual rates are measured. A full Blink adds 70. A dash that reaches its target after 350 units adds 35. Walking, kiting, blinks, dashes and leaps count the horizontal distance covered. Forced pulls, knockbacks, initial positions and Endgame regrouping earn nothing. Timed charges continue to recover during the break.

- **Rapid Rapier, Lightning Hawk, Omen and Storm Breaker** share one Momentum pool. [Patch 1.13.2](https://www.predecessorgame.com/en-US/news/patch-notes/1.13.2_Patch_Notes) reduced the gain from 15 to 12 per successful basic attack. Partial on-hit effects scale that gain. The next attack at 100 spends the pool, triggers each equipped effect once and starts charging again.
- **Gaia Greaves** gains up to 40 movement speed from Tremor. Slows and immobilization drain charges. A full Tremor attack adds 40 damage plus [60% base physical power](https://www.predecessorgame.com/en-US/news/patch-notes/v1-9-tempest-of-shadows-patch-notes) and [4% bonus health](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19). Partial charges scale the damage linearly.
- **Galaxy Greaves** spends 100 ZeroG charges on an eligible **Evasive jump**. The simulator estimates half a second above melee reach and ground traps. Ranged attacks and hooks can still connect. Exact jump height and airtime remain unverified.

See the [movement tests](../test/travel-charges.test.js) for the assumptions behind these examples.

### Other approximations

[Shadebinder](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2) hits the target and enemies within 250 units of it. Like Orion, it uses the [haste on equipped items and the crest](../stats.js). It excludes other sources such as Wraith’s drone. Whether temporary item buffs count remains unconfirmed.

Unspecified radii use 350 game units for splash, 550 for nearby enemy effects, 700 for secondary projectile searches and 1,000 for ally auras. Explicit ranges such as Xenia's 200 units take precedence. Linear curves connect published scaling endpoints where intermediate values are missing. Travel bonuses outside combat stop at the first exchange of damage. The encounter has no return to base and no minions, monsters or ward kills. Stage changes and pre-fight stacks use the [recorded inputs](../kills.js).

The [range tests](../test/fight-items-events.test.js) check both sides of these boundaries.

- [Patch 1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) gives Marshal 1,100 units, Tainted Charm 750 and Vanguardian 850. The [archive](evidence.json) identifies the items by their banner filenames.
- [Patch 1.10](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes) gives Gaussian Greaves a 350-unit landing wave. [Patch 1.13.2](https://www.predecessorgame.com/en-US/news/patch-notes/1.13.2_Patch_Notes) gives Frostguard an 850-unit pulse and Void Conduit a 1,100-unit aura.
- [Patch 1.15.3](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) sets Frosted Lure’s damage radius to 650 units. The model assumes that radius also starts the four-second timer.

These are estimates of a short fight. The simulation samples player actions, groups some multi-hit spells, refreshes some repeated burns and uses discrete ticks. These choices affect outcomes for shields, cooldowns and stacks. Identical item hits do not have separate replay logs. [Demiurge](blessings.json) scales item damage. When a named passive already has a fixed input in the build, the simulator avoids adding those same stacks again.

## Permanent stacks before a fight

Enter stacks already earned with **Malady** or **Soulbinder** under **Stacks & active effects**. Each count starts at zero unless entered. Match links preserve the counts for each player. Removing the item clears its count. A simulated fight never writes newly earned stacks back to the saved build.

- [Malady · Demise](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L45234-L45239) adds 4 damage per existing stack when damaging a hero below 40% health. The simulator checks the target’s remaining health after the hit. It awards a stack for the next trigger. A takedown resets the 45-second cooldown and keeps the earned stacks. Demise adds no physical power to the build.
- [Soulbinder · Farseer](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L38707-L38720) grants 1 magical power per stack. Ability damage to a hero at 1,450 units or farther can grant a stack every [8 seconds](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15). Recorded stacks contribute to ability previews and starting stats. In the model, newly earned power takes effect at the next simulation tick with the same permanent magical power multipliers, including Oblivion Crown. The simulation does not recalculate other starting stats such as Gideon’s mana.

Neither effect lists a stack cap in the 1.19.1 export. [Tests](../test/stacked-passives.test.js) check the starting counts, new gains, sales and shared builds. See [unit kills](kills.md) for passives earned by farming.

## Mutilator

Mutilate deals 1% of the target’s maximum health as physical damage on a basic attack. Devour applies [3.5 times that amount](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2) on an ability. The [20 damage cap](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) applies only to minions and monsters. See effects 86477 and 86478 in the [1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json).

## Infernum

The fourth Kindling stack ignites the target for two seconds. [Burning targets cannot gain stacks](https://www.predecessorgame.com/en-US/news/patch-notes/patch-v1-0). The simulator tracks each attacker’s stacks separately on each target and assumes each stack expires independently after 2.5 seconds. An ignition clears the target’s stacks. See effects 86451 and 86452 in the same export.

Cinder starts at [4% of maximum health](https://www.predecessorgame.com/en-US/news/patch-notes/v1.14.4_Patch_Notes). Every [100 bonus physical power](https://www.predecessorgame.com/en-US/news/patch-notes/patch-v1-0) adds 1.5 percentage points. Furnace increases this damage by [0.8%](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16.4) per point of [bonus physical armor](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-3). The simulator uses the attacker’s power and the target’s build armor at ignition. For example, 100 bonus power against 4,000 HP and 50 bonus physical armor gives 4,000 × 0.055 × 1.4 = 308 physical damage over the burn before mitigation.

## Mindrazor

[Technician](modifiers.json) already converts 2% of maximum mana to physical power in the build. Razor Cleave hits secondary heroes within an estimated 350 units. Damage falls linearly from 100% to 50% across that radius. The [published description](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-technical-details) gives a damage falloff but no splash radius.
