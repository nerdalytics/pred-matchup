# Hero data

[heroes.json](heroes.json) lists the 57 heroes in [Omeda’s gallery](https://www.predecessorgame.com/en-US/heroes) as checked on 25 December 2026. Each `url` opens that hero’s official profile. The latest patch checked was [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1).

## Roles

The default roles come from the individual Omeda profiles. [Pred.gg](https://pred.gg/heroes) lists additional roles for the following heroes. We include these for suggestions, while leaving every other player’s assignment open.

| Additional role | Hero |
| --- | --- |
| Jungle | [Countess](https://pred.gg/heroes/countess), [Greystone](https://pred.gg/heroes/greystone), [Kaelen](https://pred.gg/heroes/kaelen), [Riktor](https://pred.gg/heroes/riktor), [Serath](https://pred.gg/heroes/serath), [Sevarog](https://pred.gg/heroes/sevarog), [Shinbi](https://pred.gg/heroes/shinbi), [Zarus](https://pred.gg/heroes/zarus) |
| Midlane | [Wraith](https://pred.gg/heroes/wraith) |
| Support | [Argus](https://pred.gg/heroes/argus), [Steel](https://pred.gg/heroes/steel) |

## How to read the tags

The build, tags and hint are editorial judgments about each kit. The build chooses a pool of compatible items. A magical assassin such as Countess uses the mage pool because her abilities scale with magical power. An opponent’s items give more information about their actual build.

- `physical` and `magical` flag important damage sources. They omit minor damage and do not estimate percentages.
- `heal` includes self-sustain. `allyHeal` means a hero can restore teammates’ health with their usual kit. An augment or a specific Eternal can change those abilities.
- `cc` includes silences and displacements as well as stuns and roots. `peel` means the hero can help stop an attack on an ally.
- `shred` flags pressure against durable targets, including armor reduction and damage tied to maximum health. `crit` can reflect a common build path before the scoreboard confirms an item.

## Sources and updates

Check new abilities and reworks against [Omeda’s patch notes](https://www.predecessorgame.com/en-US/news/patch-notes). The recent additions were [Ikra](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15), [Scarlett](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16), [Valmont](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17), [Kaelen](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) and [Faith](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19). Compare older ability interactions with the [wiki’s hero data](https://predecessor.wiki.gg/wiki/Module%3AHeroes/data) and check the latest balance changes before adjusting a tag.

## Portraits

Portraits are Omeda Studios artwork. Most `image` values link to [Pred.gg](https://pred.gg/heroes). Two use local 128 × 128 WebP files because their original MOBAStats links returned HTTP 403. The paths resolve relative to the site’s `index.html`.

| Hero | Local portrait | Original source | Alternate portraits |
| --- | --- | --- | --- |
| Iggy & Scorch | [iggy-scorch.webp](../assets/iggy-scorch.webp) | [MOBAStats](https://mobastats.com/api/hero-image/iggy-scorch?v=2026-08-14-r14) | [Pred.gg](https://pred.gg/assets/c49959a70fecd799_128.webp) · [StatZ](https://statz.gg/images/predecessor/hero-image-data/Iggy-&-Scorch.webp) |
| Yurei | [yurei.webp](../assets/yurei.webp) | [MOBAStats](https://mobastats.com/api/hero-image/yurei?v=2026-08-14-r14) | [Pred.gg](https://pred.gg/assets/560e3142d6c0cd39_128.webp) · [StatZ](https://statz.gg/images/predecessor/hero-image-data/Yurei.webp) |
