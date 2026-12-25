# Item stat bonuses

[item-stats.json](item-stats.json) stores the fixed bonuses printed above an item's named effects. It contains 725 bonuses across all 267 IDs in [items.json](items.json), checked on 25 December 2026 for patch [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1). See [the catalogue](items.md) for shop coverage and slot rules.

For example, swapping Tainted Rounds for Demolisher adds 10 physical power and removes 30 percentage points of bonus attack speed. Both items give 20% critical chance, so that stat stays the same. Demolisher's armor penetration comes from a passive and is outside this comparison.

## Units

Each ID maps to an object of numeric bonuses. An omitted field contributes zero. A missing ID means the item still needs checking. Use `{}` only for an item confirmed to have no listed bonuses.

| Unit | Fields |
| --- | --- |
| Flat points | `health`, `mana`, `physicalPower`, `magicalPower`, `physicalArmor`, `magicalArmor` |
| Flat penetration | `physicalPenetration`, `magicalPenetration`, `hybridPenetration` |
| Rating | `abilityHaste`, `tenacity` |
| Percentage points, with 20 representing 20% | `attackSpeed`, `critChance`, `lifesteal`, `magicalLifesteal`, `omnivamp`, `healShieldPower` |
| Percentage bonus to base regeneration | `healthRegenPercent`, `manaRegenPercent` |
| Percentage movement speed bonus | `movementSpeedPercent` |
| Gold earned per second | `goldPerSecond` |

Keep hybrid penetration separate so that Kingsbane and Infused Bracers each contribute their listed bonus once. [Omeda's 1.14 notes](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) explain how the game converts tenacity rating to crowd control reduction.

## Limits

Count only the currently equipped stage of an evolving item or crest. The figures exclude active abilities, named passives (even permanent ones), combat triggers, accumulated stacks and effects from other sources such as Eternals. For example, Resolution gives 350 mana before any stacks. The bonus totals describe the equipment before caps and in-game modifiers. They cannot predict damage dealt, healing received or the precise cooldown of an ability.

## Updating the data

1. Check the [official patch notes](https://www.predecessorgame.com/en-US/news/patch-notes), including [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) and any subsequent hotfixes.
2. Match the fixed stat lines in the [StatZ item index](https://statz.gg/predecessor/items) to names and prices in [MOBAStats](https://mobastats.com/predecessor/items) and the local catalogue. For this snapshot, duplicate Rapid Rapier entries agreed. The current Resolution entry cost 3,100 gold.
3. Reconcile differences against the [MOBAStats patch history](https://mobastats.com/predecessor/patches). For 1.19.1, the patch table supplied the tenacity ratings for all 13 affected items and clarified support income, including Reclamation's 1.75 gold per second. Absolution gives 25 tenacity rating.
4. Check that the set of IDs still matches [items.json](items.json) exactly and that every bonus is a finite number in the units above.
