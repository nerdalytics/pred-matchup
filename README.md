# Pred Matchup

[Open Pred Matchup](https://nerdalytics.github.io/pred-matchup/) to set up a Predecessor draft, compare builds and find counters to the enemy team.

[User guide](GUIDE.md) · [Patch archive](https://nerdalytics.github.io/pred-matchup/patches.html) · [Data and sources](data/archive.md)

## Run locally

Use the pinned [Node.js](.node-version) and [npm](package.json) versions, plus Python 3 for the local server and ranking archive tests.

```sh
npm ci --ignore-scripts
npm run dev
```

Open [localhost:8000](http://127.0.0.1:8000/). GitHub Pages serves the same static files.

The local site works with JavaScript alone. To test the native tournament scorer and enable browser WebAssembly locally, see [Odin builds and replay checks](docs/odin.md).

## Contribute

[Report a bug](https://github.com/nerdalytics/pred-matchup/issues/new) or open a pull request against `main`.

- Add tests for behavior changes. Keep layouts fluid without breakpoints.
- Run `npm run ci` for lint, coverage and [patch checks](data/continuity.md). [GitHub Actions](.github/workflows/check.yml) runs Node tests, Chromium and WebKit in parallel against the same revision, then checks the published files.
- For a full [matchup check](qa/check-matchups.mjs), run `node qa/check-matchups.mjs`. It replays every ordered hero pair at level 1, at level 18 with suggested builds and under an enemy tower.
- Replacing existing WebP artwork runs image decoding and layout checks in both browsers. Edits to existing stylesheets keep both full browser suites. Both shortcuts require a successful check of the base on main. Changes to code or data always run the full suites and enforce coverage.
- Keep UI imports out of the [tournament rules](docs/builds.md#automated-rankings). Change labels in views and run `node --test test/tournament-version.test.js` to check the dependency boundary.
- The [Endgame tests](test/endgame.test.js) check score reuse, ties and the generation limit. The [build tests](test/endgame-candidates.test.js) check the whole roster and run a smaller field through 200 generations. Run both with `node --test test/endgame.test.js test/endgame-candidates.test.js`.
- Optionally run `npm run hooks` once per clone. Git checks staged files before commit and runs `npm run verify` on your checkout before push.
- Link balance changes to their source. The [daily monitor](.github/workflows/monitor.yml) opens review issues for new and edited patch notes.

Unofficial fan project · [MIT license](LICENSE)
