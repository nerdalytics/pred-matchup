# Ranked draft and counters

Choose **We pick first** or **They pick first** to map the pick groups to your team. Tap the active choice to clear it. Enter locked heroes in any free seat. If the team counts match the sequence so far, the highlighted group shows which team picks next. A gap suspends the highlight without blocking edits. The tracker cannot detect omissions when the totals happen to fit.

## Draft sources

- Omeda’s [1.5 patch notes](https://www.predecessorgame.com/en-US/news/patch-notes/v1-5-patch-notes) describe alternating bans. Their [1.18 ranked update](https://www.predecessorgame.com/en-US/news/dev-diary/TheRoadtoParagon2026) confirms two bans per team. Record the results of the votes. The tracker makes no assumption about which team bans first.
- The [Ranked Mode wiki](https://predecessor.wiki.gg/wiki/Ranked_Mode#Draft) documents six pick groups. Dawn picks one hero, Dusk two, Dawn two, Dusk two, Dawn two and Dusk one. This is community guidance. The wiki's older ban count predates Omeda’s two bans per team.
- Omeda describes [unique ranked picks](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-3) and mentions [pick-position swaps](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). No position in the order determines a role.

## Counter picks

Before you pick, the [counter list](../counter-picks.js) checks eligible heroes for your role against every revealed enemy. It uses [hero tags](heroes.json) and named [abilities](abilities.json). For instance, Murdock can push a diver away with Buckshot. Steel can cover allies with Force Shield against basic projectiles from Legion and TwinBlast, described in the [1.17 notes](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). These are tactical options. Positioning, timing, levels and cooldowns can prevent the play.

The ranking uses editorial weights. Each candidate gets credit for its strongest response per enemy, worth two to four points. A confirmed enemy in your role doubles that opponent’s weight. Carry against Support or Support against Carry uses 1.5 times the weight. Other opponents and unknown roles keep the base weight. The three highest totals appear, with ties following [general draft suggestions](../advice.js). A candidate can answer several threats, and each card highlights the strongest one. These scores do not estimate win probability.
