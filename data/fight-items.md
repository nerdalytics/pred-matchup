# Mutilator and Infernum in a fight

The [combat simulator](../combat-effects.js) calls [item triggers](../fight-items.js) after a successful basic attack or a damaging ability. Each target gets one trigger per cast, even when the simulator groups multiple hits. Item damage goes through physical armor, shields and omnivamp. It cannot trigger another item hit. [Demiurge](blessings.json) increases item damage by 10%.

## Mutilator

Mutilate deals 1% of the target’s maximum health as physical damage on a basic attack. Devour applies [3.5 times that amount](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2) on an ability. The [20 damage cap](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) applies only to minions and monsters. See effects 86477 and 86478 in the [1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json).

## Infernum

The fourth Kindling stack ignites the target for two seconds. [Burning targets cannot gain stacks](https://www.predecessorgame.com/en-US/news/patch-notes/patch-v1-0). The simulator tracks each attacker’s stacks separately on each target and assumes each stack expires independently after 2.5 seconds. An ignition clears the target’s stacks. See effects 86451 and 86452 in the same export.

Cinder starts at [4% of maximum health](https://www.predecessorgame.com/en-US/news/patch-notes/v1.14.4_Patch_Notes). Every [100 bonus physical power](https://www.predecessorgame.com/en-US/news/patch-notes/patch-v1-0) adds 1.5 percentage points. Furnace increases this damage by [0.8%](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16.4) per point of [bonus physical armor](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-3). The simulator uses the attacker’s power and the target’s build armor at ignition. For example, 100 bonus power against 4,000 HP and 50 bonus physical armor gives 4,000 × 0.055 × 1.4 = 308 physical damage over the burn before mitigation.

## Mindrazor

[Technician](modifiers.json) already converts 2% of maximum mana to physical power in the build. Razor Cleave remains a flagged omission. The [published description](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-technical-details) gives a damage falloff but no splash radius.
