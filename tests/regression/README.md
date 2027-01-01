# Differential regression suite

Safety net for the architecture refactor ([`docs/refactor/`](../../docs/refactor/README.md)). It answers one
question: **does the working tree look and behave exactly like a reference commit?**

```bash
npm run regression                         # reference = origin/main
npm run regression -- --ref <commit|tag>   # any other reference
npm run regression -- --grep "drawer"      # only some scenarios
```

`scripts/regression-compare.mjs` extracts the reference commit into `.regression/ref-<sha>/` (GeoJSON data is
linked from the working tree, so both sides use the same data), records screenshots and snapshots from it,
then runs the same scenarios against the working tree and compares. Diffs: `.regression/report/index.html`.
Baselines are never committed: they are recreated on every run on the same machine, so fonts, browser
versions and data updates cannot make them stale.

## What is compared

Each scenario (41, desktop and iPhone-sized) records some of:

| Snapshot | Content |
|---|---|
| `*.png` | Viewport, drawer or popup screenshot – exact pixel match |
| `*.dom.txt` | Indented outline of the DOM: every element, sorted attributes, form state (`:checked`, `:value`), texts. Map tiles are left out. |
| `*.state.json` | URL, theme, toasts shown, all `localStorage` keys, all IndexedDB databases and their records, marker counts |
| `*.popups.html.txt` | Popup HTML of one marker per marker type |
| `export-*.txt` | Downloaded GPX and backup files |

Scenarios cover start-up (geolocation, fallback, intro, consent), POI display (clusters, plain markers,
badges, dark mode, categories, regions, legacy URLs), every drawer section and setting, sharing, locate,
rain mode, 3D (state only), route tools (GPX import, hide / favorite, exports, offline save, reload, backup
import), phone layout and the static SEO / legal pages.

## Determinism

- The page clock is **paused** at 2026-12-17 22:30 (Europe/Berlin) and only advanced by `settle()` in
  100 ms steps. Without this, leaflet.markercluster's time-sliced chunked loading made cluster counts depend
  on CPU load.
- Map tiles, RainViewer, Open-Meteo and analytics are mocked or blocked; no external host is contacted.
- `Math.random` is seeded (backup file names pick a random snack name).
- Timestamps, ISO dates, cache-busting `?v=<hash>` values and offline route ids are normalized in text snapshots.
- Screenshots must match exactly (`threshold: 0`). Only the rain radar screenshot allows a tiny colour
  tolerance (anti-aliasing jitter of rounded corners over canvas layers).

Verified: six full runs of identical code without a single difference; a border alpha change from 0.85 to
0.80 in `css/app.css` and a one-line change of the popup field filter in `index.html` were both detected.

## Rules for new scenarios

- Drive the app only through URLs, clicks and the DOM – never through `window.map`, `appState` or other
  internals, which are about to move. Selectors from the markup (ids, classes) are fine: they are part of
  what must not change.
- Call `settle(page, rec)` after every action. It advances the paused clock until no request is pending,
  the DOM has been quiet for 1.5 s of page time and no toast is visible.
- Open popups through `snapshotPopups()` or for markers returned by `markersInView()`. Before incremental
  panning, a popup that needed auto-pan closed again when the next re-render removed its marker. `markersInView()` prefers
  markers where popups usually fit, but that depends on the fonts of the machine (the GitHub runner renders
  popups wider than the dev container). `snapshotPopups()` therefore reopens a popup that closed itself at
  the marker's new position and adds a note to the snapshot, so the behaviour stays part of the comparison.
- Actions time out after 15 s (`actionTimeout`), so a stuck step fails fast instead of after 2 minutes.

## Known behaviour on `main` (recorded as-is, not fixed in Phase 0)

- ~~A popup that does not fit and makes Leaflet auto-pan the map closes again about 0.7 s later (the
  re-render after `moveend` removes and re-adds every marker).~~ Changed by incremental panning
  ([Phase 2](../../docs/refactor/README.md#phase-2-incremental-panning-intended-ui-change)): a pan keeps the
  markers in view, so the popup stays open.
- Toggling a favorite in a popup closes the popup (the favorite change rebuilds the marker layer).
- Popups list the internal field `categoryLabel` (e.g. "categoryLabel: Bakeries & Cafes") because only `id`,
  `osm_type`, `bundeslandId` and `categoryId` are filtered.
- Under CPU load, cluster counts differed slightly between runs of identical code (with a running clock);
  with the paused clock they never do. Likely cause: `chunkedLoading` cuts marker chunks by elapsed time,
  and a new render can start while the previous one is still adding chunks – so slow phones may see it.
- ~~The open hide menu (`#poiHideMenu`) covers the drawer's close button.~~ Changed: opening the drawer
  closes the hide menu.
