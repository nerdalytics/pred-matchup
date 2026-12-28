# Ranked draft and counters

Choose **Dawn** or **Dusk** to set your team. Tap the active side again to clear it. Enter up to two confirmed bans on each side in any order. A missing ban never prevents you from recording a pick.

| Team position | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| Dawn | 1 | 4 | 5 | 8 | 9 |
| Dusk | 2 | 3 | 6 | 7 | 10 |

The [tracker](../ranked.js) starts you in the first position on your team. Tap a number to exchange positions with that player. Drag a number or portrait onto a teammate to record an agreed swap. This changes only the local draft and its share link. Voting happens in Predecessor. Equipment, roles and combat tactics stay with the same players. Older links retain the side chosen with the previous first-pick control and start in the original seat order.

The colored group shows whose turn it is. A gold underline marks your group. Both players in a pair share that turn, so you can record either pick first. The tracker counts picks per team after four bans or the first recorded pick. If those counts cannot match the sequence, the highlight pauses until you fill the gap. A missed swap or an omission that still fits the counts can leave the personal prompt out of sync. You can correct the order or the heroes at any time.

## Draft sources

- Omeda’s [1.5 patch notes](https://www.predecessorgame.com/en-US/news/patch-notes/v1-5-patch-notes) describe alternating bans. Their [1.18 ranked update](https://www.predecessorgame.com/en-US/news/dev-diary/TheRoadtoParagon2026) confirms two bans per team. Record the results of the votes. The tracker makes no assumption about which team bans first.
- The [Ranked Mode wiki](https://predecessor.wiki.gg/wiki/Ranked_Mode#Draft) documents six pick groups. Dawn picks one hero, Dusk two, Dawn two, Dusk two, Dawn two and Dusk one. This is community guidance. The wiki's older ban count predates Omeda’s two bans per team.
- Omeda describes [unique ranked picks](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-3) and mentions [pick-position swaps](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). No position in the order determines a role.

## Counter picks

The ranked shortlist shows up to five eligible heroes. It also appears at the top of your hero picker when current rates are available or you select a side. Search and role filters switch back to the full matching catalogue.

The [general suggestions](../advice.js) start with role preferences, team composition and known threats. Each enemy still able to pick after you adds 0.1 points for crowd control and another 0.1 for any of mobility, peel, shielding or tank durability. These are editorial weights for picking before opponents reveal their heroes. The bonus is capped at one point, counts only open enemy seats, and disappears for the last overall pick or when your side is unknown.

Before you pick, the [counter list](../counter-picks.js) checks eligible heroes for your role against every revealed enemy. It uses [hero tags](heroes.json) and named [abilities](abilities.json). For instance, Murdock can push a diver away with Buckshot. Steel can cover allies with Force Shield against basic projectiles from Legion and TwinBlast, described in the [1.17 notes](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). These are tactical options. Positioning, timing, levels and cooldowns can prevent the play.

The ranking uses editorial weights. Each candidate gets credit for its strongest response per enemy, worth two to four points. A confirmed enemy in your role doubles that opponent’s weight. Carry against Support or Support against Carry uses 1.5 times the weight. Other opponents and unknown roles keep the base weight. Up to three counters appear first, with ties following the general suggestions. Other role recommendations fill the remaining places without duplicates. A candidate can answer several threats, and each card highlights the strongest one. These scores do not estimate win probability.

## Ranked win rates

The [importer](../scripts/ranked-form.mjs) reads the public [Pred.gg leaderboard](https://pred.gg/heroes) and resolves the selected patch IDs through the public [GraphQL version fields](https://pred.gg/gql). The current filter can include a release and its hotfixes. We use that combined sample once. It covers Ranked matches across all ranks and roles. It cannot tell us a hero’s chance of winning a particular lane, matchup or fight.

The [parser](../scripts/pred-rates.mjs) checks the selected filters, current release, columns, hero links and percentages. It rejects duplicate rows, mixed releases and less than 90% coverage of either roster. Unknown heroes wait for a catalogue update. The importer skips heroes with fewer than 100 matches. The [published file](ranked-form.json) contains derived numbers only.

- **Adjusted win rate** starts at 50% and adds the observed difference from 50% multiplied by `matches / (matches + 500)`. This gives a 500-match sample half its observed difference. The card rounds to one decimal place.
- **Picks** gain or lose 0.2 points per adjusted percentage point above or below 50%, capped at ±0.75. This changes the role ranking and can break a tie between equally strong counters. Bans and locks always take precedence.
- **Bans** rank available heroes above 50% by their adjusted advantage multiplied by the square root of `pick rate / (100 − ban rate)`, capped at a frequency of one. This approximates how often the hero gets picked when left open. It gives popular threats more weight without letting popularity alone decide.

The sample threshold, adjustment and score weights are design choices. The [draft logic](../ranked-form.js) keeps them separate from combat, Standard and Other. Match links preserve choices and use the latest rankings when reopened.

Run `npm run refresh:ranked` to update a local copy. [GitHub Actions](../.github/workflows/check.yml) refreshes the staged site daily at 05:37 UTC and on publication, then checks the deployed file against the staged digest. A failed daily refresh leaves the previous deployment in place. A release can still ship without rates. After 48 hours the app ignores an old snapshot, hides the rate badges and suggested bans, and keeps ordinary role and counter recommendations.
