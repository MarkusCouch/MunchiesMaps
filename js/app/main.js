// Entry point: wires the modules together and starts the app (map events, controls, initial load).
import { DEFAULT_GPX_RADIUS_KM, DEFAULT_MARKER_SIZE, OFFLINE_PACKAGE_VERSION } from './config.js';
import { on, qs } from './util.js';
import { FALLBACK_VIEW, map } from './map.js';
import { appState, filterState, gpxState, poiVisibilityState, regionManualModeById } from './state.js';
import {
  activeBaseLayer, applyTheme, DARK_TILES, handleTileLayerError, LIGHT_TILES, setActiveBaseLayer,
  setBaseLayers, setupThemeToggle
} from './theme.js';
import {
  setAccordionHandlers, setAppVersion, setupDrawer, setupDrawerWidthMeasurement, showMapToast
} from './ui.js';
import {
  applyShareStateFromUrl, debouncedUrlUpdate, hasPendingSharedView, parseRegionStateParam,
  pendingSharedView, runRegionStateSelfChecks, setPendingSharedViewSeen, setupSharedViewPrompt,
  syncRegionOrderFromManifest, updateSharedViewPromptVisibility, updateUrlFromCurrentState
} from './url-state.js';
import { setupIntroPopup } from './intro.js';
import { createClusterIcon, getLayerMarkerIcon } from './icons.js';
import { parseOpeningHours } from './badges.js';
import { googleMapsIOSSchemeUrl, googleMapsWebUrl, isIOS, popupHtml } from './popup.js';
import {
  debouncedAutoRegionUpdate, getRegionsIntersectingBounds, refreshEffectiveRegionState,
  renderChecklist, selectAll, selectNone, setAutoActiveRegionIds, setManualRegionMode
} from './regions.js';
import { applyFilters, loadManifest, manifestData, setCategoryLabelMap, setManifestData } from './data.js';
import {
  activePoints, debouncedViewportUpdate, filterDisplayablePoints, getVisiblePoiCount
} from './poi-layer.js';
import {
  getCurrentFavoritePoiIdsArray, hasActiveRoute, isPoiFavorite, showRestoreHiddenConfirmation,
  togglePoiFavorite, updatePoiHideControlsVisibility, updatePopupFavoriteButtonState
} from './poi-visibility.js';
import {
  setupBadgeToggle, setupClusterThresholdControl, setupHideNoBadgesToggle, setupIncludeMissingToggle,
  setupMinPoiZoomControl, shouldShowPoisAtCurrentZoom, storedClusterThresholdValue,
  viewportClusterThreshold
} from './controls.js';
import {
  applyCurrentMapFiltersAndClustering, debouncedGpxKmMarkerRefresh, parseGpxText,
  refreshGpxKilometerMarkersForZoom, setupGpxApplyControls
} from './route.js';
import {
  getActiveRouteStorageKind, hasSavedGpxRoute, listSavedOfflineRoutes, updateCachedGpxFavoritePoiIds,
  updateCachedGpxHiddenPoiIds
} from './route-storage.js';
import { buildGridTexturePackage, setupOfflineMapDetailControl } from './offline-tiles.js';
import {
  activeRouteSource, autoLoadSavedRouteWhenOffline, updateLinkedOfflineRouteFavoritePoiIds,
  updateLinkedOfflineRouteHiddenPoiIds
} from './offline.js';
import { setupGpxExportButton } from './export.js';
import { setupSharePopover } from './share.js';
import { setupQuickFeedbackForm } from './feedback.js';
import { setupRainRadar } from './rain.js';
import { goToUserLocation, tryGetInitialGeolocation, updateUserLocationLayers } from './location.js';

// Kept on window for the e2e tests (tests/e2e) and debugging in the console. They used to be
// globals of the classic inline script.
Object.assign(window, {
  poiVisibilityState,
  filterState,
  regionManualModeById,
  parseOpeningHours,
  parseRegionStateParam,
  setManualRegionMode,
  refreshEffectiveRegionState
});
Object.defineProperty(window, 'activeRouteSource', { get: () => activeRouteSource, configurable: true });

map.on('popupopen', (e) => {
  const popupEl = e.popup && e.popup.getElement ? e.popup.getElement() : null;
  if (!popupEl) return;
  const hideActionBtn = popupEl.querySelector('.popup-hide-pill');
  if (hideActionBtn) {
    hideActionBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const poiId = hideActionBtn.getAttribute('data-poi-id');
      const action = hideActionBtn.getAttribute('data-action');
      if (!poiId) return;
      if (action === 'restore') poiVisibilityState.hiddenPoiIds.delete(poiId);
      else poiVisibilityState.hiddenPoiIds.add(poiId);
      poiVisibilityState.unsavedChanges = true;
      map.closePopup();
      applyCurrentMapFiltersAndClustering({ reason: 'popup-hide-toggle' });
    });
  }
  const favoriteBtn = popupEl.querySelector('.popup-favorite-toggle');
  if (favoriteBtn && !favoriteBtn.__favoriteBound) {
    favoriteBtn.__favoriteBound = true;
    favoriteBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const poiId = favoriteBtn.getAttribute('data-poi-id');
      if (!poiId) return;
      const isFavorite = togglePoiFavorite(poiId);
      updatePopupFavoriteButtonState(favoriteBtn, isFavorite);
      applyCurrentMapFiltersAndClustering({ reason: 'popup-favorite-toggle' });
    });
  }
  const link = /** @type {HTMLAnchorElement | null} */ (popupEl.querySelector('a.open-gmaps'));
  if (!link) return;

  if (link.__gmapsBound) return;
  link.__gmapsBound = true;

  link.addEventListener('click', (evt) => {
    const lat = link.dataset.lat;
    const lng = link.dataset.lng;
    if (!lat || !lng) return;

    if (isIOS()) {
      evt.preventDefault();

      const appUrl = googleMapsIOSSchemeUrl(lat, lng);
      const webUrl = googleMapsWebUrl(lat, lng);

      let didLeavePage = false;
      let fallbackTimer = null;

      const cancelFallback = () => {
        didLeavePage = true;
        if (fallbackTimer) clearTimeout(fallbackTimer);
        fallbackTimer = null;
      };

      const onVis = () => {
        if (document.visibilityState === 'hidden') cancelFallback();
      };
      const onPageHide = () => cancelFallback();
      const onBlur = () => cancelFallback();

      document.addEventListener('visibilitychange', onVis, { passive: true });
      window.addEventListener('pagehide', onPageHide, { passive: true });
      window.addEventListener('blur', onBlur, { passive: true });

      window.location.href = appUrl;

      fallbackTimer = setTimeout(() => {
        document.removeEventListener('visibilitychange', onVis);
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('blur', onBlur);

        if (!didLeavePage && document.visibilityState === 'visible') {
          window.location.assign(webUrl);
        }
      }, 1200);
    }
  }, { passive: false });
});
LIGHT_TILES.on('tileerror', handleTileLayerError);
DARK_TILES.on('tileerror', handleTileLayerError);

setBaseLayers({ light: LIGHT_TILES, dark: DARK_TILES });

const initialTheme = window.__isDarkTheme === true;
applyTheme(initialTheme);
if (navigator.onLine === false && activeBaseLayer && map.hasLayer(activeBaseLayer)) {
  map.removeLayer(activeBaseLayer);
  setActiveBaseLayer(null);
}
Object.assign(appState, {
  showBadges: appState.showBadges ?? false,
  hideNoBadges: appState.hideNoBadges ?? false,
  includeMissingData: appState.includeMissingData ?? false,
  isOfflineMode: appState.isOfflineMode ?? (!navigator.onLine),
  hasImportedGpx: appState.hasImportedGpx ?? false,
  gpxTrackLatLngs: appState.gpxTrackLatLngs ?? [],
  gpxLayer: appState.gpxLayer ?? null
});
window.addEventListener('offline', () => { appState.isOfflineMode = true; });
window.addEventListener('online', () => { if (!appState.hasImportedGpx) appState.isOfflineMode = false; });
appState.clusterThresholdManual = appState.clusterThresholdManual ?? Boolean(storedClusterThresholdValue);
appState.clusterThresholdAutoDirty = appState.clusterThresholdAutoDirty ?? true;
map.on('moveend', debouncedViewportUpdate);
map.on('zoomend', debouncedViewportUpdate);
map.on('moveend', debouncedAutoRegionUpdate);
map.on('zoomend', debouncedAutoRegionUpdate);
map.on('moveend', debouncedUrlUpdate);
map.on('zoomend', debouncedUrlUpdate);
map.on('zoomend', () => {
  refreshGpxKilometerMarkersForZoom({ reason: 'zoomend' });
});
map.on('moveend', debouncedGpxKmMarkerRefresh);

if (window.MunchiesMap3D) {
  window.MunchiesMap3D.init({
    getMap: () => map,
    getPoints: () => (Array.isArray(activePoints) ? filterDisplayablePoints(activePoints) : []),
    getRouteLatLngs: () => (Array.isArray(appState.gpxTrackLatLngs) ? appState.gpxTrackLatLngs : []),
    // Same rules as updateClusteringForViewport: min POI zoom, then the clustering threshold.
    getPoiDisplayMode: () => {
      if (!shouldShowPoisAtCurrentZoom()) return 'hidden';
      return getVisiblePoiCount(map.getBounds()) > viewportClusterThreshold ? 'cluster' : 'plain';
    },
    // Markup of the 2D Leaflet markers, reused for the 3D DOM markers.
    getMarkerSpec: (point) => {
      const opts = getLayerMarkerIcon(point.categoryId, point.propsRef).options;
      const classes = [opts.className];
      if (poiVisibilityState.hiddenPoiIds.has(point.id) && poiVisibilityState.showHiddenActive) classes.push('mm-marker--hidden');
      if (hasActiveRoute() && isPoiFavorite(point.id)) classes.push('mm-marker--favorite');
      const size = Array.isArray(opts.iconSize) ? opts.iconSize[0] : DEFAULT_MARKER_SIZE;
      return { html: opts.html, className: classes.join(' '), size };
    },
    getMarkerStateKey: () => [
      appState.showBadges ? 1 : 0,
      poiVisibilityState.showHiddenActive ? 1 : 0,
      Array.from(poiVisibilityState.hiddenPoiIds).join(','),
      hasActiveRoute() ? Array.from(poiVisibilityState.favoritePoiIds).join(',') : ''
    ].join('|'),
    getClusterSpec: (count) => {
      const opts = createClusterIcon({ getChildCount: () => count }).options;
      return { html: opts.html, className: opts.className, size: /** @type {L.Point} */ (opts.iconSize).x };
    },
    popupHtml: (point) => popupHtml(point.propsRef, point.categoryId, point.lat, point.lng),
    isDark: () => document.documentElement.dataset.theme === 'dark',
    toast: (message) => showMapToast(message),
    updateUrl: () => updateUrlFromCurrentState({ replace: true }),
    disableRainRadar: () => { if (window.rainRadar?.isActive?.()) document.getElementById('rainRadarBtn')?.click(); }
  });
}

setupIntroPopup();
on(qs('#locateButton'), 'click', () => goToUserLocation());
on(qs('#poiHideToggleBtn'), 'click', () => {
  poiVisibilityState.hideModeActive = !poiVisibilityState.hideModeActive;
  updatePoiHideControlsVisibility();
  applyCurrentMapFiltersAndClustering({ reason: 'poi-hide-mode-toggle' });
});

on(qs('#poiHideMenu'), 'click', async (event) => {
  const action = event?.target?.getAttribute?.('data-action');
  if (!action) return;
  if (action === 'show-hidden') poiVisibilityState.showHiddenActive = !poiVisibilityState.showHiddenActive;
  if (action === 'favorites-only') {
    if (!hasActiveRoute()) return;
    poiVisibilityState.favoritesOnlyActive = !poiVisibilityState.favoritesOnlyActive;
  }
  if (action === 'restore-hidden') {
    const shouldRestore = await showRestoreHiddenConfirmation();
    if (!shouldRestore) return;
    poiVisibilityState.hiddenPoiIds.clear();
    poiVisibilityState.unsavedChanges = true;
    showMapToast('All hidden POIs restored');
  }
  if (action === 'hide-multiple') { poiVisibilityState.hideMultipleActive = !poiVisibilityState.hideMultipleActive; if (poiVisibilityState.hideMultipleActive) showMapToast('You can now hide POIs by one single tap on the icon'); }
  if (action === 'save-hidden') {
    // Save changes keeps the route cache/package synchronized to avoid stale hidden/favorite POI state.
    const storageKind = getActiveRouteStorageKind();
    const hiddenIds = Array.from(poiVisibilityState.hiddenPoiIds);
    const favoriteIds = getCurrentFavoritePoiIdsArray();
    let saved = false;
    const offlineSaved = await updateLinkedOfflineRouteHiddenPoiIds(hiddenIds);
    const offlineFavoritesSaved = await updateLinkedOfflineRouteFavoritePoiIds(favoriteIds);
    if (gpxState.rawText) {
      saved = updateCachedGpxHiddenPoiIds(hiddenIds) || saved;
      saved = updateCachedGpxFavoritePoiIds(favoriteIds) || saved;
    }
    saved = offlineSaved || offlineFavoritesSaved || saved;
    if (storageKind === 'new-gpx-import') {
      // Unsaved imports should not silently discard hidden-state edits.
      if (!saved && !hasSavedGpxRoute()) {
        showMapToast('POI visibility changes apply to this unsaved route only');
      }
    } else if (storageKind === 'gpx-cache') {
      // Keep previous no-op behavior if neither cache nor linked offline package can be updated.
      saved = Boolean(saved);
    }
    if (saved) {
      poiVisibilityState.unsavedChanges = false;
      showMapToast('POI visibility saved for this route');
    }
  }
  applyCurrentMapFiltersAndClustering({ reason: `poi-hide-${action}` });
  updatePoiHideControlsVisibility();
});
updatePoiHideControlsVisibility();
runRegionStateSelfChecks();

(async () => {
  setAccordionHandlers();
  setupDrawer();
  setupDrawerWidthMeasurement();
  setAppVersion();
  on(qs('#privacySettingsBtn'), 'click', () => window.munchiesConsent?.openSettings());
  setupRainRadar();
  setupThemeToggle();
  setupClusterThresholdControl();
  setupMinPoiZoomControl();
  setupOfflineMapDetailControl();
  setupBadgeToggle();
  setupHideNoBadgesToggle();
  setupIncludeMissingToggle();
  setupGpxApplyControls();
  if (window.offlineRouteStore?.migrateLegacySavedRoute) {
    await window.offlineRouteStore.migrateLegacySavedRoute(async (rawText) => {
      const parsed = parseGpxText(rawText);
      const latlngs = parsed.points.map((pt) => [pt.lat, pt.lon]);
      if (!latlngs.length) return null;
      const lats = latlngs.map((pt) => pt[0]);
      const lngs = latlngs.map((pt) => pt[1]);
      return {
        id: `route-${Date.now().toString(36)}`,
        createdAt: Date.now(),
        version: OFFLINE_PACKAGE_VERSION,
        route: {
          gpxRaw: rawText,
          latlngs,
          bbox: [Math.min(...lats), Math.min(...lngs), Math.max(...lats), Math.max(...lngs)],
          radius: DEFAULT_GPX_RADIUS_KM * 1000
        },
        view: { center: FALLBACK_VIEW.center, zoom: FALLBACK_VIEW.zoom },
        filters: { categories: [], regions: [] },
        pois: [],
        mapTexture: buildGridTexturePackage()
      };
    });
  }
  await listSavedOfflineRoutes();
  setupGpxExportButton();
  setupQuickFeedbackForm();
  setupSharePopover();
  setupSharedViewPrompt();

  if (!navigator.onLine) {
    appState.isOfflineMode = true;
    setManifestData({ regions: [], bundeslaender: [], categories: [] });
  } else {
    try {
      setManifestData(await loadManifest());
    } catch (err) {
      console.warn('Manifest unavailable, continuing with empty data:', err);
      showMapToast('Offline manifest unavailable. Showing app shell only.');
      setManifestData({ regions: [], bundeslaender: [], categories: [] });
    }
  }
  syncRegionOrderFromManifest(manifestData.regions);

  setCategoryLabelMap((manifestData.categories || []).reduce((acc, cat) => {
    acc[cat.id] = cat.label;
    return acc;
  }, {}));

  applyShareStateFromUrl(manifestData);
  setAutoActiveRegionIds(getRegionsIntersectingBounds(map.getBounds(), manifestData));

  renderChecklist('blList', manifestData.regions, filterState.bundeslaender, 'bl');
  renderChecklist('catList', manifestData.categories, filterState.kategorien, 'cat');

  const hasShared = hasPendingSharedView();
  if (hasShared) {
    map.whenReady(() => {
      map.setView([pendingSharedView.lat, pendingSharedView.lng], pendingSharedView.z, { animate: false });
    });
    setPendingSharedViewSeen(true);
    updateSharedViewPromptVisibility();
  } else {
    const initialFix = await tryGetInitialGeolocation();
    if (initialFix) {
      updateUserLocationLayers(initialFix);
      map.setView([initialFix.lat, initialFix.lng], Math.max(map.getZoom(), 15), { animate: false });
    } else {
      map.setView(FALLBACK_VIEW.center, FALLBACK_VIEW.zoom, { animate: false });
    }
    updateUrlFromCurrentState({ replace: true });
  }
  setAutoActiveRegionIds(getRegionsIntersectingBounds(map.getBounds(), manifestData));
  refreshEffectiveRegionState({ triggerFilters: false, rerenderChecklist: true, updateUrl: false });
  map.whenReady(() => map.invalidateSize());
  await applyFilters();
  await autoLoadSavedRouteWhenOffline();

  on(qs('#catSelectAll'), 'click', () => selectAll(manifestData.categories, filterState.kategorien, 'catList', 'cat'));
  on(qs('#catSelectNone'), 'click', () => selectNone(filterState.kategorien, 'catList', 'cat', manifestData.categories));

})().catch(err => {
  console.warn('Loading warning:', err);
  showMapToast('Loading warning. Running in reduced mode.');
  map.setView(FALLBACK_VIEW.center, FALLBACK_VIEW.zoom);
});
