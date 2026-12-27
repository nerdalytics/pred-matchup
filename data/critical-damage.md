# Critical strikes · 1.19.1

The [stat preview](../stats.js), [item comparisons](../item-goals.js), [build search](../build-search.js) and [combat](../combat-effects.js) use [the same critical rules](../critical.js). The preview gives the damage percentage of a critical basic hit. The probability of that hit is a separate stat.

## Imperator with other crit items

[Patch 1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) lowered ordinary critical damage from 165% to 150%. [Imperator](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L50974-L51013) gives 65 physical power and 20% crit chance. [Precision](https://www.predecessorgame.com/en-US/news/patch-notes/v1-8-patch-notes) adds 30% critical damage. The model treats that as 30 percentage points, giving 180% on a standard crit. The text does not explicitly state the stacking order.

For a 100-damage basic attack before mitigation, each extra 20 percentage points of chance adds 10 expected damage at 150% crit damage, or 16 at 180%. Holding the base hit constant isolates Precision from the items’ power bonuses.

| Crit chance | At 150% | At 180% | Average gain from Precision |
| --- | ---: | ---: | ---: |
| 20% | 110 | 116 | 6 |
| 40% | 120 | 132 | 12 |
| 60% | 130 | 148 | 18 |
| 100% | 150 | 180 | 30 |

The fight summary counts actual landed basic attacks that can crit, including guaranteed crits. Blocked attacks and Skylar’s Hypercharge ticks are excluded. The reported Precision gain counts the extra raw damage of those critical basic hits before mitigation. It excludes the item’s power and chance, ability damage, on-hit effects, splash and overkill adjustments. It cannot tell you how much health the enemy would have had without the item.

## Exceptions and interactions

The model applies a skill’s effectiveness to the **bonus** portion of a crit. For instance, Mercy with Imperator deals 100% + 65% × 80% = 152% of its ordinary damage on a crit. This interpretation and the shared on-hit rolls are estimates. The patch notes do not describe the internal damage formula or the exact roll order.

| Attack or skill | Simulated critical damage |
| --- | --- |
| [Revenant · Hellfire Rounds](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) | 140% at rank 0, plus two points per rank. Fourth round guaranteed. Missing-health bonus is separate. |
| [Kallari · Critical Override](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L18385-L18389) | Active skills can crit. Subtract 35 points on both attacks and skills. |
| [Kira · Mercy](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-6-patchnotes) | 65% effectiveness. [Solarblade and Chrono Strikes](fight-items.md#ashbringer-and-solaris) share the result. Solarblade uses the full damage multiplier. |
| [Scarlett · Minueta](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L1898-L1903) | Each of three stabs rolls at 40% effectiveness and can lifesteal. Final-stab missing-health scaling and the Ablaze variant remain unmodeled. |
| [TwinBlast · Ventilate](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L27518-L27523) | 75% effectiveness on each bullet. |
| [Kira · Purge][purge], [Sparrow · Inner Fire][arrows], [Kaelen · Razorstorm with Relentless Hunt][hunt] | Full effectiveness per hit. Razorstorm’s separate Frostbite field does not crit. |

[purge]: https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L19665-L19666
[arrows]: https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L2632
[hunt]: https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L8614

- The probability caps at 100% after [Plasma Blade stacks and melee Onixian Quiver][itemdata]. The stored chance remains available for [Revenant’s power](../stats.js) and [Tainted Rounds](../fight-items.js). [Cursed Corrupted](blessings.json) consumes chance for haste. Temporary Plasma stacks cannot restore crits under this blessing. Their mid-fight haste conversion is omitted.
- [Demolisher and Warden’s Faith][itemdata] check the actual critical result. A physical critical ability hit ignores 30% of bonus physical armor with Demolisher. Warden’s Faith reduces critical damage by 20%. Both can apply on the same hit.
- [Scattershot](../fight-items.js) shares the triggering crit. Its secondary projectiles do not count as additional basic attacks. Ranged Quiver projectiles and independent crit rolls for on-hit bonuses remain outside the model.

[itemdata]: https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json

[Controlled tests](../test/critical-damage.test.js) exercise forced rolls, stat previews, cooldown synergies and defensive interactions.
