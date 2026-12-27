# Hero abilities

[abilities.json](abilities.json) contains six entries for each of the 57 IDs in [heroes.json](heroes.json). The roster follows [Omeda’s hero gallery](https://www.predecessorgame.com/en-US/heroes). We checked the [1.19 release](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) and [1.19.1 update](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) on 25 December 2026.

## Reading the slots

The StatZ 1.19 pages below supply hero names, skill slots and icons. The [controls guide](../controls.js) matches buttons to those slots even when the game shows the icons in a different order. The cast settings menu calls the saved `alternative` slot **Alternate**.

| Slot | [Greystone](https://nerdalytics.github.io/pred-matchup/#heroes/greystone) | PlayStation | Xbox | Mouse and keyboard |
| --- | --- | --- | --- | --- |
| Primary | Make Way | L1 | LB | Q |
| Secondary | Sacred Oath | L2 | LT | E |
| Alternate | Assault The Gates | R1 | RB | Right mouse |
| Ultimate | Stone Forged Soul | L1 + R1 | LB + RB | R |
| Basic attack | Lightbringer | R2 | RT | Left mouse |
| Passive | Stoicism | — | — | — |
| Blink | Blink | Triangle | Y | 4 |

On the default PlayStation layout, Square activates the crest, Circle is the modifier and Cross jumps. The controls sheet draws the four face buttons as SVGs with accessible names.

Press both buttons together for the controller ultimate. Passives have no dedicated button. Phase replaces Blink with Essence Catalyst. Warp Stream upgrades Blink to Tele-Blink. Both use the Blink input.

These are default bindings. The app cannot read custom bindings or cast settings from the game. See Omeda’s [controller diagram](https://d3tyjtqxpxwenc.cloudfront.net/kVgp1B/controller_layout_b95d795281.png), [Greystone ability slots](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-8) and the [community ability reference](https://predecessor.wiki.gg/wiki/Abilities).

Eden and Wukong have two forms. A slash separates their names for a shared slot. Each `hint` is a short editorial description of the base kit. It omits damage ratios, rank scaling, cooldowns and augment variations. Confirm exact mechanics against the current game client before using a hint in a calculation.

## Source differences

- Akeron’s [1.14.4 notes](https://www.predecessorgame.com/en-US/news/patch-notes/v1.14.4_Patch_Notes) identify Hellfire as Primary and Web Lash as Secondary. The wiki reverses those slots.
- The [1.19 notes](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) call Phase’s Psychic Flare “Alternate”. Both the [1.19 skill order](https://statz.gg/predecessor/heroes/phase/build/support) and [Phase’s wiki page](https://predecessor.wiki.gg/wiki/Phase) put Psychic Flare on Q and Telekinetic Link on right click. We follow those two sources here.
- Drongo’s Shrapnel Cannon knocks him backward even on the ground as of [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19).
- Argus uses Arcrune Conduit per the [1.9 notes](https://www.predecessorgame.com/ru-RU/news/patch-notes/v1-9-tempest-of-shadows-patch-notes).
- Steel uses Cybernetic Shell per the [1.4 notes](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes). Riktor uses Suspended Sentence per the [1.12 notes](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes). Both changes supersede older passive entries on the wiki.

## Per-hero references

The first column opens Omeda’s profile. The rank or lane segment in a StatZ URL identifies the page used to check the skills. These pages supply no matchup ratings for the app.

| Hero | Names, slots and icons | Effect reference |
| --- | --- | --- |
| [Adele](https://www.predecessorgame.com/en-US/heroes/adele) | [Skill order](https://statz.gg/predecessor/heroes/adele/build/support) | [Wiki](https://predecessor.wiki.gg/wiki/Adele) |
| [Akeron](https://www.predecessorgame.com/en-US/heroes/akeron) | [Skill order](https://statz.gg/predecessor/heroes/akeron/build/offlane) | [Wiki](https://predecessor.wiki.gg/wiki/Akeron) |
| [Argus](https://www.predecessorgame.com/en-US/heroes/argus) | [Skill order](https://statz.gg/predecessor/heroes/argus/build/midlane) | [Wiki](https://predecessor.wiki.gg/wiki/Argus) |
| [Aurora](https://www.predecessorgame.com/en-US/heroes/aurora) | [Skill order](https://statz.gg/predecessor/heroes/aurora/build/offlane) | [Wiki](https://predecessor.wiki.gg/wiki/Aurora) |
| [Bayle](https://www.predecessorgame.com/en-US/heroes/bayle) | [Skill order](https://statz.gg/predecessor/heroes/bayle/build/jungle) | [Wiki](https://predecessor.wiki.gg/wiki/Bayle) |
| [Boris](https://www.predecessorgame.com/en-US/heroes/boris) | [Skill order](https://statz.gg/predecessor/heroes/boris/build/jungle) | [Omeda](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) |
| [Countess](https://www.predecessorgame.com/en-US/heroes/countess) | [Skill order](https://statz.gg/predecessor/heroes/countess/build/midlane) | [Wiki](https://predecessor.wiki.gg/wiki/Countess) |
| [Crunch](https://www.predecessorgame.com/en-US/heroes/crunch) | [Skill order](https://statz.gg/predecessor/heroes/crunch/build/offlane) | [Wiki](https://predecessor.wiki.gg/wiki/Crunch) |
| [Dekker](https://www.predecessorgame.com/en-US/heroes/dekker) | [Skill order](https://statz.gg/predecessor/heroes/dekker/build/support) | [Wiki](https://predecessor.wiki.gg/wiki/Dekker) |
| [Drongo](https://www.predecessorgame.com/en-US/heroes/drongo) | [Skill order](https://statz.gg/predecessor/heroes/drongo/build/carry) | [Wiki](https://predecessor.wiki.gg/wiki/Drongo) |
| [Eden](https://www.predecessorgame.com/en-US/heroes/eden) | [Skill order](https://statz.gg/predecessor/heroes/eden/build/carry) | [Wiki](https://predecessor.wiki.gg/wiki/Eden) |
| [Faith](https://www.predecessorgame.com/en-US/heroes/faith) | [Skill order](https://statz.gg/predecessor/heroes/faith/build/support) | [Omeda](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) |
| [Feng Mao](https://www.predecessorgame.com/en-US/heroes/feng-mao) | [Skill order](https://statz.gg/predecessor/heroes/feng-mao/build/jungle) | [Wiki](https://predecessor.wiki.gg/wiki/Feng_Mao) |
| [Gadget](https://www.predecessorgame.com/en-US/heroes/gadget) | [Skill order](https://statz.gg/predecessor/heroes/gadget/build/midlane) | [Wiki](https://predecessor.wiki.gg/wiki/Gadget) |
| [Gideon](https://www.predecessorgame.com/en-US/heroes/gideon) | [Skill order](https://statz.gg/predecessor/heroes/gideon/build/midlane) | [Wiki](https://predecessor.wiki.gg/wiki/Gideon) |
| [Greystone](https://www.predecessorgame.com/en-US/heroes/greystone) | [Skill order](https://statz.gg/predecessor/heroes/greystone/build/offlane) | [Wiki](https://predecessor.wiki.gg/wiki/Greystone) |
| [Grim.EXE](https://www.predecessorgame.com/en-US/heroes/grim-exe) | [Skill order](https://statz.gg/predecessor/heroes/grim-exe/build/carry/master) | [Wiki](https://predecessor.wiki.gg/wiki/GRIM.exe) |
| [Grux](https://www.predecessorgame.com/en-US/heroes/grux) | [Skill order](https://statz.gg/predecessor/heroes/grux/build/jungle/diamond) | [Wiki](https://predecessor.wiki.gg/wiki/Grux) |
| [Howitzer](https://www.predecessorgame.com/en-US/heroes/howitzer) | [Skill order](https://statz.gg/predecessor/heroes/howitzer/build/midlane) | [Wiki](https://predecessor.wiki.gg/wiki/Howitzer) |
| [Iggy & Scorch](https://www.predecessorgame.com/en-US/heroes/iggy-scorch) | [Skill order](https://statz.gg/predecessor/heroes/iggy-scorch/build/offlane) | [Wiki](https://predecessor.wiki.gg/wiki/Iggy_%26_Scorch) |
| [Ikra](https://www.predecessorgame.com/en-US/heroes/ikra) | [Skill order](https://statz.gg/predecessor/heroes/ikra/build/midlane/gold) | [Wiki](https://predecessor.wiki.gg/wiki/Ikra) |
| [Kaelen](https://www.predecessorgame.com/en-US/heroes/kaelen) | [Skill order](https://statz.gg/predecessor/heroes/kaelen/build/support) | [Omeda](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) |
| [Kallari](https://www.predecessorgame.com/en-US/heroes/kallari) | [Skill order](https://statz.gg/predecessor/heroes/kallari/build/jungle/silver) | [Wiki](https://predecessor.wiki.gg/wiki/Kallari) |
| [Khaimera](https://www.predecessorgame.com/en-US/heroes/khaimera) | [Skill order](https://statz.gg/predecessor/heroes/khaimera/build/jungle) | [Wiki](https://predecessor.wiki.gg/wiki/Khaimera) |
| [Kira](https://www.predecessorgame.com/en-US/heroes/kira) | [Skill order](https://statz.gg/predecessor/heroes/kira/build/carry) | [Wiki](https://predecessor.wiki.gg/wiki/Kira) |
| [Kwang](https://www.predecessorgame.com/en-US/heroes/kwang) | [Skill order](https://statz.gg/predecessor/heroes/kwang/build/offlane) | [Wiki](https://predecessor.wiki.gg/wiki/Kwang) |
| [Legion](https://www.predecessorgame.com/en-US/heroes/legion) | [Skill order](https://statz.gg/predecessor/heroes/legion/build/carry) | [Wiki](https://predecessor.wiki.gg/wiki/Legion) |
| [Lt. Belica](https://www.predecessorgame.com/en-US/heroes/lt-belica) | [Skill order](https://statz.gg/predecessor/heroes/lt-belica/build/midlane) | [Wiki](https://predecessor.wiki.gg/wiki/Lt._Belica) |
| [Maco](https://www.predecessorgame.com/en-US/heroes/maco) | [Skill order](https://statz.gg/predecessor/heroes/maco/build/support/diamond) | [Wiki](https://predecessor.wiki.gg/wiki/Maco) |
| [Morigesh](https://www.predecessorgame.com/en-US/heroes/morigesh) | [Skill order](https://statz.gg/predecessor/heroes/morigesh/build/midlane) | [Wiki](https://predecessor.wiki.gg/wiki/Morigesh) |
| [Mourn](https://www.predecessorgame.com/en-US/heroes/mourn) | [Skill order](https://statz.gg/predecessor/heroes/mourn/build/support) | [Wiki](https://predecessor.wiki.gg/wiki/Mourn) |
| [Murdock](https://www.predecessorgame.com/en-US/heroes/murdock) | [Skill order](https://statz.gg/predecessor/heroes/murdock/build/carry) | [Wiki](https://predecessor.wiki.gg/wiki/Murdock) |
| [Muriel](https://www.predecessorgame.com/en-US/heroes/muriel) | [Skill order](https://statz.gg/predecessor/heroes/muriel/build/support) | [Wiki](https://predecessor.wiki.gg/wiki/Muriel) |
| [N3ON](https://www.predecessorgame.com/en-US/heroes/neon) | [Skill order](https://statz.gg/predecessor/heroes/neon/build/midlane/platinum) | [Wiki](https://predecessor.wiki.gg/wiki/N3ON) |
| [Narbash](https://www.predecessorgame.com/en-US/heroes/narbash) | [Skill order](https://statz.gg/predecessor/heroes/narbash/build/support) | [Wiki](https://predecessor.wiki.gg/wiki/Narbash) |
| [Phase](https://www.predecessorgame.com/en-US/heroes/phase) | [Skill order](https://statz.gg/predecessor/heroes/phase/build/support) | [Wiki](https://predecessor.wiki.gg/wiki/Phase) |
| [Rampage](https://www.predecessorgame.com/en-US/heroes/rampage) | [Skill order](https://statz.gg/predecessor/heroes/rampage/build/jungle) | [Wiki](https://predecessor.wiki.gg/wiki/Rampage) |
| [Renna](https://www.predecessorgame.com/en-US/heroes/renna) | [Skill order](https://statz.gg/predecessor/heroes/renna/build/midlane) | [Wiki](https://predecessor.wiki.gg/wiki/Renna) |
| [Revenant](https://www.predecessorgame.com/en-US/heroes/revenant) | [Skill order](https://statz.gg/predecessor/heroes/revenant/build/carry) | [Wiki](https://predecessor.wiki.gg/wiki/Revenant) |
| [Riktor](https://www.predecessorgame.com/en-US/heroes/riktor) | [Skill order](https://statz.gg/predecessor/heroes/riktor/build/support) | [Wiki](https://predecessor.wiki.gg/wiki/Riktor) |
| [Scarlett](https://www.predecessorgame.com/en-US/heroes/scarlett) | [Skill order](https://statz.gg/predecessor/heroes/scarlett/build/offlane/diamond) | [Wiki](https://predecessor.wiki.gg/wiki/Scarlett) |
| [Serath](https://www.predecessorgame.com/en-US/heroes/serath) | [Skill order](https://statz.gg/predecessor/heroes/serath/build/jungle) | [Wiki](https://predecessor.wiki.gg/wiki/Serath) |
| [Sevarog](https://www.predecessorgame.com/en-US/heroes/sevarog) | [Skill order](https://statz.gg/predecessor/heroes/sevarog/build/offlane) | [Wiki](https://predecessor.wiki.gg/wiki/Sevarog) |
| [Shinbi](https://www.predecessorgame.com/en-US/heroes/shinbi) | [Skill order](https://statz.gg/predecessor/heroes/shinbi/build/offlane) | [Wiki](https://predecessor.wiki.gg/wiki/Shinbi) |
| [Skylar](https://www.predecessorgame.com/en-US/heroes/skylar) | [Skill order](https://statz.gg/predecessor/heroes/skylar/build/carry) | [Wiki](https://predecessor.wiki.gg/wiki/Skylar) |
| [Sparrow](https://www.predecessorgame.com/en-US/heroes/sparrow) | [Skill order](https://statz.gg/predecessor/heroes/sparrow/build/carry) | [Wiki](https://predecessor.wiki.gg/wiki/Sparrow) |
| [Steel](https://www.predecessorgame.com/en-US/heroes/steel) | [Skill order](https://statz.gg/predecessor/heroes/steel/build/offlane) | [Wiki](https://predecessor.wiki.gg/wiki/Steel) |
| [Terra](https://www.predecessorgame.com/en-US/heroes/terra) | [Skill order](https://statz.gg/predecessor/heroes/terra/build/offlane) | [Wiki](https://predecessor.wiki.gg/wiki/Terra) |
| [The Fey](https://www.predecessorgame.com/en-US/heroes/the-fey) | [Skill order](https://statz.gg/predecessor/heroes/the-fey/build/midlane) | [Wiki](https://predecessor.wiki.gg/wiki/The_Fey) |
| [TwinBlast](https://www.predecessorgame.com/en-US/heroes/twinblast) | [Skill order](https://statz.gg/predecessor/heroes/twinblast/build/carry) | [Wiki](https://predecessor.wiki.gg/wiki/TwinBlast) |
| [Valmont](https://www.predecessorgame.com/en-US/heroes/valmont) | [Skill order](https://statz.gg/predecessor/heroes/valmont/build/midlane) | [Omeda](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17) |
| [Wraith](https://www.predecessorgame.com/en-US/heroes/wraith) | [Skill order](https://statz.gg/predecessor/heroes/wraith/build/midlane) | [Wiki](https://predecessor.wiki.gg/wiki/Wraith) |
| [Wukong](https://www.predecessorgame.com/en-US/heroes/wukong) | [Skill order](https://statz.gg/predecessor/heroes/wukong/build/jungle/platinum) | [Wiki](https://predecessor.wiki.gg/wiki/Wukong) |
| [Yin](https://www.predecessorgame.com/en-US/heroes/yin) | [Skill order](https://statz.gg/predecessor/heroes/yin/build/jungle) | [Wiki](https://predecessor.wiki.gg/wiki/Yin) |
| [Yurei](https://www.predecessorgame.com/en-US/heroes/yurei) | [Skill order](https://statz.gg/predecessor/heroes/yurei/build/jungle) | [Wiki](https://predecessor.wiki.gg/wiki/Yurei) |
| [Zarus](https://www.predecessorgame.com/en-US/heroes/zarus) | [Skill order](https://statz.gg/predecessor/heroes/zarus/build/offlane) | [Wiki](https://predecessor.wiki.gg/wiki/Zarus) |
| [Zinx](https://www.predecessorgame.com/en-US/heroes/zinx) | [Skill order](https://statz.gg/predecessor/heroes/zinx/build/support) | [Wiki](https://predecessor.wiki.gg/wiki/Zinx) |
