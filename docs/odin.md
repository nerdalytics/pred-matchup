# Tournament duel engines

JavaScript owns the tournament. It prepares the builds, projects the three farming rates, picks opponents and trials, packs scores, selects survivors and saves checkpoints. The [Odin entry point](../odin/duels/entry.odin) takes two projected players and returns six independent duel summaries. Each summary contains the outcome, the elimination flag and 19 counters per side.

| Where | Combat engine | Workload |
| --- | --- | --- |
| Endgame on GitHub Actions | Native Odin in Node workers | New pairs and fresh leader checks. Existing scores still come from the parent checkpoint |
| Hero fit, Nine profiles, Cumulative duels | Odin WebAssembly in browser workers | Level 18 on open ground with the local timer, three farming rates and both initiative orders |
| Custom goal search, published goals, live fights | JavaScript | Includes other levels, objectives, team compositions and scoring rules |
| Changed balance, unsupported profile or unavailable Wasm | JavaScript | Falls back before committing the affected pair |

## Build and test

Use the repository's Node version, a C compiler, Node headers, the [pinned Odin release](../odin/install.sh) and the LLVM WebAssembly linker. On Linux x64 the following commands use an isolated compiler directory. The linker can be `wasm-ld-18`, `wasm-ld` or `zig wasm-ld`.

```sh
export RUNNER_TEMP="$(mktemp -d)"
source odin/install.sh
bash odin/build.sh
node qa/odin-replay.mjs
```

You can also build one target with `bash odin/build.sh native` or `bash odin/build.sh wasm`. Generated files go in `reports/odin/`. Native code uses the Node-API [bridge](../odin/bridge.c). The two targets share the same bounds-checked code and binary64 arithmetic. The [layout generator](../odin/generate.mjs) embeds the profile offsets and IDs from the [schema](../odin/schema.mjs) in each binary. Each worker owns a bounded profile cache and a private scratch buffer.

The [differential test](../qa/odin-replay.mjs) exercises every hero and augment, opposite seats, fresh trials, the supported timer limits and real Node workers. It compares all 40 values with the [JavaScript simulator](../fight.js). Saved regression cases contain inputs only. There are no prescribed winners.

To replay an archived Actions run without running a workflow, first download its artifacts. Keep each run in a separate directory and use a run from the same balance. A run must still have its scoring artifacts.

```sh
gh run download "$RUN_ID" --dir reports/replay
gh run download "$NEXT_RUN_ID" --dir reports/next --pattern 'endgame-parent-*'
node qa/odin-generation.mjs reports/replay native reports/next
node qa/odin-generation.mjs reports/replay wasm reports/next
# Optional. The independent JS replay can take several hours on one CPU.
node qa/odin-generation.mjs reports/replay js reports/next
```

The optional last argument checks the next field, including the tested-build list. All three commands reconstruct every score partition and the final checkpoint through the [production scheduler](../scripts/endgame-tournament.mjs) and compare the files byte for byte. Compare the printed `details` digests too. They cover all the per-fight values, including ones omitted from the published score. The [JavaScript reference](../qa/odin-reference.mjs) records the same values directly from each skirmish. The replay has no publication or dispatch step.

## Keep the tournament continuous

The [simulation fingerprint](../scripts/tournament-version.mjs) covers the original generation and combat rules. Build tooling and delivery code live outside this graph. Never change the fingerprint or add a compatibility alias to make a replay pass. The accelerated path requires a [certified balance](../odin-duels.js) that includes that fingerprint and the gameplay data. Any new balance uses JavaScript until the optimized implementation has been checked again. After a rules change, adapt both paths, build both targets, run `node qa/odin-replay.mjs --recertify` and compare against a reference generation before enabling that balance. Preserve the JavaScript rules as an independent reference.

The [scoring workflow](../.github/workflows/score.yml) caches the native addon by its sources and Node version. Each run supplies one binary to every partition and the standings job. Each worker compares its first accelerated pair and every 2,048th pair thereafter with JavaScript. A mismatch fails the job before publication. A profile outside the supported contract or an exhausted scratch buffer sends the full six fights through JavaScript.

## Browser delivery

Following [Delivering WASM fast](https://calendar.perfplanet.com/2026/delivering-wasm-fast/), the build removes unused code and debug symbols and [stages](../odin/stage.mjs) a content-hashed URL. The browser requests it only at the start of a compatible local run. There is no preload on ordinary visits. The coordinator streams compilation for `application/wasm`, or compiles a buffer if the server supplies a generic content type. It shares the compiled module with helpers by structured clone. Each instance has its own memory. Closing the run releases the workers.

The production URL uses the HTTP cache. The development URL revalidates because it has no content hash. GitHub Pages controls response compression and cache headers. The build prints raw and gzip sizes for comparison. Check the actual response in the Network panel. Worker performance entries record `duels-load`, `duels-loaded` and `duels-first-score` without sending any telemetry.

### Why compile for speed

We compared Odin’s `-o:speed` and `-o:size` on 57 generation 17 builds, one per hero. Each browser ran both modules on the same 1,596 pairs in three trials after warm-up, alternating their order every 57 pairs. All 40 values matched in every duel. The size build saved 56,471 uncompressed bytes and 8,525 bytes at the default gzip level. The speed build spent less time scoring across those trials in both Chromium and WebKit. Local runs can score thousands of pairs after one download, so both targets use `-o:speed`. Recheck this trade-off if the module grows.
