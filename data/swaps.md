# Full builds

Once your equipment slots are full, tap a card to compare its highlighted replacement with keeping your six items. The five other slots stay fixed. Expand any other eligible slot to inspect its own tradeoff. The build changes only when you tap **Replace**. Each suggestion is a separate choice. After a swap, the site evaluates the new build again.

## Example

In the [Murdock and Faith test](../test/swaps.test.js), both builds have six items. Murdock has Sky Splitter, Lightning Hawk, Vanquisher, Demolisher, Imperator and Dust Devil. Faith has the [tank build](strategy.json). Tainted Rounds can reduce healing. The suggestion highlights Dust Devil in slot 6. Selling Demolisher instead would give up physical penetration against the recorded armor, so that comparison carries a warning.

## How Best match chooses a swap

1. The [ranking logic](../item-priority.js) reads heroes, Eternals, crests and equipment from both teams. It checks each eligible purchase against the [inventory rules](../match-rules.js) with one slot open at a time. It excludes duplicates, incompatible purchases and direct purchases of evolved items.
2. It scores the incoming and outgoing items against the same retained gear. The score uses the hero’s core priorities, the strongest matching synergy and the weight of each distinct relevant counter the other completed gear does not provide. Enemy purchases can introduce threats or increase their weight. Allied anti-heal and anti-shield reduce the priority of buying another source.
3. A suggested swap must increase that score, preserve relevant counter coverage and either add a counter or replace unfinished gear. Evolved items and Overlord with recorded stacks are protected from automatic recommendations. A manually selected comparison can still give up a counter, stacks or an evolution.
4. With no qualifying swap, **Keep your build** appears. **Compare only** identifies alternatives you can inspect. Filters can also hide recommended swaps.

## Choosing a combat goal

Select a [goal](../docs/builds.md#sort-items-by-goal) in **Sort suggestions** or **Sort items** to rank eligible swaps by their effect on damage, personal recovery or durability. A gain of at least 1% or 1 HP/s can qualify even without a new counter. Swaps that lose a unique counter, an evolution or Overlord stacks stay under **Compare only**. The item shop still lets you inspect the change for any slot.

## Limits

The score is an editorial matchup estimate. The [stat](../stats.js) and [ability previews](../ability-view.js) show the modeled consequences independently. Check the outgoing passive and the incoming trigger before selling. Item prices show full purchase cost. The calculation excludes resale gold, available cash, unrecorded effects and how reliably each player can activate a passive. It cannot predict the outcome of a fight.
