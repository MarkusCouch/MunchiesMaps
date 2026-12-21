# Architecture refactor

Goal: better performance, simpler code, easier future updates – **without changing a single detail of
behaviour or appearance**. The refactor is done step by step in small pull requests, never as a rewrite.

## Rules for every refactor PR

1. `npm test` and `npm run test:e2e` pass.
2. `npm run regression` reports **no differences** against `main` (CI job *Regression vs. base*).
   An intended visible change is not part of a refactor PR; it gets its own PR with the label
   `intended-ui-change`.
3. Performance-related PRs include `npm run perf -- --ref origin/main` output in the description.
4. Contracts in [`inventory.md`](inventory.md) (URL format, storage keys, IndexedDB, cache names, POI ids,
   backup format) stay byte-for-byte compatible.

## Phases

| Phase | Content | Status |
|---|---|---|
| 0 – Safety net | Inventory of contracts, differential regression suite, performance baseline | **done** |
| 1 – Structure | Inline script of `index.html` split into 27 native ES modules (`js/app/`); `window` globals replaced by imports; CSP `script-src` without `'unsafe-inline'`; generated import map and `modulepreload` links (one content hash per module) and service-worker precache list; dead and debug code removed. Instead of the planned esbuild bundle, see [modules.md](modules.md#why-no-bundler-yet) | **done** |
| 2 – Performance | Opening-hours results cached per string and day, one shared collator ([PR 547](https://github.com/MarkusCouch/MunchiesMaps/pull/547)); incremental marker updates on pan and zoom, an intended UI change ([PR 548](https://github.com/MarkusCouch/MunchiesMaps/pull/548), see [below](#phase-2-incremental-panning-intended-ui-change)). Measured and dropped: marker icons were already cached, lazy-loading libraries saves under 50 ms, and parsing in a Web Worker gains little while the data format stays (compact data files were declined) | **done** |
| 3 – Maintainability | Compatibility tests for old links / backups / saved routes / settings against the version before the refactor ([`tests/e2e/compat.spec.mjs`](../../tests/e2e/compat.spec.mjs)); ESLint in CI; JSDoc types checked by `tsc --checkJs`; `ARCHITECTURE.md`. Data format version: not planned while the data stays as is | in progress |

Not planned (would change the look or behaviour): MapLibre for the 2D map, canvas/WebGL marker rendering,
precomputing badges in the data pipeline (opening hours depend on the date), a UI framework.

## Phase 0 deliverables

- [`inventory.md`](inventory.md) – every contract the refactor must keep.
- [`../../tests/regression/`](../../tests/regression/README.md) – differential regression suite
  (`npm run regression`), incl. a list of existing quirks on `main` that it records as-is.
- [`perf-baseline.md`](perf-baseline.md) – start-up, panning and GPX import numbers of `main`
  (`npm run perf`).

## Phase 1 deliverables

- [`modules.md`](modules.md) – module map, rules for working in `js/app/`, versioning and loading.
- `js/boot.js` and `js/app/*.js` – the former inline scripts. `index.html` went from 7,354 to about 400 lines,
  60 of them generated (import map, `modulepreload`).
- How it was checked:
  - The split was verified by a script: each of the 460 top-level statements of the old inline script is in
    exactly one module, token for token. Added are only `import`/`export` lines and 12 setters.
  - `npm run regression` against `main`: no differences (39 scenarios: screenshots, DOM, app state).
  - e2e suite: all 40 tests, repeated 9 times without a failure.
- Removed, about 240 lines: functions and constants that nothing used (found while splitting, e.g.
  `loadTileDataUrlForOffline`, `buildPointsFromReadySelected`, `idleYield`), the switched-off badge debug
  output (`DEBUG_BADGES`, `runBadgeDiagnostics`) and two variables that were written but never read.
- Tests adjusted: the e2e test for `?v=` versions now also checks the module hashes and that every module
  is fetched by its versioned URL. `openPoiPopup()` in `tests/e2e/helpers.mjs` retries a click on a marker
  that is re-rendered at that moment. That race was in the test (forced clicks are not retried by
  Playwright) and showed up about once in 200 runs.
- `npm run perf` has a new profile `phone-rtt150` (the phone profile with 150 ms per request; localhost has
  no latency and hides request chains) and the option `--http2`. `scripts/serve-static.mjs` can serve
  HTTPS + HTTP/2 like GitHub Pages.

### Performance (Phase 1 vs. `main`)

`npm run perf -- --ref origin/main --profile all` (5 runs, median). First POI marker after start, in ms:

| Scenario | desktop | phone | phone-rtt150, HTTP/2 |
|---|---|---|---|
| start-berlin-z13 | 757 → 762 (+1 %) | 2332 → 2406 (+3 %) | 5082 → 5259 (+3 %) |
| start-munich-z12 | 639 → 635 (−1 %) | 2949 → 2848 (−3 %) | 5435 → 5431 (0 %) |
| start-munich-z12-badges | 835 → 883 (+6 %) | 3952 → 4311 (+9 %) | 6977 → 6841 (−2 %) |
| start-central-germany-z10 | 1020 → 1060 (+4 %) | 2392 → 2787 (+17 %) | 5065 → 5277 (+4 %) |
| pan-berlin-z13 | 723 → 750 (+4 %) | 2042 → 2239 (+10 %) | 5469 → 5502 (+1 %) |
| gpx-import | 727 → 749 (+3 %) | 1823 → 1880 (+3 %) | 5520 → 5457 (−1 %) |

- **Within the measurement spread.** Runs differ by up to ±15 %. In an earlier run of the same code the
  phone values for `start-central-germany-z10` and `pan-berlin-z13` were −3 % and +1 %. Panning and GPX
  import (time until idle) are within ±3 % in all profiles, total blocking time likewise.
- **Requests: +28** (27 modules and `js/boot.js`). Transferred bytes are unchanged.
- **Latency needs HTTP/2 to measure.** The same profile over plain HTTP/1.1 shows +12–18 %. Chromium opens
  only 6 connections per host there, so the 27 modules queue. GitHub Pages serves HTTP/2, so measure
  latency with `--http2`.
- **`modulepreload` matters with latency.** Without it, the modules load in three rounds one after the
  other. With it, the first marker comes 6 % (about 340 ms) earlier (`start-berlin-z13`, phone-rtt150,
  HTTP/2, compared with the module split before the import map).

Phase 1 changed the structure, not the speed. The speed-ups are Phase 2.


## Phase 2: incremental panning (intended UI change)

Own PR with the label `intended-ui-change`. A pan or zoom used to clear the POI layer and add all visible
markers again. Now `renderWithMode()` (`js/app/poi-layer.js`) keeps the markers that stay in view, removes
the ones that left and adds the new ones. Everything else (data, filters, settings, route) still rebuilds
from scratch, as does a pan while a chunked cluster load is still running.

Intended differences, visible in the regression scenarios `panning › …`:

- **An open popup stays open during a pan.** Before, the re-render replaced its marker and the popup
  closed. This also happened when Leaflet auto-panned a popup into view.
- **Clusters stay stable.** markercluster groups by insertion order, so a rebuild could regroup clusters
  after every pan. Now only clusters near the edges change. In `pan-berlin-z13-clusters` one cluster cut
  off at the right edge looks different; the grouping off-screen differs more (172 → 178 cluster icons).
- The clicked marker keeps its inline `outline-style: none` because it is no longer replaced.

Performance (`npm run perf -- --ref origin/main --profile both --only pan --runs 5`, HTTP/1.1):

| `pan-berlin-z13` | desktop | phone |
|---|---|---|
| Action until idle | 923 → 818 ms (−11 %) | 1215 → 935 ms (−23 %) |
| Total blocking time | 391 → 35 ms (−91 %) | 1259 → 1093 ms (−13 %) |
| Long tasks | 8 → 1 | 27 → 8 |

Start-up metrics, heap, DOM nodes and requests are unchanged (within ±2 %).
