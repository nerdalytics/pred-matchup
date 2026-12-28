# Wraith’s two-shot sequence

The [1.19.1 hero data](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L4513-L4563) gives the mark duration, slow, bonus damage, costs, cooldowns and refunds. [Omeda’s 1.8.3 notes](https://www.predecessorgame.com/en-US/news/patch-notes/v1-8-3-patch-notes) set the sniper’s reach to 2,600 units. [Patch evidence](evidence.json) records the change under `v1-8-3-patch-notes`, entry 363.

## How the fight plays out

1. [Peekaboo](../hero-rotations.js) pierces heroes. Each damaged hero gets a separate 3.5-second mark and a 40% slow for 1.5 seconds, subject to immunity. Wraith waits to cast if Knock, Knock! would still be cooling down when the mark expires. If he can afford only one spell, he favors a ready snipe.
2. Knock, Knock! hits the first hero in its path. Damaging a marked target or killing a target refunds 35% of the mana cost and reduces the remaining cooldown by 75%. Both conditions together still grant a single refund. A miss or spell block spends mana and starts the full cooldown. The [damage formulas](scaling.json) apply the mark’s bonus to the target’s maximum health.
3. [The fight loop](../fight.js) favors the reachable marked target, respects an explicit target order and holds utility casts for the follow-up. Every intervening basic attack needs its own range, time and aim checks. Stuns can prevent both attacks and spells. Silence stops spells. [Ashbringer](../fight-items.js) can bring the next snipe forward when a basic lands.
4. The follow-up needs a fresh hit roll, enough mana and a ready ability. At rank five with no haste, a marked snipe reduces its six-second cooldown to 1.5 seconds. The full sequence costs 159 mana when the second snipe earns no refund. [Regression tests](../test/wraith.test.js) check both sides of that threshold and the elapsed time between shots.

## Assumptions

The export does not explicitly say whether sniping consumes the mark. The model allows one detonation per hero per grenade. Lifesteal applies to the direct shot. A hit fully absorbed by shields causes no health loss and earns no refund. These choices may understate damage or healing.

Per [patch 1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19), Knock, Knock! has a projectile radius of 45 units and Peekaboo! explodes within 325 units of the endpoint. The model treats enemies as points. Grenade range uses Wraith’s basic reach with an estimated 70-unit tolerance along its flight path. It resolves impacts on cast, using the shared 0.125-second tick and 0.75-second cast spacing. It omits travel time, minion blockers, vertical terrain and vision. The number of basic hits between snipes varies with attack speed, aim, range and crowd control.
