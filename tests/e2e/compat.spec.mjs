// Compatibility tests: files, links and stored data written by the version before the refactor
// (3ce36ec) must still work, and the app must react to them exactly like that version did.
//
// - fixtures/compat/inputs/: files the old version wrote (route backup, stored routes, …).
// - fixtures/compat/expected/: what the old version showed and stored for each scenario.
// Both are recorded by `node scripts/compat-fixtures.mjs` (see fixtures/compat/README.md).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  APP_ROOT, BERLIN_GPX, CACHED_ROUTE_KEY, EXPECTED_DIR, FALLBACK_ROUTES_KEY, LEGACY_ROUTE_KEY, RECORD, START_URL,
  captureState, closeDrawer, download, importBackup, importRoute, inputPath, loadSavedRoute,
  matchExpected, normalizeBackup, openApp, openDrawerSection, preparePage, readInput, readOfflineDb,
  seedOfflineDb, settle, summarizeGpx, summarizeRoutePackage, waitFor, writeInput
} from './compat-lib.mjs';
import { favoriteAndHidePois } from './helpers.mjs';

// ---------------------------------------------------------------------------------------------
// Input files, recorded once from the old version (COMPAT_RECORD=inputs)
// ---------------------------------------------------------------------------------------------

test.describe('record inputs', () => {
  test.skip(RECORD !== 'inputs', 'only while recording the inputs from the version before the refactor');

  test('route session with IndexedDB', async ({ page }) => {
    const tracker = await preparePage(page);
    await openApp(page, tracker, `${START_URL}&c=bc,dw,ff,tp`);
    await importRoute(page, tracker);
    await favoriteAndHidePois(page);
    await settle(page, tracker);

    await openDrawerSection(page, 'gpxBody');
    writeInput('route-backup-v1.json', (await download(page, '#exportRouteBackupBtn')).text);

    await page.locator('#offlineMapDetailSelect').selectOption('off', { force: true });
    await page.click('#gpxSaveBtn');
    await waitFor(page, () => activeRouteSource === 'offline-route-package');
    await settle(page, tracker);
    const db = await readOfflineDb(page);
    expect(db.routes).toHaveLength(1);
    writeInput('offline-route-1.2.0.json', JSON.stringify(db.routes[0], null, 2));
    const linked = await page.evaluate((key) => localStorage.getItem(key), CACHED_ROUTE_KEY);
    writeInput('cached-gpx-route-v2-linked.json', linked);
    // The same entry when its IndexedDB package is gone (storage reset), as older versions wrote it.
    const { offlineRouteId, ...unlinked } = JSON.parse(linked);
    expect(offlineRouteId).toBeTruthy();
    writeInput('cached-gpx-route-v2.json', JSON.stringify(unlinked));
  });

  test('route session without IndexedDB', async ({ page }) => {
    const tracker = await preparePage(page, { disableIndexedDb: true });
    await openApp(page, tracker, `${START_URL}&c=bc,dw,ff,tp`);
    await importRoute(page, tracker);
    await favoriteAndHidePois(page);
    await openDrawerSection(page, 'gpxBody');
    await page.locator('#offlineMapDetailSelect').selectOption('off', { force: true });
    await page.click('#gpxSaveBtn');
    await waitFor(page, () => activeRouteSource === 'offline-route-package');
    await settle(page, tracker);
    writeInput('offline-routes-fallback.json', await page.evaluate((key) => localStorage.getItem(key), FALLBACK_ROUTES_KEY));
  });

  test('legacy saved route', async () => {
    // Before IndexedDB (until commit 37e4eac), "Save route" stored only { rawText } under this key.
    writeInput('legacy-saved-gpx-route.json', JSON.stringify({ rawText: readFileSync(BERLIN_GPX, 'utf8').trim() }));
    // The first versions of the route cache stored the GPX text as a JSON string.
    writeInput('cached-gpx-route-v2-string.json', JSON.stringify(readFileSync(BERLIN_GPX, 'utf8').trim()));
  });
});

// ---------------------------------------------------------------------------------------------
// Scenarios: compared with the old version (or recorded from it with COMPAT_RECORD=expected)
// ---------------------------------------------------------------------------------------------

test.describe('compatibility', () => {
  test.skip(RECORD === 'inputs', 'inputs are recorded first');

  test.describe('share links and bookmarks', () => {
    // Every format a link out there may have: current (v=2), v=1 names, no version, SEO deep links,
    // region masks, country aliases and invalid values.
    const LINKS = {
      'v2-basic': 'v=2&a=52.52000&o=13.40500&z=13',
      'v2-all-options': 'v=2&a=48.13700&o=11.57500&z=13&t=d&b=1&h=1&m=1&pz=11&c=bc,ff,tp',
      'v2-options-off': 'v=2&a=48.13700&o=11.57500&z=13&t=l&b=0&h=0&m=0&pz=9',
      'v2-regions': 'v=2&a=52.52000&o=13.40500&z=13&s=de:9hc',
      'v2-regions-several-countries': 'v=2&a=52.52000&o=13.40500&z=13&s=de:9hc;cz:1o;pl:pa8',
      'v2-regions-country-off': 'v=2&a=52.52000&o=13.40500&z=13&s=de:0',
      'v2-country-aliases': 'v=2&a=52.52000&o=13.40500&z=13&s=germany:9hc;czechia:1o',
      'v2-3d': 'v=2&a=52.52000&o=13.40500&z=13&3d=1&p=45&r=30',
      'v1-long-names': 'v=1&lat=52.52&lng=13.405&zoom=13&theme=dark&badges=1&hideNoBadges=1&includeMissing=1&minPoiZoom=10&categories=fast_food,toilets_public',
      'no-version': 'lat=52.52&lng=13.405&zoom=13&c=ff,dw',
      'legacy-states-ids': 'lat=52.52&lng=13.405&zoom=13&states=de-be,de-bb',
      'legacy-states-codes': 'v=1&a=52.52&o=13.405&z=13&states=BE,BB',
      'seo-deep-link': 'c=fast_food&a=52.5200&o=13.4050&z=11',
      'zoom-too-low': 'v=2&a=52.52000&o=13.40500&z=8',
      'unknown-version': 'v=3&a=52.52&o=13.405&z=13&t=d',
      'invalid-values': 'v=2&a=abc&o=&z=99&c=zz,ff&s=xx:!!;de:zzzzzzzz&pz=50&b=yes'
    };
    for (const [name, query] of Object.entries(LINKS)) {
      test(name, async ({ page }) => {
        const tracker = await preparePage(page);
        await openApp(page, tracker, `index.html?${query}`);
        matchExpected(`link-${name}`, await captureState(page));
        expect(tracker.pageErrors).toEqual([]);
      });
    }

    test('region bit order', async ({ page }) => {
      // Each bit of an s=<country>:<mask> link must still mean the same region.
      const tracker = await preparePage(page);
      await openApp(page, tracker);
      const order = RECORD === 'expected'
        ? await page.evaluate(() => REGION_ORDER) // a script global in the old version
        : JSON.parse(readFileSync(path.join(EXPECTED_DIR, 'region-order.json'), 'utf8')).order;
      const probes = await page.evaluate((orderByCountry) => Object.fromEntries(
        Object.entries(orderByCountry).map(([country, ids]) => [country, ids.map((_, index) => {
          const mask = (1n << BigInt(ids.length - 1 - index)).toString(36);
          return [...(parseRegionStateParam(`${country}:${mask}`)[country] || [])];
        })])
      ), order);
      matchExpected('region-order', { order, probes });
    });
  });

  test.describe('route backups', () => {
    test('import a backup file', async ({ page }) => {
      const tracker = await preparePage(page);
      await openApp(page, tracker);
      await importBackup(page, tracker, inputPath('route-backup-v1.json'));
      matchExpected('backup-import', await captureState(page));
      expect(tracker.pageErrors).toEqual([]);
    });

    test('export after import: same backup and GPX format', async ({ page }) => {
      const tracker = await preparePage(page);
      await openApp(page, tracker);
      await importBackup(page, tracker, inputPath('route-backup-v1.json'));
      await openDrawerSection(page, 'gpxBody');
      const backup = await download(page, '#exportRouteBackupBtn');
      const gpx = await download(page, '#gpxExportBtn');
      matchExpected('backup-export', {
        backupFileName: backup.name.replace(/\d{4}-\d{2}-\d{2}-\d{4}-[a-z-]+/, '<date>-<time>-<snack>'),
        backup: normalizeBackup(backup.text),
        gpxFileName: gpx.name,
        gpx: summarizeGpx(gpx.text)
      });
    });
  });

  test.describe('saved routes', () => {
    test('route cached in localStorage', async ({ page }) => {
      const tracker = await preparePage(page, { storage: { [CACHED_ROUTE_KEY]: readInput('cached-gpx-route-v2.json').trim() } });
      await openApp(page, tracker);
      const atStart = await captureState(page);
      await loadSavedRoute(page, tracker);
      matchExpected('saved-cached-route', { atStart, afterLoad: await captureState(page) });
      expect(tracker.pageErrors).toEqual([]);
    });

    test('route cached as a plain GPX string', async ({ page }) => {
      const tracker = await preparePage(page, { storage: { [CACHED_ROUTE_KEY]: readInput('cached-gpx-route-v2-string.json').trim() } });
      await openApp(page, tracker);
      await loadSavedRoute(page, tracker);
      matchExpected('saved-cached-string', { afterLoad: await captureState(page) });
      expect(tracker.pageErrors).toEqual([]);
    });

    test('route package in IndexedDB', async ({ page }) => {
      const tracker = await preparePage(page);
      await seedOfflineDb(page, [JSON.parse(readInput('offline-route-1.2.0.json'))]);
      await openApp(page, tracker);
      const atStart = await captureState(page);
      await loadSavedRoute(page, tracker);
      matchExpected('saved-offline-package', { atStart, afterLoad: await captureState(page) });
      expect(tracker.pageErrors).toEqual([]);
    });

    test('cached route linked to its IndexedDB package', async ({ page }) => {
      const tracker = await preparePage(page, { storage: { [CACHED_ROUTE_KEY]: readInput('cached-gpx-route-v2-linked.json').trim() } });
      await seedOfflineDb(page, [JSON.parse(readInput('offline-route-1.2.0.json'))]);
      await openApp(page, tracker);
      await loadSavedRoute(page, tracker);
      const db = await readOfflineDb(page);
      matchExpected('saved-linked-route', {
        afterLoad: await captureState(page),
        packages: db.routes.map(summarizeRoutePackage)
      });
    });

    test('route packages in localStorage when IndexedDB is unavailable', async ({ page }) => {
      const tracker = await preparePage(page, {
        disableIndexedDb: true,
        storage: { [FALLBACK_ROUTES_KEY]: readInput('offline-routes-fallback.json').trim() }
      });
      await openApp(page, tracker);
      await loadSavedRoute(page, tracker);
      matchExpected('saved-fallback-route', { afterLoad: await captureState(page) });
    });

    test('legacy saved route is migrated to IndexedDB', async ({ page }) => {
      const tracker = await preparePage(page, { storage: { [LEGACY_ROUTE_KEY]: readInput('legacy-saved-gpx-route.json').trim() } });
      await openApp(page, tracker);
      const atStart = await captureState(page);
      const db = await readOfflineDb(page);
      await loadSavedRoute(page, tracker);
      matchExpected('saved-legacy-route', {
        atStart,
        database: { version: db.version, packages: db.routes.map(summarizeRoutePackage) },
        afterLoad: await captureState(page)
      });
    });

    test('saving a route writes the same package format', async ({ page }) => {
      const tracker = await preparePage(page);
      await openApp(page, tracker);
      await importBackup(page, tracker, inputPath('route-backup-v1.json'));
      await openDrawerSection(page, 'gpxBody');
      await page.locator('#offlineMapDetailSelect').selectOption('off', { force: true });
      await page.click('#gpxSaveBtn');
      await waitFor(page, () => activeRouteSource === 'offline-route-package');
      await settle(page, tracker);
      const db = await readOfflineDb(page);
      const pkg = summarizeRoutePackage(db.routes[0]);
      matchExpected('save-route-package', {
        database: { version: db.version, count: db.routes.length },
        // The POI snapshot depends on the data of the day; its form is compared, not its length.
        package: { ...pkg, pois: pkg.pois > 0 },
        poiKeys: [...new Set((db.routes[0].pois || []).flatMap((poi) => Object.keys(poi)))].sort(),
        afterSave: await captureState(page)
      });
    });
  });

  test.describe('settings in localStorage', () => {
    test('stored settings are applied on start', async ({ page }) => {
      const tracker = await preparePage(page, {
        storage: {
          theme: 'dark',
          clusterThreshold: '50',
          minPoiZoom: '11',
          offlineMapDetail: 'high',
          'munchiesmaps.lastKnownLocation': { ageMs: 60_000, value: { lat: 48.137, lng: 11.575, accuracy: 25 } }
        }
      });
      await openApp(page, tracker, 'index.html');
      matchExpected('settings-read', await captureState(page));
    });

    test('changed settings are stored under the same keys', async ({ page }) => {
      const tracker = await preparePage(page);
      await openApp(page, tracker);
      // Same effect as using the controls: set the value, fire the change event.
      await page.evaluate(() => {
        const change = (id, apply) => {
          const el = document.getElementById(id);
          apply(el);
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        change('darkModeToggle', (el) => { el.checked = true; });
        change('toggleBadges', (el) => { el.checked = true; });
        change('clusterThresholdInput', (el) => { el.value = '77'; });
        change('minPoiZoomInput', (el) => { el.value = '12'; });
        change('offlineMapDetailSelect', (el) => { el.value = 'very_high'; });
      });
      await closeDrawer(page);
      await settle(page, tracker);
      matchExpected('settings-write', await captureState(page));
    });
  });

  test.describe('identifiers', () => {
    test('POI ids', () => {
      // Favorites, hidden POIs, backups and saved routes refer to POIs by this id.
      const require = createRequire(import.meta.url);
      const { getPoiStableId } = require(path.join(APP_ROOT, 'js', 'route-state.js'));
      const feature = (properties, coordinates = [13.405, 52.52], id) => ({ type: 'Feature', id, properties, geometry: { type: 'Point', coordinates } });
      const cases = [
        [feature({ id: 1065858668, osm_type: 'way', category: 'shelters' }), 'de-bb__shelters'],
        [feature({ id: '123', osm_type: 'node', categoryId: 'fast_food' }), 'de-be__fast_food'],
        [feature({ osm_id: 77, osm_type: 'relation', categoryID: 'fuel' }), 'cz-10__fuel'],
        [feature({ osm_type: 'NODE' }, [13.4, 52.5], 'node/42'), 'de-be__kiosks'],
        [feature({ '@id': 'way/9', osm_type: 'way' }), 'de-be__toilets_public'],
        [feature({ id: '', osm_type: 'way', category: 'bakerys_cafes' }, [13.123456789, 52.987654321]), 'de-be__bakerys_cafes'],
        [feature({ id: null }, ['x', 52]), 'de-be__fast_food'],
        [feature({ id: 5 }), ''],
        [null, 'de-be__fast_food']
      ];
      matchExpected('poi-ids', cases.map(([f, key]) => getPoiStableId(f, key)));
    });

    test('storage, cache and database names', () => {
      const read = (file) => readFileSync(path.join(APP_ROOT, file), 'utf8');
      const sw = read('sw.js');
      const store = read('js/offline-route-store.js');
      const cacheNames = [...sw.matchAll(/const \w+_CACHE(?:_NAME)? = [`'"]([^`'"]+)[`'"]/g)].map((m) => m[1]);
      matchExpected('storage-names', {
        serviceWorkerCaches: cacheNames,
        offlineDatabase: {
          name: (store.match(/DB_NAME = '([^']+)'/) || [])[1],
          version: Number((store.match(/DB_VERSION = (\d+)/) || [])[1]),
          store: (store.match(/STORE_NAME = '([^']+)'/) || [])[1],
          legacyKey: (store.match(/LEGACY_KEY = '([^']+)'/) || [])[1],
          fallbackKey: (store.match(/localStorage\.getItem\('([^']+)'\)/) || [])[1]
        }
      });
    });
  });
});
