# Overpass data fetch

Automation scripts for pulling OpenStreetMap data and exporting it as GeoJSON for the map runtime.

- `fetch_overpass.py` runs the Overpass queries defined in `overpass_templates.py` and writes results into `../resources/geojson/` following `config.yml`.
- Install dependencies with `pip install -r requirements.txt` and execute `python fetch_overpass.py` when regenerating data.
- The data is refreshed by the weekly rolling refresh in `.github/workflows/fetch_stale_matrix.yml`; `fetch_overpass.yml`
  and `fetch_matrix.yml` fetch selected countries, regions or categories on demand (see
  [.github/workflows/README.md](../.github/workflows/README.md)).
- Unit tests (no network): `python -m unittest discover -s fetch_data/tests -v` (also run in CI).
- The scripts are for preprocessing only and are not part of the client-side application.

## Regions config (minimal multi-country step)

- `config.yml` now uses `regions:` instead of a flat `states:` list.
- Optional: `countries:` can define country-level region matching defaults (`iso3166_1`, `region_admin_level`, optional `region_boundary`, `region_match_key`) and nested `regions` (`id` or `code`, `label`, `match_value` or `iso3166_2`).
- `region_identifier_strategy: iso3166-2` switches region lookup to `["ISO3166-2"="..."]` (used by Slovenia/Italy-style robust code-based matching).
- Each region entry contains explicit metadata: `id`, `label`, `path`, `country`, `country_label`, `area_name`, `admin_level`.
- Output folders are now taken from `path` (for example `resources/geojson/germany/berlin/`), not implicitly from the human-readable label.
- Legacy `states:` is still supported by the script for transition safety, but new config should use `regions:`.
- Naming fields are now split by purpose:
  - `label` / `country_label`: UI text only.
  - `area_name` / `country_area_name`: readable defaults.
  - `query_name` / `country_query_name`: technical Overpass exact-match names.
  - `query_name_regex` / `country_query_name_regex`: optional regex fallbacks.
- Overpass query resolution is now the same engine for all countries:
  - first `country+region` (if country query scope is configured), then direct region fallback,
  - each with exact match first and optional regex fallback second.
- Phase-1 migration note: DE/AT/CH/CZ regions now support `iso3166_2` directly in `regions:` and prefer ISO-based relation matching (`["ISO3166-2"~"..."]`) inside country scope; existing name/regex fallback remains active for non-migrated regions and countries.
- Region relation selector defaults remain backward compatible:
  - `region_match_key` defaults to `name`
  - `region_boundary` is optional (unset means no boundary filter)

## CLI filters

You can optionally limit a run:

- `--regions` comma-separated region IDs
- `--layers` comma-separated layers/categories
- `--categories` legacy alias for `--layers`
- `--countries` comma-separated country IDs
- `--dry-run` execute fetches without writing GeoJSON/manifest files
- `--verbose-query` prints the full Overpass query before each request
- `--allow-empty-overwrite` let an empty result replace a file that has POIs (see "No silent data loss" below)
- `--endpoint-state <file>` keep endpoint health in a JSON file shared by several processes (default
  `$OVERPASS_ENDPOINT_STATE`; used by `fetch_stale_overpass.py` and `scripts/retry_failed_fetches.py`)
- `--time-budget-minutes <n>` finish within n minutes: no request starts that could still run after that (one
  request can take up to connect 20 s + read timeout 210 s + jitter, 232 s); tasks left over are reported as not started

Examples:

- `python fetch_overpass.py --regions de-berlin,cz-praha --layers fast_food`
- `python fetch_overpass.py --countries czechia`
- `python fetch_overpass.py --countries austria`
- `python fetch_overpass.py --countries croatia`
- `python fetch_overpass.py --countries italy`
- `python fetch_overpass.py --regions cz-praha --layers fuel --verbose-query`
- `python fetch_overpass.py --countries croatia --layers fuel --verbose-query`
- `python fetch_overpass.py --regions it-25 --layers fuel --verbose-query`
- `python fetch_overpass.py --countries france --layers fuel --verbose-query`
- `python fetch_overpass.py --countries denmark --layers fuel --verbose-query`

The script writes run artifacts to `artifacts/`:

- `fetch_failures.json` / `fetch_failures.csv`: structured non-updated region/layer entries
- `fetch_results.json`: successful updates with feature counts and output files
- `fetch_summary.md`: compact summary for GitHub Actions job summaries

Exit codes: `0` at least one file fetched (failures are listed, best effort), `1` nothing fetched, `3` the only
failures were empty results that kept the existing file.

## Endpoints and timeouts

`config.yml` lists several Overpass endpoints; each request tries them in order until one answers.

- **Read timeout** = the query's `[timeout:N]` (`overpass.timeout`, 180 s) + 30 s, so the client does not give up
  on a query the server is still running (and start it again on the next server). The smoke test uses
  `[timeout:25]` and 55 s.
- **Demotion:** an endpoint that fails 2 requests in a row (timeout, connection error, HTTP 5xx/406, non-JSON
  answer) is not used again for the rest of the run while another endpoint is available. If all endpoints are
  demoted, all get a fresh start. A 400 (query error) does not count against the endpoint. With
  `--endpoint-state` the demotions carry over between the per-file processes of the stale refresh.
- **HTTP 429:** the endpoint is busy, not broken: it only pauses for `Retry-After` seconds (default 60, at most
  300) and does not count towards demotion. Other endpoints are tried first; the paused one is only used again
  once its wait is over.
- **Runtime errors:** Overpass can answer HTTP 200 with a `remark` like `runtime error: Query timed out` or
  `... out of memory` and incomplete elements. Such an answer is a failure (status `runtime_error`), never written,
  and the query is tried on at most 2 endpoints (it is usually too big, not the server's fault). Other remarks are
  only logged.

Before this, a dead first endpoint cost 90 s per request: in the scheduled run of December 2026 that were
145 read timeouts, about 3.6 of the 6 hours.

## No silent data loss

- An empty result (no POIs after all query attempts) only replaces a file that is missing, invalid or already
  empty. A file with POIs is kept; the task is reported as failed with status `empty_result_guard`, it is not
  retried (`fetch_stale_overpass.py`, `scripts/retry_failed_fetches.py`), and it does not fail the retry step. If
  a region really lost all POIs of a category, refresh it on purpose:
  `python fetch_data/fetch_overpass.py --regions <id> --layers <category> --allow-empty-overwrite`.
- `scripts/compare_geojson_counts.py` compares the POI count of every changed file with `HEAD` before a data PR or
  commit (see `.github/workflows/README.md`). A file that **dropped to 0**, was **removed** or is **invalid** is
  reset to `HEAD` and listed, and the other files go ahead (`--revert-severe`, used by the PR jobs);
  `--fail-on-severe` fails instead (used per country in `fetch_matrix.yml`, which then leaves that country out).
  A file with **at least 50 POIs that lost more than 30 %** is listed in the PR body for the reviewer but stays in
  (retagging in OpenStreetMap can be real). Thresholds: `--min-base` and `--max-loss`.

## Adding a country without regions

Small or data-sparse countries (Luxembourg, Kosovo, Montenegro, Kyrgyzstan) are fetched as one area selected by
the ISO 3166-1 code. No region names or admin levels have to be looked up or verified:

```yaml
  kg:
    label: Kyrgyzstan
    iso3166_1: KG          # always quote codes YAML reads as booleans, e.g. "NO"
    country_admin_level: 2
    country_scope_strategy: area-iso
    path: kyrgyzstan
    id: kg
    region: kg
    regions: []
```

Then add the country's bounding box (see below), add the key to `COUNTRY_META` in
`scripts/generate-seo-pages.mjs` and start the fetch workflow with `countries: kg`. The app needs no change: it
reads the regions from the manifest. Large countries whose Overpass response would be too big need ISO 3166-2 regions
(`region_identifier_strategy: iso3166-2`).

## Plausibility check

`scripts/check_geojson_plausibility.py` runs offline in CI and in every fetch workflow before a data PR or commit
is created. For each configured country it fails when

- `iso3166_1` is not a two-letter code,
- the country has no bounding box in `fetch_data/country_bboxes.json`,
- a fetched region has no POIs in any category (boundary matched an empty or wrong area),
- a POI lies outside the country bounding box plus 0.1° (query matched an area in another country).

Regions that have not been fetched yet are only reported. In `fetch_matrix.yml` a failing country is left out of the
combined PR (its job turns red); the other countries are still updated.

```bash
python scripts/check_geojson_plausibility.py                  # all countries
python scripts/check_geojson_plausibility.py --countries kg   # selected countries
python scripts/check_geojson_plausibility.py --fetch-missing-bboxes   # add bboxes of new countries via Overpass
```

The bounding boxes come from Natural Earth (1:50m, incl. islands and overseas parts, widened for a few small islands
missing at that scale); `--fetch-missing-bboxes` adds new countries from the OSM country relation.

## Administrative boundary resolution

- Region lookups are now built via administrative **relations** and converted to queryable areas through `map_to_area`.
- Query prefix pattern:
  - `rel["boundary"="administrative"]["admin_level"="2"]["ISO3166-1"="..."]->.countryRel;`
  - `.countryRel map_to_area->.country;`
  - `area["ISO3166-1"="DK"]["admin_level"="2"]->.country;` (country-specific ISO area strategy, where configured)
  - `relation(area.country)["admin_level"="..."][optional boundary][match_key="match_value"]->.regionRel;`
  - `.regionRel map_to_area->.searchArea;`
- Category templates continue to run unchanged against `(area.searchArea)`.

- For new countries/regions, verify `admin_level` empirically with Overpass tests before adding/updating entries.
- In this project, Czech regions, Austrian regions, Croatian counties, Italian regions, French regions and Danish regions are queried with `admin_level=4`.


## Accommodation Audit & Recovery

- Audit only the `accommodation` layer across all configured regions:
  - `python artifacts/archived-scripts/audit_accommodation.py` (archiviert, nicht mehr Teil aktiver Workflows)
- Write report to custom path (or disable by passing empty):
  - `python artifacts/archived-scripts/audit_accommodation.py --json-report artifacts/accommodation_audit.json` (archiviert)
- Refetch only missing/empty/invalid files for one layer:
  - `python fetch_data/fetch_overpass.py --layers accommodation --only-missing-or-invalid`
- Country-scoped recovery example:
  - `python fetch_data/fetch_overpass.py --countries germany,austria,switzerland,czechia,italy,france,belgium,tr --layers accommodation --only-missing-or-invalid`

Notes:
- Empty `0-byte` or whitespace-only files are treated as invalid and flagged by the audit/check scripts.
- A successful Overpass response with no elements writes a valid empty GeoJSON FeatureCollection (`{"type":"FeatureCollection","features":[]}`) only if the existing file is missing, invalid or empty too (see "No silent data loss").
- Overpass/request/parse failures do **not** write output and therefore do not overwrite an existing valid file.

## Missing vs. Empty vs. Valid Empty GeoJSON

- `missing_file`: erwartete `.geojson` existiert nicht.
- `empty_file`: Datei ist 0 Byte oder nur Whitespace.
- `invalid_json`: Inhalt ist kein parsebares JSON.
- `invalid_feature_collection`: JSON ist keine gültige GeoJSON `FeatureCollection` mit `features`-Liste.
- `empty_feature_collection`: gültig und absichtlich leer (`{"type":"FeatureCollection","features":[]}`).

`check_missing_json.py` meldet standardmäßig nur echte Probleme (`missing_file`, `empty_file`, `invalid_json`, `invalid_feature_collection`).
Optional können auch `empty_feature_collection`-Dateien einbezogen werden:

- `python scripts/check_missing_json.py --output-format json --include-empty-feature-collections`

## Accommodation gezielt nachfetchen

- Nur Germany:
  - `python fetch_data/fetch_missing_overpass.py --countries germany`
- Nur Accommodation (direkt über den Hauptfetcher):
  - `python fetch_data/fetch_overpass.py --countries germany --layers accommodation --only-missing-or-invalid`

## Matrix-Recovery-Fetch

- `.github/workflows/fetch_missing_matrix.yml` baut die Matrix aus `problem_by_country` des JSON-Reports.
- Damit werden Länder mit fehlenden **und** defekten Dateien aufgenommen.
- Pro Matrix-Land wird `fetch_missing_overpass.py --countries <land>` ausgeführt, sodass problematische Kombinationen erneut gefetcht werden.
