// GPX export with POIs and route backups.
import { escapeXml, readFileAsText } from './util.js';
import { map } from './map.js';
import { appState, filterState, gpxState, poiVisibilityState } from './state.js';
import { showMapToast } from './ui.js';
import { markerLabel } from './icons.js';
import { categoryLabelMap } from './data.js';
import { activePoints, getVisiblePoints } from './poi-layer.js';
import {
  getCurrentFavoritePoiIdsArray, restoreFavoritePoiIds, updatePoiHideControlsVisibility
} from './poi-visibility.js';
import {
  applyCurrentMapFiltersAndClustering, clampRadiusKm, handleGpxApply, refreshGpxUiState, resetGpxState,
  setGpxUiMode
} from './route.js';
import { hasSavedGpxRoute } from './route-storage.js';
import { renderCategoryChecklist } from './controls.js';
import { formatOfflineSaveProgress } from './offline-tiles.js';
import {
  activeRouteSource, clearSavedRouteCache, loadSavedRouteFromCache, saveCurrentRouteToCache
} from './offline.js';
import { exportPoisWithGpx } from './share.js';

function buildPoiExportData(point) {
  if (!point) return null;
  const props = point.propsRef || {};
  const categoryLabel = props.categoryLabel || categoryLabelMap[point.categoryId] || markerLabel(point.categoryId, props);
  const name = (props.name || categoryLabel || 'POI').trim();
  const type = point.categoryId || categoryLabel || 'poi';
  const cmt = cmtKeywordForCategory(point.categoryId);
  const descParts = [];
  if (props.opening_hours) descParts.push(`opening_hours=${props.opening_hours}`);
  if (props.access) descParts.push(`access=${props.access}`);
  if (props.operator) descParts.push(`operator=${props.operator}`);
  if (props.check_date) descParts.push(`check_date=${props.check_date}`);
  if (props.fee) descParts.push(`fee=${props.fee}`);
  if (props.url) descParts.push(`url=${props.url}`);
  const desc = descParts.length ? descParts.join('; ') : '';
  return {
    lat: point.lat,
    lon: point.lng,
    name,
    desc,
    cmt,
    type
  };
}

function cmtKeywordForCategory(category) {
  const safeCategory = category || '';
  const byCategory = {
    supermarkets: 'convenience_store',
    kiosks: 'convenience_store',
    vending_snacks: 'control',
    shelters: 'camping',
    accommodation: 'lodging',
    bakerys_cafes: 'coffee',
    drinking_water: 'water',
    toilets_public: 'restroom',
    fuel: 'gas',
    fast_food: 'food'
  };
  return byCategory[safeCategory] || 'dot';
}

export function collectVisiblePoisForExport() {
  if (!map) return [];
  const bounds = map.getBounds();
  const visiblePoints = getVisiblePoints(bounds, 0);
  const unique = new Set();
  const result = [];
  visiblePoints.forEach((point) => {
    const data = buildPoiExportData(point);
    if (!data) return;
    const key = `${Number(data.lat).toFixed(6)}|${Number(data.lon).toFixed(6)}|${data.name}`;
    if (unique.has(key)) return;
    unique.add(key);
    result.push(data);
  });
  return result;
}









export function buildGpxExport(trackLatLngs, visiblePois) {
  const trackPoints = Array.isArray(trackLatLngs) ? trackLatLngs : [];
  const pois = Array.isArray(visiblePois) ? visiblePois : [];
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Munchies Maps" xmlns="http://www.topografix.com/GPX/1/1">',
    '<trk><name>Imported route + POIs</name><trkseg>'
  ];
  trackPoints.forEach((latlng) => {
    const lat = latlng.lat ?? latlng[0];
    const lon = latlng.lng ?? latlng[1];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    lines.push(`<trkpt lat="${lat}" lon="${lon}"></trkpt>`);
  });
  lines.push('</trkseg></trk>');
  pois.forEach((poi) => {
    if (!Number.isFinite(poi.lat) || !Number.isFinite(poi.lon)) return;
    lines.push(`<wpt lat="${poi.lat}" lon="${poi.lon}">`);
    if (poi.name) {
      lines.push(`<name>${escapeXml(poi.name)}</name>`);
    }
    if (poi.cmt) {
      lines.push(`<cmt>${escapeXml(poi.cmt)}</cmt>`);
    }
    if (poi.desc) {
      lines.push(`<desc>${escapeXml(poi.desc)}</desc>`);
    }
    lines.push('<sym>Dot</sym>');
    lines.push(`<type>${escapeXml(poi.type)}</type>`);
    lines.push('</wpt>');
  });
  lines.push('</gpx>');
  return lines.join('');
}

export function downloadGpxExport(xml) {
  const blob = new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'munchiesmaps_route_with_pois.gpx';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function downloadRouteBackup(content, fileName) {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

const SNACK_BACKUP_NAMES = [
  'pretzel-pedals',
  'taco-trails',
  'donut-detour',
  'pizza-paceline',
  'cookie-cruise',
  'waffle-wheels',
  'ramen-ride',
  'bagel-brevet',
  'burrito-bikepack',
  'falafel-freewheel',
  'nachos-nightshift',
  'croissant-climb',
  'brownie-bonking',
  'muffin-miles',
  'sandwich-sprint',
  'fries-fixie',
  'popcorn-pacer',
  'pancake-pursuit',
  'dumpling-descent'
];

function getBackupDateTimeParts(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return {
    dateStr: `${year}-${month}-${day}`,
    timeStr: `${hours}${minutes}`
  };
}

function getRandomSnackBackupName() {
  return SNACK_BACKUP_NAMES[Math.floor(Math.random() * SNACK_BACKUP_NAMES.length)] || 'snack-spin';
}

function buildRouteBackupPayload() {
  const hiddenPoiIds = Array.from(poiVisibilityState.hiddenPoiIds || []);
  const hiddenPoiSnapshots = hiddenPoiIds.map((id) => {
    const point = activePoints.find((entry) => String(entry?.id) === String(id));
    return window.MunchiesRouteState.buildHiddenPoiSnapshot(point);
  });
  return window.MunchiesRouteState.createRouteBackup({
    gpxRaw: gpxState.rawText,
    routeHash: poiVisibilityState.routeHash,
    radiusMeters: gpxState.radiusMeters,
    hiddenPoiIds,
    hiddenPoiSnapshots,
    selectedCategories: Array.from(filterState.kategorien || []),
    selectedRegions: Array.from(filterState.bundeslaender || []),
    favoritePoiIds: getCurrentFavoritePoiIdsArray(),
    activeRouteSource,
    hidePoisStartKm: poiVisibilityState.hidePoisStartKm,
    hidePoisEndKm: poiVisibilityState.hidePoisEndKm
  });
}

export function setupGpxExportButton() {
  const exportBtn = document.getElementById('gpxExportBtn');
  const saveBtn = /** @type {HTMLButtonElement} */ (document.getElementById('gpxSaveBtn'));
  const loadSavedBtn = document.getElementById('gpxLoadSavedBtn');
  const deleteSavedBtn = document.getElementById('gpxDeleteSavedBtn');
  const importNewBtn = document.getElementById('gpxImportNewBtn');
  const removeRouteBtn = document.getElementById('gpxRemoveRouteBtn');
  const loadRouteBackupBtn = document.getElementById('loadRouteBackupBtn');
  const exportRouteBackupBtn = document.getElementById('exportRouteBackupBtn');
  setGpxUiMode(hasSavedGpxRoute() ? 'cache-found' : 'standard');
  refreshGpxUiState();
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      if (!appState?.hasImportedGpx) {
        showMapToast('Import a GPX first.');
        return;
      }
      const exportedCount = exportPoisWithGpx();
      if (exportedCount > 0) {
        showMapToast('POIs exported to GPX.');
      } else {
        showMapToast('Route exported without POIs.');
      }
    });
  }
  if (saveBtn) {
    const handleSaveRoute = async () => {
      const progressEl = document.getElementById('offlineSaveProgress');
      const setOfflineSaveProgress = (text) => {
        if (progressEl) progressEl.textContent = text;
      };
      saveBtn.disabled = true;
      try {
        setOfflineSaveProgress('Preparing offline route package…');
        showMapToast('Refreshing and saving offline route…');
        const result = await saveCurrentRouteToCache({
          onProgress: (progress) => {
            if (progress?.phase === 'pois') {
              setOfflineSaveProgress(`Loading POIs along the route… ${progress.done}/${progress.total}`);
              return;
            }
            if (progress?.phase === 'planning') {
              const total = Number(progress?.totalPlanned || 0);
              const snapshotZoom = progress?.snapshotZoom ? ` at zoom ${progress.snapshotZoom}` : '';
              setOfflineSaveProgress(
                `Preparing offline map tiles${snapshotZoom}…\n${total} tiles are loading, 0 saved, 0 failed`
              );
              return;
            }
            const formatted = formatOfflineSaveProgress(progress);
            setOfflineSaveProgress(formatted.text);
          }
        });
        if (result?.ok) {
          if (result.tileCount > 0) {
            const sizeMb = (Number(result.totalBytes || 0) / 1024 / 1024).toFixed(1);
            const hasReliableSize = Number(result.totalBytes || 0) > 0;
            const routeTiles = Number(result.routeTileCount || 0);
            const contextTiles = Number(result.contextTileCount || 0);
            showMapToast(
              routeTiles > 0 || contextTiles > 0
                ? `Route saved with ${routeTiles} route tiles and ${contextTiles} context tiles.`
                : `Route saved with ${result.tileCount} offline map tiles.`
            );
            setOfflineSaveProgress(
              hasReliableSize
                ? (result.snapshotZoom != null
                  ? ((routeTiles > 0 || contextTiles > 0)
                    ? `Saved ${routeTiles} route tiles and ${contextTiles} context tiles at route zoom ${result.snapshotZoom} (~${sizeMb} MB).`
                    : `Saved ${result.tileCount} map tiles at zoom ${result.snapshotZoom} (~${sizeMb} MB).`)
                  : `Saved ${result.tileCount} map tiles (~${sizeMb} MB).`)
                : (result.snapshotZoom != null
                  ? ((routeTiles > 0 || contextTiles > 0)
                    ? `Saved ${routeTiles} route tiles and ${contextTiles} context tiles at route zoom ${result.snapshotZoom}.`
                    : `Saved ${result.tileCount} map tiles at zoom ${result.snapshotZoom}.`)
                  : `Saved ${result.tileCount} map tiles.`)
            );
          } else {
            showMapToast('Route saved without offline map tiles.');
            setOfflineSaveProgress('Route saved without offline map tiles.');
          }
          // What could not be downloaded; the first message is also the toast.
          const notes = [];
          if (result.tilesFailed) {
            notes.push(result.keptOfflineMap
              ? 'Map tiles could not be downloaded. The saved offline map was kept.'
              : 'Map tiles could not be downloaded. Route saved without an offline map.');
          } else if (result.keptOfflineMap) {
            notes.push("Route saved. You're offline, so the saved offline map was kept.");
          }
          if (result.failedAreas > 0) {
            // Saved, but some POIs are missing: say so; the route tools offer to save again.
            const areas = result.failedAreas === 1 ? '1 area' : `${result.failedAreas} areas`;
            notes.push(`Route saved, but the POIs of ${areas} could not be loaded. Save again with a better connection.`);
          }
          if (notes.length) {
            showMapToast(notes[0]);
            setOfflineSaveProgress(notes.join('\n'));
          }
        } else {
          console.warn('[offline-route] save failed reason', result?.reason);
          if (result?.reason === 'quota-exceeded' || result?.reason === 'storage-failed') {
            // Nothing was deleted: the saved route is still there.
            const message = !result.hasPreviousRoute
              ? 'Not enough storage to save this route.'
              : (result.reason === 'quota-exceeded'
                ? 'Not enough storage. Your saved route is kept – delete it to save this one.'
                : 'Not enough storage to save this route. Your saved route is kept.');
            showMapToast(message);
            setOfflineSaveProgress(message);
          } else if (result?.reason === 'tiles-failed-kept') {
            // No map tile could be downloaded: the saved route with its offline map stays.
            const message = 'Map tiles could not be downloaded. Your saved route is kept; save again with a better connection.';
            showMapToast(message);
            setOfflineSaveProgress(message);
          } else if (result?.reason === 'offline-kept') {
            // Offline, no offline map could be downloaded: the saved route with its map stays.
            const message = "You're offline. Your saved route is kept; save again when you're online.";
            showMapToast(message);
            setOfflineSaveProgress(message);
          } else if (result?.reason === 'no-route' || result?.reason === 'no-raw-gpx') {
            showMapToast('No route to save.');
            setOfflineSaveProgress(`Could not save route: ${result?.reason || 'unknown error'}`);
          } else {
            showMapToast('Could not save route.');
            setOfflineSaveProgress(`Could not save route: ${result?.reason || 'unknown error'}`);
          }
        }
        refreshGpxUiState();
      } finally {
        saveBtn.disabled = false;
      }
    };
    saveBtn.addEventListener('click', () => handleSaveRoute());
  }
  if (loadSavedBtn) {
    loadSavedBtn.addEventListener('click', () => {
      loadSavedRouteFromCache()
        .then((ok) => {
          if (ok) {
            showMapToast('Saved route loaded.');
          } else {
            showMapToast('No offline route available');
          }
        })
        .catch(() => {
          showMapToast('Saved route is invalid and was removed.');
        });
    });
  }
  if (removeRouteBtn) {
    removeRouteBtn.addEventListener('click', () => {
      resetGpxState();
      showMapToast('Route removed from map.');
    });
  }
  if (deleteSavedBtn) {
    deleteSavedBtn.addEventListener('click', async () => {
      if (!hasSavedGpxRoute()) return;
      await clearSavedRouteCache();
      showMapToast('Saved route removed.');
    });
  }
  if (importNewBtn) {
    importNewBtn.addEventListener('click', () => {
      setGpxUiMode('import-open');
      refreshGpxUiState();
    });
  }
  if (exportRouteBackupBtn) {
    exportRouteBackupBtn.addEventListener('click', async () => {
      const backup = buildRouteBackupPayload();
      if (!backup) {
        showMapToast('No route data available for backup');
        return;
      }
      const { dateStr, timeStr } = getBackupDateTimeParts(new Date());
      const snack = getRandomSnackBackupName();
      const fileName = `munchies-backup-${dateStr}-${timeStr}-${snack}.json`;
      const json = JSON.stringify(backup, null, 2);
      if (navigator.share && typeof File !== 'undefined') {
        try {
          const file = new File([json], fileName, { type: 'application/json' });
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file], title: fileName });
            return;
          }
        } catch (error) {
          console.warn('Route backup share failed, using download fallback.', error);
        }
      }
      downloadRouteBackup(json, fileName);
    });
  }
  if (loadRouteBackupBtn) {
    loadRouteBackupBtn.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,.munchies-route.json,application/json';
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const text = await readFileAsText(file);
          const parsed = window.MunchiesRouteState.parseRouteBackup(text);
          if (!parsed.ok) {
            showMapToast(parsed.error === 'missing-route' ? 'Backup is missing route data' : 'Invalid route backup file');
            return;
          }
          const { backup } = parsed;
          const hiddenPoiIds = backup.hiddenPoiIds;
          await handleGpxApply({
            rawGpxText: backup.gpxRaw,
            routeSource: 'backup-import',
            hiddenPoiIds,
            favoritePoiIds: backup.favoritePoiIds,
            hidePoisStartKm: backup.hidePoisStartKm,
            hidePoisEndKm: backup.hidePoisEndKm,
            uiModeAfterApply: 'import-open',
            skipFitToTrack: false
          });
          if (backup.radiusMeters) {
            const radiusKm = clampRadiusKm(backup.radiusMeters / 1000);
            gpxState.radiusMeters = radiusKm * 1000;
            const radiusInput = /** @type {HTMLInputElement} */ (document.getElementById('gpxRadiusKm'));
            if (radiusInput) radiusInput.value = radiusKm.toFixed(1);
          }
          if (backup.selectedCategories) {
            filterState.kategorien = new Set(backup.selectedCategories);
            // The checkboxes show (and change) the restored selection.
            renderCategoryChecklist();
          }
          // Backups still carry the active regions (format compatibility). Restoring them is harmless:
          // the regions follow the viewport again at the next map move (debouncedAutoRegionUpdate).
          if (backup.selectedRegions) filterState.bundeslaender = new Set(backup.selectedRegions);
          poiVisibilityState.hiddenPoiIds = new Set(hiddenPoiIds);
          poiVisibilityState.hideModeActive = false;
          poiVisibilityState.hideMultipleActive = false;
          poiVisibilityState.showHiddenActive = false;
          restoreFavoritePoiIds(backup.favoritePoiIds, { refreshMap: false });
          poiVisibilityState.unsavedChanges = false;
          updatePoiHideControlsVisibility();
          refreshGpxUiState();
          await applyCurrentMapFiltersAndClustering({ refreshRouteClustering: true });
          showMapToast('Route backup loaded');
        } catch (error) {
          console.error('Route backup import failed', error);
          showMapToast('Could not load route backup');
        }
      });
      input.click();
    });
  }
}
