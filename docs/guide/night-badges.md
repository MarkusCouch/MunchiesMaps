# Night badges

Night badges show at a glance which places you can use at night. They are small labels on the markers:

- **24h**: open around the clock.
- 🌙 (moon): open at 21:00 on at least one day of the coming week.

## Show night badges

<img src="images/night-badges-settings-phone-dark.png" width="320" alt="Night-Features in dark mode: Show Badges ticked, the two options below it unticked, and the Dark mode switch on.">

1. Open the menu (sliders button at the bottom right).
2. Tap **Night-Features**.
3. Tick **Show Badges**.

The markers now carry a **24h** or 🌙 label in their top right corner. Markers without a label are places
that are not known to be open at night.

![Dark map with POI markers: some carry a small 24h label, others a moon symbol, some no label.](images/night-badges-markers-desktop-dark.png)

## How the app decides: 24h or moon

The badges come from the opening hours in OpenStreetMap (the `opening_hours` line in the popup, see
[How to read opening hours](map-and-categories.md#how-to-read-opening-hours)). The app checks them on your
device for the seven days from today:

1. No opening hours in the data: drinking water, public toilets, shelters and vending machines get
   **24h**, because they are usually always accessible. All other places get no badge.
2. Open around the clock (for example `24/7` or `00:00-24:00`): **24h**. This wins over the moon.
3. Fuel stations, supermarkets, kiosks, bakeries and cafés, fast food and accommodation that are open at
   21:00 on at least one day of the coming week: 🌙.
4. Everything else: no badge.

The same as two small diagrams. Places without opening hours:

```mermaid
flowchart TD
  accTitle: Badge for places without opening hours
  accDescr: Drinking water, public toilets, shelters and vending machines get 24h. All other places get no badge.
  A["No opening hours"] --> B{"Water, toilet,<br/>shelter or vending?"}
  B -- "yes" --> C["24h (assumed)"]
  B -- "no" --> D["No badge"]
```

Places with opening hours:

```mermaid
flowchart TD
  accTitle: Badge for places with opening hours
  accDescr: Open around the clock gives 24h. Otherwise fuel, shops, kiosks, bakeries and cafés, fast food and accommodation open at 21:00 on one of the next 7 days get the moon. All others get no badge.
  A["Opening hours"] --> B{"Open around<br/>the clock?"}
  B -- "yes" --> C["24h"]
  B -- "no" --> D{"Food, fuel, shop<br/>or accommodation?"}
  D -- "no" --> F["No badge"]
  D -- "yes" --> E{"Open at 21:00<br/>in the next 7 days?"}
  E -- "yes" --> M["🌙"]
  E -- "no" --> F
```

## Show only places that are open at night

Below **Show Badges** there are two more options. They work only while **Show Badges** is ticked.

- **Hide entries without badges**: shows only places with **24h** or 🌙. Use it at night to see only the
  stops that are likely open.
- **Include entries with missing data**: use it together with the option above. It also shows the places
  for which OpenStreetMap has no opening hours, so you can check them yourself. Places whose opening hours
  give no badge stay hidden.

Unticking **Show Badges** also unticks both options.

## Good to know

- A badge is only as good as the opening hours in OpenStreetMap. Check the popup, and if a stop is
  important for your ride, check the place itself before you go.
- 🌙 does not tell you which day. A shop open until 22:00 only on Fridays shows the moon all week. Check the
  opening hours in the popup for the day you ride.
- **24h** on drinking water, toilets, shelters and vending machines without opening hours is an assumption.
  A toilet in a park may still be locked at night.
- Opening hours on public holidays or in a season may not be reflected in the badge.
- The badge settings stay in the page address and are part of [share links](sharing.md). A fresh visit starts
  with the badges off.

---

Previous: [Map and categories](map-and-categories.md) · Next: [Routes](routes.md) · [Back to the guide](README.md)
