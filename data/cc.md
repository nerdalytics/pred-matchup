# Crowd control and support in a fight

A stun can leave a low-health hero unable to escape while other attackers keep hitting. [The simulator](../fight.js) measures the time each living hero loses to these effects. A team can lose several hero-seconds during a single second if several teammates are disabled at once.

- **Disabled time** counts full locks. Stuns, fear, mesmerize, suppression, suspension, restraint and selected knock-ups prevent normal attacks, movement and casts. A ready cleanse may still fire.
- **Longest chain** measures the longest uninterrupted full lock on one hero. It ends when that hero regains control or leaves the fight.
- **Root or silence time** measures partial restrictions outside a full lock. Roots block movement, movement skills and Blink. Silence blocks spells, most crest actions and Blink. Both allow basic attacks in range. A rooted or disabled target loses the simulator's evasive jump bonus.

[Control timers](../cc.js) count each interval once, including a partial final tick. Two overlapping one-second stuns 0.5 seconds apart cost 1.5 seconds. The simulated team usually times similar effects to land in the last eighth of a second of the current hold. A [delayed cast](combos.md) can start earlier to allow for its windup. This assumes coordination. An already committed attack can overlap, a cleanse can end a chain early, and randomized initiative can allow one more action before a stun lands.

## Which casts can be interrupted?

[Patch 1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) distinguishes three outcomes on pages 20 and 24 of the supplied PDF.

- **Buffered cast.** A cast already underway finishes while the hero takes control for its normal duration. For example, Forward Crunch can dash through a stun during windup. This does not let the hero begin a new cast while stunned. The [registry](../cc-buffering.js) covers the 72 named abilities across 41 heroes. Eden’s form matters. Psychic Flare uses Phase’s primary slot in the 1.19.1 export despite its alternate label in the notes. Instant effects have no interrupt window.
- **CC immunity.** Kingslayer, Ursine Burst, Guillotine and Cull gained immunity during casting. Bayle, Boris, Kallari and Khaimera can still take damage and die. The simulation estimates dash timing and collision widths. Other abilities can have separate exceptions. For example, Kaelen keeps spinning through displacement.
- **Interruptible channel.** A landed stun, silence or mesmerize cancels the unfinished part of a channel such as Gideon’s Black Hole. A subsequent cleanse cannot restart it. An ordinary root lets the channel continue. Adele’s Queen’s Garden explicitly interrupts and grounds on impact. Released projectiles keep traveling.

With automatic targeting, a fighter can prioritize an exposed channel and use a ready interrupt estimated to land in time. Manual target orders still take precedence. Windups, travel, the 0.125-second simulation step and missed or intercepted shots can affect the outcome. [Tests](../test/channel-interrupts.test.js) check both cast resolution and target response.

**Muriel’s Reversal of Fortune** has separate preparation and flight phases. The three basic abilities appear on the buffering list. Reversal has no such entry. The simulation allows interruption during the [0.6-second charge](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-patch-v0-4) and preserves the ally’s immediate shield. Based on player observation, Muriel flies out of reach from takeoff to landing. Even an incoming Riplash or Murdock’s Long Arm of the Law misses during that interval. Existing burns can keep ticking. Flight speed and the interruption window are modeling assumptions. Landing uses the 0.75-second knock-up from [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) (PDF page 16).

## Pulls and gap closers

- [Phase](phase.md#when-phase-pulls) can bring her linked partner to safety or bring a healthy ally forward to engage.
- [Riktor](../riktor.js) fires up to 1,925 units at 3,500 units per second with a 65-unit radius. Riplash can catch a jumping hero. An enemy can intercept Warden’s Leash before the selected ally. A successful rescue refunds 60% of the mana cost and cooldown.
- [Mourn](support.md) charges Abduct according to distance. The vine travels at 5,200 units per second with a 60-unit radius. Both enemy pulls close the gap on contact and can interrupt a vulnerable channel.
- [Adele](../hero-spells.js) roots enemies along Imperial Lash and dashes to the farthest landed hit. The enemies stay where they were. The model uses a 1,300-unit reach.

## Evidence and assumptions

[Combat data](combat.json) records durations by hero and slot. The ability IDs and menu descriptions come from the [1.19.1 community export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json). Compare [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) and [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) for the latest changes in this snapshot. Examples include Steel's 1.75-second Shield Slam and Zinx's 1.2 to 1.4-second Ricochet. Each value describes a landed hit. Absence of a timer means the model lacks that effect.

- Durations use `base × 100 / (100 + tenacity)` at impact, matching the [1.14 tenacity curve](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14). [Suppression ignores tenacity](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-patch-v0-2). The model treats [Scarlett's restraint](https://predecessor.wiki.gg/wiki/Scarlett) as a fixed lock that survives cleansing. Other modeled effects use the same curve, including estimated lost time for some displacements. See the [community status reference](https://predecessor.wiki.gg/wiki/Status_Effects) for distinctions.
- Riktor's [passive](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) pauses ability cooldowns while his ability silence or suppression is active. His primary breaks shields. Skewer suppresses on contact and hits again after a 1.3-second channel. Interrupting or killing Riktor releases the hold and cancels the second hit.
- Dekker's Stasis Bomb interpolates from 1 to 1.6 seconds over 3,500 units. Ion Strike assumes a center hit only against a target already immobilized. Maco uses minimum stun durations. [Phase](phase.md) rolls ten pulses and needs eight stacks for the root. Many delayed, conditional or multi-hit effects are collapsed to a single hit.
- Murdock's trap uses [0.6 seconds to arm](https://www.predecessorgame.com/en-US/news/patch-notes/v1-9-tempest-of-shadows-patch-notes) plus travel at [10,000 units per second](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes). The Fey's [Fly Trap](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) waits 0.9 seconds. An armed [Static Trap](combat.md#yurei-and-murdock) waits for a hero to enter its radius. Fly Trap checks for its pull after the delay.
- [Zinx](https://predecessor.wiki.gg/wiki/Zinx) can bounce to the closest new enemy within 650 units up to five times. Each bounce deals full damage and half the initial stun duration. The [Disc of Demise augment](augments.json) extends the range by 25% and refunds 12% of the remaining cooldown per hero hit. All bounces resolve together. Minions and travel between targets are omitted.

The [1.19.1 timer checks](../test/hotfix-heroes.test.js) cover 14 direct control effects. Five more changes depend on combat state. The model uses the minimum duration for Boris's roar and Maco's Sparkle! Muriel charges Serenity for a stun beyond 500 units. Revenant aims Scar, and the [fourth mark consumed](../hero-events.js) triggers the root. [Subjugate](../sevarog.js) checks for an exit from the chain area for two seconds and applies a 1.4-second stun on damage.

## Mesmerize and counters

[Patch 1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) fixes an early end to Mesmerized without changing the published durations. On a hit, the simulator treats it as a full lock subject to tenacity and cleansing. It omits forced movement and slow interactions. The [1.19 durations](patch-history.json) and the ability descriptions in the export above give these base times.

- Adele's Royal Flourish (73197) lasts 1.25 seconds. [Tyrant of Thorns](augments.json) removes this effect.
- Mourn's Beguile (73390) lasts 0.45 to 1.5 seconds depending on channel time. Within 250 units the simulator uses immediate release and 0.45 seconds. Farther away Mourn channels for 1.5 seconds and checks an 800-unit radius.
- Renna's Stupor (73096) lasts 1.2 to 1.4 seconds, increasing by 0.05 seconds per rank.

N3ON's overclocked Data Burst (73384) and Narbash's fully stacked Crash Bang Boom! (73283) have no separate mesmerize duration in the export. [Narbash](narbash.md) holds a target from the fifth landed beat through the remaining channel, then checks the one-second final stun separately. The [model](../hero-combos.js) gives overclocked Data Burst a stun lasting as long as its slow. One aim roll covers the blast. Revenant's Scar (73300) requires consuming four marks within six seconds for its 1.2-second root. A single cast does not trigger it.

[Item advice](../advice.js) considers [heroes](heroes.json) with conditional control when recommending tenacity and cleanses. It counts threats per enemy, independently of simulated duration.

## Protection and recovery

[Combat effects](../combat-effects.js) use the hero's [ability formulas](scaling.json), [items](modifiers.json), [blessings](blessings.json) and [augments](augments.json). Protective heroes favor a hurt ally for transferable heals and shields. Self-only defenses stay on the caster. Maco's primary either heals or damages. Zinx needs a living teammate for Infuse. Muriel's Circuit Reset refunds cooldowns to the shield recipient. Everbloom grants the ally temporary tenacity and damage reduction.

Khaimera can cleanse and briefly resist control. Terra can cleanse and gain armor and tenacity. Reclamation checks living allies for impairment. Natural Resistance has a 20-second cleanse cooldown. The simulator also models selected reactions to immobilization including Absolution, Unbroken Will, Dynamo, Resonant Repair and Rampage's recovery. A repeat hit refreshes recovery time. The model assumes Brace is available at the start of the fight.

Most spells affect one target. The two-dimensional field approximates paths and aim and omits terrain and exact launch arcs. In particular, the simulator does not model every cast animation, resurrection, slow, forced movement, transformation or cleanse exception. The results describe [simulated scenarios](combat.md). [Regression tests](../test/cc.test.js) check overlap, cooldowns, delayed impact, target choice, recovery and cleansing.
