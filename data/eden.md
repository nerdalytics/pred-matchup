# Eden’s combat stances

Select **Auto**, **Ranged** or **Melee** under **Combat stance**. Auto starts ranged and can switch once Eden has learned Zero Shift. Ranged and Melee hold that form for the fight. A manual rank of zero prevents the simulator from learning the skill. The [saved match](../share.js) keeps the choice, including an explicit Ranged lock. The static build preview uses the opening stance.

## What Auto tries to do

1. Use Tachyon Lance, then Sidewind if in reach. At full Heat, stay ranged to spend it if possible.
2. Switch for an available Axiom Strike against a nearby enemy, or close the gap with a ready Talon Drive. A root or ground effect prevents the dash. Eden avoids diving beyond melee reach while protecting allies or below 30% health.
3. Use ready melee attacks and abilities in reach. If the enemy gets away and Eden cannot dash, return to ranged attacks. Up close, Eden can stay melee below half health to recover while waiting for Tachyon Lance.

These are [simulation decisions](../eden.js). The health thresholds, the 900-unit Sidewind check and the 375-unit claw reach are estimates. [Patch 1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) gives Nova Repeater 1,350 units of range and Talon Drive 1,300. Talon Drive locks on to the chosen enemy without an aim roll. A spell ward can block the dash and its damage. Sidewind’s Railshot resolves as one direct hit. The simulator omits its airborne movement, next-shot timing and splash.

## What carries over

Each switch takes a [cast action](../fight.js). Crowd control, silences, channels and the simulator’s 0.75-second cast spacing can delay it. The [1.19.1 hero export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L11061-L11177) gives Zero Shift a 0.3-second base cooldown. Mechadrive can shorten the remaining cooldown, but the normal cast spacing is already longer.

Eden keeps her health, Heat, buffs and item progress. The two forms share ranks, Zero Shift and Limit Break. The simulator tracks separate deadlines for the other abilities. [Patch 1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) gives each a distinct cooldown. [Limit Break Echo](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-2-patch-notes) resets only the active stance’s basic skills.

| Skill | Ranged cooldown by rank, seconds | Melee cooldown by rank, seconds |
| --- | --- | --- |
| Primary | Tachyon Lance 14 / 11.75 / 9.5 / 7.25 / 5 | Axiom Strike 16 / 14 / 12 / 10 / 8 |
| Alternate | Sidewind 24 / 23 / 22 / 21 / 20 | Talon Drive 18 / 17 / 16 / 15 / 14 |

Ranged gains 5 / 12 / 19 / 26 / 33 physical power. Melee gains 30 movement speed and heals for 6 / 10 / 14 / 18 / 22% of damage to heroes. Entering melee starts the four-light, one-heavy chain. Nova Repeater fires eight rounds per second. The [nominal melee timer](bat.md) of one second per strike is an estimate.

The simulation applies [12% of scalable on-hit effects](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) per Nova Repeater round. [Patch 1.13.2](https://www.predecessorgame.com/en-US/news/patch-notes/1.13.2_Patch_Notes) changed the round’s physical power scaling to 11% and did not list an on-hit change. For Plasma Claws the [community wiki](https://predecessor.wiki.gg/wiki/Eden) gives 32% on light strikes and 95% on heavy strikes. These are uncertain. The [launch values](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes) were 40% and 110%. Subsequent patch notes describe changes to the damage but do not confirm the new melee on-hit modifiers.

## Limit Break

[Limit Break starts at rank one](skill-orders.md#limits-and-overrides), consumes 300 Heat and uses the form active at cast time. The simulator groups the four ranged beams, counts one melee strike and a finisher, and reserves one second or 2.4 seconds respectively. The model omits the changing position, individual hit timing and later strikes of the melee ultimate.

Heat starts at zero. Each damaging hit below earns its base value increased by 12.5%, 30%, 47.5% or 65% according to Limit Break’s rank. Zero Shift itself, item effects and Limit Break grant no Heat.

| Attack | Base Heat per damaging hit |
| --- | --- |
| Tachyon Lance, Talon Drive, Sidewind | [20](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16.4) |
| Axiom Strike | [6](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16.4) for each of four spins and the finisher. The model groups the spins against the chosen enemy within an estimated 550 units. Only the lightning finisher checks aim. A miss still allows the spins to deal damage and generate Heat. |
| Plasma Claws | [10](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-2-patch-notes) |
| Nova Repeater | Unknown. The model estimates one Heat per point of health damage from the round, so attack damage and armor can distort the time to Limit Break. |

[Heat starts to decay after 3.5 seconds](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes) without damage. The model estimates a loss of 30 per second.

See the [stance tests](../test/zero-shift.test.js) and [rank and Heat tests](../test/eden.test.js).
