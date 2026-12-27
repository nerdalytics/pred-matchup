# Planning a build

Select a hero on either team and tap **Plan build**. Choose an enemy hero to see how they could counter your team. In **Heroes**, a test hero can stand in for you without changing the scoreboard.

## During play

- **Fill gaps** adds the suggested draft choices, crest and items. **Draft only** and **Items only** apply just those choices. Recorded purchases stay in their slots, including components. A starter or intermediate crest stays equipped, with a suggested evolution shown separately.
- Replace a suggestion as soon as the player buys something else. [**Review plan**](../build-context.js) keeps the existing proposal until you choose **Replan suggestions** or clear it. **Record current picks** confirms all remaining suggestions for that hero.
- The **?** button hides explanations. Turn them back on to review why the planner chose each item. **Compare from scratch** previews a fresh build without changing the hero.

The [quick planner](../build-plan.js) chooses an augment, an Eternal, its two blessings and a crest. It [ranks purchases](../advice.js) again after each item. It considers [stat gains and ability scaling](../item-impact.js), role, allies, opposing threats and existing equipment. Items from multiple classes can suit the same hero. For attack-focused builds the ranker weighs four seconds of basic attacks against an ability rotation. This is a ranking assumption. The simulator uses attack timing for each hero. The gold total uses full item prices before recipe credit.

## Sort items by goal

Open **Plan build → Build profile**. Keep **Hero fit** for the usual matchup recommendations or choose a specific goal. Changing the profile stops an active search and rebuilds the preview around recorded purchases. Apply it when you want to update the scoreboard.

The profile follows the selected hero and game mode. The same goals are available in **Sort items** and **Sort suggestions**. The shop compares each item with the gear in the selected slot. With all six slots full, suggestions check each eligible slot and name the item to sell. Sorting an item list never changes equipped gear.

| Goal | What the change measures |
| --- | --- |
| **Overpower enemy** | Damage over the selected fight duration, including basic attacks between casts |
| **Burst damage** | Damage in the first three seconds |
| **Sustain** | Personal HP recovered per second through regeneration and damage dealt, less modeled self-damage |
| **Survive burst** | How much more or less of the opponent’s three-second attack you can withstand, using maximum health, modeled shields and damage mitigation |

For example, a swap that loses damage can still improve durability. Check the opponent and time above the list. A positive damage change of 10% means the estimated rotation deals 10% more damage against that target. It says nothing about your odds of winning.

The [comparison](../item-goals.js) uses a preferred attack target, then a selected duel opponent, a named ability target or the opposing hero in the same lane. Otherwise it averages the known opponents. With no opponents entered it uses the target health setting and zero armor for attacks, or an even physical and magical damage mix for defense. Build profiles and Draft use level 18. The in-game and test-build shops use the entered levels unless you choose the level 18 comparison.

The [swap rules](../advice.js) require a gain of at least 1% in damage or durability, or 1 HP/s for Sustain. Losing a unique counter, an evolved item or a stacked Overlord keeps a swap in **Compare only**. Switch to **Hero fit** in the shop or **Best match** in suggestions to leave goal sorting.

These are quick estimates. They hold target health fixed, use the strongest damage row per trained skill and assume uninterrupted attacks. They include selected on-hit effects, critical hits and armor, but omit misses, mana limits, crowd control, combo timing and many conditional effects.

Sustain measures potential recovery before the full-health cap. For example, Marrow converts some extra damage into healing, and that fraction grows as the attacker loses health. The estimate uses the entered health percentage, assumes modeled sources of Blight stay active and excludes healing given to teammates. Use **Simulate builds** for a fight comparison. The [goal tests](../test/item-goals.test.js) include Murdock against Akeron.

## Comparing builds

**Simulate builds** tests complete level 18 builds in a [browser worker](../build-worker.js). Tap **Stop** to return to the quick plan. Keep an eye on **5v5 wins**. The left count belongs to your starting plan. The right count belongs to the proposal after testing. Each win is a simulated team fight, including a lead at the time limit. A full match also depends on farming, objectives, rotations and decisions outside the fight.

### Which combinations get tested?

The [search](../build-search.js) starts with the quick plan. It considers purchases from different classes, checks [interaction rules](../build-synergies.js) against the hero’s kit and tries up to six item pairs. For example, [Ashbringer refunds cooldowns](../data/fight-items.md#ashbringer-and-solaris), helping Kira cast Mercy again and prime Solaris. The search can try both items together even if neither would earn a slot on its own. If Ashbringer is already recorded, one open slot is enough to test Solaris.

- The [combination search](../build-combinations.js) checks which slots can be changed together. It preserves recorded gear, rejects conflicts and tries different supporting items. It can combine two pairs on a promising build.
- Other challengers include single swaps, crest and draft variations, and purchases that respond to projected opponent gear. With known opponents, two more builds use estimates for a short attack rotation and a longer exchange.
- **Item combos tested** shows the best opening record among complete builds containing each pair. A single build can contain several pairs. The record cannot tell you how many wins the pair caused. **In plan** marks the pairs in the final proposal.
- The item set count ignores purchase order. The total build count also includes variations in the crest, Eternal, blessings and augment. A draft change alone can win the comparison.

### How the planner decides

Every build faces the same opposing lineups and seeds in each round. The planner fills missing gear and draft choices for other heroes. [Unknown heroes](../fight-profile.js) are sampled for each pair of trials. Reversing which team gets the first random draws reduces side bias.

1. Test each candidate in four opening trials per matchup. Use the strongest distinct item sets for another round of combinations. For an explicit profile with a positive starting estimate, finalists must retain at least 80% of that estimate. This is a planning preference, separate from the fight score.
2. Repeat the original build and up to three challengers in 16 fresh trials per matchup. Reserve space for a new item pair if an eligible build introduces one. Rank by 5v5 wins, then draws.
3. On a tie, weight the 5v5 score three times as much as the selected fight. A change must improve that average by more than one point and improve a majority of trial pairs without reducing the 5v5 score. If the selected hero is outside the chosen fight, use an automatic duel.

The [fight score](../fight.js) gives half its weight to the result and the rest to surviving heroes and remaining health. A complete tie scores 50 out of 100. Scores and win counts describe these simulations. They are not calibrated match win probabilities.

The search covers a limited set of combinations. Missing gear, [partial effects](../data/combat.md) and player decisions can change the outcome. The same inputs and software version use fixed seeds. Run the [regression tests](../test/build-search.test.js) with `node --test test/build-search.test.js test/build-synergies.test.js test/ability-on-hit.test.js`.
