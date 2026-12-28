# Boris’s armor augments

The [1.19.1 export](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L25583-L25602) and [patch 1.13](https://www.predecessorgame.com/en-US/news/patch-notes/V1-13-patchnotes) agree on the percentages. With the [active switch](augments.md) off, the fight tracks each effect as follows.

## Savage Shred

[Detection Protocol](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L25496-L25500) marks one hero for up to eight seconds. When Boris damages that hero, he consumes the mark, ends the trail, slows the target and gains a canister. [Savage Shred](https://www.predecessorgame.com/en-US/news/patch-notes/v1-6-patch-notes) reduces that enemy’s physical armor by **35%** for [five seconds](https://www.predecessorgame.com/en-US/news/patch-notes/v1-8-patch-notes). Allies benefit from the same reduction.

The simulation assumes the triggering attack must reach health and uses the original armor for that hit. If the first Chrono Swipe strike consumes the mark, the second benefits. A full shield absorption leaves the mark intact. [Cleanse](../cc.js) clears the timed reduction. The manual switch forces the reduction for Boris’s own attacks, including the first hit. His allies still need him to consume the mark.

## Bolster Bearicade

[Tesseract Device](https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json#L25570-L25575) grants a canister on every second basic hit. The [Core activates at four](https://www.predecessorgame.com/en-US/news/patch-notes/v1-4-patch-notes). While active, Bolster Bearicade increases Boris’s physical and magical armor by **15%**. The simulation uses one five-second timer for all canisters, refreshed on each gain. Individual expiry timing remains unverified. The manual switch keeps the armor bonus active throughout the fight.

The [combat tests](../test/boris.test.js) check both armor types, target selection, consecutive hits, expiration, cleansing and the manual switches. Input stats and target armor stay unchanged between trials.
