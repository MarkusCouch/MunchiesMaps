// Offline route packages: save, load, delete and render a saved route.
import {
  DEFAULT_GPX_RADIUS_KM, OFFLINE_CONTEXT_TILE_ZOOM, OFFLINE_PACKAGE_VERSION, OFFLINE_TILE_CACHE_NAME,
  OFFLINE_TILE_CORRIDOR_BUFFER_TILES, OFFLINE_TILE_SNAPSHOT_ZOOM
} from './config.js';
import { map } from './map.js';
import { appState, filterState, gpxState, poiVisibilityState } from './state.js';
import { computeExpandedBBox, computeLatLngBBox, downsamplePoints } from './geo.js';
import { activeBaseLayer, applyTheme, baseLayers, setActiveBaseLayer } from './theme.js';
import { showMapToast } from './ui.js';
import { markerLabel } from './icons.js';
import { categoryLabelMap, collectRoutePois, regionIdsInManifestOrder, regionOfPoint } from './data.js';
import { activePoints, clearPoiLayers, markerCache, rebuildGridIndex, setActivePoints } from './poi-layer.js';
import {
  getCurrentFavoritePoiIdsArray, getRouteTrimFields, restoreFavoritePoiIds, setRouteTrimKm,
  updatePoiHideControlsVisibility
} from './poi-visibility.js';
import {
  applyRouteFitBounds, computeRouteLengthKm, fitMapToGpxTrack, gpxBBoxToLatLngBounds, handleGpxApply,
  refreshGpxKilometerMarkersForZoom, refreshGpxUiState, refreshRouteDependentClustering,
  renderGpxTrack, setCurrentKmMarkerRenderKey, setGpxUiMode,
  syncPoiZoomForRouteView, syncRouteClusterThresholdToVisible
} from './route.js';
import {
  getCachedGpxRoute, getMostRecentSavedRoute, GPX_CACHE_STORAGE_KEY, listSavedOfflineRoutes,
  setCachedGpxRoute
} from './route-storage.js';
import {
  buildGridTexturePackage, getEffectiveOfflineMapDetailPreset, getOfflineMapDetailSetting,
  tryBuildTileSnapshotTexture
} from './offline-tiles.js';
import { buildGpxExport } from './export.js';

export let activeOfflineRouteId = null;
export function setActiveOfflineRouteId(value) { activeOfflineRouteId = value; }
export let activeRouteSource = null;
export function setActiveRouteSource(value) { activeRouteSource = value; }

function buildRawGpxFromTrackLatLngs() {
  const track = Array.isArray(appState.gpxTrackLatLngs)
    ? appState.gpxTrackLatLngs.filter((pt) => Number.isFinite(pt?.lat) && Number.isFinite(pt?.lng))
    : [];
  if (!track.length) return '';
  const xml = buildGpxExport(track, []);
  return typeof xml === 'string' ? xml.trim() : '';
}

function freezePoiForOffline(point) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return null;
  const props = point.propsRef || {};
  return {
    id: String(point.id || '').trim() || null,
    lat: point.lat,
    lng: point.lng,
    category: point.categoryId || 'default',
    properties: {
      name: props.name || '',
      description: props.description || '',
      opening_hours: props.opening_hours || '',
      access: props.access || '',
      operator: props.operator || '',
      fee: props.fee || '',
      website: props.website || '',
      url: props.url || '',
      cuisine: props.cuisine || '',
      brand: props.brand || '',
      phone: props.phone || '',
      chain: props.chain || '',
      shelter_type: props.shelter_type || '',
      covered: props.covered || '',
      bench: props.bench || '',
      table: props.table || '',
      capacity: props.capacity || ''
    }
  };
}

/** Stored POIs of both lists, each id once (the first list wins). */
function mergeStoredPois(first, second) {
  const byId = new Map();
  const unnamed = [];
  [...(Array.isArray(first) ? first : []), ...(Array.isArray(second) ? second : [])].forEach((poi) => {
    if (!poi) return;
    if (poi.id == null) unnamed.push(poi);
    else if (!byId.has(poi.id)) byId.set(poi.id, poi);
  });
  return [...byId.values(), ...unnamed];
}

/** The package has an offline map of real tiles (not only the grid drawn without a map). */
function hasTileTexture(pkg) {
  return pkg?.mapTexture?.type === 'tiles' && Array.isArray(pkg.mapTexture.tiles) && pkg.mapTexture.tiles.length > 0;
}

/**
 * Builds the package of the current route. `reuse` (offline, the saved package of this route): its
 * offline map and POIs are kept, as neither can be downloaded now; the POIs on the map are added.
 * @param {string} rawText
 * @param {{ onProgress?: (progress: any) => void, reuse?: OfflineRoutePackage | null }} [options]
 * @returns {Promise<{ pkg: OfflineRoutePackage, failedRegions: string[], tilesFailed: boolean } | null>}
 */
async function buildOfflineRoutePackage(rawText, { onProgress, reuse = null } = {}) {
  const latlngs = (appState.gpxTrackLatLngs || []).map((pt) => [pt.lat ?? pt[0], pt.lng ?? pt[1]]).filter((pt) => Number.isFinite(pt[0]) && Number.isFinite(pt[1]));
  if (!latlngs.length) return null;
  let pois;
  let regions;
  let failedRegions = [];
  if (reuse) {
    pois = mergeStoredPois(reuse.pois, activePoints.map(freezePoiForOffline));
    regions = regionIdsInManifestOrder(new Set(pois.map(regionOfPoint).filter(Boolean)));
  } else {
    // All POIs along the route, not only those of the regions in view (collectRoutePois).
    const collected = await collectRoutePois({ onProgress: (progress) => onProgress?.({ phase: 'pois', ...progress }) });
    pois = collected.points.map(freezePoiForOffline).filter(Boolean);
    regions = collected.regions;
    failedRegions = collected.failedRegions;
  }
  const routeBBox = computeLatLngBBox(latlngs);
  const detail = getOfflineMapDetailSetting();
  const preset = getEffectiveOfflineMapDetailPreset(detail);
  const snapshotZoom = Number.isFinite(preset.snapshotZoom)
    ? preset.snapshotZoom
    : OFFLINE_TILE_SNAPSHOT_ZOOM;
  let mapTexture = buildGridTexturePackage();
  let tilesFailed = false;
  if (reuse) {
    mapTexture = reuse.mapTexture || buildGridTexturePackage();
  } else if (!preset.enabled) {
    mapTexture.detail = detail;
    mapTexture.snapshotZoom = null;
  } else {
    mapTexture = await tryBuildTileSnapshotTexture(routeBBox, {
      latlngs,
      enabled: Boolean(preset.enabled),
      snapshotZoom,
      corridorBufferTiles: Number.isFinite(preset.corridorBufferTiles)
        ? preset.corridorBufferTiles
        : OFFLINE_TILE_CORRIDOR_BUFFER_TILES,
      onProgress
    });
    if (!mapTexture || mapTexture.type !== 'tiles' || !Array.isArray(mapTexture.tiles) || !mapTexture.tiles.length) {
      // Tiles were asked for, but not one could be downloaded (no network, even if the browser
      // thinks it is online).
      tilesFailed = true;
      mapTexture = buildGridTexturePackage();
      mapTexture.detail = detail;
      mapTexture.snapshotZoom = null;
    } else {
      mapTexture.detail = detail;
      mapTexture.snapshotZoom = mapTexture.snapshotZoom ?? mapTexture.baseZoom ?? snapshotZoom;
    }
  }
  const pkg = {
    id: `route-${Date.now().toString(36)}`,
    createdAt: Date.now(),
    version: OFFLINE_PACKAGE_VERSION,
    route: {
      gpxRaw: rawText || '',
      latlngs,
      bbox: routeBBox,
      radius: gpxState.radiusMeters
    },
    view: { center: [map.getCenter().lat, map.getCenter().lng], zoom: map.getZoom() },
    filters: {
      categories: Array.from(filterState.kategorien || []),
      // The regions the stored POIs come from (metadata, not read back).
      regions
    },
    hiddenPoiIds: Array.from(poiVisibilityState.hiddenPoiIds || []),
    favoritePoiIds: getCurrentFavoritePoiIdsArray(),
    ...getRouteTrimFields(),
    pois,
    mapTexture,
    offlineSaveMeta: reuse?.offlineSaveMeta || {
      detail,
      snapshotZoom: preset.enabled ? snapshotZoom : null,
      iosSafeMode: Boolean(preset.iosSafeMode)
    }
  };
  return { pkg, failedRegions, tilesFailed };
}

/**
 * Deletes every saved route package except `keptPkg`, with the tiles they stored in Cache Storage.
 * Only called once `keptPkg` is written, so a failed save never leaves the user without a route.
 * @param {OfflineRoutePackage} keptPkg
 * @param {OfflineRoutePackage[]} previousRows the saved routes before the save (the localStorage
 *   fallback has already replaced them, but their cached tile URLs may still need deleting)
 */
async function deleteOtherOfflineRoutesAndTiles(keptPkg, previousRows) {
  // Packages of this version keep their tiles inline (dataUrl); only older ones referenced tile URLs
  // in the tile cache. Never delete a URL that the kept package still uses.
  const keptTileUrls = new Set((Array.isArray(keptPkg?.mapTexture?.tiles) ? keptPkg.mapTexture.tiles : [])
    .map((tile) => tile?.url)
    .filter(Boolean));
  const rows = await listSavedOfflineRoutes();
  // Not listed: the store wrote it somewhere else (localStorage fallback after an IndexedDB error).
  if (!rows.some((row) => row.id === keptPkg.id)) {
    console.warn('[offline-route] new package not listed, older saved routes kept');
    return;
  }
  const others = new Map();
  [...previousRows, ...rows].forEach((row) => {
    if (row?.id && row.id !== keptPkg.id) others.set(row.id, row);
  });
  for (const row of others.values()) {
    if (row.mapTexture?.tiles?.length) {
      await deleteOfflineTilesForPackage(row, { keepUrls: keptTileUrls }).catch(() => {});
    }
    await window.offlineRouteStore.deleteOfflineRoute(row.id);
  }
}

function isQuotaError(err) {
  return err?.name === 'QuotaExceededError' || err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err?.code === 22;
}

/** @param {{ onProgress?: (progress: any) => void }} [options] */
export async function saveCurrentRouteToCache({ onProgress } = {}) {
  if (!appState.hasImportedGpx) return { ok: false, reason: 'no-route' };
  const rawText = (typeof gpxState.rawText === 'string' && gpxState.rawText.trim()) ? gpxState.rawText.trim() : buildRawGpxFromTrackLatLngs();
  if (!rawText) return { ok: false, reason: 'no-raw-gpx' };
  const previousRows = await listSavedOfflineRoutes();
  const hasPreviousRoute = previousRows.length > 0;
  // Offline, no map tiles and POI data can be downloaded. The saved package of this route keeps its
  // offline map and POIs; a saved offline map of another route is never replaced by one without tiles.
  let reuse = null;
  if (navigator.onLine === false) {
    reuse = previousRows.find((row) => String(row?.route?.gpxRaw || '').trim() === rawText) || null;
    if (!reuse && previousRows.some(hasTileTexture)) return { ok: false, reason: 'offline-kept', hasPreviousRoute };
  }
  try {
    // The previous package stays until the new one is written: building can fail (tiles, memory)
    // and so can writing (storage quota).
    const built = await buildOfflineRoutePackage(rawText, { onProgress, reuse });
    if (!built) return { ok: false, reason: 'package-failed' };
    const { pkg, failedRegions, tilesFailed } = built;
    // No map tile could be downloaded although the browser reported a network: as offline, the saved
    // offline map of this route is kept (with its POIs), and one of another route is not replaced.
    let keptOfflineMap = Boolean(reuse);
    if (tilesFailed) {
      const sameRoute = previousRows.find((row) => hasTileTexture(row) && String(row?.route?.gpxRaw || '').trim() === rawText);
      if (sameRoute) {
        pkg.mapTexture = sameRoute.mapTexture;
        pkg.offlineSaveMeta = sameRoute.offlineSaveMeta || pkg.offlineSaveMeta;
        pkg.pois = mergeStoredPois(pkg.pois, sameRoute.pois);
        pkg.filters.regions = regionIdsInManifestOrder(new Set(pkg.pois.map(regionOfPoint).filter(Boolean)));
        keptOfflineMap = true;
      } else if (previousRows.some(hasTileTexture)) {
        return { ok: false, reason: 'tiles-failed-kept', hasPreviousRoute };
      }
    }
    let stored;
    try {
      stored = await window.offlineRouteStore.saveOfflineRoute(pkg, { replace: true });
    } catch (err) {
      // IndexedDB is full. The previous route stays; deleting it frees the room.
      if (isQuotaError(err)) return { ok: false, reason: 'quota-exceeded', hasPreviousRoute };
      throw err;
    }
    // false: the localStorage fallback (no IndexedDB) has no room even for this package alone.
    if (stored === false) return { ok: false, reason: 'storage-failed', hasPreviousRoute };
    const cachedCopy = setCachedGpxRoute({
      gpxRaw: rawText,
      hiddenPoiIds: Array.from(poiVisibilityState.hiddenPoiIds || []),
      favoritePoiIds: getCurrentFavoritePoiIdsArray(),
      savedAt: new Date().toISOString(),
      offlineRouteId: pkg.id || null,
      ...getRouteTrimFields()
    });
    if (!cachedCopy) {
      // A long track does not fit into localStorage. The package holds the whole route; without the
      // cached copy, the next start loads the most recent package instead of an older cached route.
      localStorage.removeItem(GPX_CACHE_STORAGE_KEY);
    }
    activeOfflineRouteId = pkg.id;
    activeRouteSource = 'offline-route-package';
    // One saved route at a time: the older packages go only now.
    try {
      await deleteOtherOfflineRoutesAndTiles(pkg, previousRows);
    } catch (err) {
      console.warn('[offline-route] could not delete older saved routes', err);
    }
    // Everything (route, hidden POIs, favorites, hidden first / last km) is persisted now. With POIs
    // of some regions missing, the route tools keep offering to save again ("Update saved route").
    poiVisibilityState.unsavedChanges = failedRegions.length > 0;
    await listSavedOfflineRoutes();
    setGpxUiMode('cache-found');
    refreshGpxUiState();
    const detail = pkg.mapTexture?.detail || getOfflineMapDetailSetting();
    return {
      ok: true,
      id: pkg.id,
      tileCount: pkg.mapTexture?.tiles?.length || 0,
      routeTileCount: pkg.mapTexture?.routeTileCount || 0,
      contextTileCount: pkg.mapTexture?.contextTileCount || 0,
      totalBytes: pkg.mapTexture?.totalBytes || 0,
      textureType: pkg.mapTexture?.type || 'grid',
      detail,
      snapshotZoom: pkg.mapTexture?.snapshotZoom || pkg.mapTexture?.baseZoom || null,
      iosSafeMode: Boolean(pkg.offlineSaveMeta?.iosSafeMode),
      // Regions whose POIs could not be loaded (their POIs may be missing), and whether the offline
      // map of the saved package was kept because the app is offline.
      failedAreas: failedRegions.length,
      keptOfflineMap,
      // Tiles were asked for but none could be downloaded (the map was kept or left out).
      tilesFailed
    };
  } catch (err) {
    console.error('[offline-route] save failed', err);
    return { ok: false, reason: err?.message || 'unknown' };
  }
}

export let offlineTextureLayer = null;
function clearOfflineTexture() {
  if (offlineTextureLayer) {
    map.removeLayer(offlineTextureLayer);
    offlineTextureLayer = null;
  }
  map.getContainer().style.background = '';
  map.getContainer().style.backgroundSize = '';
}

function redrawOfflineTilesSoon() {
  requestAnimationFrame(() => {
    if (offlineTextureLayer?.redraw) offlineTextureLayer.redraw();
    if (map?.invalidateSize) map.invalidateSize(false);
    setTimeout(() => {
      if (offlineTextureLayer?.redraw) offlineTextureLayer.redraw();
    }, 250);
  });
}

function loadImageFromDataUrl(dataUrl) {
  return new Promise((resolve) => {
    if (!dataUrl) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function applyOfflineTexture(pkg) {
  if (navigator.onLine) {
    clearOfflineTexture();
    return;
  }
  map.getContainer().dataset.offlineTileMode = 'none';
  clearOfflineTexture();
  if (!pkg?.mapTexture || pkg.mapTexture.type !== 'tiles' || !Array.isArray(pkg.mapTexture.tiles) || pkg.mapTexture.tiles.length === 0) {
    map.getContainer().dataset.offlineTileMode = 'fallback';
    map.getContainer().style.background = 'radial-gradient(circle at 25% 25%, rgba(255,255,255,0.18), transparent 35%), linear-gradient(90deg, rgba(255,255,255,0.18) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.18) 1px, transparent 1px), #3b4252';
    map.getContainer().style.backgroundSize = 'auto, 32px 32px, 32px 32px, auto';
    return;
  }
  const hasDataUrlTiles = pkg.mapTexture.tiles.some((tile) => typeof tile?.dataUrl === 'string' && tile.dataUrl.startsWith('data:image/'));
  const hasOnlyUrlTiles = pkg.mapTexture.tiles.some((tile) => tile?.url) && !hasDataUrlTiles;
  if (!hasDataUrlTiles || hasOnlyUrlTiles) {
    showMapToast('Saved route uses an old offline map format. Please save it again.');
    map.getContainer().dataset.offlineTileMode = 'fallback';
    map.getContainer().style.background = 'radial-gradient(circle at 25% 25%, rgba(255,255,255,0.18), transparent 35%), linear-gradient(90deg, rgba(255,255,255,0.18) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.18) 1px, transparent 1px), #3b4252';
    map.getContainer().style.backgroundSize = 'auto, 32px 32px, 32px 32px, auto';
    return;
  }
  map.getContainer().dataset.offlineTileMode = 'tiles';
  const routeTileMap = new Map();
  const contextTileMap = new Map();
  (pkg.mapTexture.tiles || []).forEach((tile) => {
    if (!tile?.dataUrl) return;
    const key = `${tile.z}/${tile.x}/${tile.y}`;
    const role = tile.role || 'route';
    if (role === 'context') {
      contextTileMap.set(key, tile.dataUrl);
    } else {
      routeTileMap.set(key, tile.dataUrl);
    }
  });
  const routeZoom = Number(pkg.mapTexture.snapshotZoom)
    || Number(pkg.mapTexture.baseZoom)
    || OFFLINE_TILE_SNAPSHOT_ZOOM;
  const contextZoom = Number(pkg.mapTexture.contextZoom)
    || OFFLINE_CONTEXT_TILE_ZOOM;
  const drawFallbackGrid = (ctx, size, color = (pkg.mapTexture.fallbackColor || '#3b4252')) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, 0, size, size);
    const step = Math.max(16, Math.floor(size / 4));
    ctx.beginPath();
    for (let i = step; i < size; i += step) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
    }
    ctx.stroke();
  };
  async function drawContextBaseForTile(ctx, coords, size, contextTiles, contextTileZoom) {
    drawFallbackGrid(ctx, size);

    if (!Number.isFinite(contextTileZoom)) return false;

    if (coords.z === contextTileZoom) {
      const dataUrl = contextTiles.get(`${contextTileZoom}/${coords.x}/${coords.y}`);
      const img = await loadImageFromDataUrl(dataUrl);
      if (!img) return false;
      ctx.drawImage(img, 0, 0, size, size);
      return true;
    }

    if (coords.z > contextTileZoom) {
      const delta = coords.z - contextTileZoom;
      const scale = 2 ** delta;
      const parentX = Math.floor(coords.x / scale);
      const parentY = Math.floor(coords.y / scale);
      const key = `${contextTileZoom}/${parentX}/${parentY}`;
      const dataUrl = contextTiles.get(key);
      const img = await loadImageFromDataUrl(dataUrl);
      if (!img) return false;

      const srcSize = size / scale;
      const srcX = (coords.x % scale) * srcSize;
      const srcY = (coords.y % scale) * srcSize;

      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, size, size);
      return true;
    }

    if (coords.z < contextTileZoom) {
      const delta = contextTileZoom - coords.z;
      const scale = 2 ** delta;
      if (scale > 8) return false;

      const startX = coords.x * scale;
      const startY = coords.y * scale;
      const childSize = size / scale;
      let drewAny = false;

      for (let dx = 0; dx < scale; dx += 1) {
        for (let dy = 0; dy < scale; dy += 1) {
          const key = `${contextTileZoom}/${startX + dx}/${startY + dy}`;
          const dataUrl = contextTiles.get(key);
          if (!dataUrl) continue;
          const img = await loadImageFromDataUrl(dataUrl);
          if (!img) continue;

          ctx.drawImage(img, dx * childSize, dy * childSize, childSize, childSize);
          drewAny = true;
        }
      }

      return drewAny;
    }

    return false;
  }

  async function drawRouteOverlayForTile(ctx, coords, size, routeTiles, routeTileZoom) {
    if (!Number.isFinite(routeTileZoom)) return false;

    if (coords.z === routeTileZoom) {
      const dataUrl = routeTiles.get(`${routeTileZoom}/${coords.x}/${coords.y}`);
      const img = await loadImageFromDataUrl(dataUrl);
      if (!img) return false;
      ctx.drawImage(img, 0, 0, size, size);
      return true;
    }

    if (coords.z > routeTileZoom) {
      const delta = coords.z - routeTileZoom;
      const scale = 2 ** delta;
      const parentX = Math.floor(coords.x / scale);
      const parentY = Math.floor(coords.y / scale);
      const key = `${routeTileZoom}/${parentX}/${parentY}`;
      const dataUrl = routeTiles.get(key);
      const img = await loadImageFromDataUrl(dataUrl);
      if (!img) return false;

      const srcSize = size / scale;
      const srcX = (coords.x % scale) * srcSize;
      const srcY = (coords.y % scale) * srcSize;

      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, size, size);
      return true;
    }

    if (coords.z < routeTileZoom) {
      const delta = routeTileZoom - coords.z;
      const scale = 2 ** delta;
      if (scale > 8) return false;

      const startX = coords.x * scale;
      const startY = coords.y * scale;
      const childSize = size / scale;
      let drewAny = false;

      for (let dx = 0; dx < scale; dx += 1) {
        for (let dy = 0; dy < scale; dy += 1) {
          const key = `${routeTileZoom}/${startX + dx}/${startY + dy}`;
          const dataUrl = routeTiles.get(key);
          if (!dataUrl) continue;
          const img = await loadImageFromDataUrl(dataUrl);
          if (!img) continue;

          ctx.drawImage(img, dx * childSize, dy * childSize, childSize, childSize);
          drewAny = true;
        }
      }

      return drewAny;
    }

    return false;
  }

  offlineTextureLayer = L.gridLayer({
    tileSize: Number(pkg.mapTexture.tileSize) || 256,
    noWrap: false,
    opacity: 1
  });
  offlineTextureLayer.createTile = function createTile(coords, done) {
    const size = Number(pkg.mapTexture.tileSize) || 256;
    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = size;
    tileCanvas.height = size;
    const ctx = tileCanvas.getContext('2d');
    (async () => {
      drawFallbackGrid(ctx, size);

      await drawContextBaseForTile(ctx, coords, size, contextTileMap, contextZoom);
      await drawRouteOverlayForTile(ctx, coords, size, routeTileMap, routeZoom);

      done?.(null, tileCanvas);
    })().catch((err) => {
      console.warn('[offline-tiles] createTile failed', err);
      drawFallbackGrid(ctx, size);
      done?.(null, tileCanvas);
    });
    return tileCanvas;
  };
  offlineTextureLayer.addTo(map);
  if (offlineTextureLayer.bringToBack) {
    offlineTextureLayer.bringToBack();
  }
  redrawOfflineTilesSoon();
}

/** @param {OfflineRoutePackage} pkg @param {{ keepUrls?: Set<string> }} [options] */
async function deleteOfflineTilesForPackage(pkg, { keepUrls = new Set() } = {}) {
  const tiles = Array.isArray(pkg?.mapTexture?.tiles) ? pkg.mapTexture.tiles : [];
  if (!tiles.length || !('caches' in window)) return { deleted: 0, total: 0 };

  const cache = await caches.open(OFFLINE_TILE_CACHE_NAME);
  let deleted = 0;
  const urlTiles = tiles.filter((tile) => tile?.url && !keepUrls.has(tile.url));

  for (const tile of urlTiles) {
    const ok = await cache.delete(tile.url, { ignoreVary: true });
    if (ok) deleted += 1;
  }

  return {
    deleted,
    total: urlTiles.length
  };
}

function fitMapToOfflineRoutePackage(pkg, { padding = 28, maxZoom = 14 } = {}) {
  const expandedBounds = gpxBBoxToLatLngBounds(gpxState.bbox);
  if (expandedBounds) {
    return applyRouteFitBounds(expandedBounds, { padding, maxZoom });
  }
  const latlngs = Array.isArray(pkg?.route?.latlngs)
    ? pkg.route.latlngs
      .map(([lat, lng]) => L.latLng(lat, lng))
      .filter((ll) => Number.isFinite(ll.lat) && Number.isFinite(ll.lng))
    : [];
  if (!latlngs.length) return false;
  const bounds = L.latLngBounds(latlngs);
  if (!bounds.isValid()) return false;
  return applyRouteFitBounds(bounds, { padding, maxZoom });
}

export async function loadSavedRouteFromCache() {
  const cached = getCachedGpxRoute();
  if (cached?.gpxRaw) {
    if (cached.offlineRouteId && window.offlineRouteStore) {
      try {
        const pkg = await window.offlineRouteStore.loadOfflineRoute(cached.offlineRouteId);
        if (pkg?.route?.latlngs?.length) {
          if (!Array.isArray(pkg.hiddenPoiIds) || !pkg.hiddenPoiIds.length) {
            pkg.hiddenPoiIds = Array.isArray(cached.hiddenPoiIds) ? cached.hiddenPoiIds : [];
          }
          if (!Array.isArray(pkg.favoritePoiIds) || !pkg.favoritePoiIds.length) {
            pkg.favoritePoiIds = Array.isArray(cached.favoritePoiIds) ? cached.favoritePoiIds : [];
          }
          if (pkg.hidePoisStartKm === undefined && pkg.hidePoisEndKm === undefined) {
            pkg.hidePoisStartKm = cached.hidePoisStartKm;
            pkg.hidePoisEndKm = cached.hidePoisEndKm;
          }
          return renderOfflineRoutePackage(pkg);
        }
      } catch (err) {
        console.warn('[gpx-cache] linked offline package load failed', err);
      }
    }
    activeOfflineRouteId = null;
    await handleGpxApply({
      rawGpxText: cached.gpxRaw,
      skipFitToTrack: false,
      uiModeAfterApply: 'cache-found',
      routeSource: 'gpx-cache',
      hiddenPoiIds: Array.isArray(cached.hiddenPoiIds) ? cached.hiddenPoiIds : [],
      favoritePoiIds: Array.isArray(cached.favoritePoiIds) ? cached.favoritePoiIds : [],
      hidePoisStartKm: cached.hidePoisStartKm ?? 0,
      hidePoisEndKm: cached.hidePoisEndKm ?? 0
    });
    return true;
  }
  const pkg = await getMostRecentSavedRoute();
  if (!pkg) return false;
  return renderOfflineRoutePackage(pkg);
}

/** Writes the updated saved route; false if the store could not (full storage), so callers can say so. */
async function storeLinkedOfflineRoute(pkg) {
  try {
    return (await window.offlineRouteStore.saveOfflineRoute(pkg)) !== false;
  } catch (err) {
    console.warn('[offline-route] saved route could not be updated', err);
    return false;
  }
}

export async function updateLinkedOfflineRouteHiddenPoiIds(hiddenIds) {
  if (!window.offlineRouteStore) return false;
  const cached = getCachedGpxRoute();
  const offlineRouteId = activeOfflineRouteId || cached?.offlineRouteId || null;
  if (!offlineRouteId) return false;
  const pkg = await window.offlineRouteStore.loadOfflineRoute(offlineRouteId);
  if (!pkg) return false;
  const currentRaw = typeof gpxState.rawText === 'string' ? gpxState.rawText.trim() : '';
  const pkgRaw = typeof pkg?.route?.gpxRaw === 'string' ? pkg.route.gpxRaw.trim() : '';
  if (currentRaw && pkgRaw && currentRaw !== pkgRaw) return false;
  pkg.hiddenPoiIds = Array.from(hiddenIds || []);
  if (!(await storeLinkedOfflineRoute(pkg))) return false;
  await listSavedOfflineRoutes();
  return true;
}

export async function updateLinkedOfflineRouteFavoritePoiIds(favoriteIds) {
  if (!window.offlineRouteStore) return false;
  const cached = getCachedGpxRoute();
  const offlineRouteId = activeOfflineRouteId || cached?.offlineRouteId || null;
  if (!offlineRouteId) return false;
  const pkg = await window.offlineRouteStore.loadOfflineRoute(offlineRouteId);
  if (!pkg) return false;
  const currentRaw = typeof gpxState.rawText === 'string' ? gpxState.rawText.trim() : '';
  const pkgRaw = typeof pkg?.route?.gpxRaw === 'string' ? pkg.route.gpxRaw.trim() : '';
  if (currentRaw && pkgRaw && currentRaw !== pkgRaw) return false;
  pkg.favoritePoiIds = Array.isArray(favoriteIds)
    ? favoriteIds.map(String).filter(Boolean)
    : [];
  if (!(await storeLinkedOfflineRoute(pkg))) return false;
  await listSavedOfflineRoutes();
  return true;
}

/**
 * Stores "Hide first / last … km" in the saved route package of this route: the fields of
 * getRouteTrimFields() (only values > 0), removing the ones that are 0. True only if it stored a
 * change, so an unchanged value cannot turn a failed save of the hidden POIs into "saved".
 * @param {{ hidePoisStartKm?: number, hidePoisEndKm?: number }} trimFields
 */
export async function updateLinkedOfflineRouteTrim(trimFields) {
  if (!window.offlineRouteStore) return false;
  const cached = getCachedGpxRoute();
  const offlineRouteId = activeOfflineRouteId || cached?.offlineRouteId || null;
  if (!offlineRouteId) return false;
  const pkg = await window.offlineRouteStore.loadOfflineRoute(offlineRouteId);
  if (!pkg) return false;
  const currentRaw = typeof gpxState.rawText === 'string' ? gpxState.rawText.trim() : '';
  const pkgRaw = typeof pkg?.route?.gpxRaw === 'string' ? pkg.route.gpxRaw.trim() : '';
  if (currentRaw && pkgRaw && currentRaw !== pkgRaw) return false;
  const before = [pkg.hidePoisStartKm, pkg.hidePoisEndKm];
  delete pkg.hidePoisStartKm;
  delete pkg.hidePoisEndKm;
  Object.assign(pkg, trimFields);
  if (pkg.hidePoisStartKm === before[0] && pkg.hidePoisEndKm === before[1]) return false;
  if (!(await storeLinkedOfflineRoute(pkg))) return false;
  await listSavedOfflineRoutes();
  return true;
}

export async function autoLoadSavedRouteWhenOffline() {
  if (navigator.onLine !== false) return false;
  if (!window.offlineRouteStore) return false;
  if (appState.hasImportedGpx) return false;

  try {
    const pkg = await getMostRecentSavedRoute();
    if (!pkg) return false;

    const ok = renderOfflineRoutePackage(pkg);
    if (ok) {
      showMapToast('Saved route loaded for offline use.');
      return true;
    }

    console.warn('[offline-route] auto-load failed: invalid package');
    return false;
  } catch (err) {
    console.warn('[offline-route] auto-load failed', err);
    return false;
  }
}

export async function clearSavedRouteCache() {
  localStorage.removeItem(GPX_CACHE_STORAGE_KEY);
  const pkg = await getMostRecentSavedRoute();
  if (pkg) {
    await window.offlineRouteStore.deleteOfflineRoute(pkg.id);
  }
  activeOfflineRouteId = null;
  activeRouteSource = null;
  await listSavedOfflineRoutes();
  setGpxUiMode('standard');
  refreshGpxUiState();
}

function renderOfflineRoutePackage(pkg) {
  if (!pkg?.route?.latlngs?.length) return false;
  activeOfflineRouteId = pkg.id || null;
  activeRouteSource = 'offline-route-package';
  const shouldUseOfflineTexture = navigator.onLine === false;
  const hasTileTexture = pkg?.mapTexture?.type === 'tiles' && Array.isArray(pkg?.mapTexture?.tiles) && pkg.mapTexture.tiles.length > 0;
  if (shouldUseOfflineTexture) {
    Object.values(baseLayers || {}).forEach((layer) => {
      if (layer && map.hasLayer(layer)) map.removeLayer(layer);
    });
    if (activeBaseLayer && map.hasLayer(activeBaseLayer)) {
      map.removeLayer(activeBaseLayer);
    }
    setActiveBaseLayer(null);
  } else {
    clearOfflineTexture();
    applyTheme(document.documentElement.dataset.theme === 'dark');
  }
  clearPoiLayers();
  markerCache.clear();
  gpxState.active = true;
  gpxState.rawText = pkg.route.gpxRaw || '';
  gpxState.radiusMeters = Number(pkg.route.radius) || (DEFAULT_GPX_RADIUS_KM * 1000);
  poiVisibilityState.hiddenPoiIds = new Set(Array.isArray(pkg.hiddenPoiIds) ? pkg.hiddenPoiIds : []);
  poiVisibilityState.hideModeActive = false;
  poiVisibilityState.hideMultipleActive = false;
  poiVisibilityState.showHiddenActive = false;
  restoreFavoritePoiIds(Array.isArray(pkg.favoritePoiIds) ? pkg.favoritePoiIds : [], { refreshMap: false });
  poiVisibilityState.unsavedChanges = false;
  appState.hasImportedGpx = true;
  appState.clusterThresholdManual = false;
  appState.clusterThresholdAutoDirty = true;
  appState.isOfflineMode = shouldUseOfflineTexture;
  appState.gpxTrackLatLngs = pkg.route.latlngs.map(([lat, lng]) => L.latLng(lat, lng));
  gpxState.points = appState.gpxTrackLatLngs.map((ll) => ({ lat: ll.lat, lon: ll.lng }));
  gpxState.sampledPoints = downsamplePoints(gpxState.points);
  gpxState.bbox = computeExpandedBBox(gpxState.sampledPoints, gpxState.radiusMeters);
  // Once the track of this package is in place: "Hide first / last … km" is measured along it.
  setRouteTrimKm(pkg.hidePoisStartKm, pkg.hidePoisEndKm);
  updatePoiHideControlsVisibility();
  map.setMinZoom(0);
  map.setMaxZoom(19);

  const trackGeoJson = {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: pkg.route.latlngs.map(([lat, lng]) => [lng, lat])
      },
      properties: {}
    }]
  };
  renderGpxTrack(trackGeoJson);
  const offlinePois = Array.isArray(pkg.pois) ? pkg.pois : [];
  setActivePoints(offlinePois.map((poi, index) => {
    const lat = Number(poi?.lat);
    const lng = Number(poi?.lng);
    const categoryId = poi?.category || 'default';
    const normalizedId = String(poi?.id || '').trim();
    return {
      id: normalizedId || `offline-${index}-${categoryId}-${lat.toFixed(6)}-${lng.toFixed(6)}`,
      lat,
      lng,
      categoryId,
      propsRef: {
        ...(poi?.properties || {}),
        categoryId,
        categoryLabel: categoryLabelMap[categoryId] || markerLabel(categoryId, poi?.properties || {})
      }
    };
  }).filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng)));
  rebuildGridIndex(activePoints);

  let hasFittedToRoute;
  if (shouldUseOfflineTexture && hasTileTexture) {
    applyOfflineTexture(pkg);
    hasFittedToRoute = fitMapToOfflineRoutePackage(pkg);
    offlineTextureLayer?.redraw?.();
    map.invalidateSize(false);
  } else if (shouldUseOfflineTexture) {
    applyOfflineTexture(pkg);
    hasFittedToRoute = fitMapToOfflineRoutePackage(pkg);
    offlineTextureLayer?.redraw?.();
    map.invalidateSize(false);
  } else {
    clearOfflineTexture();
    applyTheme(document.documentElement.dataset.theme === 'dark');
    hasFittedToRoute = fitMapToOfflineRoutePackage(pkg);
    if (!hasFittedToRoute) {
      if (Array.isArray(pkg.view?.center) && Number.isFinite(pkg.view.center[0]) && Number.isFinite(pkg.view.center[1])) {
        map.setView(pkg.view.center, Number.isFinite(pkg.view.zoom) ? pkg.view.zoom : 12, { animate: false });
        hasFittedToRoute = true;
      } else {
        hasFittedToRoute = fitMapToGpxTrack({ padding: 28, maxZoom: 16 });
      }
    }
  }
  syncPoiZoomForRouteView();
  syncRouteClusterThresholdToVisible();
  refreshRouteDependentClustering();
  if (hasFittedToRoute) {
    requestAnimationFrame(() => {
      map.invalidateSize(false);
      gpxState.routeLengthKm = computeRouteLengthKm(appState.gpxTrackLatLngs);
      setCurrentKmMarkerRenderKey(null);
      refreshGpxKilometerMarkersForZoom();
      syncRouteClusterThresholdToVisible();
      refreshRouteDependentClustering();
      setTimeout(() => {
        syncRouteClusterThresholdToVisible();
        refreshRouteDependentClustering();
      }, 100);
    });
  } else {
    gpxState.routeLengthKm = computeRouteLengthKm(appState.gpxTrackLatLngs);
    setCurrentKmMarkerRenderKey(null);
    refreshGpxKilometerMarkersForZoom();
  }
  setGpxUiMode('cache-found');
  refreshGpxUiState();
  return true;
}
