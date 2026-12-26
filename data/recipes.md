# Equipment tiers and recipes

[recipes.json](recipes.json) describes the 216 equipment purchases in [items.json](items.json) for [patch 1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1). Each key is the local item ID.

| Tier | Rarity | Entries | Purchase |
| --- | --- | ---: | --- |
| 1 | Uncommon and Lucky Feather | 19 | Buy directly |
| 2 | Rare | 57 | Combine components |
| 3 | Epic | 140 | Buy the completed item or assemble it from components |

`parts` lists the immediate inputs in source order. Repeated IDs are separate copies. Steel Mail requires two Tunics and 300 gold. Oblivion Crown uses two Potent Staffs, so a recipe can skip a tier. Use `fee` for the extra gold due when all direct inputs are owned. A Tier 1 item has no inputs or assembly fee. Use `cost` from the catalogue for its purchase price.

[Omeda’s 1.11.2 notes](https://www.predecessorgame.com/en-US/news/patch-notes/v1-11-2-patch-notes) place Lucky Feather in Tier 1 alongside Spirit Locket. Its Epic rarity is an exception. It is a standalone starter with no recipe.

Crests have their own slot. Evolved forms use the catalogue’s `evolvesFrom` link because their upgrades depend on gameplay conditions. Crests and evolved forms stay outside the three equipment tiers.

## Sources and checks

The [Pred.gg community export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json) records version 174, exported on 22 December 2026. Match each row by `gameId` in the export’s `items` array. Read `rarity`, `buildsFrom`, `price` and `totalPrice`. Resolve each component by its export ID. [MOBAStats](https://mobastats.com/predecessor/items) agrees on all 216 rarity labels.

For this snapshot, all 453 direct component references have a matching reverse link in `buildsInto`. Nineteen recipes require more than one copy of the same component. Each recipe’s component costs plus its fee match the catalogue price. Recheck these relationships after a patch, since community exports can lag behind the game.
