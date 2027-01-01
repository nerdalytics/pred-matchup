# Using Pred Matchup

[Open Pred Matchup](https://nerdalytics.github.io/pred-matchup/) to set up a Predecessor draft or choose your next item.

Choose your role and tap any suggested hero to pick them. You can enter the heroes you know in any order. Standard and Other have no bans.

## Ranked draft

1. Choose **Dawn** (blue) or **Dusk** (orange). Enter each team's two confirmed bans in any order.
2. Tap **1–5** above your team to set your position. The [pick order](data/ranked.md) shows your overall number and highlights the current turn. For example, fifth on Dawn is pick #9. Fifth on Dusk is pick #10.
3. After a successful swap vote, drag a number or portrait onto another player on the same team. You can also focus a hero slot and press the left or right arrow key. Positions change immediately. The hero, build and fight targets stay with the player.
4. Tap your **+** for a shortlist, or pick directly from the cards under the teams. Suggestions exclude bans and taken heroes. They consider every revealed enemy without assigning them a lane. When you know the roles, switch to **In game** and drag any misplaced heroes to their lanes.

Open a ban slot to see heroes who win often and get picked when available. Tap **Adjusted win rate** to check the source. The date shows when we fetched the rates. [Pred.gg](https://pred.gg/heroes) combines all ranks and roles for the patches shown. Smaller samples have less influence. The [ranking rules](data/ranked.md#ranked-win-rates) affect draft suggestions only. Your fight estimate still uses your match settings.

## Draft choices and builds

Open **Draft choices** after each pick. Choose one [Eternal and two minor blessings](data/blessings.md) and one [hero augment](data/augments.md). The count under the portrait changes to **Ready** after all four choices. Leave unknown choices blank and tap the count to return later.

Switch to **In game**. Each row pairs the two players in one role. Drag a portrait to another lane on the same team or focus a hero and press ↑ or ↓. Players keep their items, levels and fight settings. The editor, item picker and fight simulation use the displayed lanes immediately. **?** and **Auto** mark suggestions that can change with new information. A swap confirms both heroes. Drop a portrait on its current lane label to confirm just that hero, or tap **Confirm lanes** for both teams. Set **Scoreboard role** to **Auto** to release an assignment. You can play any hero in any lane.

For a [local scoreboard scan](data/scan.md), close tooltips in the game and tap **Scan** between the teams. Take a straight-on photo of both teams or choose an image. Check **You** and the lanes. Tap any incorrect value to skip it or a yellow suggestion to include it. **Update** applies all checked changes together. Use **Undo** to roll back that scan.

Scan again during the match to review just the changes. A crest upgrade or item swap shows the old and new names together. Tap once to skip the whole swap. A **Sold** label marks a removal. Hidden heroes keep their saved builds. If any of a player's six slots are unclear, the scanner keeps their existing items.

Select any player to update their draft choices, crest and up to six items. Tap a blessing or augment to select it. Tap it again to clear it. Changing an Eternal clears incompatible blessings.

Tap **Find build** for the selected hero on either team. **Fill gaps** suggests a complete build and keeps the choices you entered. Dashed borders mark suggestions that count in fight estimates. Tap a suggested item to replace or record it. Open **Review build** to clear the rest. The **?** button hides explanations during play and restores them afterwards.

Open **Crest** to see a [quest and its upgrades](data/crest-paths.md). Select the stage you see on the scoreboard. For example, Marksman evolves into Sharpshooter. After completing that quest, choose Pacifier, Liberator, Eviscerator or Exodus.

Filter items by **Ability haste** for shorter cooldowns across your kit or **Ultimate haste** for an extra bonus to the ultimate. Some items grant both. Under **Stats & abilities**, the ultimate shows [how the two ratings add up](data/modifiers.md#ultimate-cooldowns) beside its cooldown.

Open **Unit kills** for each player. Enter actual kills, not the scoreboard CS. The slider and number field work together. Use the whole match for blessings, the time since purchase for items and the current stage for a crest. [Counting rules](data/kills.md) explain special cases such as Manta Scythe and partial quest progress.

## Compare a fight

**5v5 fight estimate** in Draft or In game shows the full team fight. When both heroes in a selected duel are known, the collapsed card also shows their 1v1. Open the card to set a duration from 5 to 60 seconds. The default is 20. The full team comparison always starts everyone together.

1. Under **Selected fight**, tap players on either side to include or remove them. **Picked heroes** starts with the heroes you know. **All ten** fills both sides. **Auto 1v1** resets your custom fight settings. In game, selecting a hero on either side pairs them with their opposite number in the same lane when both heroes are known.
2. Drag a hero onto an enemy to focus them. Drag a healer or shielder onto a teammate to prioritize that ally. Both preferences can be active at once. Drag to a different hero to switch, repeat the same drag to clear, or release in the gap to cancel. A picked hero joins the fight when included in a drag.
3. **Solid** arrows show your choices. **Dashed** arrows show simulated results. Attack arrows cross the middle. Green arrows along the outside show healing, shields, damage reduction, rescues and revivals. Open **Ability combos, survival & crowd control** for amounts per teammate and the share of selected fights in which a combo triggered. Choose **All ten** to check team interactions. You can scroll through the gap between teams.
   - Expand [**Most common opening**](data/combos.md) under a hero to see the first four casts and their average times from arrival. Check the effect percentages to see how often the follow-up landed. Eden and Wukong switch stances in **Auto**. Choose a fixed **Combat stance** to try one kit.
   - Open **Crits & cooldowns** under a hero to check their basic crits, [Imperator’s extra raw damage](data/critical-damage.md) and [time saved by items](data/item-refunds.md). When only one applies, the section shows **Basic crits** or **Item cooldown refunds**. Compare the cast counts to see whether a shorter wait helped.
4. **Arrivals, targets & playstyle** offers the same assignments without dragging. To model a gank, add the jungler and set **Join fight after** to 6 seconds. Choose **Protect** to defend a teammate or **Pressure** to attack vulnerable opponents. Any hero can play Support. Wraith, Gadget and Gideon also appear under Support as flexible picks.
5. Toggle **Kite at range** for either team to compare backing away with holding position. Both choices include [movement penalties when attacking](data/movement.md#kiting-in-simulated-fights). Try different hit chances, Blink decisions, evasive jumps, cliff cover or jump pads. In **Terrain**, select **Our outer tower** or **Enemy outer tower** to test a [dive](data/tower.md). Set the match minute to adjust tower damage. In **Team objectives**, set Fangtooth tiers and active buffs. Pick the Mini Prime holder and uncheck anyone missing Orb Prime or Primal Fangtooth. Shaper records lane pressure. See [objective assumptions](data/objectives.md).

With [Adele’s Court of Roses](data/hero-interactions.md#adele-and-court-of-roses), Iron Rose protects the nearest eligible ally automatically. The report below the diagram shows how often each ally got the barrier or why it did not appear. If Adele learned Iron Rose first, select her and open **Stats & abilities → Iron Rose → Rank → 1**. **Auto** normally unlocks it at level 3.

**Check the assumptions**

- Tap a label under **Draft choices** to read what the model uses for that choice.
- In **5v5 fight estimate → Simulation gaps · 5v5**, expand a player to check their hero, gear, crest and choices. Both teams are listed, even for a smaller selected fight.
- Open [**? → Simulation coverage**](https://nerdalytics.github.io/pred-matchup/#coverage) for [all reviews](data/combat.md#coverage). Search by name or effect. Under **Filter by type or status**, choose [**Source gaps**](https://nerdalytics.github.io/pred-matchup/#coverage/source) for uncertain data, **Partial** for approximations or **Omitted** for missing rules. [**Likely answers**](https://nerdalytics.github.io/pred-matchup/#coverage/likely) shows which values the evidence favors when sources disagree. Each [open question](https://nerdalytics.github.io/pred-matchup/#coverage/open) has a permanent number. Type [**#4**](https://nerdalytics.github.io/pred-matchup/#coverage/4) to go straight to Adele’s cooldown question. Expand a question to see what to record or copy its link. Include the number, game patch and result when sharing a clip or source. Links omit your match. [Resolved questions](https://nerdalytics.github.io/pred-matchup/#coverage/resolved) keep their numbers and sources.

**Low confidence** means at least one hero was sampled. With only Wraith entered, each 5v5 draws four teammates and five opponents. The selected fight counts its own missing heroes. Enter both lane opponents for a direct duel.

Open **Heroes → Abilities → Auto order** to check [skill priorities by role](data/skill-orders.md). Choose a rank to lock it or **Auto** to release it. For midlane Wraith, Knock, Knock! starts at level 1. At level 2 he can [mark a target and fire twice](data/wraith.md), weaving in basic attacks when he has time and range.

On the **In game** scoreboard, tap a hero and choose **Potion** next to their role. Outside Jungle the default is two Refillable charges. Select [Divine](data/potions.md) for the 250 gold upgrade, or change the charges left. Junglers have Hunt.

An empty board starts even. Once you enter heroes, the [fight model](data/combat.md) samples the remaining lineup and simulates 120 fights for each comparison. Empty equipment slots stay empty. A lead at the time limit counts toward the result. A sweep shows the actual score, such as 120/120. **Average combat results** shows how targeting affects the score. Compare the trials that favor nearby targets with those where attackers choose individual targets for the first three seconds. A team can lead the 5v5 and lose a lane duel. Neither score predicts who will destroy the enemy core.

## Save builds and matches

Tap **Builds** in the header on any tab. You can keep multiple versions for the same hero or match.

- **Builds** saves the selected hero’s role, level, ability ranks, profile, draft choices, crest, potion, ordered items and recorded progress. Give it a name such as “Kira offlane vs Steel” and tap **Save build**. In a recommendation or comparison, expand **Save build** and tap **Save copy** to keep the displayed build without equipping it.
- **Matches** saves the full draft and scoreboard together, including both teams, bans, pick order, items, progress, test hero, fight settings and shop filters. You can save a draft with empty slots and resume it later.

Use **Build notes** for the author’s advice or your own reminders about matchups and swaps. Search by name, hero, role, item or notes. Open a save to review it, rename it, replace it or delete it. Saving a new copy with the same name keeps both versions.

**Use build** loads the build onto the same hero or an eligible empty slot. The player keeps their lane. **Try in Heroes** opens the saved build separately, even if that hero is banned in the current draft. **Load match** replaces the working match. Tap **Undo** immediately after loading to go back.

The working match still saves automatically. **Reset** keeps named saves. Clearing site data removes them. Saves stay in this browser on this device. Share includes the open match and test build, and leaves out save names, notes and other saved versions.

## Compare builds across the roster

Open **Builds → Build tournament → View shared endgame standings**. You can start with an empty draft. Heroes rank by their best score. Search for a hero, expand its top ten builds and choose **Try in Heroes** to try one in your lineup. Opening the standings leaves your local run alone.

[Endgame](docs/builds.md#endgame) starts at generation 0 with 20 distinct builds per hero. Each of the next 200 generations keeps the best ten for each hero and adds ten new challengers. The top three builds take turns supplying item and draft variations. At least two challengers come from fresh shop draws. **Generation 7 of 200** means the initial field and seven generations have finished. The second number is the target.

Each level 18 build faces all 20 builds of every other hero in six duels per pairing. With 57 heroes, that’s 6,720 fights per build.

In Endgame, if both heroes survive the first 20 seconds, they take a 10-second break, then fight for up to 20 more seconds. Health and resources carry over. Regeneration, ongoing effects and cooldowns continue during the break. The sole survivor earns one point. If both survive or both fall, each earns half. Remaining health never breaks a tie.

Scores cover the current generation, so even a returning build’s score can change as opponents improve. Expand a hero to see three more measures on each build.

- **Eliminations** shows how often the opponent fell, including double knockouts.
- **Survival** shows how often your hero lived, including draws where both survived.
- **Score vs #1 builds** counts only the duels against each other hero’s top build. With 57 heroes, that’s 336 of the 6,720 fights.

When a challenger takes first place, it and the best returning build face the same opposing leaders in fresh duels. The new leader’s card shows both scores. **Improvements by generation** counts only challengers that also win this comparison. The extra duels leave the rankings unchanged.

When you return to the tab, Pred Matchup checks a small index at most once every ten minutes. The first notice shows the latest generation. Later notices count new generations since you last viewed or dismissed an update. **View results** loads the latest standings on demand. The browser keeps one verified copy when storage is available. You can skip generations without downloading the ones in between.

Tournament builds have six distinct Tier 3 purchases. Only **Support** can draw a crest from the Consort or Guardian quest, including Pygmy Dust. This keeps support income assumptions out of farming builds. Stacking and evolving items come first, followed by other items in [recipe affordability](docs/builds.md#planning-for-early-recalls) order. Expand **Purchase costs** to plan an early recall. You can still equip and reorder items manually in **Heroes**.

The [number on an icon](docs/early-items.md) shows a limit or trigger. Gold marks growth or evolution, a blue bolt marks charges and a violet clock marks a temporary combat effect. **999** means no listed cap. These numbers stay the same as you earn stacks or spend charges.

### Run a local tournament

Under **Run on this device**, choose a comparison or start a **Custom goal search**. Your results stay in this browser. You can read the shared standings without running any fights.

| Question | Choose | How it scores |
| --- | --- | --- |
| Which builds do best against the current level 18 field? | View shared endgame standings | Wins plus half the draws, with a second exchange if needed |
| Which build protects a carry or punishes one enemy? | Goal rankings | A separate three-generation search with ten goals. Each has its own formula out of 100 |
| Can I run one of those goals myself? | Custom goal search | The goal ranking rules with your hero, role and generation settings |
| How do suggested builds compare in shorter duels? | Hero fit, Nine profiles or Cumulative duels | One exchange. The higher remaining health fraction breaks a survival tie |

Local runs never add a generation to shared Endgame. Change the duel timer in **In game** before you prepare a run. **Prepare builds** lets you review the fight count before starting.

- **Hero fit** gives every hero one build. Start here for the shortest complete comparison.
- **Nine profiles** compares the distinct builds suggested for each hero’s first listed role.
- **Cumulative duels** adds one build per hero each round and keeps earlier opponents in the field. It starts with profiles and item synergies, then tests ten challengers per hero each generation. **Finish one round** pauses after the next round. **Improvements by round** shows which builds improved and by how much. These local rounds advance independently of Endgame.
- **[Custom goal search](docs/builds.md#evolutionary-search)** improves builds for one hero or the roster. Choose a role and a ranking, then **Prepare search**. Use **Tank 1v1** to judge solo durability against physical, magical and hybrid heroes. **Tank 2v2** tests mixed damage with both enemies focusing you. **Support** tests how well you protect a teammate.

For a [counterbuild](docs/builds.md#counter-by-matchup), choose **Custom goal search → Counter**. Leave **All opponents** selected to find a separate build against each enemy. Pick one opponent to narrow the search. For example, choose Kira as your hero and Steel as the opponent. The search first finds Steel’s winning builds in the other nine rankings, then tests Kira against those builds. In **All rankings**, the opponent filter applies only to Counter.

**Start tournament** and **Resume** run while the tournament stays visible, up to the next scheduled pause. The browser can share the work across CPU cores. **Pause** stops the workers and keeps the last saved batch. Hiding or closing the tournament also pauses it. Reopen it in the same browser to continue. Changes to the game data or simulation rules can make a checkpoint incompatible. **Discard run** asks before deleting the tournament and its results. Clearing site data also deletes the checkpoint.

While paused or finished, search for a hero and tap a build to try it in **Heroes**. Each opponent hero counts equally. Mid-round results can favor a build that has faced fewer tough opponents. Even at a round boundary, the [duel score](docs/builds.md#build-tournaments) only describes the builds tested so far.

## Rank builds and look up duels

Open **Builds → Build tournament → Goal rankings** for the separate searches by objective. Overall opens first. Switch rankings to load one at a time. For **Counter**, choose the opposing hero, then search for your own hero. Reopening a ranking uses its cached copy when available. Choose **All rankings (ZIP)** to download every ranking. Unzip it and use **Open results file** with any individual JSON.

When a local run is paused or complete, tap **Rank builds** to see it alongside the hero names or **Export results** to download a copy with individual matchup scores. The browser saves duel details for up to 5,000 builds and 11 million pairings. With 57 heroes, that fits 83 builds per hero. As more rounds arrive, the weakest builds for each hero drop out of the comparison list. Earlier fights still count toward scores and never need to be replayed to resume. Some older runs stopped recording details at three or six million pairings. Your saved builds, notes and current match stay separate.

Beyond the recording limit, choose **Export standings** to save your builds, scores by opposing hero, improvements and progress. To read the file on another device, choose **Open results file**. If the browser profile has no saved tournament, **Continue from standings** lets you pick up where you left off. With an existing run, you can view the file without replacing that run. Standings files cannot show individual matchups.

Custom goal search shows finished rankings directly. Choose a ranking, then expand a finalist for its score by opponent. For **Counter**, select the enemy first and search for your hero. Expand a finalist to see how it scored against each of that enemy’s winning builds. Compare the two challengers with Hero fit and tap **Try in Heroes**. The [score guide](docs/builds.md#reading-the-scores) explains what each ranking rewards.

For the other local pools, filter the ranking by hero and expand a build to see its gear and try it in **Heroes**. Choose **Compare** on two builds to read their six-fight record. **Swap sides** reverses the perspective. After choosing the first build, you can narrow the list to opponents it faced. A missing matchup has no score. The tournament reuses matching results and simulates missing pairs. The [runner instructions](docs/builds.md#export-and-publish-tournament-results) cover longer runs, resuming after Ctrl+C and automatic publication through GitHub.

## Rate a build from a photo

1. Open **Builds → Scan build**. Take a photo of the game’s Builds screen or choose an image. You can also enter the items manually. [The scanner](data/scan.md) reads the six **Final Build** icons in purchase order. Leave **Alternatives**, **Setup** and **Start** out of the row.
2. Check the crops against the matched items. Tap any item to correct it, or use **Adjust row → Read this row**. Choose the hero, role and optionally the crest. Names and descriptions are manual. The photo stays in your browser.
3. Tap **Review build**. Pick an enemy from your match or a sample opponent. Open **Compare opponents** to see how the results change and tap a row for details. The quick build and missing draft choices can change with each opponent.
4. Check **Matchup notes** for relevant counters, combinations or stacking windows. Expand **What each item does** for the effects included in the simulator. **Edit items** takes you back to the row to try a swap.
5. Use **Save build → Save copy** to keep the items and your notes. **Try in Heroes** lets you set the augment, blessings, Eternal, crest or stack counts separately from the match. Open **Builds → Rate current build** to test your changes. You can also open a saved build and tap **Rate build**. Ratings require six finished items.

### Reading the rating

[Each comparison](build-rating.js) gives both builds 24 one-on-one fights at level 18 against the same opponent. They share draft choices and starting seeds. The quick build fills missing choices. Check **Opponent and assumptions** for the actual picks, starting health and fight settings. The app estimates empty slots and keeps recorded enemy gear. Rating a current build on either team uses that player’s side and the opposing roster. A saved build or photo takes your place for the simulation.

[Purchase order](build-progression.js) changes the time available to stack and evolve. Recorded progress, including a zero you entered, takes priority. The estimate uses the later of minute 30 and the match time. Each of three farming rates gets four seeds and both initiative orders.

The survivor wins. If both heroes survive, the higher remaining health percentage wins. Equal results count as draws. Compare costs, damage, healing and health alongside wins. A close result can change with different assumptions. A solo duel cannot tell you how well a support protects teammates or how often a sniper can keep an opponent at range. Photos of older builds use the app’s current item data.

## Share a match

Bookmark the current address or choose **Share** to copy a [match link](data/sharing.md). The link includes saved shop searches across heroes and modes. Anyone with the link can read them. A shared match takes priority over local progress. Editing it updates the local copy. Previously shared links keep their original choices.

When you return to an open page, the [update check](update.js) can reload a new release using the same address. Stats and fights use the latest published data.

## [Icons](https://nerdalytics.github.io/pred-matchup/#icons)

Open **Icons** next to **Heroes** without selecting a player. Search by name, owner, effect or ingredient. Tap the tag button (**Names**) for captions. Tap a result to inspect it. Use the arrows to move through the filtered list. Switching to your match and back restores your place.

In **Items**, choose **Class** to group finished and evolved gear as Sharpshooter, Mage, Assassin, Fighter, Tank or Support. Components and supplies keep their usual sections. Switch back to **Tier** to compare recipes at the same stage. Class describes how the shop groups an item. Any hero can still try it.

Tap **Filters** to combine properties. **All · AND** requires every selection. **Any · OR** includes an icon if at least one selection matches. The category and search box narrow both modes. With **All icons** selected you can also combine types, such as **Items** or **Crests**. Tap the result count to apply, then remove individual filters or **Clear** the set. You can also type `lightning hawk OR storm breaker` in the search box. Words within each alternative must all match.

Try **Items** with **All · AND**, **Magical damage** under **Item effects** and **Physical power** under **Damage scales with**. Lightning Hawk, Storm Breaker and Tainted Rounds all add magical damage to basic attacks. **Gear stats** covers the bonuses the item grants. **Damage scales with** covers the inputs to the effect. For example, Tainted Rounds uses your crit chance even on a hit that does not crit.

In a tournament build, saved build detail or recommendation, tap a gear or perk icon to inspect the same description without leaving the build. Follow recipe components from there and close the description to return to the same place.

Tap a group heading to hide or show its icons. For example, tap **Items** above the first grid to collapse all item groups, then open **Tier 3**. A search temporarily shows matches in hidden groups. Clearing the search restores your choices.

Each category has its own sort menu. Tap **Name** to choose an attribute, then the arrow to reverse the order. The selected values appear below the icons. Entries without that attribute come last in either direction.

- **Items** group by tier or use. Compare prices, stats and [recipe payments](docs/builds.md#planning-for-early-recalls). Search **smite** to find [Hunt](https://nerdalytics.github.io/pred-matchup/#icons/item/hunt) and [Wild Hunt](https://nerdalytics.github.io/pred-matchup/#icons/item/wild-hunt). [Potions, vision tools, jungle gear and tonics](data/utility-icons.md) stay outside the six equipment slots.
- **Crests** group by starting crest. **Heroes** appear under every listed role but count once in the search total. Sort heroes by level 1 stats.
- **Abilities** and **Augments** group by hero. Compare ability slots or rank 1 cooldowns.
- **Eternals** group by family. **Blessings** group by Eternal. Choose **Blessing row** to see which choices share a row.

The **?** button stays in the header across all four tabs. Turn it on to see what the fight model uses when viewing an augment, Eternal or blessing. Turn it off for a compact view. Your choices, their icons and the **Names** setting stay intact.

Tap any component in a recipe to inspect its stats and ingredients. For example, open [Malady](https://nerdalytics.github.io/pred-matchup/#icons/item/malady), then tap either **Honed Kris** and follow it to **Shortsword**. The parent button and browser Back take you up one level. **Results** or the active **Icons** tab takes you straight to the grid with your search, category and scroll position intact. Browsing a recipe never equips an item.

Use [**Stacking**](https://nerdalytics.github.io/pred-matchup/#stacks) to find opportunities across items, crests, abilities, augments, Eternals and blessings. **Stacking items** narrows the list to purchases. Choose **Charges** or **Combat counters** to find rechargeable items or temporary effects. In a build, open **Stacking opportunities** to see how to earn stacks with your current choices.

## Item shop

For one purchase, tap the item strip under a hero, then tap the item. The scoreboard returns automatically with an **Undo** button.

For several purchases, tap **Items** beside either team or tap an inventory slot in the player editor. Tap one item after another. Each tap saves the item and selects the next empty slot. Tap another portrait to switch players without closing the grid. **Undo** reverses the selected player’s last change while the grid is open. When all six slots are full, tap the slot to replace or remove.

[Drag items to reorder them](docs/builds.md#change-purchase-order) in the editor or the six slots at the top of the shop. Dropping onto another item shifts it over. Dropping into a gap moves just the dragged item. You can also use the left and right arrow keys. Dashed suggestions remain dashed, and recorded stacks stay with the item.

The shop starts on **Tier 3**. **Hero fit** sorts items using [ability scaling, basic attack traits, class and role](item-fit.js). It gives [early stacking items](docs/early-items.md) a boost before the third completed purchase or minute 30. The quick grid holds its order while you tap. Reopen it to update the ranking. Use **Filters** to sort by name or price or narrow the list by class, stat or effect. **Clear filters** restores Hero fit and Tier 3.

Tap **Hero fit** to [compare purchases by goal](docs/builds.md#sort-items-by-goal). Choose **Tank** for health, armor and regeneration, **Support** for ally healing and shields, or **Utility** for haste, spell shields and matchup counters. For damage and personal survival, try **Overpower enemy**, **Burst damage**, **Sustain**, **Survive burst** or **Anti-tank**. Each change includes what you give up in the selected slot. The same goal applies to suggestions and swaps for this hero and game mode.

Choose **Tier 1** or **Tier 2** for components, **Evolved** for earned upgrades or **All** to see everything. Open **Details** for stat changes and recipes. Tap **Quick** to return to the grid.

Tap an item to change just the selected slot. To combine purchases, open its [recipe](data/recipes.md). If you select a free slot or one containing a required component, the recipe shows which slots it will use, the remaining gold and the net change to stats and abilities. **Assemble** takes the listed components and puts the result in that slot. For example, two Tunics and 300 gold make Steel Mail. You can also assemble a suggestion using the slot of the first matching component.

The browser remembers filters and sort order by hero and game mode. Apart from the shared goal, items, crests and suggestions each have their own settings. An unfinished search stays until you select a result or clear it. **Reset match** keeps the role, mode and shop preferences. These settings and the current match stay on this device when browser storage is available.

## [Hero stats and abilities](https://nerdalytics.github.io/pred-matchup/#heroes)

Select **Heroes** to view a player’s build or **Browse heroes** to experiment without affecting the match. The test build keeps its level and compatible gear when you browse another hero. Choosing Phase removes Warp Stream from that build. Each player has their own level, crest and inventory. On the scoreboard, choose **Stats & abilities** to open that player directly.

Tap **Controls** beside **Find build** or **Review build** in Draft, In game or Heroes to see the selected hero’s [default buttons](data/abilities.md#reading-the-slots). For Greystone, **Secondary** is Sacred Oath (L2) and **Alternate** is Assault The Gates (R1). Press L1 and R1 together for his ultimate.

The guide starts on PlayStation. Look for the face button symbols beside Blink, Crest, Modifier and Jump. Choose **Xbox** or **Keyboard** in Controls or above the ability list to update button labels throughout the match. Shared links include the layout and resetting the match keeps it.

**Ability target** starts with the opponent who has the highest calculated max HP. Choose a specific opponent, test custom HP or compare everyone on the opposing side at level 18. Open **Highest opposing stats** to see who leads each stat. Under **Stacks & active effects**, record earned stats and temporary bonuses for the selected hero. See [target calculations](data/targets.md) for formulas and limits.

An item preview shows the current value, the result and the net change. Replacing Tainted Rounds with Demolisher adds 10 physical power and costs 30 percentage points of attack speed. Both grant 20% crit chance, so crit stays out of the preview.

**BAT** shows the [Basic Attack Timer](data/bat.md), estimated attacks per second and time between attacks. Search **Patch history** for BAT or its full name. **Movement & Blink** shows [Blink, jumping and movement settings](data/movement.md) and [ability distances](data/mobility.md). Changing an ability rank updates its range where the notes give separate values. *Unverified* means a measurement is missing or ambiguous.

Open **Scaling by stat** to see which abilities use each attribute. Set ability ranks and health percentages to compare builds. A leading **+** marks a partial value. Search **Patch history** by slot, attribute or version to trace the numbers back to Omeda.

Try [Murdock](https://nerdalytics.github.io/pred-matchup/#heroes/murdock) with Plasma Blade to see how physical and magical power combine. Try [Grux](https://nerdalytics.github.io/pred-matchup/#heroes/grux) with Double Pain at rank five and 50% health. Compare Stonewall to see the gain in healing. [Worked examples](data/examples.md) explain the arithmetic.

Estimates combine [base stats](data/hero-stats.md), [gear](data/item-stats.md), selected [item effects](data/modifiers.md) and [ability formulas](data/scaling.md). Primary values are raw. A separate estimate uses the selected target’s armor where possible. Draft choices have separate labels for effects used in fights, build calculations and reference text. The fight panel lists known gaps. [Patch history](data/patch-history.md) covers selected numeric changes. Some [ability slots](data/abilities.md) only have a partial formula or a description.

## Recommendations

Open **Find build** and choose a **Build profile**. [Good fit, Neutral and Poor fit](docs/profile-fit.md) reflect your hero’s abilities, scaling, role and confirmed augment. Select any profile to see the reasoning. The [quick build](item-impact.js) considers the hero’s scaling, role and gear across item classes. The profile also sets the item goal for this hero and game mode. Recorded purchases stay in place.

If you play the **Support role**, the build editor assumes you leave farm to teammates. It considers [Manta Scythe](docs/early-items.md#manta-scythe) after five confirmed finished items. You can still add it yourself and enter the kills you earned.

Changing your profile gives you a **Quick build**. Tap [**Find best build**](docs/builds.md#comparing-builds) to test level 18 combinations in simulated fights. [**Progression**](docs/build-progression.md) shows estimated shopping times, stacks and evolutions for the build you select. Both teams keep recorded counts, including zero. Leave a field blank for an estimate. **Purchase costs** shows the cheapest start and the largest payments for the open slots. **Compare builds** shows the finalists, including compatible Pred.gg three-item cores. Tap one to see its six items and draft choices, then apply it or go **Back to best**. If you already entered six items, **Compare from scratch** includes them as a reference and leaves your scoreboard untouched.

**Find best build** also tries tournament finalists for your profile and the opponents in your selected fight. It adapts them to your recorded choices, then scores them in your match. You can still search without published rankings. The fight counts show how many simulations ran and how many came from this browser. Repeating a search can reuse every fight. Changing only the duel target can still reuse the team fights.

[Strategy](data/strategy.json) supplies role shortlists, starting weights and requirements for conditional items. The [ranking logic](advice.js) uses the known heroes and equipment on each side. Each player contributes at most once to each signal. For example, enemy healing raises anti-heal items, an ally who already provides anti-heal reduces their priority, and confirmed physical armor raises percentage penetration for physical attackers.

With all six slots filled, the site compares [one swap at a time](data/swaps.md). Each suggestion names the outgoing slot and item. Tap to see the gain, the passive you give up and comparisons for other eligible slots. **Keep your build** means no swap passed the recommendation rules. **Compare only** lets you explore an alternative without recommending a sale.

The weights are editorial. They do not measure win rates, model gold income or predict lane assignments. A build category is an approximation, especially for hybrid heroes. The item cards below the editor are separate alternatives for your next purchase. Tap a recommendation to check how its passive triggers.

## Data

The snapshot targets [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) and [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1). Sources and update instructions accompany the [heroes](data/heroes.md), [Eternals](data/eternals.md) and [items](data/items.md). Check [patch notes](https://www.predecessorgame.com/en-US/news/patch-notes) when the game changes. Stable IDs preserve saved matches.

Omeda documents [mirror picks](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-3), [four bans](https://www.predecessorgame.com/en-US/news/patch-notes/v1-5-patch-notes) and [six item slots](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18).


## Reviewing balance changes

[Open the patch archive](https://nerdalytics.github.io/pred-matchup/patches.html) to search the articles, look up individual hero changes, inspect numeric observations or compare flagged changes. Use **Heroes → Patch history → Review gaps** for one hero. Each finding links to both sources. A highlighted position shows where the values diverge.

[How to audit an update](data/archive.md) · [Continuity rules](data/continuity.md)

This is an unofficial fan project. Predecessor and game imagery belong to their respective owners. Game images load from the sources in the JSON files and fall back to initials. [Barlow Condensed](assets/OFL.txt) is distributed under the SIL Open Font License.
