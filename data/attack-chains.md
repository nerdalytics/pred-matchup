# Attacks, marks and takedowns

The [combat model](../combat-effects.js) uses the [1.19.1 community export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json) for the ability descriptions below. The [formulas](scaling.json) also use the [patch history](patch-history.json). The [tests](../test/attack-chains.test.js) check range, timing, damage and resets.

## Murdock

Abilities 73267–73272. Five landed basics charge the next shot. **Shots Fired** adds 400 range and [40/48/56/64% of physical power](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). Justice’s Reach adds 250 more range. The [pierce model](../attack-chains.js) hits other enemies within 100 units of the aim line, without repeating item effects.

**Hot Pursuit** gives four seconds of attack speed and a 25% movement bonus that decays to zero. A takedown resets the cooldown. Reactivation during the buff refreshes the duration and adds a stack, up to five. [Buckshot and Static Trap](combat.md) use distance and position. Knockback, extra trap charges and collateral sniper hits remain outside the model.

## Skylar

Abilities 73081–73086. The [beam](../skylar.js) replaces basic damage for five seconds and refreshes on takedowns. It fires ten times per second while in contact and rolls accuracy per shot. Missed opportunities during casts and disables are lost. The model omits critical strikes during the beam.

- The export separates [active beam damage](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-4-patchnotes) of 1/2.5/4/5.5/7 per hit from the 5/9/13/17/21 on-hit bonus for ordinary attacks. The [1.19 notes](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) call the latter Hypercharge damage without distinguishing the two.
- [Patch 1.18](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) gives 25% bonus armor penetration and 0.75% ramp per landed hit, up to 30. A one-second gap drops the stacks. The simulation uses the [1.15.3 on-hit modifier](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) of 14%. The export menu says 10%.
- **Plasma Grenade** attaches first and explodes 0.75 seconds later. The explosion checks nearby enemies again. **Air Assault** adds 100 range and fires missiles on damage. During Hypercharge the model assumes a half-second missile interval divided by one plus bonus attack speed as a fraction. The exact interval is unknown.
- **Atomiser** uses missing health at impact. Atomised Artillery resolves three aim rolls immediately. **Dissonance** triggers on Skylar's own kill, dealing triple unit explosion damage after 0.75 seconds. Assumed radii are 350 for the grenade and 450 for Atomiser and Dissonance. The model skips posthumous blasts, minions, vertical aiming, grenade bounces and the ultimate windup.

## GRIM.exe

Abilities 73165–73170. **Pulsefire** converts basic attacks to magical damage. Another hit on the same target within four seconds consumes the mark for true damage. The model uses an [eight-second cooldown](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) per target. Reboot.exe refunds 25% of remaining basic ability cooldowns on a burst.

**Assault Mode** costs 30 mana per landed attack, reaches 1,650 units and adds [critical-capable bonus damage](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3). The model assumes a 360-unit cleave radius without extra marks. Below 30 mana it switches to Sentry. Each landed Sentry attack restores eight mana and adds one of up to four [attack speed stacks](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-4-patchnotes) that expire individually after three seconds.

**Energy Shield** lasts 1.5 seconds. The first enemy ability to connect consumes it, including any later pulses of that cast against GRIM.exe. A miss or basic attack leaves the shield active. The model takes 15/20/25/30/35% missing mana recovery from ability 73166. The wiki lists five points more. System Restore adds a heal and decaying movement speed. Shield timing uses the ordinary spell rotation. Displacement, GTFO interception and Instant Reload remain unmodeled.

## Shared triggers

- For Hot Pursuit, Hypercharge and Morigesh's Ritual of Death, the simulation credits kills and damage assists from living heroes in the past five seconds. This window is an estimate. It excludes healing-only assists and earlier scoreboard kills.
- The [blessing tests](../test/thick-hide.test.js) cover Thick Hide (23182), Vermis (22972) and Mechadrive (23222). One cast shares one pre-armor Thick Hide deduction for each target across hits. Each basic has its own deduction, including each beam shot. Vermis damage and Mechadrive cooldown refunds use the beam or Unleash on-hit modifier. Other on-hit effects remain partial.
- Vesh burns for 7% plus 0.35 percentage points per match minute of each ability hit's damage over three seconds. Item triggers keep their own activation rules.
