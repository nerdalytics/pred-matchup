# How Find best build projects heroes and blessings

[Find best build](builds.md) estimates the stacks each hero brings to the fight on either team. Enter a total under **Stats & abilities → Stacks & active effects** or **Unit kills** to use it in every scenario. Entering **0** fixes the count at zero. Clearing the field restores the estimate. The [search](../build-progression.js) works with copies, so applying a recommendation leaves the estimated counts out of your match.

For example, enter 71 FDA on Gadget and leave Obelisk souls blank. She starts with 11 magical power from FDA in every scenario. The remaining five FDA count toward the next point when she [hits a hero](../hero-events.js). [Obelisk](../project-crests.js) gets its own estimate based on time since the crest unlocked. Entering zero souls disables that estimate without changing FDA.

## Reading the estimates

The [timeline](../progress-timeline.js) supplies farm, kills, takedowns, river buffs and gold. Farm includes ordinary minions and monsters, siege minions and camp leaders. A hero kill is also a takedown. Counts you enter for the whole match can constrain the split among these events. A derived result then appears as **Recorded + estimated**. A recorded total for the specific effect takes priority.

The tables describe [planning assumptions](../project-heroes.js), without match telemetry to calibrate them. Rates below use the typical scenario. The other scenarios multiply opportunities by 0.6 or 1.4 once. Bonuses based on completed minutes use the same clock in every scenario. Prefer your own counters, especially when making comparisons that depend on a particular threshold.

## Hero progression

| Hero | Opportunity assumed when the counter is empty |
| --- | --- |
| [Gadget](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L9917) | 1 FDA per farm kill, 5 per damaging ability activation against heroes and 20 per takedown. Assume two successful activations per minute. With [Blast Zone](../data/augments.json), one of those every two minutes is an empowered attached mine worth 3 extra FDA. Every 6 FDA grant 1 magical power. |
| [Renna](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) | Use Omeda’s benchmark of 100 Essence around minute 16 as a linear planning rate across all sources. This already includes fallen heroes. The game has a catch-up mechanic that the forecast cannot reproduce. The [four spells](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L13025-L13103) use completed groups of 10 for radius, 30 for execute and current-health damage and 50 for waves and ultimate duration. |
| [Sevarog](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L15750) | Assume abilities finish 65% of farm and hero kills. [Unholy Pursuit](../data/augments.json) adds one successful dash hit every two minutes. The [health estimate](../data/targets.md) accumulates tier grants at 40, 80, 120 and 160 Souls. Their cumulative treatment still needs in-game confirmation. |
| Feng Mao | Assume five equally likely targets. For `n` takedowns, round `5 × (1 − 0.8ⁿ)` to the nearest distinct hero count. Use only the highest [3/7/12 penetration tier](https://www.predecessorgame.com/en-US/news/patch-notes/v1.14.4_Patch_Notes) reached at 1/3/5 distinct heroes. Apply the [40% bonus penetration ratio](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) once to other sources, matching the [ability preview](../data/scaling.json). The [export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L19032) describes the ratio more broadly. |
| [Akeron](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L12451) | Assume Consume executes one in three hero kills after minute 6. Use the middle rank of 125 HP per execution. Roar of Torment removes the bite. A recorded **Other bonus HP** disables the estimate to avoid recounting legacy totals. To track both sources, enter separate amounts. |
| [Zarus](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L20957) | Assume one in four takedowns after minute 6 finishes the selected target within Coliseum’s four seconds. Use the middle rank of 8 physical power per success. |

## Augments

The [augment catalog](../data/augments.json) provides the grants and their conditions. The assumptions allow for missed abilities, deaths and time away from fights.

| Augment | Starting progress |
| --- | --- |
| Dekker · Nothin’ But Net | One Stasis Bomb hero hit per minute, worth 2 magical power. |
| Faith · Soul Shards | One shard per minute. Count completed groups of five for 2% heal and shield power each. |
| Iggy & Scorch · Hold This! | One Molotov hero hit per minute. Each adds 5 damage to later explosions. |
| Neon · RAM | Retain half of takedowns, rounded down, as a simple allowance for losses on death. |
| Revenant · Spectral Bounty | One in three hero kills after minute 6 during Reckoning, worth 4 of each power. Excludes stolen stats. |
| Sparrow · Endless Hunt | 1 physical penetration per takedown. |
| Valmont · Sanguine Banquet | 2 mana per minion and 20 per hero kill. Count siege minions for every role. Treat ordinary farm as monsters in Jungle and minions in lane. |
| Zarus · The Ascended | 5 HP and 1 physical power per completed minute, independent of Coliseum. |

## Eternals and minor blessings

The [blessing catalog](../data/blessings.json) supplies thresholds, bonuses and source links. The [fight](../fight-blessings.js) can trigger additional effects after these starting conditions are applied.

| Choice | Starting progress |
| --- | --- |
| Xyris and Bone Collector | Share [whole-match unit kills](../data/kills.md), including hero kills. Xyris damage growth caps at 400. Bone Collector unlocks 10% crit chance at 100. |
| Krix and Cannibalism | Assume 1.5 qualifying basic hits per minute. Each grants 5 HP for melee or 2 for ranged heroes. Cannibalism separately grants 25 HP per takedown. |
| Nihil and Growing Threat | Takedowns scale Doom. Only entered Doom stacks carry into the fight. Growing Threat uses the entered minutes, falling back to the projected clock, with a threshold of 16 minutes. |
| Satariel and Risen | Count takedowns in the last six minutes, capped at six, as a proxy for the streak since the last death. Risen activates at three. |
| Lotus | One roll per two full minutes and per takedown. Subtract all recorded rolls, then distribute the remainder evenly among unrecorded outcomes. Break ties in the order damage, health, haste and speed. |
| Glacier | One magical armor per 300 gold in the income estimate. |
| Memory Leak | Assume four basic ability casts per minute at the mean positive [mana cost](../data/combat.json) across slots and ranks. Keep 4% of estimated spending as mana, rounded down and capped at 400. Skip the estimate on heroes without mana. |
| Bottomless Vial | 5 magical power per river buff kill. River buffs are a subset of camp leaders. |
| Tithe of Death | 2 ability haste per takedown up to 30 haste. |

The model leaves combat-only stacks at their recorded or default starting values. It cannot infer [additional Essence pickups during combat](../data/hero-interactions.md), individual deaths, actual purchases funded by bonus gold or the timing of each skill rank. The [regression tests](../test/project-heroes.test.js) exercise recorded zeros, partial Lotus rolls, stat previews and additional gains during combat.
