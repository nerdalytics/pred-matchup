# Choosing a build

Select a hero on either team and tap **Find build**. Choose an enemy hero to see how they could counter your team. In **Heroes**, a test hero can stand in for you without changing the scoreboard.

## During play

- **Fill gaps** adds the suggested draft choices, crest and items. **Draft only** and **Items only** apply just those choices. Recorded purchases stay in their slots, including components. A starter or intermediate crest stays equipped, with a suggested evolution shown separately.
- Replace a suggestion as soon as the player buys something else. [**Review build**](../build-context.js) keeps the existing proposal until you choose **Refresh suggestions** or clear it. **Record current picks** confirms all remaining suggestions for that hero.
- The **?** button hides explanations. Turn them back on to review why the build editor chose each item. **Compare from scratch** previews a fresh build without changing the hero.

The [quick build](../build-selection.js) chooses an augment, an Eternal, its two blessings and a crest. It [ranks purchases](../item-priority.js) again after each item. It considers [stat gains and ability scaling](../item-impact.js), role, allies, opposing threats and existing equipment. Items from multiple classes can suit the same hero. For attack-focused builds the ranker weighs four seconds of basic attacks against an ability rotation. This is a ranking assumption. The simulator uses attack timing for each hero. The gold total uses full item prices before recipe credit.

Damage type determines which armor reduces a hit. The [ability ratios](../data/scaling.json) determine which purchases make that hit stronger. For example, Akeron’s Crushing Maw deals physical damage and benefits from bonus physical power, magical power and bonus health. The [item ranker](../item-impact.js) weights penetration by the estimated damage of each type. A melee hero with health scaling gets the same one-time bonus for combining health with either useful power stat.

[Stacking purchases](early-items.md) get more time to grow in the first few slots. Check **Stacking opportunities** in the player editor for the exact triggers. Enter earned stacks separately.

## Planning for early recalls

Open **Purchase costs** in a build or tournament result. Each row gives the cheapest starting part, the fee to finish the item and its full cost. An early trip to base with 500 gold buys a Shortsword toward Imperator, but it buys nothing toward Oblivion Crown.

| Tier 3 item | Cheapest start | Largest single payment | Finish fee | Total |
| --- | ---: | --- | ---: | ---: |
| Lightning Hawk | 350 | Sabre, 650 | 450 | 3,100 |
| Imperator | 350 | Greatsword, 1,200 | 950 | 3,400 |
| Oblivion Crown | 1,150 | Two Potent Staffs at 1,150 each, plus an equally large finish fee | 1,150 | 3,450 |

The [ordering rule](../purchase-costs.js) works from the [parts and fees](../data/recipes.json) and [shop prices](../data/items.json). It keeps the chosen six items and reserves the stacking and evolution slots first. For the other slots, it favors a cheaper starting part. When starts cost the same, it favors recipes that spread spending across smaller payments. A lower total price breaks the next tie. Equal costs keep the original relative order.

Each base component counts once per copy. An upgrade adds just its fee. To give larger payments more weight, the planner multiplies each payment by its share of total gold and adds the results. This estimates how difficult it is to spend gold on an early recall. It assumes room to buy components and makes no prediction about actual recall times, ganks or the combat value of an individual component. [Tests](../test/purchase-costs.test.js) cover the full catalogue and a Grim.EXE build.

## Change purchase order

Drag an item in the player editor, Heroes inventory or quick shop. An occupied destination shifts the intervening items one slot. An empty destination leaves a gap at the starting slot. Use the left and right arrow keys on a focused item for one step at a time. **Undo** restores the previous order.

[Reordering](../item-order.js) keeps dashed suggestions, confirmed items and recorded counters intact. [Progression](build-progression.md) uses confirmed purchases first, then proposed purchases. Moving a proposed stacking item earlier among the other proposals can give it more stacking time. A measured count always wins.

## Sort items by goal

Open **Find build → Build profile**. Keep **Hero fit** for the usual matchup recommendations or choose a specific goal. Changing the profile stops an active search and rebuilds the preview around recorded purchases. Apply it when you want to update the scoreboard.

The [fit labels](profile-fit.md) show how well the hero’s abilities, stat scaling, confirmed augment and lane suit each goal. For example, Carry Murdock gets **Good fit** for Anti-tank and **Poor fit** for Tank. **Neutral** leaves room for a matchup-specific choice. Select a goal to read the reason. You can try every profile.

The profile follows the selected hero and game mode. The same goals are available in **Sort items** and **Sort suggestions**. The shop compares each item with the gear in the selected slot. With all six slots full, suggestions check each eligible slot and name the item to sell. Sorting an item list never changes equipped gear.

| Goal | What the change measures |
| --- | --- |
| [**Anti-tank**](anti-tank.md) | Sustained damage against a durable target, including health-based damage, penetration and armor shred |
| **Overpower enemy** | Damage over the selected fight duration, including basic attacks between casts |
| **Burst damage** | Damage in the first three seconds |
| **Sustain** | Personal HP recovered per second through regeneration and damage dealt, less modeled self-damage |
| **Tank** | Effective HP over the selected fight duration from health, both armor types and health regeneration |
| [**Support**](support-profile.md) | Healing, shielding and damage prevented per second for one nearby wounded teammate |
| [**Utility**](utility-profile.md) | Points for ability haste, cooldown refunds, spell shields and answers to known threats |
| **Survive burst** | How much more or less of the opponent’s three-second attack you can withstand, using maximum health, modeled shields and damage mitigation |

For example, a swap that loses damage can still improve durability. Check the opponent and time above the list. A positive damage change of 10% means the estimated rotation deals 10% more damage against that target. It says nothing about your odds of winning.

[Tank](../goal-score.js) estimates how much incoming damage would exhaust your health plus in-combat regeneration. It weights physical and magical armor by the known enemies’ estimated damage against an unarmored target. True damage bypasses both. With no damage estimate, the split is half physical and half magical. A longer fight gives regeneration more time to help. The estimate excludes personal shields and healing from attacks.

Tank, Support and Utility consider the whole opposing team, even when you selected a duel. Support is a goal any hero can use. The **Support role** determines [farm and purchase assumptions](build-progression.md#opportunity-assumptions) independently of the selected goal.

[Anti-tank](anti-tank.md) has its own target selection. The remaining [comparisons](../goal-score.js) use a preferred attack target, then a selected duel opponent, a named ability target or the opposing hero in the same lane. Otherwise it averages the known opponents. With no opponents entered it uses the target health setting and zero armor for attacks, or an even physical and magical damage mix for defense. Build profiles and Draft use level 18. The in-game and test-build shops use the entered levels unless you choose the level 18 comparison.

The [swap rules](../item-priority.js) require at least a 1% gain in damage or durability, 1 HP/s for Sustain, 1 aid/s for Support or 1 point for Utility. Losing a unique counter, an evolved item or recorded item stacks keeps a swap in **Compare only**. Switch to **Hero fit** in the shop or **Best match** in suggestions to leave goal sorting.

These are quick estimates. They hold target health fixed, use the strongest damage row per trained skill and assume uninterrupted attacks. They include selected on-hit effects, critical hits and armor, but omit misses, mana limits, crowd control, combo timing and many conditional effects.

Sustain measures potential recovery before the full-health cap. For example, Marrow converts some extra damage into healing, and that fraction grows as the attacker loses health. The estimate uses the entered health percentage, assumes modeled sources of Blight stay active and excludes healing given to teammates. Use **Find best build** for a fight comparison. The [goal tests](../test/item-goals.test.js) include Murdock against Akeron.

The [quick estimate](../goal-score.js) includes Solarblade damage and recovery, expected damage on abilities that can crit, and approximate cooldown savings from Ashbringer, Alternata, Timewarp and Volcanica. It assumes a steady stream of basic attacks and uses damaging casts to estimate how many Solaris charges can be spent. It does not schedule each hit. The [fight model](../data/fight-items.md#ashbringer-and-solaris) checks actual hits, misses, cooldowns and whether a charge is ready.

For [Faith’s Libellus](../data/faith.md) and [Kwang’s Energized bolts](../data/hero-refunds.md#kwang--strike-of-the-heavens), the quick estimate assumes one basic attack follows each damaging cast, limited by available attacks. It counts separate magical damage without a critical multiplier and estimates the basic cooldown refunds from the unmodified cast rate. The fight resolves stacked charges, missed attacks, shields and expiry. It only grants a [Flow State](../data/hero-refunds.md#zarus--flow-state) reset on a credited takedown. The quick estimate assumes none.

For a trained Mercy, the [quick comparison](../goal-score.js) assumes each shot damages a hero. It applies [Bringer of Mercy](../data/hero-refunds.md#kira--bringer-of-mercy) before Ashbringer on that shot, then uses the estimated time between Mercy casts to model refunds on other abilities. Only the augment affects the ultimate. The [comparison test](../test/item-goals.test.js) checks damage and healing against a timed fight. Quick comparisons keep the target alive, so they use Sparrow’s entered Endless Hunt stacks. Only timed fights can earn additional stacks and resets.

[Imperator’s Precision](../data/critical-damage.md) makes extra crit chance worth more. With Ashbringer, Solaris and Imperator, Kira has 60% crit chance before other bonuses. For a basic hit worth 100 before armor, Precision raises the average from 130 to 148. At that crit rate [Ashbringer](../data/item-refunds.md) removes an average of 10.4% of the time left on each running basic ability cooldown per full-strength hit. Crit damage itself has no effect on the timer.

## Comparing builds

Changing your profile gives you a **Quick build** immediately. **Find best build** runs simulated level 18 fights in a [browser worker](../build-worker.js). Tap **Stop** to return to the starting build. Under **5v5 wins**, the first count belongs to your starting build and the second to the recommendation. If nothing beat your build, the numbers stay the same. A change to a crest or a draft choice can win even when all six items stay the same.

Open [**Progression**](build-progression.md) for purchase times, starting stacks and evolutions under three farming scenarios. Both teams follow the same rules. Recorded counts, including zero, take precedence. Clear a counter to resume estimation. Applying a suggestion leaves the estimates out of the match.

The counts under **5v5 wins** show how many distinct Eternals, blessing pairs, augments and crests the search tried. Open **Compare builds** to see the finalists. Each row lists the crest, augment, Eternal and both blessings under the item icons. Tap one to inspect its items, crest, Eternal, blessings, augment and interactions. The apply buttons use the build you are viewing. **Back to best** restores the recommendation. To compare six purchases you’ve already entered against alternatives, choose **Compare from scratch** and run the search. This preview keeps your current gear in the comparison and leaves the match unchanged.

### How do published rankings affect my build?

Only **Find best build** requests [published finalists](../published-rankings.js). Burst, Sustain, Support and Anti-tank use their corresponding rankings. Tank uses both Tank rankings. Survive burst uses Tank 1v1. Hero fit, Overpower enemy and Utility use Overall. Each known opponent in the selected fight also contributes Counter builds for your hero. Missing or outdated rankings leave the local search available.

The [adapted builds](../build-finalists.js) keep your role, recorded gear, draft choices and progress. They keep stacking purchases in their original slots when possible. A published score describes a different set of fights, so every candidate competes on the same live trials. Equivalent candidates share one entry. **Compare builds** labels the source of each tournament finalist.

The [fight cache](../build-fight-cache.js) keeps results for up to four recently searched heroes in this browser when IndexedDB is available. Each 5v5 and each selected fight counts separately. Reuse requires the same balance and simulator, projected participants, seats, fight settings, tactics, seed and initiative. Changing the duel opponent can reuse unchanged team trials. Clearing site data removes these results along with other local data.

### Which combinations get tested?

Under each tested finalist, expand **5v5 · Crits & cooldowns** to see averages from its team fights. The same breakdown in the selected fight uses the current level and gear settings. Read the seconds saved alongside the total casts. For example, a hero who dies during a shortened wait can finish with the same cast count. [Hero cooldown rules](../data/hero-refunds.md) and blessings also affect casts. The seconds shown include only reductions from items.

The [search](../build-search.js) considers items from different classes and checks [interactions](../synergy-rules.js) against the hero’s kit. For example, Ashbringer can help Kira cast Mercy sooner and trigger Solaris again. The search can try both items together even if neither would earn a slot on its own. If Ashbringer is already recorded, one open slot is enough to test Solaris.

- For up to six pairs, the [combination search](../build-combinations.js) tries rebuilding the remaining slots around the pair and fitting it into the original build. It can combine two pairs on a promising build. Recorded purchases stay in place.
- The search tests up to six single-item swaps. When damaging spells scale with both powers, the last swaps can test a power missing from the first candidates. This uses the same slot rules and trial budget. The winning build can still favor one power or neither.
- Other challengers include crest and draft variations, and purchases that respond to projected opponent gear. With known opponents, two more builds use estimates for a short attack rotation and a longer exchange.
- [Alternator](https://pred.gg/items/alternator) increases alternate ability damage by 15%. For Wraith, that applies to Knock, Knock! with either damage type. Physical penetration helps the physical shot. Mystic Marksman converts the shot to magical damage. Peekaboo!’s mark remains a separate effect. The [item ranking](../item-fit.js) estimates the extra damage per cooldown and skips non-damaging skills.
- The item set count ignores purchase order. The build count includes variations in the crest, Eternal, blessings, augment and purchase orders that change projected progress. A single build can contain several pairs. Its record cannot tell you how many wins one pair caused.

### How draft choices interact with gear

The [loadout search](../build-loadouts.js) uses the leading eligible item set to compare every open Eternal, hero augment and available final crest. Non-support heroes skip the two support quests unless you recorded one. Recording a starter or intermediate crest restricts the search to that path. The winning upgrade appears under **Evolve toward**. **Fill gaps** leaves your current stage equipped.

For each of the two leading Eternals the search tests all compatible pairs of blessings. It combines the strongest pair for each Eternal with the two leading augments and two leading crests. It then tries the strongest combinations on other promising item sets, including a community build when available. It can also rebuild the shopping list for a new draft. For example, an augment that removes the trigger for Lunaria gets a chance with different purchases. Each recorded pick stays fixed.

A low-ranked choice in the first round can miss a stronger combination later. Use **Compare from scratch** to release recorded picks for a preview. To investigate a particular synergy, enter the item or draft choice and leave the other slots open.

### How attack estimates work

[Grim.EXE and Plasma Blade estimates](../data/grim-estimates.md) account for repeated Assault shots, Sentry recovery and crit stacks earned on earlier hits. The [pair search](../synergy-rules.js) tests Plasma Blade with Imperator when compatible. Their benefit depends on available mana, time on target and the rest of the build.

The [candidate search](../rotation-estimate.js) compares one rotation plus one or four seconds of attacks against each opponent’s armor. It uses both TwinBlast bullets, three rounds per Lt. Belica burst, Steel’s alternating punches and the selected Eden stance. Melee Eden uses the [fight’s estimate](../combat-effects.js) of one attack per second. The comparison averages her four light strikes and one heavy strike. A timed fight can change stance or interrupt the chain.

The [cast estimates](../fight-profile.js) count repeated contacts even on abilities that cannot crit. Each projected opponent supplies its own maximum health and armor. The estimates assume a stationary target and count a complete cast where repeated hits are modeled. They combine effects that land together, such as Bayle’s eight strikes and final slam. Movement, misses, interruption and channel duration can change the outcome in timed fights.

For [Akeron](../data/hero-interactions.md), quick comparisons assume a target 200 units away and no Awakening. At rank five with no haste or magical power, [Hellfire](../akeron-scaling.js) fires ten regular shots and one homing shot. The estimate applies 100%, 80%, 60%, 40% and then 20% per hit to the same target. This gives 260.4 damage before armor. Web Lash uses the hero hit and excludes the terrain leap. Crushing Maw receives its 35% close bonus. Consume reaches a bite after one pull. Roar of Torment pushes the target out of reach after four ticks and removes the bite. The [regression tests](../test/hybrid-estimates.test.js) compare both estimates with isolated timed casts.

[Adele’s true damage and magical on-hit bonuses](../data/attack-chains.md) contribute separately from critical damage. The model assumes a full burst for Pulsefire Rounds. [Zinx](../data/support.md) gets both Bad Medicine impacts against a stationary target. The [quick comparison](../goal-score.js) spreads shots evenly across the time window, counting only the part of each three-second burn that can land before it ends. In a three-second window that averages half of each burn. The fight tracks each actual impact and expiry.

### Community comparisons

The [patch 1.19 snapshot](../community-cores.js) comes from Pred.gg’s default hero pages, including [Kira](https://pred.gg/heroes/kira) and [Wraith](https://pred.gg/heroes/wraith). It covers 57 heroes. The [importer](../scripts/build-cores.mjs) selects the most played three-item core displayed for each hero. It also keeps the highest win rate among displayed cores with at least 50 matches if it beats the most played core. The sample threshold limits small-sample outliers. The site’s visible filters and form values disagree, so we make no claim about role or queue.

The search keeps compatible purchases and fills open slots around those three items. The displayed Pred.gg rate belongs to the three-item core. The simulated wins belong to our completed build. Community figures never increase a build’s score. A popular build and an unusual combination have to win the same fights.

At patch review, run `node scripts/build-cores.mjs` to refresh the snapshot or pass a folder of saved public hero pages named by hero ID with a `.html` extension. The importer checks the patch family against [the archive](../data/archive.json) and writes only after the entire roster parses. Run `node --test test/community-cores.test.js` to check the data. Browsers load the bundled snapshot without sending match details to Pred.gg.

### How the search ranks builds

Every build faces the same opposing lineups and seeds in each round. The search fills missing gear and draft choices for other heroes. [Unknown heroes](../fight-profile.js) are sampled for each pair of trials. Reversing which team gets the first random draws reduces side bias.

1. Test each candidate in six opening trials per matchup. Use the strongest distinct item sets for another round of combinations. For an explicit profile with a positive starting estimate, a recommendation must retain at least 80% of that estimate under typical progression. Builds below this threshold can still appear in the comparison.
2. Run 16 fresh trials per matchup for the starting build, up to three leading challengers, a changed item set when available, the strongest eligible alternatives for each draft field and crest, a representative for each tested pair, compatible community builds and any six-item reference. Each side gets four conservative, eight typical and four strong trials. Identical builds share a result. Rank by 5v5 wins, then draws.
3. On a tie, weight the 5v5 score three times as much as the selected fight. A change must improve that average by more than one point and improve a majority of trial pairs without reducing the 5v5 score. If the selected hero is outside the chosen fight, use an automatic duel.

The [fight score](../fight.js) gives half its weight to the result and the rest to surviving heroes and remaining health. A complete tie scores 50 out of 100. Leads at the time limit count as wins. These results describe a small sample of team fights. They cannot establish a full-match win probability or the best possible build.

The search covers a limited set of combinations. Missing gear, [partial effects](../data/combat.md) and player decisions can change the outcome. The same inputs and software version use fixed seeds. Run the [regression tests](../test/build-search.test.js) with `node --test test/build-search.test.js test/build-loadouts.test.js test/build-synergies.test.js test/ability-on-hit.test.js`.

## Build tournaments

[Build tournament](../GUIDE.md#compare-builds-across-the-roster) offers shared Endgame standings, separate [goal rankings](#evolutionary-search) and [runs on this device](#local-sandbox). The tournament generates builds independently of your personal saves, current draft and daily Ranked form.

### Endgame

GitHub publishes one complete [generation](../endgame.js) at a time. Generation 0 starts with 20 distinct legal builds for each hero in their first listed role. The [generator](../endgame-candidates.js) draws items from the shop and selects a crest, Eternal, two blessings and an augment. Fixed seeds make the selection repeatable. The opening field uses no predefined profiles.

For generations 1 through 200, each hero keeps its ten highest-scoring builds and adds ten new challengers. The top three builds rotate through a one-item swap, a two-item swap and a stacking item change. Each also tries a different draft change. Two of these builds can [combine items and draft choices](../evolution-breed.js) with other survivors, looking first among the top five. At least two challengers come from fresh shop draws. Extra draws fill any slots left by unavailable or duplicate changes.

Each hero keeps a record of every tested item set and draft, including eliminated builds. Reordering the same six purchases cannot earn another trial. By generation 200 each hero has tested 2,020 distinct builds.

Each build faces all 20 builds of every other hero. A [pairing](../tournament-engine.js) runs six duels at level 18, minute 30. Both sides use the same farming rate for each of three projections, with both initiative orders at each rate. Both sides kite on open ground with 80% aim and automatic Blink. The simulation leaves out minions and teammate synergies, and [partial or missing effects](../data/combat.md) can skew the rankings.

Only Endgame extends a duel when both heroes survive 20 seconds. They disengage for 10 seconds. Health and mana regenerate, cooldowns advance and ongoing effects keep ticking. In Endgame, Raiment of Renewal restores 3% of missing health per second once the wearer has gone five seconds without dealing or taking hero damage. A lingering burn can delay that recovery or finish the duel. Timed bonuses from augments and crests keep their original expiry times. [Starting charges](../data/fight-items.md#starting-charges-and-recovery) apply only once. Malice and Pendulum recover during the break. Repositioning awards no movement charges.

If both heroes are still alive after the break, they re-engage with their current health and resources for up to 20 more seconds. The entire duel counts as one fight. The sole survivor earns one point. If both survive or both fall, each earns half. Remaining health never breaks a tie.

With 57 heroes, one build faces 56 × 20 opponents in 6,720 fights. Each pair of heroes contributes 20 × 20 build pairings. Ten returning builds on each side already have exact results against one another, so later generations simulate only 300 of those 400 pairings.

| Generation | Pairings scored | Pairings reused | New fights for standings |
| --- | ---: | ---: | ---: |
| 0, initial field | 638,400 | 0 | 3,830,400 |
| Each of 1–200 | 638,400 | 159,600 | 2,872,800 |

[Standings](../endgame-view.js) show the top ten builds per hero. Their scores include all opponents from the current generation, even those eliminated at the end. Earlier generations contribute no extra weight. Ties preserve the original order, so a challenger must beat a returning build to displace it.

| Build statistic | What counts | With 57 heroes |
| --- | --- | --- |
| Eliminations | Wins plus double knockouts | All 6,720 fights |
| Survival | Wins plus draws where both heroes survived | All 6,720 fights |
| Score vs #1 builds | Wins plus half the draws against each other hero’s top build this generation | 56 × 6 = 336 fights |

**Improvements by generation** needs a separate check because half the opposing builds change each generation. When a challenger takes first place, it and the highest-scoring returning build each face every other hero’s current #1 build in six fresh duels. Both finalists use the same new random seeds for each opponent. With 57 heroes, that adds 336 fights per finalist, or 672 per new leader. The new leader’s card shows both scores. Only a higher score for the challenger confirms an improvement. Ties and losses leave it unconfirmed. These extra fights never affect the standings, build statistics or selection of survivors.

### Purchase and role rules

Each build has six distinct Tier 3 purchases with at most one member of each exclusive group. Upgrades come from progression. New builds put [stacking and evolving items](../item-growth.js) first to give them more [time to grow](../progress-timeline.js). [Recipe costs](#planning-for-early-recalls) determine the order of ordinary purchases. Manual purchases retain their order.

Tournament [loadouts](../tournament-loadouts.js) use the selected role for crest eligibility. The eight finals on the Consort and Guardian gold quests, including Pygmy Dust, are available only in Support. The duel projections omit the minion income penalty for farming with a support crest. Support builds also skip Manta Scythe because a tournament starts with no confirmed purchases. You can still equip items manually in **Heroes**.

### Local sandbox

Choose **Run on this device** for a separate experiment. The three duel pools use a single exchange with a health-percentage tiebreaker. Changing the timer or the opponents can change which build leads. The device does not contribute matches to shared Endgame.

The browser downloads the [Odin Wasm module](odin.md) when a compatible local duel pool starts. Reading published standings, preparing builds and using custom goals all work without downloading it. The original JavaScript simulation handles unsupported settings and browsers.

**Hero fit** and **Nine profiles** compare [quick builds](../tournament-pool.js) for each hero’s first listed role. **Cumulative duels** uses the [local schedule](../tournament-stream.js). Each round adds one build per hero. Every completed round covers all cross-hero pairings among the builds introduced so far. The field grows with each round and earlier opponents keep counting. With 57 heroes, the first round has 1,596 pairings or 9,576 fights. The second brings the total to 6,384 pairings. These rounds stay on your device.

The local search starts with named profiles, then [explores](../tournament-candidates.js) item synergies through round 20. Mages try up to two magical lifesteal variants. Each subsequent generation adds ten challengers per hero based on the completed standings. **Improvements by round** counts only a new build that beats the strongest earlier build for its hero against the same expanded field. The margin is in percentage points.

A [browser checkpoint](../tournament-store.js) saves the candidates, schedule position and scores. The worker waits for each commit. Pausing can drop unfinished work since the last commit. Another tab cannot overwrite newer progress. The browser caps [detailed results](#local-results-and-storage) while preserving progress. Use **Finish one round** to pause after adding one challenger per hero. The command-line runner continues up to the round requested with `--rounds`.

## Evolutionary search

Choose **Builds → Build tournament → Run on this device → Custom goal search**. Select one hero or the roster and a role. Auto uses each hero’s first listed role. That role stays fixed as the build changes. Opponents keep their own first roles. Choose a ranking, then **Prepare search** to review the fight count. **Counter** and **All rankings** include every opponent by default. Picking a specific opponent limits only Counter.

The [search](../evolution.js) starts with distinct builds from the nine profiles. In each generation, all candidates face the same four trials. Most rankings rotate through opposing heroes. Tank 1v1 balances magical and physical threats in training. Counter rotates through one opponent’s winning builds. Each trial runs both initiative orders.

After the first generation, the [next twelve builds](../evolution-breed.js) keep two leaders and try one or two item changes, different crests, Eternals, each minor blessing, hero augments and stacking items. A crossover combines successful builds. At least one candidate explores the full legal shop independently. Duplicates leave room for more exploration. Choose 2–20 generations, including the opening profiles.

Each ranking trains separately. The [final test](../evolution.js) compares Hero fit with the two highest-scoring distinct alternatives from the last generation. It uses fresh random draws and gives equal weight to each opposing hero, or each opposing build for Counter. A paused export includes only finished rankings. Open a row to compare the training and final scores, see each opponent and try the build in Heroes.

### Counter by matchup

Kira against Steel and Steel against Kira are two separate searches. With 57 heroes, each can face 56 others, giving 3,192 matchups. A hero never counters itself.

Before testing Kira against Steel, the search finds Steel’s winning build in each of the other nine rankings. It runs each of those rankings once for Steel’s first listed role and reuses the winners for everyone facing Steel in that run. Even a Counter-only run includes this work. The highest final score wins each ranking. Ties favor Hero fit, then the challenger with the higher training rank.

Each winning build brings its six purchases, crest, Eternal, two blessings and augment into the duel. If a build wins several rankings, it counts once. Each Counter finalist gets nine fresh pairs of duels. It faces every distinct winner once before cycling through them again. The search averages the results against each build first, then gives every distinct build equal weight.

In the results, select **Counter**, choose the opponent and search for your hero. Expand a finalist to see which enemy builds it faced, which rankings they won and how it scored against each.

### Reading the scores

The [scenarios](../evolution-fights.js) award up to 100 points. A win earns the full fight-result component and a draw earns half. At the time limit, surviving heroes and remaining health decide the result. Scores reflect the goal, the builds sampled and the simulator’s [coverage](../data/combat.md). They do not predict a match win rate or prove a global optimum.

| Ranking and CLI goal | Fight | Points |
| --- | --- | --- |
| Overall · `overall` | Duel against Hero fit | 70 result, 30 normalized health advantage |
| Counter · `opponent` | Separate duels against each opponent’s winning builds | Same as Overall |
| Anti-tank · `anti-tank` | Opponent uses its Tank profile | 50 result, 50 enemy health removed |
| Burst · `burst` | First 5 seconds | 50 result, 50 enemy health removed |
| Sustain · `sustain` | At least 30 seconds | 50 result, 25 health left, 25 self-healing |
| Support · `support` | 2v2 with both opponents targeting the ally | 40 result, 20 ally survival, 40 healing and shield capacity granted to that ally |
| Tank 1v1 · `tank` | Solo duel, including offlane | 40 result, 20 survival, 20 health left, 20 damage absorbed |
| Tank 2v2 · `tank-mixed` | Two attackers with complementary damage tags focus the tank | 40 result, 20 survival, 20 team health left, 20 damage absorbed by the tank |
| Comeback · `comeback` | Level 15, four purchases and reduced farming against level 18 with six | Same as Overall |
| Scaling · `scaling` | Level 6 at minute 8, 12 at minute 18 and 18 at minute 30 | Average of the three Overall scores |

Tank 1v1 shows separate averages against physical, magical and hybrid heroes. Tank 2v2 pairs a physical or hybrid rival with a magical mage and a magical rival with a physical marksman. Expand a build to see both attackers. [Hero tags](../data/heroes.json) guide pairing. Each [hit](../combat-effects.js) uses its own damage type and the corresponding armor after penetration. Absorption counts damage prevented by armor and shield capacity actually spent, capped at base health for scoring. Health lost earns no absorption credit.

Scaling buys only what the [income estimate](../progress-timeline.js) allows at the early checkpoints, including eligible mana components. Ordinary purchases follow the same [affordability rule](#planning-for-early-recalls) used for the full build. Stacking and evolving purchases keep their assigned slots. Buying a different item first can change the Scaling and Comeback results. The 30-minute test uses the completed inventory. These tests use standard progression with no live match observations.

## Export and publish tournament results

For a local sandbox run, start the [Node runner](../scripts/run-tournament.mjs) from the repository root with the [pinned Node version](../.node-version). It uses the same item combinations, progress model, duel code and seeds as the browser. No extra packages or database server are needed. Preview a run by omitting `--run`.

```sh
node scripts/run-tournament.mjs --mode fit
node scripts/run-tournament.mjs --mode fit --run
```

| Pool | Arguments | Scope with 57 heroes |
| --- | --- | --- |
| Hero fit | `--mode fit` | 57 builds and 9,576 fights |
| Nine profiles | `--mode profiles` | Up to 513 builds and 775,656 fights |
| Cumulative duels | `--mode all --rounds 2` | First two builds per hero and 38,304 fights |

The [worker pool](../scripts/fight-pool.mjs) prepares heroes and scores fights in parallel for every Node mode. The default uses the available logical CPU count minus one, with at least one worker and at most one per hero. Use `--workers 4` to limit the load or `--workers 1` for serial evaluation. Only the main process writes the checkpoint, in schedule order. You can change worker count when you resume. The browser uses the same [scheduler](../tournament-scheduler.js). Each worker has at most one slice in flight. Results return to their original positions before the tournament advances. Only the coordinator resolves imported scores, chooses the next generation and sends a checkpoint to the page.

In the browser, the coordinator also scores fights. The [worker limit](../tournament-helpers.js) leaves one logical CPU free when possible, with at most four scoring workers. Touch devices and devices reporting up to 4 GiB use at most two. The coordinator works alone on devices reporting at most 2 GiB or fewer than three logical CPUs, or when helpers are unavailable. If a helper fails, the coordinator can finish its pending slice. Pausing or leaving the page stops the workers. Only the latest committed checkpoint survives, and a second tab cannot overwrite newer progress.

Preview all ten rankings on your MacBook, including a separate Counter search for every matchup. Append `--run` to start.

```sh
node scripts/run-tournament.mjs --mode evolution --hero all --goal all --generations 3
```

Use `--goal opponent` to show just Counter. The export still includes the results needed to identify the opposing winners. Use `--hero kira` to search for Kira builds and `--opponent steel` to limit Counter to builds that face Steel. In `--goal all`, the opponent filter leaves the other nine rankings unchanged.

```sh
node scripts/run-tournament.mjs --mode evolution --goal opponent --hero kira --opponent steel
```

| Three generations, 57 heroes, Auto role | Counter matchups | Evaluations | Fights |
| --- | ---: | ---: | ---: |
| `--goal all` | 3,192 | 661,428 | 1,391,256 |
| `--goal opponent` | 3,192 | 661,428 | 1,391,256 |
| `--goal all --opponent steel` | 56 | 162,804 | 394,008 |
| `--goal opponent --opponent steel` | 56 | 11,604 | 24,408 |
| `--goal opponent --hero kira --opponent steel` | 1 | 2,859 | 6,918 |

These counts assume nine opening builds per hero. Each evaluation runs two fights, or six for Scaling. Check your preview for the exact workload.

For a smaller run, compare Terra offlane in a duel and against mixed attackers. Give each run its own path.

```sh
node scripts/run-tournament.mjs --mode evolution --hero terra --role Offlane --goal tank --workers 4 --out reports/solo.json --run
node scripts/run-tournament.mjs --mode evolution --hero terra --role Offlane --goal tank-mixed --workers 4 --out reports/mixed.json --run
```

Evolution exports carry the ranking settings, legal finalists, training scores and per-opponent test scores. Counter also records each opposing winner and the finalist’s score against it. Opening an export reconstructs the final scores without running fights. These scores stay separate from the six-fight records used by the other pools.

Use `--seconds 20` to match the default timer, or choose 5–60. Set `--out reports/another.json` for another run. The runner refuses to overwrite an existing export. Press Ctrl+C during preparation to stop before the first duel, or during a run to pause. Continue with `node scripts/run-tournament.mjs --resume --run` and the same output path. A changed balance, simulation or run setting prevents resumption. The runner stores progress next to the file in a private SQLite checkpoint and deletes that checkpoint after a successful export.

Open your finished JSON in **Builds → Build tournament → Open results file**. Local exports and checkpoints stay on your device.

### Automated rankings

[Verify Pred Matchup](../.github/workflows/check.yml) deploys the site with the latest verified tournament snapshot available. Routine page updates and daily Ranked refreshes can ship while duels run. Once the live checks pass on the current main commit, Pages requests the next missing [Endgame generation](../.github/workflows/tournament.yml). Each workflow publishes one generation and requests a snapshot refresh. The next verified deployment repeats this process through generation 200.

A push to main checks the [active tournament](../scripts/obsolete-tournaments.mjs) against the same snapshot key used to publish results. The coordinator records that key in the name of its prepared field artifact. A different simulation, gameplay balance or search configuration cancels incompatible work. A change to the website alone leaves scoring in progress. Pull requests cannot cancel a tournament. Missing or ambiguous keys leave the run alone. Queued requests check main again before they start scoring.

A push and a scheduled update can both request the same generation. [The request check](../scripts/tournament-request.mjs) serializes those decisions and skips queued or running work for the same main commit and generation. Failed and cancelled requests remain eligible on the next verified deployment, including the daily refresh. GitHub labels automated requests from `github-actions[bot]` as manual because they use `workflow_dispatch`.

When main advances during scoring, a request on the new commit shows **after #N** in its title if run #N is working on the same generation. It checks the latest release again after that run finishes. If that run published compatible results, the new request skips scoring. It requests a Pages refresh only if the matching generation is neither live nor already being attached. If Pages cannot confirm the live generation, the workflow restores the verified snapshot.

The workflow title identifies the initial field or the generation being scored. GitHub assigns a run number to each new workflow run. Retrying a job keeps that number. A job labeled **part** handles a slice of the same generation. Check **Select survivors** in the run summary for reused pairings, new fights, extra validation fights and the number of new leaders whose improvements were confirmed. A queued request checks the newest publication before starting, so an already published generation needs no new fights.

The [scoring jobs](../.github/workflows/score.yml) use the same [runner](../scripts/endgame-tournament.mjs) for every generation. Run `node scripts/endgame-tournament.mjs` with the following arguments. Use an existing working directory for `DIR`.

| Runner arguments | Work |
| --- | --- |
| `prepare DIR GENERATION` | Verify the previous generation’s checkpoint against its GitHub asset digest, or start generation 0. Write the field to `prepared.json` and the workers’ input to `scoring.json`. Report the field digest and partition indices. |
| `score DIR INDEX` | Score one partition and write `parts/part-INDEX.json`. With 57 heroes a fresh field uses 11 partitions initially and eight per later generation. [Partitioning](../scripts/endgame-partitions.mjs) divides the uncached pairings evenly, with at most 60,000 per job. Cache hits can reduce the number of jobs. |
| `merge DIR DIGEST` | Verify the prepared field and every partition. Combine the exact survivor scores with the new results. Rank the field, check new leaders in fresh duels and write `endgame.json`. |
| `stage DIR GENERATION` | Validate that checkpoint and write the public index and compressed standings to `DIR/site/data`. |

Open **Select survivors → Endgame performance** in the Actions summary to compare runners. The scoring window runs from the first scorer starting to the last one finishing. Runner-minutes sum the durations of scoring and selection, including leader verification. Setup, transfers and publication are excluded. CPU percentage uses process CPU time across all threads divided by elapsed time and the available vCPU count. Compare **CPU seconds per 1,000 fights** across generations to track computing cost independently of parallelism.

The workflow adds `--metrics` to `score` and `merge`. Each three-day `block-INDEX` artifact contains a separate `metrics.json`. Worker CPU times include projection and group both seats of a hero matchup. The summary ranks matchups with at least 16 newly simulated pairings. Cached scores contribute no fights. Missing diagnostics leave the verified score files usable.

The [publisher](../scripts/tournament-pages.mjs) creates a GitHub prerelease tagged `tournament-pages-v1-<key>-g<generation>`. The key depends on the balance, simulator and search settings. Both assets are public on GitHub.

- `endgame.json` lets the coordinator resume. It includes the ten survivors per hero, their aggregate standings, double knockouts, fresh duel scores, the improvement history, the tested build IDs and one score byte per pairing between survivors. It stays off Pages.
- `tournament-pages.json.gz` contains the [website snapshot](#website-snapshots-and-older-results). Ordinary deployments can restore this archive without running the simulator.

To retry missing work, run **Endgame tournament** on main with the generation field empty. If the verified site artifact has expired, run **Verify Pred Matchup** with its default inputs to test and deploy a fresh site.

### Goal rankings

[Goal rankings](../published-rankings.js) use a separate [release](../scripts/tournament-releases.mjs) and selection process. A missing ranking export starts an all-hero, all-ranking evolutionary search with automatic roles, three generations and a 20-second base duration. A matching export can serve every Endgame generation.

Eight [parallel jobs](../scripts/partition-tournament.mjs) split the opposing heroes among them. Each job finds the winners in nine rankings for its assigned heroes and tests every other hero against those winners. Assembly checks for missing, duplicate or incompatible results and restores the original roster order. Pull requests can compare an assembled export with a matching release and have no publication step.

The [rankings publisher](../scripts/publish-rankings.mjs) builds one JSON per general ranking and one per Counter opponent. Each Counter file includes that opponent’s finalists from the other rankings. The publisher checks the reconstructed rows against the complete export, then writes a ZIP of the individual files and a small index of their digests.

### Verifying compatibility

The [rules fingerprint](../scripts/tournament-version.mjs) hashes every local module reachable from [build generation](../tournament-pool.js), [Endgame](../endgame.js), the [duel evaluator](../tournament-evaluator.js) or [combat and search](../tournament-run.js). Keep the dependency one-way. Views can import rules. Rules must be usable without the views. For example, edit [purchase explanations](../item-reasons.js) to change wording and [purchase priorities](../item-priority.js) to change scores. Even a comment in a rules file changes its hash.

The [balance fingerprint](../tournament-balance.js) includes this rules version and gameplay data. It ignores artwork, display names, descriptions, citations and daily Ranked data. Item IDs settle tied scores. Combat uses some scaling labels as formula identifiers, so these labels count as rules. Keep [profile identifiers](../tournament-profiles.js) stable for saved runs and change [ranking labels](../ranking-labels.js) in the app. A new balance key starts Endgame from generation 0.

If only the catalogue changes, [the scoring cache](../scripts/endgame-reuse.mjs) can reuse a retained matchup from the same generation under the previous balance. Both builds, their three projected combat profiles, the scoring rules and the worker runtime must match. The search recomputes standings and selects the next field using the current balance. Matches involving an eliminated build have no stored score to reuse.

After changing a simulator dependency, regenerate the local fingerprint with `node scripts/tournament-version.mjs .`. Run `node --test test/tournament-version.test.js` to compare the fingerprint with the modules Node loads and verify that a presentation edit preserves the browser and release keys.

The optimized combat loop shares the rules identity of `15c139b` through one exact, replay-checked module graph digest. A different digest automatically gets its own identity. The catalogue still has a separate balance check. When reviewing optimizations, compare identical fields against a trusted baseline and check retained scores against a published checkpoint before sharing a rules identity.

#### Replaying a compiler sample

Node 26 runs the tournament. The optional [ScriptC](https://github.com/vercel-labs/scriptc) check compiles only the [duel scorer](../qa/score-endgame-sample.mjs). With ScriptC 0.6.1 and a native linker installed, run the following from the repository root.

```sh
dir=$(mktemp -d)
node qa/endgame-sample.mjs > "$dir/sample.json"
node qa/score-endgame-sample.mjs "$dir/sample.json" > "$dir/node.jsonl"
scriptc build qa/score-endgame-sample.mjs --optimization=speed -o "$dir/scorer"
"$dir/scorer" "$dir/sample.json" > "$dir/native.jsonl"
cmp "$dir/node.jsonl" "$dir/native.jsonl"
```

The [sample generator](../qa/endgame-sample.mjs) selects 256 pairings across the opening field. Pass a compatible `endgame.json` as its first argument to sample new pairings from the following generation instead. Reuse the same input file for every comparison. Each line contains wins, draws and double knockouts across the six fights for one pairing.

### Website snapshots and older results

The [website snapshot](../scripts/tournament-snapshot.mjs) includes the version 4 Endgame index, the latest standings, the version 1 goal rankings index, ranking files, their ZIP and a [read-only summary](../scripts/tournament-history.mjs). Version 1 in the snapshot tag describes the archive format. The site looks for the newest compatible snapshot and can fall back to an earlier complete copy. Ordinary page updates can ship even if no snapshot is available. If the balance changed, **View previous standings** can show historical leaders and their original scores. Those results stay separate from the current search. Older Endgame summaries retain their original 20-second timer. Summaries with `recoverySeconds` show the break and second exchange.

[Tournament notices](../tournament-notice.js) check `data/tournament-results.json` when the tab becomes visible or returns from the back/forward cache, at most once every ten minutes per tab. There is no timer. The browser revalidates up to 4 KiB of metadata with the HTTP cache. The first notice identifies the latest available generation, including generation 0. Later notices count generations since the last one viewed or dismissed. Local storage keeps this marker by page and balance. Playing locally leaves the marker unchanged.

**View results** and **View shared endgame standings** open the [latest standings](../published-endgame.js) on demand. The browser checks the index, then loads one compressed file from `data/rounds/<digest>.bin` if it lacks a verified copy. The HTTP ETag can change during an ordinary deployment. The SHA-256 digest identifies the actual file across deployments. The browser verifies the digest, balance, generation and data shape before caching a single compressed copy in IndexedDB when permitted. A missing index can fall back to a compatible cached copy. The file is limited to 1 MiB compressed and 2 MiB expanded. It contains the top ten builds per hero, their scores and the generation history. Version 2 of this file also includes double knockouts, results against each hero’s top build and the fresh comparison scores for new leaders. Opening it needs no earlier downloads or local simulation.

**Goal rankings** revalidates its own index on opening. The browser requests one ranking at a time, verifies its digest and balance, then stores it in Cache Storage when permitted. Selecting Counter waits for an opponent. A changed revision retires older cached rankings. If the connection drops while the app stays open, previously loaded rankings for the same balance remain available in browsers that retained the cache.

### Local results and storage

For Hero fit, Nine profiles and Cumulative duels, [exported results](../tournament-results.js) contain the rules and catalogue fingerprint, pool, duration, completion flag, builds and pairing records. Version 1 stores two build indices, wins for the first build and draws. Above 3,000,000 pairings, Every build uses version 3. It stores one byte per matchup in schedule order, encoded as base64. The low three bits count draws and the upper bits count wins for the challenger. Losses follow from six fights per pairing. The reader validates build legality and scores, rejects duplicate matchups and calculates the ranking from the records. Treat files as claims by the publisher. Validation cannot prove that someone actually ran the simulator.

The [tournament worker](../tournament-worker.js) accepts imported pairings for additional local fights. Opening a local results file selects that file for the current tournament window. For a CLI run, supply `--reuse reports/results.json` and use the same file when resuming an earlier checkpoint. The simulator scores any missing pairs. Reuse applies to standard tournament duels under matching rules and duration. Team fights, custom settings and live match progress need their own simulations.

A [lookup](../tournament-results.js) matches both heroes, roles, canonical items, growth positions, crests, Eternals, blessings and augments under the same rules and timer. It accepts both seat orders and reverses the wins when needed. A different enemy build, draft choice or stacking slot needs its own duel.

The portable Cumulative duels file format supports up to 16,000,000 pairings, 6,000 builds and 64 MiB. With 57 heroes, these limits cover the first 100 rounds.

The [active browser log](../tournament-retention.js) holds at most 5,000 detailed builds and 11,000,000 individual matchup scores. With 57 heroes it fits 83 builds per hero and 10,994,844 matchups. When another local round starts, each hero makes room for one new challenger. The weakest builds lose their detailed records first. Ties favor earlier entrants.

**Rank builds** compares the retained duels, with the original wins, losses and draws in either direction. Scores and evolution still use the full local field. The cursor, build identities, aggregate totals and improvement history keep all processed work, including retired builds. The saved schedule prevents repeats. Use **Export results** before trimming if you need a complete local matchup file.

### Archive local standings

After the limit, pause the run and choose **Export standings**. This [standings file](../tournament-standings.js) preserves the tournament schedule, aggregate scores, improvements and progress, including a partial round. Use **Open results file** to inspect it. **Continue from standings** is available for evolved schedules in a browser profile with no saved tournament. Continued runs keep recording aggregate scores.

To share a completed round in Git, keep the JSON separate from the website index. For example, from the repository root, check a round 80 download and archive it on a branch.

```sh
mkdir -p tournaments
cp -n ~/Downloads/standings-round-80.json tournaments/standings-round-80.json
node scripts/check-standings.mjs tournaments/standings-round-80.json &&
  git add tournaments/standings-round-80.json &&
  git commit -m "Archive local standings through round 80" -- tournaments/standings-round-80.json
```

The check validates the builds, counts, round boundary and compatibility. It cannot verify the individual duels. Committing a local standings file leaves the published Endgame generation unchanged.
