# Crests in the shop and in fights

The [eight paths](crest-paths.json) cover the 48 crest entries in [items.json](items.json). Tap any stage to record the crest on a scoreboard. A selection replaces the current crest in the same slot. Earlier stages grant no additional stats once the crest evolves.

The crest picker keeps the equipped path first. Searching for “Sharpshooter” shows the whole Marksman family. Searching for “Liberator” narrows it to that upgrade. **Effects & stat changes** compares each matching entry with the equipped crest.

## Evolution

Complete the quest once for the middle crest. Repeat it with the middle crest, then return to base and pick one of four final crests. The picker records observed choices. Under **Unit kills**, enter progress for the current stage. [Find best build](../docs/build-progression.md#crests) estimates missing quest progress for combat without changing the recorded crest.

| Start | Middle | Goal in each stage | Final choices |
| --- | --- | --- | --- |
| Marksman | Sharpshooter | Recover 150 health | Pacifier, Liberator, Eviscerator, Exodus |
| Rogue | Assassin | Recover 200 health | Nex, Ortus, Witchstalker, Abyssal Dart |
| Warrior | Champion | Recover 200 health | Brutallax, Iceskorn Talons, Judgement, Gravitum |
| Magician | Wizard | Recover 300 mana | Epoch, Soulbearer, Time-Flux Band, Voidgazer |
| Occult | Warlock | Recover 200 health | Obelisk, Tempest, Typhoon, Winter's Fury |
| Titan | Goliath | Recover 340 health | Nyr Warboots, Razorback, Saphir's Mantle, Gamma Gloop |
| Consort | Keeper | Earn 150 crest gold | Reclamation, Silentium, Tranquility, Pygmy Dust |
| Guardian | Warden | Earn 150 crest gold | Leafsong, Rift Walkers, Sanctification, Florescence |

Each quest counts the resource from that crest's effect. Basic hits on heroes or monsters and unit kills count for Marksman. Magician, Rogue and Occult reward ability hits or ability damage and kills. Warrior rewards damage dealt to heroes or monsters and unit kills. Titan rewards damage taken and unit kills. Both support paths rely on damaging an enemy near an ally with a charge ready.

### Verifying a path

The [Pred.gg community export for 1.19.1](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json) lists 48 entries with `slotType` equal to `CREST`. The start, middle and final relationships agree in both `buildsInto` and `buildsFrom`. Match their display names to the local catalogue. The Marksman choices follow the reported in-game order. For the other families the display order follows ascending game ID because the export does not specify their menu positions.

- Guardian's tooltip in that export names Keeper in error. Both recipe directions and the [Guardian](https://predecessor.wiki.gg/wiki/Guardian_Crest), [Warden](https://predecessor.wiki.gg/wiki/Warden_Crest) and [Keeper](https://predecessor.wiki.gg/wiki/Keeper_Crest) entries agree on Guardian → Warden and Consort → Keeper.
- [1.13.2](https://www.predecessorgame.com/en-US/news/patch-notes/1.13.2_Patch_Notes) added kills and raised both Titan thresholds to 340. [1.15](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) replaced Earth Spirit with Gamma Gloop.
- The [path tests](../test/crests.test.js) check coverage, quest thresholds against [the effect catalogue](modifiers.json), order, direct selection and filtering.

## Simulated activations

The [simulation](../crest-combat.js) includes combat effects for the 16 starter and middle crests and all 32 final choices in the [1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json). The [coverage list](../crest-coverage.js) records the effects and remaining gaps per ID. [Activation tests](../test/crest-combat.test.js) check the thresholds and [interaction tests](../test/crest-interactions.test.js) check follow-up events.

- [Combat events](../crest-events.js) restore health or mana from the corresponding basic hits, spells or damage. Warrior and Champion refresh healing equal to 8% physical power over ten seconds. Titan and Goliath use 1% maximum health over ten seconds. The two support paths assume three charges at entry and one new charge every 30 seconds. Gold, vision, unit kills and automatic evolution stay outside combat.
- Available crests activate on the first eligible turn. Low-health thresholds, aiming and waiting for an execute are simulation policies. Pacifier, Witchstalker and Obelisk consume their buff on a qualifying attack or damage event. Temporary deaths during revival grant no crest reward. Enter **Starting Ortus stacks** for takedowns during earlier activations. Each grants [3 physical power](https://www.predecessorgame.com/en-US/news/patch-notes/v1-11-patch-notes). The model uses five seconds for Ortus assists.
- Obelisk's Condemn has a [12-second cooldown](https://www.predecessorgame.com/en-US/news/patch-notes/V1-13-patchnotes). The next basic attack deals an extra 50 + 15% magical power + 6 per Soul in magical damage. If that target dies within [three seconds of the hit](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-7), its death grants one Soul, including when an ally finishes it. Soul Stealer gives 1 magical power per Soul. The [1.19.1 effects](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L42309-L42325) list no cap and do not enumerate eligible unit types.
- Enter **Starting Obelisk souls** under **Stacks & active effects** for any Souls already collected, including from farming. This defaults to zero. The [simulation](../test/obelisk.test.js) adds only Souls earned from marked heroes during that fight. These gains leave the saved count and Sevarog's own Souls unchanged.
- The model uses a 1,000-unit radius for nearby allies, 400 units for dashes, 350 for Exodus blast and knockback, 550 for Judgement, Nex and Saphir, 700 for Talons, and 900 for Tempest. These are geometry estimates. [Winter’s Fury](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes) reaches 800 units after 3s. The model assumes a constant expansion speed. Rift Walkers uses the [625-unit pull](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17.2). Abyssal Dart uses [2,350 range and 5,250 projectile speed](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-6-patchnotes). The simulation skips terrain and projectile blockers.
- Team crests check proximity. Sanctification grants tenacity while its shield holds. Expanding or persistent fields sample the positions of living heroes. Florescence uses the [110-unit initial bounce radius](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-6-patchnotes). Later contact uses an estimated 300 units. The simulation treats the bounce as a low-health retreat. Pygmy Dust currently targets enemies only.

### Resolving scaling and data differences

- [1.3.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-3-2-patch-notes) and [1.9](https://www.predecessorgame.com/en-US/news/patch-notes/v1-9-tempest-of-shadows-patch-notes) give Pacifier's scaling and threshold. [1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) identifies the power basis for Liberator and the health basis for Sanctification. The export lists 50 tenacity for Sanctification, whereas [1.7.3](https://www.predecessorgame.com/en-US/news/patch-notes/v1-7-3-patch-notes) lists 45. The simulation uses the export.
- [1.10](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes) specifies Exodus's scaling and the two damage types for Abyssal Dart. The export lists 90 base damage for Exodus, down from 100 at introduction. [1.11.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-11-2-patch-notes) changed Gravitum to true damage. [1.12.6](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-6-patchnotes) covers Abyssal Dart and Eviscerator. [1.15](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) specifies Gamma Gloop's scaling and Eviscerator's omnivamp.
- [0.18](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18), [0.19](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-19), [1.7](https://www.predecessorgame.com/en-US/news/patch-notes/v1-7-patch-notes) and [1.18](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) distinguish Judgement's damage, healing and missing-health terms. [1.1](https://www.predecessorgame.com/en-US/news/patch-notes/patch-v1-1) identifies Saphir's scaling as bonus health.
- [1.18.2](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2) confirms a percentage for the Soulbearer magical power coefficient even though the export drops its percent sign. The [older Nex](https://predecessor.pro/items/nex) and [Silentium](https://predecessor.pro/items) descriptions support the bonus physical power interpretation. Their values and cooldowns come from the newer export.
