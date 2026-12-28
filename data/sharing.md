# Match links

A match link captures the current scoreboard, draft, trial build, combat settings and shop filters. This includes kill counters, selected fighters, delays, attack targets, preferred teammates for healing and shielding, playstyles, terrain, objectives and individual buff exceptions. Each copy of the link keeps the state from when it was made. Updating your own match leaves earlier copies unchanged.

**Check your search text before sharing.** Saved shop filters include unfinished searches, even for heroes and modes outside the current match. Anyone with the URL can read these settings. The query also travels to the site host with the page request.

## Browser saves

[Named saves](../saved-store.js) use a separate browser storage entry for each hero build or full match. The [current match](../app.js) still uses its own autosave. Neither the list of saves nor their names goes into shared links. To share one version, load it first, then choose **Share**. [How to save and restore builds](../GUIDE.md#save-builds-and-matches)

## Compatibility

[The link encoder](../share.js) writes the full match as UTF-8 JSON using stable catalogue IDs. The query value starts with a format version and an encoding marker, followed by unpadded Base64url.

| Prefix | Payload |
| --- | --- |
| `1d.` | JSON compressed with deflate |
| `1j.` | Plain JSON for browsers without compression support |

A browser without decompression support can open a plain link. Compressed links need a browser with decompression support.

Links restore through [the same validation as saved matches](../match.js). A catalogue reorder keeps the picks intact. After a balance update, the current game data determines stats and estimates. A retired item or hero can leave a slot empty. When introducing incompatible changes, keep the old decoder and migrate its data before restoring it.

The encoder rejects a query value over 8,000 characters instead of truncating the scoreboard. Decoding stops if the expanded JSON exceeds 512 KiB. Invalid versions, malformed data and incomplete scoreboards fail before restoration. [Round-trip tests](../test/share.test.js) exercise both formats, catalogue changes and size limits.
