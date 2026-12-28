# Hero cooldown reductions and refunds

[Loadout rules](../loadout.js) feed the [ability preview](../scaling.js) and [fight profile](../fight-profile.js). A shorter cooldown at cast time can combine with ability haste. A refund during the fight only affects time left on the timer. Among the effects below, only Bringer of Mercy also reduces the ultimate cooldown.

## Ikra · Herald

The [1.15 notes](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) and [1.19.1 Herald description](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L5295) distinguish two [Eternal categories](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L63588-L63675).

- Xyris and Vesh are Sovereigns. Hydroclasm starts with a 25% shorter cooldown. At rank five the [10-second base](combat.json) becomes 7.5 seconds before haste. Basic attacks leave this timer alone.
- Marrow, Vermis and Weald are Harbingers. Each landed Fathom basic attack subtracts 0.5 seconds from Brine’s remaining cooldown. Brine is the alternate called Zap in the original notes.

## Rampage · Rumble

[Patch 1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) and the [1.19.1 descriptions](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L22899-L22925) give a 35% reduction during Behemoth’s 10 seconds. [The simulator](../hero-combos.js) checks at cast time. The descriptions do not specify a change to an already-running cooldown. A manually enabled Behemoth counts as active throughout the scenario, so casting it again cannot double the reduction. [The Rumbling](augments.json) can still reset the timer on damage.

## Kwang · Strike of the Heavens

[Patch 1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) and the [1.19.1 description](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L26231) give 0.5 seconds per Energized stack, up to three stacks. [The bolt](../hero-events.js) must damage at least one enemy hero. The refund applies once per bolt across basic abilities, including when a nearby hero takes the damage. Shield interaction is an assumption. The simulator uses [health lost](../combat-effects.js), so a bolt fully absorbed on every target spends the stacks without a refund.

[Regression tests](../test/hero-refunds.test.js) cover these interactions.

## Kira · Bringer of Mercy

[Patch 1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) sets the refund at 0.75 seconds. The [1.19.1 augment](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L19698-L19703) applies it to current ability cooldowns when Mercy deals damage. The simulator requires hero HP loss. A partial shield still allows the refund when damage gets through. A miss, projectile block or full shield grants none. The shield rule and the order of simultaneous refunds need in-game verification.

The [timed fight](../hero-events.js) subtracts up to 0.75 seconds first, including from Mercy and Purge. [Ashbringer](fight-items.md#ashbringer-and-solaris) then uses the remaining time on basic abilities. With 10 seconds left, a critical Mercy leaves (10 − 0.75) × 0.88 = 8.14 seconds. Only the 1.11 seconds from Ashbringer count as item savings. The [paired tests](../test/ability-on-hit.test.js) check both timers and the reported credit.

## Sparrow · Endless Hunt

[Patch 1.8](https://www.predecessorgame.com/en-US/news/patch-notes/v1-8-patch-notes) and the [1.19.1 augment](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L2678-L2683) grant 1 physical penetration per takedown and reset Sparrow’s basic abilities. Recorded stacks already count toward starting penetration. New stacks last for the rest of that trial, including when all abilities were ready.

The [simulator](../attack-chains.js) credits kills and damage assists within five seconds. It resolves the reset before item refunds, so gear cannot claim the same time. The assist window and the order of simultaneous effects are estimates. [Endless Hunt tests](../test/endless-hunt.test.js) check the timing, attribution and damage after multiple takedowns.
