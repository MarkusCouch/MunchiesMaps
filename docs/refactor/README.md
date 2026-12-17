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
| 1 – Structure | Split the inline script of `index.html` into ES modules (config, state, URL state, data, POI layer, badges, route, offline, UI, location, theme); replace `window` globals by imports; drop `'unsafe-inline'` from the CSP; minimal build (esbuild) with hashed bundle and generated service-worker precache list; remove duplicated and debug code | open |
| 2 – Performance | Memoize badge evaluation per `opening_hours` string; cache marker icons; update markers by diff instead of clear + re-add; parse GeoJSON in a Web Worker; compact data files and manifest; lazy-load opening_hours / i18next / SunCalc | open |
| 3 – Maintainability | JSDoc types checked by `tsc --checkJs`, ESLint in CI, compatibility tests for old URLs / backups / saved routes, data format version, `ARCHITECTURE.md` | open |

Not planned (would change the look or behaviour): MapLibre for the 2D map, canvas/WebGL marker rendering,
precomputing badges in the data pipeline (opening hours depend on the date), a UI framework.

## Phase 0 deliverables

- [`inventory.md`](inventory.md) – every contract the refactor must keep.
- [`../../tests/regression/`](../../tests/regression/README.md) – differential regression suite
  (`npm run regression`), incl. a list of existing quirks on `main` that it records as-is.
- [`perf-baseline.md`](perf-baseline.md) – start-up, panning and GPX import numbers of `main`
  (`npm run perf`).
