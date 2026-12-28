# Ability calculations

The [Heroes view](https://nerdalytics.github.io/pred-matchup/#heroes) estimates one event at a time. Try [Murdock](https://nerdalytics.github.io/pred-matchup/#heroes/murdock) with Plasma Blade or [Grux](https://nerdalytics.github.io/pred-matchup/#heroes/grux) with Stonewall. [Worked examples](examples.md) show how the coefficients were selected.

## Scope of the snapshot

The [history](patch-history.md) covers selected numeric changes through [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1). An old cooldown or a change to one ratio cannot establish all current effects. [scaling.json](scaling.json) records the estimates separately. Every effect links to a source, sometimes supplemented by other notes or a community reference. Check the game client when sources disagree.

- 57 heroes have 448 individual calculation rows across 341 slots. Every active ability and basic attack has at least one entry. Riktor’s [replacement passive](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) pauses enemy cooldowns during crowd control. The historical shield belongs to his old kit.
- Six rows flag uncertainty. [Adele’s true damage](attack-chains.md#adeles-acacia), Countess’s Feast and [N3ON’s explosion](combos.md) show known terms with **+** and partial item changes with **\***. [Steel’s two punches and TwinBlast’s bullets](attack-chains.md#steel-and-twinblast) use **≈** above level one. Their base growth is estimated. A bonus-power change cancels that estimate in the difference. A change to the whole attack multiplier can still affect it. Other rows may describe one hit, stage or component.
- [timings.json](timings.json) includes 217 active cooldowns and 122 costs. The [compiler](../scripts/timings.mjs) selects the newest unambiguous numeric cooldown and cost fields per slot in the 1.12–1.19.1 data. It skips stance-specific labels, ranges and descriptions. The older archive remains searchable. A missing cost or cooldown is unknown.
- Three cooldowns in the [1.19.1 community export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json) disagree with the patch history. Previews use the same base as [combat](combat.json) for these estimates. At the affected ranks, the ability also shows the patch value before haste. The archive keeps both sources distinct.
  - Adele’s Queen’s Garden uses 120/100/80s, matching [1.13.2](https://www.predecessorgame.com/en-US/news/patch-notes/1.13.2_Patch_Notes). [1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) starts from the same older values and reports 120/95/75s.
  - Narbash’s Song of My People uses 0.5s. [1.13](https://www.predecessorgame.com/en-US/news/patch-notes/V1-13-patchnotes) lists 1s.
  - Sevarog’s Siphon uses 6.6/5.7/4.8/3.9/3s. [1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) lists 7/6/5/4/3s.
- [Combat data](combat.json) lists 75 for Kwang’s Light of the Heavens, while [patch records](timings.json) list 70 in 1.13. The ability reference identifies both sources and displays the same [75 mana estimate](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L26126-L26148) as the fight.
- [Wukong’s](wukong.md) Force Push (Body) costs [55–80 mana](https://www.predecessorgame.com/en-US/news/patch-notes/v1-5-patch-notes). The 50 mana cost in [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) applied only to Windsurge (Spirit). [1.17](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17) changed Windsurge to 50–75 mana. [Stance timings](../stance-timing.js) supply the missing cooldowns for his Spirit stance and Eden’s Melee stance.
- [Item effects](modifiers.md) describe conditional effects, restrictions and tradeoffs. The calculator evaluates the subset with structured rules. Choose [blessings](blessings.md) and [an augment](augments.md) in draft. Enter observed stacks separately. The [recommendations](../advice.js) still use matchup rules. A large raw number alone cannot determine the best purchase.

## How to read a formula

A `base` can be a number, a list by rank or `basePower` for the level-based physical power of a basic attack. An explicit zero permits a ratio-only result. An omitted base leaves a partial result. In `terms`, 120 means 120% of the named input. A stat can affect damage of a different type, healing, shields or a buff. `kind` identifies that output.

- `levels` selects thresholds by hero level. `perLevel` is added for each level above one. `rankSlot` ties a passive to another ability’s rank. `step` uses completed groups, as in Gideon’s mana passive. Ranks are independent so you can test any rank without leveling the whole build.
- Total physical power includes the [hero’s base](hero-stats.md) and bonuses. Bonus physical power subtracts the level-based value. Max, missing and bonus health are separate. Target health always refers to the target in the comparison. Changing items keeps the selected health percentage constant. A calculation shows potential healing before the missing-health limit.
- [buildStats](../stats.js) adds [shop stats](item-stats.md) and grants from hero level first. Stat conversions share one snapshot to avoid dependence on inventory order. Multipliers and selected hero conversions follow. Examples include [Eden](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-2-patch-notes) and [Gideon](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). This is an estimation convention for interactions without a published order.
- [calculate](../scaling.js) adds the rank base and input contributions before applying a documented slot damage multiplier or listed heal and shield power. It excludes overlapping slot damage multipliers with unknown stacking order. Entropy is an extra event. Nuclear Rounds shows the full damage range for eligible active abilities because the exact crit curve is unknown. Special effects and automatic critical hits are never silently added to a spell’s base calculation.
- The primary output is raw, before mitigation, damage caps or in-game rounding. The [target estimate](targets.md) below it applies armor when supported. It covers one event and excludes repeated hits. Shorter cooldowns count as improvements. See the [percentage rules](patch-history.md#percentage-rules) for haste, armor shred and tenacity.

The optional `rateScaling` property modifies a single target health ratio. The added percentage points equal `points × stat ÷ per`. Use the specified stat amount continuously. The tooltip units and current coefficients come from different sources.

| Event | Input | Added percentage points | References |
| --- | --- | --- | --- |
| Wraith, mark detonation | Target max HP | 1.5 per 100 magical power | [Unit](https://predecessor.wiki.gg/wiki/Wraith) and [1.15](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) |
| Kallari, Death Mark | Target missing HP | 2 per 100 bonus physical power | [Unit](https://predecessor.wiki.gg/wiki/Kallari), [1.15](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) and [1.16.4](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16.4) |
| Morigesh, Pestilence per stack and tick | Target max HP | 0.05 per 75 magical power | [Unit](https://predecessor.wiki.gg/wiki/Morigesh), [1.12.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-4-patchnotes) and [1.12.6](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-6-patchnotes) |

Countess’s Feast remains partial. [1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) gives the coefficient, but the power unit for that coefficient remains unverified.

## Updating the data

1. Read the [patch notes](https://www.predecessorgame.com/en-US/news/patch-notes), including follow-up patches. Add version metadata and the hero changes to [patch-history.json](patch-history.json) in descending version order. Keep the old value as printed, including contradictions.
2. Check for replacement abilities or renamed slots against [abilities.json](abilities.json). Revise the affected entries by hand. Preserve source URLs or reference version keys in the recent patch index. If a number cannot be established, leave out the missing base or set `partial` and explain the gap in `note`.
3. Run `node scripts/timings.mjs` from the repository root. Review the diff for changes of units, multiple forms and superseded abilities. Run `node --test` and update [the examples](../test/scaling.test.js) and counts with the snapshot.
