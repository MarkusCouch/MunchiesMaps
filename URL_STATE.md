# URL state format

## Regions: not part of the URL

The regions follow the map view: the app loads the regions whose area intersects the viewport. Links and
bookmarks therefore carry no region selection; the view (`a`, `o`, `z`) decides which POIs are shown.

Older links can still contain a region selection from the former region menu: `s=<country-code>:<base36-bitmask>[;…]`
(`v=2`) or `states=` (older). They open normally; the region part is ignored and dropped from the address bar
at the next URL update.

## Additional share-state params

The writer omits params that match current app defaults and only writes overrides:

- `t` is omitted when theme is default light (`l`).
- `b`, `h`, `m` are omitted when they are default `0`/`false`.
- `pz` is omitted when it matches `DEFAULT_MIN_POI_ZOOM` (currently `9`).

Legacy URLs that include these params are still parsed.

### 3D view (optional, `js/map3d.js`)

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
