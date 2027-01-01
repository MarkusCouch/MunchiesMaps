# Offline use

On a long ride you may have no network for hours. Save your route before you leave: Munchies Maps then
shows the route, its POIs and a map without a network.

```mermaid
flowchart TD
  A["Import GPX and choose categories"] --> B["Favorite ⭐ and hide POIs"]
  B --> C["Choose Offline map detail"]
  C --> D["Save Route"]
  D --> E["Test: airplane mode on, open the app"]
  E --> F["On the ride: the app loads the saved route by itself"]
```

## How offline use works

- After your first visit, the browser keeps a copy of the app itself, so it opens without a network.
- POIs and the map are only there for **the route you saved**. Other areas show no POIs without a network.
- You can save **one route** at a time. Saving a route replaces the one you saved before.
- The saved route stays in your browser on this device. It is not uploaded anywhere.

## Save a route for offline use

<img src="images/offline-saved-phone-dark.png" width="320" alt="Route tools in dark mode after saving: the note 'Saved 21 route tiles and 2 context tiles at route zoom 13', the status Available offline, a disabled button Saved, and the buttons Delete saved route, Export GPX (Route + visible POIs), Export Backup and Clear Route.">

1. [Import your route](routes.md#import-a-gpx-route) and tick every
   [category](map-and-categories.md#choose-categories) you may need on the ride.
2. Optional: [mark favorites](routes.md#mark-favorites) and [hide POIs](routes.md#hide-pois).
3. In **Route tools**, choose the **Offline map detail** (see [below](#choose-the-offline-map-detail)).
4. Tap **Save Route** and keep the app open until it is done.

While it saves, you see the progress, for example **Saving offline map tiles: 40%**, with the number of map
tiles saved. When it is done:

- a message like **Route saved with 21 route tiles and 2 context tiles.** appears,
- the button reads **Saved**, and the status above it **Available offline**.

What is saved: the route and its radius, the POIs near the route of the selected categories (with name,
opening hours and a few more details), your hidden POIs, favorites and
[start/end values](routes.md#hide-pois-near-the-start-and-end-of-a-route), and the map along the route.

Good to know:

- Save on Wi-Fi if you can: a high detail level on a long route means many map tiles.
- Your previously saved route is deleted only once the new one is stored. If there is not enough storage,
  you see **Not enough storage to save this route.** or **Not enough storage. Your saved route is kept –
  delete it to save this one.**
- Changed something after saving? See [Save your changes](routes.md#save-your-changes).
- Clearing your browser data (site data, cache) deletes the saved route.
- On iPhones, an app added to the home screen and Safari keep their data apart. Save the route in the one
  you will use on the ride.

## Choose the offline map detail

In **Route tools**, the list **Offline map detail** sets how detailed the saved map is. The app remembers
your choice.

| Option | Map along the route |
|---|---|
| **No map – route and POIs only** | No map, only the route and its POIs. Smallest and fastest |
| **Low – smaller offline map** | Zoom level 12 |
| **Medium – balanced** (default) | Zoom level 13 |
| **High – more detail** | Zoom level 14 |
| **Very high – maximum detail** | Zoom level 16, largest |

Every level with a map also saves a coarse map of the surroundings (zoom level 10) for orientation.

Good to know:

- Higher levels show more streets and paths, but take longer to save and need more storage.
- The saved map is limited to about 60 MB. On a long route at a high level, parts of the route may have no
  map: choose a lower level.
- Once the route is saved and unchanged, the list is hidden.

## Load your saved route

<img src="images/offline-load-saved-phone-dark.png" width="320" alt="Route tools in dark mode without a route on the map: the buttons Load saved route, Load Backup, Import new GPX and Delete saved route.">

With a network, the saved route does not open by itself. To bring it back:

1. In **Route tools**, tap **Load saved route**.

The route appears with your hidden POIs and favorites. With a network, the app shows the current POI data
for it.

## Use the app without a network

<img src="images/offline-mode-phone-dark.png" width="320" alt="Phone without a network: the label Offline mode active at the top right, the saved route with its POIs on the saved map, a dark grid beyond the saved map area, and the message Saved route loaded for offline use.">

1. Open Munchies Maps, for example from your home screen.
2. The label **Offline mode active** appears at the top right.
3. The saved route loads by itself, with the message **Saved route loaded for offline use.**

You see the saved map along the route and a dark grid beyond it, the route, and its POIs. Popups, favorites,
hiding POIs and [Save changes](routes.md#save-your-changes) work as usual. The crosshair button shows your
position from GPS.

Not available without a network: POIs of other areas, the [rain radar](rain-radar.md) (**Rain radar needs an
internet connection.**), the [3D view](3d-view.md) and the feedback form.

Good to know:

- Test it before the ride: switch on airplane mode and open the app.
- When the network comes back, the app keeps showing the saved route as it is. To see current data again,
  tap **Clear Route** in **Route tools** or reload the app.
- iPhone without a network: keep Wi-Fi and Bluetooth switched on and go outdoors, so GPS finds your
  position faster.

## Delete the saved route

In **Route tools**, tap **Delete saved route**. The message **Saved route removed.** appears. A route that
is on the map stays there until you tap **Clear Route**.

---

Previous: [Routes](routes.md) · Next: [Sharing](sharing.md) · [Back to the guide](README.md)
