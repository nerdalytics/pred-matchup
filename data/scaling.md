# Ability calculations

The [Heroes view](https://nerdalytics.github.io/pred-matchup/#heroes) estimates one event at a time. Try [Murdock](https://nerdalytics.github.io/pred-matchup/#heroes/murdock) with Plasma Blade or [Grux](https://nerdalytics.github.io/pred-matchup/#heroes/grux) with Stonewall. [Worked examples](examples.md) show how the coefficients were selected.

## Scope of the snapshot

The [history](patch-history.md) covers selected numeric changes through [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1). An old cooldown or a change to one ratio cannot establish all current effects. [scaling.json](scaling.json) records the estimates separately. Every effect links to a source, sometimes supplemented by other notes or a community reference. Check the game client when sources disagree.

- 57 heroes have 440 individual calculation rows across 341 slots. Every active ability and basic attack has at least one entry. Riktor’s [replacement passive](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) pauses enemy cooldowns during crowd control. The historical shield belongs to his old kit.
- 14 rows explicitly flag missing terms or a missing base. The ability card prefixes the subtotal with **+** and item previews mark the change with **\***. Other rows can still describe a single hit, a stage or a component. Read the label and conditions before adding values together.
- [timings.json](timings.json) includes 217 active cooldowns and 123 costs. The [compiler](../scripts/timings.mjs) selects the newest unambiguous numeric cooldown and cost fields per slot in the 1.12–1.19.1 data. It skips stance-specific labels, ranges and descriptions. The older archive remains searchable. A missing cost or cooldown is unknown.
- [Item effects](modifiers.md) describe conditional effects, restrictions and tradeoffs. The calculator evaluates the subset with structured rules. Selecting a hero, rank or item does not imply any kills, stacks, attacks, Eternal bonuses or augments. The [recommendations](../advice.js) still use matchup rules. A large raw number alone cannot determine the best purchase.

## How to read a formula

A `base` can be a number, a list by rank or `basePower` for the level-based physical power of a basic attack. An explicit zero permits a ratio-only result. An omitted base leaves a partial result. In `terms`, 120 means 120% of the named input. A stat can affect damage of a different type, healing, shields or a buff. `kind` identifies that output.

- `levels` selects thresholds by hero level. `perLevel` is added for each level above one. `rankSlot` ties a passive to another ability’s rank. `step` uses completed groups, as in Gideon’s mana passive. Ranks are independent so you can test any rank without leveling the whole build.
- Total physical power includes the [hero’s base](hero-stats.md) and bonuses. Bonus physical power subtracts the level-based value. Max, missing and bonus health are separate. Target health always refers to the target in the comparison. Changing items keeps the selected health percentage constant. A calculation shows potential healing before the missing-health limit.
- [buildStats](../stats.js) adds [shop stats](item-stats.md) and grants from hero level first. Stat conversions share one snapshot to avoid dependence on inventory order. Multipliers and selected hero conversions follow. Examples include [Eden](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-2-patch-notes) and [Gideon](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). This is an estimation convention for interactions without a published order.
- [calculate](../scaling.js) adds the rank base and input contributions before applying a documented slot damage multiplier or listed heal and shield power. It excludes overlapping slot damage multipliers with unknown stacking order. Entropy is an extra event. Nuclear Rounds shows the full damage range for eligible active abilities because the exact crit curve is unknown. Special effects and automatic critical hits are never silently added to a spell’s base calculation.
- Output is raw, before mitigation, damage caps or in-game rounding. It does not simulate an entire combo, attack rate, range, individual targets or repeated ticks. Shorter cooldowns count as improvements. See the [percentage rules](patch-history.md#percentage-rules) for haste, armor shred and tenacity.

## Updating the data

1. Read the [patch notes](https://www.predecessorgame.com/en-US/news/patch-notes), including follow-up patches. Add version metadata and the hero changes to [patch-history.json](patch-history.json) in descending version order. Keep the old value as printed, including contradictions.
2. Check for replacement abilities or renamed slots against [abilities.json](abilities.json). Revise the affected entries by hand. Preserve source URLs or reference version keys in the recent patch index. If a number cannot be established, leave out the missing base or set `partial` and explain the gap in `note`.
3. Run `node scripts/timings.mjs` from the repository root. Review the diff for changes of units, multiple forms and superseded abilities. Run `node --test` and update [the examples](../test/scaling.test.js) and counts with the snapshot.
