// Shared mutable state objects (filters, app flags, POI visibility, GPX).
import { DEFAULT_GPX_RADIUS_KM } from './config.js';

/**
 * A POI on the map, built from a GeoJSON feature (js/app/data.js).
 * @typedef {object} PoiPoint
 * @property {string} id Stable POI id (`<regionId>__<categoryId>-<category>-<n|w|r|u>-<osm id>`, see
 *   js/route-state.js); stored in favorites, hidden POIs, backups and saved routes.
 * @property {number} lat
 * @property {number} lng
 * @property {string} [categoryId]
 * @property {Record<string, any>} propsRef The feature's properties (OSM tags, `name`, `opening_hours`, …).
 */

/**
 * A point of the imported GPX track.
 * @typedef {{ lat: number, lon: number }} TrackPoint
 */

/**
 * @typedef {object} FilterState
 * @property {Set<string>} bundeslaender Ids of the active regions, the ones in the viewport (`de-be`, `cz-10`, …).
 * @property {Set<string>} kategorien Ids of the selected categories (`fast_food`, …).
 */

/** @type {FilterState} */
export const filterState = {
  bundeslaender: new Set(),
  kategorien: new Set()
};

/**
 * App flags, shared with js/map3d.js through `window.appState`.
 * @typedef {object} AppState
 * @property {boolean} [showBadges] Night badges on (URL `b`).
 * @property {boolean} [hideNoBadges] Hide POIs without badge (URL `h`).
 * @property {boolean} [includeMissingData] Count POIs without opening hours as open (URL `m`).
 * @property {boolean} [hasImportedGpx]
 * @property {L.LatLng[]} [gpxTrackLatLngs]
 * @property {L.Layer | null} [gpxLayer]
 * @property {boolean} [clusterThresholdManual] Threshold set by the user, not from the visible POIs.
 * @property {boolean} [clusterThresholdAutoDirty]
 * @property {boolean} [isOfflineMode]
 */

/** @type {AppState} */
export const appState = window.appState = window.appState || {};

/**
 * @typedef {object} PoiVisibilityState
 * @property {boolean} hideModeActive
 * @property {boolean} hideMultipleActive
 * @property {boolean} showHiddenActive
 * @property {boolean} favoritesOnlyActive
 * @property {Set<string>} hiddenPoiIds POI ids (see PoiPoint).
 * @property {Set<string>} favoritePoiIds POI ids (see PoiPoint).
 * @property {boolean} unsavedChanges
 * @property {string | null} routeHash
 * @property {number} hidePoisStartKm Hide POIs near the first km of the route (0 = off, see
 *   js/app/poi-visibility.js `isPoiTrimmed`); stored with the route only when > 0.
 * @property {number} hidePoisEndKm Hide POIs near the last km of the route (0 = off).
 */

/** @type {PoiVisibilityState} */
export const poiVisibilityState = {
  hideModeActive: false,
  hideMultipleActive: false,
  showHiddenActive: false,
  favoritesOnlyActive: false,
  hiddenPoiIds: new Set(),
  favoritePoiIds: new Set(),
  unsavedChanges: false,
  routeHash: null,
  hidePoisStartKm: 0,
  hidePoisEndKm: 0
};

/**
 * @typedef {object} GpxState
 * @property {TrackPoint[]} points
 * @property {TrackPoint[]} sampledPoints Downsampled track for the distance checks.
 * @property {number} radiusMeters POIs within this distance of the track are shown.
 * @property {{ minLat: number, maxLat: number, minLon: number, maxLon: number } | null} bbox Track bounds plus the radius.
 * @property {boolean} active
 * @property {any} geoJson
 * @property {string | null} rawText The imported GPX text.
 * @property {'standard' | 'cache-found' | 'import-open'} uiMode
 * @property {number} routeLengthKm
 */

/** @type {GpxState} */
export const gpxState = {
  points: [],
  sampledPoints: [],
  radiusMeters: DEFAULT_GPX_RADIUS_KM * 1000,
  bbox: null,
  active: false,
  geoJson: null,
  rawText: null,
  uiMode: 'standard',
  routeLengthKm: 0
};
