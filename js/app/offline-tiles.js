// Offline map tiles: tile selection along the route, download, snapshot textures.
import {
  DEFAULT_OFFLINE_MAP_DETAIL, OFFLINE_CONTEXT_BBOX_BUFFER_RATIO, OFFLINE_CONTEXT_TILE_ENABLED,
  OFFLINE_CONTEXT_TILE_ZOOM, OFFLINE_MAP_DETAIL_KEY, OFFLINE_MAP_DETAIL_PRESETS,
  OFFLINE_TILE_CORRIDOR_BUFFER_TILES, OFFLINE_TILE_PROVIDER, OFFLINE_TILE_SNAPSHOT_BUFFER_RATIO,
  OFFLINE_TILE_SNAPSHOT_MAX_TILE_BYTES, OFFLINE_TILE_SNAPSHOT_MAX_TOTAL_BYTES,
  OFFLINE_TILE_SNAPSHOT_MIN_BUFFER_DEG, OFFLINE_TILE_SNAPSHOT_ZOOM
} from './config.js';
import { clamp, fetchWithTimeout } from './util.js';
import { downsamplePoints, lat2tile, lon2tile } from './geo.js';
import { showMapToast } from './ui.js';
import { isIOS } from './popup.js';

export function buildGridTexturePackage() {
  return { type: 'grid', fallbackColor: '#3b4252' };
}

function buildBufferedBoundsFromBBox(routeBBox, bufferRatio = OFFLINE_TILE_SNAPSHOT_BUFFER_RATIO) {
  if (!Array.isArray(routeBBox) || routeBBox.length !== 4) return null;
  const minLat = Number(routeBBox[0]);
  const minLng = Number(routeBBox[1]);
  const maxLat = Number(routeBBox[2]);
  const maxLng = Number(routeBBox[3]);
  if (![minLat, minLng, maxLat, maxLng].every(Number.isFinite)) return null;
  const latSpan = Math.max(Math.abs(maxLat - minLat), OFFLINE_TILE_SNAPSHOT_MIN_BUFFER_DEG);
  const lngSpan = Math.max(Math.abs(maxLng - minLng), OFFLINE_TILE_SNAPSHOT_MIN_BUFFER_DEG);
  const latPad = Math.max(latSpan * Math.max(0, bufferRatio), OFFLINE_TILE_SNAPSHOT_MIN_BUFFER_DEG);
  const lngPad = Math.max(lngSpan * Math.max(0, bufferRatio), OFFLINE_TILE_SNAPSHOT_MIN_BUFFER_DEG);
  const south = clamp(Math.min(minLat, maxLat) - latPad, -85, 85);
  const north = clamp(Math.max(minLat, maxLat) + latPad, -85, 85);
  const west = clamp(Math.min(minLng, maxLng) - lngPad, -180, 180);
  const east = clamp(Math.max(minLng, maxLng) + lngPad, -180, 180);
  return L.latLngBounds(L.latLng(south, west), L.latLng(north, east));
}

function dedupeTileCoords(coordsList = []) {
  const seen = new Set();
  const deduped = [];
  for (const coords of coordsList) {
    const key = `${coords?.z}/${coords?.x}/${coords?.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push({ x: coords.x, y: coords.y, z: coords.z });
  }
  return deduped;
}

function buildTileCoordsForBounds(bounds, zoom) {
  const world = 2 ** zoom;
  const minX = clamp(lon2tile(bounds.getWest(), zoom), 0, world - 1);
  const maxX = clamp(lon2tile(bounds.getEast(), zoom), 0, world - 1);
  const minY = clamp(lat2tile(bounds.getNorth(), zoom), 0, world - 1);
  const maxY = clamp(lat2tile(bounds.getSouth(), zoom), 0, world - 1);
  const center = bounds.getCenter();
  const centerX = lon2tile(center.lng, zoom);
  const centerY = lat2tile(center.lat, zoom);
  const coordsList = [];
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      coordsList.push({ x, y, z: zoom, dist: Math.abs(x - centerX) + Math.abs(y - centerY) });
    }
  }
  coordsList.sort((a, b) => a.dist - b.dist);
  return coordsList.map(({ x, y, z }) => ({ x, y, z }));
}

function getOfflineTileUrl(coords) {
  const subdomains = OFFLINE_TILE_PROVIDER.subdomains || ['a'];
  const subdomain = subdomains[Math.abs(coords.x + coords.y) % subdomains.length];
  return OFFLINE_TILE_PROVIDER.template
    .replace('{s}', subdomain)
    .replace('{z}', String(coords.z))
    .replace('{x}', String(coords.x))
    .replace('{y}', String(coords.y));
}

function getRouteCorridorTileCoords(latlngs, zoom, {
  corridorBufferTiles = 0
} = {}) {
  const points = (Array.isArray(latlngs) ? latlngs : [])
    .map((pt) => L.latLng(pt?.lat ?? pt?.[0], pt?.lng ?? pt?.[1]))
    .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));
  if (!points.length) return [];
  const world = 2 ** zoom;
  const radius = Math.max(0, Math.floor(Number(corridorBufferTiles) || 0));
  const seen = new Set();
  const ordered = [];
  const addLatLngPoint = (latlng) => {
    const tileX = clamp(lon2tile(latlng.lng, zoom), 0, world - 1);
    const tileY = clamp(lat2tile(latlng.lat, zoom), 0, world - 1);
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dy = -radius; dy <= radius; dy += 1) {
        const nx = tileX + dx;
        const ny = tileY + dy;
        if (nx < 0 || ny < 0 || nx >= world || ny >= world) continue;
        const key = `${zoom}/${nx}/${ny}`;
        if (seen.has(key)) continue;
        seen.add(key);
        ordered.push({ x: nx, y: ny, z: zoom });
      }
    }
  };

  const sampled = downsamplePoints(points, 2000);
  for (let idx = 0; idx < sampled.length; idx += 1) {
    const start = sampled[idx];
    addLatLngPoint(start);
    if (idx >= sampled.length - 1) continue;
    const end = sampled[idx + 1];
    const tileAX = clamp(lon2tile(start.lng, zoom), 0, world - 1);
    const tileAY = clamp(lat2tile(start.lat, zoom), 0, world - 1);
    const tileBX = clamp(lon2tile(end.lng, zoom), 0, world - 1);
    const tileBY = clamp(lat2tile(end.lat, zoom), 0, world - 1);
    const steps = Math.max(
      Math.abs(tileBX - tileAX),
      Math.abs(tileBY - tileAY),
      1
    );
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const lat = start.lat + ((end.lat - start.lat) * t);
      const lng = start.lng + ((end.lng - start.lng) * t);
      addLatLngPoint(L.latLng(lat, lng));
    }
  }
  return ordered;
}

function estimateDataUrlBytes(dataUrl) {
  if (typeof dataUrl !== 'string') return 0;
  const payload = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
  return Math.ceil((payload.length * 3) / 4);
}

async function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => resolve('');
    fr.readAsDataURL(blob);
  });
}

async function tileUrlToDataUrlViaImage(url, size = 256, timeoutMs = 10000) {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve({ ok: false, dataUrl: '', reason: 'image-timeout' });
    }, timeoutMs);

    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    img.onload = () => {
      if (done) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          done = true;
          clearTimeout(timer);
          resolve({ ok: false, dataUrl: '', reason: 'canvas-context-unavailable' });
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/png');
        done = true;
        clearTimeout(timer);
        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
          resolve({ ok: true, dataUrl, reason: 'image-canvas' });
        } else {
          resolve({ ok: false, dataUrl: '', reason: 'invalid-canvas-dataurl' });
        }
      } catch (err) {
        done = true;
        clearTimeout(timer);
        resolve({
          ok: false,
          dataUrl: '',
          reason: err?.message || 'canvas-failed',
          name: err?.name
        });
      }
    };

    img.onerror = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ ok: false, dataUrl: '', reason: 'image-error' });
    };

    img.src = url;
  });
}

async function fetchTileDataUrl(url, {
  timeoutMs = 5000,
  size = 256,
  preferImageFallback = false
} = {}) {
  const fetchOptions = (typeof isIOS === 'function' && isIOS())
    ? { mode: 'cors' }
    : { mode: 'cors', cache: 'force-cache' };

  const tryImageFallback = async (fetchErr) => {
    console.log('[offline-tiles] fetch failed, trying image fallback', {
      url,
      name: fetchErr?.name,
      message: fetchErr?.message
    });

    const fallback = await tileUrlToDataUrlViaImage(url, size, Math.max(timeoutMs, 10000));
    if (fallback.ok) {
      return {
        ok: true,
        dataUrl: fallback.dataUrl,
        bytes: estimateDataUrlBytes(fallback.dataUrl),
        method: fallback.reason || 'image-canvas'
      };
    }

    return {
      ok: false,
      dataUrl: '',
      bytes: 0,
      method: 'none',
      error: fallback.reason || fetchErr?.message || 'tile-load-failed',
      name: fallback.name || fetchErr?.name || '',
      fallbackTried: true
    };
  };

  if (preferImageFallback) {
    return tryImageFallback({ name: 'ImageFallbackOnly', message: 'preferImageFallback enabled' });
  }

  try {
    const res = await fetchWithTimeout(url, fetchOptions, timeoutMs);
    if (!res.ok) {
      console.log('[offline-tiles] tile fetch HTTP error', {
        url,
        status: res.status,
        statusText: res.statusText || ''
      });
      throw new Error(`HTTP ${res.status} ${res.statusText || ''}`.trim());
    }
    const blob = await res.blob();
    if (blob.size > OFFLINE_TILE_SNAPSHOT_MAX_TILE_BYTES) {
      throw new Error(`tile too large: ${blob.size}`);
    }
    const dataUrl = await blobToDataUrl(blob);
    if (!dataUrl || !dataUrl.startsWith('data:')) {
      throw new Error('invalid fetch data URL');
    }
    return {
      ok: true,
      dataUrl,
      bytes: estimateDataUrlBytes(dataUrl),
      method: 'fetch',
      fallbackTried: false
    };
  } catch (fetchErr) {
    return tryImageFallback(fetchErr);
  }
}

async function loadTileDataUrlForOffline(url, {
  isIosDevice = false,
  timeoutMs = 10000,
  size = 256
} = {}) {
  if (isIosDevice) {
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (blob.size > OFFLINE_TILE_SNAPSHOT_MAX_TILE_BYTES) {
        throw new Error(`tile too large: ${blob.size}`);
      }
      const dataUrl = await blobToDataUrl(blob);
      if (!dataUrl || !dataUrl.startsWith('data:')) {
        throw new Error('invalid fetch data URL');
      }
      return {
        ok: true,
        dataUrl,
        method: 'fetch',
        bytes: estimateDataUrlBytes(dataUrl)
      };
    } catch (fetchErr) {
      console.log('[offline-tiles] iOS fetch failed, trying image fallback', {
        url,
        name: fetchErr?.name,
        message: fetchErr?.message
      });
      const fallback = await tileUrlToDataUrlViaImage(url, size, timeoutMs);
      if (fallback.ok) {
        return {
          ok: true,
          dataUrl: fallback.dataUrl,
          method: fallback.reason || 'image-canvas',
          bytes: estimateDataUrlBytes(fallback.dataUrl)
        };
      }
      return {
        ok: false,
        dataUrl: '',
        method: 'none',
        error: fallback.reason || fetchErr?.message || 'tile-load-failed',
        name: fallback.name || fetchErr?.name || ''
      };
    }
  }

  return fetchTileDataUrl(url, {
    timeoutMs,
    size
  });
}

export function getOfflineMapDetailSetting() {
  const value = localStorage.getItem(OFFLINE_MAP_DETAIL_KEY);
  if (['off', 'basic', 'standard', 'high', 'very_high'].includes(value)) return value;
  return DEFAULT_OFFLINE_MAP_DETAIL;
}

function setOfflineMapDetailSetting(value) {
  const normalized = ['off', 'basic', 'standard', 'high', 'very_high'].includes(value) ? value : DEFAULT_OFFLINE_MAP_DETAIL;
  localStorage.setItem(OFFLINE_MAP_DETAIL_KEY, normalized);
  return normalized;
}

export function formatOfflineSaveProgress(progress) {
  const total = Math.max(0, Number(progress?.totalPlanned || 0));
  const processed = Math.max(0, Number(progress?.processed || 0));
  const saved = Math.max(0, Number(progress?.saved || 0));
  const failed = Math.max(0, Number(progress?.failed || 0));
  const percent = total > 0
    ? Math.min(100, Math.max(0, Math.round((processed / total) * 100)))
    : 0;
  return {
    percent,
    total,
    processed,
    saved,
    failed,
    text: `Saving offline map tiles: ${percent}%\n${total} tiles are loading, ${saved} saved, ${failed} failed`
  };
}

function getOfflineMapDetailPreset(detail) {
  return OFFLINE_MAP_DETAIL_PRESETS[detail] || OFFLINE_MAP_DETAIL_PRESETS.standard;
}

export function getEffectiveOfflineMapDetailPreset(detail) {
  const base = OFFLINE_MAP_DETAIL_PRESETS[detail] || OFFLINE_MAP_DETAIL_PRESETS.standard;
  return {
    ...base,
    detail: OFFLINE_MAP_DETAIL_PRESETS[detail] ? detail : 'standard',
    iosSafeMode: typeof isIOS === 'function' && isIOS()
  };
}

export async function tryBuildTileSnapshotTexture(routeBBox, {
  latlngs = [],
  enabled = true,
  snapshotZoom = OFFLINE_TILE_SNAPSHOT_ZOOM,
  corridorBufferTiles = OFFLINE_TILE_CORRIDOR_BUFFER_TILES,
  onProgress = null
} = {}) {
  if (!enabled) return buildGridTexturePackage();
  const routeZoom = Number.isFinite(snapshotZoom)
    ? Math.max(0, Math.floor(snapshotZoom))
    : OFFLINE_TILE_SNAPSHOT_ZOOM;
  const contextZoom = Number.isFinite(OFFLINE_CONTEXT_TILE_ZOOM)
    ? Math.max(0, Math.floor(OFFLINE_CONTEXT_TILE_ZOOM))
    : 10;
  const routeCandidates = dedupeTileCoords(getRouteCorridorTileCoords(latlngs, routeZoom, {
    corridorBufferTiles
  }));
  console.log('[offline-tiles] route corridor', {
    snapshotZoom: routeZoom,
    corridorBufferTiles,
    routeCandidates: routeCandidates.length
  });
  const effectiveRouteCandidates = routeCandidates.length
    ? routeCandidates
    : buildTileCoordsForBounds(buildBufferedBoundsFromBBox(routeBBox), routeZoom);
  const contextBounds = (OFFLINE_CONTEXT_TILE_ENABLED && enabled)
    ? buildBufferedBoundsFromBBox(routeBBox, OFFLINE_CONTEXT_BBOX_BUFFER_RATIO)
    : null;
  const contextCandidates = contextBounds
    ? dedupeTileCoords(buildTileCoordsForBounds(contextBounds, contextZoom))
    : [];
  const requested = [
    ...effectiveRouteCandidates.map((coords) => ({ ...coords, role: 'route' })),
    ...contextCandidates.map((coords) => ({ ...coords, role: 'context' }))
  ];
  const tiles = [];
  let totalBytes = 0;
  let failed = 0;
  let routeTileCount = 0;
  let contextTileCount = 0;
  onProgress?.({
    phase: 'planning',
    snapshotZoom: routeZoom,
    contextZoom,
    totalPlanned: requested.length,
    routeCandidates: effectiveRouteCandidates.length,
    contextCandidates: contextCandidates.length
  });
  for (let i = 0; i < requested.length; i += 1) {
    const coords = requested[i];
    const url = getOfflineTileUrl(coords);
    try {
      const loaded = await fetchTileDataUrl(url, {
        timeoutMs: 15000,
        size: 256
      });
      if (!loaded.ok || !loaded.dataUrl) {
        throw new Error(loaded.error || loaded.reason || 'tile-load-failed');
      }
      const bytes = estimateDataUrlBytes(loaded.dataUrl);
      if (bytes > OFFLINE_TILE_SNAPSHOT_MAX_TILE_BYTES) {
        throw new Error('tile too large');
      }
      if ((totalBytes + bytes) > OFFLINE_TILE_SNAPSHOT_MAX_TOTAL_BYTES) {
        console.warn('[offline-tiles] dataUrl byte budget reached', {
          totalBytes,
          maxTotalBytes: OFFLINE_TILE_SNAPSHOT_MAX_TOTAL_BYTES,
          savedTiles: tiles.length
        });
        break;
      }
      totalBytes += bytes;
      tiles.push({
        x: coords.x,
        y: coords.y,
        z: coords.z,
        role: coords.role || 'route',
        dataUrl: loaded.dataUrl
      });
      if (coords.role === 'context') {
        contextTileCount += 1;
      } else {
        routeTileCount += 1;
      }
    } catch (err) {
      failed += 1;
      console.warn('[offline-tiles] dataUrl tile failed', {
        coords,
        url,
        message: err?.message || err?.name || err
      });
    }
    onProgress?.({
      phase: 'tiles',
      snapshotZoom: routeZoom,
      contextZoom,
      processed: i + 1,
      totalPlanned: requested.length,
      saved: tiles.length,
      failed,
      totalBytes
    });
  }
  if (!tiles.length) return buildGridTexturePackage();
  return {
    type: 'tiles',
    tileSize: 256,
    tileProvider: OFFLINE_TILE_PROVIDER.id,
    tileProviderTemplate: OFFLINE_TILE_PROVIDER.template,
    baseZoom: routeZoom,
    zoom: routeZoom,
    snapshotZoom: routeZoom,
    contextZoom,
    minAvailableZoom: Math.min(routeZoom, contextZoom),
    maxAvailableZoom: routeZoom,
    fallbackColor: '#3b4252',
    attribution: OFFLINE_TILE_PROVIDER.attribution,
    totalBytes,
    routeTileCount,
    contextTileCount,
    tiles
  };
}

export function setupOfflineMapDetailControl() {
  const select = document.getElementById('offlineMapDetailSelect');
  const hint = document.getElementById('offlineMapDetailHint');
  if (!select) return;
  if (hint) {
    hint.textContent = 'Offline maps are saved along the route at the selected detail level. A coarse surrounding map is included for context.';
  }
  select.value = getOfflineMapDetailSetting();
  select.addEventListener('change', () => {
    const value = setOfflineMapDetailSetting(select.value);
    const preset = getEffectiveOfflineMapDetailPreset(value);
    showMapToast(
      preset.enabled
        ? `Offline map detail: ${preset.label}`
        : 'Offline map detail: No map'
    );
  });
}
