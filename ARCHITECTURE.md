# Architecture

Munchies Maps is a static progressive web app. GitHub Pages serves it straight from `main`; there is no
build step. This page is the map for working on it. Details are linked, not repeated.

## Overview

```mermaid
flowchart LR
  subgraph Browser
    HTML[index.html] --> Boot[js/boot.js<br/>theme, service worker]
    HTML --> Vendor[vendor/<br/>Leaflet, markercluster,<br/>opening_hours, i18next, SunCalc]
    HTML --> Classic[js/*.js<br/>route state, GPX, offline store,<br/>consent, 3D view, rain]
    HTML --> Main[js/app/main.js<br/>+ 26 ES modules]
    Main --> Storage[(localStorage<br/>IndexedDB<br/>Cache Storage)]
  end
  SW[sw.js] -. caches .- Main
  Data[resources/geojson/<br/>manifest + GeoJSON] --> Main
  Pipeline[fetch_data/<br/>Overpass pipeline] --> Data
  Data --> SEO[map/<br/>SEO landing pages]
```

| Part | What it is | Details |
|---|---|---|
| `index.html` | Markup, CSP, import map, `modulepreload` links | [modules.md](docs/refactor/modules.md#versioning-and-loading) |
| `js/app/` | The application: 27 native ES modules, entry `main.js` | [modules.md](docs/refactor/modules.md) |
| `js/*.js` | Classic scripts with a global API on `window` (UMD helpers also used by Node tests) | [modules.md](docs/refactor/modules.md#module-map) |
| `vendor/` | Local copies of the libraries (`npm run sync-vendor`, checked in CI) | `scripts/sync-vendor-assets.mjs` |
| `sw.js` | Service worker: offline app shell, GeoJSON cache, offline tiles | [below](#service-worker-and-versions) |
| `resources/geojson/` | POI data per region and category, `manifest.json` | [fetch_data/README.md](fetch_data/README.md) |
| `map/`, `sitemap.xml` | Generated SEO pages that deep-link into the app | `scripts/generate-seo-pages.mjs` |

## How the app works

**Start.** `js/boot.js` sets the theme before the first paint and registers the service worker. The
vendor libraries and classic scripts load, then `main.js` and the modules it imports. `main.js` wires
everything in a fixed order: it loads the manifest (`data.js`), applies the URL state (`url-state.js`),
sets the map view (shared view, geolocation or fallback), opens the 3D view if the link asks for it
(`3d=1`, only now so that it starts at the link's view) and runs the first `applyFilters()`.

**From data to markers.**

1. `regions.js` decides which regions are active: the ones whose area intersects the viewport. With a
   route, only those that also touch the route are loaded. There is no region menu.
2. `data.js` (`applyFilters`) loads the GeoJSON of every active region × selected category, with a dataset
   cache, and builds `PoiPoint` objects (`{ id, lat, lng, categoryId, propsRef }`, typed in `state.js`).
   With a route, only POIs within the route radius are kept. A file that does not exist (HTTP 404) is
   not requested again; any other failed request is retried by the next `applyFilters()`, which also
   runs when the browser comes back online and a request had failed. Exception: with a route on the
   map, `appState.isOfflineMode` stays true once the connection dropped, also after it returns
   (`main.js` `online` handler; only `resetGpxState()` in `route.js` clears it). Until the route is
   cleared, `applyFilters()` then only redraws the current POIs and fetches nothing.
3. `poi-layer.js` decides which points are shown (hidden POIs, favorites only, the hidden first / last km
   of a route, badge filters; badges from `badges.js`, cached per `opening_hours` string and day) and puts
   those in view on the map: single
   markers, or clusters above the cluster threshold. A pan or zoom only adds and removes the markers that
   enter or leave the view.
4. `popup.js` builds the popup of a marker; `poi-visibility.js` handles favorite and hide.

**State.** Shared mutable objects live in `state.js` (`filterState`, `appState`, `poiVisibilityState`,
`gpxState`). Other modules export `let` values with setters (see the
[module rules](docs/refactor/modules.md#rules)). `url-state.js` keeps the URL in sync with the state
(`buildShareUrl`); the URL format is a public contract.

**Route.** `route.js` imports a GPX file (`js/gpx-utils.js`), draws the track and kilometre markers and
shows only POIs near the track. The hide menu entry "Hide POIs near start/end" opens a dialog (First km,
Last km, applied with Apply) that leaves out the POIs near the first and the last kilometres of the route
(`poi-visibility.js` `showRouteTrimDialog`, `isPoiTrimmed`): only the track between the two cuts counts,
measured along the full track, so on a loop or an out-and-back route the POIs you pass again later stay
visible; favorites stay, and start + end as long as the route are not applied (the dialog stays open with
a hint). "Show hidden" does not bring back POIs left out this way. Like hidden POIs it is a display
filter: `activePoints`, saved packages and backups keep every POI near the route. The two values are
stored with the route like the hidden POIs (cached route, route package, backup; changes are unsaved
until "Save changes" or "Save route"), but only when > 0, so files written with both at 0 are unchanged.
Another route and removing the route reset them to 0; "Apply" with a new radius keeps them for the same
route (it still clears hidden POIs and favorites, as before). While they are applied, the menu entry is
shown active and a dot on the eye button shows it also while the menu is closed. `offline.js` saves a
route package to IndexedDB (`js/offline-route-store.js`) with map tiles from `offline-tiles.js` and the
POIs near the whole route, from all regions along it, whatever the map view shows (`data.js`
`collectRoutePois`; datasets not loaded yet are fetched for this and not kept; if some cannot be loaded,
the save says so and offers to save again). Offline, or when not one map tile can be downloaded
although the browser reports a network, saving the saved route again keeps its offline map and POIs,
and a saved offline map is never replaced by a route without one. The previously saved
package is deleted only once the new one is stored (the localStorage fallback without IndexedDB swaps it
in one write). `export.js` writes GPX exports and JSON route backups
(`js/route-state.js`).

## Contracts

Everything users already have must keep working: share links and bookmarks, route backups, saved
routes, settings, POI ids, cache names. The full list is in
[docs/refactor/inventory.md](docs/refactor/inventory.md); `tests/e2e/compat.spec.mjs` checks it against
files and results of the version before the refactor.

One trap: **POI ids** (`js/route-state.js#getPoiStableId`) contain region and category ids. Renaming
either orphans all favorites and hidden POIs. Links carry no regions (`s=` of older links is ignored), so
new regions in the manifest are safe.

## Service worker and versions

| Request | Strategy | Cache |
|---|---|---|
| Page (navigation) | network first, cache fallback | `munchiesmaps-static-<BUILD_ID>` |
| App code (`js/`, `css/`, `legal/`) | network first (`cache: 'no-cache'`), cache fallback | same |
| Other static files (icons, vendor) | cache first | same |
| GeoJSON and manifest | network first, cache fallback | `munchiesmaps-geojson-v2` |
| Offline map tiles of saved routes | written by the app | `munchiesmaps-offline-tiles-v1` |

`npm run bump-sw` (`scripts/sw-build-id.mjs`) writes the version stamps: `BUILD_ID` (hash of the app
shell) in `sw.js` and in `?v=` of CSS and scripts, a content hash per module in the import map, the
`modulepreload` links, the CSP hash of the import map and the precache list. After a merge to `main`, the
workflow `sw-build-id.yml` runs it anyway.

## Working on it

| Check | Command | In CI |
|---|---|---|
| Unit tests (Node) | `npm test` | yes |
| ESLint | `npm run lint` | yes |
| Type check (JSDoc, `tsc --checkJs`, not strict yet) | `npm run typecheck` | yes |
| Browser tests incl. compatibility | `npm run test:e2e` | yes |
| Pixel-exact comparison with `main` | `npm run regression` | yes (PRs) |
| Timings against `main` | `npm run perf -- --ref origin/main` | no |

- **Change code:** run `npm run bump-sw` when a module changed. `npm run regression` must report no
  differences, unless the change is meant to be visible: then it gets its own PR with the label
  `intended-ui-change` ([tests/regression/README.md](tests/regression/README.md)).
- **Add a module:** declare only, wire it in `main.js`, run `npm run bump-sw`
  ([module rules](docs/refactor/modules.md#rules)).
- **Add a global of a classic script:** declare it in `types/globals.d.ts` and in `eslint.config.mjs`.
- **Change a stored format** (backup, saved route, URL): keep reading the old one, add a new input file
  next to the old ones in `tests/e2e/fixtures/compat/` ([README](tests/e2e/fixtures/compat/README.md)).
- **Data:** the pipeline in `fetch_data/` and the fetch workflows update `resources/geojson/`
  ([.github/workflows/README.md](.github/workflows/README.md)). Never rename a region id (POI ids above).

### Agent team (Claude Code)

Seven subagents in [`.claude/agents/`](.claude/agents/), each with its role, the project's rules and the checks
it must run:

| Agent | Role |
|---|---|
| `tech-lead` | plans a request as tasks for the others, reviews changes (does not edit code) |
| `frontend-dev` | app modules, `index.html`, CSS, Leaflet, service worker |
| `data-engineer` | `fetch_data/` pipeline, `manifest.json`, data checks, SEO pages |
| `qa-engineer` | e2e, compatibility and regression tests, performance measurements |
| `devops-release` | CI workflows, dependencies, `vendor/`, stamps, deployment |
| `ux-a11y` | usability and accessibility audits (WCAG 2.2 AA), proposals for visible changes |
| `docs-writer` | user guide in `docs/guide/` (features and how to use them, screenshots, diagrams) |

Usual flow: `tech-lead` plans → `frontend-dev` / `data-engineer` implement → `qa-engineer` (and `ux-a11y`
for visible changes) check → `docs-writer` updates the user guide for visible changes → `tech-lead` reviews. A PR is opened or merged only on the user's request.

Background on how the code got here: [docs/refactor/README.md](docs/refactor/README.md).
