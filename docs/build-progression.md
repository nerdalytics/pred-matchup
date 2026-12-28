# Progression in Find best build

Open **Find build → Find best build → Progression**. Select a different finalist in **Compare builds** to see how its purchase order changes the fight. Each column shows a possible path to level 18. Read the label next to a row to see whether you supplied the count or the search estimated it.

For example, the [midlane Gadget test](../test/build-progression.test.js) starts with an empty inventory and the default 30-minute horizon. The quick build chooses Obelisk. With typical progress, Gadget unlocks the crest around minute 10 and earns 27 souls. That's 27 magical power and 162 extra raw damage on Condemn before its power ratio. Her FDA and Soulbinder stacks are separate.

| Obelisk in this example | Conservative | Typical | Strong |
| --- | ---: | ---: | ---: |
| Estimated unlock minute | 16.5 | 10 | 7.3 |
| Souls with the field blank | 10 | 27 | 42 |
| Souls if you enter 8 | 8 | 8 | 8 |
| Souls if you enter 0 | 0 | 0 | 0 |

## How to override an estimate

- Enter a count under **Unit kills** or **Stats & abilities → Stacks & active effects** for any player. A recorded value sets the starting count for the fight, even if it is zero. Clear it to resume estimates. Supported triggers can still add stacks during combat.
- Entering any counter for one purchase fixes the whole group. For example, 99 ordinary kills and a blank camp leader count on Azure Core give 396 mana. The search cannot invent the last kill. A positive Overlord total overrides the kill breakdown. Zero in that total uses only the entered breakdown.
- Match-wide kills and takedowns constrain estimates when an item has no recorded counters. **Recorded + estimated** means part of the calculation still relies on an assumption. Changes to a blessing preserve the match totals.
- **Compare from scratch** releases the purchase locks. If a candidate uses the same source, its recorded progress still applies. A complete current build also competes in its original order, with its own crest path.

The [search](../build-search.js) uses [temporary copies](../build-progression.js) for every player, including sampled heroes. **Fill gaps** copies the shopping list and draft choices. It never writes simulated counts, advances an equipped crest or buys an evolved item. The ordinary scoreboard, quick shop estimates and manual fight simulator continue to use recorded progress.

## Time available to stack

The [timeline](../progress-timeline.js) assumes a finished build at minute 30 or the entered game minute if later. It estimates the time each item has been owned. It cannot reconstruct recalls, sales or the exact purchase history.

1. Process confirmed gear in slot order before filling open slots. Dashed suggestions are pending. With an entered minute and confirmed gear, the confirmed purchases fit before that minute and pending purchases start afterwards. With no confirmed gear, model the whole build from the start.
2. Use 516, 600 or 684 gold per minute to estimate purchase times. Divide the catalogue price by that rate. Use the original price for an evolved item. Start Font and Potent Font at the cost of Alchemical Rod and Soul Chalice respectively. Glacier uses at least the gold cost of the finished build.
3. Stop the clock at the horizon. An item purchased at the horizon is in the level 18 comparison with no estimated time to stack. The search assumes the gear can be completed even when the remaining budget would be too small. It does not predict affordability or simulate an entire match.
4. Test alternate orders for the starting build and up to two leading builds. Give another stacking item the first open slot, or compare the sole early stacking item with a late purchase. Keep confirmed slots fixed. Two orders share fights only if the resulting gear, draft and progress agree in all three scenarios.

[Item progress and evolution](project-items.md) covers Malady, Manta Scythe, Soulbinder, Overlord, Luxforge Lantern, both mana paths, Orb of Growth, Alternator and Catalytic Drive. [Heroes, augments and blessings](project-heroes.md) lists the separate sources of permanent bonuses.

## Opportunity assumptions

These are configurable in the [model source](../progress-timeline.js). They are model assumptions without calibration against match histories. Values are events per minute in the typical scenario. Conservative and strong scenarios scale opportunities by 0.6 and 1.4. The model rounds whole-match counts down and allocates them proportionally to time owned, rounding down again.

| Role | Ordinary farm | Siege | Camp leaders | River buffs | Hero kills | Takedowns | Ward kills |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Offlane | 6.4 | 0.45 | 0.30 | 0.04 | 0.17 | 0.36 | 0.09 |
| Jungle | 3.0 | 0.08 | 1.55 | 0.16 | 0.24 | 0.52 | 0.18 |
| Midlane | 6.6 | 0.42 | 0.36 | 0.22 | 0.21 | 0.45 | 0.10 |
| Carry | 7.3 | 0.48 | 0.28 | 0.04 | 0.24 | 0.45 | 0.08 |
| Support | 0 | 0 | 0 | 0 | 0.08 | 0.55 | 0.30 |

Ordinary farm excludes siege minions and camp leaders. River buffs are a subset of leaders. Takedowns include hero kills. [Manta Scythe](early-items.md#manta-scythe) counts siege minions and camp leaders only. For farming roles, whole-match unit kills are divided among ordinary farm, siege minions, leaders and hero kills using role proportions. Deaths, monster spawn schedules and the teams’ shared supply of kills are not simulated.

On either team, [Support](../test/support-farming.test.js) leaves lane and jungle last hits to teammates in all three scenarios. Recorded unit kills first cover the estimated hero kills. The remainder count as ordinary units. Enter Manta’s qualifying kills separately to credit Harvest, even in a late build. Direct counters, including zero, take precedence. Takedowns, ward kills and support quest charges still count.

## Crests

The [crest projection](../project-crests.js) uses the [two quest stages](../data/kills.md#crest-progress) on the chosen path. Recorded incomplete counts keep a player at that stage. A completed middle stage allows the final choice. A confirmed final crest stays equipped. If the estimated unlock is too late, the fight uses the stage reached by the horizon.

The default assumes eight qualifying basic hits or four ability hits per minute, 1.5 support charges spent per minute (at most two), or 50 HP restored per minute for Titan and 36 for Warrior, scaled by the scenario. It allows half a minute to return to base after the second estimated stage.

| [Crest](early-items.md#stacking-crests) | Estimate after unlock |
| --- | --- |
| Obelisk | 1.35 successful marks per minute at typical pace, limited by available farm and takedowns and a 12-second cooldown. Each soul adds 1 magical power and 6 Condemn damage. |
| Ortus | 45% of takedowns occur during Limit Breaker. Each grants 3 physical power. |
| Saphir’s Mantle | One target per successful activation, once every four minutes at typical pace, allowing six seconds before HP becomes permanent. Use half the completed bonus HP to estimate the average during gearing. |

## Comparing results

The [search](builds.md#how-the-search-ranks-builds) uses matched pairs. Both teams and all candidates see the same scenario, lineup and seed for each pair. The two trials reverse initiative. Six opening trials cover all three scenarios. The final 16 trials include four conservative, eight typical and four strong. A profile's minimum acceptable value uses typical progression. The displayed wins summarize those trials. They do not measure actual match win rates.
