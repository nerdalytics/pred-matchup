# Pred Matchup

[Open Pred Matchup](https://nerdalytics.github.io/pred-matchup/) to plan a Predecessor draft or choose your next item.

Choose a role and enter the heroes you know in any order. Tap a suggested hero to pick them. Ranked has two bans per team and blocks mirror picks. Standard and Other follow the no-ban rules for five-player teams. Record the heroes that won the ban votes.

After each pick, choose one [Eternal and two minor blessings](data/blessings.md) and one [hero augment](data/augments.md). The count under the portrait changes to **Ready** after all four choices. Leave unknown choices blank and tap the count to return later.

Switch to **In game** and select any player to update their loadout, crest and up to six pieces of equipment. Open an item slot to filter by tier, class, stat or effect and sort by name or price. Tap an item suggestion to see its effect and record the purchase. Reset clears the match and keeps your role and mode. The browser stores one match locally when storage is available.

## [Hero stats and abilities](https://nerdalytics.github.io/pred-matchup/#heroes)

Select **Heroes** to view a player’s build or **Browse heroes** to experiment without affecting the match. The test build keeps its level and compatible gear when you browse another hero. Choosing Phase removes Warp Stream from that build. Each player has their own level, crest and inventory. On the scoreboard, choose **Stats & abilities** to open that player directly.

**Ability target** starts with the opponent who has the highest calculated max HP. Choose a specific opponent, test custom HP or compare everyone on the opposing side at level 18. Open **Highest opposing stats** to see who leads each stat. Under **Stacks & active effects**, record earned stats and temporary bonuses for the selected hero. See [target calculations](data/targets.md) for formulas and limits.

An item preview shows the current value, the result and the net change. Replacing Tainted Rounds with Demolisher adds 10 physical power and costs 30 percentage points of attack speed. Both grant 20% crit chance, so crit stays out of the preview.

**BAT** shows the [Basic Attack Timer](data/bat.md), estimated attacks per second and time between attacks. Search **Patch history** for BAT or its full name. **Movement & Blink** shows [Blink, jumping and movement settings](data/movement.md) and [ability distances](data/mobility.md). Changing an ability rank updates its range where the notes give separate values. *Unverified* means a measurement is missing or ambiguous.

Open **Scaling by stat** to see which abilities use each attribute. Set ability ranks and health percentages to compare builds. A leading **+** marks a partial value. Search **Patch history** by slot, attribute or version to trace the numbers back to Omeda.

Try [Murdock](https://nerdalytics.github.io/pred-matchup/#heroes/murdock) with Plasma Blade to see how physical and magical power combine. Try [Grux](https://nerdalytics.github.io/pred-matchup/#heroes/grux) with Double Pain at rank five and 50% health. Compare Stonewall to see the gain in healing. [Worked examples](data/examples.md) explain the arithmetic.

Estimates combine [base stats](data/hero-stats.md), [gear](data/item-stats.md), selected [item effects](data/modifiers.md) and [ability formulas](data/scaling.md). Primary values are raw. A separate estimate uses the selected target’s armor where possible. Effects marked *Descriptive only* are excluded from the numbers. [Patch history](data/patch-history.md) covers selected numeric changes. Some [ability slots](data/abilities.md) only have a partial formula or a description.

## Recommendations

[Strategy](data/strategy.json) supplies role shortlists, common builds and requirements for conditional items. The [ranking logic](advice.js) uses the known heroes and equipment on each side. Each player contributes at most once to each signal. For example, enemy healing raises anti-heal items, an ally who already provides anti-heal reduces their priority, and confirmed physical armor raises percentage penetration for physical attackers.

With all six slots filled, the site compares [one swap at a time](data/swaps.md). Each suggestion names the outgoing slot and item. Tap to see the gain, the passive you give up and comparisons for other eligible slots. **Keep your build** means no swap passed the recommendation rules. **Compare only** lets you explore an alternative without recommending a sale.

The weights are editorial. They do not measure win rates, model gold income or predict lane assignments. A build category is an approximation, especially for hybrid heroes. Suggestions are alternatives, not a purchase sequence. Tap a recommendation to check how its passive triggers.

## Data

The snapshot targets [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) and [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1). Sources and update instructions accompany the [heroes](data/heroes.md), [Eternals](data/eternals.md) and [items](data/items.md). Check [patch notes](https://www.predecessorgame.com/en-US/news/patch-notes) when the game changes. Stable IDs preserve saved matches.

Omeda documents [mirror picks](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-3), [four bans](https://www.predecessorgame.com/en-US/news/patch-notes/v1-5-patch-notes) and [six item slots](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18).

## Development

Serve the repository root with `python3 -m http.server 8000` and open [localhost](http://localhost:8000/). The site has no build step or runtime package dependencies. GitHub Pages serves the root of `main`.

Run `node --test` with Node 24 or 26. The [browser checks](qa/layout.cjs) run against local fixtures with external requests blocked. To run both engines, use the commands in [Check matchups](.github/workflows/check.yml). The CSS uses intrinsic layout, fluid sizing and scroll snapping. Keep viewport breakpoints out of CSS and JavaScript.

This is an unofficial fan project. Predecessor and game imagery belong to their respective owners. Game images load from the sources in the JSON files and fall back to initials. [Barlow Condensed](assets/OFL.txt) is distributed under the SIL Open Font License.
