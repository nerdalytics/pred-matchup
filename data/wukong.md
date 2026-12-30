# Wukong’s Body and Spirit stances

The [stance selector](../loadout-view.js) defaults to **Auto**. Lock **Body** to test a leap, slam and push, or **Spirit** to test a dash, guard and stun. Manual ability ranks apply to both forms. Wukong can switch at level one. Each point in a basic ability unlocks or upgrades both versions of that slot.

## How Auto chooses

[Wukong’s fight logic](../wukong.js) starts in Body. It checks both sets of learned skills against current mana, cooldowns, range and control effects before switching. For example, against an opponent outside melee range he can use Windsurge to dash past them, guard with Cyclebreaker, then return to Body for Pole Vault and High Impact. If an enemy starts channeling or Wukong falls below half health he prioritizes Cyclebreaker over closing the gap. A protector can push an enemy away sooner. A distant target may prompt Cloudwalker for extra speed.

The model spends one ultimate cast on each switch, so cast effects can trigger. It assumes Wukong can use the chosen skill immediately. No switch occurs solely for an item trigger. Each form keeps its remaining cooldowns when inactive. Riktor can pause both sets. Generic item refunds apply to the active form. These are modeling choices where exact timings or cross-stance interactions remain uncertain.

After both gap closers, pushing the target 1,000 units away can cost several basic attacks. Auto holds Force Push unless Wukong is protecting an ally, the enemy is channeling or immune to displacement, the shove brings that enemy into an ally’s attack range, or the hit looks lethal. The estimate uses the target’s armor and active shields. Temporary damage modifiers can change the outcome. A Body lock still allows the full push rotation.

## Hair, clones and augments

Each basic or ability hit that damages enemy health earns one Hair. At five Hair, Wukong spends the stacks to summon a clone. Clones follow Wukong in a line. Each copies the preceding position once per combat tick. The 0.125-second delay per follower is an estimate. After a dash, the tail can take several ticks to reach the new target.

Existing clones within melee reach of Wukong’s target mirror a landed basic with separate physical hits for 15% of current total physical power. For example, a level 18 Wukong with 141.6 physical power gets 21.24 damage per clone before armor. A new clone cannot join the swing that summoned it.

The simulation estimates the four clone limits at levels 1, 6, 11 and 16. **Masterful Mimicry** adds one slot, raising the level 18 cap from five to six, and grants one Hair every 5.5 seconds after joining. **Prosperous Path** heals Wukong for 2.5% of missing health on his own Spirit kills, using his stance at the time of the kill. The fight omits the Body gold reward and minion kills. **From Up High** has no effect on flat ground.

## Evidence

- [Omeda’s launch notes](https://www.predecessorgame.com/en-US/news/patch-notes/v1-5-patch-notes) list a zero-cost, zero-cooldown ultimate and distinct cooldowns for each form. The [hero overview at 0:43](https://www.dailymotion.com/video/x9imhy2) describes instant switching and separate cooldowns. [Patch 1.14](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) gives the later cooldowns for Cloudwalker, Cyclebreaker, High Impact and Windsurge. The [fight and ability reference](../stance-timing.js) share those timings.
- [Patch 1.9](https://www.predecessorgame.com/en-US/news/patch-notes/v1-9-tempest-of-shadows-patch-notes) removed projectile destruction from Cyclebreaker and shortened the throw to 1.1 seconds. [Patch 1.12.6](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-6-patchnotes) gives the 75 mana cost and Cloudwalker speed. [Patch 1.17](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17) gives the 50–75 mana cost for Windsurge.
- The [1.19.1 hero export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L5844-L5936) supplies both forms’ damage, buffs, slows, the [1.25 second stun](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) and the Body timing arrays. The type of damage is omitted from these descriptions. The simulation follows the launch notes, using magical damage for the thrown staff and physical damage for the other strikes.
- The export describes [the five-Hair trigger, clone limits and damage](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L5934-L5935) and [the three augments](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L5978-L6019).

## Limits

- The simulation rounds the throw to the next combat tick. It checks range, aim and Steel’s wall when the staff is released. During the windup, damage reduction applies to physical and magical damage. Stun, silence, stasis or death interrupt the throw. Flight time and collision with intervening heroes are omitted.
- The model estimates Pole Vault can start within 750 units and cover up to 500 horizontally. High Impact uses flat-ground damage. Body strikes use an estimated reach of 550. The simulation omits high ground, Somersault height and allies walking on clouds.
- Windsurge can travel up to 850 units and aims 120 units beyond the target. Force Push can displace an enemy by 1,000 units. The model tracks one enemy per strike.
- The export gives clone health as 16% of Wukong’s health. It omits attack timing, lifespan and whether clones can generate Hair. Mirroring basics is a timing estimate. Clones and item effects earn no Hair in this model. The simulation omits clone health and Force Push displacement of clones.

[Regression tests](../test/wukong.test.js) cover switches, control, item effects, interruptions, mana, ranks, repeated fights and the ability reference.
