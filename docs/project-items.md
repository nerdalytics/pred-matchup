# How Find best build projects item progress

[Find best build](builds.md) gives each purchase time to accumulate progress before the level 18 fight. The [item projection](../project-items.js) works on a copy of the proposed build. The shopping list keeps the original purchases and prices. The match retains the items and counts you entered.

## When you know the progress

Enter kills under **Unit kills** and other counters under **Stats & abilities → Stacks & active effects**. Entering any count for an item fixes its whole group. An explicit zero counts as an observation. Clear all counts for that group to resume estimates. **Recorded + estimated** means a whole-match count helped estimate the share earned during ownership.

For example, enter 99 ordinary kills for Azure Core and leave leaders empty. The simulation starts with 396 mana from Font in every scenario. It assumes zero leaders for this item, even if the player has other kills recorded. A positive Overlord total overrides the kill breakdown. With a total of zero, only entered kill counts contribute. These [precedence tests](../test/project-items.test.js) also cover evolution thresholds.

## Farming while the item is owned

The [item rules](early-items.md#buying-order) specify which events count. Ordinary farm in this table includes siege minions and excludes camp leaders. A hero kill is also a takedown, so effects that use takedowns count it once.

| Purchase | What the projection counts |
| --- | --- |
| Manta Scythe | Siege minions and [camp leaders](early-items.md#manta-scythe) |
| Overlord | Ordinary farm, camp leaders and hero kills, weighted separately. The bonus at 100 stacks applies once. |
| Luxforge Lantern | Ward kills and takedowns, up to 30 permanent physical power |
| Alchemical Rod → Azure Core and Soul Chalice → Resolution | [Font](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L39098-L39103) and [Potent Font](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L42448-L42453) count ordinary farm and hero kills at 4 mana each, camp leaders at 15. Each path shares one 400-mana pool from its earliest purchase. |
| Orb of Growth | Ordinary farm, camp leaders and takedowns, worth 6, 15 and 50 XP respectively |

The [same stat rules](../stats.js) apply caps, threshold bonuses and power conversions. The model skips estimated mana stacks on heroes without mana, except Scarlett, who converts item mana. Lucky Feather's extra gold stays outside the combat calculation.

## How often effects trigger

The following rates are planning assumptions. They describe the typical scenario. The [purchase timeline](../progress-timeline.js) scales opportunities by 0.6 in the conservative scenario and 1.4 in the strong scenario. For spells the model uses a [mid-rank cooldown](../data/combat.json) or the rank you locked. It leaves out haste from later purchases.

- **Soulbinder**. The model budgets one qualifying spell hit per minute for heroes tagged for poke and one every two minutes for other heroes with a basic range of at least 1,450. These are proxies for access to distant targets. Other heroes start with no estimated stacks. Ability availability and Farseer's 8s cooldown limit the count.
- **Malady**. The model assumes a hit below 40% health on half the takedowns, plus one such hit every six minutes where the target gets away. This allows for Demise triggers without a kill. Each takedown can reset the 45s cooldown.
- **Alternator**. One in five opportunities to cast a damaging alternate lands on a hero. This allows for travel, farming, misses and time spent holding a spell. Each cast can grant only one stack, regardless of projectile count.
- **Catalytic Drive**. The model spends half the available [15s cooldowns](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L37506-L37519) on executions to allow for time away from farm. The count cannot exceed available minions and small monsters.

The projection assumes one return to base before combat. Reaching 500 bonus XP, 15 qualifying casts or 20 executions replaces the corresponding item with Orb of Enlightenment, Alternata or Cybernetic Drive in that scenario. A recorded evolved item stays evolved. Entered and projected values set the starting point for [in-fight effects](../data/fight-items.md#permanent-stacks-before-a-fight).
