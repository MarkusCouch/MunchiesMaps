# Refactor inventory – contracts that must not change

Phase 0 of the architecture refactor (see [`README.md`](README.md)). Everything listed here is either
persisted on users' devices, part of shared links, or reachable from outside the app. A refactor step may
move the code behind it, but must keep the observable contract **byte-for-byte**. Snapshot taken from
`main` at `3ce36ec` (2026-12).

[`tests/e2e/compat.spec.mjs`](../../tests/e2e/compat.spec.mjs) checks these contracts against files and
results recorded from that version (see [its fixtures](../../tests/e2e/fixtures/compat/README.md)).

## Features (user-visible)

| Area | Feature | Entry point (UI) |
|---|---|---|
| Map | Leaflet 2D map, OSM tiles (light) / CARTO dark tiles (dark), attribution | `#map` |
| Map | Optional 3D view (MapLibre, lazy-loaded, desktop browsers with WebGL only) | `#map3dBtn` |
| POIs | 10 categories, region datasets loaded for the viewport, clustering above a threshold, min POI zoom | drawer |
| POIs | Night badges (24/7 + moon) from `opening_hours`, "hide POIs without badge", "include missing hours" | `#badgesBody` |
| POIs | Popup with name, category, details, links (Google Maps, Mapy.com for shelters), favorite + hide pills | marker click |
| Filters | Category checklist (all/none); regions follow the viewport (the region menu was removed) | `#catList` |
| Route | GPX import (radius around route, km markers), POIs near route only | `#gpxBody` |
| Route | Hide POIs (single / multiple tap), show hidden, restore hidden (confirm dialog), favorites, favorites only, save hidden, hide POIs near the first / last km of the route ("Hide POIs near start/end" opens a dialog; favorites stay; entry active and a dot on `#poiHideToggleBtn` while applied), Esc closes the menu | `#poiHideMenu` |
| Route | Save route offline (IndexedDB) incl. tile snapshot (`Offline Map detail`), load / delete saved route | `#gpxSaveBtn` |
| Route | GPX export of visible POIs, JSON route backup export / import | `#gpxExportBtn`, `#exportRouteBackupBtn`, `#loadRouteBackupBtn` |
| Sharing | Share popover: copy link, export GPX; compact URL state (see below); a shared link opens at its view | `#shareMainBtn` |
| Weather | Rain mode: RainViewer radar in Rainy's 5 classes, legend + time, motion arrow (+1 h … +4 h), wind fallback | `#rainRadarBtn` |
| Location | Locate button, initial geolocation, last known location fallback, accuracy circle | `#locateButton` |
| UI | Drawer with accordions, dark mode toggle, cluster threshold, min POI zoom, reset all, visible POI count | `#layerDrawer` |
| UI | Intro popup (first visit, "don't show again"), map toasts, offline indicator, app version | — |
| UI | Quick feedback form (Apps Script endpoint, honeypot, 60 s rate limit), support links | `#feedbackBody` |
| Privacy | Analytics only after consent, privacy settings dialog | `#privacySettingsBtn` |
| PWA | Service worker: offline app shell, GeoJSON cache, offline tile cache; installable manifest | `sw.js` |
| SEO | Static landing pages `map/<category>/<country>/`, `sitemap.xml`, deep links into the app | `map/` |

## URL parameters (share links, bookmarks)

Full format and the rules on read (views at or below the min POI zoom are ignored; `t` and `pz` from a link are
stored in `localStorage`): [`URL_STATE.md`](../../URL_STATE.md). Writer omits defaults; reader also accepts legacy
names.

| Param | Meaning | Legacy aliases on read |
|---|---|---|
| `v` | schema version (`2`; `1` or none still accepted, any other: link state ignored, except `3d`/`p`/`r` read by `js/map3d.js`) | — |
| `a`, `o`, `z` | Leaflet center lat / lng (5 decimals) and zoom | `lat`, `lng`, `zoom` |
| `s` | region selection of older links, **ignored** on read and never written (regions follow the viewport) | `states` |
| `c` | categories as codes, only when ≠ default (`ff tp dw sh ac fu sm vc bc ki`) | full category ids |
| `t` | theme `d` (omitted for light) | `theme` |
| `b`, `h`, `m` | badges / hide-no-badges / include-missing (`0`/`1`, omitted when false) | `badges`, `hideNoBadges`, `includeMissing` |
| `pz` | min POI zoom, omitted when `9` | `minPoiZoom` |
| `3d`, `p`, `r` | 3D view open, pitch (default 60), bearing (default 0) | — |

Since the region menu was removed, links carry no regions: `s` and `states` are ignored, so new or
reordered regions in the manifest cannot break a link.

## Persistent browser storage

### localStorage

| Key | Content | Written by |
|---|---|---|
| `theme` | `light` / `dark` | theme toggle, URL `t` |
| `clusterThreshold` | number (removed when default 200) | cluster control |
| `minPoiZoom` | number (removed when default 9) | min POI zoom control, URL `pz` |
| `munchiesMapsHideIntro` | `true` | intro popup |
| `offlineMapDetail` | offline tile detail preset (default `standard`) | `#offlineMapDetailSelect` |
| `quickFeedbackLastSubmit` | timestamp (rate limit) | feedback form |
| `munchiesmaps_cached_gpx_route_v2` | last imported GPX route incl. hidden / favorite ids and, only when > 0, `hidePoisStartKm` / `hidePoisEndKm` (removed when saving a route whose GPX does not fit into localStorage; the saved package then holds it, format unchanged) | route tools |
| `munchiesmaps.lastKnownLocation` | `{lat,lng,accuracy,timestamp}` | geolocation |
| `munchiesmaps.offlineRoutes` | offline routes, fallback when IndexedDB is unavailable (saving a route replaces the stored map in one write) | `js/offline-route-store.js` |
| `munchiesmaps.savedGpxRoute` | legacy saved route, migrated to IndexedDB on start | migration only |
| `munchiesAnalyticsConsent` | `granted` / `denied` | `js/consent.js` |

### IndexedDB

- Database `munchiesmaps-offline`, version `2`, object store `routes` (keyPath `id`).
- Offline route package `version: '1.2.0'`: `{ id, createdAt, version, route: { gpxRaw, latlngs, bbox, radius }, view, filters, hiddenPoiIds, favoritePoiIds, pois, mapTexture, … }`.
  Optional since 2026-12: `hidePoisStartKm`, `hidePoisEndKm` ("Hide first / last … km", numbers in km,
  0.1 km steps), written only when > 0; a package without them means 0. `pois` still holds every POI near
  the route, the values are applied when the route is shown. Since 2027-01 `pois` holds the POIs near the
  whole route for the selected categories, from all regions along it (before: only regions in view at
  save time), and `filters.regions` the regions those POIs come from (before: the regions in view;
  metadata, not read back); the format is unchanged.

### Cache Storage (service worker)

| Cache | Content |
|---|---|
| `munchiesmaps-static-<BUILD_ID>` | app shell, vendor files, icons (replaced per release) |
| `munchiesmaps-geojson-v2` | GeoJSON datasets + manifest (URL without query string) |
| `munchiesmaps-offline-tiles-v1` | tile snapshots of saved routes (also opened from `js/app/offline.js`, name in `js/app/config.js`) |

## Data contracts

- **POI id** (hidden / favorite state, backups, IndexedDB): `<datasetKey>-<category>-<n|w|r|u>-<osm id>`,
  `datasetKey = <regionId>__<categoryId>`, e.g. `de-bb__shelters-shelters-w-1065858668`
  (`js/route-state.js#getPoiStableId`). Changing region ids, category ids or this function orphans every
  saved favorite and hidden POI.
- **Route backup** (`*.json` download): `type: 'munchies-route-backup'`, `schemaVersion: 1`, fields
  `gpxRaw, radiusMeters, hiddenPoiIds, hiddenPoiSnapshots, selectedCategories, selectedRegions,
  favoritePoiIds, activeRouteSource, routeHash, createdAt` (`js/route-state.js`). Optional since 2026-12,
  after the other fields: `hidePoisStartKm`, `hidePoisEndKm` (km, written only when > 0, so a backup with
  both at 0 is byte-identical to before; missing or invalid = 0). Covered by `tests/e2e/route-ends.spec.mjs`
  and `scripts/test_route_modules.mjs`; the compat fixtures (written before the fields existed) keep
  passing unchanged.
- **GPX export**: GPX 1.1 with the track and one `wpt` per visible POI (`cmt` keyword per category).
- **Data files**: `resources/geojson/manifest.json` (`regions[] {id,label,path,country,region,country_label,bbox}`,
  `categories[] {id,label}`) and `resources/geojson/<path>/<category>.geojson` (FeatureCollection of Points,
  properties from OSM incl. `id`, `osm_type`). Also consumed by `scripts/generate-seo-pages.mjs` and the SW.
  Manifests up to December 2026 also carried a copy of `regions` as `bundeslaender`; `data.js` (`loadManifest`)
  still accepts a manifest with only that key, so keep that fallback.
- **SEO deep links** in `map/**/index.html` and `sitemap.xml` use the URL format above.

## Globals other code or tests rely on

| Global | Defined in | Used by |
|---|---|---|
| `window.map`, `window.appState` | `js/app/map.js`, `js/app/state.js` | `js/map3d.js` callbacks, e2e tests |
| `poiVisibilityState`, `filterState`, `activeRouteSource` (getter), `parseOpeningHours` | put on `window` by `js/app/main.js` (former inline-script globals) | e2e tests (`tests/e2e/helpers.mjs`, `smoke.spec.mjs`, `seo.spec.mjs`) |
| `window.showMapToast` | put on `window` by `js/app/main.js` (from `js/app/ui.js`) | `js/offline-route-store.js` (notice "Offline storage was reset") |
| `window.rainRadar` | `js/app/rain.js` (`setupRainRadar`) | share URL writer, 3D view |
| `MunchiesMap3D` | `js/map3d.js` | `js/app/main.js` |
| `MunchiesRainRadar`, `MunchiesRainMotion` | `js/rain-*.js` | `js/app/rain.js`, unit tests |
| `MunchiesGpx`, `MunchiesRouteState` | `js/gpx-utils.js`, `js/route-state.js` | `js/app/*`, unit tests (UMD) |
| `offlineRouteStore` | `js/offline-route-store.js` | `js/app/*` |
| `munchiesConsent`, `dataLayer`, `gtag` | `js/consent.js` | drawer, Google Analytics |
| `L`, `opening_hours`, `i18next`, `SunCalc`, `maplibregl` | `vendor/` | app (globals of the vendor builds) |

The new regression harness (`tests/regression/`) deliberately uses **none** of these: it drives the app only
through URLs, clicks and the DOM, so it keeps working when the internals move into modules.

## External endpoints (CSP `connect-src` / `img-src`)

`{a,b,c}.tile.openstreetmap.org`, `{a-d}.basemaps.cartocdn.com`, `api.rainviewer.com`, `tilecache.rainviewer.com`,
`api.open-meteo.com`, `s3.amazonaws.com/elevation-tiles-prod` (3D terrain), `script.google.com` /
`script.googleusercontent.com` (feedback), `www.googletagmanager.com` / `*.google-analytics.com` (after consent).
Outbound links: Google Maps (web / Android intent / iOS scheme), Mapy.com, PayPal, Instagram, nightrides.cc.
