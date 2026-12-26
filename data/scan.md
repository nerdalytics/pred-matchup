# Scoreboard photos

Open **In game → Scan**. Take a landscape photo or choose an existing image. Fill the frame with both teams, keep the phone parallel to the screen and close any tooltips. Check your row, especially if the green highlight is hard to see. Use **Set as me** if needed.

The scanner is experimental. It expects allies on the left, enemies on the right and the standard five rows. It can miss or misidentify icons, especially with glare, motion blur, unusual HUD scaling, a steep angle, a different layout or changed artwork. Check the crops before applying.

- A tick includes a value. Tap a hero to skip that entire row. Yellow suggestions start unchecked. Tap **Review** to jump to the first one.
- Roles come from row positions. The scanner needs one complete, regularly spaced side to infer them. It aligns the other side by height, leaving gaps for missing rows. Drag portraits to correct roles.
- Only Tier 3 purchases appear. A later scan can fill gaps and raise levels. It keeps existing heroes, equipped items, crests, Eternals and confirmed roles. Record sales, crest upgrades and replacements manually.
- The scanner skips unreadable heroes and uncertain levels. It ignores player names, KDA, creep score, blessings and augments. **Retake** or close the dialog to discard the review. **Undo** is available for five seconds after applying, until another edit.

## What stays on the device

[The review dialog](../scan-view.js) loads the [icon reference file](scan-catalog.json) from this site and decodes the chosen image into a temporary canvas in the browser. The app does not upload the image or save it in the match. The browser may need an internet connection to load the scanner, reference file and ordinary site artwork. Only accepted game values enter [match state](../scan-match.js) and its share link. The phone's camera and photo library control their own copies.

## How it works

An initial Chromium experiment used OpenCV.js 4.12 to find edges and square contours. The published scanner uses Canvas and JavaScript with no extra runtime dependency.

1. [Find inventories](../scan.js) by grouping square regions at several brightness thresholds. Require at least five matching borders in the crest and six purchase slots. Estimate the portrait, Eternal and badge positions relative to this row.
2. [Compare icons](../signatures.js) at several sizes using normalized 12 × 12 RGB samples. Retry close matches with small position shifts. The score is a correlation. Both the score and the gap to the second candidate have to clear thresholds for automatic selection. Neither represents a probability.
3. Include all components in the comparison so a cheap sword can beat a similar Tier 3 icon. [Filter the results](../scan-input.js) for the review after matching.
4. [Read levels](../levels.js) by locating a blue ring and comparing its digits against masks for levels 1 through 18.

## Development check

One 1536 × 1152 photo of a monitor was used to develop and check the scanner in desktop Chromium. A tooltip covered three enemy rows. The scanner returned the other seven and suggested their heroes, levels, crests and Eternals. Their seven lane assignments followed the visible positions. All eight expected Tier 3 items appeared. Seven started checked and Spirit of Amir needed a tap. The review excluded 20 component purchases and 14 empty slots. The test applied all seven rows and undid the import. The only network request observed between choosing the file and seeing the review was a GET for the reference file.

With the same photo, headless WebKit returned the same seven rows, levels, crests, Eternals and eight Tier 3 suggestions. WebKit also left the Liberator crest unchecked. Skipping that suggestion left the crest slot empty while the player's other values came through.

This is one development example. It does not measure accuracy on independent photos or camera performance on an iPhone. The photo is excluded from the repository. [Browser checks](../qa/layout.cjs) generate a synthetic inventory, try a blank image, check the review and request destinations, then verify the import and undo. [Unit tests](../test/scan.test.js) check the reference catalogue, geometry and ambiguous matches.

## Similar item icons

The [optional icon experiment](../qa/scan-icons.cjs) tests all 267 catalogue images at known coordinates. It changes size, brightness, rotation, crop alignment and JPEG quality. This isolates confusion between icons. It uses the same art as the references and bypasses row detection, so it cannot estimate real-world accuracy. With local item images in `PRED_MEDIA` as described below, run `node qa/scan-icons.cjs` to repeat it.

Selected Chromium results for the 28 Tier 3 items tagged for marksmen follow. Each was compared against the full catalogue, including components and crests.

| Crop | Tilt | Offset per axis | Brightness | JPEG quality | Correct first choice | Correct and checked |
|---|---|---|---|---|---|---|
| 44 px | 2° | 1 px | 85% | 77% | 28 | 27 |
| 28 px | 4° | 1 px | 75% | 70% | 24 | 12 |
| 24 px | 6° | 2 px | 70% | 65% | 14 | 0 |

During development a 24 px Spirit Locket crop was mistaken for Resolution. The review now leaves inventory slots below 28 px unchecked and requires a stronger match below 36 px. These sizes apply after the photo has been reduced to at most 1600 px on its longest side. If many items need review, move closer.

## Rebuild the references

Use the Playwright and Chromium setup from the [browser workflow](../.github/workflows/check.yml), then run `node scripts/build-scan.mjs`. [The generator](../scripts/build-scan.mjs) uses the hero and item images in this directory's catalogues and the Eternal icon identifiers and crop centers from its pinned patch export. It writes one signature per catalogue entry to `data/scan-catalog.json`. To use local inputs, set `PRED_EXPORT` to the downloaded export and `PRED_MEDIA` to a directory with `portraits`, `item-icons` and `eternal-icons` subdirectories containing the corresponding `<id>.webp` files. Run `npm run ci` after rebuilding.
