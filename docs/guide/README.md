# Munchies Maps user guide

Munchies Maps is a map of night-friendly stops for long rides: food, fuel, water, toilets, shelters,
vending machines and places to sleep. In this guide these places are called POIs (points of interest). The
map shows which of them are open around the clock or late at night, and which lie along your route. You can
save a route with its stops and a map for use without a network.

It is a reference map, not a navigation app: it does not plan routes or give directions.

Open the app: <https://nightrides.cc/munchiesmaps/>. It runs in the browser on phones, tablets and
computers. You need no account.

## Who this guide is for

- Night riders and long-distance cyclists
- Brevet, randonneuring and ultra-distance riders
- Bikepacking and touring cyclists
- Anyone riding outside normal opening hours who needs food, water or a toilet

You need no technical knowledge. Each page covers one topic and gives short steps.

## Contents

| Page | What you learn |
|---|---|
| [Getting started](getting-started.md) | First visit, the buttons on the screen, your location, installing the app |
| [Map and categories](map-and-categories.md) | Moving around, choosing categories, clusters, POI details, opening hours |
| [Night badges](night-badges.md) | What **24h** and 🌙 mean, how the app decides, showing only places open at night |
| [Routes](routes.md) | Importing a GPX route, the radius, favorites, hiding POIs (also near the start and end), GPX export, backups |
| [Offline use](offline.md) | Saving a route with an offline map, loading it, riding without a network |
| [Sharing](sharing.md) | Sharing a link to the map, sharing a route |
| [Rain radar](rain-radar.md) | The radar, the legend and the arrow that shows where the rain is moving |
| [3D view](3d-view.md) | The tilted map with terrain (computers only) |
| [Settings](settings.md) | Dark mode, clustering, minimum zoom level, reset, privacy settings |
| [FAQ and troubleshooting](faq.md) | No POIs visible, data freshness, covered countries, privacy, feedback |

## Plan a ride in five steps

A GPX file is a route file. You can download one from route planners and ride apps such as Komoot,
Strava, Ride with GPS or Garmin Connect.

```mermaid
flowchart TD
  accTitle: Plan a ride in five steps
  accDescr: Import your GPX route, check which stops along it are open at night, mark favorites and hide the POIs you will not use, save the route with an offline map, then ride: the app opens the saved route without a network.
  A["1 Import your GPX route"] --> B["2 Check which stops are open at night"]
  B --> C["3 Mark favorites ⭐ and hide POIs you will not use"]
  C --> D["4 Save Route with an offline map"]
  D --> E["5 Ride: the app opens the saved route without a network"]
```

1. [Import your GPX route](routes.md#import-a-gpx-route). The map shows only the POIs near the route.
2. Turn on the [night badges](night-badges.md) to check which stops are open at night.
3. [Mark favorites](routes.md#mark-favorites) and [hide the POIs you will not use](routes.md#hide-pois),
   for example [the ones near the start and end](routes.md#hide-pois-near-the-start-and-end-of-a-route).
4. [Save the route with an offline map](offline.md#save-a-route-for-offline-use).
5. On the ride, open the app. [Without a network it loads the saved route by itself](offline.md#use-the-app-without-a-network).

## Good to know

- Munchies Maps is in an early (alpha) stage. Features and data coverage can change.
- All POIs come from OpenStreetMap. Details can be missing, outdated or wrong. Treat the map as a helpful
  guide, not a guarantee, especially at night. See [data freshness](faq.md#how-fresh-is-the-data).
- Most of Europe and Kyrgyzstan are covered. See [which countries are covered](faq.md#which-countries-are-covered).

## For contributors

### About the screenshots

The screenshots are made by a script from the running app, so they can be made again after every change
to the app: run `npm run docs:screenshots` (script: [`scripts/docs-screenshots.mjs`](../../scripts/docs-screenshots.mjs)).
It uses the test route through Berlin, a fixed time (a Friday, 22:30) and a fixed location in central
Berlin. The rain radar in the screenshots is made-up test data, not real weather.

In the environment where this version was made, map tiles cannot be loaded, so the map background is
plain and the 3D view has no screenshot yet. A GitHub workflow that runs the script with the real map
(`npm run docs:screenshots -- --tiles real`) is planned; it does not exist yet.
