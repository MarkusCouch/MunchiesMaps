# Performance baseline (Phase 0)

Measured on `main` at `3ce36ec` with `npm run perf -- --runs 5` (median of 5 runs per scenario).
Machine: cloud container, 4 vCPUs, headless Chromium 158; tiles mocked, no service worker, fresh browser
context (empty HTTP cache) for every run.

**These absolute numbers only describe this machine.** To judge a change, always measure reference and
working tree in the same run: `npm run perf -- --ref origin/main` (runs are interleaved, the table shows
the difference in %).

## Scenarios

| Scenario | What happens |
|---|---|
| `start-berlin-z13` | Cold start of a shared view, Berlin, zoom 13, default filters (clusters) |
| `start-munich-z12` | Cold start, Munich, zoom 12, default filters |
| `start-munich-z12-badges` | Same view with night badges on (opening-hours evaluation) |
| `start-central-germany-z10` | Cold start, central Germany, zoom 10 – many regions and datasets |
| `pan-berlin-z13` | After start: 8 mouse drags; *Action → idle* = median per drag from mouse release until the map is idle (includes the app's 200 ms debounce) |
| `gpx-import` | After start: import `tests/e2e/fixtures/berlin-route.gpx`; *Action → idle* = Apply click until idle |

Metrics: *First marker* – first POI or cluster marker in the DOM, from navigation start. *Idle* – last DOM
change before 1 s without changes and without pending requests. *TBT* – total blocking time (sum of the parts
of long tasks above 50 ms); for `pan` and `gpx-import` only tasks during the action. *Data* – uncompressed
size of all responses from the local server. GitHub Pages serves GeoJSON gzip-compressed (≈ 90 % smaller on
the network), but the browser still has to parse the full size.

## Results

#### Desktop (CPU ×1, 1280×720)

| Scenario | First marker (ms) | Idle after start (ms) | Action → idle (ms) | TBT (ms) | Long tasks | JS heap (MB) | DOM nodes | Requests | Data (MB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| start-berlin-z13 | 602 | 629 | – | 158 | 2 | 28 | 4016 | 86 | 8.1 |
| start-munich-z12 ¹ | 506 | 589 | – | 114 | 2 | 33 | 3947 | 71 | 14.7 |
| start-munich-z12-badges ¹ | 636 | 898 | – | 453 | 2 | 34 | 3983 | 71 | 14.7 |
| start-central-germany-z10 | 791 | 791 | – | 156 | 2 | 61 | 4103 | 104 | 27.4 |
| pan-berlin-z13 | 590 | 626 | 912 | 322 | 8 | 28 | 4046 | 102 | 8.1 |
| gpx-import | 466 | 578 | 543 | 78 | 2 | 16 | 6590 | 86 | 8.1 |

#### Phone-like (CPU ×4 throttled, 390×664, touch)

| Scenario | First marker (ms) | Idle after start (ms) | Action → idle (ms) | TBT (ms) | Long tasks | JS heap (MB) | DOM nodes | Requests | Data (MB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| start-berlin-z13 | 1632 | 1632 | – | 521 | 7 | 23 | 3330 | 53 | 8.1 |
| start-munich-z12 ¹ | 2000 | 2000 | – | 745 | 9 | 30 | 3325 | 47 | 14.7 |
| start-munich-z12-badges ¹ | 2479 | 2479 | – | 1373 | 9 | 30 | 3325 | 47 | 14.7 |
| start-central-germany-z10 | 1768 | 1768 | – | 560 | 8 | 26 | 3328 | 59 | 10.2 |
| pan-berlin-z13 | 1708 | 1708 | 1171 | 1379 | 23 | 24 | 3342 | 65 | 8.1 |
| gpx-import | 1810 | 1810 | 2100 | 1015 | 13 | 15 | 6571 | 62 | 8.1 |

¹ Both Munich rows come from a separate run (5 runs each), so that the pair is directly comparable.

## Observations (targets for Phase 2)

- **Night badges are expensive.** The same Munich view with badges on blocks the main thread ≈ 340 ms longer
  on desktop and ≈ 630 ms longer on the phone profile; the first marker appears ≈ 0.5 s later on the phone.
  The opening hours of every visible POI are parsed again on every render (`getBadgeType()` →
  `new opening_hours()`, only the resulting icon is cached).
- **Panning is janky on phones:** 23 long tasks and 1.4 s blocking time across 8 drags, ≈ 1.2 s per drag until
  the map is idle. Every `moveend` clears all marker layers and adds every visible marker again.
- **Data volume:** 8–27 MB of GeoJSON per start view are downloaded and parsed on the main thread
  (pretty-printed JSON; minified, the same data has ≈ 40 % fewer bytes to parse).
- **GPX import** takes ≈ 0.5 s on desktop and ≈ 2.1 s on the phone profile, with 1 s blocking time.
- Spread between runs: first marker ± 15 %, TBT ± 10 % (Munich desktop up to ± 40 %) – differences below
  ~15 % need more runs (`--runs 9`) before drawing conclusions.
