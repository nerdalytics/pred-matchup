# Hero movement

[mobility.json](mobility.json) records dashes, leaps, teleports, other airborne movement and abilities that can reposition allies. It uses the hero IDs and slots in [abilities.json](abilities.json). The review covered all 57 heroes through [Omeda 1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1), including ability introductions and later changes in the [patch history](patch-history.md).

## What the values mean

- Each row links to the source for that measurement or movement mechanic. Distances use game units. Slash-separated numbers follow ability rank. A dash may stop early on collision. A targeting range specifies how far away the destination, anchor or target can be selected.
- `s` gives a duration. `%` gives a relative bonus. `×` gives a multiplier. A row with `augment` applies only when that [augment](augments.json) is equipped. These values are kept separate from distances. The notes do not establish that multiplying a movement speed by a duration yields usable travel distance.
- `Global` means the target can be anywhere on the map, as with [Muriel’s ultimate](https://predecessor.wiki.gg/wiki/Muriel). `Unverified` means the movement is documented but the source does not establish a current value. It never means zero.
- This snapshot has 90 rows for 46 heroes. Of these, 25 measurements across 22 heroes are expressed in game units. A further 18 rows give durations or modifiers and one has global range. The remaining 46 rows identify unverified measurements.

Gadget’s Eureka! requires 500 FDA stacks for the height bonus. The app displays *Locked* below that threshold. It uses [Omeda’s 65%](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) and flags the [community tooltip discrepancy](augments.md).

## Source checks

| Ability | Evidence and limits |
| --- | --- |
| Eden · Talon Drive | [1.10.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-10-2-patch-notes) raised the melee dash range to 1,430. [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) reduced it to 1,300. Ranged Sidewind has its own entry. |
| Grux · Stampede and Kira · Shadow Glide | [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) introduced the 1,350-unit Stampede and set Kira’s range to 475/525/575/625/675. The [older Kira description](https://predecessor.wiki.gg/wiki/Kira) lists only 475. |
| Akeron · Web Lash | [1.9.2](https://www.predecessorgame.com/en-US/news/patch-notes/v1-9-2-patch-notes) gives the shot 1,575 reach. [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) enabled floor grapples and removed the Awakened leap extension. The follow-up leap distance remains unknown. |
| Drongo · Shrapnel Cannon | [0.6](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-patch-v-0-6) explicitly gives 800 for backward movement. [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) changes attack range to 1,550 and restores the launch on grounded casts without restating the self-launch distance. Treat 800 as historical evidence. |
| Howitzer · Land Mine | [0.2.3](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-patch-v0-2-3) adjusts self and enemy knockback separately. [1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) gives 550 knockback without specifying which applies to Howitzer. The self-launch distance remains unknown. |
| Crunch · Right Crunch | [1.4](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes) explicitly lists a 300-unit self-launch when empowered in the air. [1.6](https://www.predecessorgame.com/en-US/news/patch-notes/v1-6-patch-notes) gives Falcon Crunch a 4× multiplier. [1.16](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16) confirms the separate 15% Lunge Crunch bonus. |
| Phase · Telekinetic Link | [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) states a maximum pull height of 750 and 0.7s of flight. [1.16.4](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16.4) changes the tether radius to 1,700. Tether radius and the ally’s travel distance can differ. |
| Kwang, Mourn and N3ON | [1.18](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.18) confirms movement tags for the blade teleport, augmented terrain pull and recasts. [1.16.4](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.16.4) states N3ON’s 45% jump bonus, which is distinct from the height of the ultimate recast. |

## Gaps

No separate traversal measurement or qualifying ability was identified for Grim.EXE, Iggy & Scorch, Lt. Belica, Morigesh, Murdock, Narbash, Riktor, Sparrow, The Fey, Valmont or Zinx. The scope excludes ordinary movement speed buffs, projectile travel, enemy-only displacement and pet movement. For example, [Valmont’s Bloodbound](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17) moves Lilith. [Morigesh’s Swarm](https://predecessor.wiki.gg/wiki/Morigesh) boosts running speed.

Older figures are the last explicit values found. They have not been independently measured in the game client. [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes) supports vertical dashes for Sevarog and Shinbi but gives no absolute distances. It also removes Aurora’s Ice Age augment and extends Glacial Charge by 20% without listing a final range. Its former augment bonus is excluded.
