// "Hide first / last … km" in the hide menu: POIs near the start and the end of the route are left
// out, favorites stay, the values are saved with the route (saved route, cached route, backup).
import { test, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import {
  BERLIN_GPX, closeDrawer, getRouteState, importGpx, openApp, openDrawerSection, poiMarkers
} from './helpers.mjs';
import { readOfflineDb } from './compat-lib.mjs';

const START_URL = 'index.html?v=2&a=52.52000&o=13.40500&z=12';
const CACHED_ROUTE_KEY = 'munchiesmaps_cached_gpx_route_v2';
const RADIUS_METERS = 300; // default route radius
// The app measures to the track points and the two cut positions, this test to the track every
// 10 m: a few metres of slack keep both views from disagreeing at the edge of the radius.
const SLACK_METERS = 15;

// --- Track geometry, computed here to check which POIs may be on the map -----------------------
function parseTrack(gpxText) {
  return [...gpxText.matchAll(/<trkpt lat="([-\d.]+)" lon="([-\d.]+)"/g)].map((m) => ({ lat: Number(m[1]), lon: Number(m[2]) }));
}

function haversine(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const x = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

/** The track every ~10 m, each point with its distance along the track. */
function densify(track) {
  const out = [{ ...track[0], along: 0 }];
  let along = 0;
  for (let i = 1; i < track.length; i += 1) {
    const a = track[i - 1];
    const b = track[i];
    const d = haversine(a, b);
    const steps = Math.max(1, Math.ceil(d / 10));
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      out.push({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t, along: along + d * t });
    }
    along += d;
  }
  return out;
}

/** True if the POI lies within the radius of the track between `fromMeters` and `toMeters`. */
function nearPart(poi, dense, fromMeters, toMeters) {
  return dense.some((p) => p.along >= fromMeters && p.along <= toMeters && haversine(poi, p) <= RADIUS_METERS + SLACK_METERS);
}

const key = (poi) => `${poi.lat.toFixed(6)},${poi.lon.toFixed(6)}`;
const keys = (pois) => [...new Set(pois.map(key))].sort();

async function writeOutAndBack(testInfo) {
  const gpx = await readFile(BERLIN_GPX, 'utf8');
  const track = parseTrack(gpx);
  const outAndBack = track.concat(track.slice(0, -1).reverse());
  const file = testInfo.outputPath('out-and-back.gpx');
  await writeFile(file, `<?xml version="1.0"?><gpx version="1.1" creator="e2e"><trk><trkseg>\n${
    outAndBack.map((p) => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"></trkpt>`).join('\n')
  }\n</trkseg></trk></gpx>`);
  return { file, track: outAndBack };
}

// --- UI helpers ---------------------------------------------------------------------------------
async function openHideMenu(page) {
  await closeDrawer(page);
  if (!(await page.locator('#poiHideMenu').isVisible())) await page.click('#poiHideToggleBtn');
  await expect(page.locator('#poiHideMenu')).toBeVisible();
}

async function closeHideMenu(page) {
  if (await page.locator('#poiHideMenu').isVisible()) await page.click('#poiHideToggleBtn');
  await expect(page.locator('#poiHideMenu')).toBeHidden();
}

/** Types both values into the hide menu and confirms each with Enter. */
async function setHiddenKm(page, startKm, endKm) {
  await openHideMenu(page);
  await page.fill('#poiTrimStartKm', String(startKm));
  await page.locator('#poiTrimStartKm').press('Enter');
  await page.fill('#poiTrimEndKm', String(endKm));
  await page.locator('#poiTrimEndKm').press('Enter');
}

/** The waypoints of "Export POIs with GPX" (share popover): the POIs shown in the map view. */
async function exportedPois(page) {
  await closeDrawer(page);
  await page.click('#shareMainBtn');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#exportGpxAction')]);
  const text = await readFile(await download.path(), 'utf8');
  return [...text.matchAll(/<wpt lat="([-\d.]+)" lon="([-\d.]+)">/g)].map((m) => ({ lat: Number(m[1]), lon: Number(m[2]) }));
}

async function saveRoute(page) {
  await closeHideMenu(page);
  await openDrawerSection(page, 'gpxBody');
  await page.selectOption('#offlineMapDetailSelect', 'off');
  await page.click('#gpxSaveBtn');
  await expect(page.locator('#gpxSaveBtn')).toHaveText('Saved', { timeout: 30_000 });
}

async function loadSavedRoute(page) {
  await page.reload();
  await expect(page.locator('#map .leaflet-pane').first()).toBeAttached();
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxLoadSavedBtn');
  await expect.poll(async () => (await getRouteState(page)).trackOnMap).toBe(true);
}

/** The number of POI markers once it stopped changing (markercluster adds them in chunks). */
async function stableMarkerCount(page) {
  let last = -1;
  await expect.poll(async () => {
    const count = await poiMarkers(page).count();
    const stable = count === last;
    last = count;
    return stable;
  }, { intervals: [500] }).toBe(true);
  return last;
}

const readCachedRoute = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), CACHED_ROUTE_KEY);

async function berlinGeometry() {
  const dense = densify(parseTrack(await readFile(BERLIN_GPX, 'utf8')));
  return { dense, length: dense[dense.length - 1].along };
}

// --- Tests --------------------------------------------------------------------------------------
test('POIs near the first and last km are left out and come back at 0', async ({ page }) => {
  const { pageErrors } = await openApp(page, { url: START_URL });
  await importGpx(page);
  const { dense, length } = await berlinGeometry();
  const all = await exportedPois(page);
  const keptPart = (poi) => nearPart(poi, dense, 2000, length - 1500);
  const onlyNearEnds = all.filter((poi) => !keptPart(poi));
  expect(onlyNearEnds.length, 'POIs only near the first 2 km or the last 1.5 km').toBeGreaterThan(0);
  const markersBefore = await stableMarkerCount(page);

  await setHiddenKm(page, 2, 1.5);
  await expect.poll(() => poiMarkers(page).count()).toBeLessThan(markersBefore);
  // A short confirmation in the live line of the menu.
  await expect(page.locator('#poiTrimHint')).toHaveText(/^\d+ POIs near start\/end hidden$/);
  const trimmed = await exportedPois(page);
  expect(trimmed.filter((poi) => !keptPart(poi)), 'POIs shown although only near the ends').toEqual([]);
  expect(keys(trimmed).filter((k) => keys(onlyNearEnds).includes(k))).toEqual([]);
  // The new value is not saved yet: the route tools offer to save it.
  expect((await getRouteState(page)).unsavedChanges).toBe(true);

  await setHiddenKm(page, 0, 0);
  expect(keys(await exportedPois(page))).toEqual(keys(all));
  expect(await stableMarkerCount(page)).toBe(markersBefore);
  expect(pageErrors).toEqual([]);
});

test('typing applies after a short pause; a negative value becomes 0', async ({ page }) => {
  await openApp(page, { url: START_URL });
  await importGpx(page);
  const markersBefore = await stableMarkerCount(page);
  await openHideMenu(page);
  await page.locator('#poiTrimStartKm').fill('2'); // no Enter, no blur
  await expect(page.locator('#poiTrimHint')).toHaveText(/^\d+ POIs near start\/end hidden$/);
  await expect(page.locator('#poiHideToggleBtn')).toHaveClass(/has-route-trim/);
  await page.locator('#poiTrimStartKm').fill('-3');
  await page.locator('#poiTrimStartKm').blur();
  await expect(page.locator('#poiTrimStartKm')).toHaveValue('0');
  await expect(page.locator('#poiTrimHint')).toBeHidden();
  await expect(page.locator('#poiHideToggleBtn')).not.toHaveClass(/has-route-trim/);
  expect(await stableMarkerCount(page)).toBe(markersBefore);
});

test('an out-and-back route keeps POIs near the start that it passes again', async ({ page }, testInfo) => {
  const { file, track } = await writeOutAndBack(testInfo);
  await openApp(page, { url: START_URL });
  await importGpx(page, file);
  const dense = densify(track);
  const length = dense[dense.length - 1].along;
  const all = await exportedPois(page);

  // The first 2 km are hidden, but the way back passes the same POIs at the end.
  await setHiddenKm(page, 2, 0);
  expect(keys(await exportedPois(page))).toEqual(keys(all));

  // Hiding the last 2 km as well leaves out the POIs near the turn-around start.
  await setHiddenKm(page, 2, 2);
  const nearStartOnly = all.filter((poi) => !nearPart(poi, dense, 2000, length - 2000));
  expect(nearStartOnly.length).toBeGreaterThan(0);
  const trimmed = await exportedPois(page);
  expect(keys(trimmed).filter((k) => keys(nearStartOnly).includes(k))).toEqual([]);
  expect(trimmed.filter((poi) => !nearPart(poi, dense, 2000, length - 2000))).toEqual([]);
});

test('favorites stay visible near the hidden start', async ({ page }) => {
  await openApp(page, { url: START_URL });
  await importGpx(page);
  const { dense, length } = await berlinGeometry();
  const keptPart = (poi) => nearPart(poi, dense, 2000, length);
  const nearStartOnly = new Set(keys((await exportedPois(page)).filter((poi) => !keptPart(poi))));
  expect(nearStartOnly.size).toBeGreaterThan(0);

  // Open popups from west to east until one belongs to a POI only near the first 2 km (its
  // coordinates are on the "Open in Google Maps" link), and make it a favorite.
  const lefts = await poiMarkers(page).evaluateAll((els) => els.map((el, i) => [el.getBoundingClientRect().left, i]));
  const order = lefts.sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  let favoriteKey = null;
  for (const index of order.slice(0, 10)) {
    await expect(async () => {
      await poiMarkers(page).nth(index).click({ force: true, timeout: 2_000 });
      await expect(page.locator('.leaflet-popup')).toHaveCount(1, { timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    const link = page.locator('.leaflet-popup a.open-gmaps');
    const poiKey = key({ lat: Number(await link.getAttribute('data-lat')), lon: Number(await link.getAttribute('data-lng')) });
    if (nearStartOnly.has(poiKey)) {
      await page.locator('.leaflet-popup .popup-favorite-toggle').click();
      favoriteKey = poiKey;
      break;
    }
    await page.evaluate(() => map.closePopup());
  }
  expect(favoriteKey, 'a marker of a POI near the first 2 km only').not.toBeNull();
  await expect.poll(async () => (await getRouteState(page)).favorites.length).toBe(1);

  await setHiddenKm(page, 2, 0);
  await expect(page.locator('.mm-marker--favorite')).toHaveCount(1);
  const shown = await exportedPois(page);
  // The favorite is the only POI near the hidden first 2 km that is still shown.
  expect(keys(shown.filter((poi) => !keptPart(poi)))).toEqual([favoriteKey]);
});

test('start + end as long as the route: a hint, and nothing is left out', async ({ page }) => {
  await openApp(page, { url: START_URL });
  await importGpx(page);
  const all = await exportedPois(page);
  const markersBefore = await stableMarkerCount(page);
  const hint = page.locator('#poiTrimHint');
  await openHideMenu(page);
  await expect(hint).toBeHidden();
  // The hint lives in a polite status line that is always there (announced when it appears).
  await expect(page.locator('#poiHideMenu [role="status"]')).toHaveCount(1);

  await setHiddenKm(page, 5, 5); // the route is 7.7 km
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText('5 + 5 km is longer than the 7.7 km route – nothing hidden.');
  await expect(page.locator('#poiHideMenu [role="status"]')).toContainText('nothing hidden');
  // Only the field just changed is marked.
  await expect(page.locator('#poiTrimEndKm')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#poiTrimStartKm')).not.toHaveAttribute('aria-invalid', /.*/);
  // Not applied: no dot on the eye button either.
  await expect(page.locator('#poiHideToggleBtn')).not.toHaveClass(/has-route-trim/);
  expect(keys(await exportedPois(page))).toEqual(keys(all));
  expect(await stableMarkerCount(page)).toBe(markersBefore);

  // The first km alone longer than the route: the same; the field at 0 is not marked.
  await setHiddenKm(page, 8, 0);
  await expect(hint).toHaveText('8 km is longer than the 7.7 km route – nothing hidden.');
  await expect(page.locator('#poiTrimStartKm')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#poiTrimEndKm')).not.toHaveAttribute('aria-invalid', /.*/);
  expect(await stableMarkerCount(page)).toBe(markersBefore);

  await setHiddenKm(page, 5, 1);
  await expect(hint).not.toHaveClass(/is-error/);
  await expect(hint).toHaveText(/^\d+ POIs near start\/end hidden$/);
  await expect(page.locator('#poiTrimStartKm')).not.toHaveAttribute('aria-invalid', /.*/);
  expect((await exportedPois(page)).length).toBeLessThan(all.length);
});

test('decimal comma and point are both understood; other text keeps the value', async ({ page }) => {
  await openApp(page, { url: START_URL });
  await importGpx(page);
  await openHideMenu(page);
  const field = page.locator('#poiTrimStartKm');
  const stored = () => page.evaluate(() => poiVisibilityState.hidePoisStartKm);
  for (const [typed, shown, km] of [['2,5', '2.5', 2.5], ['1,25', '1.3', 1.3], ['2.5', '2.5', 2.5], [' 3 ', '3', 3]]) {
    await field.fill(typed);
    await field.press('Enter');
    await expect(field).toHaveValue(shown);
    expect(await stored(), `typed "${typed}"`).toBe(km);
  }
  for (const garbage of ['abc', '2,5,1', '1e3', '-']) {
    await field.fill(garbage);
    await field.press('Enter');
    await expect(field).toHaveValue('3');
    expect(await stored(), `typed "${garbage}"`).toBe(3);
  }
  // Typed with a comma and left alone (no Enter): applied after the pause as 2.5, not 25.
  await field.fill('');
  await field.pressSequentially('2,5');
  await expect.poll(stored).toBe(2.5);
  await expect(field).toHaveValue('2,5');
});

test('the menu: focus moves in, Esc and × close it, a dot on the eye button shows applied values', async ({ page }) => {
  await openApp(page, { url: START_URL });
  await importGpx(page);
  await closeDrawer(page);
  const toggle = page.locator('#poiHideToggleBtn');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(page.locator('#poiHideMenu')).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate(() => document.getElementById('poiHideMenu').contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#poiHideMenu')).toBeHidden();
  await expect(toggle).toBeFocused();

  // Esc while typing applies the value and closes the menu.
  await toggle.click();
  await page.locator('#poiTrimStartKm').fill('2');
  await page.keyboard.press('Escape');
  await expect(page.locator('#poiHideMenu')).toBeHidden();
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveClass(/has-route-trim/);
  await expect(toggle).toHaveAttribute('aria-label', 'Toggle POI hide mode – POIs near start/end hidden');

  await toggle.click();
  await expect(page.locator('#poiTrimStartKm')).toHaveValue('2');
  await page.click('#poiHideMenu [data-action="close-menu"]');
  await expect(page.locator('#poiHideMenu')).toBeHidden();
  await expect(toggle).toBeFocused();

  await setHiddenKm(page, 0, 0);
  await expect(toggle).not.toHaveClass(/has-route-trim/);
  await expect(toggle).toHaveAttribute('aria-label', 'Toggle POI hide mode');
});

test('a low window (200 % zoom): the menu scrolls and covers no map button', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await openApp(page, { url: START_URL });
  await importGpx(page);
  await setHiddenKm(page, 5, 5); // with the hint
  const menu = await page.locator('#poiHideMenu').boundingBox();
  expect(menu.y + menu.height).toBeLessThanOrEqual(360);
  const buttons = await page.locator('.map-controls-br > button:visible, #shareMainBtn').evaluateAll(
    (els) => els.map((el) => { const r = el.getBoundingClientRect(); return { id: el.id, x: r.x, y: r.y, width: r.width, height: r.height }; })
  );
  expect(buttons.length).toBeGreaterThanOrEqual(5);
  const covered = buttons.filter((b) => menu.x < b.x + b.width && b.x < menu.x + menu.width && menu.y < b.y + b.height && b.y < menu.y + menu.height);
  expect(covered).toEqual([]);
  await expect(page.locator('#poiTrimHint')).toBeInViewport();
  await page.click('#poiHideToggleBtn');
  await expect(page.locator('#poiHideMenu')).toBeHidden();
});

test('"Apply" with a new radius keeps the values for the same route', async ({ page }, testInfo) => {
  await openApp(page, { url: START_URL });
  await importGpx(page);
  await setHiddenKm(page, 2, 1.5);
  expect((await getRouteState(page)).unsavedChanges).toBe(true);
  await closeHideMenu(page);
  await openDrawerSection(page, 'gpxBody');
  await page.fill('#gpxRadiusKm', '0.5');
  await page.click('#gpxApplyBtn');
  await expect(page.locator('#gpxRadiusKm')).toHaveValue('0.5');
  await expect.poll(async () => (await getRouteState(page)).trackOnMap).toBe(true);
  await expect(page.locator('#poiTrimStartKm')).toHaveValue('2');
  await expect(page.locator('#poiTrimEndKm')).toHaveValue('1.5');
  expect((await getRouteState(page)).unsavedChanges).toBe(true);
  await expect(page.locator('#poiHideToggleBtn')).toHaveClass(/has-route-trim/);

  // Another route starts at 0.
  const { file } = await writeOutAndBack(testInfo);
  await page.setInputFiles('#gpxFileInput', file);
  await page.click('#gpxApplyBtn');
  await expect(page.locator('#poiTrimStartKm')).toHaveValue('0');
  await expect(page.locator('#poiTrimEndKm')).toHaveValue('0');
  await expect(page.locator('#poiHideToggleBtn')).not.toHaveClass(/has-route-trim/);
});

test('the values are saved with the route and restored after a reload', async ({ page }) => {
  await openApp(page, { url: START_URL });
  await importGpx(page);
  const all = await exportedPois(page);
  await setHiddenKm(page, 2, 1.5);
  const trimmed = keys(await exportedPois(page));
  expect(trimmed.length).toBeLessThan(all.length);

  await saveRoute(page);
  const db = await readOfflineDb(page);
  expect(db.routes).toHaveLength(1);
  expect(db.routes[0].hidePoisStartKm).toBe(2);
  expect(db.routes[0].hidePoisEndKm).toBe(1.5);
  // The saved package keeps every POI of the route; the values are applied when it is shown.
  expect(db.routes[0].pois.length).toBeGreaterThanOrEqual(all.length);
  const cached = await readCachedRoute(page);
  expect([cached.hidePoisStartKm, cached.hidePoisEndKm]).toEqual([2, 1.5]);

  await loadSavedRoute(page);
  await openHideMenu(page);
  await expect(page.locator('#poiTrimStartKm')).toHaveValue('2');
  await expect(page.locator('#poiTrimEndKm')).toHaveValue('1.5');
  expect(keys(await exportedPois(page))).toEqual(trimmed);

  // Changed and stored with "Save changes": a value of 0 removes its field again.
  await setHiddenKm(page, 2, 0);
  expect((await getRouteState(page)).unsavedChanges).toBe(true);
  await page.click('#poiHideMenu [data-action="save-hidden"]');
  await expect.poll(async () => (await getRouteState(page)).unsavedChanges).toBe(false);
  const saved = (await readOfflineDb(page)).routes[0];
  expect(saved.hidePoisStartKm).toBe(2);
  expect('hidePoisEndKm' in saved).toBe(false);
  const cachedAfter = await readCachedRoute(page);
  expect(cachedAfter.hidePoisStartKm).toBe(2);
  expect('hidePoisEndKm' in cachedAfter).toBe(false);

  await loadSavedRoute(page);
  await openHideMenu(page);
  await expect(page.locator('#poiTrimStartKm')).toHaveValue('2');
  await expect(page.locator('#poiTrimEndKm')).toHaveValue('0');
});

test('a cached route (without saved package) brings its values', async ({ page }) => {
  const gpxRaw = (await readFile(BERLIN_GPX, 'utf8')).trim();
  await page.addInitScript(([k, value]) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem(k, value);
      sessionStorage.setItem('seeded', '1');
    }
  }, [CACHED_ROUTE_KEY, JSON.stringify({ gpxRaw, hiddenPoiIds: [], favoritePoiIds: [], hidePoisStartKm: 2, hidePoisEndKm: 1.5 })]);
  await openApp(page, { url: START_URL });
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxLoadSavedBtn');
  await expect.poll(async () => (await getRouteState(page)).routeSource).toBe('gpx-cache');
  await openHideMenu(page);
  await expect(page.locator('#poiTrimStartKm')).toHaveValue('2');
  await expect(page.locator('#poiTrimEndKm')).toHaveValue('1.5');

  const { dense, length } = await berlinGeometry();
  const shown = await exportedPois(page);
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.filter((poi) => !nearPart(poi, dense, 2000, length - 1500))).toEqual([]);
});

test('the route backup carries the values; removing the route resets them', async ({ page }, testInfo) => {
  await openApp(page, { url: START_URL });
  await importGpx(page);
  await setHiddenKm(page, 2, 1.5);
  const trimmed = keys(await exportedPois(page));

  await closeHideMenu(page);
  await openDrawerSection(page, 'gpxBody');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#exportRouteBackupBtn')]);
  const backupPath = testInfo.outputPath('backup.json');
  await download.saveAs(backupPath);
  const backup = JSON.parse(await readFile(backupPath, 'utf8'));
  expect([backup.hidePoisStartKm, backup.hidePoisEndKm]).toEqual([2, 1.5]);

  await page.click('#gpxRemoveRouteBtn');
  await expect.poll(async () => (await getRouteState(page)).trackOnMap).toBe(false);
  await expect(page.locator('#poiTrimStartKm')).toHaveValue('0');
  await expect(page.locator('#poiTrimEndKm')).toHaveValue('0');

  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#loadRouteBackupBtn')]);
  await chooser.setFiles(backupPath);
  await expect.poll(async () => (await getRouteState(page)).routeSource).toBe('backup-import');
  await openHideMenu(page);
  await expect(page.locator('#poiTrimStartKm')).toHaveValue('2');
  await expect(page.locator('#poiTrimEndKm')).toHaveValue('1.5');
  expect(keys(await exportedPois(page))).toEqual(trimmed);
});

test('with both values at 0 no new fields are written; another route starts at 0', async ({ page }, testInfo) => {
  await openApp(page, { url: START_URL });
  await importGpx(page);
  await saveRoute(page);
  const pkg = (await readOfflineDb(page)).routes[0];
  expect(Object.keys(pkg).filter((k) => k.startsWith('hidePois'))).toEqual([]);
  expect(Object.keys(await readCachedRoute(page)).filter((k) => k.startsWith('hidePois'))).toEqual([]);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#exportRouteBackupBtn')]);
  const backupPath = testInfo.outputPath('backup.json');
  await download.saveAs(backupPath);
  expect(Object.keys(JSON.parse(await readFile(backupPath, 'utf8'))).filter((k) => k.startsWith('hidePois'))).toEqual([]);

  await setHiddenKm(page, 2, 1);
  await closeHideMenu(page);
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxImportNewBtn');
  const { file } = await writeOutAndBack(testInfo);
  await page.setInputFiles('#gpxFileInput', file);
  await page.click('#gpxApplyBtn');
  await expect.poll(async () => (await getRouteState(page)).routeSource).toBe('new-gpx-import');
  await expect(page.locator('#poiTrimStartKm')).toHaveValue('0');
  await expect(page.locator('#poiTrimEndKm')).toHaveValue('0');
});
