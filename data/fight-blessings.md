# Eternal and minor blessing interactions

[The coverage table](../blessing-catalog.js) records a scope note for each of the 16 Eternals and 96 minor blessings in [the catalog](blessings.json). The [tests](../test/fight-blessings.test.js) check the IDs and exercise all 144 legal pairs of minors. An entry marked `modeled` has a combat rule, `stats` means the effect is included in the starting build, `partial` identifies an approximation or omission, and `outside` covers effects such as income and tower damage that have no matching fight event.

## Evidence

The [catalog](blessings.json) links individual values to Omeda patch notes. The [pinned 1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json) provides additional perk and ability descriptions. Where the sources disagree the simulation keeps these catalog rules pending verification.

| Blessing | Applied rule | Differing export text |
| --- | --- | --- |
| [Mending](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) | Recover over 3 seconds | Perk 23170 says 8 seconds. [1.18.2](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2) changes the percentages only. |
| [Hellfire Strikes](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17) | Base 1.5 plus 1.25 per level | Perk 23211 lists a base of 3 |
| [Masterpiece](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) | Takedowns include damage assists | Perk 23187 refers to kills |

## Simulation assumptions

[Combat events](../combat-effects.js) apply [blessing rules](../fight-blessings.js) to each trial's fighters. Entered stack totals and thresholds already included in the build are the starting point. Temporary bonuses expire in that trial. Changes to power and armor do not rebuild item conversion chains. Unit kills are a separate input from creep score. The fight generates hero kills, with no minion waves, shopping, towers, gold income or respawns.

- The simulator uses five seconds after the last damage exchange for combat status. A living hero who recently damaged a defeated target receives [assist credit](../attack-chains.js) within five seconds.
- Per-slot area tags come from ability descriptions. Golden Mane, Sub-Surface, Marrow and Nex use those tags. The model treats [Thunk’s splash](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L3864-L3869), [Sacred Tome’s expanding zone](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L9138-L9143), [Final Thread’s explosion](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) and [Rimefang’s piercing attack](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L8482-L8487) as area damage. Mixed single-target and splash abilities share a tag. Internal tags for individual hits remain unconfirmed. Marrow interpolates between each level bracket's minimum and maximum healing as missing health rises.
- Exarch, Tri-Core and The Maw use the landed attack's raw damage as the percentage base. Exarch needs a heal or shield source. Secondary on-hit chains from Weald and Barkskin are omitted. Diamond Tip scales listed flat penetration per completed item.
- Delayed Fate defers 20% of mitigated ability damage before shield absorption. Its installments do not retrigger hit effects. Mind Rot applies once per cast to each target. Repeated recovery triggers refresh their timer. Lotus draws new bonuses for takedowns during the fight, without reconstructing the previous random rolls.
- Position checks use living fighters in the simulated plane. Concealment and mobility depend on the modeled actions. There is no map vision, character collision or terrain geometry.
- [Terror](blessings.json) reduces [outer tower damage](tower.md) by 25%. Minions and monsters do not attack in these fights.
