# Hero changes by patch

The [Omeda archive](https://www.predecessorgame.com/en-US/news/patch-notes) documents changes to individual abilities and hero attributes. This extraction covers 80 versions through [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1). Each entry links to its source through the version index in its own file.

| File | Version range | Versions | Entries | Entries with both values |
| --- | --- | ---: | ---: | ---: |
| [patch-history.json](patch-history.json) | 1.12–1.19.1 | 19 | 4,155 | 3,620 |
| [history-legacy.json](history-legacy.json) | 0.2–1.11.2 | 61 | 5,453 | 5,291 |

[All published articles](archive.md) and [flagged discrepancies](continuity.md) have a separate audit. These files contain 9,608 curated hero records. The additional 139 records cover [0.2.2](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-hotfix-v0-2-2), [0.4.3](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-patch-v0-4-3), [0.4.4](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-hotfix-v-0-4-4), two early balance updates and Aurora’s launch. For rows with `source`, use that URL ahead of the version link. The 64 rows marked `confidence: community` cite Wiki.gg for 20 observations from 0.12.2 and 44 from 0.13.3. The [archive review](archive.md) closes two page markers for simulation purposes. The original source of each historical value stays visible.

Across both files, every one of the 57 [heroes](heroes.json) has at least one recorded number for each of the six [ability slots](abilities.md). A slot may have only a historical cooldown or an old launch value. The records alone cannot reconstruct every live coefficient. See [hero stats](hero-stats.md) and [the Murdock and Grux calculations](examples.md) for the assumptions behind the item preview.

Search for **BAT**, **Basic Attack Timer**, **Basic Attack Time** or **Base Attack Time** to find the same timer changes. The history preserves Omeda’s wording. For current values, the [timer reference](bat.md) combines the last explicit change with launch tables or a cited baseline. [Blink and jumping](movement.md) include shared changes that apply across the roster. [Ability travel](mobility.md) distinguishes targeting range, dash distance and movement time.

## Reading the data

- `heroes[id]` lists changes in descending version order. `patches[entry.version].url` opens the source. The date comes from the article heading or dated hotfix section and may differ from the live deployment. [1.14.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) has no separate date in the parent article, so its date is `null`.
- `slot` follows the app's bindings when a skill can be matched by name. Otherwise it follows the source slot. `general` covers hero attributes and shared properties. An older version of the ability may have had a different name or effect.
- `stat` names the affected quantity. A bare “Scaling” leaves its input unspecified. A percentage can refer to bonus power, total power, the caster's health, the target's health or another quantity. Check the source before assigning a formula.
- `before` and `after` preserve rank lists, units and qualifiers as strings. A null `before` indicates a launch observation, a newly described effect or an unavailable previous value. It does not imply zero. “Removed” means the source explicitly removed the effect.

The extraction focuses on numerical hero balance changes and selected values from launch descriptions. It excludes most qualitative changes, bug fixes, mode-specific adjustments, item changes and alternate augments. Some articles combine several changes on one line. Those changes are split into individual records where the quantities are clear. A missing row does not establish that an ability stayed the same.

## Why the history cannot simply be replayed

- [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) gives two damage progressions for Akeron's Crushing Maw from the same starting values. Both appear in the data marked as conflicting.
- [1.15.3](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) sets Murdock's rank-five Buckshot damage to 170. [1.17](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17) starts at 160 and changes it to 180.
- [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) lists Faith's attack speed growth as 1.4. [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) starts at 1.6 and changes it to 1.45.

## Percentage rules

| Mechanic | Interpretation | Source |
| --- | --- | --- |
| Percent armor shred | With 30% and 20% shred, the remaining armor fraction is 0.70 × 0.80 = 0.56. The combined shred is 44%. Percent penetration also stacks multiplicatively. | [Omeda 1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) |
| Tenacity | Rating follows the haste curve. 25 rating yields 25 ÷ (100 + 25) = 20% crowd control reduction. The former 60% cap was removed. | [Omeda 1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14), [ability haste](https://predecessor.wiki.gg/wiki/Ability_Haste) |
| Ultimate haste | With 10 ability haste and 15 ultimate haste, use 25 for the ultimate and 10 for ordinary abilities. The cooldown multiplier is 100 ÷ (100 + applicable haste). | [Omeda 1.3](https://www.predecessorgame.com/en-US/news/patch-notes/v1-3-patch-notes), [ability haste](https://predecessor.wiki.gg/wiki/Ability_Haste) |
| Critical chance | Omeda describes a dynamic system and withholds the exact probability calculation. A displayed chance alone cannot predict the next hit. | [Omeda 1.15](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) |
