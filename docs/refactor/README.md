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
| 3 – Maintainability | Compatibility tests against the version before the refactor; ESLint in CI; type check of `js/app/` with JSDoc (`tsc --checkJs`) in CI; [`ARCHITECTURE.md`](../../ARCHITECTURE.md). Data format version: not done, the data stays as is. See [below](#phase-3-deliverables) | **done** |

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

## Phase 3 deliverables

- **Compatibility tests** ([`tests/e2e/compat.spec.mjs`](../../tests/e2e/compat.spec.mjs), part of
  `npm run test:e2e`). 30 scenarios against files and results recorded from `3ce36ec`, the version before
  the refactor: share links in every format (v2, v1 names, no version, SEO deep links, region masks,
  country aliases, invalid values), the region bit order, route backup import and export, saved routes
  (localStorage cache, IndexedDB package, linked entry, localStorage fallback without IndexedDB, legacy
  `munchiesmaps.savedGpxRoute`), settings, POI ids and storage names. `npm run compat-fixtures` records the
  fixtures ([README](../../tests/e2e/fixtures/compat/README.md)). Checked by breaking a category code and the
  POI id format on purpose: 5 scenarios failed. Stable in 90 of 90 runs (3 × 30, 4 workers).
- **ESLint** (`npm run lint`, [`eslint.config.mjs`](../../eslint.config.mjs)): recommended rules plus
  `eqeqeq` (smart), `prefer-const`, `no-unused-expressions` and, in modules, `no-var`. 12 findings, none a
  bug: unused initial values, missing global declarations, and the deliberate `scrollTop` self-assignment
  (Safari fix), now commented.
- **Type check** (`npm run typecheck`, [`tsconfig.json`](../../tsconfig.json)): TypeScript 7 checks the 27
  modules through JSDoc, nothing is compiled. Declarations for the classic scripts and Leaflet internals in
  [`types/`](../../types/); typedefs for the shared state in `state.js`. 153 findings at the start, none a
  bug: DOM element types, globals, `[lat, lng]` tuples; two calls passed an ignored extra argument.
- **[`ARCHITECTURE.md`](../../ARCHITECTURE.md)**: overview, data flow, contracts, service worker, checks.

Each step: `npm run regression` identical to `main`, unit and e2e tests pass.

**Found on the way.** Region masks in share links (`s=de:9hc`) are padded to the current number of regions
of a country. Appending a region to an existing country therefore shifts all old links of that country by
one region; the inventory said "append-only". The test `region bit order` now catches it; changing the
format would be a separate decision. *Resolved later by removing the region menu, see below.*

**Possible next steps** (not part of the plan):
- Stricter type check: `strictNullChecks` reports about 94 places, `noImplicitAny` about 470 (measured
  2026-12-30 with `npx tsc -p tsconfig.json --noEmit --strictNullChecks` or `--noImplicitAny`).
- ~~`npm audit`: moderate advisory in i18next 20.6.1~~: done, see below.

## After phase 3: i18next update

`npm audit` reported a moderate advisory in i18next 20.6.1 (DoS via `deepExtend`), also for opening_hours
3.6.0, which depends on it. i18next is in the app only because opening_hours 3.6.0 needs the global
`i18next` (its warning texts); the badges only use `getState`.

- **Done:** i18next 27.2.16 in `vendor/`, opening_hours stays at 3.6.0. An `overrides` entry in
  `package.json` gives opening_hours the same i18next (its own range is `^20.2.1`), so `npm audit` reports 0.
  Badges for all 152,771 distinct `opening_hours` strings of the data (470,362 POIs) × 11 layers × 4 dates
  (2026-12-22, 12-24, 2027-03-26, 07-15, `TZ=Europe/Berlin`): 0 differences to i18next 20.6.1.
  `npm run regression` identical; perf within noise; +4 KB gzip.
- **Not done, for a later decision: opening_hours 3.16.0.** It no longer uses i18next at runtime (the
  vendor file `i18next` could go), parses about 10–15 % faster and understands more languages. But: badges
  change for 68 strings (119 POIs) on at least one of the dates, almost all invalid OSM values. Some get
  better (`Pon-Nie 6.00-23.00` → 🌙, `summer` no longer 24h), some worse (`Mo-So 6-23 Uhr`, `9AM-11PM`
  no longer 🌙, `e` and `on` parsed as weekdays). The build is 1.2 MB (154 KB gzip; 109 KB minified with
  terser) instead of 580 KB (72 KB); unminified it fails `check-vendor` (word "placeholder" in comments).
- **Trap:** the version in `package.json` alone does not change the app. `npm run sync-vendor` keeps an
  existing valid `vendor/opening_hours/opening_hours.min.js`; to update it, delete that file first.
  Dependabot PR #541 set opening_hours to 3.16.0 in `package.json` only, while `vendor/` still held 3.6.0;
  this update sets `package.json` back to 3.6.0, the version the app actually ships.

## After phase 3: region menu removed (intended UI change)

Own PR with the label `intended-ui-change`. The regions now always follow the viewport: the app loads the
regions whose area intersects the map, as it did before for every region nobody had switched in the menu.

- **Removed:** the "Regions" section under Options (country → region checklist), the manual modes
  (`regionManualModeById`, forced on / off), the region masks in links (`s=`, `REGION_ORDER`, encoder and
  decoder) and the toast "N region(s) along the route activated." after loading a route. About 1,000 lines.
- **Why:** a region switched on outside the view showed nothing on the map (only POIs in view are drawn,
  and only regions in or next to the view are loaded); only "off" for a region in view had an effect. Links depended on the order of regions per country (see "Found
  on the way" above); now they carry only the view, and new regions in the manifest cannot break them.
- **Old links** with `s=` or `states=` open normally; the region part is ignored and disappears from the
  address bar at the next URL update. A link that hid a region now shows its POIs.
- **Unchanged:** which data is loaded for a view or a route, offline save, GPX export, backups. Backups
  and saved routes still contain the active regions (`selectedRegions`, `filters.regions`) for format
  compatibility.

Checked with `npm run regression` against `main`, all differences reviewed (assertions temporarily soft, so
that every snapshot was compared):

- DOM: in every snapshot, only the `#regionSection` subtree is missing; in the three scenarios with old
  region links (`region-berlin-off`, `-reload`, `region-turkey`), markers are shown now.
- Screenshots: the Options section and the sections below it in the drawer (one row less), the drawer in
  `settings-changed` / `settings-reset` (scrolled content one row higher), and the old region links.
- State: no `s=` in the URL after opening an old region link; the toast after a route import is gone.
  Routes, exports, offline packages, popups and storage are identical.

Compatibility fixtures: re-recorded, diff checked field by field
([README](../../tests/e2e/fixtures/compat/README.md#deliberate-changes)).

