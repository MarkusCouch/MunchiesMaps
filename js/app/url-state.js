// Share URL format: reading and writing the URL (view, categories, settings), shared-view prompt.
// Regions are not part of the URL: they follow the viewport. The parameter `s` (region selection) of
// older links is ignored.
import {
  DEFAULT_MIN_POI_ZOOM, MIN_POI_ZOOM_KEY, SHARE_SCHEMA_VERSION, SHARE_URL_UPDATE_DEBOUNCE_MS,
  THEME_KEY
} from './config.js';
import { debounce, setEquals } from './util.js';
import { map } from './map.js';
import { appState, filterState } from './state.js';
import { applyTheme } from './theme.js';
import { manifestData } from './data.js';
import {
  clampMinPoiZoom, minPoiZoom, parseMinPoiZoom, setMinPoiZoomValue, syncMinPoiZoomInput,
  updateBadgeDependentToggles
} from './controls.js';

const CAT_CODE_TO_ID = {
  ff: 'fast_food',
  tp: 'toilets_public',
  dw: 'drinking_water',
  sh: 'shelters',
  ac: 'accommodation',
  fu: 'fuel',
  sm: 'supermarkets',
  vc: 'vending_snacks',
  bc: 'bakerys_cafes',
  ki: 'kiosks'
};

const CAT_ID_TO_CODE = Object.entries(CAT_CODE_TO_ID)
  .reduce((acc, [code, id]) => {
    acc[id] = code;
    return acc;
  }, {});

export function getMapState() {
  if (!window.map || typeof window.map.getCenter !== 'function') return null;
  const center = window.map.getCenter();
  if (!center) return null;
  return {
    zoom: window.map.getZoom(),
    center: { lat: center.lat, lng: center.lng }
  };
}

function getUrlParams() {
  return new URLSearchParams(window.location.search);
}

function toFixedCoord(n, digits = 5) {
  return Number(n).toFixed(digits);
}

function parseCsv(value) {
  return String(value || '').split(',').map((s) => s.trim()).filter(Boolean);
}

function normalizeTheme(value) {
  const normalized = String(value || '').toLowerCase();
  if (normalized === 'd' || normalized === 'dark') return 'dark';
  if (normalized === 'l' || normalized === 'light') return 'light';
  return null;
}

function normalize01(value) {
  if (value === '1' || value === 1 || value === true) return true;
  if (value === '0' || value === 0 || value === false) return false;
  return null;
}

function firstParam(params, keys) {
  for (const key of keys) {
    const value = params.get(key);
    if (value != null && String(value).trim() !== '') {
      return value;
    }
  }
  return null;
}

function allIds(list) {
  return new Set((Array.isArray(list) ? list : []).map((item) => item.id).filter(Boolean));
}

export function defaultCategoryIds(list) {
  return new Set(
    (Array.isArray(list) ? list : [])
      .map((item) => item.id)
      .filter((id) => id && id !== 'accommodation')
  );
}

function boolTo01(value) {
  return value ? '1' : '0';
}

function readShareStateFromUrl() {
  const params = getUrlParams();
  const version = params.get('v');
  if (version && version !== '1' && version !== SHARE_SCHEMA_VERSION) {
    return {};
  }

  const state = {};

  const lat = firstParam(params, ['a', 'lat']);
  const lng = firstParam(params, ['o', 'lng']);
  const zoom = firstParam(params, ['z', 'zoom']);
  if (lat !== null) state.lat = Number(lat);
  if (lng !== null) state.lng = Number(lng);
  if (zoom !== null) state.z = Number(zoom);

  const theme = normalizeTheme(firstParam(params, ['t', 'theme']));
  if (theme) state.theme = theme;

  const badges = normalize01(firstParam(params, ['b', 'badges']));
  if (badges !== null) state.b = badges;

  const hideNoBadges = normalize01(firstParam(params, ['h', 'hideNoBadges']));
  if (hideNoBadges !== null) state.h = hideNoBadges;

  const includeMissing = normalize01(firstParam(params, ['m', 'includeMissing']));
  if (includeMissing !== null) state.m = includeMissing;

  const poiZoom = firstParam(params, ['pz', 'minPoiZoom']);
  if (poiZoom !== null) state.pz = parseMinPoiZoom(poiZoom);

  const rawCategories = firstParam(params, ['c', 'categories']);
  if (rawCategories == null) {
    state.categories = null;
  } else {
    const tokens = parseCsv(rawCategories);
    const ids = tokens.map((token) => CAT_CODE_TO_ID[token] || token);
    state.categories = new Set(ids);
  }

  return state;
}

export function applyShareStateFromUrl(data) {
  const state = readShareStateFromUrl();

  filterState.bundeslaender = allIds(data.regions);
  filterState.kategorien = defaultCategoryIds(data.categories);

  if (state.theme === 'light' || state.theme === 'dark') {
    const isDark = state.theme === 'dark';
    applyTheme(isDark);
    localStorage.setItem(THEME_KEY, state.theme);
    const toggle = /** @type {HTMLInputElement} */ (document.getElementById('darkModeToggle'));
    if (toggle) toggle.checked = isDark;
  }

  if (state.categories instanceof Set) {
    const validIds = allIds(data.categories);
    const nextSet = new Set(Array.from(state.categories).filter((id) => validIds.has(id)));
    if (nextSet.size > 0) {
      filterState.kategorien = nextSet;
    }
  }

  if (typeof state.b === 'boolean') {
    appState.showBadges = state.b;
    const toggle = /** @type {HTMLInputElement} */ (document.getElementById('toggleBadges'));
    if (toggle) toggle.checked = state.b;
    updateBadgeDependentToggles(state.b, false);
  }

  if (typeof state.h === 'boolean') {
    appState.hideNoBadges = state.h;
    const toggle = /** @type {HTMLInputElement} */ (document.getElementById('toggleHideNoBadges'));
    if (toggle) toggle.checked = state.h;
  }

  if (typeof state.m === 'boolean') {
    appState.includeMissingData = state.m;
    const toggle = /** @type {HTMLInputElement} */ (document.getElementById('toggleIncludeMissingOH'));
    if (toggle) toggle.checked = state.m;
  }

  if (Number.isFinite(state.pz)) {
    setMinPoiZoomValue(clampMinPoiZoom(state.pz));
    if (minPoiZoom === DEFAULT_MIN_POI_ZOOM) {
      localStorage.removeItem(MIN_POI_ZOOM_KEY);
    } else {
      localStorage.setItem(MIN_POI_ZOOM_KEY, String(minPoiZoom));
    }
    syncMinPoiZoomInput();
  }

  // A view at or below the POI zoom threshold shows no POIs at all. Such URLs usually come from
  // a reload or bookmark taken while zoomed out (e.g. in rain mode), not from a deliberate share,
  // so they are ignored and the app starts normally (own location / fallback view).
  const sharedViewShowsPois = Number.isFinite(state.z) && state.z > minPoiZoom;
  if (Number.isFinite(state.lat) && Number.isFinite(state.lng) && sharedViewShowsPois) {
    pendingSharedView = { lat: state.lat, lng: state.lng, z: state.z };
  } else {
    pendingSharedView = null;
  }
}

export function buildShareUrl({ includeHash = false } = {}) {
  if (!window.map || typeof map.getCenter !== 'function') return window.location.href;
  const center = map.getCenter();
  const params = new URLSearchParams();
  params.set('v', SHARE_SCHEMA_VERSION);
  params.set('a', toFixedCoord(center.lat));
  params.set('o', toFixedCoord(center.lng));
  params.set('z', String(map.getZoom()));
  const theme = document.documentElement.dataset.theme === 'dark' ? 'd' : 'l';
  if (theme !== 'l') params.set('t', theme);
  if (appState.showBadges !== false) params.set('b', boolTo01(appState.showBadges));
  if (appState.hideNoBadges !== false) params.set('h', boolTo01(appState.hideNoBadges));
  if (appState.includeMissingData !== false) params.set('m', boolTo01(appState.includeMissingData));
  if (minPoiZoom !== DEFAULT_MIN_POI_ZOOM) params.set('pz', String(minPoiZoom));

  const defaultCategories = defaultCategoryIds(manifestData.categories);
  if (!setEquals(filterState.kategorien, defaultCategories)) {
    const tokens = Array.from(filterState.kategorien || [])
      .map((id) => CAT_ID_TO_CODE[id] || id)
      .sort();
    if (tokens.length) {
      params.set('c', tokens.join(','));
    }
  }
  const map3dParams = window.MunchiesMap3D?.getShareParams?.();
  if (map3dParams) {
    Object.entries(map3dParams).forEach(([key, value]) => params.set(key, value));
  }
  const base = window.location.origin + window.location.pathname;
  const hash = includeHash ? window.location.hash : '';
  return `${base}?${params.toString()}${hash}`;
}

export function updateUrlFromCurrentState({ replace = true } = {}) {
  if (!window.map || typeof map.getCenter !== 'function') return;
  // Rain mode zooms out to the arrow temporarily – never persist that view in the URL.
  if (window.rainRadar?.isActive?.()) return;
  const url = buildShareUrl();
  if (replace) {
    window.history.replaceState(null, '', url);
  }
}

export function updateSharedViewPromptVisibility() {
  const promptEl = document.getElementById('sharedViewPrompt');
  if (!promptEl) return;
  if (pendingSharedView && !pendingSharedViewSeen) {
    promptEl.style.display = 'block';
  } else {
    promptEl.style.display = 'none';
  }
}

export function setupSharedViewPrompt() {
  const promptEl = document.getElementById('sharedViewPrompt');
  const goBtn = document.getElementById('goSharedViewBtn');
  const dismissBtn = document.getElementById('dismissSharedViewBtn');
  if (!promptEl || !goBtn || !dismissBtn) return;

  goBtn.addEventListener('click', () => {
    if (!pendingSharedView || !map) return;
    map.setView([pendingSharedView.lat, pendingSharedView.lng], pendingSharedView.z, { animate: true });
    pendingSharedViewSeen = true;
    updateSharedViewPromptVisibility();
  });

  dismissBtn.addEventListener('click', () => {
    pendingSharedViewSeen = true;
    updateSharedViewPromptVisibility();
  });
}
export let pendingSharedView = null;
let pendingSharedViewSeen = false;
export function setPendingSharedViewSeen(value) { pendingSharedViewSeen = value; }

export function hasPendingSharedView() {
  return Boolean(
    pendingSharedView &&
    Number.isFinite(pendingSharedView.lat) &&
    Number.isFinite(pendingSharedView.lng) &&
    Number.isFinite(pendingSharedView.z)
  );
}
export const debouncedUrlUpdate = debounce(() => updateUrlFromCurrentState({ replace: true }), SHARE_URL_UPDATE_DEBOUNCE_MS);
