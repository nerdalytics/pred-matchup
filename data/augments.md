# Hero augments

Choose one augment for each known hero. Leave the choice blank when the scoreboard or draft does not identify it. Each selection affects that player’s build. An effect on an opponent, such as Boris’s armor reduction, applies when comparing the attacker to a target.

[augments.json](augments.json) contains three choices for each of the 57 heroes in [heroes.json](heroes.json). Of the 171 choices, 93 have at least one numeric build rule. The [fight registry](../fight-scope.js) tracks combat behavior separately. An augment without a build rule can still affect a fight, as [Court of Roses](hero-interactions.md#adele-and-court-of-roses) does. Movement effects are tracked in [Blink and movement](movement.md) and [ability travel](mobility.md).

## Reading the estimates

- **Permanent gains** use the recorded count for that hero. For [Zarus](https://crimsonlegion.app/knowledge/heroes/zarus), 12 completed minutes give 60 max health and 12 physical power with The Ascended. For [Faith](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19), enter completed groups of five Heavenly Shards.
- **Temporary gains** use the current stack count or active switch. [Grux](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) counts nearby heroes and camp leaders affected by Bloodlust, once per target. Multiple bleed stacks on the same enemy do not increase that count.
- **Damage and healing** are per event. [Skylar](https://crimsonlegion.app/knowledge/heroes/skylar) fires three blasts with Atomised Artillery. The estimate shows one blast. For [Dekker](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3), use the recipient’s health and missing-health percentage for Polarity Strike. Extra effects show what a trigger would produce. They do not predict hits or automatically add all possible hits to the cast.
- **Stacks and conditions** start at zero or off. For [Neon](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes), enter remaining RAM stacks after death. [Valmont](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17.2) needs kills. One hero kill contributes as much mana as ten minion kills. [Revenant](https://www.predecessorgame.com/en-US/news/patch-notes/v1-8-3-patch-notes) gets 4 of each power per recorded Nether Realm kill. The extra fraction of each victim’s stolen stats needs a separate history of those victims.

### Enemy armor

A temporary reduction changes the selected opponent’s [armor estimate](../targets.js). The roster retains the opponent’s original armor. Entries that damage a percentage of maximum health, such as [Gideon’s Event Horizon](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17), use that health as a damage input. They leave the target’s maximum health unchanged.

| Augment | Condition | Armor reduction |
| --- | --- | --- |
| [Aurora · Hypothermia](https://www.predecessorgame.com/en-US/news/patch-notes/1.13.2_Patch_Notes) | Boreal Sweep hit | Both by 15% for 3s |
| [Boris · Savage Shred](https://www.predecessorgame.com/en-US/news/patch-notes/V1-13-patchnotes) | Detection Protocol mark consumed | Physical by 35% for 5s |
| [Eden · Focal Lens](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) | Tachyon Lance hit | Physical by 25% for 4s, once |
| [Morigesh · Spirit Shred](https://www.predecessorgame.com/en-US/news/patch-notes/v1-7-3-patch-notes) | Basic attacks in the last 4s | Magical by 3.5% per stack, up to 5 |
| [Narbash · Percussive Tear](https://www.predecessorgame.com/en-US/news/patch-notes/v1-6-patch-notes) | Crash Bang Boom hits in the last 3s | Both by 2.5% per hit, up to 25% |

The [1.16 fixes](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) confirm the magical armor effect for Morigesh and Narbash. Multiple stacks of a single listed debuff add percentage points up to the stated limit. No duration is inferred from a draft pick.

## Sources and discrepancies

The [Crimson Legion roster](https://crimsonlegion.app/knowledge/heroes) provides the named choices and current community tooltips for 56 heroes. Faith’s choices come from [Omeda’s 1.19 release](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19). The summaries are paraphrased. Each entry links to a relevant tooltip or patch. The [patch archive](patch-history.md) and original notes supply additional details through [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1), including Wraith’s revised kill reward. These are estimates based on published sources. Some values still need confirmation in the game client.

| Effect | How the data handles conflicting sources |
| --- | --- |
| [Adele · Court of Roses](https://crimsonlegion.app/knowledge/heroes/adele) | The fight follows the tooltip’s nearest ally and 5s duration. [1.13](https://www.predecessorgame.com/en-US/news/patch-notes/V1-13-patchnotes) described allies within 2,000 units for 4.5s. The current ally range is unverified, so the model sets no cap. [1.15.3](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) confirms 20% damage reduction and [1.18.2](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2) confirms 75% vine damage from the ally. |
| [Grux · Lust For Blood](https://crimsonlegion.app/knowledge/heroes/grux) | Uses 5–13.5% from [1.13.2](https://www.predecessorgame.com/en-US/news/patch-notes/1.13.2_Patch_Notes). The community tooltip ends at 11.3%. |
| [Akeron · Roar of Torment](https://crimsonlegion.app/knowledge/heroes/akeron) | [1.15.3](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) calls 275% a damage modifier. The [fight](../hero-spells.js) interprets the tooltip’s +275% as 3.75× normal tick damage. Consume pushes and cannot bite. The base rows stay unchanged. |
| [Boris · Apex Hunter](https://crimsonlegion.app/knowledge/heroes/boris) | Uses the displayed 70% increase. [1.6.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-6-2-patch-notes) lists 80%. The [fight](../hero-spells.js) checks for health below 20% on each swipe unless the build forces the bonus on. |
| [Gadget · Eureka!](https://crimsonlegion.app/knowledge/heroes/gadget) | The [jump estimate](mobility.md) uses the 65% bonus from [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) at 500 FDA stacks. The tooltip shows 60%. The fight omits the level gain and vertical movement. |
| [Kallari · Deadly Finesse](https://crimsonlegion.app/knowledge/heroes/kallari) | When Crippling Dagger damages a hero, the [fight](../hero-events.js) restores 20 mana and refunds the tooltip’s 1.25s of cooldown. [1.12.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-4-patchnotes) lists 1.5s. The fight omits minion kills. |
| [Kira · Lenore](https://crimsonlegion.app/knowledge/heroes/kira) | [Shadow Glide](../hero-combos.js) refreshes Nevermore. The [raven](../hero-events.js) gains damage equal to 30% of total physical power. The model takes 30% from the tooltip and the scaling stat from [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes), which lists 20%. |
| [Shinbi · Crescendo](https://crimsonlegion.app/knowledge/heroes/shinbi) | Uses the 35% magical power ratio from [1.13.2](https://www.predecessorgame.com/en-US/news/patch-notes/1.13.2_Patch_Notes) and 25% bonus physical power from [1.14.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1.14.4_Patch_Notes). The community tooltip displays 30% for the second ratio. |
| [Steel · Heavy Metal](https://crimsonlegion.app/knowledge/heroes/steel) | Uses 8% of both total armors as displayed. [1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) names total armor, while [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) specifically names bonus physical armor. Check this estimate against a heavy punch or Shield Bash in practice mode. |

## Data conventions

The hero ID selects an array. A choice has `id`, `name`, `text`, `url`, optional `stackLabel` and optional `rules`. Choice IDs are stable slugs. Keep references local to the same hero.

- [Draft choice rules](../loadout.js) use `conditional` for a switch and `minLevel`, `minStacks` and `maxStacks` for thresholds. Flat gains per stack use `perStack`. A `multiplierPerStack` of 0.1 adds 10% of the starting value for each stack.
- [Stats](../stats.js) use `stat` with `flat`, `set`, `multiplier` or `from` and a decimal `ratio`. For example, 0.0035 times 1,000 bonus mana yields 3.5 percentage points of omnivamp. The [1.18 notes](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) specify that conversion.
- An ability `scope` can change damage, healing, damage type, cost or cooldown. The signed `costFlat` adjusts the base cost before the fight checks for sufficient mana. The preview uses the same adjustment. Rank lists run from rank one upward. An `extra` is a separate [calculation row](scaling.md). Its `terms` use percentage values, so 35 means 35% of the input. Its `source` is a patch version or URL. Hero level one uses the stated base, with `perLevel` for each later level.
- A `target` scope describes an opponent effect. The armor comparison uses only the relevant physical or magical armor multiplier. [Fight effects](hero-interactions.md) can change other fighters during a trial without rewriting their saved builds.
