# Munchies Maps – Night-friendly stops for long rides

Munchies Maps is an early-stage, community-driven map for cyclists, focused on **night-friendly stops for long rides**.
While it was originally designed with night rides in mind, **it is equally useful during daytime rides, touring and bikepacking**.
The project is a practical reference tool rather than a routing or navigation app. It is actively developed and already usable, but **data completeness and accuracy can vary** depending on region and source.

Live: <https://nightrides.cc/munchiesmaps/>

## User guide
How to use Munchies Maps – map and categories, night badges, GPX routes, offline use, sharing, rain radar,
3D view and settings – with screenshots: **[Read the user guide](docs/guide/README.md)**.

## Who it’s for
- Night riders and long-distance cyclists
- Brevet, randonneuring and ultra-distance riders
- Bikepacking and touring cyclists
- Anyone riding outside regular opening hours and looking for basic infrastructure

## What works today
- Night-friendly points of interest: food, fuel, water, toilets, shelters, vending, accommodation
- Filters for categories and night availability; the regions in view load automatically
- Option to include POIs with missing or unknown opening hours
- **Route tools:** GPX import (POIs near the route), GPX export of visible POIs
- Hide POIs and mark favorites along a route (`Restore hidden`, `Show favorites only`), hide the POIs near
  the first / last km of the route (menu entry `Hide POIs near start/end`, a dialog with `First km`,
  `Last km`; on loop and out-and-back routes the POIs you pass again later stay visible; kept when the
  radius is applied again)
- Save routes locally (IndexedDB) incl. an offline map tile snapshot (`Offline Map detail`)
- JSON session backup (route, radius, filters, hidden POIs, favorites, hidden first / last km) – export and re-import
- Shareable URLs with compact filter state (see [`URL_STATE.md`](URL_STATE.md))
- Rain mode (cloud button): radar overlay in Rainy's five intensity classes, POIs hidden, Rainy's direction arrow
  with +1 h … +4 h points (rain movement from radar; otherwise wind at ≈3 km or 10 m, so the arrow also shows
  without rain nearby); map zooms to the arrow
- Open any POI in Google Maps; shelters additionally in Mapy.com
- Installable PWA with offline support, dark mode, mobile-friendly interface
- Feedback form and support link in the drawer (`Feedback & Support`)

## Country coverage
33 countries are configured in [`fetch_data/config.yml`](fetch_data/config.yml), among them Germany, Austria,
Switzerland, Czechia, Poland, France, Italy, Spain, Portugal, the Benelux countries, Great Britain, Ireland,
Scandinavia, most of the Balkans and – as the first country outside Europe – Kyrgyzstan. Datasets are generated
automatically via GitHub Actions from OpenStreetMap; a plausibility check (see
[`fetch_data/README.md`](fetch_data/README.md#plausibility-check)) blocks data updates where a region came back empty
or POIs fall outside their country.

## Alpha status & feedback
Munchies Maps is currently in an **Alpha stage**. Features, data coverage and behavior may change at any time.
Feedback from real-world use is highly appreciated and helps improve data quality, usability and future features.

## A quick note on the data
All information comes from OpenStreetMap and other community-maintained sources.
Some details might be missing, outdated or simply wrong.
Please treat this map as a **helpful guide, not a guarantee** — especially at night.

## Data sources & license
Map data is © OpenStreetMap contributors and licensed under the **Open Database License (ODbL)**.
The accuracy, completeness and freshness of individual points of interest depend on local contributions and tagging practices.

---

## Development

### Repository layout

| Path | Purpose |
|---|---|
| `index.html` | The web app (markup; loads `js/boot.js` and the entry module `js/app/main.js`) |
| `css/app.css` | App styles |
| `js/app/` | The application as ES modules (map, data, POI layer, route, offline, UI, …), see [`docs/refactor/modules.md`](docs/refactor/modules.md) |
| `js/` | `boot.js` (theme before first paint, service worker registration) and helper scripts: `gpx-utils.js` (GPX parsing), `route-state.js` (POI ids, backup format), `offline-route-store.js` (IndexedDB), `consent.js` (analytics consent), `rain-radar.js` / `rain-motion.js` (radar overlay and motion arrow ported from Rainy) |
| `sw.js` | Service worker (offline app shell, GeoJSON + tile caching) |
| `resources/geojson/` | Generated POI datasets per country / region / category + `manifest.json` |
| `resources/icons/` | Category marker icons |
| `fetch_data/` | Python Overpass fetch pipeline (see [`fetch_data/README.md`](fetch_data/README.md)) |
| `scripts/` | Maintenance scripts, tests, SEO page generator |
| `map/` | Generated SEO landing pages (do not edit) |
| `legal/` | Imprint and privacy policy |
| `tests/e2e/` | Playwright smoke tests and compatibility tests (`compat.spec.mjs`: old links, backups, saved routes, settings) |
| `tests/regression/` | Differential regression suite (working tree vs. reference commit) |
| `ARCHITECTURE.md` | How the app is built: overview, data flow, contracts, checks |
| `types/` | Type declarations for the type check (`npm run typecheck`); not loaded by the browser |
| `docs/refactor/` | Architecture refactor plan, contract inventory, performance baseline |
| `vendor/` | Local copies of Leaflet, MarkerCluster, opening_hours.js, Font Awesome |
| `.github/workflows/` | Data fetch automation and CI (see [`.github/workflows/README.md`](.github/workflows/README.md)) |

### Tests

```bash
npm install
npm test          # unit / regression tests (Node)
npm run lint      # ESLint (config: eslint.config.mjs)
npm run typecheck # type check of js/app/ with JSDoc (tsconfig.json, declarations in types/)
npm run test:e2e  # Playwright smoke tests (GPX, favorites, saved routes, backup roundtrip)
                  # and compatibility tests against files and links of older versions
```

CI (`.github/workflows/ci.yml`) runs the unit tests, ESLint, the type check, the vendor check, the GeoJSON integrity check and the
Playwright smoke tests on every pull request and on `main`. Use `npm run serve` to run the app locally on
<http://localhost:4173/>.

```bash
npm run regression   # screenshots, DOM and stored state must match origin/main exactly
npm run perf         # start-up / panning / GPX import timings (add -- --ref origin/main to compare)
```

`npm run regression` is the safety net for the ongoing architecture refactor (see
[`docs/refactor/`](docs/refactor/README.md) and [`tests/regression/README.md`](tests/regression/README.md));
CI runs it on pull requests (`regression.yml`).

### Service worker cache version

`sw.js` contains a `BUILD_ID`, a content hash of the app shell (`index.html`, `js/`, `vendor/`, icons).
A new `BUILD_ID` makes browsers install the updated service worker and drop the old static cache. The same
value is stamped as `?v=<BUILD_ID>` onto all `css/` and `js/` references in `index.html`, so a new release
never runs with CSS/JS from the previous one. Icons get their own `?v=<ICON_VERSION>` (hash of `assets/icons/`)
in `index.html` and `manifest.webmanifest`, so a new logo is picked up immediately by browsers, Firefox' icon
cache and "Add to Home Screen" – existing home screen shortcuts still need to be removed and re-added.
The app modules (`js/app/*.js`) carry their own content hash instead: the script writes an import map with
`?v=<hash>` per module, one `modulepreload` link per module and the import map's CSP hash into `index.html`,
and the module list into the service worker's precache list (details: [docs/refactor/modules.md](docs/refactor/modules.md)).
After merges to `main`, the workflow `sw-build-id.yml` updates all of this automatically. Locally:

```bash
npm run bump-sw   # update BUILD_ID, versions, import map
npm run check-sw  # verify it is current
```

### SEO landing pages

Static, crawlable landing pages per category and country (e.g. `map/drinking-water/slovenia/`), an overview
page (`map/`) and `sitemap.xml` are generated from `resources/geojson/` – nothing is maintained by hand:

```bash
npm run generate-seo
```

Each page has a static H1, POI counts per region, the data date and a deep link that opens the filtered map
directly. After data updates on `main`, `seo-pages.yml` regenerates them automatically.
Submit `https://nightrides.cc/munchiesmaps/sitemap.xml` in Google Search Console (a `robots.txt` inside
`/munchiesmaps/` is ignored by crawlers; only the domain root counts).

### Privacy

Google Analytics is only loaded after consent (`js/consent.js`). Imprint and privacy policy live in `legal/`
– **fill in the placeholders in `legal/imprint.html` (and the hosting provider in `legal/privacy.html`)
before deploying.**

### Vendor files

```bash
npm install
npm run sync-vendor
npm run check-vendor
```

Commit the `vendor/` folder afterwards (including binary assets from npm packages).
Alternatively run **Actions → Sync vendor assets → Run workflow**.
Do not use placeholder files, CDN wrappers or synchronous XHR fallbacks for vendor libraries.

### PWA icons

PWA / home screen / favicon icons live in `assets/icons/` (incl. maskable icons for Android and an Apple touch icon for iOS).
