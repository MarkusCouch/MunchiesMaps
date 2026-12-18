// Shared mutable state objects (filters, app flags, POI visibility, GPX).
import { DEFAULT_GPX_RADIUS_KM } from './config.js';

export const filterState = {
  bundeslaender: new Set(),
  kategorien: new Set()
};
export const regionManualModeById = new Map();
export const appState = window.appState = window.appState || {};
export const poiVisibilityState = {
  hideModeActive: false,
  hideMultipleActive: false,
  showHiddenActive: false,
  favoritesOnlyActive: false,
  hiddenPoiIds: new Set(),
  favoritePoiIds: new Set(),
  unsavedChanges: false,
  routeHash: null
};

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
