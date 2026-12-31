# Stacking opportunities

Open [Icons → Stacking](https://nerdalytics.github.io/pred-matchup/#stacks) to look up triggers without picking a hero. Switch to **Stacking items** to see purchases only. Turn on **Names** for captions. In a player’s build, **Stacking opportunities** lists the effects that player can use. The [catalogue](../stacking.js) also includes skills, augments, Eternals and blessings with persistent, conditional or milestone bonuses. For example, RAM loses half its stacks on death.

The lower-right corner of an icon shows the cap or trigger. **999** means the effect has no listed limit. The icon always shows the same number.

| Icon | Filter | Example |
| --- | --- | --- |
| Gold number | Stacking items | Azure Core caps at **400** bonus mana. Orb of Growth evolves at **500** bonus XP. |
| Blue bolt | Charges | Tainted Scepter stores **15** charges. Lightning Hawk stores **100**. |
| Violet clock | Combat counters | Viper applies up to **6** temporary stacks. Fire Blossom can gain **40%** burn damage. |

Only growth and evolution affect early purchase priority. See [travel and attacks](../data/fight-items.md#travel-and-attacks) for how fights spend and refill charges.

## Buying order

The [build editor](../item-growth.js) favors suitable items with no listed cap, then items that need more qualifying events. It uses ordinary units for farm comparisons. A camp leader or takedown can shorten the route. An event count gives a rough order, since 15 hero hits and 15 ward kills can take different amounts of time.

| Purchase | What to do while you own it | Target |
| --- | --- | --- |
| [Malady](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L45234-L45239) | Trigger Demise by damaging a hero below 40% HP. A takedown resets its 45s cooldown. | +4 damage on future triggers per stack |
| [Manta Scythe](#manta-scythe) | Last-hit a siege minion or camp leader | +0.5 physical power per kill |
| [Soulbinder](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L38707-L38720) | Damage a hero with an ability from at least 1,450 units away. Farseer has an 8s cooldown. | +1 magical power per trigger |
| [Overlord](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L40850-L40855) | Kill ordinary units, camp leaders or heroes for 1, 3 or 5 stacks respectively | +1 HP per stack, with an extra 125 HP once at 100 stacks. [Stacking continues](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-5-patch-notes). |
| [Alchemical Rod → Azure Core and Soul Chalice → Resolution](../data/kills.md) | Start farming on the component. Each camp leader gives 15 mana and other units give 4. | 400 mana per path, up to 100 ordinary kills |
| [Orb of Growth](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L47550-L47555) | Collect 6 bonus XP per minion or monster, 15 per camp leader and 50 per takedown | 500 XP, up to 84 ordinary kills, then return to base |
| [Catalytic Drive](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L37506-L37519) | Execute minions or small monsters with the item | 20 executions, then return to base |
| [Luxforge Lantern](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L49632-L49637) | Kill wards or get takedowns | 15 events for 30 physical power |
| [Alternator](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L40983-L40988) | Damage heroes with your alternate ability, once per cast | 15 casts, then return to base |

The early preference fades as the game advances. It reaches zero at the third completed purchase or minute 30, whichever comes first. Thirty minutes is a modeling assumption. A fresh match starts at minute zero. Recorded slots stay fixed, and the build editor checks role, mana use and ability triggers. Explicit [damage, sustain and defense goals](builds.md#sort-items-by-goal) still rank the shop by measured gain. The build editor can bring a selected stacking item forward in the proposed order. [Tests](../test/purchase-order.test.js) check the updated gains, recorded purchases and shared mana counters.

Enter observed kills under **Unit kills** and other earned counts under **Stats & abilities → Stacks & active effects**. [Find best build](build-progression.md) estimates missing progress on both teams. Enter zero to keep a count at zero, or clear a counter to resume estimates. Lucky Feather earns gold and stays outside the six completed purchases. An evolution requires confirmation in the shop.

## Manta Scythe

On either team, the [Support role](../item-growth.js) leaves last hits to teammates. Automatic builds and suggestions consider Manta once you have **five confirmed finished items**. This is a late-game build rule. Components and dashed suggestions do not count. You can equip Manta at any time and record qualifying kills. Choosing another build profile leaves this role rule in place.

The [item text](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L39412-L39418) covers siege minions and camp leaders. [Omeda’s camp leader definition](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-technical-details) includes the largest monster in an ordinary camp, Red, Blue, Gold, Cyan, river buffs, Fangtooth, Primal Fangtooth, Mini Prime and Orb Prime. Record your own qualifying kills after buying Manta. A team objective or a change in CS alone gives no proof of a stack.

The [pit Seedling, Shaper and lane Seedlings](https://www.predecessorgame.com/en-US/news/patch-notes/v1-8-patch-notes) arrived after that definition. Count those only if the game awards a stack. For a solo check, record the passive count immediately before and after a basic-attack last hit on a pit Seedling. Record the killing blow too if testing a spell or Hunt. This isolates the eligibility question.

## Stacking crests

The [crest paths](../data/crest-paths.md) show how to reach each active. The [build editor](../build-selection.js) considers the Occult path early for ranged mages and hybrids with strong magical power scaling. A recorded crest always locks the path.

- **Occult → Warlock → Obelisk**. Use Condemn on a unit about to die. Its [12s cooldown](https://www.predecessorgame.com/en-US/news/patch-notes/V1-13-patchnotes) starts with activation. The [target struck by the enhanced basic must die within 3s](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L42309-L42325). Each Soul grants 1 magical power and 6 future Condemn damage. No cap is listed. Enter previously farmed Souls to override the search estimate. The fight simulates marked hero deaths and leaves non-hero targets outside the fight.
- **Rogue → Assassin → Ortus**. A takedown during Limit Breaker grants [3 permanent physical power](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L54219-L54260) and refreshes the 7s duration. Cooldown 90s.
- **Titan → Goliath → Saphir’s Mantle**. Use Atlas near enemy heroes. After 6s, [20% of the damage dealt](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L54102-L54143) becomes permanent max health. Cooldown 75s.

Check the magical power ratios in the crest picker. [TwinBlast’s Vaporize](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) deals physical damage with a 130% magical power ratio across both shots. [Vortex Grenade](../data/scaling.json) deals magical damage but scales with physical power. A scaling ratio alone does not establish that a spell can spend Condemn. The simulation requires a basic attack.
