# Routes

Import the GPX file of your ride and Munchies Maps shows only the POIs (points of interest: fuel, food,
water, toilets, shelters and more) near it. A GPX file is a route file; you can download one from route
planners and ride apps such as Komoot, Strava, Ride with GPS or Garmin Connect.

You can then mark favorites, hide the POIs you will not use, export them to your bike computer and keep a
backup.

- [Import a GPX route](#import-a-gpx-route)
- [Change the radius](#change-the-radius)
- [Mark favorites](#mark-favorites)
- [Hide POIs](#hide-pois)
- [Hide POIs near the start and end of a route](#hide-pois-near-the-start-and-end-of-a-route)
- [Save your changes](#save-your-changes)
- [Export the route with its POIs as GPX](#export-the-route-with-its-pois-as-gpx)
- [Back up a route and load the backup](#back-up-a-route-and-load-the-backup)
- [Remove the route from the map](#remove-the-route-from-the-map)

To take a route offline, see [Offline use](offline.md).

## Import a GPX route

<img src="images/routes-import-phone-light.png" width="320" alt="Route tools with the import form: GPX file berlin-route.gpx, Radius (km) 0.3 and the Apply button.">

1. Open the menu (sliders button at the bottom right) and tap **Route tools**.
2. Tap **Import GPX**. If a route is on the map or a route is saved, the button reads **Import new GPX**.
3. Under **GPX file**, choose the GPX file of your route.
4. Under **Radius (km)**, set how far from the route a POI may be. The default is 0.3 km.
5. Tap **Apply**.

![The route as a red line with a kilometre marker and POI markers along it, next to the buttons, now including the crossed-out eye.](images/routes-route-desktop-light.png)

What you see:

- The route as a red line, with kilometre markers. Their spacing adapts to the zoom level.
- The map zooms to the whole route.
- Only the POIs within the radius of the route, of the [selected categories](map-and-categories.md#choose-categories).
  They show at every zoom level, also far out.
- A new button with a crossed-out eye at the bottom right. It opens the [hide menu](#hide-pois).
- More controls in **Route tools**: **Offline map detail** and **Save Route** (see
  [Offline use](offline.md)), **Export GPX (Route + visible POIs)** (see
  [Export the route with its POIs as GPX](#export-the-route-with-its-pois-as-gpx)), **Export Backup** (see
  [Back up a route](#back-up-a-route-and-load-the-backup)) and **Clear Route** (see
  [Remove the route from the map](#remove-the-route-from-the-map)).

<img src="images/routes-tools-phone-light.png" width="320" alt="Route tools with a route on the map: the import form, Offline map detail, Save Route, Export GPX, Export Backup and Clear Route.">

Good to know:

- The file stays on your device; it is not uploaded.
- The app reads the track of the file. If it has none, it uses the route points, then the waypoints.
- If the file cannot be used, a message appears under the form, for example **Please select a valid GPX
  file.** or **Could not read the file.**
- A newly imported route replaces the one on the map, and starts without hidden POIs and favorites.

## Change the radius

1. In **Route tools**, change **Radius (km)**, for example to 1 for more stops in the countryside.
2. Tap **Apply**.

Warning: **Apply** builds the POI list of the route anew and removes your hidden POIs and favorites of
this route. The values of [Hide POIs near start/end](#hide-pois-near-the-start-and-end-of-a-route)
stay. Set the radius before you start hiding and marking POIs. After **Apply** the route counts as a new,
unsaved route: **Save Route** saves it and replaces your saved route.

## Mark favorites

<img src="images/routes-popup-phone-light.png" width="320" alt="Popup of a supermarket on the route: a filled orange star, the category, a Hide button, the name and its details.">

Favorites are the stops you plan to use. They need a route on the map.

1. Tap a POI on the route.
2. In the popup, tap the star (**Add to favorites**). It turns into a filled star.

The marker now has a small star in its top left corner. Tap the star again to remove the favorite.

To see only your favorites: tap the crossed-out eye button, then **Show favorites only**. Tap it again to
see all POIs. It stays on when you close the menu.

## Hide POIs

<img src="images/routes-hide-menu-phone-light.png" width="200" alt="The hide menu with six buttons: Restore hidden, Show hidden, Show favorites only, Hide multiple, Hide POIs near start/end and Save changes.">

Hide the POIs you will not use, so the map shows only what matters on the ride.

1. Tap the crossed-out eye button at the bottom right. The hide menu opens at the top right; the app is now
   in hide mode.
2. Tap a POI. In the popup, tap **Hide**. The marker disappears.

The menu has more actions:

| Button | What it does |
|---|---|
| **Restore hidden** | Brings back all hidden POIs. Asks first: **Are you sure to restore all POIs?** (**Yes** / **No**) |
| **Show hidden** | Shows the hidden POIs grey, smaller and with a dashed border. Their popup has **Restore** to bring one back |
| **Show favorites only** | Shows only your [favorites](#mark-favorites) |
| **Hide multiple** | Hides a POI with a single tap on its marker, without opening the popup. Tap it again to stop |
| **Hide POIs near start/end** | Leaves out the POIs near the first and last kilometres, see [Hide POIs near the start and end](#hide-pois-near-the-start-and-end-of-a-route) |
| **Save changes** | Stores hidden POIs, favorites and the start/end values with your saved route, see [Save your changes](#save-your-changes) |

To leave hide mode, tap the eye button again, or press Esc while the menu has the focus.

Tip: close the hide menu before you open the main menu (sliders button). Otherwise the hide menu stays on
top and covers the upper right part of the main menu, including its **×**.

## Hide POIs near the start and end of a route

Many rides start and end in a town where you do not need stops, for example a brevet that starts at your
door. This option leaves out the POIs near the first and the last kilometres of the route.

<img src="images/routes-trim-dialog-phone-light.png" width="320" alt="The dialog Hide POIs near start/end with First km 1.5, Last km 1, and the buttons Cancel and Apply.">

1. Tap the crossed-out eye button to open the hide menu.
2. Tap **Hide POIs near start/end**. A dialog opens.
3. Enter the kilometres under **First km** and **Last km**, for example 1.5 and 1. Both a decimal point and a
   decimal comma work.
4. Tap **Apply** (or press Enter).

<img src="images/routes-trim-applied-phone-light.png" width="320" alt="The whole route after applying: no POI markers at both ends, the menu entry highlighted and a blue dot on the eye button.">

What you see:

- A message with the number of POIs left out, for example **100 POIs near start/end hidden**, or
  **No POIs hidden near start/end**.
- The menu entry is highlighted, and the eye button has a small dot, also when the menu is closed. Both
  show that POIs near the start or end are left out.

To switch it off, open the dialog again, set both fields to 0 and tap **Apply**. **Cancel**, Esc or a tap
beside the dialog close it without changes.

Good to know:

- The app counts the kilometres along your route. If the route passes a POI again later, for example on a
  loop or an out-and-back route, that POI stays visible.
- Favorites always stay visible.
- **Show hidden** and **Restore hidden** do not bring these POIs back; set the values to 0 instead.
- If start and end together are as long as the route, nothing is hidden and the dialog stays open with a
  hint, for example **5 + 5 km is longer than the 7.7 km route – nothing hidden.** Text that is not a number
  shows **Enter the km as a number, e.g. 2.5.**
- The values are kept when you [change the radius](#change-the-radius). Another route or
  [removing the route](#remove-the-route-from-the-map) sets them back to 0.
- They are saved with the route and in backups, like hidden POIs. [Save your changes](#save-your-changes)
  to keep them.
- It only changes what the map shows. A saved route still contains these POIs, so you can show them again
  later.

## Save your changes

Hidden POIs, favorites and the start/end values belong to the route.

- If the route is not saved yet, use **Save Route** in **Route tools**. It saves everything together. See
  [Offline use](offline.md#save-a-route-for-offline-use).
- If the route is saved already, tap **Save changes** in the hide menu after you hide POIs, mark favorites
  or change the start/end values. The message **POI visibility saved for this route** confirms it.

Good to know:

- If **Route tools** shows **Update saved route**, tapping it also saves your changes: it saves the whole
  route again, with its offline map.
- On a route that is not saved, **Save changes** shows **POI visibility changes apply to this unsaved route
  only**: your changes last until you import another route, reload the page or close the app.

## Export the route with its POIs as GPX

Put the stops on your bike computer or in your ride app: export a GPX file with the route and one waypoint
per POI.

1. Zoom the map so that the whole route is in view. The export contains only the POIs in the current map
   view.
2. In **Route tools**, tap **Export GPX (Route + visible POIs)**. Or tap the share button and then
   **Export POIs with GPX**.

Your browser downloads `munchiesmaps_route_with_pois.gpx`, and the message **POIs exported to GPX.**
appears. If no POI is in view, the file has only the route and the message reads
**Route exported without POIs.**

Good to know:

- Only the POIs you see are exported: hidden POIs, POIs left out near the start and end, and POIs of
  unselected categories are not. With **Show favorites only** on, you export only your favorites.
- Each waypoint has the name (or the category), the category, a short keyword that many bike computers show
  as an icon (for example `water`, `food`, `gas` or `restroom`) and, if known, opening hours and access.
- The exported track contains only the positions of your route, no elevation or times. Keep your original
  GPX file for navigation.
- Without an imported route, the app asks you to **Import a GPX first.**

## Back up a route and load the backup

A backup is a small file with everything about your route: the GPX, the radius, the selected categories,
hidden POIs, favorites and the start/end values. Use it to move a route to another device, or to keep
several planned routes (the app saves [only one route](offline.md#save-a-route-for-offline-use)).

To make a backup:

1. In **Route tools**, tap **Export Backup**.
2. The browser downloads a file like `munchies-backup-2026-06-19-2230-taco-trails.json`: the date, the time
   and a random snack name, so several backups are easy to tell apart. On some phones the share menu opens
   instead, so you can send the file or store it.

To load a backup:

1. Remove the route from the map first, if there is one: **Load Backup** only shows without a route.
2. In **Route tools**, tap **Load Backup** and choose the backup file.

The route appears with its hidden POIs and favorites, and the message **Route backup loaded**. If the file is
not a backup, you see **Invalid route backup file**.

Good to know: the backup has no offline map. To ride with it offline, load it and then
[save the route](offline.md#save-a-route-for-offline-use).

## Remove the route from the map

In **Route tools**, tap **Clear Route**. The message **Route removed from map.** appears. The map shows all
POIs again.

Your saved route is not deleted: you can bring it back with **Load saved route**. To delete it, see
[Offline use](offline.md#delete-the-saved-route).

---

Previous: [Night badges](night-badges.md) · Next: [Offline use](offline.md) · [Back to the guide](README.md)
