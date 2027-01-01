# Munchies Maps user guide

Munchies Maps shows night-friendly stops for long rides: food, fuel, water, toilets, shelters, vending
machines and places to sleep. In this guide they are called POIs (points of interest). It is a map to look
things up, not a navigation app.

Open the app: <https://nightrides.cc/munchiesmaps/> – in the browser on your phone or computer, no account
needed.

## Contents

| Page | What you learn |
|---|---|
| [Getting started](getting-started.md) | First visit, the buttons, your location |
| [Map and categories](map-and-categories.md) | Choosing categories, POI details, opening hours |
| [Night badges](night-badges.md) | What **24h** and 🌙 mean |
| [Routes](routes.md) | Importing a GPX route, favorites, hiding POIs, export, backup |
| [Offline use](offline.md) | Saving a route and riding without a network |
| [Sharing](sharing.md) | Sharing a link or a route |
| [Rain radar](rain-radar.md) | Where it rains and where the rain is going |
| [3D view](3d-view.md) | The tilted map with terrain (computers only) |
| [Settings](settings.md) | Dark mode, clustering, minimum zoom, reset |
| [FAQ](faq.md) | Short answers to common questions |

## Plan a ride in five steps

A GPX file is a route file, for example from Komoot, Strava, Ride with GPS or Garmin Connect.

<img src="images/diagrams/plan-a-ride.svg" width="290" alt="Five steps: import your GPX route, check which stops are open at night, mark favorites and hide the rest, save the route for offline use, ride.">

1. [Import your GPX route](routes.md#import-a-gpx-route).
2. Turn on the [night badges](night-badges.md) to see which stops are open at night.
3. [Mark favorites](routes.md#mark-favorites) and [hide the POIs you do not need](routes.md#hide-pois).
4. [Save the route for offline use](offline.md#save-a-route-for-offline-use).
5. Ride: [without a network the app opens the saved route](offline.md#use-the-app-without-a-network).

Good to know: all POIs come from OpenStreetMap and can be missing or out of date. Check important stops
before you rely on them, especially at night.

## For contributors

- Screenshots: `npm run docs:screenshots` ([`scripts/docs-screenshots.mjs`](../../scripts/docs-screenshots.mjs))
  makes them from the running app with the Berlin test route, a fixed time and location. Where map tiles
  cannot be loaded, the map background stays plain. The workflow **Docs screenshots**
  ([`docs-screenshots.yml`](../../.github/workflows/docs-screenshots.yml), run by hand under **Actions**) makes
  them with the real map and opens a pull request.
- Diagrams: edit the sources in [`diagrams/`](diagrams/) and run `npm run docs:diagrams`
  ([`scripts/docs-diagrams.mjs`](../../scripts/docs-diagrams.mjs)); it writes the hand-drawn SVGs to
  `images/diagrams/`.
