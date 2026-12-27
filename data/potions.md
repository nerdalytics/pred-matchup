# Potion charges

Open **In game**, select a hero and tap **Potion** next to their role. Choose the potion and the charges available at the start of the fight. Each trial starts with those charges. Changing the role to Jungle suspends the setting. Moving the hero back to a lane restores it. Shared matches keep the setting.

| Potion | Purchase | Health per charge | Mana per charge | Duration |
| --- | ---: | ---: | ---: | ---: |
| [Refillable Potion](https://pred.gg/items/refillable-potion) | Free | 120–230 | 0 | 15s |
| [Divine Potion](https://pred.gg/items/divine-potion) | 250 gold | 150–260 | 70–120 | 15s |

Both carry up to two charges and refill at base. Divine permanently upgrades Refillable in its own slot. The price is shown for reference and excluded from the six equipment purchases. [Junglers start with Hunt](https://predecessor.wiki.gg/wiki/Item). The simulator skips potions for Jungle and for any fighter whose role is still unresolved.

## What the simulation assumes

- Each non-jungler starts with two Refillable charges unless you set a different count or select Divine. Scans do not read potions. Enter any charges already spent or restored, including those from [Bottomless Vial](blessings.json). Fights do not include base visits or river buff kills.
- Health and mana return evenly over 15 seconds. The usual healing modifiers apply, including Blight. Health and mana stop at their caps. [Heroes without a mana pool](hero-stats.md) gain only health. Potions do not overlap.
- A fighter uses a charge when missing at least half the health it restores, or when Divine can restore its full mana amount. Stasis, hard crowd control and silence delay activation. They do not cancel an active dose. These timing decisions model player behavior.
- [Patch 1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) introduced health increases at levels 6, 11 and 16. [Patch 1.16](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) and the Pred.gg 1.19.1 entries above give the current health ranges. The exact middle values and mana breakpoints are unclear. [The simulation](../potions.js) estimates equal steps at the same levels for both resources. The picker marks estimated amounts with ≈.
