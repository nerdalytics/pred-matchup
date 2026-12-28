# Steel’s engage and cover

[Steel’s combat rules](../steel.js) choose among ready abilities using target distance, positioning and remaining crowd control. [The fight loop](../fight.js) still checks mana, cooldowns, movement restrictions, targets and aim each tick.

## Closing the gap

- Bull Rush moves along a fixed line. It can strike several enemies and push them ahead of Steel. Shield Bash follows against the same target when possible. Enemies behind Steel avoid the Bash.
- Shield Slam can open from further away. Steel aims at a fixed landing point, so an enemy who escapes the area before impact avoids the stun. With Bull Rush available, Protect aims between the target and a vulnerable ally to push the attacker away. Pressure aims beyond the target to push them toward a teammate.
- [Patch 1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) gives Slam a 1-second flight, 1,300 range and 700 radius. Colossal Crash increases range and radius by 10% and adds radial displacement. Bull Rush grants control immunity during the dash. [Patch 1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) gives Bull Rush a 0.75-second impact stun. [Patch 1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) sets Bash to 0.75 seconds and Slam to 1.75 seconds. [Control timers](cc.md) include tenacity and count overlapping stuns once.

## Blocking shots

[Force Shield](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L7878-L7899) lasts four seconds. The first crossing by each enemy deals damage and slows them by 25–45% for one second. Casting at a target alone deals no damage. Adaptive Force lets Steel spend a second charge when the first wall expires.

Enemy ranged basics and selected projectiles fail when their path intersects the barrier. A blocked spell still spends its mana and cooldown. [Wraith and TwinBlast](../hero-rotations.js) check the intercepted target or individual shots, so a nearer hero can still take a hit. Particle Shredder checks each shot. The direct projectile list in [steel.js](../steel.js) is a model assumption based on the [hero descriptions](abilities.json). Ground effects, beams and unclassified abilities bypass the wall. The model omits projectile travel time and secondary bounces.

## Estimated geometry

The simulation uses a flat field. Bull Rush travels up to 900 units over 0.375 seconds, extending 250 units beyond its target when possible. Its half-width is 150 units. A pushed enemy stays 125 units ahead. Shield Bash uses a 550-unit forward semicircle. The jump setup offsets landing by 180 units and Colossal Crash pushes 200 units. The estimated wall span is 1,000 units. [Patch 1.6](https://www.predecessorgame.com/en-US/news/patch-notes/v1-6-patch-notes) reduces width by 70% with Adaptive Force, giving 300 units under that estimate. Steel places it halfway to the target, up to 300 units ahead. Crossing checks use straight lines between successive positions. These distances, charge recovery timing and placement decisions are estimates. Wall effects stop when Steel dies. [Tests](../test/steel.test.js) cover the boundaries, interruptions, misses and automatic opening.
