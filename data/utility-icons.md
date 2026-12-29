# Potions, vision, jungle items and tonics

The [Icons catalogue](../utility-icons.js) keeps these items separate from the [six equipment slots](items.md). [Potions](potions.md) already have their own fight setting. Looking up a trinket, Hunt or a tonic in Icons has no effect on a simulated fight.

## Checking the catalogue

[Pred.gg version 174](https://pred.gg/items?version=174) lists 14 items outside the passive and crest categories. The [1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json) provides their prices, effects and artwork. For each item, match its display name to the Pred.gg listing and use the export’s `smallIcon` key in `https://pred.gg/assets/{smallIcon}_128.webp`. These are the same previews used in the Pred.gg grid. The export also contains a hidden trinket called Duality. It has no vision effect and is absent from the version 174 listing.

| Group | Entries and sources |
| --- | --- |
| Potions | [Refillable Potion](https://pred.gg/items/refillable-potion?version=174) and the 250-gold [Divine Potion](https://pred.gg/items/divine-potion?version=174) upgrade refill at base. |
| Vision | [Stealth Ward](https://pred.gg/items/stealth-ward?version=174) and [Sentry](https://pred.gg/items/sentry?version=174) share the [vision slot](https://predecessor.wiki.gg/wiki/Item). [Support crests](modifiers.json) grant [Solstone](https://pred.gg/items/solstone?version=174). |
| Hero vision | [Wraith’s support crest](https://www.predecessorgame.com/en-US/news/patch-notes/v1-5-patch-notes) upgrades [Sonar Drone](https://pred.gg/items/sonar-drone?version=174) to [Solstone Drone](https://pred.gg/items/solstone-drone?version=174). [Neon’s augment](augments.json) grants the [Dox trinket](https://pred.gg/items/dox?version=174). The augment and trinket have separate icons. |
| Jungle | [Hunt](https://pred.gg/items/hunt?version=174) evolves into [Wild Hunt](https://pred.gg/items/wild-hunt?version=174) at 40 stacks. [Slay heals on monsters](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15). Search for “smite” to find both stages. |
| Tonics | [Intellect](https://pred.gg/items/intellect-tonic?version=174), [Protection](https://pred.gg/items/protection-tonic?version=174), [Stamina](https://pred.gg/items/stamina-tonic?version=174) and [Strength](https://pred.gg/items/strength-tonic?version=174) cost 500 gold each from level 13. Their effects end on death or after five minutes. |
