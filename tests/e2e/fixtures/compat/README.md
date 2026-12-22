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
  filters, route, favorites, stored values, toasts, …).

Values that follow the POI data of the day are compared by their form only: the cluster threshold the
app derives from the visible POIs, the POI snapshot in an exported backup and the waypoints of a GPX
export.

## Recording

```bash
node scripts/compat-fixtures.mjs
```

Serves commit `3ce36ec` with the GeoJSON data of the working tree and records `expected/` from it.
With `--inputs` it also records `inputs/` anew. Normally the inputs stay as they are: they are what users
have on their devices.

## When a test fails

- **After a code change:** a link, file or stored value that users have now behaves differently. Fix the
  code; do not re-record.
- **After a data update** (e.g. a new region or category in `resources/geojson/manifest.json`): check the
  diff. A new country is harmless; re-record with `node scripts/compat-fixtures.mjs` and commit the
  changed `expected/` files. A region added to an **existing** country changes the meaning of that
  country's `s=<country>:<mask>` links (test `region bit order`): the decoder pads a mask to the current
  number of regions, so every old mask of that country then points to the next region. That needs a
  decision, not a re-recording.
- **A deliberate format change** (e.g. backup `schemaVersion: 2`): keep the old input files, add new ones
  next to them, and keep the old scenarios passing.
