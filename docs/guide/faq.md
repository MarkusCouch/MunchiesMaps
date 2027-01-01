# FAQ and troubleshooting

- [I see no POIs](#i-see-no-pois)
- [A POI is missing or wrong](#a-poi-is-missing-or-wrong)
- [How fresh is the data?](#how-fresh-is-the-data)
- [Which countries are covered?](#which-countries-are-covered)
- [My location is not found](#my-location-is-not-found)
- [My saved route is gone](#my-saved-route-is-gone)
- [Saving a route fails](#saving-a-route-fails)
- [How do I get the newest version?](#how-do-i-get-the-newest-version)
- [What happens with my data?](#what-happens-with-my-data)
- [Report a problem or wrong data](#report-a-problem-or-wrong-data)

## I see no POIs

Check these, from the most common:

1. Zoom in. POIs appear from zoom level 9 on. Further out, a short hint at the bottom right asks you to
   zoom in (at the moment in German: "Zoome weiter hinein, um POIs anzuzeigen."). See
   [Minimum zoom level](settings.md#minimum-zoom-level-for-pois).
2. Rain radar on? The POIs are hidden while the [rain radar](rain-radar.md) is on. Tap the blue cloud
   button to switch it off.
3. Categories: check that the categories you want are ticked in **Category**.
4. Night badges: with **Hide entries without badges** on, only places with **24h** or 🌙 are shown. See
   [Night badges](night-badges.md#show-only-places-that-are-open-at-night).
5. Route on the map? Then only the POIs near the route are shown, within the radius. Also check the hide
   menu: **Show favorites only**, hidden POIs and **Hide POIs near start/end**. See [Routes](routes.md).
6. No network? Without a network only the POIs of your [saved route](offline.md) are available.
7. Area not covered? See [which countries are covered](#which-countries-are-covered).

## A POI is missing or wrong

All POIs come from OpenStreetMap, a map made by volunteers. If a place is missing, closed or has wrong
opening hours there, it is the same in Munchies Maps.

- Tell us with the [feedback form](#report-a-problem-or-wrong-data).
- Or fix it yourself on [openstreetmap.org](https://www.openstreetmap.org/). Your change reaches Munchies
  Maps with one of the next [data updates](#how-fresh-is-the-data).

## How fresh is the data?

The POI data comes from OpenStreetMap and is refreshed in weekly runs: each Monday, a quarter of the data
files is fetched again (those of that week's group that are older than three weeks). The update is proposed
as a change that a maintainer then accepts. So every area and category is usually refreshed about every four
weeks, and a change in OpenStreetMap can take a few weeks to appear.

- The pages under **Browse by country** (menu, **About**) show the date of the data.
- In a popup, **Last checked** shows when a mapper last checked the place, if recorded.
- Treat the map as a helpful guide, not a guarantee, especially at night.

## Which countries are covered?

33 countries: Albania, Austria, Belgium, Bosnia and Herzegovina, Bulgaria, Croatia, Czechia, Denmark,
Finland, France, Germany, Great Britain, Greece, Hungary, Ireland, Italy, Kosovo, Kyrgyzstan, Luxembourg,
Montenegro, Netherlands, North Macedonia, Norway, Poland, Portugal, Romania, Serbia, Slovakia, Slovenia,
Spain, Sweden, Switzerland and Turkey.

How complete the data is depends on how well a region is mapped in OpenStreetMap.

## My location is not found

- Allow the site to use your location in the browser or phone settings. If it is blocked, you see
  **Location permission denied. …**
- Go outdoors, and on an iPhone keep Wi-Fi and Bluetooth switched on. If it takes too long, you see
  **Location timed out. …**
- Without a live position, the crosshair button shows your last known position, dimmed.

## My saved route is gone

- You can save only one route. Saving another route replaced it.
- **Delete saved route** deletes it. **Clear Route** and **Reset** do not: look for **Load saved route** in
  **Route tools**.
- Clearing the browser data (site data, cache) deletes it.
- On iPhones, the app on the home screen and Safari keep separate data. Open the app the same way you used
  to save the route.

Tip: keep a [backup file](routes.md#back-up-a-route-and-load-the-backup) of routes you want to keep.

## Saving a route fails

- **Not enough storage …**: the device or browser has no room for the route and its map. Choose a lower
  [Offline map detail](offline.md#choose-the-offline-map-detail), or delete your saved route first.
- **Could not save route.**: try again with a working network; the map is downloaded while saving.

## How do I get the newest version?

Munchies Maps updates itself. Reload the page, or close and open the app, while you have a network. The
version number is shown in the menu under **About**.

## What happens with my data?

- No account: you never sign up or log in.
- On your device: your settings, your saved route (with its POIs and map), your last known position,
  your privacy choice and the time of your last feedback are stored in your browser. They are not sent to
  Munchies Maps.
- GPX files are read on your device and not uploaded.
- Your location is used in your browser to center the map. When the [rain radar](rain-radar.md) is on,
  your position (or the map center) is sent to RainViewer and Open-Meteo to get the rain movement and the
  wind for that place.
- Map services: the map comes from OpenStreetMap (light) and CARTO (dark), the 3D terrain from AWS.
  Like any website they see your IP address and which map area you load.
- Google Analytics is used only if you tap **Allow analytics**. Change it any time under **About** →
  **Privacy settings**.
- Feedback form: when you tap **Send**, your message, the page address (with the map position and
  settings), the time, your browser type and the app version are sent to a Google Apps Script (a Google
  service) run by the maintainer of Munchies Maps, and stored there to handle your feedback. Do not write
  personal or sensitive data into the message.
- Share links contain the map position you share, not your live location.

Details: the [privacy policy](https://nightrides.cc/munchiesmaps/legal/privacy.html) (also linked in the app
under **About** → **Privacy**).

## Report a problem or wrong data

<img src="images/faq-feedback-phone-light.png" width="320" alt="Feedback & Support: the text field Quick feedback (no account), the Send button and the Donate via Paypal button.">

1. Open the menu and tap **Feedback & Support**.
2. Write what is wrong or missing in **Quick feedback (no account)**. For wrong data, move the map to the
   place first: the page address with the map position is sent along.
3. Tap **Send**. **Thanks — feedback received.** confirms it.

You can send one message per minute. You can also support the project with **Donate via Paypal**.

---

Previous: [Settings](settings.md) · [Back to the guide](README.md)
