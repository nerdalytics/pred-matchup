# Scoreboard photos

Open **In game → Scan**. Take a landscape photo or choose an existing image. Fill the frame with both teams, keep the phone parallel to the screen and close any tooltips. Check your row, especially if the green highlight is hard to see. Use **Set as me** if needed.

The scanner is experimental. It expects allies on the left, enemies on the right and the standard five rows. It can miss or misidentify icons, especially with glare, motion blur, unusual HUD scaling, a steep angle, a different layout or changed artwork. Check the crops before applying.

- A tick includes a value. Tap a hero to skip that entire row. Yellow suggestions start unchecked. Tap **Review** to jump to the first one.
- Roles come from row positions. The scanner needs one complete, regularly spaced side to infer them. It aligns the other side by height, leaving gaps for missing rows. Drag portraits to correct roles.
- Purchases start at **Item 1**, immediately after the separate **Crest**. The numbers refer to positions in the photo. The scanner imports Tier 3 items and their evolved forms. You can enter components manually.
- Open **Check item slots** to see how the scanner read each row, even on a repeat scan with no changes. The seven crops show the crest and all six purchases, including skipped T1 and T2 components. A question mark indicates an uncertain reading. A dash marks an empty frame.
- The scanner skips unreadable heroes and uncertain levels. It ignores player names, KDA, creep score, blessings and augments. **Retake** or close the dialog to discard the review. **Undo** is available for five seconds after applying, until another edit.

## Scanning again

The [review](../scan-input.js) compares the photo with your current match, including manual edits. It matches heroes by team and portrait. Only new heroes and changed values appear. An identical scan after applying everything shows **No changes**, even after a reload. A change you skip can appear next time.

- Levels can increase. Empty roles and Eternals can be filled. Confirmed roles and Eternals stay in place.
- Crests can advance along [their own path](crest-paths.md). For example, a scan can go directly from Marksman to Liberator if you missed Sharpshooter.
- An evolved item such as Orb of Enlightenment can replace its base item in place. If an older photo shows Orb of Growth again, the scanner keeps the evolution and holds off on sales for that hero.
- Moving an item between slots has no effect. A swap such as **Solaris → Imperator** takes one checkbox, even at six items. **Sold Solaris** clears just that item. If multiple items changed, the scanner pairs purchases with missing items for review. The photo cannot tell you the order of the transactions.
- A hidden hero keeps every saved value. A sale or swap requires six readable slots. A dark patch alone cannot prove a slot is empty. The scanner checks the surrounding border too. An unclear inventory can still add a visible purchase to a free slot. Capture a clearer photo to check for sales.
- Removing an item or advancing a crest clears counters that belonged only to that item or stage. Whole-match unit kills and the remaining gear keep their counters.

## Builds screen

Open **Builds → Scan build** or **In game → Scan → Scan a build instead**. The [build scanner](../build-scan.js) looks for six adjacent frames in the top item row. It checks row spacing and tilt before matching icons and rejects a row with a nearby seventh slot or evidence of another item row just above it. If the photo misses the top row entirely, a complete alternatives row can look like the final build. Always check the crops.

**Adjust row** lets you place a frame around just the six icons. The [review](../build-photo.js) shows suggested matches and accepts manual corrections. It requires six compatible finished items. Alternator and Alternata currently share artwork, so the scanner prefers the purchasable Alternator. Select the hero, role and optional crest yourself. Add the build name and any instructions when saving. Text and game build IDs are outside the scanner’s scope.

[Reviewing the build](../GUIDE.md#rate-a-build-from-a-photo) leaves the match unchanged. The photo is available for corrections until the dialog closes. Neither the rating worker nor local storage receives the picture. Saved notes stay out of match links. Tests cover [ambiguous rows and a synthetic icon strip](../test/build-scan.test.js) and [manual entry, comparing opponents and saving](../qa/layout.cjs).

## What stays on the device

[The review dialog](../scan-view.js) loads the [icon reference file](scan-catalog.json) from this site and decodes the chosen image into a temporary canvas in the browser. The app does not upload the image or save it in the match. The browser may need an internet connection to load the scanner, reference file and ordinary site artwork. Only accepted game values enter [match state](../scan-match.js) and its share link. The phone's camera and photo library control their own copies.

## How it works

An initial Chromium experiment used OpenCV.js 4.12 to find edges and square contours. The published scanner uses Canvas and JavaScript with no extra runtime dependency.

1. [Find inventories](../scan.js) by grouping square regions at several brightness thresholds. Require at least five matching borders in the crest and six purchase slots. Estimate the portrait, Eternal and badge positions relative to this row.
2. [Compare icons](../signatures.js) at several sizes using normalized 12 × 12 RGB samples. Retry close matches with small position shifts. The score is a correlation. Both the score and the gap to the second candidate have to clear thresholds for automatic selection. Neither represents a probability. For uncertain inventory matches at least 28 px wide and tall, compare the full icon again. Automatic selection requires the same winner with a score of at least 0.76 and a lead of at least 0.12 on this second check.
3. Include all components in the comparison so a cheap sword can beat a similar Tier 3 icon. [Filter the results](../scan-input.js) for the review after matching.
4. [Read levels](../levels.js) by locating a blue ring and comparing its digits against masks for levels 1 through 18.

## Development check

One 1536 × 1152 monitor photo had seven readable rows and a tooltip covering three enemy rows. Both Chromium and WebKit initially left Spirit of Amir unchecked as Shinbi's first item. The full-icon check recovered it in both engines, along with Liberator in WebKit. Both now import all seven visible first purchases and all eight expected Tier 3 items with the default selections. The review excluded 20 components and 14 empty slots. The only network request observed between choosing the file and seeing the review was a GET for the reference file.

After applying, reloading and choosing the same photo again, both engines showed **No changes** and preserved the match. The [browser checks](../qa/layout.cjs) include a synthetic first item that fills its frame and a sequence with two crest upgrades, a skipped swap, an accepted swap and a sale while a tooltip covers an enemy. [Repeat scan tests](../test/rescan.test.js) put every complete item in slot one and check full builds, uncertain slots, mirrored heroes and crest paths.

This is one development example. It does not measure accuracy on independent photos or camera performance on an iPhone. The photo is excluded from the repository. [Browser checks](../qa/layout.cjs) generate a synthetic inventory, try a blank image, check the review and request destinations, then verify the import and undo. [Unit tests](../test/scan.test.js) check the reference catalogue, geometry and ambiguous matches.

## Similar item icons

The [optional icon experiment](../qa/scan-icons.cjs) tests all 267 catalogue images at known coordinates. It changes size, brightness, rotation, crop alignment and JPEG quality. This isolates confusion between icons. It uses the same art as the references and bypasses row detection, so it cannot estimate real-world accuracy. With local item images in `PRED_MEDIA` as described below, run `node qa/scan-icons.cjs` to repeat it.

Selected Chromium results for the 28 Tier 3 items tagged for marksmen follow. Each was compared against the full catalogue, including components and crests.

| Crop | Tilt | Offset per axis | Brightness | JPEG quality | Correct first choice | Correct and checked |
|---|---|---|---|---|---|---|
| 44 px | 2° | 1 px | 85% | 77% | 28 | 27 |
| 28 px | 4° | 1 px | 75% | 70% | 24 | 13 |
| 24 px | 6° | 2 px | 70% | 65% | 14 | 0 |

During development a 24 px Spirit Locket crop was mistaken for Resolution. The review now leaves inventory slots below 28 px unchecked and requires a stronger match below 36 px. These sizes apply after the photo has been reduced to at most 1600 px on its longest side. If many items need review, move closer.

## Rebuild the references

Use the Playwright and Chromium setup from the [browser workflow](../.github/workflows/check.yml), then run `node scripts/build-scan.mjs`. [The generator](../scripts/build-scan.mjs) uses the hero and item images in this directory's catalogues and the Eternal icon identifiers and crop centers from its pinned patch export. It writes one signature per catalogue entry to `data/scan-catalog.json`. To use local inputs, set `PRED_EXPORT` to the downloaded export and `PRED_MEDIA` to a directory with `portraits`, `item-icons` and `eternal-icons` subdirectories containing the corresponding `<id>.webp` files. Run `npm run ci` after rebuilding.
