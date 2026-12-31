# Timing an opening

Open **Ability combos, survival & crowd control** in the selected fight. Expand **Most common opening** under a hero to see up to four ability casts. The times average the seconds since that hero joined, for trials with that exact sequence. The percentage uses all trials, including deaths before the first cast. A stance switch counts as a cast. Basic attacks can occur between casts. Heroes drawn for empty seats have no named opening.

An aimed cast can miss. [Targeted casts and nearby effects](combat.md#how-aim-works) can still fail against defenses. Look for an effect such as **Void Bomb hit during Seismic Assault** to see how often the follow-up connected at least once during the fight. That percentage covers the entire fight, including later attempts. The [control report](cc.md) counts the time a hero actually lost after resistance, cleanses and overlap.

[The fight loop](../fight.js) checks the hero's [learned abilities](skill-orders.md), mana, cooldowns, range and control state each eighth of a second. The [preferred order](../fight-profile.js) is a starting point. A setup can fail, an opponent can move and a player can run out of mana. The model cannot infer a unique optimal rotation from cooldowns.

## Lt. Belica

1. Place Void Drone at the target. Skip the drone if it would spend mana needed for a ready Seismic Assault or Void Bomb. The drone lasts 12 seconds. It drains nearby enemies each second and can zap them for casting or taking ability damage from Belica.
2. Aim Seismic Assault along a fixed line. [Patch 1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) starts the wave after 0.35 seconds. [The hotfix](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) sets its width to 145. A hit can stun for 1.2 seconds, or 1.5 at rank five.
3. Start an available Void Bomb 0.375 seconds after the wave cast. That spacing is an estimate. The bomb explodes after one second in a 420-unit radius. At rank five it [explodes again 0.9 seconds later](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes). The model checks both blasts at the original location.
4. Save Neural Disruptor's silence until the end of the hold when possible. The damage uses missing mana, or missing health for manaless heroes. At maximum rank an immediate kill resets it. The [export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L3208-L3315) gives no exact window for a later takedown, so those resets are omitted.

[The model](../belica.js) estimates 1,300 units of reach, 0.3 seconds of wave travel, 145 units of lateral tolerance and 1,000 units of drone influence. Vision and damage range may differ. Heroes cannot destroy the drone. The finisher uses [1,800 range](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes).

## The Fey

Bramble Patch slows the first time each enemy enters. Untamed Growth spends two seconds dealing half its damage in four pulses. Fly Trap aims to pull enemies onto the plant for the other half. The model checks attachment, movement, immunity and whether the target is still held at detonation. The 400-unit plant radius and 450-unit attachment radius are estimates. A takedown grants 30% movement speed for three seconds and spawns another plant if Untamed Growth is learned.

Harvest Nettles refunds 40% of its mana cost once per damaging hero hit, including a killing blow. [Patch 1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) reduced the refund from 75% to 40%. The [1.19.1 game description](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L28803-L28823) agrees, though the menu still lists 75%. At rank five, a hit costs 36 mana after the refund and a miss costs 60. The [fight tests](../test/hero-rotations.test.js) cover both rank one and rank five. The simulation has no minions or monsters to trigger the unit-kill refund.

Hitting the same hero again within eight seconds adds 20% damage per stack, up to 80%. Each target has its own timer.

With [Natural Infusion](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L28899), a damaging hero hit also gives The Fey 10 ability haste for six seconds without a stated cap. The [simulation](../hero-rotations.js) assumes each success refreshes all haste stacks, including manually entered starting stacks. A miss does not refresh either timer. Haste affects subsequent casts. Existing cooldown deadlines stay in place.

[Regression tests](../test/chain-timing.test.js) cover timing, sidesteps, interruptions, mana, resets, delayed entrants, stack expiry, follow-up plants and report labels.

## N3ON

[Final Thread](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) gives eight seconds of Overdrive. Its bomb hits a 500-unit radius. Each target takes [155/225/295 base damage](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16.4) plus 55/60/65% of magical power, with [up to 90% extra damage](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-6-patchnotes) based on that target’s missing health. The ability card omits the bonus because the curve is unpublished. The [fight](../hero-combos.js) assumes a linear increase, so a half-health target takes 45% more.

The [minimum recast delay](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) is 0.32 seconds. The simulation chooses to recast after one second and waits out [roots](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) and other control until Overdrive expires. It rolls aim once, centers the blast on the original target at impact and cancels if that target dies first. Jump height, flight time and terrain impacts are omitted. The model keeps Overdrive for the full eight seconds. Whether launching the bomb ends it early is unclear from the [detailed and simplified descriptions](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L36725-L36727).

Data Burst uses a [475-unit radius](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19). One aim roll covers the whole blast. The model treats the original aim point as the landing point, then checks positions half a second later. [Tests](../test/final-thread.test.js) cover the two blast radii, delayed recast, misses and per-target damage.

## Other interactions

- [Argus](argus.md) spends mana on each shot and stacks damage against individual targets.
- [Gadget](gadget.md) times her mine, gate and dome around a moving drone.
- [Steel](steel.md) aims his push and blocks selected projectiles with Force Shield.
- [Eden](eden.md) and [Wukong](wukong.md) can switch forms or stay in a chosen stance.
- [Outer towers](tower.md) change how Terra, Aurora and Feng Mao can dive.

## Kwang

Kwang aims Judgement of the Heavens once for the whole landing area. Surge of the Heavens normally requires aim. When the dash retrieves the blade, the burst checks nearby enemies without an aim roll. In the model, damaging hits stun them for 0.5 seconds. Fury of the Heavens checks who is within an estimated 550 units after its channel and any teleport.

Light of the Heavens deals true damage within 375 units of the planted blade per [patch 1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes). The [held version](../hero-combos.js) keeps its estimated 550-unit radius around Kwang and grants a shield. [Tests](../test/hero-combos.test.js) check the planted boundary and the [mana cost discrepancy](scaling.md).
