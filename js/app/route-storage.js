// Storage of the cached GPX route and the list of saved offline routes.
import { gpxState } from './state.js';
import { activeOfflineRouteId, activeRouteSource } from './offline.js';

export const GPX_CACHE_STORAGE_KEY = 'munchiesmaps_cached_gpx_route_v2';
let offlineRouteIndex = [];

export function getActiveRouteStorageKind() {
  if (activeOfflineRouteId) return 'offline-route-package';
  if (activeRouteSource === 'gpx-cache') return 'gpx-cache';
  if (activeRouteSource === 'new-gpx-import') return 'new-gpx-import';
  if (activeRouteSource === 'backup-import') return 'backup-import';
  return null;
}

export function getCachedGpxRoute() {
  const raw = localStorage.getItem(GPX_CACHE_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'string') {
      return { gpxRaw: parsed, hiddenPoiIds: [], favoritePoiIds: [], offlineRouteId: null };
    }
    if (parsed && typeof parsed === 'object') {
      const gpxRaw = typeof parsed.gpxRaw === 'string' ? parsed.gpxRaw : '';
      const hiddenPoiIds = Array.isArray(parsed.hiddenPoiIds) ? parsed.hiddenPoiIds : [];
      const favoritePoiIds = Array.isArray(parsed.favoritePoiIds) ? parsed.favoritePoiIds : [];
      const offlineRouteId = typeof parsed.offlineRouteId === 'string' && parsed.offlineRouteId.trim()
        ? parsed.offlineRouteId.trim()
        : null;
      return { ...parsed, gpxRaw, hiddenPoiIds, favoritePoiIds, offlineRouteId };
    }
  } catch (_) {
    return { gpxRaw: raw, hiddenPoiIds: [], favoritePoiIds: [], offlineRouteId: null };
  }
  return null;
}

/** @returns {boolean} false if localStorage refused it (quota: a long GPX track does not fit). */
export function setCachedGpxRoute(route) {
  try {
    localStorage.setItem(GPX_CACHE_STORAGE_KEY, JSON.stringify(route));
    return true;
  } catch (err) {
    console.warn('[gpx-cache] route could not be cached', err);
    return false;
  }
}

export function updateCachedGpxHiddenPoiIds(hiddenPoiIds) {
  const hiddenIdsArray = Array.from(hiddenPoiIds || []);
  const rawText = typeof gpxState.rawText === 'string' ? gpxState.rawText.trim() : '';
  if (!rawText) return false;

  const cached = getCachedGpxRoute();
  if (cached?.gpxRaw && cached.gpxRaw.trim() === rawText) {
    return setCachedGpxRoute({
      ...cached,
      gpxRaw: cached.gpxRaw,
      hiddenPoiIds: hiddenIdsArray,
      savedAt: cached.savedAt || new Date().toISOString()
    });
  }

  const hasSavedRouteState = hasSavedGpxRoute();
  if (!hasSavedRouteState) return false;
  return setCachedGpxRoute({
    ...(cached && typeof cached === 'object' ? cached : {}),
    gpxRaw: rawText,
    hiddenPoiIds: hiddenIdsArray,
    savedAt: cached?.savedAt || new Date().toISOString()
  });
}

export function updateCachedGpxFavoritePoiIds(favoritePoiIds) {
  const favoriteIdsArray = Array.isArray(favoritePoiIds)
    ? favoritePoiIds.map(String).filter(Boolean)
    : [];
  const rawText = typeof gpxState.rawText === 'string' ? gpxState.rawText.trim() : '';
  if (!rawText) return false;

  const cached = getCachedGpxRoute();
  if (cached?.gpxRaw && cached.gpxRaw.trim() === rawText) {
    return setCachedGpxRoute({
      ...cached,
      gpxRaw: cached.gpxRaw,
      favoritePoiIds: favoriteIdsArray,
      savedAt: cached.savedAt || new Date().toISOString()
    });
  }

  const hasSavedRouteState = hasSavedGpxRoute();
  if (!hasSavedRouteState) return false;
  return setCachedGpxRoute({
    ...(cached && typeof cached === 'object' ? cached : {}),
    gpxRaw: rawText,
    favoritePoiIds: favoriteIdsArray,
    savedAt: cached?.savedAt || new Date().toISOString()
  });
}

/**
 * Stores "Hide first / last … km" in the cached copy of this route: the fields of
 * getRouteTrimFields() (only values > 0), removing the ones that are 0. True only if it stored a
 * change; false also if the cached route is another route (the hidden POI update before it already
 * writes this route there when a route is saved).
 * @param {{ hidePoisStartKm?: number, hidePoisEndKm?: number }} trimFields
 */
export function updateCachedGpxRouteTrim(trimFields) {
  const rawText = typeof gpxState.rawText === 'string' ? gpxState.rawText.trim() : '';
  if (!rawText) return false;
  const cached = getCachedGpxRoute();
  if (!cached?.gpxRaw || cached.gpxRaw.trim() !== rawText) return false;
  const next = { ...cached };
  delete next.hidePoisStartKm;
  delete next.hidePoisEndKm;
  Object.assign(next, trimFields);
  if (next.hidePoisStartKm === cached.hidePoisStartKm && next.hidePoisEndKm === cached.hidePoisEndKm) return false;
  return setCachedGpxRoute(next);
}

export async function listSavedOfflineRoutes() {
  if (!window.offlineRouteStore) return [];
  try {
    const rows = await window.offlineRouteStore.listOfflineRoutes();
    offlineRouteIndex = Array.isArray(rows) ? rows : [];
  } catch (err) {
    console.warn('[offline-route] list failed', err);
    offlineRouteIndex = [];
  }
  return offlineRouteIndex;
}

export async function getMostRecentSavedRoute() {
  const rows = await listSavedOfflineRoutes();
  return rows[0] || null;
}

export function hasSavedGpxRoute() {
  return offlineRouteIndex.length > 0 || Boolean(getCachedGpxRoute()?.gpxRaw);
}
