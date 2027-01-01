# Map and categories

## Move around the map

Drag the map to move it. Pinch, scroll or use **+** and **−** to zoom.

The POIs load by themselves for the area you look at. There is no country or region list to pick from: move
the map, and the POIs of that area appear.

Good to know:

- POIs appear from zoom level 9 on (the default). Further out, the map shows no POIs and a short hint asks
  you to zoom in. You can change the level, see [Settings](settings.md#minimum-zoom-level-for-pois).
- While a route is on the map, you see only the POIs near the route, at every zoom level. See
  [Routes](routes.md).
- Most of Europe and Kyrgyzstan are covered. See [which countries are covered](faq.md#which-countries-are-covered).

## Choose categories

<img src="images/map-categories-phone-light.png" width="320" alt="The Category section: Select all, Select none and ten categories with icons, all ticked except Accommodation.">

1. Open the menu (sliders button at the bottom right).
2. Tap **Category**.
3. Tick the categories you want to see, or untick the ones you do not need. **Select all** and
   **Select none** change all at once.

The map updates right away. At first, all categories are on except **Accommodation**.

| Category | Marker icon |
|---|---|
| **Fuel stations** | Fuel pump (yellow) |
| **Supermarkets** | Shopping cart (purple) |
| **Public toilets** | Toilet (blue) |
| **Drinking water** | Water drop (light blue) |
| **Fast-Food** | Burger (red) |
| **Vending (Snacks & Drinks)** | Closed door (grey) |
| **Shelters** | Tent (light green) |
| **Accommodation** | Bed (brown); camp sites and caravan sites show a tent |
| **Bakerys & Cafes** | Coffee cup (orange) |
| **Kiosks** | Shop front (green) |

Good to know:

- Your choice stays in the page address, so it is kept when you reload the page or bookmark it, and it is
  part of [share links](sharing.md). A fresh visit starts with the default categories.
- Before you [save a route for offline use](offline.md), tick every category you may need on the ride:
  the saved route keeps only the POIs of the selected categories.

## Clusters

When many POIs are in view, nearby markers are grouped into a circle with a number: the number of POIs in
it. Tap a circle to zoom in to them.

Clusters appear when more than 200 POIs are visible. You can change this number, see
[Settings](settings.md#clustering). From zoom level 18 on, markers are never grouped.

## See the details of a POI

![Popup of a supermarket: the category label Supermarkets, the name, the details brand and opening_hours Mo-Sa 07:00-22:00, and the link Open in Google Maps.](images/map-popup-desktop-light.png)

Tap a marker. A popup opens with:

- the category and the name (or **(unnamed)**),
- the details that OpenStreetMap has for this place, with their tag names, for example `opening_hours`,
  `brand`, `website` or `phone`. **Last checked** is the date a mapper last checked the place, if recorded,
- **Open in Google Maps**: opens the place in Google Maps for navigation. On Android it opens the Google
  Maps app; on an iPhone it tries the Google Maps app and falls back to the website,
- **Open in Mapy.com**: only for shelters, for more details and routing.

While a route is on the map, the popup also has a star to mark a favorite, and in hide mode a **Hide**
button. See [Routes](routes.md#mark-favorites).

Tap the **×** of the popup or the map beside it to close the popup.

### How to read opening hours

The `opening_hours` line uses the short format of OpenStreetMap: days, then times in the 24-hour clock.
Several rules are separated by `;`.

| Text | Meaning |
|---|---|
| `Mo-Sa 07:00-22:00` | Monday to Saturday, 7:00 to 22:00 |
| `Mo-Fr 06:00-01:00` | Monday to Friday, from 6:00 until 1:00 at night |
| `Su off` | Closed on Sundays |
| `PH off` | Closed on public holidays |
| `24/7` | Always open |

Days are written `Mo Tu We Th Fr Sa Su`. The [night badges](night-badges.md) are worked out from this line.

## Browse by country

In the menu, under **About**, tap **Browse by country**. You get a list of the countries and their
categories. Each country page shows the number of POIs per region and the date of the data; its links open
the map in that region with that category.

---

Previous: [Getting started](getting-started.md) · Next: [Night badges](night-badges.md) · [Back to the guide](README.md)
