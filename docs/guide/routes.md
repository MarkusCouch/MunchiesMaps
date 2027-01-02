# Routes

Import the GPX file of your ride (a route file, for example from Komoot, Strava, Ride with GPS or Garmin
Connect) and the map shows only the POIs near it.

## Import a GPX route

<img src="images/routes-import-phone-light.png" width="300" alt="Route tools with the import form: GPX file berlin-route.gpx, Radius (km) 0.3 and the Apply button.">

1. Open the menu (sliders button) and tap **Route tools**.
2. Tap **Import GPX** (or **Import new GPX**).
3. Under **GPX file**, choose your file.
4. Under **Radius (km)**, set how far from the route a POI may be (default 0.3).
5. Tap **Apply**.

![The route as a red line with POI markers along it, next to the buttons, now including the crossed-out eye.](images/routes-route-desktop-light.png)

You see the route as a red line with kilometre markers and only the POIs along it. A new button with a
crossed-out eye appears at the bottom right.

Warning: tapping **Apply** again, for example with a new radius, removes your hidden POIs and favorites. Set
the radius first.

## Mark favorites

<img src="images/routes-popup-phone-light.png" width="300" alt="Popup of a supermarket on the route: a filled orange star, the category, a Hide button, the name and its details.">

Tap a POI on the route, then the star in the popup. Favorites get a small star on their marker. To see only
them: crossed-out eye button → **Show favorites only**.

## Hide POIs

<img src="images/routes-hide-menu-phone-light.png" width="190" alt="The hide menu: Restore hidden, Show hidden, Show favorites only, Hide multiple, Hide POIs near start/end, Save changes.">

1. Tap the crossed-out eye button. The hide menu opens at the top right.
2. Tap a POI, then **Hide** in the popup.

| Button | What it does |
|---|---|
| **Restore hidden** | Brings back all hidden POIs (asks first) |
| **Show hidden** | Shows hidden POIs greyed out; their popup has **Restore** |
| **Show favorites only** | Shows only your favorites |
| **Hide multiple** | Hides a POI with one tap on its marker |
| **Hide POIs near start/end** | See [the next section](#hide-pois-near-the-start-and-end-of-a-route) |
| **Save changes** | Saves hidden POIs, favorites and start/end values with your saved route |

Tap the eye button again to close the menu.

## Hide POIs near the start and end of a route

Useful when you start and finish in a town where you need no stops.

<img src="images/routes-trim-dialog-phone-light.png" width="300" alt="The dialog Hide POIs near start/end with First km 1.5, Last km 1, and the buttons Cancel and Apply.">

1. In the hide menu, tap **Hide POIs near start/end**.
2. Enter the kilometres under **First km** and **Last km**.
3. Tap **Apply**.

A message tells you how many POIs are hidden, and the eye button gets a small dot. To undo it, set both
values to 0.

Good to know: POIs you pass again later on the route stay visible, and favorites always stay.

## Save your changes

- Route not saved yet: tap **Save Route** in **Route tools** ([Offline use](offline.md#save-a-route-for-offline-use)).
- Route already saved: after hiding POIs, marking favorites or changing start/end values, tap
  **Save changes** in the hide menu, or **Update saved route** in **Route tools**. This also works
  offline; the offline map is kept ([Offline use](offline.md#use-the-app-without-a-network)).

## Export the route with its POIs as GPX

To see the stops on your bike computer:

1. Zoom so that the whole route is on the screen: only the POIs you see are exported.
2. In **Route tools**, tap **Export GPX (Route + visible POIs)**.

You get `munchiesmaps_route_with_pois.gpx` with your route and one waypoint per POI.

## Back up a route

A backup file keeps the route with its hidden POIs and favorites, for example to move it to another device
or to keep several routes.

- Save: **Route tools** → **Export Backup**.
- Load: remove the route from the map, then **Route tools** → **Load Backup**.

## Remove the route from the map

**Route tools** → **Clear Route**. Your saved route stays; bring it back with **Load saved route**.

---

Previous: [Night badges](night-badges.md) · Next: [Offline use](offline.md) · [Back to the guide](README.md)
