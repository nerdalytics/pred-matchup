# Checking hero changes across patches

The [checker](../scripts/continuity.mjs) compares the observations in [early history](history-legacy.json) and [recent history](patch-history.json). A finding means two recorded values need review. A missing patch, a reworked ability, an extraction error or conflicting notes can all produce a finding. The checker leaves both records and the build calculator unchanged.

## [Hotfix 1.19.1](https://github.com/nerdalytics/pred-matchup/issues/8)

[Omeda’s hotfix](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1) lists general hero, item and tower changes. It specifies no separate balance rules for a game mode. The [archive](https://nerdalytics.github.io/pred-matchup/patches.html?article=Patch_Notes_1.19.1) retains 154 numerical observations, including 145 candidate transitions. Three transitions need context.

| Finding | Evidence and decision |
| --- | --- |
| Faith, attack speed growth | [1.19](https://www.predecessorgame.com/en-US/news/patch-notes/PatchNotes_1.19) lists 1.4. The hotfix starts at 1.6. The earlier value remains disputed. Use the hotfix’s 135 base and 1.45 growth, reaching 159.65 at level 18. |
| Wraith, Knock, Knock! | [1.14.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_notes_1.14) ends at 120% total physical power. The next matching entry starts at 110%. Keep the gap open and calculate with the hotfix’s 95%. |
| Storm Breaker, cost | The previous result of 2,900g and the starting 2,900 agree. The hotfix omits the unit. The new price is 3,000 gold, including the 350 gold [assembly cost](recipes.json). |

[Hero checks](../test/hotfix-heroes.test.js) compare 23 stat entries, 71 damage, healing and scaling entries, 14 control timers and Rampage’s cooldown with the [recorded changes](patch-history.json). The review recovered Kira’s missing initial hit and added the hotfix source to Eden’s melee spin and Wraith’s basic attack. [Dusk](combat.md#kiras-dusk) and [Mesmerize](cc.md#mesmerize-and-counters) have separate combat tests.

[Shop checks](../test/hotfix-items.test.js) cover 13 flat item changes and Storm Breaker’s cost. The [effects list](modifiers.json) reflects Spectra’s 3 damage per level and Helix Treads’ 50% cooldown refund. The simulator omits both conditional triggers. [Recommendations](../advice.js) use threat and item tags, so a change to power alone can change a build preview without changing its rank.

The [source rows](evidence.json) also record Wraith’s Sniper’s Bounty (5 bonus gold), ten slow changes, projectile speeds for Dekker and Maco, and width and radius changes for Lt. Belica. The fight model uses [Lt. Belica’s updated width and radius](combos.md). It omits gold, gold credit for assists and those projectile speed changes. Slow coverage varies by hero. Faith’s assist fixes leave her heal amounts unchanged. Tower damage returned to 1.18.2 values, roughly 5% higher. The [outer tower options](tower.md) use the restored damage. Visual settings, console stability, Custom Match availability, menus and Twitch rewards have no calculation changes.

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
