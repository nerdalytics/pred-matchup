# Ranked draft and counters

Choose **Dawn** or **Dusk** to set your team. Tap the active side again to clear it. Enter up to two confirmed bans on each side in any order. A missing ban never prevents you from recording a pick.

| Team position | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| Dawn | 1 | 4 | 5 | 8 | 9 |
| Dusk | 2 | 3 | 6 | 7 | 10 |

The [tracker](../ranked.js) starts you in the first position on your team. Tap a number to exchange positions with that player. Drag a number or portrait onto a teammate to record an agreed swap. This changes only the local draft and its share link. Voting happens in Predecessor. Equipment, roles and combat plans stay with the same players. Older links retain the side chosen with the previous first-pick control and start in the original seat order.

The colored group shows whose turn it is. A gold underline marks your group. Both players in a pair share that turn, so you can record either pick first. The tracker counts picks per team after four bans or the first recorded pick. If those counts cannot match the sequence, the highlight pauses until you fill the gap. A missed swap or an omission that still fits the counts can leave the personal prompt out of sync. You can correct the order or the heroes at any time.

## Draft sources

- Omeda’s [1.5 patch notes](https://www.predecessorgame.com/en-US/news/patch-notes/v1-5-patch-notes) describe alternating bans. Their [1.18 ranked update](https://www.predecessorgame.com/en-US/news/dev-diary/TheRoadtoParagon2026) confirms two bans per team. Record the results of the votes. The tracker makes no assumption about which team bans first.
- The [Ranked Mode wiki](https://predecessor.wiki.gg/wiki/Ranked_Mode#Draft) documents six pick groups. Dawn picks one hero, Dusk two, Dawn two, Dusk two, Dawn two and Dusk one. This is community guidance. The wiki's older ban count predates Omeda’s two bans per team.
- Omeda describes [unique ranked picks](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-3) and mentions [pick-position swaps](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). No position in the order determines a role.

## Counter picks

The ranked shortlist shows up to five eligible heroes. After you select your side, it also appears at the top of your hero picker. Search and role filters switch back to the full matching catalogue.

The [general suggestions](../advice.js) start with role preferences, team composition and known threats. Each enemy still able to pick after you adds 0.1 points for crowd control and another 0.1 for any of mobility, peel, shielding or tank durability. These are editorial weights for picking before opponents reveal their heroes. The bonus is capped at one point, counts only open enemy seats, and disappears for the last overall pick or when your side is unknown.

Before you pick, the [counter list](../counter-picks.js) checks eligible heroes for your role against every revealed enemy. It uses [hero tags](heroes.json) and named [abilities](abilities.json). For instance, Murdock can push a diver away with Buckshot. Steel can cover allies with Force Shield against basic projectiles from Legion and TwinBlast, described in the [1.17 notes](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). These are tactical options. Positioning, timing, levels and cooldowns can prevent the play.

The ranking uses editorial weights. Each candidate gets credit for its strongest response per enemy, worth two to four points. A confirmed enemy in your role doubles that opponent’s weight. Carry against Support or Support against Carry uses 1.5 times the weight. Other opponents and unknown roles keep the base weight. Up to three counters appear first, with ties following the general suggestions. Other role recommendations fill the remaining places without duplicates. A candidate can answer several threats, and each card highlights the strongest one. These scores do not estimate win probability.
