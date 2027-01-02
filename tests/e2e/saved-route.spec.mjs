// Saved routes (offline packages in IndexedDB): long tracks, failed saves, popups of a loaded package
// and the notice when the offline storage had to be reset.
import { test, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import {
  closeDrawer, getRouteState, importGpx, openApp, openDrawerSection, openPoiPopup, poiMarkers
} from './helpers.mjs';
import { readInput, readOfflineDb, seedOfflineDb } from './compat-lib.mjs';
import { LIGHT_TILE } from '../regression/tiles.mjs';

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

/** Records every map toast in window.__toasts. */
async function recordToasts(page) {
  await page.addInitScript(() => {
    window.__toasts = [];
    document.addEventListener('DOMContentLoaded', () => {
      const toast = document.getElementById('mapToast');
      new MutationObserver(() => {
        const text = toast.textContent.trim();
        if (text) window.__toasts.push(text);
      }).observe(toast, { childList: true, characterData: true, subtree: true });
    });
  });
}

/** Writes a GPX track of `count` points around Berlin and returns its path. */
async function writeTrack(testInfo, count, name = 'track.gpx') {
  const lines = [];
  for (let i = 0; i < count; i += 1) {
    const lat = 52.45 + (i / count) * 0.1;
    const lng = 13.35 + Math.sin(i / 2000) * 0.03;
    lines.push(`<trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"></trkpt>`);
  }
  const gpxPath = testInfo.outputPath(name);
  await writeFile(gpxPath, `<?xml version="1.0"?><gpx version="1.1" creator="e2e"><trk><trkseg>\n${lines.join('\n')}\n</trkseg></trk></gpx>`);
  return gpxPath;
}

async function clickSave(page) {
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxSaveBtn');
  await expect(page.locator('#offlineSaveProgress')).toHaveText(/saved|Could not save|Not enough storage/i, { timeout: 60_000 });
  return page.locator('#offlineSaveProgress').textContent();
}

test('a very long GPX track can be saved and replaces the older saved route', async ({ page }, testInfo) => {
  test.slow();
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

const failures = [
  {
    name: 'IndexedDB is full',
    mode: 'quota',
    message: 'Not enough storage. Your saved route is kept – delete it to save this one.'
  },
  { name: 'the localStorage fallback has no room', mode: 'false', message: 'Not enough storage to save this route. Your saved route is kept.' },
  { name: 'the store fails otherwise', mode: 'error', message: 'Could not save route: broken (test)' }
];
for (const failure of failures) {
  test(`a failed save keeps the previously saved route (${failure.name})`, async ({ page }) => {
    await seedOfflineDb(page, [oldPackage()]);
    await saveWithoutTiles(page);
    const { pageErrors } = await openApp(page, { url: START_URL });
    await importGpx(page);
    await page.evaluate((mode) => {
      window.offlineRouteStore.saveOfflineRoute = {
        quota: () => Promise.reject(new DOMException('Quota exceeded (test)', 'QuotaExceededError')),
        false: () => Promise.resolve(false),
        error: () => Promise.reject(new Error('broken (test)'))
      }[mode];
    }, failure.mode);

    expect(await clickSave(page)).toBe(failure.message);
    const db = await readOfflineDb(page);
    expect(db.routes.map((route) => route.id)).toEqual([oldPackage().id]);
    expect(await page.evaluate((key) => localStorage.getItem(key), CACHED_ROUTE_KEY)).toBeNull();
    expect(pageErrors).toEqual([]);
  });
}

test('a full IndexedDB keeps the saved route, writes nothing elsewhere and resets nothing', async ({ page }) => {
  await seedOfflineDb(page, [oldPackage()]);
  await recordToasts(page);
  await saveWithoutTiles(page);
  const { pageErrors } = await openApp(page, { url: START_URL });
  await importGpx(page);
  // Every write fails as with an exhausted quota; reading still works.
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function quotaTransaction(names, mode, ...rest) {
      if (mode === 'readwrite') throw new DOMException('Quota exceeded (test)', 'QuotaExceededError');
      return transaction.call(this, names, mode, ...rest);
    };
  });

  expect(await clickSave(page)).toBe('Not enough storage. Your saved route is kept – delete it to save this one.');
  const db = await readOfflineDb(page);
  expect(db.routes.map((route) => route.id)).toEqual([oldPackage().id]);
  expect(await page.evaluate(() => localStorage.getItem('munchiesmaps.offlineRoutes'))).toBeNull();
  expect(await page.evaluate(() => window.__toasts)).not.toContain(RESET_NOTICE);
  expect(pageErrors).toEqual([]);
});

test('without IndexedDB, saving a large route again needs no room for two copies', async ({ page }, testInfo) => {
  // About 2 MB per package: two packages and the cached GPX copy do not fit into localStorage at once.
  const count = 30_000;
  const gpxPath = await writeTrack(testInfo, count);
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { configurable: true, get: () => undefined }));
  await saveWithoutTiles(page);
  const { pageErrors } = await openApp(page, { url: `${START_URL}&c=dw` });
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxImportNewBtn');
  await page.setInputFiles('#gpxFileInput', gpxPath);
  await page.click('#gpxApplyBtn');
  await expect.poll(async () => (await getRouteState(page)).trackPoints, { timeout: 30_000 }).toBe(count);

  const fallbackIds = () => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('munchiesmaps.offlineRoutes') || '{}')));
  expect(await clickSave(page)).toBe('Route saved without offline map tiles.');
  const [firstId] = await fallbackIds();
  await page.evaluate(() => { document.getElementById('offlineSaveProgress').textContent = ''; });
  expect(await clickSave(page)).toBe('Route saved without offline map tiles.');
  const ids = await fallbackIds();
  expect(ids).toHaveLength(1);
  expect(ids[0]).not.toBe(firstId);
  const cached = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), CACHED_ROUTE_KEY);
  expect(cached.offlineRouteId).toBe(ids[0]);
  expect(pageErrors).toEqual([]);
});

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

      const popup = page.locator('.leaflet-popup');
      await expect(async () => {
        await poiMarkers(page).first().click({ force: true, timeout: 2_000 });
        await expect(popup).toHaveCount(1, { timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
      const favorite = popup.locator('.popup-favorite-toggle');
      await expect(favorite, 'favorite button in the popup of a package POI').toHaveAttribute('data-poi-id', /.+/, { timeout: 3_000 });
      const id = await favorite.getAttribute('data-poi-id');
      await expect(popup.locator('.popup-hide-pill'), 'hide button in the popup').toHaveAttribute('data-poi-id', id, { timeout: 3_000 });
      if (variant === 'package of version 1.2.0') expect(packageIds.has(id)).toBe(true);

      await popup.locator('.popup-favorite-toggle').click();
      await expect.poll(async () => (await getRouteState(page)).favorites).toContain(id);
      expect(pageErrors).toEqual([]);
    });
  }
});

test('a broken offline storage shows the reset notice', async ({ page }) => {
  await recordToasts(page);
  await page.addInitScript(() => {
    // Every IndexedDB transaction fails, as with a corrupted database.
    IDBDatabase.prototype.transaction = function brokenTransaction() {
      throw new DOMException('broken for the test', 'InvalidStateError');
    };
  });
  await openApp(page, { url: START_URL });
  await expect.poll(() => page.evaluate(() => window.__toasts)).toContain(RESET_NOTICE);
});

test('a legacy saved route stays until it could be migrated', async ({ page }) => {
  const legacyKey = 'munchiesmaps.savedGpxRoute';
  await recordToasts(page);
  await page.addInitScript(([key, value]) => {
    if (!sessionStorage.getItem('legacySeeded')) {
      sessionStorage.setItem('legacySeeded', '1');
      localStorage.setItem(key, value);
    }
    // IndexedDB is full: the migration cannot store the package.
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function quotaTransaction(names, mode, ...rest) {
      if (mode === 'readwrite') throw new DOMException('Quota exceeded (test)', 'QuotaExceededError');
      return transaction.call(this, names, mode, ...rest);
    };
  }, [legacyKey, readInput('legacy-saved-gpx-route.json').trim()]);
  const { pageErrors } = await openApp(page, { url: START_URL });
  await expect.poll(() => page.locator('.leaflet-marker-icon').count()).toBeGreaterThan(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), legacyKey)).not.toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('munchiesmaps.offlineRoutes'))).toBeNull();
  expect(await page.evaluate(() => window.__toasts)).not.toContain(RESET_NOTICE);
  expect(pageErrors).toEqual([]);
});

/**
 * Berlin (de-be) to Leipzig (de-sn), 1501 points: zoomed in on Berlin, Saxony is not in view, so its
 * POIs are not loaded for the map. Imports it and zooms in on the start.
 */
async function importBerlinLeipzigZoomedIn(page, testInfo) {
  const count = 1500;
  const lines = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    lines.push(`<trkpt lat="${(52.52 - 1.18 * t).toFixed(6)}" lon="${(13.40 - 1.03 * t).toFixed(6)}"></trkpt>`);
  }
  const gpxPath = testInfo.outputPath('berlin-leipzig.gpx');
  await writeFile(gpxPath, `<?xml version="1.0"?><gpx version="1.1" creator="e2e"><trk><trkseg>\n${lines.join('\n')}\n</trkseg></trk></gpx>`);
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxImportNewBtn');
  await page.setInputFiles('#gpxFileInput', gpxPath);
  await page.click('#gpxApplyBtn');
  await expect.poll(async () => (await getRouteState(page)).trackPoints).toBe(count + 1);
  await closeDrawer(page);
  await page.evaluate(() => map.setView([52.52, 13.40], 15, { animate: false }));
  // The map shows only regions in view now (de-be, de-bb): no POI south of Brandenburg.
  await expect.poll(() => page.evaluate(() => filterState.bundeslaender.has('de-sn'))).toBe(false);
  await page.waitForTimeout(1500);
}

/** Clicks the save button and waits until the save progress shows `expected`. */
async function saveAndExpect(page, expected) {
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxSaveBtn');
  await expect(page.locator('#offlineSaveProgress')).toHaveText(expected, { timeout: 60_000 });
}

test('a saved route holds the POIs of the whole route, also when saved zoomed in on its start', async ({ page }, testInfo) => {
  test.slow();
  await saveWithoutTiles(page);
  const { pageErrors } = await openApp(page, { url: START_URL });
  await importBerlinLeipzigZoomedIn(page, testInfo);
  const markersBefore = await poiMarkers(page).count();

  expect(await clickSave(page)).toBe('Route saved without offline map tiles.');
  const pkg = (await readOfflineDb(page)).routes[0];
  const regionsInPackage = new Set(pkg.pois.map((poi) => poi.id.split('__')[0]));
  expect([...regionsInPackage]).toContain('de-sn');
  // POIs around Leipzig, south of Brandenburg's bbox (51.366° N), are in the package.
  expect(pkg.pois.filter((poi) => poi.lat < 51.36).length).toBeGreaterThan(0);
  // The map itself did not change.
  expect(await poiMarkers(page).count()).toBe(markersBefore);
  expect(await page.evaluate(() => filterState.bundeslaender.has('de-sn'))).toBe(false);
  expect(pageErrors).toEqual([]);
});

test('a dataset that cannot be loaded: the save says so and offers to save again', async ({ page }, testInfo) => {
  test.slow();
  await saveWithoutTiles(page);
  // Saxony's POIs fail (server error) from the start, so they are not loaded for the map either. The
  // answers come after a short delay, so the POI progress of the save can be seen.
  const failSaxony = async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({ status: 503, body: 'unavailable' });
  };
  await page.route(/resources\/geojson\/germany\/de-sn\//, failSaxony);
  const { pageErrors } = await openApp(page, { url: START_URL });
  await importBerlinLeipzigZoomedIn(page, testInfo);
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxSaveBtn');
  await expect(page.locator('#offlineSaveProgress')).toHaveText(/^Loading POIs along the route… \d+\/\d+$/);
  const message = 'Route saved, but the POIs of 1 area could not be loaded. Save again with a better connection.';
  await expect(page.locator('#offlineSaveProgress')).toHaveText(message, { timeout: 60_000 });
  const pkg = (await readOfflineDb(page)).routes[0];
  expect(pkg.pois.some((poi) => poi.id.startsWith('de-sn__'))).toBe(false);
  expect(pkg.filters.regions).not.toContain('de-sn');
  await expect(page.locator('#gpxSaveBtn')).toHaveText('Update saved route');
  await expect(page.locator('#gpxSaveBtn')).toBeEnabled();

  // With the connection back, saving again completes the package.
  await page.unroute(/resources\/geojson\/germany\/de-sn\//, failSaxony);
  await saveAndExpect(page, 'Route saved without offline map tiles.');
  const saved = (await readOfflineDb(page)).routes[0];
  expect(saved.pois.some((poi) => poi.id.startsWith('de-sn__'))).toBe(true);
  expect(saved.filters.regions).toContain('de-sn');
  await expect(page.locator('#gpxSaveBtn')).toHaveText('Saved');
  expect(pageErrors).toEqual([]);
});

/** Gives the saved package an offline map of one tile (the tests cannot download real tiles). */
async function giveSavedPackageATile(page) {
  await page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('munchiesmaps-offline');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const store = db.transaction('routes', 'readwrite').objectStore('routes');
      const all = store.getAll();
      all.onsuccess = () => {
        const pkg = all.result[0];
        pkg.mapTexture = {
          type: 'tiles',
          tileSize: 256,
          snapshotZoom: 13,
          detail: 'standard',
          tiles: [{ z: 13, x: 4400, y: 2686, role: 'route', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }]
        };
        const put = store.put(pkg);
        put.onsuccess = () => { db.close(); resolve(); };
        put.onerror = () => reject(put.error);
      };
    };
  }));
}

test('offline, "Update saved route" keeps the offline map; another route does not replace it', async ({ page, context }, testInfo) => {
  await saveWithoutTiles(page);
  const { pageErrors } = await openApp(page, { url: START_URL });
  await importGpx(page);
  expect(await clickSave(page)).toBe('Route saved without offline map tiles.');
  await giveSavedPackageATile(page);
  const before = (await readOfflineDb(page)).routes[0];

  await context.setOffline(true);
  await closeDrawer(page);
  await openPoiPopup(page, { startIndex: 3 });
  await page.locator('.leaflet-popup .popup-favorite-toggle').click();
  await expect(page.locator('#gpxSaveBtn')).toHaveText('Update saved route');
  await saveAndExpect(page, "Route saved. You're offline, so the saved offline map was kept.");
  const after = (await readOfflineDb(page)).routes;
  expect(after).toHaveLength(1);
  expect(after[0].mapTexture).toEqual(before.mapTexture);
  expect(after[0].favoritePoiIds).toHaveLength(1);
  expect(after[0].pois.length).toBe(before.pois.length);

  // Another route, offline: no offline map can be made for it, the saved route stays.
  const lines = Array.from({ length: 50 }, (_, i) => `<trkpt lat="${(52.45 + i * 0.001).toFixed(6)}" lon="13.300000"></trkpt>`);
  const other = testInfo.outputPath('other.gpx');
  await writeFile(other, `<?xml version="1.0"?><gpx version="1.1" creator="e2e"><trk><trkseg>\n${lines.join('\n')}\n</trkseg></trk></gpx>`);
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxImportNewBtn');
  await page.setInputFiles('#gpxFileInput', other);
  await page.click('#gpxApplyBtn');
  await expect.poll(async () => (await getRouteState(page)).trackPoints).toBe(50);
  await saveAndExpect(page, "You're offline. Your saved route is kept; save again when you're online.");
  const kept = (await readOfflineDb(page)).routes;
  expect(kept.map((route) => route.id)).toEqual([after[0].id]);
  expect(kept[0].mapTexture).toEqual(before.mapTexture);
  expect(pageErrors).toEqual([]);
});

test('no map tile can be downloaded although the browser reports a network: the offline map is kept', async ({ page }, testInfo) => {
  test.slow();
  // Dead Wi-Fi or a captive portal: navigator.onLine stays true, but every request fails.
  let networkDown = false;
  await page.route(/tile\.openstreetmap\.org|basemaps\.cartocdn\.com/, (route) => (networkDown
    ? route.abort('internetdisconnected')
    : route.fulfill({ contentType: 'image/png', body: LIGHT_TILE })));
  await page.route(/\.geojson/, (route) => (networkDown ? route.abort('internetdisconnected') : route.continue()));
  const { pageErrors } = await openApp(page, { url: START_URL });
  await importGpx(page);
  await page.selectOption('#offlineMapDetailSelect', 'basic');
  await saveAndExpect(page, /^Saved \d+ route tiles and \d+ context tiles/);
  const before = (await readOfflineDb(page)).routes[0];
  expect(before.mapTexture.type).toBe('tiles');
  expect(before.mapTexture.tiles.length).toBeGreaterThan(0);

  networkDown = true;
  expect(await page.evaluate(() => navigator.onLine)).toBe(true);
  await closeDrawer(page);
  await openPoiPopup(page, { startIndex: 4 });
  await page.locator('.leaflet-popup .popup-favorite-toggle').click();
  await expect(page.locator('#gpxSaveBtn')).toHaveText('Update saved route');
  await saveAndExpect(page, 'Map tiles could not be downloaded. The saved offline map was kept.');
  const after = (await readOfflineDb(page)).routes;
  expect(after).toHaveLength(1);
  expect(after[0].mapTexture).toEqual(before.mapTexture);
  expect(after[0].favoritePoiIds).toHaveLength(1);
  expect(after[0].pois.length).toBeGreaterThanOrEqual(before.pois.length);
  await expect(page.locator('#gpxSaveBtn')).toHaveText('Saved');

  // Another route: no offline map can be made for it, the saved route with its map stays.
  const lines = Array.from({ length: 50 }, (_, i) => `<trkpt lat="${(52.45 + i * 0.001).toFixed(6)}" lon="13.300000"></trkpt>`);
  const other = testInfo.outputPath('other.gpx');
  await writeFile(other, `<?xml version="1.0"?><gpx version="1.1" creator="e2e"><trk><trkseg>\n${lines.join('\n')}\n</trkseg></trk></gpx>`);
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxImportNewBtn');
  await page.setInputFiles('#gpxFileInput', other);
  await page.click('#gpxApplyBtn');
  await expect.poll(async () => (await getRouteState(page)).trackPoints).toBe(50);
  await saveAndExpect(page, 'Map tiles could not be downloaded. Your saved route is kept; save again with a better connection.');
  const kept = (await readOfflineDb(page)).routes;
  expect(kept.map((route) => route.id)).toEqual([after[0].id]);
  expect(kept[0].mapTexture).toEqual(before.mapTexture);

  // Without a saved offline map, the route is saved without one, and the message says why.
  await page.click('#gpxDeleteSavedBtn');
  await expect.poll(async () => (await readOfflineDb(page)).routes.length).toBe(0);
  await saveAndExpect(page, /^Map tiles could not be downloaded\. Route saved without an offline map\./);
  expect((await readOfflineDb(page)).routes[0].mapTexture.type).not.toBe('tiles');
  expect(pageErrors).toEqual([]);
});
