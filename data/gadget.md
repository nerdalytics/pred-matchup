# Gadget’s opening combo

The [default cast order](../fight-profile.js) is Seek and Destroy → Sticky Mine → Security Gate → Tesla Dome. The [fight loop](../fight.js) skips unavailable abilities, including those Gadget has yet to learn. A successful droid placement or a mine attached to an enemy keeps that target in focus while in range. A player’s explicit target takes priority. Gadget can still shoot between casts to empower the mine.

## How to read the timing

For an example, assume enemies stand still, the target starts 875 units away, all attacks land, Gadget has enough mana and nobody intervenes. Times are measured from the first cast, using the simulator’s 0.75-second spacing between abilities and 0.125-second ticks.

| Time | Event |
| --- | --- |
| 0 s | Gadget places Seek and Destroy. |
| 0.5 s | The droid deals its first hit. Each pulse applies a 30% slow for 1 second. |
| 0.75 s | Gadget starts Sticky Mine. |
| 1 s | The mine attaches after the 0.2-second cast. A basic attack against that hero can now empower it. |
| 1.5 s | Gadget starts Security Gate. |
| 2.25 s | Gadget places Tesla Dome. |
| 2.375 s | Gate reaches the target after a 0.2-second cast and 0.6 seconds of travel, rounded up to the next tick. The root lasts 1.35 seconds at zero tenacity. |
| 2.75 s | The first dome pulse hits during the root, slows the target by 50% and reduces magical armor. |
| 3.5 s | Sticky Mine explodes after its 2.5-second fuse. |

The target can still attack or cast non-movement abilities during the [root](cc.md). An early cleanse or a shorter root can give them time to leave the dome. Nearby enemies can intercept the mine. A missed setup grants no extra hits. See the [fight tests](../test/gadget.test.js).

## Modeled effects and limits

- [Omeda’s 1.4 notes](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) give the mine’s 75-unit path overlap and 240-unit landing radius. [Patch 1.9](https://www.predecessorgame.com/en-US/news/patch-notes/v1-9-tempest-of-shadows-patch-notes) gives the cast delays and automatic empowerment on allied attachments. The model assumes a 350-unit blast radius. Blast Zone expands it by 35% and adds three FDA stacks for empowering an enemy attachment.
- The [droid](../hero-spells.js) retargets every half-second for 2.5 seconds. The simulation assumes a 300-unit damage radius, Gadget’s basic attack range for acquisition and her base movement speed for pursuit. Auto-Lock Amp adds 20% pursuit speed. A successful placement starts over the intended target. The model omits the droid’s initial flight, manual reactivation and the mine’s projectile flight.
- Security Gate travels 1,750 units across a 400-unit width. It takes [1.2 seconds to reach full range](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17.2). The simulation holds it there for the rest of its 2.5-second lifetime. Gadget aims once at cast time. A successful placement can hit each enemy once as they cross. Allies can cross repeatedly to refresh their 50% speed boost even if the aim check fails. The boost decays over 2.5 seconds. The [root duration and droid slow](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) follow patch 1.19.
- Tesla Dome stays at the cast location and expands from 500 to 800 units over two seconds. Ten half-second pulses cover five seconds. Each hit reduces magical armor by 4% for three seconds. The simulator estimates a half-second slow per pulse. Movement out of the radius stops further pulses against that hero.
- [Patch 1.19.1 hero data](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L9811-L9964) supplies the damage, cooldowns and augment descriptions. Only heroes participate. Minions, pets, height and [Eureka!’s extra level](augments.md) remain outside this model.
