# Planning a build

Select a hero on either team and tap **Plan build**. Choose an enemy hero to see how they could counter your team. In **Heroes**, a test hero can stand in for you without changing the scoreboard.

## During play

- **Fill gaps** adds the suggested draft choices, crest and items. **Draft only** and **Items only** apply just those choices. Recorded purchases stay in their slots, including components. A starter or intermediate crest stays equipped, with a suggested evolution shown separately.
- Replace a suggestion as soon as the player buys something else. [**Review plan**](../build-context.js) keeps the existing proposal until you choose **Replan suggestions** or clear it. **Record current picks** confirms all remaining suggestions for that hero.
- The **?** button hides explanations. Turn them back on to review why the planner chose each item. **Compare from scratch** previews a fresh build without changing the hero.

The [quick planner](../build-plan.js) chooses an augment, an Eternal, its two blessings and a crest. It [ranks purchases](../advice.js) again after each item. It considers [stat gains and ability scaling](../item-impact.js), role, allies, opposing threats and existing equipment. Items from multiple classes can suit the same hero. For attack-focused builds the ranker weighs four seconds of basic attacks against an ability rotation. This is a ranking assumption. The simulator uses attack timing for each hero. The gold total uses full item prices before recipe credit.

## Comparing builds

**Simulate builds** runs a [bounded search](../build-search.js) in a [browser worker](../build-worker.js). **Stop** keeps the quick plan. The preview shows stat changes at the entered level. Combat comparisons project both teams to **level 18** using the fight settings.

The search fills missing gear and draft choices for other heroes. Known heroes keep the same projected builds across candidates. [Unknown heroes](../fight-profile.js) are sampled in pairs of trials. Each candidate faces the same rosters and random seeds. Trial pairs reverse which team gets the first random draws.

With at least two open purchases, the search also tries coordinated changes. One plan responds to the other heroes’ projected gear. When opponents are known, two more plans estimate a spell rotation against their armor, using one or four seconds of basic attacks. The longer exchange also rewards effective health under equal physical and magical pressure. These estimates use the highest damage row per skill to avoid double counting. They generate candidates only. The fight simulator decides which to keep.

Read the scores from left to right, from the quick plan to the retained build. Higher favors the selected hero’s team. With explanations on, **Was** identifies the earlier pick in each slot that changed. Each [fight](../fight.js) awards up to 50 points for the outcome, 25 for the difference in survival rates and 25 for the difference in remaining health fractions. A tie with equal survival and health fractions scores 50. **Scores measure simulated combat performance. They cannot predict a match win rate.**

The 5v5 and selected fight count equally. If the selected hero is outside the custom fight, the search uses an automatic duel.

## Reproducing a result

The search screens up to 18 builds in four trials per matchup, then retests the quick plan and up to two challengers in 12 fresh trials per matchup. A challenger must gain more than one point on average, lose at most three points in either matchup and improve on at least four of six trial pairs.

These comparisons cover a limited set of combinations. Unreported gear, [partially modeled effects](../data/combat.md) and player decisions can change the outcome. The same match and software version use fixed seeds. Run the [regression tests](../test/build-search.test.js) with `node --test test/build-search.test.js`.
