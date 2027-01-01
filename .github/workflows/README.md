# Workflows

Automation for keeping GeoJSON data up to date.

- **`fetch_stale_matrix.yml` is the regular refresh**: every Monday 02:17 UTC it fetches a quarter of the files
  again and opens one pull request ([below](#stale-matrix-workflow-fetch_stale_matrixyml)).
- `fetch_overpass.yml` runs the fetch script in one job for selected countries, regions or categories (manual only;
  its former monthly schedule never finished within the 6-hour job limit and was removed).
- `fetch_matrix.yml` runs the same fetch script as a country-level matrix job (`fail-fast: false`, at most 3 countries
  at a time) and uploads per-country failure/result artifacts.
- `docs-screenshots.yml` makes the user guide screenshots again with the real map and opens a pull request
  (manual only, [below](#user-guide-screenshots-docs-screenshotsyml)).
- Manual runs: **Actions → (workflow) → Run workflow**.

All fetch workflows set `PYTHONUNBUFFERED=1` (log lines carry their real time), have `timeout-minutes` on their
jobs, and only the job that opens the pull request (or commits) gets `contents: write` / `pull-requests: write`
(plus `actions: write` to start CI, see below). `peter-evans/create-pull-request` is pinned by commit SHA (v6.1.0).

Time budgets: the fetch scripts get `--time-budget-minutes` well below the job's `timeout-minutes` and start no
Overpass request that could still run after the budget (one request can take up to 232 s), so a job ends with
its results uploaded instead of being killed: `fetch_overpass.yml` and `fetch_matrix.yml` 270 of 330 minutes,
`fetch_matrix.yml` retries 150 of 180, `fetch_missing_matrix.yml` 270 of 330, the stale refresh below.

## What a data pull request shows

Before every data PR or commit, `scripts/compare_geojson_counts.py` compares the POI count of each changed file with
`main` (`HEAD` of the checkout). The PR body contains the run parameters and this report:

- number of changed files and POIs before → after,
- a table of suspicious files: **dropped to 0**, **removed**, **invalid** (the fetcher never writes an empty result
  over a file with POIs, so they mean a bug: such files are reset to `main` and listed as "left out of this update",
  the other files go ahead), and **at least 50 POIs with more than 30 % lost** (listed for the reviewer, but kept:
  retagging in OpenStreetMap can be real).

The same report goes to the job summary, with a warning per left-out file. In `fetch_matrix.yml` each country job
also checks its own files first: a country with such a file is left out of the combined PR, like a country that
fails the plausibility check. The combined PR is opened even if the retry job failed or ran out of time (with the
files fetched so far; the PR body names the retry result).

**CI on data PRs:** a pull request opened with `GITHUB_TOKEN` does not start any workflow. The PR jobs therefore
start `ci.yml` on the PR branch with `gh workflow run ci.yml --ref <branch>` (a `workflow_dispatch`, which
`GITHUB_TOKEN` may trigger) whenever create-pull-request created or updated the PR; its checks show on the PR's
commit. If that step fails, start it by hand: **Actions → CI → Run workflow**, branch = the PR branch.

After a data PR is merged, `seo-pages.yml` regenerates `map/` and `sitemap.xml` (push to `main` touching
`resources/geojson/**`). A `direct_commit` from `fetch_overpass.yml` is pushed with `GITHUB_TOKEN` and therefore does
not start other workflows: run **Regenerate SEO landing pages** by hand afterwards.

## Manual run inputs

`fetch_overpass.yml` supports optional `workflow_dispatch` inputs:

- `countries`: comma-separated country ids, e.g. `czechia`
- `regions`: comma-separated region ids, e.g. `cz-praha,cz-jihomoravsky`
- `categories`: comma-separated categories, e.g. `fuel,supermarkets`
- `commit_mode`: `pull_request` (default) or `direct_commit`

If an input is left empty, the fetch script runs without that filter.

## Matrix workflow (`fetch_matrix.yml`)

`fetch_matrix.yml` supports optional `workflow_dispatch` inputs:

- `countries`: comma-separated country ids (empty = all configured countries)
- `layers`: comma-separated layers (empty = all configured layers)
- `regions`: comma-separated region ids/slugs (empty = all regions per country)
- `dry_run`: `true`/`false` (skip data writes + PR creation when `true`)

Country IDs are validated against `fetch_data/config.yml` and unknown IDs now fail fast with a clear error.
Current short IDs that are still in use are: `al`, `gr`, `me`, `tr`, `kg`.

Supported aliases for manual `countries` input:
- `de`, `deutschland` → `germany`
- `albania` → `al`
- `greece` → `gr`
- `montenegro` → `me`
- `turkey` → `tr`
- `kyrgyzstan` → `kg`

Each matrix job writes and uploads:

- `artifacts/fetch_failures_<country>.json` and `.csv`
- `artifacts/fetch_results_<country>.json`
- `artifacts/fetch_summary_<country>.md`
- `artifacts/fetch-failures/fetch-failures-<country>.jsonl` (machine-readable failed tasks)

After all country jobs finish, `fetch_matrix.yml` runs a recovery step that:

- downloads all failure JSONL artifacts,
- deduplicates failed tasks (`country + region_key + category`),
- retries them conservatively (`max_workers=1` with pauses), and
- fails the workflow only if failures remain in `artifacts/fetch-failures-after-retry.jsonl`.

Example manual run for only `fast_food` in `gb,pl,tr`:

- `countries`: `gb,pl,tr`
- `layers`: `fast_food`
- `regions`: *(empty)*
- `dry_run`: `false`

## Common manual examples

- **Nur Tschechien**
  - `countries`: `czechia`
  - `regions`: *(empty)*
  - `categories`: *(empty)*
  - `commit_mode`: `pull_request`

- **Nur Prag testen**
  - `countries`: *(empty)*
  - `regions`: `cz-praha`
  - `categories`: *(empty)*
  - `commit_mode`: `pull_request`

- **Nur Tschechien + fuel/supermarkets**
  - `countries`: `czechia`
  - `regions`: *(empty)*
  - `categories`: `fuel,supermarkets`
  - `commit_mode`: `pull_request`

## Writeback behavior (`commit_mode`)

- `pull_request` (default): creates/updates a PR with `resources/geojson` changes.
- `direct_commit`: commits and pushes `resources/geojson` changes directly to the current branch.
- In both modes, writeback only happens when `resources/geojson` actually changed.

## Stale matrix workflow (`fetch_stale_matrix.yml`)

Refreshes stale GeoJSON files based on the **last git commit date per file** (one `git log` over
`resources/geojson`, full history: the `prepare` job checks out with `fetch-depth: 0`, and
`scripts/check_stale_json.py` refuses a shallow clone), not `check_date`.

### Weekly rolling refresh (schedule)

Every Monday at 02:17 UTC, with these values:

| Setting | Value | Why |
|---|---|---|
| rotation | 4 groups, this week's group only | Each file belongs to one of 4 fixed groups (hash of its path); week n takes group n mod 4. Every file comes up once every 4 weeks. Without it, files whose content did not change keep their old commit date and would be the "oldest" again every week. |
| `days` | 21 | Skips files refreshed in the last 3 weeks (e.g. by a manual run). Not 28: a file refreshed four weeks ago is only 27.x days old at the next turn of its group and would be skipped. |
| `max_targets` | 1400 | A group has about 1,250 files (1,219–1,296 with today's 5,010 files); the cap leaves room for missing or broken files, which always come first. |
| `exclude_empty` | true | The ~258 valid empty files are refreshed by age like the others (once every 4 weeks), not on every run with 2–4 fallback queries each. |
| `retry_attempts` / `recovery_rounds` | 2 / 1 | Endpoint failover already happens inside each attempt. |
| `max-parallel` | 3 | At most three countries query Overpass at the same time. |
| time budget | 240 min per country job (`timeout-minutes: 300`), recovery 85 min (150) | No attempt starts without room for one worst-case request, and each per-file process gets the rest of the budget; files left over stay stale for next week, and what was fetched is still uploaded. |

Estimate behind the numbers: 30–60 s per file with working endpoints (Kyrgyzstan, 10 country-wide files: at most
29 s each in the manual `fetch_matrix.yml` run of 19 November 2026, after a 16-minute smoke test; December's
scheduled run: about 57 s per successful request once the time lost on the dead first endpoint is taken out).
The biggest weekly share is Turkey with about 210 files: 1.8–3.5 h, under the 4-hour budget. All countries
together: about 1,250 files × 45 s ≈ 16 h of fetching, about 5–6 h with three countries in parallel. That is
roughly 1,300–1,500 Overpass requests per week, at most three at a time.

Runs never overlap (`concurrency: fetch-stale-matrix`, a second run waits). Weekly runs write to the branch
`data/stale-refresh`. create-pull-request rebuilds that branch from `main`, so a new run would replace an
unmerged week: **while a PR from `data/stale-refresh` is open, the weekly run is skipped** (notice in the job
summary). Merge the weekly PR within the week; a skipped week's group comes again four weeks later, or run it by
hand. The `create-pr` job resets files with a blocking count finding to `main`, then regenerates `manifest.json`
(region bounding boxes follow the refreshed POIs), runs the integrity and plausibility checks, opens the PR and
starts CI on it.

### Manual run

**Actions → Fetch Stale GeoJSON (Matrix) → Run workflow.** Inputs:
- `country` (optional)
- `category` (optional)
- `days` (`-1` for full refresh, otherwise positive integer; default 21)
- `retry_attempts` (per-target retries)
- `recovery_rounds` (`0` disables recovery)
- `max_targets` (optional limit; problem files first, then the oldest files)
- `rotation_slots` (`4` = the weekly selection of the current week, `0` = off, default)
- `exclude_empty` (default off: valid empty files are refetched on every run, as before)
- `replace_open_pr` (default off: the run opens its own PR on `data/stale-refresh-<run>`; on: it writes to
  `data/stale-refresh` and replaces an open weekly PR)

Behavior:
- Build stale targets with `scripts/check_stale_json.py` (selection printed in the job summary).
- Split targets into country matrix with `scripts/split_stale_targets.py`.
- Fetch runs in parallel per country (at most 3) via `fetch_data/fetch_stale_overpass.py` and uploads artifacts only.
  The per-file processes share one endpoint state file, so a dead endpoint is skipped after 2 failures for the
  whole job.
- Optional sequential recovery rounds re-fetch only still-failed targets (not the empty results that kept their
  file, and not targets left over by the time budget).
- Final `create-pr` job merges all fetched artifacts and creates **one single PR** (or no PR if nothing changed).

Examples:
- Same selection as this week's scheduled run: `days=21`, `max_targets=1400`, `rotation_slots=4`, `exclude_empty=true`
  (add `replace_open_pr=true` to put it into the weekly PR instead of a separate one)
- Refresh files older than 30 days: `days=30`
- Full refresh all expected files: `days=-1`
- Only Germany: `country=germany`
- Only fast food: `category=fast_food`
- Two recovery rounds: `recovery_rounds=2`
- Test run: `max_targets=20`

## Regression vs. base (`regression.yml`)

Runs on pull requests that touch more than data, SEO pages or Markdown. It renders the PR's base commit and
the PR with the same data in the same browser and fails on any difference in screenshots, DOM outline or
stored state (`npm run regression`, see [`tests/regression/README.md`](../../tests/regression/README.md)).
The HTML diff report is uploaded as the `regression-report` artifact. For a deliberate visual or behavioural
change, add the label `intended-ui-change`: the job still reports the differences but does not fail.

## User guide screenshots (`docs-screenshots.yml`)

Manual only (**Actions → Docs screenshots → Run workflow**), never on push or pull requests: each run loads a few
hundred map tiles from OpenStreetMap and CARTO (tile usage policy). The first job installs Chromium, the emoji
font and ImageMagick and runs `npm run docs:screenshots -- --tiles real` with a read-only token; it fails, and
nothing is proposed, if any screenshot could not be made. The second job (the only one with `contents: write`,
`pull-requests: write` and `actions: write`) replaces the PNGs directly in `docs/guide/images/` with the new
ones, opens a pull request from `docs/screenshots-<run id>-<attempt>` and starts `ci.yml` on it like the data
workflows. The diagrams (`docs/guide/images/diagrams/`) are not touched; they come from `npm run docs:diagrams`.
