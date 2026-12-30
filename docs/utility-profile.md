# Utility

Pick **Utility** to rank gear by cooldowns, spell shields and answers to the opposing team. The shop shows the change in utility points for a purchase or swap. These points are [ranking weights](../utility-goal.js). The [fight search](builds.md) still checks complete builds in combat.

## Cooldowns and spell shields

- One point of ability haste earns one utility point. Ultimate-only haste earns a quarter as much when the ultimate is trained. The score discounts half the listed haste on a purchase whose power type is outside the [hero's usual kit](../data/heroes.json). Heroes tagged for basic attacks can use physical power.
- For Ashbringer, Timewarp, Volcanica and Alternata, the [rotation estimate](../goal-score.js) compares basic ability casts with and without their refunds, holding stats and hero mechanics fixed. The average percentage increase contributes up to 25 points. This limits the influence of uninterrupted attacks and spell rotations. A fight too short to get another cast earns no refund credit.
- Crystal Tear earns 15 points when the hero can heal or shield an ally. With a trained ultimate, Tyranny and Elysia get up to 20 and 25 points, scaled by the share of the fight covered by one activation. Other conditional refunds, including takedowns, can still matter in [timed fights](../data/item-refunds.md).
- Mesmer and Spellbreaker share [one spell shield](../item-stats-combat.js). It earns 28 points, rising to 36 against crowd control or burst. A shield bundled with a secondary power type earns 40% of those points. Owning both keeps their individual stats and counts the block once.

## Matchup bonuses

The score checks known opponents, their abilities, Eternals and gear. Each answer earns its bonus once across the whole build. An item can answer multiple threats. Without known opponents these bonuses stay at zero.

| Enemy threat | Response | Points |
| --- | --- | ---: |
| Healing | Applicable healing reduction | 24 |
| Shields | Extra damage to shields | 22 |
| Critical strikes | Crit protection | 26 |
| Basic attacks | Basic attack protection | 18 |
| Crowd control | Cleanse | 20 |
| Crowd control | Tenacity rating T | 50 × T / (100 + T) |
| Crowd control | Enra’s Blessing or Truesilver Bracelet with a trained ultimate | 12 |
| Dive or engage | Peel | 14 |
| Mobility | Control when peel has not already scored | 12 |

For example, Tainted Scepter needs a source of magic damage. Tainted Guard needs a basic attacker who benefits from healing. Tainted Charm assumes close contact from a melee wearer or an enemy dive. Greystone’s Tainted Oath with a trained secondary and Festering Wounds with a trained immobilization already cover healing reduction. The timed fight also checks burn triggers for Festering Wounds. Read the [item effects](../data/modifiers.json) for exact triggers and the [regression tests](../test/utility-goal.test.js) for example matchups.
