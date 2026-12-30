# How Auto assigns ability points

Open **Heroes → Abilities → Auto order** to see a hero’s skill order by level, the role used, and the Pred.gg build that supplied it. The numbers next to a skill are the hero levels at which it gets a point. The rank picker shows what **Auto** would do if you unlocked that skill. Unlearned abilities show a rank-one preview and stay out of combat.

## What the evidence supports

[Pred.gg](https://pred.gg/heroes) displays a Skill Order alongside each item build. Its win rate and sample size describe games with that item combination. It does not report wins and losses grouped by exact skill sequence. The app uses the order attached to a successful build as a proxy. Equipment, match length and which players finished a core can all influence that rate. No Pred.gg percentage is added to a hero’s simulated damage or fight score.

The [patch 1.19 snapshot](../leveling-charts.js) covers 57 heroes across five roles. All 88 roles listed in the [roster](heroes.json) have a chart. Of all 285 combinations, 284 have charts. [Kira Jungle](https://pred.gg/heroes/kira?role=JUNGLE) returned no builds. She borrows Kira’s Carry order but retains Jungle for targeting and [potion eligibility](potions.md).

- For 97 combinations at least one displayed build had 50 or more matches. We used the highest displayed win rate among those builds, keeping the first tab on a tie with it. For 53 combinations this meant opening another tab. The [reviewed tab records](../scripts/skill-tabs.json) contain the order, tab number, item win rate and match count. The sample cutoff follows the [community core review](../scripts/build-cores.mjs).
- For 187 combinations no displayed core reached 50 matches. We kept the first role-specific chart and label its sample as small. A single win can produce a 100% rate here.
- Of the selected charts, 198 fit the point limits exactly. **Adjusted** marks the other 86. For each one the [importer](../scripts/skill-orders.mjs) finds a progression that changes the fewest cells, favoring earlier picks when tied. The [combat snapshot](../leveling-charts.js) keeps the legal order. The [source snapshot](../leveling-sources.js) keeps the original when adjusted, the tab, match count and win rate. Updating those details alone leaves the tournament unchanged. Letters p, s, a and u mean Primary, Secondary, Alternate and Ultimate.

For example, [Midlane Wraith](https://pred.gg/heroes/wraith?role=MIDLANE) had a qualifying third build at 52.6% over 57 matches. Both its chart and the first tab give Knock, Knock! points at 1, 4, 5, 7 and 9. Peekaboo! starts at level 2. That makes the [marked two-shot sequence](wraith.md) possible from level 2, subject to range, resources and hit rolls.

## Limits and overrides

The [point model](../skill-points.js) allows a point per level. Ordinary skills unlock ranks at levels 1, 3, 5, 7 and 9, with ultimates at 6, 11 and 16. These are modeling limits inferred from the charts. [Wukong](https://pred.gg/heroes/wukong?role=JUNGLE) has six points in each non-ultimate skill and no paid ultimate. His observed sixth rank can arrive at 10. The [hero export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L5931-L5940) gives clone caps of 2/3/4/5. The simulation assumes those change at levels 1/6/11/16.

[Eden](https://pred.gg/heroes/eden?role=CARRY) starts with rank 1 of Limit Break in addition to the chart’s first point. The three ultimate points at levels 6, 11 and 16 raise it to ranks 2, 3 and 4. Both stances use the [four damage and Heat tiers](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L11140-L11177). Casting requires 300 Heat at every rank. Locking rank 1 costs no points, and locking rank 4 costs three.

[Manual ranks](../skill-order.js) spend points first. Even an early unlock that exceeds the budget stays in place. Auto skips every locked slot and spends remaining points in chart order within the level limits. Surplus points stay unused if nothing else can be raised. Changing levels, swapping roles, comparing at level 18, comparing builds and opening shared matches all preserve locks. Selecting **Auto** clears only that skill’s lock. The suggested ranks never become saved choices.

## Refreshing the snapshot

1. Check the current patch on each hero’s [Pred.gg page](https://pred.gg/heroes/wraith). Use the role control, or add `?role=MIDLANE` with the uppercase role. Check Ranked and all ranks. Observe the default role on the unfiltered page.
2. Review all qualifying build tabs. Only the initial grid is in the static page. Record the selected secondary grids in [skill-tabs.json](../scripts/skill-tabs.json) from the visible tab, including its current match count and rate. The live figures can move during collection.
3. Run `node scripts/skill-orders.mjs` to refresh the primary pages or pass a local folder containing `<hero>.html` for the default and `<hero>/<ROLE>.html` for other roles. Verify the patch, role filters, sample sizes, changed picks and missing grids before publishing. The importer refuses missing review records, invalid cell positions and mismatched skill names.
4. Run `node --test test/skill-orders.test.js` and `npm run ci`. Review the snapshot counts above and the fallback cases with each patch. Player devices read the checked-in orders offline.
