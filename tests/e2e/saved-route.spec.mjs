// Saved routes (offline packages in IndexedDB): long tracks, failed saves, popups of a loaded package
// and the notice when the offline storage had to be reset.
import { test, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import {
  closeDrawer, getRouteState, importGpx, openApp, openDrawerSection, openPoiPopup, poiMarkers
} from './helpers.mjs';
import { readInput, readOfflineDb, seedOfflineDb } from './compat-lib.mjs';

const START_URL = 'index.html?v=2&a=52.52000&o=13.40500&z=12';
const CACHED_ROUTE_KEY = 'munchiesmaps_cached_gpx_route_v2';
const RESET_NOTICE = 'Offline storage was reset. Please save the route again.';

/**
 * A package as the app saves it (format 1.2.0, compatibility fixture): its POIs have an id but no OSM
 * id, osm_type or region in their properties.
 */
const oldPackage = () => JSON.parse(readInput('offline-route-1.2.0.json'));

/** Save without map tiles: the tiles are external and blocked in the tests. */
async function saveWithoutTiles(page) {
  await page.addInitScript(() => localStorage.setItem('offlineMapDetail', 'off'));
}

async function clickSave(page) {
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxSaveBtn');
  await expect(page.locator('#offlineSaveProgress')).toHaveText(/saved|Could not save/i, { timeout: 60_000 });
  return page.locator('#offlineSaveProgress').textContent();
}

test('a very long GPX track can be saved and replaces the older saved route', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  // 1 Hz for about 42 hours: Math.min(...lats) used to exceed the call stack here.
  const count = 150_000;
  const lines = [];
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (let i = 0; i < count; i += 1) {
    const lat = Number((52.40 + (i / count) * 0.25).toFixed(6));
    const lng = Number((13.30 + Math.sin(i / 3000) * 0.05).toFixed(6));
    minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
    minLng = Math.min(minLng, lng); maxLng = Math.max(maxLng, lng);
    lines.push(`<trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"></trkpt>`);
  }
  const gpxPath = testInfo.outputPath('long-track.gpx');
  await writeFile(gpxPath, `<?xml version="1.0"?><gpx version="1.1" creator="e2e"><trk><trkseg>\n${lines.join('\n')}\n</trkseg></trk></gpx>`);

  // The older saved route as users have it: the package and the cached copy linked to it.
  await seedOfflineDb(page, [oldPackage()]);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value),
    [CACHED_ROUTE_KEY, readInput('cached-gpx-route-v2-linked.json').trim()]);
  await saveWithoutTiles(page);
  const { pageErrors } = await openApp(page, { url: START_URL });
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxImportNewBtn');
  await page.setInputFiles('#gpxFileInput', gpxPath);
  await page.click('#gpxApplyBtn');
  await expect.poll(async () => (await getRouteState(page)).trackPoints, { timeout: 60_000 }).toBe(count);

  expect(await clickSave(page)).toBe('Route saved without offline map tiles.');
  const db = await readOfflineDb(page);
  expect(db.routes.map((route) => route.id)).not.toContain(oldPackage().id);
  expect(db.routes).toHaveLength(1);
  expect(db.routes[0].route.latlngs).toHaveLength(count);
  expect(db.routes[0].route.bbox).toEqual([minLat, minLng, maxLat, maxLng]);
  // The GPX text (about 7 MB) does not fit into localStorage: no cached copy may point to the old route.
  const cached = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), CACHED_ROUTE_KEY);
  expect(cached === null || cached.offlineRouteId === db.routes[0].id).toBe(true);

  // After a reload, "Load saved route" brings back the long track.
  await page.reload();
  await expect(page.locator('#map .leaflet-pane').first()).toBeAttached();
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxLoadSavedBtn');
  await expect.poll(async () => (await getRouteState(page)).trackPoints, { timeout: 60_000 }).toBe(count);
  expect(pageErrors).toEqual([]);
});

for (const failure of ['throws', 'returns false']) {
  test(`a failed save keeps the previously saved route (store ${failure})`, async ({ page }) => {
    await seedOfflineDb(page, [oldPackage()]);
    await saveWithoutTiles(page);
    const { pageErrors } = await openApp(page, { url: START_URL });
    await importGpx(page);
    // Writing the new package fails, e.g. because the storage quota is exhausted.
    await page.evaluate((mode) => {
      window.offlineRouteStore.saveOfflineRoute = mode === 'throws'
        ? () => Promise.reject(new DOMException('Quota exceeded (test)', 'QuotaExceededError'))
        : () => Promise.resolve(false);
    }, failure);

    expect(await clickSave(page)).toMatch(/^Could not save route/);
    const db = await readOfflineDb(page);
    expect(db.routes.map((route) => route.id)).toEqual([oldPackage().id]);
    expect(await page.evaluate((key) => localStorage.getItem(key), CACHED_ROUTE_KEY)).toBeNull();
    expect(pageErrors).toEqual([]);
  });
}

test('saving again replaces the saved route only after the new one is stored', async ({ page }) => {
  await seedOfflineDb(page, [oldPackage()]);
  await saveWithoutTiles(page);
  await openApp(page, { url: START_URL });
  await importGpx(page);
  // Record the order of the store calls.
  await page.evaluate((oldId) => {
    const store = window.offlineRouteStore;
    const name = (id) => (id === oldId ? 'old' : 'new');
    window.__storeCalls = [];
    const save = store.saveOfflineRoute;
    const remove = store.deleteOfflineRoute;
    store.saveOfflineRoute = (pkg) => { window.__storeCalls.push(`save ${name(pkg.id)}`); return save(pkg); };
    store.deleteOfflineRoute = (id) => { window.__storeCalls.push(`delete ${name(id)}`); return remove(id); };
  }, oldPackage().id);
  expect(await clickSave(page)).toBe('Route saved without offline map tiles.');
  expect(await page.evaluate(() => window.__storeCalls)).toEqual(['save new', 'delete old']);
  const db = await readOfflineDb(page);
  expect(db.routes).toHaveLength(1);
  const cached = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), CACHED_ROUTE_KEY);
  expect(cached.offlineRouteId).toBe(db.routes[0].id);
});

test('without IndexedDB, saving replaces the route stored in localStorage', async ({ page }) => {
  const fallbackKey = 'munchiesmaps.offlineRoutes';
  const oldIds = Object.keys(JSON.parse(readInput('offline-routes-fallback.json')));
  await page.addInitScript(([key, value]) => {
    Object.defineProperty(window, 'indexedDB', { configurable: true, get: () => undefined });
    if (!sessionStorage.getItem('fallbackSeeded')) {
      sessionStorage.setItem('fallbackSeeded', '1');
      localStorage.setItem(key, value);
    }
  }, [fallbackKey, readInput('offline-routes-fallback.json').trim()]);
  await saveWithoutTiles(page);
  const { pageErrors } = await openApp(page, { url: START_URL });
  await importGpx(page);

  expect(await clickSave(page)).toBe('Route saved without offline map tiles.');
  const ids = await page.evaluate((key) => Object.keys(JSON.parse(localStorage.getItem(key))), fallbackKey);
  expect(ids).toHaveLength(1);
  expect(oldIds).not.toContain(ids[0]);
  const cached = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), CACHED_ROUTE_KEY);
  expect(cached.offlineRouteId).toBe(ids[0]);
  expect(pageErrors).toEqual([]);
});

test.describe('popups of a saved route package', () => {
  for (const variant of ['package of version 1.2.0', 'package without POI ids']) {
    test(`have the favorite and hide buttons (${variant})`, async ({ page, context }) => {
      const pkg = oldPackage();
      if (variant === 'package without POI ids') pkg.pois.forEach((poi) => { delete poi.id; });
      const packageIds = new Set(pkg.pois.map((poi) => poi.id));
      await seedOfflineDb(page, [pkg]);
      const { pageErrors } = await openApp(page, { url: START_URL });
      // Start-up is done once the first markers are on the map (it auto-loads the route only offline).
      await expect.poll(() => page.locator('.leaflet-marker-icon').count()).toBeGreaterThan(0);
      // Offline, the map shows exactly the POIs stored in the package (online, the next filter run
      // replaces them with the current data).
      await context.setOffline(true);
      await openDrawerSection(page, 'gpxBody');
      await page.click('#gpxLoadSavedBtn');
      await expect.poll(async () => (await getRouteState(page)).routeSource).toBe('offline-route-package');
      await expect.poll(() => poiMarkers(page).count()).toBeGreaterThan(10);
      await closeDrawer(page);
      await page.click('#poiHideToggleBtn');
      await expect(page.locator('#poiHideMenu')).toBeVisible();

      const id = await openPoiPopup(page);
      const popup = page.locator('.leaflet-popup');
      await expect(popup.locator('.popup-favorite-toggle')).toHaveAttribute('data-poi-id', id);
      await expect(popup.locator('.popup-hide-pill')).toHaveAttribute('data-poi-id', id);
      if (variant === 'package of version 1.2.0') expect(packageIds.has(id)).toBe(true);

      await popup.locator('.popup-favorite-toggle').click();
      await expect.poll(async () => (await getRouteState(page)).favorites).toContain(id);
      expect(pageErrors).toEqual([]);
    });
  }
});

test('a broken offline storage shows the reset notice', async ({ page }) => {
  await page.addInitScript(() => {
    window.__toasts = [];
    document.addEventListener('DOMContentLoaded', () => {
      const toast = document.getElementById('mapToast');
      new MutationObserver(() => {
        const text = toast.textContent.trim();
        if (text) window.__toasts.push(text);
      }).observe(toast, { childList: true, characterData: true, subtree: true });
    });
    // Every IndexedDB transaction fails, as with a corrupted database.
    IDBDatabase.prototype.transaction = function brokenTransaction() {
      throw new DOMException('broken for the test', 'InvalidStateError');
    };
  });
  await openApp(page, { url: START_URL });
  await expect.poll(() => page.evaluate(() => window.__toasts)).toContain(RESET_NOTICE);
});
