# Hero statistics

[hero-stats.json](hero-stats.json) uses the IDs in [heroes.json](heroes.json). Each entry contains level-one `base` values, nominal `growth` per level and a `url` for the individual [Crimson Legion](https://crimsonlegion.app/knowledge/heroes/murdock) table. This snapshot targets patch 1.19.1.

## Sources and precedence

- [Omeda 1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) supplies Faith’s initial stats, changes to health and physical power across the roster, and Aurora’s adjustments. [Omeda 1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) takes precedence for subsequent changes, including Faith’s 135 attack speed, 1.45 attack speed growth and 125 health growth.
- The official values replace conflicting Crimson Legion entries for Boris, Howitzer, Kaelen, Kallari, Maco, Riktor, Terra and Yin. For example, 1.19 sets Howitzer’s health to 670 and growth to 120. Patch 1.19.1 raises that growth to 122. For Riktor, 1.19 lists 120 health growth while [Crimson Legion](https://crimsonlegion.app/knowledge/heroes/riktor) lists 126.
- The [BAT reference](bat.md) documents the source for each hero’s base attack timer and corrects Grux to 1.10 seconds using [patch 1.11.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-11-2-patch-notes).
- For remaining stats, use the level-one value and health growth from each linked table. Estimate other growth rates from the displayed level-one and level-18 values with `(end - start) / 17`, rounded to two decimals. These endpoints are rounded by the source, so displayed stats may differ slightly from the game.

## Levels and units

[Omeda 1.9](https://www.predecessorgame.com/en-US/news/patch-notes/v1-9-tempest-of-shadows-patch-notes) specifies growth ranging from 70% to 130%. Interpolate linearly across the 17 level increases. For levels 1 through 18, set `n = level - 1` and calculate each stat with

```js
base + (growth ?? 0) * n * (0.7 + 0.3 * (n - 1) / 16)
```

[Murdock’s basic attack table](https://pred.gg/heroes/murdock/hero) provides a cross-check. Physical power starts at 57 with growth 4, reaching 59.8 at level 2, 87.6 at level 10 and 125 at level 18. Retain full precision during calculations and round for display.

Regeneration is per second. Attack speed and cleave use percentage points, so 120 means 120%. Basic attack time is in seconds and attack range in game units. Treat a missing base value as unavailable. The table excludes bonuses from purchases, passive effects, stacks, augments and temporary buffs.

## Limitations

- [Eden](https://pred.gg/heroes/eden/hero) has no mana or mana regeneration values. Akeron, Khaimera and Scarlett have explicit zeros.
- Attack range is omitted for [Adele](https://crimsonlegion.app/knowledge/heroes/adele) and [Shinbi](https://crimsonlegion.app/knowledge/heroes/shinbi). Their tables list 1,300 units for melee attacks, conflicting with 250 and 300 in the [community wiki data](https://predecessor.wiki.gg/wiki/Module%3AHeroes/data). The [1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L34977-L34980) also reports 1,300 for Shinbi despite describing [Kiba](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L35314-L35320) as melee. [Line Tempo](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) has a separate travel distance of 1,650 units. Its description does not identify the origin of the 1,300 value.
- Only base attack range and base attack time are stored. No growth is inferred from anomalous endpoints such as [Murdock’s 27,000 range](https://crimsonlegion.app/knowledge/heroes/murdock) or [Revenant’s 16.182-second attack time](https://crimsonlegion.app/knowledge/heroes/revenant). The [stat calculator](../stats.js) applies Revenant’s published timer reduction per level and special firing rates for Legion and Eden. The displayed rate excludes reload time. The [movement reference](movement.md) separates distance, velocity, gravity and jump bonuses.
