# Omeda article catalogue

[archive.json](archive.json) lists all 98 distinct article links visible after expanding **Load More News** to the end of the English [Patch Notes archive](https://www.predecessorgame.com/en-US/news/patch-notes) on 25 December 2026. The list retains Omeda’s order, newest first. Each URL was opened to check the title, publication date where available, and subject. The oldest entry is [hotfix 0.1.1](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-hotfix-v0-1-1). The newest is [hotfix 1.19.1](https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.19.1).

## Reading an entry

- `url` identifies one published article. The links use the English locale and preserve case, punctuation and the distinction between announcements and patch notes.
- `version` identifies the main game release discussed. The two unnumbered announcements and the [April Fools changelog](https://www.predecessorgame.com/en-US/news/patch-notes/internal-changelog-010425-v1-5) have no game release assigned. The parody borrows the name of a real release.
- `kind` groups articles by purpose. This snapshot includes 39 main patch articles, 36 balance updates, 11 hotfixes, one technical breakdown, eight previews, two announcements and one parody. A hotfix may include balance changes. For instance, [0.2.2](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-hotfix-v0-2-2) changed Countess’s healing.
- `title` follows the article heading. Decorative combining marks were removed from [Enemies for Life](https://www.predecessorgame.com/en-US/news/announcements/enemies-for-life) for readability.
- `date` gives the date displayed in the article heading. Ten announcement pages have no dated article heading and use `null`. Dates can differ from release order. For example, [0.3.2](https://www.predecessorgame.com/en-US/news/patch-notes/predecessor-patch-v0-3-2) is dated 23 May 2023, after [0.7](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-7).
- `scope` briefly describes selected subjects to help reviewers find relevant articles.

## Connecting articles to changes

Use the URL to join a [hero history](patch-history.md) version to its source. Several versions can share one article when Omeda adds a hotfix to a release post. Conversely, [0.18](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18) and its [technical breakdown](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-patch-v0-18-technical-details) have separate articles under the same version.

An entry confirms that the article was located and classified. Numerical coverage requires checking the article and any embedded updates against the individual change records. Some posts cover only announcements or fixes. See also the jungle changes in [0.13.3](https://www.predecessorgame.com/en-US/news/patch-notes/early-access-balance-patch-v0-13-3).

## Numerical evidence

[Browse the archive](https://nerdalytics.github.io/pred-matchup/patches.html) or open [evidence.json](evidence.json). The key is the case-sensitive last URL segment. Each row contains an extract line number, a candidate section, a subject, a stat, ordered numeric tokens, and a possible starting and ending value. The line number is local to the text extract, starting at zero. It is not a permanent line number on the live page. A single line can contain several changes. Use the values, surrounding labels and original article link together.

The [extractor](../scripts/extract.mjs) records numeric observations across the full accessible article body. These include gameplay, prices, dates, version headings and other incidental numbers. It retains decimal values and selected units. Text surrounding a number determines its meaning, sign and condition. Check those in the original article. A label can be absent, incorrect or ambiguous, especially when Omeda identifies an item with an image. The calculator never imports automatically extracted numbers. Preview articles and the April Fools post are excluded from change comparisons.

Each `gaps` entry pairs an extract line with an unreadable element type. This includes nested lists, headings, separators and embedded tables. A gap does not establish how many balance changes are missing. See [the recorded totals](audit.json) for the latest snapshot. The audit artifact lists the number of unlabelled transitions in each article.

## Updating the archive

1. Inspect the [daily monitor](../.github/workflows/monitor.yml) and download `patch-monitor`. It checks the newest archive page for new links, then reads all known articles sequentially. The [live references](live-articles.json) store a SHA-256 digest of normalized article text from the first heading to the footer. A digest change, new link, missing baseline, likely numerical substitution, failed fetch or incomplete check fails the workflow. Known extraction gaps and ambiguous count differences are marked for review. Formatting, image-only and client-rendered changes can escape detection. A navigation link within the article body may also trigger a review.
2. Check the original article, including embedded tables, dated hotfixes and images. Add the URL, version, kind, title, date and scope to [archive.json](archive.json). Preserve older versions. Record hero observations with original units in [the history](patch-history.md). Keep calculations separate until the change is verified.
3. Run `node scripts/import-evidence.mjs --article SLUG` with the case-sensitive final part of the article URL. Inspect `reports/proposal.json`. The importer can see titles and numeric text but cannot identify heroes or items from an image alone. Use `--article SLUG --record` only after reviewing the proposal. This refreshes both the evidence for that article and its live reference. Check changes to existing line numbers and unavailable elements. Update the curated data by hand.
4. To reproduce a full text extraction instead, use a JSON object keyed by URL slug with an array of lines per article. Preserve blank lines and Markdown headings. The snapshot uses the public English text view, including its unavailable-block markers. Keep source prose outside the repository. Run `node scripts/import-evidence.mjs /path/to/lines.json` to rebuild the numeric evidence. Inspect changed line references and compare ambiguous headings with Omeda. The public page can change, so the original extraction cannot always be reconstructed.
5. Run `npm run audit:patches` to write `reports/patch-audit.json`. Inspect source links, missing labels, and [discontinuities](continuity.md). Expected data or finding changes fail the baseline check until you run `node scripts/patch-audit.mjs --record` and review the diff of [audit.json](audit.json). A recorded discrepancy stays visible until reconciled. Finally run `npm run ci`.

The [verification workflow](../.github/workflows/check.yml) saves the detailed report as `patch-audit` for 14 days. The checks run offline after dependency installation. The separate scheduled comparison reads Omeda and cannot change the site.
