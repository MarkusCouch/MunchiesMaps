// GPX route: import, track and kilometre markers, route-dependent clustering, route UI.
import {
  CLUSTER_DEBOUNCE_MS, DEFAULT_GPX_RADIUS_KM, GPX_KM_MARKER_INTERVAL_KM, GPX_MAX_KM_MARKERS
} from './config.js';
import { debounce, on, qs, readFileAsText, simpleStableHash } from './util.js';
import { gpxKilometerMarkerLayer, map } from './map.js';
import { appState, gpxState, poiVisibilityState } from './state.js';
import { computeExpandedBBox, downsamplePoints, haversineMeters } from './geo.js';
import { debouncedUrlUpdate } from './url-state.js';
import { isIOS } from './popup.js';
import { autoSelectRegionsByGpxRoute } from './regions.js';
import { applyFilters, resetAllFilters } from './data.js';
import {
  activePoints, getVisiblePoiCount, rebuildGridIndex, updateClusteringForViewport
} from './poi-layer.js';
import {
  clearFavoritePoiIds, resetPoiVisibilityState, restoreFavoritePoiIds, updatePoiHideControlsVisibility
} from './poi-visibility.js';
import {
  minPoiZoom, setClusterThreshold, syncClusterThresholdInput, syncMinPoiZoomInput,
  viewportClusterThreshold
} from './controls.js';
import { getActiveRouteStorageKind, hasSavedGpxRoute } from './route-storage.js';
import { activeOfflineRouteId, setActiveOfflineRouteId, setActiveRouteSource } from './offline.js';
import { updateSharePopoverGpxState } from './share.js';

let gpxTrackLayer = null;
let currentKmMarkerRenderKey = null;
export function setCurrentKmMarkerRenderKey(value) { currentKmMarkerRenderKey = value; }

export function clampRadiusKm(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const clamped = Math.max(0, numeric);
  return Math.round(clamped * 10) / 10;
}

function formatRadiusKm(value) {
  return clampRadiusKm(value).toFixed(1);
}


let gpxApplyHandlerBound = false;

export function setupGpxApplyControls() {
  if (gpxApplyHandlerBound) return;
  gpxApplyHandlerBound = true;

  const radiusInput = qs('#gpxRadiusKm');
  if (radiusInput) {
    on(radiusInput, 'change', () => {
      radiusInput.value = formatRadiusKm(radiusInput.value);
    });
    on(radiusInput, 'blur', () => {
      radiusInput.value = formatRadiusKm(radiusInput.value);
    });
  }

  on(qs('#gpxApplyBtn'), 'click', () => {
    handleGpxApply().catch((err) => {
      console.error('[gpx] apply failed', err);
      const errorEl = document.getElementById('gpxError');
      if (errorEl) errorEl.textContent = 'Could not import GPX. Please try another file.';
    });
  });

  on(qs('#resetAllBtn'), 'click', resetAllFilters);
}

// GPX parsing lives in js/gpx-utils.js (unit-testable without the app).
const { buildGpxGeoJson, getKmMarkerIntervalForZoom } = window.MunchiesGpx;
export const { parseGpxText } = window.MunchiesGpx;





export function computeRouteLengthKm(latlngs) {
  const points = (Array.isArray(latlngs) ? latlngs : [])
    .map((pt) => L.latLng(pt?.lat ?? pt?.[0], pt?.lng ?? pt?.[1]))
    .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));

  let meters = 0;

  for (let i = 1; i < points.length; i += 1) {
    meters += haversineMeters(
      points[i - 1].lat,
      points[i - 1].lng,
      points[i].lat,
      points[i].lng
    );
  }

  return meters / 1000;
}

function computeVisibleRouteLengthKm(latlngs, bounds) {
  if (!bounds || typeof bounds.contains !== 'function') {
    return computeRouteLengthKm(latlngs);
  }

  const points = (Array.isArray(latlngs) ? latlngs : [])
    .map((pt) => L.latLng(pt?.lat ?? pt?.[0], pt?.lng ?? pt?.[1]))
    .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));

  let meters = 0;

  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (!bounds.contains(a) && !bounds.contains(b)) continue;
    meters += haversineMeters(a.lat, a.lng, b.lat, b.lng);
  }

  return meters / 1000;
}

function buildKilometerMarkers(latlngs, intervalKm = GPX_KM_MARKER_INTERVAL_KM, {
  bounds = null,
  maxMarkers = GPX_MAX_KM_MARKERS
} = {}) {
  if (!Array.isArray(latlngs) || latlngs.length < 2) return [];
  const intervalMeters = Number(intervalKm) * 1000;
  if (!Number.isFinite(intervalMeters) || intervalMeters <= 0) return [];
  const markerCap = Number.isFinite(maxMarkers) && maxMarkers > 0 ? Math.floor(maxMarkers) : GPX_MAX_KM_MARKERS;

  const markers = [];
  let cumulativeMeters = 0;
  let nextMarkerAtMeters = intervalMeters;

  for (let i = 1; i < latlngs.length; i++) {
    const start = L.latLng(latlngs[i - 1]);
    const end = L.latLng(latlngs[i]);
    const segmentMeters = start.distanceTo(end);
    if (!Number.isFinite(segmentMeters) || segmentMeters <= 0) continue;

    while ((cumulativeMeters + segmentMeters) >= nextMarkerAtMeters) {
      const segmentOffset = nextMarkerAtMeters - cumulativeMeters;
      const ratio = segmentOffset / segmentMeters;
      const lat = start.lat + ((end.lat - start.lat) * ratio);
      const lng = start.lng + ((end.lng - start.lng) * ratio);
      const markerLatLng = L.latLng(lat, lng);
      if (!bounds || bounds.contains(markerLatLng)) {
        markers.push({
          latlng: markerLatLng,
          km: Math.round(nextMarkerAtMeters / 1000)
        });
        if (markers.length >= markerCap) break;
      }
      nextMarkerAtMeters += intervalMeters;
    }

    if (markers.length >= markerCap) break;
    cumulativeMeters += segmentMeters;
  }

  return markers;
}

function clearGpxKilometerMarkers() {
  gpxKilometerMarkerLayer.clearLayers();
}

function renderGpxKilometerMarkers(latlngs, {
  intervalKm = GPX_KM_MARKER_INTERVAL_KM,
  bounds = null,
  maxMarkers = GPX_MAX_KM_MARKERS
} = {}) {
  clearGpxKilometerMarkers();
  const markerCap = Number.isFinite(maxMarkers) && maxMarkers > 0 ? Math.floor(maxMarkers) : GPX_MAX_KM_MARKERS;
  const kilometerMarkers = buildKilometerMarkers(latlngs, intervalKm, { bounds, maxMarkers: markerCap });
  let markersRendered = 0;
  kilometerMarkers.forEach((entry) => {
    if (markersRendered >= markerCap) return;
    if (bounds && !bounds.contains(entry.latlng)) return;
    const markerLabel = String(entry.km);
    const icon = L.divIcon({
      className: 'gpx-km-marker',
      html: `<span class="gpx-km-marker-label" title="${entry.km} km" aria-label="${entry.km} km">${markerLabel}</span>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    });
    L.marker(entry.latlng, {
      icon,
      interactive: false,
      keyboard: false
    }).addTo(gpxKilometerMarkerLayer);
    markersRendered += 1;
  });
}

function getBufferedMapBoundsForKmMarkers() {
  const bounds = map?.getBounds?.();
  if (!bounds || typeof bounds.pad !== 'function') return bounds || null;
  return bounds.pad(0.25);
}

function getKmMarkerRenderKey(intervalKm, bounds) {
  const z = Math.round(map?.getZoom?.() || 0);
  if (!bounds || !bounds.toBBoxString) return `${intervalKm}:no-bounds:${z}`;
  const rounded = bounds.toBBoxString()
    .split(',')
    .map((value) => Number(value).toFixed(2))
    .join(',');
  return `${intervalKm}:${z}:${rounded}`;
}

export function refreshGpxKilometerMarkersForZoom({ reason = 'zoom-change' } = {}) {
  if (
    !appState?.hasImportedGpx ||
    !Array.isArray(appState.gpxTrackLatLngs) ||
    !appState.gpxTrackLatLngs.length
  ) {
    return;
  }

  const routeLengthKm = Number.isFinite(gpxState.routeLengthKm)
    ? gpxState.routeLengthKm
    : computeRouteLengthKm(appState.gpxTrackLatLngs);
  gpxState.routeLengthKm = routeLengthKm;

  const bounds = getBufferedMapBoundsForKmMarkers();
  const visibleRouteLengthKm = bounds
    ? computeVisibleRouteLengthKm(appState.gpxTrackLatLngs, bounds)
    : routeLengthKm;
  const intervalKm = getKmMarkerIntervalForZoom(map.getZoom(), visibleRouteLengthKm || routeLengthKm);
  const renderKey = getKmMarkerRenderKey(intervalKm, bounds);

  console.log('[gpx-km-markers] interval selected', {
    zoom: map.getZoom(),
    routeLengthKm,
    visibleRouteLengthKm,
    intervalKm,
    renderKey,
    markerLimit: GPX_MAX_KM_MARKERS
  });

  if (renderKey === currentKmMarkerRenderKey) {
    return;
  }

  currentKmMarkerRenderKey = renderKey;

  console.log('[gpx-km-markers] refresh', {
    reason,
    zoom: map.getZoom(),
    routeLengthKm,
    visibleRouteLengthKm,
    intervalKm,
    renderKey
  });

  renderGpxKilometerMarkers(appState.gpxTrackLatLngs, {
    intervalKm,
    bounds,
    maxMarkers: GPX_MAX_KM_MARKERS
  });
}

function clearGpxTrack() {
  clearGpxKilometerMarkers();
  if (gpxTrackLayer) {
    map.removeLayer(gpxTrackLayer);
    gpxTrackLayer = null;
    appState.gpxLayer = null;
  }
}

export function renderGpxTrack(geoJson) {
  clearGpxTrack();
  if (!geoJson || !Array.isArray(geoJson.features) || !geoJson.features.length) return;
  gpxTrackLayer = L.geoJSON(geoJson, {
    style: {
      color: '#ff0000',
      weight: 3,
      opacity: 0.9
    }
  }).addTo(map);
  appState.gpxLayer = gpxTrackLayer;
  if (gpxTrackLayer.bringToBack) {
    gpxTrackLayer.bringToBack();
  }
}

export function gpxBBoxToLatLngBounds(bbox) {
  if (!bbox || typeof bbox !== 'object') return null;
  const { minLat, maxLat, minLon, maxLon } = bbox;
  if (![minLat, maxLat, minLon, maxLon].every((value) => Number.isFinite(value))) return null;
  const bounds = L.latLngBounds([minLat, minLon], [maxLat, maxLon]);
  return bounds.isValid() ? bounds : null;
}

export function applyRouteFitBounds(bounds, { padding = 28, maxZoom = 16, reason = 'route-fit' } = {}) {
  if (!map || !bounds || !bounds.isValid?.()) return false;
  map.invalidateSize(false);
  console.log('[route-view] fit bounds', {
    reason,
    bbox: bounds.toBBoxString?.(),
    padding,
    maxZoom
  });
  map.fitBounds(bounds, {
    padding: [padding, padding],
    maxZoom,
    animate: !isIOS()
  });
  requestAnimationFrame(() => {
    map.invalidateSize(false);
    updateClusteringForViewport();
  });
  return true;
}

export function fitMapToGpxTrack({ padding = 28, maxZoom = 16 } = {}) {
  if (!map) return false;
  const expandedBounds = gpxBBoxToLatLngBounds(gpxState.bbox);
  if (expandedBounds) {
    return applyRouteFitBounds(expandedBounds, { padding, maxZoom, reason: 'gpx-expanded-bbox' });
  }
  if (!gpxTrackLayer) return false;
  const fallbackBounds = gpxTrackLayer.getBounds?.();
  if (!fallbackBounds || !fallbackBounds.isValid || !fallbackBounds.isValid()) return false;
  return applyRouteFitBounds(fallbackBounds, { padding, maxZoom, reason: 'gpx-track-fallback' });
}

function waitForMapStabilizedAfterFit(timeoutMs = 1200) {
  if (!map) return Promise.resolve();
  return new Promise(/** @param {(value?: void) => void} resolve */ (resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      map.off('moveend', onMoveEnd);
      clearTimeout(timer);
      resolve();
    };
    const onMoveEnd = () => done();
    const timer = setTimeout(done, timeoutMs);
    map.once('moveend', onMoveEnd);
  });
}

function recomputeAutoClusterThreshold(force = false) {
  if (!map || !gpxState.active) return;
  if (appState.clusterThresholdManual && !force) return;
  const visibleCount = getVisiblePoiCount(map.getBounds());
  setClusterThreshold(visibleCount, { source: 'auto' });
}

export function syncPoiZoomForRouteView(reason = 'route-view') {
  if (!map) return;
  const hasRoute = Boolean(gpxState.active || appState.hasImportedGpx);
  if (!hasRoute) return;
  console.log('[route-view] poi zoom synced', {
    reason,
    zoom: map.getZoom(),
    minPoiZoom
  });
  syncMinPoiZoomInput();
}

export function syncRouteClusterThresholdToVisible(reason = 'route-view') {
  if (!map) return;
  const visibleCount = getVisiblePoiCount(map.getBounds());
  appState.clusterThresholdManual = false;
  appState.clusterThresholdAutoDirty = true;
  setClusterThreshold(Math.max(viewportClusterThreshold, visibleCount), { source: 'auto' });
  appState.clusterThresholdAutoDirty = false;
  console.log('[route-view] cluster threshold synced', {
    reason,
    visibleCount,
    viewportClusterThreshold
  });
}

function refreshClusterUiState() {
  syncClusterThresholdInput();
  syncMinPoiZoomInput();
}

export function refreshRouteDependentClustering({ reason = 'route-change' } = {}) {
  console.log('[cluster] recompute', {
    reason,
    activePoints: activePoints?.length || 0,
    hasGpx: Boolean(appState?.hasImportedGpx),
    gpxPoints: appState?.gpxTrackLatLngs?.length || 0,
    mapZoom: map?.getZoom?.(),
    bounds: map?.getBounds?.()?.toBBoxString?.(),
    autoDirty: appState?.clusterThresholdAutoDirty
  });

  if (Array.isArray(activePoints)) {
    rebuildGridIndex(activePoints);
  }
  if (appState.clusterThresholdAutoDirty) {
    recomputeAutoClusterThreshold();
    appState.clusterThresholdAutoDirty = false;
  }
  if (typeof updateClusteringForViewport === 'function') {
    updateClusteringForViewport();
  }
  if (typeof refreshClusterUiState === 'function') {
    refreshClusterUiState();
  }
}

export async function applyCurrentMapFiltersAndClustering({ reason = 'manual-apply', refreshRouteClustering = false } = {}) {
  await applyFilters();
  if (refreshRouteClustering) {
    refreshRouteDependentClustering({ reason });
  } else {
    updateClusteringForViewport();
  }
  if (typeof debouncedUrlUpdate === 'function') {
    debouncedUrlUpdate();
  }
}

export function setGpxUiMode(mode) {
  const hasSaved = hasSavedGpxRoute();
  const normalizedMode = mode === 'cache-found' || mode === 'import-open' || mode === 'standard'
    ? mode
    : 'standard';
  if (normalizedMode === 'cache-found' && !hasSaved) {
    gpxState.uiMode = 'standard';
    return gpxState.uiMode;
  }
  gpxState.uiMode = normalizedMode;
  return gpxState.uiMode;
}

function routeHasUnsavedChanges() {
  return Boolean(poiVisibilityState.unsavedChanges);
}

export function refreshGpxUiState() {
  const exportBtn = /** @type {HTMLButtonElement} */ (document.getElementById('gpxExportBtn'));
  const saveBtn = /** @type {HTMLButtonElement} */ (document.getElementById('gpxSaveBtn'));
  const loadSavedBtn = document.getElementById('gpxLoadSavedBtn');
  const deleteSavedBtn = document.getElementById('gpxDeleteSavedBtn');
  const importNewBtn = document.getElementById('gpxImportNewBtn');
  const removeRouteBtn = document.getElementById('gpxRemoveRouteBtn');
  const loadBackupBtn = document.getElementById('loadRouteBackupBtn');
  const exportBackupBtn = document.getElementById('exportRouteBackupBtn');
  const offlineStatus = document.getElementById('offlineRouteStatus');
  const cacheActions = document.getElementById('gpxCacheActions');
  const importMenu = document.getElementById('gpxImportMenu');
  const offlineGroup = /** @type {HTMLElement | null} */ (document.querySelector('[data-route-action-group="offline-save"]'));
  const hasRoute = Boolean(gpxState.active);
  const hasSaved = hasSavedGpxRoute();
  const showImportMenu = gpxState.uiMode === 'import-open';
  const unsavedChanges = routeHasUnsavedChanges();
  const storageKind = getActiveRouteStorageKind();

  if (cacheActions) cacheActions.classList.add('is-visible');
  if (importMenu) importMenu.classList.toggle('is-visible', showImportMenu);
  if (offlineGroup) {
    offlineGroup.hidden = !hasRoute;
    offlineGroup.classList.toggle('is-empty', !hasRoute);
  }
  // Once the route is saved (and unchanged), the detail picker is no longer relevant.
  const routeIsSaved = (storageKind === 'offline-route-package' || storageKind === 'gpx-cache') && !unsavedChanges;
  const detailRow = document.getElementById('offlineMapDetailRow');
  const detailHint = document.getElementById('offlineMapDetailHint');
  if (detailRow) detailRow.hidden = routeIsSaved;
  if (detailHint) detailHint.hidden = routeIsSaved;

  if (loadSavedBtn) loadSavedBtn.classList.toggle('is-visible', hasSaved && !hasRoute);

  if (importNewBtn) {
    importNewBtn.classList.add('is-visible');
    importNewBtn.textContent = (!hasRoute && !hasSaved) ? 'Import GPX' : 'Import new GPX';
  }

  if (loadBackupBtn) {
    loadBackupBtn.classList.toggle('is-visible', !hasRoute);
    loadBackupBtn.hidden = hasRoute;
  }

  if (saveBtn) {
    if (!hasRoute) {
      saveBtn.classList.remove('is-visible');
      saveBtn.hidden = true;
      saveBtn.disabled = true;
    } else {
      saveBtn.classList.add('is-visible');
      saveBtn.hidden = false;
      if (storageKind === 'offline-route-package' || storageKind === 'gpx-cache') {
        if (unsavedChanges) {
          saveBtn.textContent = 'Update saved route';
          saveBtn.disabled = false;
        } else {
          saveBtn.textContent = 'Saved';
          saveBtn.disabled = true;
        }
      } else {
        saveBtn.textContent = 'Save Route';
        saveBtn.disabled = false;
      }
    }
  }

  if (removeRouteBtn) removeRouteBtn.classList.toggle('is-visible', hasRoute);
  if (deleteSavedBtn) deleteSavedBtn.classList.toggle('is-visible', hasSaved);
  if (exportBtn) {
    exportBtn.classList.toggle('is-visible', hasRoute);
    exportBtn.disabled = !hasRoute;
  }
  if (exportBackupBtn) {
    exportBackupBtn.classList.toggle('is-visible', hasRoute);
    exportBackupBtn.hidden = !hasRoute;
  }

  if (offlineStatus) {
    offlineStatus.textContent = hasSaved ? 'Available offline' : 'No offline package saved';
  }
  syncGpxRouteActionGroups();
  updateSharePopoverGpxState();
}


function syncGpxRouteActionGroups() {
  const groups = Array.from(/** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.gpx-route-action-group')));
  groups.forEach((group) => {
    if (group.hidden) {
      group.classList.add('is-empty');
      return;
    }
    const controls = Array.from(/** @type {NodeListOf<HTMLElement>} */ (group.querySelectorAll('button, input, select, label, p, div')));
    const hasVisibleControl = controls.some((control) => {
      if (control === group) return false;
      if (control.hidden) return false;
      if (control.classList.contains('is-hidden')) return false;
      return getComputedStyle(control).display !== 'none';
    });
    group.classList.toggle('is-empty', !hasVisibleControl);
  });
}
export const debouncedGpxKmMarkerRefresh = debounce(
  () => refreshGpxKilometerMarkersForZoom({ reason: 'moveend' }),
  CLUSTER_DEBOUNCE_MS
);

export function resetGpxState() {
  gpxState.active = false;
  poiVisibilityState.hideModeActive = false;
  poiVisibilityState.hideMultipleActive = false;
  poiVisibilityState.showHiddenActive = false;
  clearFavoritePoiIds({ refreshMap: false });
  poiVisibilityState.hiddenPoiIds.clear();
  poiVisibilityState.unsavedChanges = false;
  poiVisibilityState.routeHash = null;
  setActiveRouteSource(null);
  gpxState.points = [];
  gpxState.sampledPoints = [];
  gpxState.radiusMeters = DEFAULT_GPX_RADIUS_KM * 1000;
  gpxState.bbox = null;
  gpxState.geoJson = null;
  gpxState.rawText = null;
  gpxState.routeLengthKm = 0;
  currentKmMarkerRenderKey = null;
  appState.hasImportedGpx = false;
  appState.clusterThresholdAutoDirty = true;
  if (navigator.onLine) appState.isOfflineMode = false;
  appState.gpxTrackLatLngs = [];
  appState.gpxLayer = null;
  const fileInput = /** @type {HTMLInputElement} */ (document.getElementById('gpxFileInput'));
  const radiusInput = /** @type {HTMLInputElement} */ (document.getElementById('gpxRadiusKm'));
  const err = document.getElementById('gpxError');
  clearGpxTrack();
  if (fileInput) fileInput.value = '';
  if (radiusInput) radiusInput.value = DEFAULT_GPX_RADIUS_KM.toFixed(1);
  if (err) err.textContent = '';
  setGpxUiMode(hasSavedGpxRoute() ? 'cache-found' : 'standard');
  refreshGpxUiState();
  updatePoiHideControlsVisibility();
  refreshRouteDependentClustering({ reason: 'gpx-reset' });
}

export async function handleGpxApply({ rawGpxText = null, skipFitToTrack = false, autoSelectRegions = true, uiModeAfterApply = 'import-open', routeSource = 'new-gpx-import', hiddenPoiIds = null, favoritePoiIds = null } = {}) {
  const errorEl = document.getElementById('gpxError');
  const radiusInput = /** @type {HTMLInputElement} */ (document.getElementById('gpxRadiusKm'));
  const fileInput = /** @type {HTMLInputElement} */ (document.getElementById('gpxFileInput'));
  if (errorEl) errorEl.textContent = '';

  const clampedKm = clampRadiusKm(radiusInput ? radiusInput.value : DEFAULT_GPX_RADIUS_KM);
  if (radiusInput) radiusInput.value = clampedKm.toFixed(1);
  const radiusMeters = clampedKm * 1000;

  let trackPoints = gpxState.points;
  let gpxGeoJson = gpxState.geoJson;
  let gpxRawText = gpxState.rawText;
  const file = fileInput?.files?.[0];
  const hasNewFile = Boolean(file);
  const hasRawTextInput = typeof rawGpxText === 'string' && rawGpxText.trim().length > 0;
  if (hasRawTextInput) {
    try {
      const normalizedRaw = rawGpxText.trim();
      const parsed = parseGpxText(normalizedRaw);
      trackPoints = parsed.points;
      gpxGeoJson = buildGpxGeoJson(parsed.xml);
      gpxRawText = normalizedRaw;
    } catch (err) {
      if (errorEl) errorEl.textContent = 'Saved GPX route is invalid.';
      throw err;
    }
  } else if (file) {
    try {
      const text = await readFileAsText(file);
      const parsed = parseGpxText(text);
      trackPoints = parsed.points;
      gpxGeoJson = buildGpxGeoJson(parsed.xml);
      gpxRawText = text;
    } catch (err) {
      if (errorEl) errorEl.textContent = 'Could not read the file.';
      return;
    }
  } else if (!trackPoints || !trackPoints.length) {
    if (errorEl) errorEl.textContent = 'Please select a valid GPX file.';
    return;
  }

  if (!trackPoints || !trackPoints.length) {
    if (errorEl) errorEl.textContent = 'Please select a valid GPX file.';
    return;
  }

  const sampled = downsamplePoints(trackPoints);
  if (!sampled.length) {
    if (errorEl) errorEl.textContent = 'No points found in the GPX file.';
    return;
  }

  const shouldRestoreSavedHiddenPois = Array.isArray(hiddenPoiIds);
  const shouldRestoreSavedFavoritePois = Array.isArray(favoritePoiIds);
  // New manual GPX imports intentionally clear previously hidden POIs.
  // GPX cache / offline package loads pass hiddenPoiIds so they are restored after reset.
  resetPoiVisibilityState({ clearHidden: routeSource === 'new-gpx-import' });
  clearFavoritePoiIds({ refreshMap: false });
  gpxState.points = trackPoints;
  gpxState.sampledPoints = sampled;
  gpxState.radiusMeters = radiusMeters;
  gpxState.bbox = computeExpandedBBox(sampled, radiusMeters);
  gpxState.geoJson = gpxGeoJson;
  gpxState.rawText = gpxRawText;
  gpxState.active = true;
  poiVisibilityState.routeHash = simpleStableHash(gpxRawText || trackPoints.map((pt) => `${pt.lat},${pt.lon}`).join('|'));
  setActiveRouteSource(routeSource);
  setActiveOfflineRouteId(routeSource === 'offline-route-package' ? activeOfflineRouteId : null);
  if (shouldRestoreSavedHiddenPois) {
    poiVisibilityState.hiddenPoiIds = new Set(hiddenPoiIds);
  }
  if (shouldRestoreSavedFavoritePois) {
    restoreFavoritePoiIds(favoritePoiIds, { refreshMap: false });
  }
  updatePoiHideControlsVisibility();
  appState.hasImportedGpx = true;
  appState.clusterThresholdManual = false;
  appState.clusterThresholdAutoDirty = true;
  appState.gpxTrackLatLngs = trackPoints.map((pt) => L.latLng(pt.lat, pt.lon));
  console.log('[gpx] route loaded, scheduling cluster refresh', {
    points: appState.gpxTrackLatLngs?.length || 0,
    bbox: gpxState.bbox
  });

  console.log('GPX points:', trackPoints.length, 'sampled:', sampled.length, 'radiusMeters:', radiusMeters);

  renderGpxTrack(gpxGeoJson);
  if (autoSelectRegions && (hasNewFile || hasRawTextInput)) {
    autoSelectRegionsByGpxRoute();
  }
  let hasFittedToTrack = false;
  if (!skipFitToTrack && (hasNewFile || hasRawTextInput)) {
    hasFittedToTrack = fitMapToGpxTrack({ padding: 28, maxZoom: 16 });
  }
  if (hasFittedToTrack) {
    await waitForMapStabilizedAfterFit();
    syncPoiZoomForRouteView('gpx-import-after-fit');
    gpxState.routeLengthKm = computeRouteLengthKm(appState.gpxTrackLatLngs);
    currentKmMarkerRenderKey = null;
    refreshGpxKilometerMarkersForZoom({ reason: 'gpx-import-after-fit' });
  } else {
    syncPoiZoomForRouteView('gpx-import-no-fit');
    gpxState.routeLengthKm = computeRouteLengthKm(appState.gpxTrackLatLngs);
    currentKmMarkerRenderKey = null;
    refreshGpxKilometerMarkersForZoom({ reason: 'gpx-import-no-fit' });
  }
  setGpxUiMode(uiModeAfterApply);
  refreshGpxUiState();
  updatePoiHideControlsVisibility();

  await applyCurrentMapFiltersAndClustering({
    reason: hasFittedToTrack ? 'gpx-import-after-fit' : 'gpx-import-no-fit',
    refreshRouteClustering: true
  });
  syncRouteClusterThresholdToVisible(hasFittedToTrack ? 'gpx-import-after-fit' : 'gpx-import-no-fit');
  updateClusteringForViewport();
  if (hasFittedToTrack) {
    requestAnimationFrame(() => {
      map.invalidateSize(false);
      syncRouteClusterThresholdToVisible('gpx-import-after-fit-raf');
      refreshRouteDependentClustering({ reason: 'gpx-import-after-fit-raf' });
      setTimeout(() => {
        syncRouteClusterThresholdToVisible('gpx-import-after-fit-timeout');
        refreshRouteDependentClustering({ reason: 'gpx-import-after-fit-timeout' });
      }, 100);
    });
  }
}
