# Unit kills, shop passives and crest quests

In **In game**, choose a player and open **Unit kills**. The same panel is available in **Heroes**, including the test build. Drag the slider or enter a precise count in the adjacent box. Each player's counters are independent and travel with a [match link](sharing.md).

## Creep score

Count the individual units credited by the game. A scoreboard creep score (CS) cannot recover the number or type of units killed.

- Omeda's [1.15 camp changes](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) assign **5 CS per complete standard jungle camp**, including the red and blue buff camps. The note explicitly excludes river buffs, Gold, Cyan, Fangtooth, Shaper and Orb Prime.
- Community references list [Cyan at 4 CS](https://predecessor.wiki.gg/wiki/Cyan_Buff) and [Gold at 4–7 CS](https://predecessor.wiki.gg/wiki/Gold_Buff). Their current values have not been independently confirmed. The [minion reference](https://predecessor.wiki.gg/wiki/Minions) describes a changing siege wave cadence. No CS values, spawn schedule or game clock are used to estimate kills.

## Counting rules

Use the whole-match total for blessings. Enter kills separately for each item **while owned** and for the **current crest stage**. For example, with 140 unit kills this match and five siege minions and six camp leaders since buying Manta Scythe, enter 140, 5 and 6 respectively. This gives +5.5 physical power from the passive. Never add those 11 kills to the 140 a second time.

Counters can be entered independently for a partial scoreboard. An empty field contributes zero on the scoreboard. [Find best build](../docs/build-progression.md) estimates missing progress for both teams. Record zero to disable the estimate. Whole-match takedowns stay with the hero across blessing changes. Specialized entries do not imply a known whole-match count. Swapping gear removes that passive's counters. A Font component and its upgrade share one counter. Earlier kills will never be credited automatically to a newly purchased item.

The reference for current item names and values is the [1.19.1 community export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json), checked against [item effects](modifiers.json). These are the standard rules. The limited-time **Overclocked** section of [patch 1.18](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) lists distinct amounts, including 1 power for a Manta camp leader. Selecting Other does not enable those variants.

| Source | Count and effect |
| --- | --- |
| [Xyris](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15) | Start at +3% damage. Each complete group of ten unit kills adds 0.4 percentage points, capping at +19% after 400 kills. This changes the simulated damage multiplier. |
| [Bone Collector](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) | At 100 unit kills, gain 10 percentage points of crit chance. |
| [Bottomless Vial](https://www.predecessorgame.com/en-US/news/patch-notes/v1.14.4_Patch_Notes) | Each river buff kill grants 5 permanent magical power. |
| Manta Scythe | Add 0.5 permanent physical power per siege minion or camp leader killed. The [community item text](https://predknowyourstats.netlify.app/?itemId=278&view=items) gives those two qualifying categories. The [camp leader list](../docs/early-items.md#manta-scythe) includes river, Gold and Cyan buffs. Seedlings and Shaper remain unconfirmed. |
| Overlord | Other units grant one stack, camp leaders three, heroes five. Gain one health per stack and another 125 health at 100 stacks. A positive confirmed stack total overrides the calculated count. Set that field to zero to use kill counts. |
| Alchemical Rod → Azure Core and Soul Chalice → Resolution | Each passive grants 4 mana per other unit or 15 per camp leader, up to 400 mana. On reaching the cap, Font converts 3% of bonus mana to additional magical power. Potent Font grants 2.5% of bonus mana as physical power. Omeda's [technical notes](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-technical-details) establish the bonus-mana basis. The newer export supplies current values. |
| Luxforge Lantern | Add 2 physical power per ward kill or takedown, up to 30. |

[Forage and Voracity](blessings.json), Lucky Feather and Orb of Growth show extra gold, XP or evolution progress. They never change the inventory or level on the scoreboard. [Find best build](../docs/project-items.md) can evolve the Orb in its projected fights. Enter current health and observed gear separately.

## Crest progress

The [eight crest paths](crest-paths.md) use the export's quest descriptions. Each evolution starts another quest. Pick the observed crest stage manually. Reaching the displayed goal never silently replaces a selected crest.

| Crest family | Current-stage estimate |
| --- | --- |
| Marksman | 3 health per unit kill and 1 per qualifying basic hit, up to 150 |
| Rogue and Occult | 4 health per kill and 3 per qualifying ability hit or damage event, up to 200 |
| Magician | 5 mana per kill and 4 per qualifying ability hit, up to 300 |
| Titan and Warrior | Record observed healing up to 340 and 200 respectively. The 10-second recovery depends on damage and timing, so a kill count alone is insufficient. |
| Guardian and Consort | Each spent charge earns 15 gold toward 150. Kills alone grant no quest progress. |

The first three rows assume full restoration from each event. Enter hits that qualify separately from the counted kills. The game may credit less after overhealing, full mana or overlapping triggers. Quest progress does not add permanent stats.

[Calculation code](../kills.js) · [Stat pipeline](../stats.js) · [Threshold and link tests](../test/kills.test.js)
