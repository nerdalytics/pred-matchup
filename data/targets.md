# How opponent stats affect abilities

[Open Heroes](https://nerdalytics.github.io/pred-matchup/#heroes) after selecting both teams. The [target selector](../targets.js) recalculates the opposing roster with the same [stat calculator](../stats.js) used on each hero’s own card. A test build faces the enemy team. When viewing an enemy, the targets are your team.

- **Highest max HP** uses the opponent with the largest calculated maximum health. A tie goes to the first recorded slot. The target changes as levels, gear or draft choices change. Choose a hero by name to keep them selected while they remain on the opposing team.
- **Highest opposing stats** lists each maximum with its owner. A spell against one hero uses that hero’s own HP and defenses together. For example, a different hero’s higher armor has no effect on a hit against the highest-HP hero.
- **Compare at level 18** temporarily gives each opponent level 18 for base growth and level-dependent effects. Their own saved levels, ranks, items and counts stay unchanged. It assumes no purchases or future stacks.
- **Custom HP** is for a hypothetical recipient. It uses no defenses and is the fallback for HP-based formulas when no opposing hero is known. Current and missing health depend on the target health percentage in the scenario. For a heal based on a friendly recipient’s HP, enter their HP manually.

## Worked example

Select Wraith against Zarus. At level 1, Zarus has [690 HP](hero-stats.json). Choose Krix, Bulk, Cannibalism and The Ascended. Enter 12 completed minutes, no takedowns and no Krix hits. Buy [Stonewall](item-stats.json). The [augment](augments.md) grants 60 HP. The item grants 275. [Bulk](blessings.md) increases the total by 3.2%.

- Zarus has `(690 + 60 + 275) × 1.032 = 1,057.8` max HP.
- At rank one and zero magical power, Wraith’s mark adds `1,057.8 × 0.055 = 58.179` raw magical damage when triggered.
- Plasma Blade supplies 45 magical power, so the [mark ratio](scaling.md) rises to `5.5 + 1.5 × 45 ÷ 100 = 6.175%`. The mark now adds 65.32 raw magical damage. This is separate from the projectile.

## What contributes to maximum health

Start with [base growth](hero-stats.md), [crest and item stats](item-stats.md), [item passives](modifiers.md), [blessings](blessings.md) and [hero augments](augments.md). Add the recorded gains and temporary HP, then apply health multipliers. Calculate derived power and armor once from a common snapshot. This ordering is an estimate when sources do not specify how effects interact.

| Effect | Input and contribution |
| --- | --- |
| [Sevarog](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) | 2 HP per Soul. The estimate accumulates grants of 40, 80, 180 and 350 HP at [40, 80, 120 and 160 Souls](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-balance-patch-v0-7-2). That gives 970 extra HP at 160 Souls. [Historical examples](https://www.reddit.com/r/PredecessorGame/comments/1iy8u2g) support adding tiers, but the current cumulative total still needs in-game confirmation. [1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) raised the limit to 9,999 Souls. |
| [Rampage](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-6-patchnotes) | Enable Behemoth for temporary HP of 200, 450 or 700 by rank. |
| [Overlord](https://www.predecessorgame.com/en-US/news/patch-notes/v1-11-patch-notes) | Enter earned stacks. Count 1 HP per stack and 125 extra at 100 stacks. |
| [Forticus](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) | Each active Swell stack adds 0.5% of level-based health. |
| [Saphir’s Mantle](https://predecessor.wiki.gg/wiki/Saphir%27s_Mantle) | Enter the HP already earned from Atlas. The 10% temporary increase has a separate switch. |
| Other bonus HP | Enter only unmodeled, additive HP before multipliers. Shields and healing do not raise maximum health. |

## Damage and armor

[Effective armor](https://predecessor.wiki.gg/wiki/Physical_Armor) uses the relevant defense, percentage reductions and penetration, then flat penetration. [Omeda’s example](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) combines two percentage reductions by multiplying the fractions left. The secondary number on an ability uses `raw × 100 ÷ (100 + effective armor)`. True damage and [Murdock’s ultimate](examples.md) bypass armor.

- Steel’s [10% cross-armor conversions](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) use the pre-conversion bonuses of each type. His [shield](https://www.predecessorgame.com/en-US/news/patch-notes/v1-7-patch-notes) stays separate. Greystone uses [missing health](https://predecessor.wiki.gg/wiki/Greystone). Terra’s ultimate armor needs the learned or active switch. Narbash needs a nearby hero count. See [hero formulas](scaling.json).
- Enter [active item effects](modifiers.json) for Golem’s Gift, Mistmeadow Buckler, Transference, Vainglory, Unbroken Will, Citadel, Crystalline Cuirass and Razorback. Enter observed Corrode, Rust and Shredding Spells stacks, or activate Intimidation, Breach or a supported [augment debuff](augments.md#enemy-armor) for a specific matchup. These reductions affect the current hit. The recipient’s stat table keeps its own armor. Knell’s armor gain from other heroes is excluded.
- Permanent percentage penetration covers Caustica, Scalding Sceptre, Demolisher, The Perforator and Zealous Tomahawk. The app excludes Demolisher’s extra conditional penetration, negative effective armor, proximity auras from teammates, shields, non-armor reductions, overlapping damage boosts with uncertain stacking and effects without a verified formula. An armor estimate is not a prediction of final damage in combat.

[Tests](../test/targets.test.js) check recalculation, armor, sources of bonus HP and target selection. [Browser tests](../qa/layout.cjs) follow the example from draft to the ability card.
