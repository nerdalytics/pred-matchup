# Eternals and minor blessings

[blessings.json](blessings.json) covers the standard balance values through [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1). Each key in `eternals` matches an ID in [eternals.json](eternals.json). The 16 Eternals have 96 minor blessings in total.

## What a player can choose

1. Pick one Eternal in draft. Its major blessing comes with it. The group does not restrict hero or role.
2. Choose one of three minor blessings in each of that Eternal’s two rows. That gives nine pairs per Eternal, or 144 combinations across the roster. Changing Eternals clears both choices in the build editor.
3. Pick one of the hero’s own [augments](augments.json) separately.

[Omeda 1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) describes these as individual choices that apply from match start. The game remembers choices per hero and role. Accounts below level 10 receive presets. [1.16](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) added four Eternals to the original twelve. The [Eternals wiki](https://predecessor.wiki.gg/wiki/Eternals) also lists all sixteen at account level 10. The rules describe no team-wide limit, so the build editor tracks each player independently. An unknown choice can stay blank.

## Reading the numbers

Each entry’s `text` summarizes the effect and `url` opens a relevant official note. Follow `versions` through the top-level `sources` map for previous values and changes. The [wiki](https://predecessor.wiki.gg/wiki/Eternals) supplies the group names, which matter for [Ikra’s Herald](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15). [PredBuilds](https://www.predbuilds.com/eternals) provides a cross-check for the major effects. For balance values, newer official changes take precedence.

Only the bonus components in `rules` have a direct calculation in the data. A description may also explain an on-hit effect, cooldown, shield, heal, damage bonus or condition. The [draft choice logic](../loadout.js) reads stack counts from the player, with labels in `stacks`. Timed buffs marked `conditional` apply only when enabled. A zero stack count represents no observed contribution. Enter the actual number of Lotus rolls by result, the number of qualifying Krix attacks or the count of full 300-gold increments for Glacier. A basic attack on a target still on Krix cooldown does not count.

| Effect | How to read the calculation |
| --- | --- |
| Krix | A qualifying hit adds 5 max health for melee or 2 for ranged. Bulk adds 3% plus 0.2 percentage points per level. At level 10 this is 5%. Cannibalism grants 25 health per takedown. See [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) and [1.17.2](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17.2). |
| Idrisil | Both armor multipliers are 1.15 only while the effect is ready and health exceeds 30%. When the shield consumes the bonus, switch readiness off until the cooldown ends. See [1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14). |
| Demiurge | Multiply listed item stats by 1.10. Crests and passive bonuses are excluded. The separate 10% item damage increase applies to item effects. Bio-Mechanical Fusion uses whole groups of 8 magical power. Cursed Corrupted consumes crit chance to grant 0.8 haste per percentage point. See [1.14 and its hotfix](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) and [1.15](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15). |
| Satariel | For `n` Fearless stacks, the health multiplier is `0.94 − 0.065n` for melee or `0.94 − 0.075n` for ranged. Physical power, magical power and attack speed use `1.04 + 0.04n`. Clear stacks on death. Risen requires at least three. See [1.16.4](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16.4) and [1.17](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). |
| Nihil | Each completed 3s of Doom contributes 1 physical power, 2 magical power and 1 of each armor, scaled by `1 + 0.175 × (levels gained + takedowns)`. Count levels gained from level 1. [1.16](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) explicitly counts two level gains at level 3. [1.18.2](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2) sets the standard bonus at 17.5%. |
| Vesh | Lich’s four additive grants reach 4%, 6%, 9% and 12% magical lifesteal at levels 1, 6, 11 and 16. The Tenth Seal gives 20 ultimate haste from level 10. See [1.18](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) and [1.18.2](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2). |

## Limits and assumptions

- The model applies unqualified per-level bonuses from level 1. The notes do not give a universal rounding convention. For Construct, it interprets the [1.14.4 rework](https://www.predecessorgame.com/en-US/news/patch-notes/v1.14.4_Patch_Notes) as granting both health and haste per level. [1.18](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) lowered haste to 0.75. [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) explicitly makes Patina’s shield start at 30 at level 1.
- [1.14.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1.14.4_Patch_Notes) swapped Leech with The Maw and Construct with Bloatware. [1.16](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) replaced Cauterize with Mechadrive. [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) replaced Serration, Regenerative Tissue and Predator with Brace, Bulk and Thick Hide respectively.
- Incoming heals, target-dependent armor theft, probabilistic outcomes and extra damage triggers need combat context. A description alone does not grant a permanent stat. For Diamond Tip, the patch describes a percentage increase to penetration, so the model does not count it as flat penetration.
- The data uses standard match values. [1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14), [1.14.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1.14.4_Patch_Notes) and [1.16](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) include separate adjustments for ARAM, Nitro and Brawl.
