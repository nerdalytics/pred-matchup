# Grim.EXE and Plasma Blade in build comparisons

The [candidate search](../rotation-estimate.js) compares one rotation plus one or four seconds of attacks. The [shop goals](../item-goals.js) use three seconds for burst and the selected fight duration for sustained damage. Both use the same [shot estimates](../grim-estimates.js). The [timed fight](attack-chains.md#grimexe) determines what actually lands in each simulated encounter.

## What contributes to a shot

Both modes deal magical basic damage. Physical power still increases the base attack. Each affordable [Assault shot][mode] adds 10% of total physical power and 8% of magical power before crit and magic armor. The shop also separates physical on-hit damage from [Resolution and Sky Splitter](attack-chains.md#grimexe). The shorter candidate search compares the hero's own hits and does not add those item procs.

For example, [Plasma Blade][blade] grants 35 physical power and 45 magical power. This adds 23.625 to [The Inverter](scaling.json) and another 7.1 to a trained Assault hit, before crit or armor. Its attack speed affects how many hits fit in the window. Its powers also contribute to spells and Pulsefire.

With no other sources of crit, the [first six consecutive hero hits](../critical.js) roll at 20%, 24%, 28%, 32%, 36% and 40%. The estimate starts cold, drops the stacks after a three-second gap and caps each roll individually. Five stacks add no extra chance if the build already reaches 100%. The [shop shortlist](../item-impact.js) and [trade comparison](../rotation-estimate.js) use the average over the available hits. The shop also uses that average for Ashbringer refunds and the uncapped points for Tainted Rounds. It prices spells at opening crit chance.

## Assumptions

- Reserve mana for damaging casts first. Prefer Assault while affordable. When mana runs low, use Sentry to recover mana and build attack speed. Only the timed fight checks movement, cleave, shield refunds and actual cast order.
- Space damaging contacts evenly on each target. [Pulsefire](attack-chains.md#grimexe) requires a second hit within four seconds. After detonation, eight seconds must pass before applying a fresh mark. The shop approximates Reboot.exe refunds from the basic attack cadence. Actual detonation times depend on ability hits as well.
- Count a partial final attack proportionally. This lets small increases in attack speed contribute to a quick estimate. The timed fight resolves whole attacks and individual critical rolls.

[Regression tests](../test/grim-estimates.test.js) check both roles, untrained Assault, mana exhaustion, armor, stack expiry, partial shots and crit saturation. A better shortlist score does not guarantee a place in the final six.

[mode]: https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L33409-L33463
[blade]: https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L52984-L53032
