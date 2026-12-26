# Objectives in a fight

Under **Team objectives**, enter each team's current Fangtooth tier and the buffs still active. The selection refers to the usual five-player map even when comparing just a few heroes. The [fight model](combat.md) uses the original scoreboard slots, so a buff stays on its holder when a player enters late, sits out or changes focus. These adjustments apply only inside the simulation. The [objective controls](../objectives.js) leave the stored build unchanged.

## Fangtooth

Enter the total tier **including** Primal kills. [Omeda’s 0.4 notes](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-patch-v0-4) distinguish the three permanent rewards for a team from the global requirement of three kills across both teams before Primal spawns.

| Tier | Additional reward | Fight calculation |
| --- | --- | --- |
| 1 | Jungle buffs last 50% longer, up to 30 additional seconds | No timer adjustment. Buffs marked active last through the selected fight. |
| 2 | 8% faster movement out of combat | Excluded. Players arrive at the entered time. |
| 3 | 8% more physical and magical power and both armors | Multiply those four totals by 1.08 after applying Prime. |

**Primal Fangtooth** also grants Primordial Blaze. Choose the active side and uncheck anyone missing the buff. This guarantees at least tier one for that team. It does not increment a tier you already recorded. Clearing the active buff keeps the permanent tier. Setting the tier to zero clears the active buff.

The [effect model](../combat-effects.js) uses a four-second true damage burn that refreshes on direct damage. One burn per target prevents attacks or multiple teammates from adding independent stacks. Damage rises by 50% below 25% of maximum health. The simulator estimates 30 + 2 per attacking hero level each second, applied continuously.

The source of the scaling is uncertain. [0.18 Technical Details](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-technical-details) gives 30 + 2 per level without naming the level source. [0.4](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-patch-v0-4) and the [community wiki](https://predecessor.wiki.gg/wiki/Fangtooth) describe different time-based scaling. The attacking hero's level and the single refreshable burn are model assumptions.

## Mini Prime and Orb Prime

- **Mini Prime** belongs to the allied player who picks up the drop under [1.16](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16). Select the holder directly. [1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) reduced both armor bonuses to 5%, superseding the wiki's 10%.
- **Orb Prime** applies to the selected team. Uncheck any player who missed the objective or lost the buff. Use the [community wiki's](https://predecessor.wiki.gg/wiki/Orb_Prime) estimate of 20% for each armor. If a hero also has Mini Prime, only Orb Prime applies.
- **Estimated power** uses the wiki's 15–35 physical and 20–60 magical power ranges. With no verified intermediate table, the model interpolates linearly from minute 7 for Mini Prime or minute 20 for Orb Prime to minute 36. It clamps earlier and later inputs to the nearest endpoint. The match-minute setting changes the estimate without enforcing spawn times.
- The model applies these bonuses to calculated totals before evaluating abilities. It does not recalculate earlier passive conversions. [0.18](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-technical-details) describes Orb Prime damage amplification and regeneration. The [gameplay guide](https://predecessor.wiki.gg/wiki/Gameplay) and [Orb Prime page](https://predecessor.wiki.gg/wiki/Orb_Prime) disagree on the current effects. The simulation uses only the stat model above to avoid double counting. Recall, minion auras and out-of-combat regeneration are excluded.

## Shaper and lane Seedlings

[1.8](https://www.predecessorgame.com/en-US/news/patch-notes/v1-8-patch-notes) describes Shaper sending a Seedling with the next wave in each lane. [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) adjusts Seedling minions. Record which side is pushing. This has no direct effect on simulated hero stats. Lane waves, structures and Seedling attacks are outside the fight model.

A 3v3 comparison here still uses the usual map's objective rules. [Crucible](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17) has separate rules, including a Prime reward from Shaper, and [1.17.2](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17.2) adjusts that mode’s rewards.

[Objective tests](../test/objectives.test.js) check assignments, exclusions, tier changes, power estimates and shared matches.
