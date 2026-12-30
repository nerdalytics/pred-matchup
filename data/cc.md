# Crowd control and support in a fight

A stun can leave a low-health hero unable to escape while other attackers keep hitting. [The simulator](../fight.js) measures the time each living hero loses to these effects. A team can lose several hero-seconds during a single second if several teammates are disabled at once.

- **Disabled time** counts full locks. Stuns, fear, mesmerize, suppression, suspension, restraint and selected knock-ups prevent normal attacks, movement and casts. A ready cleanse may still fire.
- **Longest chain** measures the longest uninterrupted full lock on one hero. It ends when that hero regains control or leaves the fight.
- **Root or silence time** measures partial restrictions outside a full lock. Roots block movement, movement skills and Blink. Silence blocks spells, most crest actions and Blink. Both allow basic attacks in range. A rooted or disabled target loses the simulator's evasive jump bonus.

[Control timers](../cc.js) count each interval once, including a partial final tick. Two overlapping one-second stuns 0.5 seconds apart cost 1.5 seconds. The simulated team usually times similar effects to land in the last eighth of a second of the current hold. A [delayed cast](combos.md) can start earlier to allow for its windup. This assumes coordination. An already committed attack can overlap, a cleanse can end a chain early, and randomized initiative can allow one more action before a stun lands.

## Evidence and assumptions

[Combat data](combat.json) records durations by hero and slot. The ability IDs and menu descriptions come from the [1.19.1 community export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json). Compare [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) and [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) for the latest changes in this snapshot. Examples include Steel's 1.75-second Shield Slam and Zinx's 1.2 to 1.4-second Ricochet. Each value describes a landed hit. Absence of a timer means the model lacks that effect.

- Durations use `base × 100 / (100 + tenacity)` at impact, matching the [1.14 tenacity curve](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14). [Suppression ignores tenacity](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-patch-v0-2). The model treats [Scarlett's restraint](https://predecessor.wiki.gg/wiki/Scarlett) as a fixed lock that survives cleansing. Other modeled effects use the same curve, including estimated lost time for some displacements. See the [community status reference](https://predecessor.wiki.gg/wiki/Status_Effects) for distinctions.
- Riktor's [passive](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) pauses ability cooldowns while his ability silence or suppression is active. His primary breaks shields. Both Skewer damage events resolve together and the cast commits him for 1.3 seconds.
- Dekker's Stasis Bomb interpolates from 1 to 1.6 seconds over 3,500 units. Ion Strike assumes a center hit only against a target already immobilized. Maco uses minimum stun durations. [Phase](phase.md) rolls ten pulses and needs eight stacks for the root. Many delayed, conditional or multi-hit effects are collapsed to a single hit.
- Murdock's trap uses [0.6 seconds to arm](https://www.predecessorgame.com/en-US/news/patch-notes/v1-9-tempest-of-shadows-patch-notes) plus travel at [10,000 units per second](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes). The Fey's [Fly Trap](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) waits 0.9 seconds. An armed [Static Trap](combat.md#yurei-and-murdock) waits for a hero to enter its radius. Fly Trap checks for its pull after the delay.
- [Zinx](https://predecessor.wiki.gg/wiki/Zinx) can bounce to the closest new enemy within 650 units up to five times. Each bounce deals full damage and half the initial stun duration. The [Disc of Demise augment](augments.json) extends the range by 25% and refunds 12% of the remaining cooldown per hero hit. All bounces resolve together. Minions and travel between targets are omitted.

The [1.19.1 timer checks](../test/hotfix-heroes.test.js) cover 14 direct control effects. Five more changes depend on combat state. The model uses the minimum duration for Boris's roar and Maco's Sparkle! It omits Muriel's charged Serenity stun and Revenant's mark-triggered root. [Subjugate](../sevarog.js) checks for an exit from the chain area for two seconds and applies a 1.4-second stun on damage.

## Mesmerize and counters

[Patch 1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) fixes an early end to Mesmerized without changing the published durations. On a hit, the simulator treats it as a full lock subject to tenacity and cleansing. It omits forced movement and slow interactions. The [1.19 durations](patch-history.json) and the ability descriptions in the export above give these base times.

- Adele's Royal Flourish (73197) lasts 1.25 seconds. [Tyrant of Thorns](augments.json) removes this effect.
- Mourn's Beguile (73390) lasts 0.45 to 1.5 seconds depending on channel time. The simulator assumes immediate release and uses 0.45 seconds.
- Renna's Stupor (73096) lasts 1.2 to 1.4 seconds, increasing by 0.05 seconds per rank.

N3ON's overclocked Data Burst (73384) and Narbash's fully stacked Crash Bang Boom! (73283) have no separate mesmerize duration in the export. [Narbash](narbash.md) holds a target from the fifth landed beat through the remaining channel, then checks the one-second final stun separately. N3ON’s mesmerize is omitted. Revenant's Scar (73300) requires consuming four marks within six seconds for its 1.2-second root. A single cast does not trigger it.

[Item advice](../advice.js) considers [heroes](heroes.json) with conditional control when recommending tenacity and cleanses. It counts threats per enemy, independently of simulated duration.

## Protection and recovery

[Combat effects](../combat-effects.js) use the hero's [ability formulas](scaling.json), [items](modifiers.json), [blessings](blessings.json) and [augments](augments.json). Protective heroes favor a hurt ally for transferable heals and shields. Self-only defenses stay on the caster. Maco's primary either heals or damages. Zinx needs a living teammate for Infuse. Muriel's Circuit Reset refunds cooldowns to the shield recipient. Everbloom grants the ally temporary tenacity and damage reduction.

Khaimera can cleanse and briefly resist control. Terra can cleanse and gain armor and tenacity. Reclamation checks living allies for impairment. Natural Resistance has a 20-second cleanse cooldown. The simulator also models selected reactions to immobilization including Absolution, Unbroken Will, Dynamo, Resonant Repair and Rampage's recovery. A repeat hit refreshes recovery time. The model assumes Brace is available at the start of the fight.

Most spells affect one target. The line used for distances cannot reproduce map geometry, launch arcs, exact cast interruptions or aim. In particular, the simulator does not model every buffered cast, resurrection, slow, forced movement, transformation or cleanse exception. The results describe [simulated scenarios](combat.md). [Regression tests](../test/cc.test.js) check overlap, cooldowns, delayed impact, target choice, recovery and cleansing.
