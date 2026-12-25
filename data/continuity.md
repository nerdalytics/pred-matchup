# Checking hero changes across patches

The [checker](../scripts/continuity.mjs) compares the observations in [early history](history-legacy.json) and [recent history](patch-history.json). A finding means two recorded values need review. A missing patch, a reworked ability, an extraction error or conflicting notes can all produce a finding. The checker leaves both records and the build calculator unchanged.

## Reproduce the review

Run `npm run audit:patches` to generate `reports/patch-audit.json` for all supported categories. For a hero-only review, run the following command at the repository root with Node 24 or 26. The output includes both source URLs for each finding. Run `node --test test/continuity.test.js` to check the [examples and matching rules](../test/continuity.test.js).

```sh
node --input-type=module <<'JS'
import {readFileSync} from 'node:fs'
import {discontinuities} from './scripts/continuity.mjs'
const files = ['history-legacy', 'patch-history']
const history = files.map(file => JSON.parse(readFileSync('data/' + file + '.json', 'utf8')))
const patches = Object.assign({}, ...history.map(h => h.patches))
for (const issue of discontinuities(...history)) {
  console.log(JSON.stringify({
    ...issue,
    previousUrl: issue.previousSource ?? patches[issue.previousVersion].url,
    url: issue.source ?? patches[issue.version].url
  }))
}
JS
```

## How to read a finding

The checker orders versions numerically and compares each prior result with the next recorded starting value for the same hero, ability slot and stat. Each finding preserves the original labels, values and versions. A nonempty `ranks` array pinpoints differing positions in equal-length slash lists, counting from one. Some sources use those positions for levels or stages.

| Reason | What to check |
| --- | --- |
| Value mismatch | [Faith’s launch](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) lists 1.4 attack speed growth. The [hotfix](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) starts from 1.6. For Murdock, compare Buckshot’s fifth rank in [1.15.3](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15.3) and [1.17](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.17). |
| Unequal lists in one change | The starting and ending lists within a single record have different lengths. The checker allows a single shared value. |
| Unit mismatch | The recorded units differ. Check the original description before interpreting a bare number as a percentage. |
| Rank count changed | Check for a missing separator, a new rank progression or a value that applies at every rank. |
| Format changed | At least one value includes an expression or qualifier. Read both records in context. |
| New baseline | A later observation with no starting value differs from the prior result. Check whether a replacement ability took the slot. |
| Conflicting results | The same version records different outcomes for the same starting value. Compare `previousAfter` and `after`, as with Akeron’s Crushing Maw in [1.12](https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes). |
| Ambiguous rows | Multiple entries in one version have different starting values and do not form a sequence in source order. Check for separate effects or forms. |

## Matching and limits

- Known aliases include BAT, Basic Attack Timer and Base Attack Time across general and basic attack entries, CD and cooldown, regen and regeneration, and damage and base damage. Distinct slots, resource types, growth, damage components, and bonus versus total scaling stay separate. A generic scaling entry remains separate from named ratios.
- The checker reads rank lists position by position. A shared suffix such as the percent sign in `10/15/20%` applies to every rank. It normalizes equivalent decimals and recognizes implied seconds for timers, percentages for attack speed and scaling, units for distances and resource names for costs. A bare ability cost defaults to mana unless the source specifies a resource.
- Duplicate observations collapse. Changes within one patch can form a sequence when one result matches the next starting value. An unresolved same-version conflict or ambiguity ends the sequence. The next observation starts a fresh comparison chain. An explicit removal can also end a sequence without a numerical starting value.
- Coverage depends on the [history extraction](patch-history.md). The first observation cannot establish an earlier value. An omitted change followed by a reversal may leave no visible gap. Missing records, renamed effects and different mechanics sharing a label require review against the linked articles. The checker cannot certify complete coverage of the game.

For non-hero observations the [index](../scripts/patch-index.mjs) compares named subjects and attributes in the Equipment, Eternal, Systems and Augment groups with a parsed before-and-after pair and a source version. It uses the parent article version for extracted candidates. It cannot reliably order embedded hotfixes within that article. Unnamed changes, dates, previews, parodies and unrelated groups remain available for inspection outside the calculated comparisons. Non-hero findings require manual source review.
