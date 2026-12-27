# Item data

[items.json](items.json) covers the standard shop through [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1), checked on 25 December 2026.

| Entry | Count | Where it goes |
| --- | ---: | --- |
| Completed purchases | 140 | One of the [six equipment slots](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18) |
| Components | 75 | Equipment, including partial builds |
| Lucky Feather | 1 | Equipment, marked `starter` because it earns gold and breaks on death |
| Evolved equipment | 3 | Replaces its original item |
| Crests | 48 | One separate slot, including starting and intermediate stages |

The [potion slot](potions.md) is a separate fight setting for each hero. Temporary tonics, jungle consumables and vision tools remain outside the equipment catalogue.

## Reading an entry

- `cost` is the full shop price in gold. Crests and evolved equipment have no direct purchase price.
- `evolvesFrom` links Orb of Enlightenment to Orb of Growth, Cybernetic Drive to Catalytic Drive, and Alternata to Alternator. These upgrades can appear on the scoreboard. Buy the original item and meet the evolution condition.
- `group` records the one-cursed-item limit for Cursed Scroll and Cursed Ring.
- `builds` and `tags` are editorial judgments for the recommendation engine. A tag can describe a conditional effect. Tainted Guard, for instance, cuts the healing of a hero who lands a basic attack on its wearer. It cannot apply that debuff to a healer standing out of reach.
- `physicalPen` and `magicPen` identify percentage-based armor penetration for countering high armor. Flat penetration alone does not trigger those tags. `heal` includes lifesteal and self-healing. `allyHeal` flags effects that can heal teammates.
- `hint` summarizes a key mechanic. Check the game for exact triggers, cooldowns and coefficients. Images come from StatZ and the MOBAStats / PredBuilds item index. Alternata uses Alternator’s icon because only the base image was verified.

## Updating the snapshot

1. Read the [official patch notes](https://www.predecessorgame.com/en-US/news/patch-notes), including hotfixes. For example, [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) introduced Voidbinder and Helix Treads, then [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) reduced the cooldown refund on Helix Treads.
2. Compare the passive and crest entries from [MOBAStats](https://mobastats.com/predecessor/items) against [StatZ](https://statz.gg/predecessor/items) for names, prices, effects, evolutions and restrictions. This snapshot reconciles all 216 passive purchases and 48 crest stages across both indexes. The three evolved forms come from StatZ. Exclude stale duplicates and retired items. For example, [1.15](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) replaced Earth Spirit with Gamma Gloop.
3. Preserve IDs for unchanged items. Update any references in [strategy.json](strategy.json) and test cases. Test the interaction that prompted a new counter tag, including cases where the effect cannot trigger.
