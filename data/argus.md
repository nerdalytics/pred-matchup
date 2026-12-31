# Argus and sustained damage

The [patch 1.19.1 hero data](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L34014-L34125) distinguishes two mechanics. Particle Shredder can continue indefinitely at rank five. Disintegration can stack without a cap against heroes at **any** rank.

## How the simulation plays Argus

1. [Dread Nova](../argus.js) tries to stun enemies together. Ether Crystal then deals damage four times over two seconds, slowing enemies inside and pulling survivors back at the end.
2. Against a healthy target in range, Argus prefers Particle Shredder. Each shot homes in on that target and costs 13–17 mana, even if [Steel’s wall](steel.md) intercepts it. Argus pays for the first shot at cast time. Ranks one through four end after 3.5 seconds. At rank five Argus keeps firing while he has mana and a target. Stun, silence, stasis, death or losing the target interrupts him. A root alone allows firing.
3. Each ability hit that removes health refreshes that target’s two-second Disintegration timer. The first hit primes the bonus. With zero magical power, the following hits add 4, 6, 8 and then 10 magical damage before defenses. Different heroes keep their own stacks. A blocked shot cannot refresh the timer. Mana Catalyst can prolong the channel by returning mana from damage.
4. Argus can use Synaptic Obliterator at a distance, during downtime, or as a finisher. He stands still while firing. Each beam checks aim and the target’s missing health separately.

## Evidence and limits

- [Omeda’s 1.16 notes](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) set the base cooldown to 3.5 seconds. The [community wiki](https://predecessor.wiki.gg/wiki/Argus) gives 1,550 range and starts cooldown at channel end. [Omeda’s original description](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-15) gives 5,000 range for the ultimate. Infinite Obliteration removes that limit.
- The [fight model](../fight.js) estimates four Shredder shots per second and 0.65 seconds between beams. It resolves Shredder shots immediately and checks whether the target remains available and within 1,550 units every 0.125 seconds. Dread Nova and Ether Crystal each check aim once at cast time. The finisher decision estimates a full volley at current health and magical armor. It cannot anticipate misses, shields or incoming heals.
- Nova and Crystal use basic attack range for placement, with estimated radii of 250 and 400 units. Crystal omits the initial push and vertical lift. The model assumes Steel cannot block the terrain-piercing beams. It does not model every displacement interaction or faster beam travel.
- [Regression tests](../test/argus.test.js) check stacks, interrupted channels, per-shot mana, blocked projectiles, range, cooldown and the opening sequence.
