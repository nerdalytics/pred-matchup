# Crests in the shop and in fights

The [eight paths](crest-paths.json) cover the 48 crest entries in [items.json](items.json). Tap any stage to record the crest on a scoreboard. A selection replaces the current crest in the same slot. Earlier stages grant no additional stats once the crest evolves.

The crest picker keeps the equipped path first. Searching for “Sharpshooter” shows the whole Marksman family. Searching for “Liberator” narrows it to that upgrade. **Effects & stat changes** compares each matching entry with the equipped crest.

## Evolution

Complete the quest once for the middle crest. Repeat it with the middle crest, then return to base and pick one of four final crests. The picker records observed choices. It does not track minions, earned gold, quest progress or shop visits.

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

The [crest model](../crest-combat.js) includes selected effects from 28 final crests. [Tests](../test/crest-combat.test.js) cover activation conditions and exact values. Cooldowns use the [1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json), including the current forms of [Exodus](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17.2) and [Gravitum](https://www.predecessorgame.com/en-US/news/patch-notes/V1-13-patchnotes). The table lists pre-mitigation amounts.

The model uses a fixed activation strategy. Unless specified, an available crest fires on the first eligible combat turn. Health thresholds below are simulation choices. Disables and damage debuffs can trigger cleanses on the wearer. A team effect assumes allies are in range. Damage focuses on the current opponent. Projectile and enhanced-hit effects assume contact on activation. Crest movement, terrain collisions, kills, permanent rewards and follow-up recasts are outside these estimates.

| Crest | Modeled effect and limits |
| --- | --- |
| Pacifier | 30 + 25% bonus physical power as physical damage. Wait up to 3 seconds for a target below 20% health to deal 2.5× damage. The empowered hit resolves immediately. |
| Liberator | Cleanse when impaired or at 50% health. Shield for 80 + 100% bonus physical power for 2.5 seconds. |
| Eviscerator | For 6 seconds, gain 20% attack speed and 8% omnivamp. Each basic hit adds 10% total physical power, modeled as physical damage. |
| Exodus | Assume the grenade hits terrain. Deal 90 + 80% bonus physical power as magic damage, stun for 0.1 seconds and increase the caster's follow-up damage by 20% for 1 second. |
| Nex | Deal 100% bonus physical power as physical damage. Stored damage from Sow is omitted. |
| Ortus | Increase physical power by 10% for 7 seconds. |
| Witchstalker | Cleanse when impaired or at 50% health. Immediately hit for 4% of target maximum health as true damage and heal for the same amount, doubled on a cleanse. |
| Abyssal Dart | Both hits land together. The mark deals 10 true damage and the arrival deals 80 + 20% bonus physical power as physical damage. |
| Brutallax | When impaired, cleanse and gain 100 tenacity for 4 seconds. Basic hits do not extend the duration in this model. |
| Iceskorn Talons | Grant 12% physical power to the team for 3 seconds. No repeat applications from staying on the ice. |
| Judgement | At 80% health, deal 70 + 40% total physical power as magic damage. Heal for 30% bonus physical power + 8% missing health from one hero. Cooldown interpolates from 24 to 10 seconds over levels 1–18. |
| Gravitum | Deal 80 + 20% bonus physical power as true damage. Ground for 2 seconds. |
| Epoch | Enter stasis for 2.5 seconds at 25% health. |
| Soulbearer | At 80% health, gain a shield of 80 + 30% magical power + 5% maximum mana and 20% magical lifesteal for 8 seconds. |
| Time-Flux Band | Reset basic ability cooldowns after 4 seconds. Mana recovery is omitted. |
| Voidgazer | Deal 100 + 35% magical power as magic damage and increase the caster's follow-up damage by 15% for 3 seconds. |
| Obelisk | Immediately apply the enhanced hit for 50 + 15% magical power as magic damage. Soul stacks are omitted. |
| Tempest | One pulse per second for 7 seconds, each dealing 15 + 15% magical power as magic damage, with 35% healing from damage dealt. Extra bolts are omitted. |
| Winter's Fury | Deal 100 + 20% magical power as magic damage and increase magic damage taken by 10% for 3 seconds. The zone hits immediately. |
| Nyr Warboots | At 80% health, restore 3% maximum health per second for 5 seconds. |
| Razorback | Gain 20% of both armors and reflect 15% of incoming pre-mitigation damage for 5 seconds. |
| Saphir's Mantle | Deal 60 + 1.25% bonus health as true damage. Temporary growth is omitted. |
| Gamma Gloop | Deal 80 + 3% bonus health as magic damage and ground for 1.5 seconds. The impact occurs immediately. |
| Reclamation | Cleanse the team when the wearer is impaired. |
| Silentium | Silence for 0.75 seconds and deal 50 + 20% magical power + 20% bonus physical power as magic damage. |
| Tranquility | At 80% health, heal the team for 150 + 70% magical power and reduce damage taken by 10% for 2 seconds. |
| Pygmy Dust | Use the enemy version to reduce the target's damage by 30% for 3.5 seconds. |
| Sanctification | At 80% health, shield the team for 150 + 8% of the wearer's maximum health for 3 seconds. Model 50 tenacity over this window. |

Typhoon's stacking attack speed and dash, Leafsong's speed and slow immunity, Rift Walkers' pull and Florescence's jump pad are outside the active model. The same applies to vision and gold effects. The normal stat builder still applies the listed stats of these crests.

### Resolving scaling and data differences

- [1.3.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-3-2-patch-notes) and [1.9](https://www.predecessorgame.com/en-US/news/patch-notes/v1-9-tempest-of-shadows-patch-notes) give Pacifier's scaling and threshold. [1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) identifies the power basis for Liberator and the health basis for Sanctification. The export lists 50 tenacity for Sanctification, whereas [1.7.3](https://www.predecessorgame.com/en-US/news/patch-notes/v1-7-3-patch-notes) lists 45. The simulation uses the export.
- [1.10](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes) specifies Exodus's scaling and the two damage types for Abyssal Dart. The export lists 90 base damage for Exodus, down from 100 at introduction. [1.11.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-11-2-patch-notes) changed Gravitum to true damage. [1.12.6](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-6-patchnotes) covers Abyssal Dart and Eviscerator. [1.15](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) specifies Gamma Gloop's scaling and Eviscerator's omnivamp.
- [0.18](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18), [0.19](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-19), [1.7](https://www.predecessorgame.com/en-US/news/patch-notes/v1-7-patch-notes) and [1.18](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) distinguish Judgement's damage, healing and missing-health terms. [1.1](https://www.predecessorgame.com/en-US/news/patch-notes/patch-v1-1) identifies Saphir's scaling as bonus health.
- [1.18.2](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2) confirms a percentage for the Soulbearer magical power coefficient even though the export drops its percent sign. The [older Nex](https://predecessor.pro/items/nex) and [Silentium](https://predecessor.pro/items) descriptions support the bonus physical power interpretation. Their values and cooldowns come from the newer export.
