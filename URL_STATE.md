# URL state format

The address bar always holds the current view and settings (`js/app/url-state.js`); the same URL is the
share link. The contract is also listed in [`docs/refactor/inventory.md`](docs/refactor/inventory.md).

## Parameters

The writer omits every parameter that has its default value and only writes overrides.

| Param | Written | Also read |
|---|---|---|
| `v` | always `2` | `1` or no `v`. Any other version: the link state is ignored and the app starts normally (except `3d`/`p`/`r`, which `js/map3d.js` reads on its own). |
| `a`, `o` | map center latitude / longitude, 5 decimals | `lat`, `lng` |
| `z` | Leaflet zoom | `zoom` |
| `c` | selected categories as codes (see below), sorted, comma-separated; omitted when the selection is the default (all except accommodation) or empty, so an empty selection cannot be shared: such a link opens with the default | `categories`; full category ids. Unknown entries are dropped; if none is left, the default applies. |
| `t` | `d` in dark mode, omitted in light mode | `theme`; `d`/`dark`, `l`/`light` |
| `b`, `h`, `m` | `1` when on, omitted when off: night badges, hide POIs without badge, include POIs without opening hours | `badges`, `hideNoBadges`, `includeMissing`; `0`/`1` |
| `pz` | minimum POI zoom, omitted when it is the default `9` | `minPoiZoom`; clamped to 6–19 |
| `3d`, `p`, `r` | 3D view, see [below](#3d-view-optional-jsmap3djs) | |

Category codes: `ff` fast_food, `tp` toilets_public, `dw` drinking_water, `sh` shelters, `ac` accommodation,
`fu` fuel, `sm` supermarkets, `vc` vending_snacks, `bc` bakerys_cafes, `ki` kiosks.

### Rules on read

- **Zoomed-out views are ignored.** The app opens the link's view only if `a`, `o` and `z` are numbers and `z` is
  above the minimum POI zoom (the link's `pz`, otherwise the receiver's setting). A view at or below it would show
  no POIs; such URLs usually come from a reload or bookmark taken while zoomed out (e.g. in rain mode). The app
  then starts as without a link (own location or fallback view); the other parameters still apply.
- **`t` and `pz` are kept.** They are stored in the receiver's `localStorage` (`theme`, `minPoiZoom`; `minPoiZoom`
  is removed when the link has the default), so they stay after the link was opened. `c`, `b`, `h` and `m` only
  apply to the page (and stay in its address bar).

## Regions: not part of the URL

The regions follow the map view: the app loads the regions whose area intersects the viewport. Links and
bookmarks therefore carry no region selection; the view (`a`, `o`, `z`) decides which POIs are shown.

Older links can still contain a region selection from the former region menu: `s=<country-code>:<base36-bitmask>[;…]`
(`v=2`) or `states=` (older). They open normally; the region part is ignored and dropped from the address bar
at the next URL update.

## 3D view (optional, `js/map3d.js`)

- `3d=1` is written only while the 3D view is open; a link with `3d=1` opens it directly in desktop
  browsers. On phones/tablets (no hover-capable fine pointer) the 3D view is unavailable and the link opens in 2D.
- `p=<0-85>` camera pitch in degrees, omitted when it is the default `60`.
- `r=<0-359>` camera bearing in degrees, omitted when `0`.
- `a`, `o`, `z` stay the Leaflet (2D) values. The 3D camera uses zoom `z - 1`
  (MapLibre zoom levels are based on 512 px tiles, Leaflet's on 256 px).

## Backward compatibility and normalization

Still accepted on read:

- `v=2` and `v=1` links, and links without a version.
- Legacy parameter names: `lat`, `lng`, `zoom`, `theme`, `badges`, `hideNoBadges`, `includeMissing`,
  `minPoiZoom`, `categories`.
- Region selections (`s=`, `states=`): accepted and ignored, see above.

Once the map shows the view, the app writes the minimal canonical URL with `history.replaceState` (no
reload, no extra history entry).
