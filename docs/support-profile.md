# Support

Choose **Support** to rank gear by how much it can heal, shield and protect one nearby teammate. The [shop](../item-goals.js) shows the change in **aid/s** for each purchase or swap. One point represents one HP healed, shielded or saved from incoming damage per second. A shield counts at its full value, even if it might expire. The [timed fight](../fight.js) checks actual targets, distances, injuries and cooldowns.

## How to read the estimate

The [calculation](../support-goal.js) uses a comparison teammate who stays within reach at 35% health. At level 1 that teammate has 600 maximum HP and 30 of each armor. At level 18 the values are 2,000 and 70. Incoming damage after armor, damage dealt by the teammate and damage dealt by the support each use a fixed rate of 40 HP/s at level 1 and 100 HP/s at level 18. Values scale linearly between those levels. These are comparison assumptions. Keeping damage fixed lets a support weapon earn credit through its actual healing or protection effects.

The estimate reads [trained abilities and cooldowns](../fight-profile.js), [power scaling](../scaling.js) and the selected fight duration. It allows one opening cast and averages repeats using the duration divided by the cooldown. It assumes uninterrupted casts and sufficient mana. It includes Timewarp, one activation of Elysia or Tyranny per equipped item with a trained ultimate, and the average effect of Crystal Tear after the first aid event. Heal and shield power applies to ability rows labeled heal or shield. Item effects, crests and regeneration use their own formulas.

## When gear helps

- **Xenia** shields a teammate within 200 units every 10 seconds. **Enra’s Blessing** needs an enemy with a trained immobilization and can trigger once per 15 seconds on this teammate. A silence alone earns no shield. [Enra’s Protection](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes) shields for 50 + 30% magical power + 8% maximum health. The simulator assumes the wearer supplies the health term. **Lifecore** charges from hero damage and needs another hit to release a heal. These [items](../item-events.js) can let heroes without ally spells trigger other gear.
- **Lunaria** needs stored damage and a heal or shield to release it. **Crystal Tear** and **Everbloom** also need an aid event. The estimate groups healing ticks by effect and approximates Song as one event per second. It averages buff uptime and charge spending across the window. **Devotion** boosts [direct aid](../combat-effects.js) because the teammate stays below 40% health.
- **Vanguardian** adds [armor](../item-stats-combat.js). **Void Conduit** lets the teammate recover health through their own damage. **Tranquility** and **Sanctification** use their [team effects and cooldowns](../crest-combat.js). Personal shields and lifesteal contribute zero ally aid.
- Known anti-heal sources reduce healing once at the strongest applicable rate. The estimate assumes sustained contact, including basic attacks and magic damage from the teammate for reactive items. It treats trained immobilizations as successful and leaves situational follow-ups, burns and individual debuff windows to the timed fight.

## Hero interactions

- [Adele’s Court of Roses](../hero-spells.js) protects the nearest teammate for five seconds. Its 20% damage reduction grants no shield HP and cannot activate Lunaria. In the [level 18 regression case](../test/support-goal.test.js), adding Xenia improves both shielding and cooldowns. Manta Scythe adds zero aid/s.
- [Muriel](../hero-support.js) gets Sentinel on Consecrated Ground’s healing ticks. Shield bonuses from a previous cast depend on timing and are left to the fight. Sacrosanct repeats the zone. Mourn’s Eclipse repeats Contagion. Maco Fly and Extract help only the caster. Zinx’s Heal Matrix adds an opening charge. The estimate assumes no deaths, so resurrection and Scarlett’s Coup de Grâce grant no free recovery.
- [Narbash](../data/narbash.md) keeps Song active and stacks March with it. War Anthem halves both heals. [Phase](../data/phase.md) maintains one Link and shares Essence Catalyst on casts. Hyperflux speeds basic cooldowns and Kindred Surge adds healing.
- [Faith and Drongo](../hero-spells.js) get their channel or cloud healing when available. [Verdant Embrace](../hero-rotations.js) includes the explosion. [Communion](../hero-combos.js) lets the teammate heal from damage dealt inside the zone. That recovery belongs to the teammate and cannot trigger the support’s gear.
