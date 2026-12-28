# Faith · Libellus

The [1.19 notes](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) and the [1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L9301-L9305) allow two stored tomes. Each cast grants a tome for five seconds, even if the spell misses. A tome hitting an enemy hero removes one second from each running basic ability cooldown. The ultimate can grant a tome but receives no refund.

The [fight](../faith.js) uses the [Small tome formula](augments.json) at impact, including current magical power. The shared [level convention](../scaling.js) starts at 8 damage at level one and adds 4 per level gained and 20% of magical power. The tome deals separate magical damage. It cannot inherit the basic attack’s crit or trigger a second round of on-hit effects. The [refund](../cooldowns.js) stops at ready and stays outside the item savings report.

## What remains uncertain

- The simulator spends the oldest unexpired tome on each connected basic. It tracks individual expiries and ignores casts at capacity. The sources do not specify how two stored tomes interact. In Practice, cast Binding Verse and Sacred Tome away from the target, then land a single basic within five seconds. The tome count, hits and cooldowns can distinguish one launch from two.
- The [basic attack](../combat-effects.js) and tome resolve on the same tick, before item on-hit effects. A projectile block preserves the tome. A damage shield counts as contact even if it absorbs all damage. A killing basic spends the tome without a second hit. A killing tome grants the refund. These timing and contact rules are estimates.
- A new life clears stored tomes. The fight omits tome travel time and Providence shard drops and pickups. Soul Shards uses the entered stack count.

[Regression tests](../test/faith.test.js) cover the model choices and the documented rules independently of live-game validation.
