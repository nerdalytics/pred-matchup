# Planning a build

Select a hero on either team and tap **Plan build**. Choose an enemy hero to see how they could counter your team. In **Heroes**, a test hero can stand in for you without changing the scoreboard.

## During play

- **Fill gaps** adds the suggested draft choices, crest and items. **Draft only** and **Items only** apply just those choices. Recorded purchases stay in their slots, including components. A starter or intermediate crest stays equipped, with a suggested evolution shown separately.
- Replace a suggestion as soon as the player buys something else. [**Review plan**](../build-context.js) keeps the existing proposal until you choose **Replan suggestions** or clear it. **Record current picks** confirms all remaining suggestions for that hero.
- The **?** button hides explanations. Turn them back on to review why the planner chose each item. **Compare from scratch** previews a fresh build without changing the hero.

The [quick planner](../build-plan.js) chooses an augment, an Eternal, its two blessings and a crest. It [ranks purchases](../advice.js) again after each item. It considers [stat gains and ability scaling](../item-impact.js), role, allies, opposing threats and existing equipment. Items from multiple classes can suit the same hero. For attack-focused builds the ranker weighs four seconds of basic attacks against an ability rotation. This is a ranking assumption. The simulator uses attack timing for each hero. The gold total uses full item prices before recipe credit.

## Sort items by goal

Select a hero, open **Sort items** or **Sort suggestions** and choose a goal. The shop compares each item with the gear in the selected slot. With all six slots full, suggestions check each eligible slot and name the item to sell. Changing the goal leaves your purchases, plan and fight settings intact.

| Goal | What the change measures |
| --- | --- |
| **Overpower enemy** | Damage over the selected fight duration, including basic attacks between casts |
| **Burst damage** | Damage in the first three seconds |
| **Sustain** | Personal HP recovered per second through regeneration and damage dealt, less modeled self-damage |
| **Survive burst** | How much more or less of the opponent’s three-second attack you can withstand, using maximum health, modeled shields and damage mitigation |

For example, a swap that loses damage can still improve durability. Check the opponent and time above the list. A positive damage change of 10% means the estimated rotation deals 10% more damage against that target. It says nothing about your odds of winning.

The [comparison](../item-goals.js) uses a preferred attack target, then a selected duel opponent, a named ability target or the opposing hero in the same lane. Otherwise it averages the known opponents. With no opponents entered it uses the target health setting and zero armor for attacks, or an even physical and magical damage mix for defense. Draft uses level 18. In game and in the test build, the entered levels apply unless you choose the level 18 comparison.

The [swap rules](../advice.js) require a gain of at least 1% in damage or durability, or 1 HP/s for Sustain. Losing a unique counter, an evolved item or a stacked Overlord keeps a swap in **Compare only**. Switch to **Hero fit** in the shop or **Best match** in suggestions to leave goal sorting.

These are quick estimates. They hold target health fixed, use the strongest damage row per trained skill and assume uninterrupted attacks. They include selected on-hit effects, critical hits and armor, but omit misses, mana limits, crowd control, combo timing and many conditional effects.

Sustain measures potential recovery before the full-health cap. For example, Marrow converts some extra damage into healing, and that fraction grows as the attacker loses health. The estimate uses the entered health percentage, assumes modeled sources of Blight stay active and excludes healing given to teammates. Use **Simulate builds** for a fight comparison. The [goal tests](../test/item-goals.test.js) include Murdock against Akeron.

## Comparing builds

**Simulate builds** runs a [bounded search](../build-search.js) in a [browser worker](../build-worker.js). **Stop** keeps the quick plan. The preview shows stat changes at the entered level. Combat comparisons project both teams to **level 18** using the fight settings.

The search fills missing gear and draft choices for other heroes. Known heroes keep the same projected builds across candidates. [Unknown heroes](../fight-profile.js) are sampled in pairs of trials. Each candidate faces the same rosters and random seeds. Trial pairs reverse which team gets the first random draws.

With at least two open purchases, the search also tries coordinated changes. One plan responds to the other heroes’ projected gear. When opponents are known, two more plans estimate a spell rotation against their armor, using one or four seconds of basic attacks. The longer exchange also rewards effective health under equal physical and magical pressure. These estimates use the highest damage row per skill to avoid double counting. They generate candidates only. The fight simulator decides which to keep.

Read the scores from left to right, from the quick plan to the retained build. Higher favors the selected hero’s team. With explanations on, **Was** identifies the earlier pick in each slot that changed. Each [fight](../fight.js) awards up to 50 points for the outcome, 25 for the difference in survival rates and 25 for the difference in remaining health fractions. A tie with equal survival and health fractions scores 50. **Scores measure simulated combat performance. They cannot predict a match win rate.**

The 5v5 and selected fight count equally. If the selected hero is outside the custom fight, the search uses an automatic duel.

## Reproducing a result

The search screens up to 18 builds in four trials per matchup, then retests the quick plan and up to two challengers in 12 fresh trials per matchup. A challenger must gain more than one point on average, lose at most three points in either matchup and improve on at least four of six trial pairs.

These comparisons cover a limited set of combinations. Unreported gear, [partially modeled effects](../data/combat.md) and player decisions can change the outcome. The same match and software version use fixed seeds. Run the [regression tests](../test/build-search.test.js) with `node --test test/build-search.test.js`.
