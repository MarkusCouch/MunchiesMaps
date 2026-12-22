// Helpers of the compatibility tests (compat.spec.mjs).
//
// The same flows run against the current app and, to record the expectations, against the version
// before the refactor (see scripts/compat-fixtures.mjs). They therefore only use what both versions
// offer: URLs, the DOM, browser storage and the former script globals listed in
// docs/refactor/inventory.md (map, appState, filterState, poiVisibilityState, …).
import { expect } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..', '..');
/** Folder of the app under test: the working tree, or an old version while recording. */
export const APP_ROOT = path.resolve(process.env.E2E_APP_ROOT || repoRoot);
export const COMPAT_DIR = path.join(here, 'fixtures', 'compat');
export const INPUT_DIR = path.join(COMPAT_DIR, 'inputs');
export const EXPECTED_DIR = path.join(COMPAT_DIR, 'expected');
export const BERLIN_GPX = path.join(here, 'fixtures', 'berlin-route.gpx');
/** 'inputs' writes the files an old version produced, 'expected' what it shows for them. */
export const RECORD = process.env.COMPAT_RECORD || '';

export const START_URL = 'index.html?v=2&a=52.52000&o=13.40500&z=12';
export const CACHED_ROUTE_KEY = 'munchiesmaps_cached_gpx_route_v2';
export const LEGACY_ROUTE_KEY = 'munchiesmaps.savedGpxRoute';
export const FALLBACK_ROUTES_KEY = 'munchiesmaps.offlineRoutes';

export const inputPath = (name) => path.join(INPUT_DIR, name);
export const readInput = (name) => readFileSync(inputPath(name), 'utf8');

export function writeInput(name, content) {
  mkdirSync(INPUT_DIR, { recursive: true });
  writeFileSync(inputPath(name), content.endsWith('\n') ? content : `${content}\n`);
}

/** Compares with expected/<name>.json, or writes it while recording expectations. */
export function matchExpected(name, actual) {
  const file = path.join(EXPECTED_DIR, `${name}.json`);
  if (RECORD === 'expected') {
    mkdirSync(EXPECTED_DIR, { recursive: true });
    writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
    return;
  }
  expect(actual, `same result as the version before the refactor (${path.relative(repoRoot, file)})`)
    .toEqual(JSON.parse(readFileSync(file, 'utf8')));
}

/**
 * Prepares a page: external hosts blocked, intro hidden, analytics declined, storage seeded once
 * (not again on reload), optionally without IndexedDB. Collects page errors and map toasts.
 */
export async function preparePage(page, { storage = {}, disableIndexedDb = false } = {}) {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.context().route(
    /basemaps\.cartocdn\.com|tile\.openstreetmap\.org|googletagmanager\.com|google-analytics\.com|script\.google\.com|open-meteo\.com|rainviewer\.com/,
    (route) => route.abort()
  );
  const pending = new Set();
  page.on('request', (req) => pending.add(req));
  page.on('requestfinished', (req) => pending.delete(req));
  page.on('requestfailed', (req) => pending.delete(req));
  await page.addInitScript(({ entries, noIdb }) => {
    if (noIdb) Object.defineProperty(window, 'indexedDB', { configurable: true, get: () => undefined });
    try {
      if (!sessionStorage.getItem('compatSeeded')) {
        sessionStorage.setItem('compatSeeded', '1');
        localStorage.setItem('munchiesMapsHideIntro', 'true');
        localStorage.setItem('munchiesAnalyticsConsent', 'denied');
        Object.entries(entries).forEach(([key, value]) => {
          // { ageMs, value } stores value as JSON with timestamp = now - ageMs (e.g. last location).
          const stored = value && typeof value === 'object'
            ? JSON.stringify({ ...value.value, timestamp: Date.now() - value.ageMs })
            : value;
          localStorage.setItem(key, stored);
        });
      }
    } catch (_) { /* ignore */ }
    window.compatToasts = [];
    document.addEventListener('DOMContentLoaded', () => {
      const toast = document.getElementById('mapToast');
      if (!toast) return;
      new MutationObserver(() => {
        const text = toast.textContent.trim();
        if (text && window.compatToasts[window.compatToasts.length - 1] !== text) window.compatToasts.push(text);
      }).observe(toast, { childList: true, characterData: true, subtree: true });
    });
  }, { entries: storage, noIdb: disableIndexedDb });
  return { pageErrors, pending };
}

/** Waits until no request is pending and URL, view, route and markers stayed the same for 1.5 s. */
export async function settle(page, tracker, { quietMs = 1500, timeout = 30_000 } = {}) {
  const started = Date.now();
  let last = '';
  let since = Date.now();
  while (Date.now() - started < timeout) {
    const fingerprint = await page.evaluate(() => {
      const center = window.map?.getCenter?.();
      return JSON.stringify([
        location.search,
        center && [center.lat, center.lng, window.map.getZoom()],
        document.querySelectorAll('.leaflet-marker-icon').length,
        window.appState?.gpxTrackLatLngs?.length || 0
      ]);
    }).catch(() => 'navigating');
    if (fingerprint !== last || tracker.pending.size) {
      last = fingerprint;
      since = Date.now();
    } else if (Date.now() - since >= quietMs) {
      return;
    }
    await page.waitForTimeout(150);
  }
  throw new Error('The app did not settle');
}

export async function waitFor(page, fn, arg, { timeout = 20_000 } = {}) {
  await page.waitForFunction(fn, arg, { timeout, polling: 100 });
}

export async function openApp(page, tracker, url = START_URL) {
  await page.goto(url);
  await waitFor(page, () => document.querySelector('#map .leaflet-pane'));
  await settle(page, tracker);
}

export async function openDrawerSection(page, targetId) {
  if ((await page.locator('#layerDrawer').getAttribute('aria-hidden')) !== 'false') {
    await page.click('#layerDrawerToggle');
  }
  const header = page.locator(`button.accordion-header[data-target="${targetId}"]`);
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await waitFor(page, (id) => document.querySelector(`button.accordion-header[data-target="${id}"]`)
    ?.getAttribute('aria-expanded') === 'true', targetId);
}

export async function closeDrawer(page) {
  if ((await page.locator('#layerDrawer').getAttribute('aria-hidden')) === 'false') {
    await page.click('#layerDrawerClose');
  }
}

/** Everything a user could notice, and every stored contract value. Volatile ids and times are left out. */
export async function captureState(page) {
  return page.evaluate(({ cachedKey, legacyKey, fallbackKey }) => {
    const byId = (id) => document.getElementById(id);
    const center = map.getCenter();
    const parse = (raw) => { try { return JSON.parse(raw); } catch (_) { return raw; } };
    const summarizeCachedRoute = (raw) => {
      if (raw == null) return null;
      const value = parse(raw);
      if (!value || typeof value !== 'object') return { type: typeof value };
      return {
        keys: Object.keys(value).sort(),
        gpxRawLength: typeof value.gpxRaw === 'string' ? value.gpxRaw.length : null,
        hiddenPoiIds: value.hiddenPoiIds ?? null,
        favoritePoiIds: value.favoritePoiIds ?? null,
        hasOfflineRouteId: typeof value.offlineRouteId === 'string' && value.offlineRouteId !== ''
      };
    };
    const fallbackRoutes = parse(localStorage.getItem(fallbackKey));
    const routeOnMap = Boolean(appState.gpxLayer && map.hasLayer(appState.gpxLayer));
    // With a route, the app sets the cluster threshold to the number of visible POIs: that number
    // follows the POI data of the day, so only its form is compared.
    const threshold = (value) => (routeOnMap && /^\d+$/.test(value ?? '') ? '<visible POI count>' : value);
    return {
      search: location.search,
      view: { lat: center.lat.toFixed(5), lng: center.lng.toFixed(5), zoom: map.getZoom() },
      theme: document.documentElement.dataset.theme || null,
      categories: [...filterState.kategorien].sort(),
      germanRegions: [...filterState.bundeslaender].filter((id) => /^de-/.test(id)).sort(),
      regionModes: [...regionManualModeById.entries()].sort((a, b) => a[0].localeCompare(b[0])),
      flags: {
        badges: appState.showBadges ?? null,
        hideNoBadges: appState.hideNoBadges ?? null,
        includeMissing: appState.includeMissingData ?? null
      },
      controls: {
        darkMode: byId('darkModeToggle').checked,
        badges: byId('toggleBadges').checked,
        minPoiZoom: byId('minPoiZoomInput').value,
        clusterThreshold: threshold(byId('clusterThresholdInput').value),
        offlineMapDetail: byId('offlineMapDetailSelect').value,
        radiusKm: byId('gpxRadiusKm').value
      },
      route: {
        trackPoints: Array.isArray(appState.gpxTrackLatLngs) ? appState.gpxTrackLatLngs.length : 0,
        trackOnMap: routeOnMap,
        favorites: [...poiVisibilityState.favoritePoiIds].sort(),
        hidden: [...poiVisibilityState.hiddenPoiIds].sort(),
        favoritesOnly: Boolean(poiVisibilityState.favoritesOnlyActive),
        source: typeof activeRouteSource !== 'undefined' ? activeRouteSource : null
      },
      storage: {
        theme: localStorage.getItem('theme'),
        clusterThreshold: threshold(localStorage.getItem('clusterThreshold')),
        minPoiZoom: localStorage.getItem('minPoiZoom'),
        offlineMapDetail: localStorage.getItem('offlineMapDetail'),
        cachedRoute: summarizeCachedRoute(localStorage.getItem(cachedKey)),
        legacySavedRoute: localStorage.getItem(legacyKey) !== null,
        fallbackRouteCount: fallbackRoutes && typeof fallbackRoutes === 'object' ? Object.keys(fallbackRoutes).length : 0
      },
      toasts: window.compatToasts || []
    };
  }, { cachedKey: CACHED_ROUTE_KEY, legacyKey: LEGACY_ROUTE_KEY, fallbackKey: FALLBACK_ROUTES_KEY });
}

/** The routes in IndexedDB (munchiesmaps-offline v2, store routes), as full records. */
export async function readOfflineDb(page) {
  return page.evaluate(() => new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') { resolve(null); return; }
    const req = indexedDB.open('munchiesmaps-offline');
    req.onerror = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('routes')) { db.close(); resolve({ version: db.version, routes: [] }); return; }
      const all = db.transaction('routes', 'readonly').objectStore('routes').getAll();
      all.onsuccess = () => { const version = db.version; db.close(); resolve({ version, routes: all.result }); };
      all.onerror = () => { db.close(); resolve(null); };
    };
  }));
}

/** Writes route records into IndexedDB the way the app creates the database. Call before openApp. */
export async function seedOfflineDb(page, routes) {
  await page.goto('robots.txt');
  await page.evaluate((records) => new Promise((resolve, reject) => {
    const req = indexedDB.open('munchiesmaps-offline', 2);
    req.onupgradeneeded = () => req.result.createObjectStore('routes', { keyPath: 'id' });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('routes', 'readwrite');
      records.forEach((record) => tx.objectStore('routes').put(record));
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), routes);
}

/** Shape of a stored route package: structure and values that do not depend on time or random ids. */
export function summarizeRoutePackage(pkg) {
  if (!pkg) return null;
  const route = pkg.route || {};
  return {
    keys: Object.keys(pkg).sort(),
    version: pkg.version ?? null,
    route: {
      keys: Object.keys(route).sort(),
      gpxRawLength: typeof route.gpxRaw === 'string' ? route.gpxRaw.length : null,
      latlngs: Array.isArray(route.latlngs) ? route.latlngs.length : null,
      bbox: route.bbox ?? null,
      radius: route.radius ?? null
    },
    view: pkg.view ?? null,
    filters: pkg.filters ?? null,
    pois: Array.isArray(pkg.pois) ? pkg.pois.length : null,
    hiddenPoiIds: pkg.hiddenPoiIds ?? null,
    favoritePoiIds: pkg.favoritePoiIds ?? null,
    mapTexture: pkg.mapTexture && typeof pkg.mapTexture === 'object' ? Object.keys(pkg.mapTexture).sort() : (pkg.mapTexture ?? null)
  };
}

/** Imports the Berlin GPX route with the given radius. */
export async function importRoute(page, tracker, { radiusKm = '0.5' } = {}) {
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxImportNewBtn');
  await page.fill('#gpxRadiusKm', radiusKm);
  await page.setInputFiles('#gpxFileInput', BERLIN_GPX);
  await page.click('#gpxApplyBtn');
  await waitFor(page, () => (appState.gpxTrackLatLngs?.length || 0) > 10
    && document.querySelectorAll('.leaflet-marker-icon.mm-marker-wrap').length > 10);
  await settle(page, tracker);
}

/** Clicks "Load saved route" and waits until the app is quiet again. */
export async function loadSavedRoute(page, tracker) {
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxLoadSavedBtn');
  await waitFor(page, () => Boolean(appState.gpxLayer && map.hasLayer(appState.gpxLayer)));
  await settle(page, tracker);
}

/** Imports a route backup file through "Load backup". */
export async function importBackup(page, tracker, file) {
  await openDrawerSection(page, 'gpxBody');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#loadRouteBackupBtn')]);
  await chooser.setFiles(file);
  await waitFor(page, () => Boolean(appState.gpxLayer && map.hasLayer(appState.gpxLayer)));
  await settle(page, tracker);
}

export async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
  const stream = await file.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return { name: file.suggestedFilename(), text: Buffer.concat(chunks).toString('utf8') };
}

/**
 * Route backup without the parts that change on every export or with the POI data of the day
 * (the snapshot of a hidden POI is taken from the current data).
 */
export function normalizeBackup(text) {
  const backup = JSON.parse(text);
  return {
    ...backup,
    createdAt: typeof backup.createdAt === 'string' ? 'ISO date' : backup.createdAt,
    hiddenPoiSnapshots: (backup.hiddenPoiSnapshots || []).map((poi) => ({
      keys: Object.keys(poi).sort(),
      id: poi.id,
      categoryId: poi.categoryId,
      hasProperties: Boolean(poi.properties && typeof poi.properties === 'object')
    }))
  };
}

/**
 * Structure of a GPX export. Waypoints depend on the POI data of the day, so only their form is
 * compared: element and attribute names and the GPX keyword (cmt) of each category (type).
 */
export function summarizeGpx(xml) {
  const unique = (list) => [...new Set(list)].sort();
  const text = (body, tag) => (body.match(new RegExp(`<${tag}>([^<]*)</${tag}>`)) || [])[1] ?? null;
  const wpts = [...xml.matchAll(/<wpt\b([^>]*)>([\s\S]*?)<\/wpt>/g)].map((m) => ({ attrs: m[1], body: m[2] }));
  return {
    head: xml.slice(0, xml.indexOf('<trkpt')),
    trackPoints: (xml.match(/<trkpt\b/g) || []).length,
    firstTrackPoint: (xml.match(/<trkpt\b[^>]*><\/trkpt>/) || [''])[0],
    afterTrack: xml.includes('</trkseg></trk>'),
    tail: xml.slice(-6),
    hasWaypoints: wpts.length > 0,
    waypointAttributes: unique(wpts.flatMap((w) => [...w.attrs.matchAll(/([a-z]+)=/g)].map((a) => a[1]))),
    waypointElements: unique(wpts.flatMap((w) => [...w.body.matchAll(/<([a-z]+)\b/g)].map((a) => a[1]))),
    keywords: Object.fromEntries(unique(wpts.map((w) => `${text(w.body, 'type')}\t${text(w.body, 'cmt')}`)).map((pair) => pair.split('\t'))),
    symbols: unique(wpts.map((w) => text(w.body, 'sym')))
  };
}
