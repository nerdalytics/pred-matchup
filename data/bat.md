# Basic attack timer

[Omeda 0.11.2](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-11-2) spells out **Basic Attack Timer (BAT)**. Other patches use *Basic Attack Time*, *Base Attack Time* or *BaT*. For an ordinary attack, BAT is the reference interval in **seconds per attack at 100% attack speed**. Increasing the timer makes attacks slower at the same speed. [Lt. Belica’s 1.4.5 change](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-5-patch-notes) illustrates how this affects attack speed builds.

[bat.json](bat.json) covers the 57 heroes in [heroes.json](heroes.json) through patch [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1). Each `heroes[id].value` is the unmodified level-one timer in seconds. Each `source` points to the evidence for that hero’s value. The `sources` list also includes cross-checks and evidence for exceptions. A hero’s `note` can flag a special firing pattern or a conflicting source.

## From speed to rate

Use the current attack speed in percentage points, including growth and applicable effects. In [hero-stats.json](hero-stats.json), `attackSpeed: 120` means 120%. A further 30 percentage points makes 150%. The interval and rate below describe repeated ordinary attacks without interruptions.

```js
const cap = hasCursedRing ? 4 : 3
const attacksPerSecond = Math.min(cap, attackSpeed / (100 * bat))
const secondsPerAttack = 1 / attacksPerSecond
```

[Omeda 1.10](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes) specifies the default and Cursed Ring caps in attacks per second. The cap applies after converting speed to rate. [Patch 1.10.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-2-patch-notes) changes the ring’s speed and damage multipliers. Include the speed multiplier once in `attackSpeed`. No fixed percentage cap on the speed stat follows from the attack rate cap.

The formula before that cap reproduces the displayed level-one rate to three decimals for all 56 [Crimson Legion](https://crimsonlegion.app/knowledge/heroes/murdock) tables checked, using each table’s own inputs. This is a numerical cross-check. It cannot verify the game’s internal rounding, special attacks or server timing. The [community description of basic attacks](https://predecessor.wiki.gg/wiki/Basic_Attacks) also distinguishes attack timing from projectile travel.

| Example | BAT in seconds | Speed | Attacks per second | Seconds per attack |
| --- | ---: | ---: | ---: | ---: |
| [Murdock](https://crimsonlegion.app/knowledge/heroes/murdock), level 1 | 1.45 | 120% | 0.828 | 1.208 |
| Murdock with 30 added speed points | 1.45 | 150% | 1.034 | 0.967 |
| [Grux](https://www.predecessorgame.com/en-US/news/patch-notes/v1-11-2-patch-notes), level 1 | 1.10 | 100% | 0.909 | 1.100 |
| [Faith](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1), level 1 | 1.45 | 135% | 0.931 | 1.074 |

Murdock reaches the ordinary rate cap at 435% attack speed, from `3 × 100 × 1.45`. His BAT stays 1.45 seconds. His interval at the cap is one third of a second. Round only the displayed numbers.

## Level-one reference

The [per-hero records](bat.json) carry source URLs. Heroes with fixed fire rates, attack chains and magazines need the adjustments below.

| BAT in seconds | Heroes |
| ---: | --- |
| 0.20 | Legion |
| 0.95 | Revenant |
| 1.00 | Eden |
| 1.10 | Akeron, Crunch, Grux, Serath |
| 1.15 | Adele, Aurora, Boris, Countess, Feng Mao, Greystone, Kallari, Khaimera, Kwang, Mourn, Rampage, Riktor, Sevarog, Shinbi, Terra, Yurei, Zarus |
| 1.20 | Wukong |
| 1.25 | Phase |
| 1.30 | Grim.EXE, Yin |
| 1.40 | Argus, Dekker, Drongo, Gadget, Gideon, Howitzer, Iggy & Scorch, Ikra, Muriel, Sparrow, The Fey, TwinBlast, Valmont |
| 1.45 | Faith, Lt. Belica, Maco, Murdock, Renna, Wraith |
| 1.50 | Kaelen, Kira, Morigesh, N3ON, Skylar, Steel, Zinx |
| 1.55 | Scarlett |
| 1.75 | Bayle |
| 1.80 | Narbash |

## Special firing patterns

- **Eden** has a nominal BAT of 1.00. [Her ranged stance](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes) fires 8 rounds per second. Her melee stance uses a separate chain. Bonus attack speed converts to physical power at [0.6 power per point](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-2-patch-notes).
- **Legion** fires a round every 0.20 seconds, or 5 rounds per second before reloads. [Heavy Caliber](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) changes the interval to 0.75 seconds. Bonus attack speed feeds [ability haste](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.18.2). The ordinary cap would give the wrong rifle rate.
- **Revenant** starts at 0.95 seconds and loses 0.006 seconds per level gained per [patch 1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes). That gives 0.848 seconds at level 18 over 17 level increments. [Patch 1.4 and its 1.4.1 hotfix](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) remove speed scaling from reloads and correct attack speed affecting his basic attack. Use the timer between shots, excluding the time spent reloading. The [Crimson Legion table](https://crimsonlegion.app/knowledge/heroes/revenant) reports 16.182 seconds at level 18, conflicting with Omeda.
- **Bayle** has a 1.75-second timer from [1.16.4](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16.4). His [chain](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) uses swing timer multipliers of 1, 1 and 2.5. The [third strike damage change](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) specifies damage only. **Steel** alternates light and heavy punches per the same 1.12 patch. The notes give damage weights without separate timings.
- **Scarlett** has [strike speed multipliers](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) of 2, 2 and 1.05. Casting an ability resets the chain. Her damage and on-hit multipliers are separate.
- **[TwinBlast](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-9)** fires two projectiles and **[Lt. Belica](https://crimsonlegion.app/knowledge/heroes/lt-belica)** fires three rounds in one attack. Count the attack once for the timer. **[Skylar](https://www.predecessorgame.com/en-US/news/patch-notes/patch-v1-1)** has a separate fixed firing rate during Hypercharge.

## Evidence and conflicts

1. Review the most recent matching entry in [recent history](patch-history.json) and [earlier history](history-legacy.json). These files record a timer for 35 heroes. Five additional official launch tables cover [Boris](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes), [Eden](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-echoes-of-immortals-patch-notes), [Mourn](https://www.predecessorgame.com/en-US/news/patch-notes/v1-3-patch-notes), [Renna](https://www.predecessorgame.com/en-US/news/patch-notes/v1-7-patch-notes) and [Yurei](https://www.predecessorgame.com/en-US/news/patch-notes/v1-6-patch-notes). For the other 17 heroes, use the level-one BAT row in the linked Crimson Legion table.
2. Keep *Base Attack Speed* and *Attack Speed Growth* separate from the timer. Projectile speed, ability cooldowns, damage scaling and combo multipliers also describe different quantities. For example, [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) gives Faith a BAT of 1.45 seconds. [1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) sets her attack speed to 135% and its growth to 1.45 percentage points. The identical numbers for growth and BAT have different units.
3. **Grux** changed from 1.20 to 1.10 seconds in [1.11.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-11-2-patch-notes). [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) changed his attack speed from 110% to 100% and growth from 2.2 to 1.6. No subsequent timer change was found in the indexed notes. [Wiki.gg](https://predecessor.wiki.gg/wiki/Grux) agrees with 1.10. [Crimson Legion](https://crimsonlegion.app/knowledge/heroes/grux) reports 1.20 and consequently a lower rate. This reference follows Omeda’s last explicit change.
4. For a new patch, compare the affected hero’s level-one timer, speed and calculated rate separately. Check fixed-rate exceptions and changes to caps before using the formula. A change to speed alone leaves the timer intact.
