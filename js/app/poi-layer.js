// POI markers on the map: marker cache, grid index, plain vs. cluster rendering.
import { CLUSTER_DEBOUNCE_MS, GRID_CELL_SIZE, MARKER_CACHE_LIMIT } from './config.js';
import { debounce } from './util.js';
import { map } from './map.js';
import { appState, poiVisibilityState } from './state.js';
import { showMapToast } from './ui.js';
import { createClusterIcon, getLayerMarkerIcon } from './icons.js';
import { getBadgeType, normalizeOpeningHours } from './badges.js';
import { popupHtml } from './popup.js';
import { hasActiveRoute, isPoiFavorite, isPoiTrimmed } from './poi-visibility.js';
import { shouldShowPoisAtCurrentZoom, viewportClusterThreshold } from './controls.js';
import { applyCurrentMapFiltersAndClustering, refreshGpxUiState } from './route.js';

let zoomHintActive = false;

/** @type {import('./state.js').PoiPoint[]} */
export let activePoints = [];
export function setActivePoints(value) { activePoints = value; }
let gridIndex = new Map();
let renderCounter = 0;
export const markerCache = new Map();
// What is on the map now: the layer group in use and the marker of every rendered point.
// Lets a pan or zoom update only the markers that came into or left the view (renderWithMode).
let renderedMode = null;
let renderedMarkers = new Map();
// True while a chunked poiCluster.addLayers() still has chunks to process. Markers of a pending chunk
// are not in the group yet, so removeLayers() would miss them; renderWithMode() rebuilds instead.
let clusterAddPending = false;

const poiPlain = L.layerGroup();

const poiCluster = L.markerClusterGroup({
  showCoverageOnHover: false,
  spiderfyOnMaxZoom: true,
  disableClusteringAtZoom: 18,
  chunkedLoading: true,
  chunkInterval: 50,
  chunkDelay: 25,
  removeOutsideVisibleBounds: true,
  iconCreateFunction: createClusterIcon,
  chunkProgress: (processed, total) => { clusterAddPending = processed < total; }
});
// leaflet.markercluster bug: with chunkedLoading, addLayers() keeps processing chunks in a
// timeout even after the group was removed from the map (cluster -> plain switch during fast
// zooming), and then throws on `this._map.getMinZoom()`. Skip those leftover chunks; a group that
// is added to the map again is always filled from scratch by renderWithMode().
const originalClusterAddLayer = poiCluster._addLayer;
poiCluster._addLayer = function guardedAddLayer(...args) {
  if (!this._map) return undefined;
  return originalClusterAddLayer.apply(this, args);
};
// The last chunk then calls _recursivelyAddChildrenToMap() on the top cluster, same problem.
if (L.MarkerCluster && !L.MarkerCluster.prototype.__mmGuarded) {
  const originalAddChildrenToMap = L.MarkerCluster.prototype._recursivelyAddChildrenToMap;
  L.MarkerCluster.prototype._recursivelyAddChildrenToMap = function guardedAddChildrenToMap(...args) {
    if (!this._group || !this._group._map) return undefined;
    return originalAddChildrenToMap.apply(this, args);
  };
  L.MarkerCluster.prototype.__mmGuarded = true;
}

function pruneMarkerCache() {
  if (markerCache.size <= MARKER_CACHE_LIMIT) return;
  const entries = Array.from(markerCache.entries()).sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  const excess = markerCache.size - MARKER_CACHE_LIMIT;
  for (let i = 0; i < excess; i++) {
    markerCache.delete(entries[i][0]);
  }
}

function markerFromPoint(point) {
  if (!point) return null;
  const { id, lat, lng, categoryId, propsRef } = point;
  if (id == null) return null;
  const markerIcon = getLayerMarkerIcon(categoryId, propsRef);
  const cached = markerCache.get(id);
  if (cached) {
    cached.lastUsed = renderCounter;
    cached.marker.setLatLng([lat, lng]);
    cached.marker.setIcon(markerIcon);
    cached.marker.setPopupContent(() => popupHtml(propsRef, categoryId, lat, lng, id));
    cached.marker.options.poiData = {
      name: propsRef?.name,
      category: categoryId,
      opening_hours: propsRef?.opening_hours,
      access: propsRef?.access,
      operator: propsRef?.operator,
      fee: propsRef?.fee,
      url: propsRef?.url
    };
    syncMarkerStateClasses(cached.marker, id);
    return cached.marker;
  }
  const marker = L.marker([lat, lng], { icon: markerIcon });
  marker.on('click', (event) => {
    if (!(poiVisibilityState.hideModeActive && poiVisibilityState.hideMultipleActive)) return;
    poiVisibilityState.hiddenPoiIds.add(id);
    poiVisibilityState.unsavedChanges = true;
    if (event?.originalEvent) {
      event.originalEvent.preventDefault();
      event.originalEvent.stopPropagation();
    }
    marker.closePopup();
    applyCurrentMapFiltersAndClustering();
    refreshGpxUiState();
  });
  marker.bindPopup(() => popupHtml(propsRef, categoryId, lat, lng, id));
  marker.options.poiData = {
    name: propsRef?.name,
    category: categoryId,
    opening_hours: propsRef?.opening_hours,
    access: propsRef?.access,
    operator: propsRef?.operator,
    fee: propsRef?.fee,
    url: propsRef?.url
  };
  markerCache.set(id, { marker, lastUsed: renderCounter });
  marker.on('add', () => syncMarkerStateClasses(marker, id));
  return marker;
}

// Hidden / favorite look of a marker that is on the map.
function syncMarkerStateClasses(marker, id) {
  const el = marker.getElement?.();
  if (!el) return;
  el.classList.toggle('mm-marker--hidden', poiVisibilityState.hiddenPoiIds.has(id) && poiVisibilityState.showHiddenActive);
  el.classList.toggle('mm-marker--favorite', hasActiveRoute() && isPoiFavorite(id));
}

// A marker that stays on the map during a pan or zoom: keep it, only follow a changed icon or state.
function refreshRenderedMarker(marker, point) {
  const cached = markerCache.get(point.id);
  if (cached) cached.lastUsed = renderCounter;
  const icon = getLayerMarkerIcon(point.categoryId, point.propsRef);
  if (marker.options.icon !== icon) marker.setIcon(icon);
  syncMarkerStateClasses(marker, point.id);
}

function gridKey(lng, lat) {
  const x = Math.floor(lng / GRID_CELL_SIZE);
  const y = Math.floor(lat / GRID_CELL_SIZE);
  return `${x}:${y}`;
}

export function rebuildGridIndex(points) {
  const index = new Map();
  points.forEach((pt, idx) => {
    const key = gridKey(pt.lng, pt.lat);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(idx);
  });
  gridIndex = index;
}

function collectIndicesInSegment(south, north, west, east) {
  const minX = Math.floor(west / GRID_CELL_SIZE);
  const maxX = Math.floor(east / GRID_CELL_SIZE);
  const minY = Math.floor(south / GRID_CELL_SIZE);
  const maxY = Math.floor(north / GRID_CELL_SIZE);
  const indices = [];
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      const pts = gridIndex.get(`${x}:${y}`);
      if (!pts) continue;
      for (const idx of pts) {
        const pt = activePoints[idx];
        if (!pt) continue;
        if (pt.lat >= south && pt.lat <= north && pt.lng >= west && pt.lng <= east) {
          indices.push(idx);
        }
      }
    }
  }
  return indices;
}

function getPaddedBounds(bounds, paddingPx = 0) {
  if (!map || !bounds || !paddingPx) return bounds;
  const size = map.getSize();
  const topLeft = map.containerPointToLatLng(L.point(-paddingPx, -paddingPx));
  const bottomRight = map.containerPointToLatLng(L.point(size.x + paddingPx, size.y + paddingPx));
  return L.latLngBounds(topLeft, bottomRight);
}

function getVisiblePointIndices(bounds, paddingPx = 0) {
  const padded = paddingPx ? getPaddedBounds(bounds, paddingPx) : bounds;
  if (!padded) return [];
  const south = padded.getSouth();
  const north = padded.getNorth();
  const west = padded.getWest();
  const east = padded.getEast();

  if (west <= east) {
    return collectIndicesInSegment(south, north, west, east);
  }

  const left = collectIndicesInSegment(south, north, west, 180);
  const right = collectIndicesInSegment(south, north, -180, east);
  return left.concat(right);
}

export function getVisiblePoints(bounds, paddingPx = 0) {
  const points = getVisiblePointIndices(bounds, paddingPx)
    .map((idx) => activePoints[idx])
    .filter(Boolean);
  return filterDisplayablePoints(points);
}

// Hidden/favourite/route-ends/badge filters shared by the 2D markers and the 3D view.
export function filterDisplayablePoints(points) {
  const visibilityFiltered = points.filter((point) => {
    const isHidden = poiVisibilityState.hiddenPoiIds.has(point.id);
    if (isHidden && !poiVisibilityState.showHiddenActive) return false;
    if (poiVisibilityState.favoritesOnlyActive && !isPoiFavorite(point.id)) return false;
    // "Hide first / last … km" of the route; favorites stay.
    if (isPoiTrimmed(point) && !isPoiFavorite(point.id)) return false;
    return true;
  });
  if (!appState.showBadges || !appState.hideNoBadges) {
    return visibilityFiltered;
  }
  const badgeMemo = new Map();
  return visibilityFiltered.filter((point) => {
    if (!point) return false;
    if (!badgeMemo.has(point.id)) {
      badgeMemo.set(point.id, getBadgeType(point.categoryId, point.propsRef));
    }
    const badgeType = badgeMemo.get(point.id);
    if (badgeType === 'twentyfour' || badgeType === 'moon') {
      return true;
    }
    if (appState.includeMissingData) {
      const openingHoursRaw = normalizeOpeningHours(point.propsRef?.opening_hours);
      return !openingHoursRaw;
    }
    return false;
  });
}

export function getVisiblePoiCount(bounds) {
  if (!map) return 0;
  if (!shouldShowPoisAtCurrentZoom()) return 0;
  const viewportBounds = bounds || map.getBounds();
  return getVisiblePoints(viewportBounds, 0).length;
}

function updateVisiblePoiCountStatus(count) {
  const statusEl = document.getElementById('visiblePoiCountStatus');
  if (!statusEl) return;
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  statusEl.textContent = `Visible POIs: ${safeCount}`;
}

export function clearPoiLayers() {
  poiCluster.clearLayers();
  poiPlain.clearLayers();
  if (map.hasLayer(poiPlain)) map.removeLayer(poiPlain);
  if (map.hasLayer(poiCluster)) map.removeLayer(poiCluster);
  renderedMode = null;
  renderedMarkers = new Map();
}

// Pan or zoom with the same layer group: remove the markers that left the view, add the new ones and
// keep the rest. Keeping them is what makes panning fast; it also keeps an open popup open and
// the clusters stable (markercluster groups by insertion order, a rebuild could regroup them).
function updateRenderedMarkers(mode, visiblePoints) {
  const next = new Map();
  const toAdd = [];
  for (const point of visiblePoints) {
    if (point?.id == null || next.has(point.id)) continue;
    const existing = renderedMarkers.get(point.id);
    if (existing) {
      refreshRenderedMarker(existing, point);
      next.set(point.id, existing);
      continue;
    }
    const marker = markerFromPoint(point);
    if (!marker) continue;
    toAdd.push(marker);
    next.set(point.id, marker);
  }
  const toRemove = [];
  renderedMarkers.forEach((marker, id) => {
    if (!next.has(id)) toRemove.push(marker);
  });
  if (mode === 'cluster') {
    if (toRemove.length) poiCluster.removeLayers(toRemove);
    if (toAdd.length) {
      clusterAddPending = true;
      poiCluster.addLayers(toAdd);
    }
  } else {
    toRemove.forEach((marker) => poiPlain.removeLayer(marker));
    toAdd.forEach((marker) => poiPlain.addLayer(marker));
  }
  renderedMarkers = next;
}

// incremental: only the view changed (pan/zoom). Anything else (data, filters, settings, route)
// rebuilds the layer from scratch.
function renderWithMode(mode, { incremental = false } = {}) {
  const normalizedMode = mode === 'cluster' ? 'cluster' : 'plain';
  if (!map) return;

  const bounds = map.getBounds();
  const paddingPx = normalizedMode === 'cluster' ? 300 : 0;
  renderCounter++;

  const visiblePoints = getVisiblePoints(bounds, paddingPx);

  const canUpdate = incremental && renderedMode === normalizedMode && visiblePoints.length
    && !(normalizedMode === 'cluster' && clusterAddPending);
  if (canUpdate) {
    updateRenderedMarkers(normalizedMode, visiblePoints);
    pruneMarkerCache();
    return;
  }

  poiCluster.clearLayers();
  poiPlain.clearLayers();
  renderedMode = null;
  renderedMarkers = new Map();

  if (!visiblePoints.length) {
    if (map.hasLayer(poiPlain)) map.removeLayer(poiPlain);
    if (map.hasLayer(poiCluster)) map.removeLayer(poiCluster);
    pruneMarkerCache();
    return;
  }

  const remember = (pt, marker) => {
    if (!renderedMarkers.has(pt.id)) renderedMarkers.set(pt.id, marker);
  };
  if (normalizedMode === 'cluster') {
    const markers = [];
    visiblePoints.forEach((pt) => {
      const marker = markerFromPoint(pt);
      if (!marker) return;
      markers.push(marker);
      remember(pt, marker);
    });
    clusterAddPending = true;
    poiCluster.addLayers(markers);
    if (!map.hasLayer(poiCluster)) map.addLayer(poiCluster);
    if (map.hasLayer(poiPlain)) map.removeLayer(poiPlain);
  } else {
    visiblePoints.forEach((pt) => {
      const marker = markerFromPoint(pt);
      if (!marker) return;
      poiPlain.addLayer(marker);
      remember(pt, marker);
    });
    if (!map.hasLayer(poiPlain)) map.addLayer(poiPlain);
    if (map.hasLayer(poiCluster)) map.removeLayer(poiCluster);
  }
  renderedMode = normalizedMode;

  pruneMarkerCache();
}

export function renderPois(pointsArray) {
  activePoints = Array.isArray(pointsArray) ? pointsArray : [];
  rebuildGridIndex(activePoints);
  updateClusteringForViewport();
}

export function updateClusteringForViewport({ viewportOnly = false } = {}) {
  if (!map) return;
  window.MunchiesMap3D?.notifyDataChanged?.();
  if (!shouldShowPoisAtCurrentZoom()) {
    updateVisiblePoiCountStatus(0);
    clearPoiLayers();
    if (!zoomHintActive) {
      showMapToast('Zoom in to see POIs.');
      zoomHintActive = true;
    }
    return;
  }
  zoomHintActive = false;
  const bounds = map.getBounds();
  const visibleCount = getVisiblePoiCount(bounds);
  updateVisiblePoiCountStatus(visibleCount);
  const nextMode = visibleCount > viewportClusterThreshold ? 'cluster' : 'plain';
  renderWithMode(nextMode, { incremental: viewportOnly });
}

export const debouncedViewportUpdate = debounce(() => updateClusteringForViewport({ viewportOnly: true }), CLUSTER_DEBOUNCE_MS);
