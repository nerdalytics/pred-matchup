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

[Preparing a tournament](../GUIDE.md#compare-builds-across-the-roster) freezes the duel duration and [quick builds](../tournament-pool.js) without reading personal saves or ranked form. The [full pool](../tournament-space.js) counts sets of six distinct Tier 3 purchases with at most one member per exclusive group and combines them with [roles and draft choices](../tournament-loadouts.js). Evolutions come from progression. A saved build’s gear and choices can recur naturally. Custom levels, recorded counters, consumable settings and manual ability orders are outside this search.

New tournament builds move [stacking and evolving items](../item-growth.js) ahead of ordinary purchases, keeping their relative order. This also applies when combining two parents or changing a blessing on a build that bought Manta Scythe last. **Timing experiment** marks a build that deliberately varies the purchase slot of a stacking item. Each trial earns its own score because [time spent stacking](../progress-timeline.js) depends on the gold spent before purchase. The [recipe costs](#planning-for-early-recalls) determine the order of ordinary purchases. Manual builds and previously scored orders stay unchanged.

Choose **Standard** to hide timing experiments or **Timing experiments** to see only those trials. The list shows each hero’s highest score in that group. Filtering leaves the opponents and recorded scores unchanged. Older builds with a late stacking purchase show the recorded slot even when the search changed a blessing or another part of the build.

**Remaining builds** identifies experiments in older runs. If the browser retained scores through the last generation, **Return to round** can remove the later opponents. The app [rebuilds each tally](../tournament-generations.js) from the earlier score bytes and checks the parent votes and improvement history before replacing the local checkpoint. An incomplete or inconsistent log leaves the save unchanged. A standings file alone cannot undo earlier opponents’ contributions.

Each [pairing](../tournament-engine.js) runs six level 18 duels at 30 minutes. Both sides use the same farming rate for each of three projections, with the action order reversed for the second fight at each rate. Both sides kite with 80% aim and automatic Blink. Fixed seeds make the results repeatable. A win earns one point and a draw earns half. The displayed score averages the fractions earned against each opposing hero. Matchup leads at the time limit count. A duel leaves out teammate synergies, and [partial or missing effects](../data/combat.md) can skew the rankings.

The [schedule](../tournament-stream.js) skips mirrors. A completed round covers every cross-hero pairing among the builds introduced so far. With 57 heroes, the first round has 1,596 pairings or 9,576 fights. The second brings the cumulative total to 6,384 pairings. Each round adds one new build per hero. Previously tested pairs keep their results. The full pool has 139,347,208,467,855,360 builds and would take about 5.72 × 10^34 fights with this catalogue. A partial ranking cannot establish an overall winner.

Tournament [loadouts](../tournament-loadouts.js) use the selected role for crest eligibility. The eight finals on the Consort and Guardian gold quests, including Pygmy Dust, are available only in Support. The duel projections do not simulate the minion income penalty for farming with a support crest. This rule covers starting builds, mutations, independent exploration, imported entrants and frozen tournament pools. Manual equipment stays editable.

### How the first 40 rounds work

The first nine rounds use the named profiles in each hero’s first listed role. If profiles produce the same build, exploration fills the opening. Until round 20, [exploration](../tournament-candidates.js) mixes hero-specific item synergies and purchases that suit the kit. Each hero uses its own repeatable sequence and explores distinct six-item sets.

After rounds 20 and 30, the [scheduler](../tournament-adaptive.js) freezes each hero’s win and draw counts. Each generation takes ten new challengers per hero from [mutations and crossovers](../evolution-breed.js). These can change items, stacking slots, crests, Eternals, blessings and augments. Existing leaders keep their place. An identical challenger never re-enters. After round 40 each new generation follows the same selection process. The browser saves the entire candidate list with the first batch of results, so pausing mid-generation cannot change later opponents. It stops at each generation boundary. The CLI continues up to the round requested with `--rounds`.

**Improvements by round** compares a new build with the strongest earlier build for that hero after both have faced the same expanded field. Only a strictly positive difference counts. The margin is in percentage points. Switching between two earlier builds earns no gain. The [history](../tournament-improvements.js) can also be reconstructed from exported matchups.

One [browser checkpoint](../tournament-store.js) holds the schedule position and scores. The worker waits for each commit. Pausing can drop unfinished work since the last commit. Aggregate storage grows with the builds tested. The browser caps individual duel records. The published site checks the catalogue and a [digest of the build generator and simulation dependencies](../scripts/tournament-version.mjs) before resuming. Another tab cannot overwrite newer progress. Run the bounded tests with `node --test test/tournament*.test.js`.

## Evolutionary search

Choose **Builds → Build tournament → Evolutionary search**. Select one hero or the roster and a role. Auto uses each hero’s first listed role. That role stays fixed as the build changes. Opponents keep their own first roles. Choose a ranking, then **Prepare search** to review the fight count. **Counter** and **All rankings** include every opponent by default. Picking a specific opponent limits only Counter.

The [search](../evolution.js) starts with distinct builds from the nine profiles. In each generation, all candidates face the same four trials. Most rankings rotate through opposing heroes. Tank 1v1 balances magical and physical threats in training. Counter rotates through one opponent’s winning builds. Each trial runs both initiative orders.

After the first generation, the [next twelve builds](../evolution-breed.js) keep two leaders and try one or two item changes, different crests, Eternals, each minor blessing, hero augments and growth item timing. A crossover combines successful builds. At least one candidate explores the full legal shop independently. Duplicates leave room for more exploration. Choose 2–20 generations, including the opening profiles.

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

Run the [Node runner](../scripts/run-tournament.mjs) from the repository root using the [pinned Node version](../.node-version). It uses the same item combinations, progress model, duel code and seeds as the browser. No extra packages or database server are needed. Preview a run by omitting `--run`.

```sh
node scripts/run-tournament.mjs --mode fit
node scripts/run-tournament.mjs --mode fit --run
```

| Pool | Arguments | Scope with 57 heroes |
| --- | --- | --- |
| Hero fit | `--mode fit` | 57 builds and 9,576 fights |
| Nine profiles | `--mode profiles` | Up to 513 builds and 775,656 fights |
| Every build | `--mode all --rounds 2` | First two builds per hero and 38,304 fights |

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

[Verify Pred Matchup](../.github/workflows/check.yml) verifies the app and deploys a copy of the latest compatible [website snapshot](#website-snapshots-and-older-results). Ordinary updates and daily Ranked refreshes never schedule scoring as a prerequisite for Pages. After the live checks pass, the website requests missing work from [Build tournament snapshot](../.github/workflows/tournament.yml) or [Extend shared tournament](../.github/workflows/extend.yml).

[Compare or score tournaments](../.github/workflows/score.yml) runs only for explicit PR comparisons and background snapshot builds. [Release lookup](../scripts/tournament-releases.mjs) keys both exports by balance and simulation rules. Rankings also depend on search settings. Shared rounds depend on depth and duration. Each lookup can reuse its matching asset from the original combined 40-round release. On main, missing rankings start an all-hero, all-ranking evolutionary search with automatic roles, three generations and a 20-second base duration.

Eight [parallel jobs](../scripts/partition-tournament.mjs) divide the opposing heroes among them. Each job uses its runner’s CPUs to find the winners in nine rankings for each assigned hero and test every other hero against those winners. All jobs use the same roster and seeds. Assembly checks for missing, duplicate or incompatible results and restores the original roster order. Same-repository pull requests that change the partitioner also compare the assembled export byte for byte with the existing release when available. Pull requests never publish.

[Parallel jobs](../scripts/shared-rounds.mjs) divide the first 40 rounds of Every build into three stages. One coordinator prepares the opening builds once. Twelve jobs score rounds 1–20. Sixteen jobs each score rounds 21–30 and 31–40, with each stage waiting for the previous scores. Each job seeks to its [assigned range](../tournament-ranges.js) and scores only those pairings. Each packed range records the digest of the preceding checkpoint, which includes the frozen builds, parent votes, standings and score prefix. Assembly checks every range and digest against the expected partition, then commits the scores in schedule order. A retry cannot mix two different checkpoints. With 57 heroes, the 40 rounds contain 2,280 builds, 2,553,600 pairings and 15,321,600 fights. The [checkpoint publisher](../scripts/publish-rounds.mjs) uses those same scores to assemble Hero fit and Nine profiles. A missing pairing, wrong seat order or changed build stops publication. Each pool has its own compressed checkpoint with opening builds, standings and one byte per matchup. The browser restores the cursor from the round count and expands score bytes into matchup records only for ranking queries and exports.

The workflow validates both JSON exports before publishing each newly generated asset in its own versioned prerelease. A same-repository pull request that changes the round scheduler compares the resulting file byte for byte with the matching release when available. A missing or invalid source stops the background build. The current website stays online. Rerun **Build tournament snapshot** on main to retry.

After a snapshot is ready, **Verify Pred Matchup** attaches it to the latest successful staged website for the exact main commit. Only successful main builds qualify. The refresh checks the deployed files again. If the staged artifact has expired, use the default **Verify Pred Matchup** inputs to test and deploy a fresh build.

### Adding shared rounds

After a verified main deployment, [Extend shared tournament](../.github/workflows/extend.yml) looks for the next missing generation up to the [publication target](../scripts/publish-extensions.mjs) of 200 rounds. The [extension generator](../scripts/extend-rounds.mjs) verifies the exact parent export, reconstructs the original selection votes and freezes ten new builds per hero from the completed standings. Previously tested pairings keep their scores. With 57 heroes the work splits as follows.

| Generation | Rounds | Jobs | New pairings |
| --- | --- | ---: | ---: |
| 3 | 41–50 | 24 | 1,436,400 |
| 4 | 51–60 | 32 | 1,755,600 |
| 5 | 61–70 | 40 | 2,074,800 |
| 6 | 71–80 | 48 | 2,394,000 |
| 7 | 81–90 | 56 | 2,713,200 |
| 8 | 91–100 | 64 | 3,032,400 |
| 9 | 101–110 | 72 | 3,351,600 |
| 10 | 111–120 | 80 | 3,670,800 |
| 11 | 121–130 | 88 | 3,990,000 |
| 12 | 131–140 | 96 | 4,309,200 |
| 13 | 141–150 | 104 | 4,628,400 |
| 14 | 151–160 | 112 | 4,947,600 |
| 15 | 161–170 | 120 | 5,266,800 |
| 16 | 171–180 | 128 | 5,586,000 |
| 17 | 181–190 | 136 | 5,905,200 |
| 18 | 191–200 | 144 | 6,224,400 |

Only the coordinator keeps the full history. Scoring jobs receive the frozen builds and parent digest for their generation. The snapshot builder checks every parent and score prefix in order, replaying only newly added scores at each step. It independently verifies the final standings and improvements against the full file.

Each generation has a separate prerelease keyed by the SHA-256 digest of its parent. After validating the complete export, the workflow requests an updated website snapshot. Pages serves one additional compressed block per generation containing only the new builds, scores, improvement history and updated standings. Each block links to its parent by digest. The index keeps the original `rounds` and `files` for older clients and adds `through` and `extensions` once an extension is ready. A failed download leaves the last verified checkpoint usable.

Older snapshots may include a shuffled round 61. The reader stops at the last complete generation in those snapshots. The [original release checks](../scripts/original-rounds.mjs) allow the purchase-order update to reuse the existing 40, 50 and 60-round files only for the matching rules transition and exact GitHub digests. On those rules, generation 5 keeps the original 3,420 builds and 5,745,600 scores through round 60. Its first 57 challengers replace the old round 61.

The [pulls, interrupts and CC buffering changes](../data/cc.md) affect duel outcomes. The [aim corrections](../data/combat.md#how-aim-works) also affect duel outcomes. Role-specific crests and Mage lifesteal variants change the candidate schedule. Earlier standings files cannot be imported under these rules. An incompatible saved run stays in the browser until you discard it. GitHub generates fresh scores for the new simulation key. A previous published snapshot can remain visible during generation.

On reopen, [shared updates](../tournament-update.js) can append scores to an untouched shared save at any ten-round checkpoint from round 40 through 190. The browser checks the exact settings, builds, standings, parent votes, improvements, retained build indices, retained score bytes and saved revision before writing. A local fight, a partial round, another tab’s edit or a different schedule keeps the existing progress. Appending a verified block starts no worker and replays no duels.

The workflow summary compares two selections per hero. Pick the best earlier build and the best build in the expanded field using only the earlier opponents. Then compare those picks against only the added opponent rounds. Both selections face the same opponents. This measures the new builds in the simulation. The opponents themselves evolved from the old field.

To retry missing work, rerun failed jobs in **Extend shared tournament**. To package a completed extension, run **Build tournament snapshot**. To repeat publication for an existing snapshot, run **Verify Pred Matchup**. With 57 heroes, round 200 contains 11,400 builds and 63,840,000 pairings. GitHub keeps the full scores. The browser [retains details](../tournament-retention.js) for the strongest builds within its smaller limits. Blocks through round 100 can use up to 4 MiB compressed and 8 MiB expanded. Later blocks allow 6 MiB compressed and 12 MiB expanded. The browser checks both limits during transfer and decompression.

### Reusing scores after a balance change

For both the 40-round release and each ten-round extension through 200, [the lookup job](../scripts/previous-tournament.mjs) checks the previous main revision and up to eight recent catalogue changes within its checkout. It reads historical catalogue JSON without running earlier code. For extensions it follows the published parent digests and downloads the required block and its immediate parent. The rules, schedule, worker implementation and pinned Node version must be unchanged. It verifies the old release against GitHub’s asset digest and reconstructs its original tournament before making a temporary score cache.

[Score reuse](../scripts/tournament-reuse.mjs) compares each entrant at the same index and in the same seats. The roster, runtime, fight settings, scenario order and rules must match. Both builds and all their projected combat profiles must be identical across all three farming rates. Each shard sends only misses to the worker pool. The coordinator recalculates standings and parent votes from the combined scores and freezes the next generation using the new data. Each extension cache contains only the scores added by that block. The separate Evolutionary search rankings use their own release. If the source cannot be verified or an input cannot be represented, the simulator runs the affected fights.

For example, if three of 57 heroes change, 165 of the 1,596 hero pairs involve them. If all other inputs and build positions stay the same, 1,431 hero pairs can reuse scores. A change to a shared item or to the builds selected by the next generation can require more work. A rules change, including the new crest eligibility rule, requires a fresh run.

Run `node scripts/experiment-reuse.mjs` to compare clean and cached simulations of three heroes through round 40. It changes a hero stat, an item stat and a seed in a disposable copy. The test compares the files at rounds 20, 30 and 40. An edit to the duel adapter or combat entry point requires a fresh input review before updating the two audited digests. A change to the cache alone gets a separate PR check against the published roster. It must restore every score without simulating and reproduce the original JSON byte for byte. Scheduler changes retain the fresh comparison.

### Verifying compatibility

The [rules fingerprint](../scripts/tournament-version.mjs) hashes every local module reachable from [build generation](../tournament-pool.js) or [combat and search](../tournament-run.js). Keep the dependency one-way. Views can import rules. Rules must be usable without the views. For example, edit [purchase explanations](../item-reasons.js) to change wording and [purchase priorities](../item-priority.js) to change scores. Even a comment in a rules file changes its hash.

The [balance fingerprint](../tournament-store.js) ignores artwork, display names, descriptions, citations and daily Ranked data. Item IDs settle tied scores. Combat still uses some scaling labels as formula identifiers, so these labels count as rules. Keep [profile identifiers](../tournament-profiles.js) stable for saved runs and change [ranking labels](../ranking-labels.js) in the app. The existing 40-round release remains compatible only for its exact gameplay inputs.

Run `node --test test/tournament-version.test.js` to compare the fingerprint with the modules Node loads and verify that a presentation edit preserves the browser and release keys. Run `node scripts/tournament-releases.mjs keys` to print both tags and any compatible fallback tags.

The [publisher](../scripts/publish-rankings.mjs) builds one JSON per general ranking and one per Counter opponent. Each Counter file includes that opponent’s finalists from the other rankings. It compares all the reconstructed rows with the complete export, then writes a ZIP of the individual files and a small index of their digests. The files live in a directory named for that index revision. The Pages check verifies both indexes, the Overall ranking and the Every build checkpoint after deployment.

To prepare a local preview from a compatible export, use Python 3 and the pinned Node version. Use a disposable site directory because staging writes its index and ranking files.

```sh
node scripts/tournament-releases.mjs keys
node scripts/publish-rankings.mjs stage reports/tournament-results.json reports/site
node scripts/publish-rounds.mjs reports/shared-rounds.json reports/site
```

[Published rankings](../published-rankings.js) revalidates the index with the browser HTTP cache when opened. Pages can respond with a matching ETag and no body. The browser requests one ranking at a time, verifies its digest and balance, then stores it in Cache Storage when permitted. Selecting Counter waits for an opponent. A changed revision retires older cached rankings. If the connection drops while the app stays open, previously loaded rankings for the same balance remain available in browsers that retained the cache.

[Tournament notices](../tournament-notice.js) check the shared index when a tab becomes visible or returns from the back/forward cache, at most once every ten minutes per tab. There is no timer. The browser revalidates up to 4 KiB of metadata with the HTTP cache. The check ignores incompatible rules, incomplete generations and the archived shuffled round 61. The first notice shows the available total. Subsequent notices count new rounds since the last shared depth viewed or dismissed, stored by page and simulation in local storage. Locally played rounds never advance that count. **View results** loads the verified standings read-only and leaves the active run untouched.

[Shared rounds](../published-rounds.js) use a separate [index](../data/tournament-results.json). The browser verifies the balance, preset and file digest before saving one compressed checkpoint per pool in IndexedDB. Discarding an active run leaves this cache available. Standard 20-second tournaments can open directly at the shared checkpoint. Only an explicit start or resume runs more fights. Other timers use local simulation. Existing checkpoints stay in place until the user discards them. If a local site serves a version 1 export at the index path, the worker can still look up individual pairings.

For Hero fit, Nine profiles and Every build, [exported results](../tournament-results.js) contain the rules and catalogue fingerprint, pool, duration, completion flag, builds and pairing records. Version 1 stores two build indices, wins for the first build and draws. Above 3,000,000 pairings, Every build uses version 3. It stores one byte per matchup in schedule order, encoded as base64. The low three bits count draws and the upper bits count wins for the challenger. Losses follow from six fights per pairing. The reader validates build legality and scores, rejects duplicate matchups and calculates the ranking from the records. Treat files as claims by the publisher. Validation cannot prove that someone actually ran the simulator.

The [tournament worker](../tournament-worker.js) accepts imported pairings for additional local fights. To continue past round 40 from a matching release in a new CLI run, use `node scripts/run-tournament.mjs --mode all --rounds 41 --reuse shared-rounds.json --out reports/round41.json --run`. Only missing duels need simulation. Pass the same `--reuse` file again if resuming from an earlier checkpoint. The runner also checks for a local export in `data/tournament-results.json` when no file is specified. Opening a local results file selects that file for the current tournament window. Missing pairs use the simulator. The lookup covers standard tournament duels only. Team fights, custom settings and live match progress need their own simulations. A balance or simulator change prevents using old scores in new simulations. When changing a simulator dependency, regenerate the local fingerprint with `node scripts/tournament-version.mjs .` before testing. Publishing a results JSON alone preserves the fingerprint.

A [lookup](../tournament-results.js) matches both heroes, roles, canonical items, growth positions, crests, Eternals, blessings and augments under the same rules and timer. It accepts both seat orders and reverses the wins when needed. A different enemy build, draft choice or stacking slot needs its own duel.

The portable Every build file format supports up to 16,000,000 pairings, 6,000 builds and 64 MiB. With 57 heroes, these limits cover the first 100 rounds. Larger shared releases support up to 64,000,000 pairings, 12,000 builds and 128 MiB on the coordinator. Choose **Load results** in the browser to get these releases in verified blocks. The 40-round base keeps its version 1 export. Expanded releases have a version 3 export that also identifies the parent file.

The [active browser log](../tournament-retention.js) holds at most 5,000 detailed builds and 11,000,000 individual matchup scores. With 57 heroes it fits 83 builds per hero and 10,994,844 matchups. A shared block that crosses the limit keeps the strongest builds per hero among the survivors and new challengers. Ties favor earlier entrants. When another local round starts, each hero makes room for one new challenger using only completed rounds to choose which details to retire.

Each surviving build keeps its original index. **Rank builds** compares the retained duels, with the original wins, losses and draws in either direction. Scores and evolution still use the full field. The cursor, build identities, aggregate totals and improvement history keep all processed work, including retired builds. The saved schedule prevents repeats. The verified compressed download cache remains separate. Use **Export results** before trimming if you need a complete local matchup file. Older saves with gaps remain limited to their recorded prefix.

### Archive local standings

After the limit, pause the run and choose **Export standings**. This [standings file](../tournament-standings.js) preserves the tournament schedule, aggregate scores, improvements and progress, including a partial round. Use **Open results file** to inspect it. **Continue from standings** is available for evolved schedules in a browser profile with no saved tournament. A file containing older shuffled rounds can only be viewed. Continued runs keep recording aggregate scores.

To share a completed round in Git, keep the JSON separate from the website index. For example, from the repository root, check a round 80 download and archive it on a branch.

```sh
mkdir -p tournaments
cp -n ~/Downloads/standings-round-80.json tournaments/standings-round-80.json
node scripts/check-standings.mjs tournaments/standings-round-80.json &&
  git add tournaments/standings-round-80.json &&
  git commit -m "Archive local standings through round 80" -- tournaments/standings-round-80.json
```

The check validates the builds, counts, round boundary and compatibility. It cannot verify the individual duels. Committing a standings file leaves the published rounds unchanged. GitHub Actions needs a complete score history to build the shared checkpoints in `data/tournament-results.json`.

### Website snapshots and older results

The website keeps the [rounds index](../published-rounds.js) at version 3 and the [rankings index](../published-rankings.js) at version 1. The browser asks Pages to revalidate these small files. The HTTP ETag can change on a routine deployment. The digest of each checkpoint or ranking identifies its content across deployments. A temporary missing index can fall back to a verified cached copy with matching settings and balance.

A [versioned website snapshot](../scripts/tournament-snapshot.mjs) contains both indexes, the ranking files and ZIP, checkpoint blocks and a read-only summary. The format version belongs to the archive and its release tag. The site searches current tags by depth, then looks for a recent snapshot with a readable format. A damaged snapshot can fall back to an earlier complete copy. With no available snapshot, normal page updates still ship and cached clients can use their last verified files. A data-only refresh requires a current, verified copy before replacing the live site. The simulation key identifies which balance and rules produced the scores. Publishing a new format does not change the simulation key.

When the catalogue or rules change, **View previous standings** shows the best build per hero for Every build, Hero fit, Nine profiles and Overall. Those labels and scores come from the original catalogue. Previous scores cannot seed the current recommendations or resume a current run. **Prepare current builds** starts a fresh local tournament.
