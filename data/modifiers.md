# Item effects

[modifiers.json](modifiers.json) supplements [fixed item stats](item-stats.json) for the [1.19.1 shop](items.md). Of 267 items, components and crest stages, 212 have at least one named effect in the [StatZ index](https://statz.gg/predecessor/items). The other 55 components grant only their listed stats. This snapshot includes 283 effect summaries. A summary can group related triggers or describe one part of a passive.

## Reading an effect

Each item ID maps to an array. Every record has an effect name, a short description, a scope and a source link. The source link points to a patch change or reference entry. Cross-check older change notes against the current item index for remaining conditions. Some historical patch notes only give changes.

The scope tells readers where to look for an interaction. For example, an ability can deal physical damage, trigger a separate on-hit effect and grant a shield. Those are different events. A bonus to ability damage does not automatically increase the shield, the on-hit effect or healing. Passive triggers, cooldowns and stacks are mentioned where relevant. These summaries omit some secondary mechanics and are not a full combat simulation.

There are 25 records on 19 items with numeric fields for specific calculations. The other records explain effects in words. The [target calculations](targets.md) also model specific item interactions and active effects by item ID. Never infer a multiplier from the scope alone.

| Fields | Meaning |
| --- | --- |
| `stat` and `flat` | Add a fixed amount to the named stat. Ultimate haste applies only to the ultimate cooldown. |
| `stat` and `multiplier` | Multiply the named stat. For Agawar’s Protection, use the normal-health value. Its 20% low-health bonus replaces the 10% bonus below 40% health. |
| `stat`, `from` and `ratio` | Add the input value times the ratio to the named stat. For example, 400 bonus health × 0.02 adds 8 physical power. |
| `multiplier` without `stat` | Scale damage of the named slot. Basic, alternative and ultimate are separate. |
| `flat`, `from`, `ratio` and `intervalSeconds` | An additional damage event. Entropy adds 3 + 0.035 × magical power, at most once per ability per target every 0.2s. |
| `minMultiplier` and `maxMultiplier` | Documented limits for an effect. Nuclear Rounds increases ability damage by 10–20% based on crit chance. Interpolation between those limits is unverified. |

Inputs include the hero’s current level, health above the level-based value, maximum mana, flat physical penetration, haste from gear and magical power. A percentage of total attack speed differs from an increase in percentage points. At 120% attack speed, Cursed Ring alone gives (120 + 35) × 1.2 = 186% before the rate cap, while basic attacks lose 25% of their damage. Cursed Scroll instead damages its owner as well as the target. [Only one cursed item can be equipped](items.md). Other trade-offs exist. Lucky Feather breaks on death and support crests reduce income from farming minions.

Keep a separate damage event distinct from a percentage increase. At 100 magical power an eligible Entropy hit adds 6.5 raw damage, whichever stat scales the ability. An item such as Plasma Blade already grants both powers through [its stat line](item-stats.json). Avoid adding those stats a second time when reading its crit passive.

## Ultimate cooldowns

[Omeda’s v1.3 example](https://www.predecessorgame.com/en-US/news/patch-notes/v1-3-patch-notes) gives an ultimate 25 total haste when the hero has 10 ability haste and 15 ultimate haste. The other three abilities receive 10. The [v1.18 change to Perfection](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) also describes how regular ability haste affects ultimate uptime.

The [calculator](../scaling.js) and [fight simulator](../fight-profile.js) use the [haste formula](https://predecessor.wiki.gg/wiki/Ability_Haste) `base seconds × 100 / (100 + abilityHaste + ultimateHaste)` for ultimates. For other abilities, omit `ultimateHaste`. Orion uses only regular ability haste from gear. The shop includes permanent passive grants in its stat filters. A cooldown refund alone does not qualify as haste.

[Elysia, Necrosis, Spear of Desolation and Warp Stream](https://statz.gg/predecessor/items) each grant 25 ultimate haste. [Tyranny grants 20](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) alongside 10 regular ability haste. For example, equipping Tyranny and Orion gives 30 regular haste and 20 ultimate haste, shortening a 120s ultimate to 80s. Previews exclude temporary effects after casting, including Tyranny’s 8s ability haste buff and Elysia’s 6s acceleration of basic ability cooldowns.

## Patch evidence

| Interaction | Sources |
| --- | --- |
| Physical and magical power from health | [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) sets Aegis of Agawar to 2% of bonus health. [1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) sets World Breaker to 5%. |
| Physical power from mana | [1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) specifies 2% of maximum mana for Mindrazor. |
| Magical power | [1.8](https://www.predecessorgame.com/en-US/news/patch-notes/v1-8-patch-notes) raises Oblivion Crown’s bonus to 25%. [0.18](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-technical-details) gives Orb of Enlightenment 3 magical power and 12 health per level. |
| Attack speed | [0.18.3](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-3) raises Deathstalker’s conversion to 100%. [Orion](https://predecessor.wiki.gg/wiki/Orion) and StatZ specify 80% of haste from items. [1.10.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-2-patch-notes) changes both sides of Cursed Ring. |
| Damage by ability slot | [1.1](https://www.predecessorgame.com/en-US/news/patch-notes/patch-v1-1) gives Overseer 15% ultimate damage, [1.10](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes) gives Necrosis the same bonus and [1.13.2](https://www.predecessorgame.com/en-US/news/patch-notes/1.13.2_Patch_Notes) sets Alternate Reality to 15%. |
| Ability hits | [1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes), [1.6.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-6-2-patch-notes) and [1.15.3](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) together establish Entropy’s base damage, interval and coefficient. [1.5.7](https://www.predecessorgame.com/en-US/news/patch-notes/v1-5-7-patch-notes) updates the Nuclear Rounds range. |
| Per-hit effects | [1.18.2](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2) gives Shadebinder a 250-unit radius and item haste scaling. The [1.19.1 description](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L52696-L52701) ties the hit count to on-hit effectiveness. [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) overrides the 1.19 per-level value on Spectra. Its maximum missing-health multiplier differs between 1.19 and StatZ, so that cap is omitted. |

[Omeda’s 1.14 notes](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) explain percentage armor penetration and shred. A 30% shred followed by 20% leaves 0.70 × 0.80 = 0.56 of armor, for a 44% total reduction. The example applies to that mechanic. It does not settle the stacking order of separate ultimate damage bonuses, stat increases or triggered damage. The same notes equate 25 tenacity rating with 20% crowd control reduction.
