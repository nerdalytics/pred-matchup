# Reading a fight estimate

A side that earns 78 points across 120 simulated fights gets 65%. Ties are worth half a point and percentages are rounded. If one side takes every point, the card shows 120/120 and 0/120. A half point near either end shows as <1% or >99%. No results from player matches were used to fit or calibrate this model. The score describes one fight. It excludes the kill history, player skill, map pressure and the eventual outcome of the match.

The [simulation](../fight.js) runs a five-on-five fight and a separate [selected fight](../lineup.js) for each trial. The default time limit is 20 seconds. At the end, the side with more survivors wins. If the count is equal, compare the sums of each survivor's remaining health divided by their own maximum. Equal sums split the point. **Average combat results** shows how many fights ended in elimination, how much health was lost or restored and which actions fired. Changing the time limit can change the winner.

## Openings and interruptions

The [opening report](combos.md) compares what heroes tried with what actually connected. The [outer tower options](tower.md) add fire from one side and keep tower damage separate from hero damage. Open ground remains the default.

## Starting positions and targeting

The scoreboard shows builds and lanes but no starting positions. The [formation model](../position.js) places duelists 300–1,500 units apart. For groups, it places the two team centers 0–1,400 units apart and varies each starter's position by up to 350 units forward or back and 700 units sideways. Movement, distance checks and area hits use both coordinates. These ranges are assumptions.

**Average combat results** separates the points earned under two opening strategies when an automatic attacker has multiple opponents to choose from.

- **Nearby targets** favors close or wounded opponents.
- **Split targets** gives each eligible attacker an independent choice of opposing starter for the first three seconds. They may choose the same opponent. After that, the usual targeting rules apply. Manual orders, explicit playstyles and protectors keep their targeting rules throughout.

Each gets 60 trials. This equal weighting lets you compare the effect of target selection. It does not measure how frequently either strategy occurs in play. Pairs of trials use the same random seed with opposite team order, so a fixed lineup gets both sides of each draw. Open seats still draw heroes for each trial.

## Selected fight

Choose one to five players per side. The full 5v5 always starts at zero seconds with automatic targeting and role-based tactics. The selected fight can use different team sizes, tactics and arrival times. Both simulations use the same sampled roster, gear, [unit kill effects](kills.md), [objective buffs](objectives.md), terrain, aim and duration.

- **Arrival** is relative to the start. At least one fighter on each side must start immediately. A later entrant joins on the far side of the nearest or preferred available foe, within 500 units or attack range, whichever is shorter. They enter with the health, resources and abilities of a fresh participant. A late fighter contributes nothing before joining, even to the survivor count. Losing all active teammates ends the fight immediately.
- **Priority target** takes precedence whenever available. Outside the split opening, fighters without orders weigh distance and missing health. **Pressure** puts more weight on missing health and uses offensive abilities first. **Protect** prioritizes enemies near the ally with the smallest fraction of health remaining. It favors healing, shields and control once a teammate or the fighter drops below 82%. Only modeled abilities can heal others. **By role** chooses Protect for reported Supports and certain healers with no recorded role.
- A solid gold [arrow](../lineup-view.js) marks an attack preference. A dashed blue or coral arrow marks the most frequent primary target of attempted casts and basic attacks across trials. Healing-only casts, bounces and secondary hits add no attack arrows. A fighter with no attempts has no simulated attack arrow. A preferred opponent may have joined late, died early or become temporarily untargetable.
- **Green arrows** connect teammates on the outer edges of the board. Solid green marks a preferred recipient. Dashed green links show everyone that fighter actually helped across the trials. The report averages effective HP restored and shield capacity granted over all trials, including trials without a cast. Unused shield capacity still counts. Self-heals, overhealing and self-shields draw no links. HP regained includes personal recovery.
- [Barriers, rescues and revivals](../aid.js) count once per recipient per trial. [Adele’s Court of Roses](hero-interactions.md#adele-and-court-of-roses) automatically grants damage reduction, even if the recipient takes no damage. Riktor gets credit for a successful Warden’s Leash pull and Zinx for a completed revival. The percentage is the share of selected fights in which that recipient got the effect. Several teammates can receive it in one fight, so the percentages can add up to more than 100%.
- **Priority teammate** applies only to [modeled transferable abilities](../combat-effects.js) from Phase, Zinx, Maco, Muriel, Faith, Dekker with Polarity Strike or Riktor with Warden’s Leash. Riktor can rescue that teammate with Riplash if no enemy intercepts it. It can coexist with an enemy priority. Healing skips teammates at full HP. Shields can apply before damage. Phase waits for a preferred link partner to get in range and can [pull them to safety or into a fight](phase.md#when-phase-pulls). Other heroes fall back to automatic targeting. Team-wide crest effects can produce several green links regardless of preference.
- A [drag](../aim.js) can bring picked heroes into a fight. An empty seat must be included before it can stand in for an unknown hero. Drag the same pair again or tap the solid line to clear that preference. Tap a hero to remove them from the fight. Tactics follow the scoreboard seat if you add it back. The separate 5v5 estimate keeps automatic targeting. The worker reuses this estimate across changes confined to the selected fight.
- **Ability combos, survival & crowd control** shows the percentage of selected fights in which each listed interaction occurred at least once. Repeating the same combo in a trial counts once. Open seats hide hero-specific events. A hero who joins late has fewer chances to trigger an effect. All averages include every trial. A hero who never joined contributes zero. Held time measures full disables, the longest chain measures one uninterrupted hold, and partial time covers roots and silences outside full holds. The team report sums held time across fighters and uses the longest single chain per side. See [crowd control](cc.md) for sources, tenacity, cleansing, overlap and limits.

## Missing information

- An empty board with automatic lineups, equal tactics and no combat buffs shows an even starting point. No trials have run yet.
- For each trial, [sampleTeams](../fight-profile.js) sets aside bans and revealed heroes. It reserves reported roles and tries to fit flexible heroes to remaining roles. Open seats draw uniformly from eligible heroes for the role when possible, otherwise from all available heroes. Samples use distinct heroes across teams. Entered mirror picks in unranked modes remain in place.
- A vacant seat uses the rounded mean of entered hero levels, or level 1 without a lineup. An explicitly higher level on a vacant seat takes precedence. Entered heroes use their displayed levels. The level 18 comparison overrides all levels for the trial only.
- Each empty item, crest, Eternal or augment slot stays empty. This can strongly favor the more complete side. When comparing two builds, fill both sides to a comparable point in the game.
- [Manual ability ranks](../skill-order.js) spend points first. Auto assigns unspent points by hero, role and level. The [chart review](skill-orders.md) explains the Pred.gg build samples, missing roles and corrected rank limits. Open **Heroes → Abilities → Auto order** to check a hero’s progression.
- Outside Jungle, fighters start with two [Refillable Potion](potions.md) charges unless changed. The 250 gold Divine upgrade also restores mana. Each encounter tracks its own charges and recovery time.
- **Low confidence** means the estimate sampled at least one hero. It flags missing information. It is not a statistical confidence interval. The 5v5 and selected fight each count their own empty seats. A complete roster can still lack equipment, ranks and other fight conditions.
- In game, the [scoreboard](../lanes.js) places confirmed roles first and suggests lanes for the other picked heroes. The fight uses those displayed lanes for role-based tactics, ally selection and automatic duels. The **?** marks an assumption that can affect the outcome. Draft keeps unconfirmed roles open on screen. The simulation temporarily assigns known heroes to available lanes for skill orders, tactics and potions. A scan can still supply an unconfirmed role.
- In game, selecting either hero in a lane starts an automatic duel with the opposing hero there when both are known. With no lane opponent, the first revealed opponent is the fallback. In draft, an active enemy faces your hero or the first known ally. Explicit duel seats and custom tactics retain their targets through lane swaps.

## Inputs and timing

[Combat data](combat.json) covers the four active slots of 57 heroes. The source is the [Pred.gg community export for 1.19.1](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json). Match each hero by display name, including N3ON for Neon, and each ability by key, mapping ALTERNATE to alternative. Each entry keeps the source ability ID, cooldown, resource cost and type. [Control durations](cc.md) also use patch history. Most casts resolve immediately unless a delay is explicitly modeled.

Profiles reuse [base stats](hero-stats.md), [equipment](item-stats.md), [build modifiers](modifiers.md), [armor calculations](targets.md) and [ability formulas](scaling.md). The [basic attack timer](bat.md) controls attack frequency. [Patch 1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) is the baseline for critical damage. [Combat effects](../combat-effects.js) handle attack hits, critical rolls, damage, healing, shields, selected stuns, burns, triggers and cooldowns. [Crest activations](crest-paths.md) use separate decision rules.

### Coverage

Open [**? → Simulation coverage**](https://nerdalytics.github.io/pred-matchup/#coverage) to search the [catalogue](../coverage-view.js) without entering a match. Under **5v5 fight estimate → Simulation gaps · 5v5**, expand a player to see their hero, Eternal, minor blessings, augment, crest and distinct items. The report uses entered choices only. Sampled heroes can vary by trial. Under **Draft choices**, tap a label for its individual rule.

| Label | How to read it |
| --- | --- |
| Modeled | The specified fight rule runs when its conditions are met. This says nothing about unlisted interactions. |
| Partial | The fight uses a subset of the mechanics or estimates targeting, timing or values. |
| Build stats | A calculation affects the build or the ability preview. It may require a manual condition or stack count. |
| Outside combat | The effect concerns the wider match. Equipped stats can still apply. |
| Omitted | The combat rule is absent. |
| Unreviewed | No coverage note is available for this entry. |

[**Source gaps**](https://nerdalytics.github.io/pred-matchup/#coverage/source) is a separate filter across those labels. It groups [incomplete ability formulas](scaling.md), conflicting base cooldowns and costs, and explicitly flagged [hero](hero-stats.md) and [augment](augments.md#sources-and-discrepancies) data. The [comparison](../coverage-view.js) checks [combat values](combat.json) against [recorded patch values](timings.json) before modifiers. A single patch value applies across ranks. Missing patch rows cannot establish agreement. The fight starts from the combat values. See [the catalogue tests](../test/coverage-view.test.js) and [the Court of Roses scenario](../test/ally-protection.test.js).

### Numbered questions

[Open questions](https://nerdalytics.github.io/pred-matchup/#coverage/open) combines source gaps and [measurements](https://nerdalytics.github.io/pred-matchup/#coverage/estimate). Each question identifies one uncertainty and describes evidence that would settle it. A question shared across several entries counts once. For example, [#14](https://nerdalytics.github.io/pred-matchup/#coverage/14) appears under Kira and Solaris. Search by number or copy the link without any draft or match data.

[Likely answers](https://nerdalytics.github.io/pred-matchup/#coverage/likely) remain open. They explain which value the simulator uses, why the evidence favors it and how to distinguish the alternatives.

[Resolved](https://nerdalytics.github.io/pred-matchup/#coverage/resolved) means the cited evidence answers the question for the modeled patch. The implementation label is independent. For instance, [#10](https://nerdalytics.github.io/pred-matchup/#coverage/10) documents Adele’s own Thorns trigger while the fight still omits it.

When adding a [question](../coverage-questions.js) or [measurement](../coverage-measurements.js), assign a new number and use the stable type and catalog ID. Reuse an existing number only for the same mechanic. Use an object with `sources` for evidence on an open question. Add `likely: true` if conflicting evidence favors one value. To resolve a question, keep its number and supply the conclusion with a plain array of source links. Keep the implementation note accurate and add a regression test for any change to combat.

These are known gaps. A missing warning does not prove that a mechanic is accurate. The separate [patch archive](patch-history.md) tracks gaps in article extraction and change history.

The review records live alongside the model in [heroes](../hero-coverage.js), [augments](../fight-scope.js), [items](../item-coverage.js), [crests](../crest-coverage.js) and [Eternals and minor blessings](../blessing-catalog.js).

- [Hero interactions](hero-interactions.md), [support mechanics](support.md) and [rotations](hero-rotations.md) cover the roster. Every hero has a [scope note](../hero-coverage.js). [Augment coverage](../fight-scope.js) distinguishes timed rules, existing build rules and missing mechanics.
- [Item effects](fight-items.md), [crest stages](crest-paths.md) and [Eternals and minor blessings](fight-blessings.md) include source notes and assumptions. Item and crest effects depend on the equipped stage. The fight does not spend gold or evolve gear.
- [Roster tests](../test/hero-coverage.test.js) check the coverage inventory. [Interaction tests](../test/hero-combos.test.js) exercise order, timing, interruption, targeting and expiry.

### Linked abilities

The selected fight records active interactions. Choose **All ten** to see how isolation, crowd control and overlapping areas affect the same hero in a team fight. A completed channel records reaching the end, even if the target escaped.

- [Murdock, Skylar and GRIM.exe](attack-chains.md) track charged shots, takedown resets, beam hits, missiles, marks and spell blocks.
- [Morigesh](morigesh.md) can only use Curse on the hero she marked. [Khaimera](khaimera.md) waits for melee range before Unleash and normally finishes its attacks before channeling Cull. Invigorate responds to control or health below 60%.
- [Aurora](aurora.md) freezes enemies before the explosions. [Howitzer](howitzer.md) charges rockets, fires salvos and checks mine positions. [Narbash](narbash.md) heals allies in range and must keep channeling for the final stun.
- [Phase](phase.md) links first when possible, then prioritizes sharing Hyperflux before channeling Energy Lance. Her link can break on separation or death.

### Yurei and Murdock

[Yurei](yurei.md) can close the gap, consume marks to reset her dash, hit several heroes and transfer damage through spirits. [Mutilator and Infernum](fight-items.md) add damage based on the opponent’s health.

Murdock’s Buckshot loses up to half its damage with distance and shreds 15% physical armor for four seconds. The [model](../combat-effects.js) assumes linear falloff out to 1,550 units and omits knockback. The [Static Trap model](../static-trap.js) uses a placement roll. A trap that lands stays at its original location for 40–60 seconds by rank. After arming, it checks for grounded enemy heroes every 0.125 seconds, including later arrivals. The first hero within the estimated 150-unit radius consumes it. A spell shield can block both damage and root at that moment. Sting Operation increases the radius to 180 and the charge limit from two to four. The model assumes sequential recharge and replaces the oldest trap at the three to five trap placement limit. See abilities 73268–73269 in the [1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json) and [patch 1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19).

### Kira’s Dusk

The ability card shows the [1.19.1 initial hit and stack damage](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) separately. A marked enemy takes the base once, plus one stack amount per mark. Only the stack amount scales with [15% bonus physical power](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18). At rank one and zero bonus power a single mark gives 45 + 7 damage before amplification and armor.

The [simulation](../combat-effects.js) tracks marks per attacker and target. [Mercy adds three marks](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes). A damaging basic or Purge pulse adds one mark. [Purge](../hero-combos.js) checks which enemies are within the estimated 800-unit radius every 0.25 seconds for 2.5 seconds. Each pulse can crit and apply Blight without an aim roll. The model assumes each hit refreshes the 3.5-second timer and each existing mark amplifies damage by 0.75%. With a marked focus target, Dusk hits all living marked enemies outside stasis without a separate aim roll. An unblocked Dusk slows by [30% for 1.5 seconds](evidence.json#L518). The model assumes Dusk clears those marks. A credited kill resets its cooldown and refunds [35% of the mana cost once per cast](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). Takedown effects such as Amulet of Chaos resolve on each kill. The single Dusk refund then stops at maximum mana. See ability 73209 in the export above and the [combat tests](../test/fight.test.js).

### How aim works

The aim setting gives the [fight simulator](../fight.js) a hit chance for basic attacks and aimed abilities. Even at 100% aim, a hero can move out of an area before impact, interrupt a channel or use a spell shield. Critical hits use a separate chance.

| How the simulator checks a hit | Examples |
| --- | --- |
| The ability locks on to a selected hero without an aim roll. | Kallari’s Shadow Dance, [Khaimera’s Ambush](khaimera.md), [Morigesh’s Mark](morigesh.md), Revenant’s Reckoning, [Eden’s Talon Drive](eden.md) and [GRIM.exe’s GTFO](attack-chains.md#grimexe). |
| Position determines who is in reach. Each target keeps their own defenses. | Adele’s Royal Flourish, Bayle’s Dire Howl, Boris’s Primeval Roar, Faith’s Benediction, Feng Mao’s Hamstring and Scarlett’s Ashen Vow. Rampage’s Rumble and Renna’s Abyssal Rift recheck distance on each hit. |
| One aim roll covers a whole swing, blast, landing or placement. | Drongo’s Gag Grenade impact and Shrapnel Cannon, Greystone’s Assault the Gates, Feng Mao’s Earth Shatter, Riktor’s Shock Therapy and Skewer, Sevarog’s Siphon and Subjugate. Legion aims Saturation Charge once, then mine positions determine each blast. |
| Different parts of a skill can use different rules. | Akeron aims each regular Hellfire shot. The extra bolt homes in on the selected enemy. Crunch aims the Right Crunch jab, while its Turbo uppercut checks the chosen enemy’s distance. [Terra](hero-rotations.md) spins first, then aims each forward strike. |

The [area tests](../test/area-aim.test.js), [targeting tests](../test/targeted-areas.test.js) and [spin and swing tests](../test/spin-and-sweep.test.js) check these model choices.

### Fight assumptions

The following are simulation choices. They can differ from a player's build, movement and timing.

- Each trial starts from the entered health percentage, full available mana and ready skills. Every eighth of a second the simulator applies ongoing effects and shuffles initiative. Default targeting favors nearby low-health enemies. The next eligible ability gets priority over a basic attack. The usual gap between abilities is 0.75 seconds, with a 0.25 second delay before another basic. A spell with no usable event or a sub-second cooldown is generally omitted. When one hit represents several projectiles, they can land or miss together.
- Heroes approach until in attack range. Each team can enable [kiting](movement.md#kiting-in-simulated-fights) to keep ranged attackers near 90% of range. Basic attacks slow walking on both teams, even with kiting off. Automatic Blink closes distance for melee outside attack range and retreats below 30% health for ranged. Akeron, Yurei and Khaimera save it when [Web Shot](https://www.predecessorgame.com/en-US/news/patch-notes/v1-9-2-patch-notes), Severance or Ambush already covers the gap. Blink moves up to 700 units once, with a separate [Phase cooldown](phase.md). Hovering prevents ordinary melee swings. Ranged abilities can still connect. Escape breaks contact for 0.5 seconds. Cliff cover breaks contact once for 1.25 seconds below 40% health. In the jump pad scenario each fighter can instead retreat 600 units once below 40% health. During the estimated one-second lift they cannot attack or be targeted by melee. Ranged attacks can still connect. Evasive jumps lower incoming basic hit chance by 10 percentage points while free to move. These are adjustable scenarios. No map collision, vertical aiming, actual jump trajectory, platform routing or flank geometry is simulated. See [movement sources](movement.md) for the separate reference values.
- The [range conflict](hero-stats.md) for Adele and Shinbi uses the community wiki's 250 and 300 units in the simulator only. Steel and TwinBlast have flat basic text in the export. For these two, the simulator estimates level growth by scaling the listed starting damage by current base physical power divided by level-one base power. The item contribution is calculated separately. Reloads and some multi-hit, projectile and on-hit multipliers are incomplete. [Wukong](wukong.md) can switch stances to chase, guard or push. Clone attacks lack independent movement, health and targeting.
- [Eden](eden.md) can switch stances with Zero Shift in Auto. Limit Break starts at [rank 1 for free](skill-orders.md#limits-and-overrides), with paid upgrades at levels 6, 11 and 16. It needs 300 Heat. The model uses per-hit Heat for abilities and Plasma Claws. Ranged basic Heat, decay and melee timing remain estimates.
- The simulator checks [Vermis and its blessings](blessings.json) against the current target. Three basic hits within 2.5 seconds trigger Vermis. Mechadrive refunds 10% of remaining Secondary cooldown on a basic hit where a Secondary is cycling. For Eden this can advance the next Zero Shift in Auto. Breach reduces physical armor for four seconds after a damaging Ultimate. [Limit Break Echo](augments.json) resets basic abilities in the current stance.
- Entered stacks and active build bonuses describe the initial build. Some persist for the full fight. Timed logic covers selected [combat effects](../combat-effects.js), [item triggers](../fight-items.js), [hero abilities](../yurei.js) and [crests](../crest-combat.js). Other stats may still apply. The warnings in the panel highlight known gaps and cannot enumerate every missing interaction. In particular, area hits, crowd control, stance changes, projectiles, healing targets, passives, cooldown resets and multi-hit abilities are partial.

The [tests](../test/fight.test.js) check repeatability, health and cooldown interactions, stance behavior, effects and roster coverage. For the same data and settings, a fixed sequence of random numbers lets you revisit a fight. A new data snapshot or simulation change can change the result of a saved match.
