# Item cooldown refunds

The fight report counts seconds removed from running timers per ability slot. If a skill has 10 seconds left, one full-strength Ashbringer hit saves 0.8 seconds. A critical hit instead saves 1.2 seconds. A second critical hit with 5 seconds left saves 0.6 seconds. A ready skill contributes zero. The [fight engine](../fight.js) counts casts separately because control, mana, range or fight duration can prevent another cast.

## Hero combat in 1.19.1

Each item links to the patch export. Basic abilities are Primary, Secondary and Alternate. Only Astral Catalyst in this table refunds the ultimate. The [timer code](../cooldowns.js) applies each percentage to the remaining wait and limits flat reductions to time left.

| Item | Trigger | Modeled effect |
| --- | --- | --- |
| [Ashbringer](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L40474-L40479) | Successful basic attack or eligible on-hit ability against a hero | 8% of each basic cooldown, 12% on a crit. One refund per cast, scaled by on-hit effectiveness. |
| [Omen](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L48752-L48756) | Land a hit at 100 Momentum | Spend Momentum to remove 20% from each basic cooldown. |
| [Giant’s Ring](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L40338-L40350) | Receive a basic attack, once per 0.5s | Subtract 0.25s from each basic cooldown. This doubles for 6s after an ultimate, with a 30s cooldown on the doubling effect. |
| [Volcanica](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L43245-L43249) | Cast an ability | Subtract 0.5s from the other basic cooldowns, or 1.5s on an ultimate. Eden and Wukong get 40% of those amounts. |
| [Alternata](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L43396-L43400) | Cast Alternate | Remove 12% from Primary and Secondary. |
| [Helix Treads](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L39045-L39049) | Cast a qualifying basic dash, leap or teleport, once per 15s | Remove 50% from that cast’s cooldown. |
| [Vortex Stone](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L45066-L45070) | Immobilize a hero, once per 12s | Remove 20% from each basic cooldown. |
| [Timewarp](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L40274-L40278) | Every 8s after entering the fight | Subtract 1s from each basic cooldown. |
| [Amulet of Chaos](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L39663-L39667) | Takedown | Remove 65% from each basic cooldown. |
| [Penumbra](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L52430-L52434) | Takedown | Subtract 4s from each basic cooldown after Amulet. |
| [Astral Catalyst](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L49195-L49199) | Kill or assist | Remove 25% of the ultimate cooldown on a kill or 15% on an assist. |
| [Elysia](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L48612-L48616) | Cast an ultimate, once per 30s | Basic cooldowns progress 50% faster for 6s. |
| [Tyranny](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L41323-L41327) | Cast an ultimate, once per 45s | 20 ability haste for 8s. Takedowns during the effect refresh its duration. |
| [Crystal Tear](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L51756-L51760) | Heal or shield an ally | Both heroes get 15 ability haste for 5s. |

## Assumptions and limits

- [Successful hits](../combat-effects.js) include lethal hits. A deflection or projectile block stops the attack. The model treats a basic hit absorbed by a damage shield as contact for Giant’s Ring. The export only says “When hit by Basic Attacks”.
- [Momentum](../fight-items.js) starts full unless the player enters a starting count. A full-strength hit adds [12 charges](https://www.predecessorgame.com/en-US/news/patch-notes/1.13.2_Patch_Notes). Partial on-hit effects scale the gain. The [movement estimate](fight-items.md#travel-and-attacks) adds one charge per 10 units traveled. The [20% refund](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) applies in full on spending the charge.
- [Item events](../item-events.js) approximate temporary haste by accelerating running basic timers relative to the haste used at cast. Static haste, hero rules, Mechadrive, crest resets and item-internal timers such as [Combustion’s Pyro](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L49908-L49920) are outside the item refund totals.
- The model applies reductions to the active stance and the next charge to return, including when a spare is ready. Riktor pauses both stances and all running recharges. Shinbi’s short recast delay stays separate. TwinBlast’s grenades share one timer. Argus starts Particle Shredder’s cooldown on release. The export does not specify every charge, stance or simultaneous trigger ordering rule.
- The [event tests](../test/item-refunds.test.js) check timer changes and attribution. [Ability on-hit tests](../test/ability-on-hit.test.js) also check multi-hit casts, misses, and the interaction with Solaris.
