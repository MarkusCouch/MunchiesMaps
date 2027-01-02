# Compatibility fixtures

Used by [`tests/e2e/compat.spec.mjs`](../../compat.spec.mjs). They pin what users already have: share
links and bookmarks, route backups, saved routes, settings in `localStorage`, POI ids and storage names
(see [`docs/refactor/inventory.md`](../../../../docs/refactor/inventory.md)).

## Folders

- **`inputs/`**: files written by the version before the refactor (commit `3ce36ec`):
  - `route-backup-v1.json`: a route backup download (`schemaVersion: 1`) with one favorite and one hidden
    POI, radius 0.5 km and four categories.
  - `offline-route-1.2.0.json`: the saved route as stored in IndexedDB (`munchiesmaps-offline`, package
    version `1.2.0`, offline map detail "No map").
  - `offline-routes-fallback.json`: the same, as stored in `localStorage` when IndexedDB is unavailable.
  - `cached-gpx-route-v2-linked.json`: the `munchiesmaps_cached_gpx_route_v2` entry next to that package.
  - `cached-gpx-route-v2.json`: that entry without `offlineRouteId` (package lost, or older versions).
  - `cached-gpx-route-v2-string.json`: the oldest form of that entry, the GPX text as a JSON string.
  - `legacy-saved-gpx-route.json`: `munchiesmaps.savedGpxRoute`, which versions before IndexedDB wrote
    (`{ rawText }`); the app migrates it on start.
- **`expected/`**: what the version before the refactor showed and stored in each scenario (URL, view,
  filters, route, favorites, stored values, toasts, …), with the deliberate changes since (below).

## Deliberate changes

- **Region menu removed** (the regions follow the viewport, `s=` and `states=` in links are ignored): the
  expected files were re-recorded from the new version, and the diff was checked field by field. Only these
  values changed: `regionModes` is gone; the URL keeps no `s=` after opening a link with one; the toast
  "2 region(s) along the route activated." after loading a route is gone; `link-v2-regions-country-off`
  (`s=de:0`, all of Germany off) now has the regions in view active (`de-bb`, `de-be`). The test
  `region bit order` and `expected/region-order.json` were removed.
- **Zoom hint in English**: the toast "Zoome weiter hinein, um POIs anzuzeigen." is now "Zoom in to see
  POIs." (`expected/link-invalid-values.json`, the only value changed).
- **Regions of a saved route package**: `filters.regions` now lists the regions the stored POIs come from
  (metadata, the app does not read it back), not the regions in view when saving: `["de-be"]` instead of
  `["de-be", "de-bb"]` in `expected/save-route-package.json`. The package format is unchanged.

Values that follow the POI data of the day are compared by their form only: the cluster threshold the
app derives from the visible POIs, the POI snapshot in an exported backup and the waypoints of a GPX
export.

## Recording

```bash
node scripts/compat-fixtures.mjs
```

Serves commit `3ce36ec` with the GeoJSON data of the working tree and records `expected/` from it.
With `--inputs` it also records `inputs/` anew. Normally the inputs stay as they are: they are what users
have on their devices. A recording from `3ce36ec` brings back the values of the region menu (see
"Deliberate changes"); to record `expected/` anew, use `--ref <commit>` with a commit after that change
and check the diff field by field.

## When a test fails

- **After a code change:** a link, file or stored value that users have now behaves differently. Fix the
  code; do not re-record.
- **After a data update** (e.g. a new region or category in `resources/geojson/manifest.json`): check the
  diff. New regions and countries are harmless, since links no longer carry regions.
- **A deliberate format change** (e.g. backup `schemaVersion: 2`): keep the old input files, add new ones
  next to them, and keep the old scenarios passing.
