# How two heroes use the same item

These examples target [patch 1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1). They describe raw effects before mitigation, healing limits, item triggers and augments. Total physical power includes the hero’s level-based power. Bonus physical power excludes it. Read slash-separated values by ability rank unless a hero level is specified.

## Murdock

**100 magical power adds 120 magical damage to Static Trap and 100 physical damage to Long Arm of the Law.** The stat that increases a hit and the damage type of that hit are separate.

| Slot | Calculation | Base cooldown in seconds |
| --- | --- | --- |
| Primary · Static Trap | 40/80/120/160/200 + 100% total physical power + 120% magical power. Deals magical damage. | 24/20/16/12/8 |
| Secondary · Hot Pursuit | 35% decaying move speed and 15/20/25/30/35% attack speed. Takedowns reset it. | 22/20/18/16/14 |
| Alternative · Buckshot | 60/90/120/150/180 + 100/120/140/160/180% total physical power. Distance can cut the physical damage by up to half. | 15/13.5/12/10.5/9 |
| Ultimate · Long Arm of the Law | 280/430/580 + 120% bonus physical power + 100% magical power. Physical damage ignores physical armor. | 145/120/95 |
| Basic · The Enforcer | Level-based physical power + 90% bonus physical power | — |
| Passive · Shots Fired | Every sixth successful attack adds 40/48/56/64% total physical power at hero levels 1/6/11/16. | — |

[Plasma Blade](item-stats.json) supplies 35 physical and 45 magical power. A trap gains 35 + 54 = **89** raw damage. The ultimate gains 42 + 45 = **87**. [Martial Law](https://pred.gg/heroes/murdock/hero) increases ultimate damage by 15%, raising the same gain to 100.05 before rounding. Justice’s Reach instead adds piercing and 250 range to Shots Fired. Sting Operation adds two trap charges and increases trap size by 20%.

The [wiki](https://predecessor.wiki.gg/wiki/Murdock) places a 100% magical ratio on Shots Fired and omits that ratio from the ultimate. [Omeda 1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) explicitly assigned it to the ultimate. The passive’s extra magical ratio remains unverified. For Buckshot, [1.12.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-4-patchnotes) reports twice the old coefficients printed in 1.12. The table uses the newer stated coefficients and [1.17](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17) base damage. See [1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes), [1.11](https://www.predecessorgame.com/en-US/news/patch-notes/v1-11-patch-notes), [1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) and [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) for triggers, cooldowns and basic attack changes.

## Grux

**Double Pain heals Grux for 2% of his maximum health plus 4/6.5/9/11.5/14% of his missing health per enemy hero or camp leader hit.** It applies on-hit effects twice. Count one heal per eligible target.

At rank five, Grux with 2,000 maximum HP and 1,000 HP missing would heal for 40 + 140 = **180** from one target. Adding 100 maximum HP while keeping 1,000 missing raises this to **182**. Comparing both builds at 50% health raises it to **189** instead. The extra 50 missing HP accounts for the difference.

| Slot | Calculation | Base cooldown in seconds |
| --- | --- | --- |
| Primary · Smash 'n Grab | 60/85/110/135/160 + 100% bonus physical power, physical damage | 25/23.5/22/20.5/19 |
| Secondary · Stampede | 85/130/175/220/265 + 120% bonus physical power, physical damage | 22/21/20/19/18 |
| Alternative · Double Pain | 115/127.5/140/152.5/165% total physical power, physical damage, plus the separate heal above | 10.5/9.5/8.5/7.5/6.5 |
| Ultimate · Warlord’s Challenge | [30/60/90% attack speed](https://www.predecessorgame.com/en-US/news/patch-notes/v1-8-3-patch-notes). The [wiki](https://predecessor.wiki.gg/wiki/Grux) still shows the earlier 40/70/100%. Steals 3/4/5 + 1.5% magical power as physical power per hit against heroes. | 130/110/90 |
| Basic · The Chieftains Warclubs | Level-based physical power + 85% bonus physical power | — |
| Passive · Bloodlust | Each bleed stack deals 8 at level one, +1 per additional level, +30% bonus physical power and +20% magical power over five seconds. Up to six stacks. | — |

[Red Mist](https://crimsonlegion.app/knowledge/heroes/grux) adds 10% total attack speed per nearby bleeding hero or camp leader within 1,800 units. Chieftain’s Blink shortens Blink cooldown by 35%. [Lust For Blood](https://www.predecessorgame.com/en-US/news/patch-notes/1.13.2_Patch_Notes) heals from damage against fully stacked targets. Omeda lists 5–13.5% across levels, while Crimson Legion lists 5–11.3%. Check the client before applying this augment.

The healing calculation combines [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes), [1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) and [1.14.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1.14.4_Patch_Notes). Compare the [rank-five build example](https://crimsonlegion.app/builds/8e92d5df-798b-4c76-b2bb-a7b0bdd3e431). [1.12.6](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-6-patchnotes) adjusted bleed damage, [1.15.3](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) changed Double Pain and [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) replaced both 1.19 primary and secondary damage formulas.
