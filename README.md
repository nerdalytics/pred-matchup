# Pred Matchup

[Open Pred Matchup](https://nerdalytics.github.io/pred-matchup/) to plan a Predecessor draft, compare builds and find counters to the enemy team.

[User guide](GUIDE.md) · [Patch archive](https://nerdalytics.github.io/pred-matchup/patches.html) · [Data and sources](data/archive.md)

## Run locally

Use the pinned [Node.js](.node-version) and [npm](package.json) versions, plus Python 3 for the local server.

```sh
npm ci --ignore-scripts
npm run dev
```

Open [localhost:8000](http://127.0.0.1:8000/). GitHub Pages serves the same static files.

## Contribute

[Report a bug](https://github.com/nerdalytics/pred-matchup/issues/new) or open a pull request against `main`.

- Add tests for behavior changes. Keep layouts fluid without breakpoints.
- Run `npm run ci` for lint, coverage and [patch checks](data/continuity.md). [GitHub Actions](.github/workflows/check.yml) also runs Chromium and WebKit.
- Link balance changes to their source. Review [daily audit results](https://github.com/nerdalytics/pred-matchup/actions/workflows/monitor.yml) before updating the data.

Unofficial fan project · [MIT license](LICENSE)
