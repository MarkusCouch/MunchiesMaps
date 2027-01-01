// Screenshots for the user guide (docs/guide/images/), re-created from the running app.
//
// Usage:
//   npm run docs:screenshots                        # all images, map tiles blocked (plain background)
//   npm run docs:screenshots -- --tiles real        # load the real OSM / CARTO map tiles
//   npm run docs:screenshots -- --only routes       # only images whose name matches the pattern
//   npm run docs:screenshots -- --port 4350 --no-compress
// Environment instead of flags: DOCS_TILES=real|blocked, DOCS_PORT, DOCS_ONLY, DOCS_COMPRESS=0.
//
// Deterministic and private: a fixed clock (Friday 22:30, Europe/Berlin), a mocked location in central
// Berlin, the test route tests/e2e/fixtures/berlin-route.gpx, seeded Math.random, no analytics, no
// feedback requests, a generated rain radar and wind. With --tiles blocked (the default) no request
// leaves this machine: map tiles are answered with a plain tile. --tiles real loads the base map and the
// 3D terrain from the tile servers (used by the GitHub run); keep such runs rare (OpenStreetMap tile
// policy). Every other external request is blocked in both modes.
//
// Some images are made only with --tiles real (REAL_TILES_ONLY, e.g. the 3D view, which looks flat on the
// plain map). A full run without failures deletes the images no scenario wrote any more; a run with
// blocked tiles keeps the real-tiles-only ones.
//
// The script starts its own static server (scripts/serve-static.mjs) and stops it at the end; set
// PW_CHROMIUM_PATH to use a pre-installed Chromium. Images are PNG at device scale factor 2; if
// ImageMagick is installed they are reduced to 256 colours afterwards (smaller files, no visible
// difference for UI screenshots).
import { chromium, devices } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(repoRoot, 'docs', 'guide', 'images');
const BERLIN_GPX = path.join(repoRoot, 'tests', 'e2e', 'fixtures', 'berlin-route.gpx');

// Friday night in Berlin: the night badges and the radar time depend on the date and time.
const FIXED_TIME = new Date('2026-06-19T22:30:00+02:00');
// A public place in central Berlin (Alexanderplatz), never a real user's location.
const LOCATION = { latitude: 52.5219, longitude: 13.4132, accuracy: 20 };
const CITY_VIEW = 'index.html?v=2&a=52.52190&o=13.41320&z=16';

// ---------------------------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------------------------

function parseArgs(argv) {
  const args = {
    tiles: process.env.DOCS_TILES || 'blocked',
    only: process.env.DOCS_ONLY || '',
    port: Number(process.env.DOCS_PORT || 4340),
    compress: process.env.DOCS_COMPRESS !== '0'
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--tiles') args.tiles = argv[++i];
    else if (arg === '--only') args.only = argv[++i];
    else if (arg === '--port') args.port = Number(argv[++i]);
    else if (arg === '--no-compress') args.compress = false;
    else if (arg === '--help' || arg === '-h') {
      console.log('node scripts/docs-screenshots.mjs [--tiles blocked|real] [--only <pattern>] [--port <n>] [--no-compress]');
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  if (!['blocked', 'real'].includes(args.tiles)) {
    console.error(`--tiles must be "blocked" or "real", not "${args.tiles}"`);
    process.exit(2);
  }
  if (!Number.isInteger(args.port) || args.port <= 0) {
    console.error('--port needs a port number');
    process.exit(2);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const onlyPattern = args.only ? new RegExp(args.only) : null;
const wanted = (name) => !onlyPattern || onlyPattern.test(name);
const BASE_URL = `http://localhost:${args.port}/`;

// ---------------------------------------------------------------------------------------------
// Generated images for mocked services (PNG encoder without dependencies)
// ---------------------------------------------------------------------------------------------

function crc32(buffer) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buffer) >>> 0;
  let crc = ~0;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function encodePng(width, height, rgbaAt) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    for (let x = 0; x < width; x += 1) raw.set(rgbaAt(x, y), row + 1 + x * 4);
  }
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const typed = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(typed));
    return Buffer.concat([length, typed, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))
  ]);
}

// Plain map tiles for --tiles blocked: light like OSM's land colour, dark like CARTO's dark map.
const LIGHT_TILE = encodePng(256, 256, () => [236, 233, 226, 255]);
const DARK_TILE = encodePng(256, 256, () => [38, 41, 48, 255]);
const EMPTY_TILE = encodePng(256, 256, () => [0, 0, 0, 0]);

// A made-up rain band west of Berlin, in RainViewer's "Universal Blue" colours (one colour per class
// of js/rain-radar.js: very light, light, moderate, heavy, very heavy).
const RADAR_COLOURS = [[5, 0x928871], [15, 0x88ddee], [20, 0x00a3e0], [40, 0xffaa00], [50, 0xc10000]];
const RAIN_CELLS = [
  // lat, lng, peak dBZ, half-length along the band (km), half-width (km)
  [52.33, 12.35, 52, 18, 9],
  [52.62, 12.15, 44, 22, 10],
  [52.05, 12.55, 38, 16, 8],
  [52.40, 12.25, 24, 60, 22]
];
const BAND_AXIS = (160 * Math.PI) / 180; // the band runs NNW–SSE, across the wind from WSW

// Smooth value noise in [-1, 1] on a grid of integer cells (deterministic, no dependencies).
function hashCell(i, j) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
}

function valueNoise(x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const sx = (x - i) ** 2 * (3 - 2 * (x - i));
  const sy = (y - j) ** 2 * (3 - 2 * (y - j));
  const a = hashCell(i, j);
  const b = hashCell(i + 1, j);
  const c = hashCell(i, j + 1);
  const d = hashCell(i + 1, j + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function rainDbzAt(lat, lng) {
  let dbz = -Infinity;
  for (const [cLat, cLng, peak, along, across] of RAIN_CELLS) {
    const east = (lng - cLng) * 111.32 * Math.cos((cLat * Math.PI) / 180);
    const north = (lat - cLat) * 110.57;
    const a = east * Math.sin(BAND_AXIS) + north * Math.cos(BAND_AXIS);
    const c = east * Math.cos(BAND_AXIS) - north * Math.sin(BAND_AXIS);
    dbz = Math.max(dbz, peak * Math.exp(-((a / along) ** 2 + (c / across) ** 2)));
  }
  if (dbz < 1) return -Infinity;
  // Ragged edges and patches, so the cells do not look like perfect ellipses.
  return dbz + 7 * (0.65 * valueNoise(lng / 0.07, lat / 0.045) + 0.35 * valueNoise(lng / 0.025, lat / 0.016));
}

const radarTiles = new Map();

function radarTile(z, x, y) {
  const key = `${z}/${x}/${y}`;
  if (!radarTiles.has(key)) radarTiles.set(key, drawRadarTile(z, x, y));
  return radarTiles.get(key);
}

function drawRadarTile(z, x, y) {
  const n = 2 ** z;
  return encodePng(256, 256, (px, py) => {
    const worldX = (x * 256 + px + 0.5) / (256 * n);
    const worldY = (y * 256 + py + 0.5) / (256 * n);
    const lng = worldX * 360 - 180;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * worldY))) * 180) / Math.PI;
    const dbz = rainDbzAt(lat, lng);
    if (dbz < 3) return [0, 0, 0, 0];
    let colour = RADAR_COLOURS[0][1];
    for (const [min, value] of RADAR_COLOURS) if (dbz >= min) colour = value;
    return [(colour >> 16) & 255, (colour >> 8) & 255, colour & 255, 255];
  });
}

// ---------------------------------------------------------------------------------------------
// Static server
// ---------------------------------------------------------------------------------------------

async function startServer(port) {
  const child = spawn(process.execPath, [path.join(repoRoot, 'scripts', 'serve-static.mjs'), String(port)], {
    cwd: repoRoot,
    stdio: ['ignore', 'ignore', 'pipe']
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`The static server stopped (port ${port} in use? try --port): ${stderr.trim()}`);
    }
    try {
      const response = await fetch(`http://localhost:${port}/index.html`);
      if (response.ok) return child;
    } catch (_) { /* not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  child.kill();
  throw new Error(`The static server did not start on port ${port}`);
}

// ---------------------------------------------------------------------------------------------
// Browser context and page helpers
// ---------------------------------------------------------------------------------------------

const DEVICES = {
  phone: { ...devices['iPhone 13'], deviceScaleFactor: 2 },
  desktop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 }
};

/**
 * A fresh context and page: device, theme, fixed clock, mocked location and external services.
 * `firstVisit` keeps the intro and the consent banner; `serviceWorker` allows the real service worker.
 */
async function openPage(browser, { device, theme = 'light', firstVisit = false, serviceWorker = false, url = CITY_VIEW }) {
  const context = await browser.newContext({
    ...DEVICES[device],
    baseURL: BASE_URL,
    locale: 'en-GB',
    timezoneId: 'Europe/Berlin',
    geolocation: LOCATION,
    permissions: ['geolocation', ...(device === 'desktop' ? ['clipboard-read', 'clipboard-write'] : [])],
    serviceWorkers: serviceWorker ? 'allow' : 'block',
    acceptDownloads: true
  });
  await mockExternalHosts(context);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.errors = errors;
  await page.clock.install({ time: FIXED_TIME });
  await page.addInitScript(({ theme: initialTheme, firstVisit: keepIntro }) => {
    try {
      // Once per tab, so a reload keeps what the app stored (e.g. the offline scenario).
      if (!sessionStorage.getItem('docsSeeded')) {
        sessionStorage.setItem('docsSeeded', '1');
        localStorage.setItem('theme', initialTheme);
        if (!keepIntro) {
          localStorage.setItem('munchiesMapsHideIntro', 'true');
          localStorage.setItem('munchiesAnalyticsConsent', 'denied');
        }
      }
    } catch (_) { /* ignore */ }
    // Seeded Math.random (mulberry32), e.g. for the snack name of backup files.
    let seed = 0x5eed;
    Math.random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, { theme, firstVisit });
  if (url) await gotoApp(page, url);
  return page;
}

const TILE_HOSTS = /tile\.openstreetmap\.org|basemaps\.cartocdn\.com|elevation-tiles-prod/;
const TILE_USER_AGENT = 'MunchiesMaps-docs-screenshots/1.0 (https://nightrides.cc/munchiesmaps/)';

// Playwright uses the route registered last first: the catch-all below only gets what no other handles.
async function mockExternalHosts(context) {
  const nowSeconds = Math.floor(FIXED_TIME.getTime() / 1000);
  // Nothing else leaves this machine (analytics, feedback, anything new the app may request).
  await context.route((url) => url.hostname !== 'localhost', (route) => route.abort());
  if (args.tiles === 'real') {
    // Tile servers ask automated clients to name themselves (OpenStreetMap tile usage policy). Only the
    // tile requests get it: the app itself must see the browser's own user agent (e.g. iPhone).
    await context.route(TILE_HOSTS, (route) => route.continue({
      headers: { ...route.request().headers(), 'user-agent': TILE_USER_AGENT }
    }));
  } else {
    await context.route(/tile\.openstreetmap\.org/, (route) => route.fulfill({ contentType: 'image/png', body: LIGHT_TILE }));
    await context.route(/basemaps\.cartocdn\.com/, (route) => route.fulfill({ contentType: 'image/png', body: DARK_TILE }));
  }
  await context.route('https://api.rainviewer.com/public/weather-maps.json', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      host: 'https://tilecache.rainviewer.com',
      radar: { past: [
        { time: nowSeconds - 1200, path: '/v2/radar/docs-a' },
        { time: nowSeconds - 600, path: '/v2/radar/docs-b' },
        { time: nowSeconds, path: '/v2/radar/docs-c' }
      ] }
    })
  }));
  await context.route(/tilecache\.rainviewer\.com/, (route) => {
    const match = /\/256\/(\d+)\/(\d+)\/(\d+)\//.exec(route.request().url());
    // The 512 px images around a position are for measuring rain motion: none here, so the app shows
    // the wind aloft instead (mocked below).
    const body = match ? radarTile(Number(match[1]), Number(match[2]), Number(match[3])) : EMPTY_TILE;
    route.fulfill({ contentType: 'image/png', body });
  });
  await context.route(/api\.open-meteo\.com/, (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ hourly: { time: [nowSeconds], wind_speed_700hPa: [32], wind_direction_700hPa: [250] } })
  }));
}

async function gotoApp(page, url) {
  await page.goto(url);
  await page.waitForSelector('#map .leaflet-pane', { state: 'attached' });
  await settle(page);
}

/**
 * Waits until every map tile (base map, radar) is done and the view, the markers and the URL stayed
 * the same for a moment; fonts loaded.
 */
async function settle(page, { quietMs = 900, timeout = 30_000 } = {}) {
  await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
  const started = Date.now();
  let last = '';
  let since = Date.now();
  while (Date.now() - started < timeout) {
    const state = await page.evaluate(() => {
      const center = window.map?.getCenter?.();
      return {
        pendingTiles: document.querySelectorAll('.leaflet-tile-container .leaflet-tile:not(.leaflet-tile-loaded)').length,
        fingerprint: JSON.stringify([
          location.search,
          center && [center.lat.toFixed(6), center.lng.toFixed(6), window.map.getZoom()],
          document.querySelectorAll('.leaflet-marker-icon').length,
          document.querySelectorAll('.leaflet-tile-loaded').length,
          window.appState?.gpxTrackLatLngs?.length || 0
        ])
      };
    }).catch(() => ({ pendingTiles: 0, fingerprint: 'navigating' }));
    const fingerprint = `${state.fingerprint}|${state.pendingTiles}`;
    if (fingerprint !== last || state.pendingTiles > 0) {
      last = fingerprint;
      since = Date.now();
    } else if (Date.now() - since >= quietMs) {
      return;
    }
    await page.waitForTimeout(120);
  }
  throw new Error('The app did not settle');
}

async function openDrawerSection(page, targetId) {
  if ((await page.locator('#layerDrawer').getAttribute('aria-hidden')) !== 'false') {
    await page.click('#layerDrawerToggle');
  }
  const header = page.locator(`button.accordion-header[data-target="${targetId}"]`);
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await page.waitForTimeout(450); // drawer and accordion transitions
}

async function closeDrawer(page) {
  if ((await page.locator('#layerDrawer').getAttribute('aria-hidden')) === 'false') {
    await page.click('#layerDrawerClose');
    await page.waitForTimeout(350);
  }
}

async function importGpx(page) {
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxImportNewBtn');
  await page.setInputFiles('#gpxFileInput', BERLIN_GPX);
  await page.click('#gpxApplyBtn');
  await page.waitForFunction(() => (window.appState?.gpxTrackLatLngs?.length || 0) > 10
    && document.querySelectorAll('.leaflet-marker-icon.mm-marker-wrap').length > 10, null, { timeout: 30_000 });
  await settle(page);
}

/**
 * Opens the popup of the POI marker in view that suits a screenshot best: a name, a preferred
 * category, opening hours and not too many fields (the popup lists up to 20). Returns its id.
 */
async function openBestPopup(page, {
  categories = ['fuel', 'supermarkets', 'kiosks', 'bakerys_cafes', 'fast_food'], maxFields = 9, exclude = [], placeAt = null
} = {}) {
  const id = await page.evaluate(({ preferred, fieldLimit, skip, target }) => {
    const bounds = window.map.getBounds().pad(-0.15);
    const candidates = [];
    window.map.eachLayer((layer) => {
      const data = layer?.options?.poiData;
      if (!data || !layer.getLatLng || !bounds.contains(layer.getLatLng())) return;
      const el = layer.getElement?.();
      if (!el) return;
      const html = typeof layer.getPopup()?.getContent() === 'function' ? layer.getPopup().getContent()() : '';
      const poiId = /data-poi-id="([^"]+)"/.exec(html)?.[1] || layer.getLatLng().toString();
      if (skip.includes(poiId)) return;
      const fields = (html.match(/<div><b>/g) || []).length;
      const rank = (preferred.indexOf(data.category) + 1 || 99) * 10
        + (data.name ? 0 : 50) + (data.opening_hours ? 0 : 20) + (fields > fieldLimit ? 40 : 0) + (fields < 3 ? 15 : 0);
      candidates.push({ layer, rank, poiId, lat: layer.getLatLng().lat });
    });
    // Same rank: the southern one, so the popup has room above the marker.
    candidates.sort((a, b) => a.rank - b.rank || a.lat - b.lat || a.poiId.localeCompare(b.poiId));
    const best = candidates[0];
    if (!best) return null;
    if (target) {
      // Move the marker to this point of the screen first (e.g. clear of the hide menu).
      const now = window.map.latLngToContainerPoint(best.layer.getLatLng());
      const size = window.map.getSize();
      window.map.panBy([now.x - size.x * target.x, now.y - size.y * target.y], { animate: false });
    }
    best.layer.openPopup();
    return best.poiId;
  }, { preferred: categories, fieldLimit: maxFields, skip: exclude, target: placeAt });
  if (!id) throw new Error('No POI marker for a popup in view');
  await page.waitForSelector('.leaflet-popup', { state: 'visible' });
  await page.waitForTimeout(400); // popup fade and auto-pan
  return id;
}

/** Opens the popup of the POI with this id again (a change of favorites draws the markers anew). */
async function openPopupById(page, poiId) {
  await page.evaluate((id) => {
    window.map.eachLayer((layer) => {
      const content = layer?.options?.poiData ? layer.getPopup()?.getContent() : null;
      if (typeof content === 'function' && content().includes(`data-poi-id="${id}"`)) layer.openPopup();
    });
  }, poiId);
  await page.waitForSelector('.leaflet-popup', { state: 'visible' });
  await page.waitForTimeout(400);
}

/** Shows the whole route, as right after the import. */
async function fitRoute(page) {
  await page.evaluate(() => window.map.fitBounds(window.appState.gpxLayer.getBounds(), { padding: [28, 28], animate: false }));
  await settle(page);
}

/** The screen area of the route line (page coordinates). */
async function routeBox(page) {
  return page.evaluate(() => {
    const bounds = window.appState.gpxLayer.getBounds();
    const a = window.map.latLngToContainerPoint(bounds.getNorthWest());
    const b = window.map.latLngToContainerPoint(bounds.getSouthEast());
    const rect = window.map.getContainer().getBoundingClientRect();
    return { x: rect.x + a.x, y: rect.y + a.y, width: b.x - a.x, height: b.y - a.y };
  });
}

// ---------------------------------------------------------------------------------------------
// Screenshots
// ---------------------------------------------------------------------------------------------

const written = [];

/** `pad`: one number for all sides, or `{ top, right, bottom, left }` (missing sides: 0). */
function clampClip(page, box, pad = 0) {
  const viewport = page.viewportSize();
  const p = typeof pad === 'number' ? { top: pad, right: pad, bottom: pad, left: pad } : { top: 0, right: 0, bottom: 0, left: 0, ...pad };
  const x = Math.max(0, Math.floor(box.x - p.left));
  const y = Math.max(0, Math.floor(box.y - p.top));
  const right = Math.min(viewport.width, Math.ceil(box.x + box.width + p.right));
  const bottom = Math.min(viewport.height, Math.ceil(box.y + box.height + p.bottom));
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * Writes docs/guide/images/<name>.png: the viewport, a clip, or the area around all elements matching
 * `around` plus the extra `boxes` (page coordinates), with `pad` around it.
 */
async function shoot(page, name, { clip = null, around = null, boxes: extraBoxes = [], pad = 10 } = {}) {
  if (!wanted(name)) return;
  let area = clip;
  if (around || extraBoxes.length) {
    const boxes = [...extraBoxes];
    for (const selector of [].concat(around || [])) {
      for (const element of await page.locator(selector).all()) {
        const box = await element.boundingBox();
        if (box && box.width > 0 && box.height > 0) boxes.push(box);
      }
    }
    if (!boxes.length) throw new Error(`${name}: nothing to capture (${around})`);
    const left = Math.min(...boxes.map((b) => b.x));
    const top = Math.min(...boxes.map((b) => b.y));
    const right = Math.max(...boxes.map((b) => b.x + b.width));
    const bottom = Math.max(...boxes.map((b) => b.y + b.height));
    area = { x: left, y: top, width: right - left, height: bottom - top };
  }
  const file = path.join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path: file, clip: area ? clampClip(page, area, clip ? 0 : pad) : undefined, animations: 'disabled' });
  written.push(file);
  console.log(`  ${path.relative(repoRoot, file)}`);
}

/**
 * The drawer from its top down to the end of the section `sectionId`. A section that is longer than
 * the screen is captured in a taller window of the same width (laid out like on a taller phone).
 */
async function shootDrawer(page, name, sectionId) {
  if (!wanted(name)) return;
  const viewport = page.viewportSize();
  const needed = await page.evaluate((id) => {
    document.querySelector('#layerDrawer .menu-content').scrollTop = 0;
    return Math.ceil(document.getElementById(id).getBoundingClientRect().bottom + 16);
  }, sectionId);
  const tall = needed > viewport.height;
  if (tall) {
    await page.setViewportSize({ width: viewport.width, height: needed });
    await page.waitForTimeout(400);
  }
  const drawer = await page.locator('#layerDrawer').boundingBox();
  const section = await page.locator(`#${sectionId}`).boundingBox();
  await shoot(page, name, {
    clip: { x: drawer.x, y: drawer.y, width: drawer.width, height: section.y + section.height + 12 - drawer.y }
  });
  if (tall) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(300);
  }
}

/** Keeps the toast on screen for the screenshot (it hides itself after 2 s). */
async function holdToast(page, text) {
  await page.waitForFunction((expected) => {
    const toast = document.getElementById('mapToast');
    return toast?.classList.contains('is-visible') && toast.textContent.includes(expected);
  }, text, { timeout: 20_000 });
  await page.evaluate(() => {
    const toast = document.getElementById('mapToast');
    if (toast?._hideTimer) clearTimeout(toast._hideTimer);
  });
  await page.waitForTimeout(250); // fade-in
}

// ---------------------------------------------------------------------------------------------
// Scenarios: each one starts a fresh context; `images` lists what it writes (for --only).
// ---------------------------------------------------------------------------------------------

// Made only with --tiles real (they show nothing useful on the plain placeholder map).
const REAL_TILES_ONLY = ['3d-view-desktop-light'];

const scenarios = [
  {
    images: ['getting-started-first-visit-phone-light'],
    async run(browser) {
      const page = await openPage(browser, { device: 'phone', firstVisit: true });
      await page.waitForSelector('.intro-modal');
      await page.waitForSelector('#consentBanner');
      await shoot(page, 'getting-started-first-visit-phone-light');
      return page;
    }
  },
  {
    images: ['map-categories-phone-light', 'settings-options-phone-light', 'faq-feedback-phone-light'],
    async run(browser) {
      const page = await openPage(browser, { device: 'phone' });
      await openDrawerSection(page, 'catSection');
      await shootDrawer(page, 'map-categories-phone-light', 'kategorieSection');
      await page.click('button.accordion-header[data-target="catSection"]');
      await openDrawerSection(page, 'optionsBody');
      await page.click('button.accordion-header[data-target="clusterBody"]');
      await page.click('button.accordion-header[data-target="zoomBody"]');
      await page.waitForTimeout(400);
      await shootDrawer(page, 'settings-options-phone-light', 'optionsSection');
      await page.click('button.accordion-header[data-target="optionsBody"]');
      await openDrawerSection(page, 'feedbackBody');
      await shootDrawer(page, 'faq-feedback-phone-light', 'feedbackSection');
      return page;
    }
  },
  {
    images: ['night-badges-settings-phone-dark'],
    async run(browser) {
      const page = await openPage(browser, { device: 'phone', theme: 'dark' });
      await openDrawerSection(page, 'badgesBody');
      await page.check('#toggleBadges');
      await page.waitForTimeout(300);
      await shootDrawer(page, 'night-badges-settings-phone-dark', 'badgesSection');
      return page;
    }
  },
  {
    images: ['map-popup-desktop-light'],
    async run(browser) {
      const page = await openPage(browser, { device: 'desktop' });
      await openBestPopup(page);
      await shoot(page, 'map-popup-desktop-light', { around: '.leaflet-popup', pad: 16 });
      return page;
    }
  },
  {
    images: ['night-badges-markers-desktop-dark'],
    async run(browser) {
      // Badges on through the link (b=1), zoomed in far enough for single markers.
      const page = await openPage(browser, { device: 'desktop', theme: 'dark', url: 'index.html?v=2&a=52.52190&o=13.41320&z=17&b=1' });
      // The part of the map with the most badges, including both kinds.
      const clip = await page.evaluate(() => {
        const W = 560;
        const H = 300;
        const markers = Array.from(document.querySelectorAll('.leaflet-marker-icon.mm-marker-wrap')).map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2, moon: Boolean(el.querySelector('.mm-badge--moon')), day: Boolean(el.querySelector('.mm-badge--247')) };
        }).filter((m) => m.x > 20 && m.y > 20 && m.x < innerWidth - 90 && m.y < innerHeight - 20);
        let best = null;
        for (const anchor of markers) {
          const x = Math.max(0, Math.min(innerWidth - W, anchor.x - W / 2));
          const y = Math.max(0, Math.min(innerHeight - H, anchor.y - H / 2));
          const inside = markers.filter((m) => m.x > x + 20 && m.x < x + W - 20 && m.y > y + 20 && m.y < y + H - 20);
          const moons = inside.filter((m) => m.moon).length;
          const days = inside.filter((m) => m.day).length;
          const score = Math.min(moons, days) * 100 + moons + days;
          if (!best || score > best.score) best = { score, x, y };
        }
        return best ? { x: best.x, y: best.y, width: W, height: H } : null;
      });
      await shoot(page, 'night-badges-markers-desktop-dark', { clip });
      return page;
    }
  },
  {
    images: [
      'routes-import-phone-light', 'getting-started-map-phone-light', 'routes-hide-menu-phone-light',
      'routes-popup-phone-light', 'routes-trim-dialog-phone-light', 'routes-trim-applied-phone-light'
    ],
    async run(browser) {
      const page = await openPage(browser, { device: 'phone' });
      await openDrawerSection(page, 'gpxBody');
      await page.click('#gpxImportNewBtn');
      await page.setInputFiles('#gpxFileInput', BERLIN_GPX);
      await page.waitForTimeout(300);
      await shootDrawer(page, 'routes-import-phone-light', 'gpxSection');
      await page.click('#gpxApplyBtn');
      await page.waitForFunction(() => (window.appState?.gpxTrackLatLngs?.length || 0) > 10);
      await closeDrawer(page);
      await settle(page);
      // One step closer than the whole route, so the markers along it stand apart.
      await page.evaluate(() => window.map.zoomIn(1, { animate: false }));
      await settle(page);
      await shoot(page, 'getting-started-map-phone-light');

      await page.click('#poiHideToggleBtn');
      await page.waitForSelector('#poiHideMenu.is-visible');
      await page.waitForTimeout(300);
      await shoot(page, 'routes-hide-menu-phone-light', { around: ['#poiHideMenu'], pad: 12 });

      // A favorite, shown with its filled star and the Hide button of the hide mode.
      // Low on the left: the hide menu covers the top right of a phone screen.
      const favoriteId = await openBestPopup(page, { maxFields: 7, placeAt: { x: 0.42, y: 0.78 } });
      await page.locator('.leaflet-popup .popup-favorite-toggle').click();
      await page.waitForFunction((id) => window.poiVisibilityState.favoritePoiIds.has(id), favoriteId);
      await settle(page);
      await openPopupById(page, favoriteId);
      await shoot(page, 'routes-popup-phone-light', { around: '.leaflet-popup', pad: 12 });
      await page.evaluate(() => window.map.closePopup());

      // The whole route again, to show the start and the end without POIs.
      await fitRoute(page);
      await page.click('#poiHideMenu [data-action="route-trim"]');
      await page.waitForSelector('.route-trim-dialog');
      await page.fill('#poiTrimStartKm', '1.5');
      await page.fill('#poiTrimEndKm', '1');
      await page.locator('#poiTrimEndKm').blur();
      await page.waitForTimeout(200);
      await shoot(page, 'routes-trim-dialog-phone-light', { around: '.route-trim-dialog', pad: 12 });
      await page.click('.route-trim-dialog [data-trim-action="apply"]');
      // Without the message, which would cover the buttons at the bottom right.
      await page.waitForSelector('#mapToast.is-visible');
      await page.waitForFunction(() => !document.getElementById('mapToast').classList.contains('is-visible'), null, { timeout: 10_000 });
      await settle(page);
      await shoot(page, 'routes-trim-applied-phone-light');
      return page;
    }
  },
  {
    images: [
      'routes-route-desktop-light', 'getting-started-controls-desktop-light', 'sharing-popover-desktop-light',
      '3d-view-desktop-light'
    ],
    async run(browser) {
      const page = await openPage(browser, { device: 'desktop' });
      await importGpx(page);
      await closeDrawer(page);
      await settle(page);
      // The route and the buttons at the bottom right, legible on a phone: move the route next to the
      // buttons first, so the picture has little empty map.
      const route = await routeBox(page);
      const controls = await page.locator('.map-controls-br').boundingBox();
      const moveRight = controls.x - 48 - (route.x + route.width);
      const moveDown = (controls.y + controls.height / 2) - (route.y + route.height / 2);
      await page.evaluate(([dx, dy]) => window.map.panBy([-dx, -dy], { animate: false }), [moveRight, moveDown]);
      await settle(page);
      await shoot(page, 'routes-route-desktop-light', {
        around: ['.map-controls-br', '.leaflet-marker-icon'], boxes: [await routeBox(page)], pad: 16
      });
      // No padding below: the map attribution starts right under the last button.
      await shoot(page, 'getting-started-controls-desktop-light', { around: '.map-controls-br', pad: { top: 6, right: 6, left: 6, bottom: 1 } });

      await page.click('#shareMainBtn');
      await page.click('#shareLinkAction');
      // "Link copied." hides itself after 2 s: take the screenshot right away.
      await page.waitForSelector('#shareLinkStatus:not(.is-hidden)');
      // Little padding on top: the buttons above the popover would peek out.
      await shoot(page, 'sharing-popover-desktop-light', { around: ['#sharePopover', '#shareMainBtn'], pad: { top: 2, right: 12, bottom: 12, left: 12 } });
      await page.keyboard.press('Escape');

      // Only with real tiles: on the plain placeholder map the 3D view looks flat.
      if (wanted('3d-view-desktop-light') && args.tiles === 'real') {
        if (await page.locator('#map3dBtn').isHidden()) {
          console.warn('  3d-view-desktop-light skipped: no WebGL in this browser');
        } else {
          await page.click('#map3dBtn');
          await page.waitForSelector('#map3d canvas.maplibregl-canvas', { state: 'visible' });
          await page.waitForFunction(() => (window.MunchiesMap3D.getPoiCount() || 0) > 10, null, { timeout: 30_000 });
          await page.waitForTimeout(6000); // tiles, terrain and markers
          await shoot(page, '3d-view-desktop-light');
        }
      }
      return page;
    }
  },
  {
    images: ['routes-tools-phone-light'],
    async run(browser) {
      const page = await openPage(browser, { device: 'phone' });
      await importGpx(page);
      await openDrawerSection(page, 'gpxBody');
      await shootDrawer(page, 'routes-tools-phone-light', 'gpxSection');
      return page;
    }
  },
  {
    images: ['offline-saved-phone-dark', 'offline-load-saved-phone-dark', 'offline-mode-phone-dark'],
    async run(browser) {
      const page = await openPage(browser, { device: 'phone', theme: 'dark', serviceWorker: true });
      // The service worker must have stored the app before the page can load without a network.
      await page.waitForFunction(async () => {
        const registration = await navigator.serviceWorker.ready;
        const names = await caches.keys();
        const name = names.find((n) => n.startsWith('munchiesmaps-static-'));
        return Boolean(registration.active) && Boolean(name) && (await (await caches.open(name)).keys()).length > 20;
      }, null, { timeout: 30_000, polling: 250 });
      await importGpx(page);
      await openDrawerSection(page, 'gpxBody');
      await page.click('#gpxSaveBtn');
      await page.waitForFunction(() => document.getElementById('gpxSaveBtn')?.textContent === 'Saved', null, { timeout: 90_000 });
      await page.waitForFunction(() => !document.getElementById('mapToast').classList.contains('is-visible'), null, { timeout: 10_000 });
      await shootDrawer(page, 'offline-saved-phone-dark', 'gpxSection');

      await page.reload();
      await page.waitForSelector('#map .leaflet-pane', { state: 'attached' });
      await settle(page);
      await openDrawerSection(page, 'gpxBody');
      await shootDrawer(page, 'offline-load-saved-phone-dark', 'gpxSection');

      await page.context().setOffline(true);
      await page.reload();
      await page.waitForSelector('#map .leaflet-pane', { state: 'attached' });
      await holdToast(page, 'Saved route loaded for offline use.');
      await settle(page);
      await shoot(page, 'offline-mode-phone-dark');
      return page;
    }
  },
  {
    images: ['rain-radar-desktop-light'],
    async run(browser) {
      const page = await openPage(browser, { device: 'desktop' });
      await page.click('#rainRadarBtn');
      await page.waitForSelector('#rainRadarMotion:not([hidden])', { timeout: 30_000 });
      await settle(page, { quietMs: 1500 });
      // The legend and the arrow with its marks.
      // Little padding on the left: the zoom buttons would be cut in half.
      await shoot(page, 'rain-radar-desktop-light', {
        around: ['#rainRadarLegend', '.rain-motion-tip', '.rain-motion-marker'], pad: { top: 24, right: 24, bottom: 24, left: 8 }
      });
      return page;
    }
  },
  {
    images: ['rain-radar-legend-phone-dark'],
    async run(browser) {
      const page = await openPage(browser, { device: 'phone', theme: 'dark' });
      await page.click('#rainRadarBtn');
      await page.waitForSelector('#rainRadarMotion:not([hidden])', { timeout: 30_000 });
      await settle(page, { quietMs: 1500 });
      await shoot(page, 'rain-radar-legend-phone-dark', { around: ['#rainRadarLegend', '#rainRadarBtn'], pad: 12 });
      return page;
    }
  }
];

// ---------------------------------------------------------------------------------------------
// Compression and main
// ---------------------------------------------------------------------------------------------

function findImageMagick() {
  for (const command of ['magick', 'convert']) {
    const probe = spawnSync(command, ['-version'], { encoding: 'utf8' });
    if (probe.status === 0 && /ImageMagick/.test(probe.stdout)) return command;
  }
  return null;
}

function compress(files) {
  const tool = findImageMagick();
  if (!tool) {
    console.log('ImageMagick not found: images are left as Playwright wrote them.');
    return;
  }
  for (const file of files) {
    // 256 colours without dithering: UI screenshots keep their look at a fraction of the size.
    const result = spawnSync(tool, [file, '-strip', '-dither', 'None', '-colors', '256', '-define', 'png:compression-level=9', `PNG8:${file}`]);
    if (result.status !== 0) console.warn(`Could not compress ${file}: ${result.stderr}`);
  }
}

/**
 * After a full run without failures: deletes the images no scenario wrote (removed or renamed ones).
 * Images that only a run with real tiles makes are kept by a run with blocked tiles.
 */
function removeStaleImages() {
  const keep = new Set(written.map((file) => path.basename(file)));
  if (args.tiles !== 'real') REAL_TILES_ONLY.forEach((name) => keep.add(`${name}.png`));
  for (const file of readdirSync(OUT_DIR).filter((f) => f.endsWith('.png') && !keep.has(f))) {
    rmSync(path.join(OUT_DIR, file));
    console.log(`  removed stale ${file}`);
  }
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  console.log(`Map tiles: ${args.tiles}${args.tiles === 'blocked' ? ' (plain background, no external requests)' : ''}`);
  const server = await startServer(args.port);
  // A pre-installed Chromium, e.g. in sandboxed dev containers (like playwright.config.mjs).
  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  let failed = 0;
  try {
    for (const scenario of scenarios) {
      if (!scenario.images.some(wanted)) continue;
      let page = null;
      try {
        page = await scenario.run(browser);
        if (page.errors.length) console.warn(`  page errors: ${page.errors.join(' | ')}`);
      } catch (err) {
        failed += 1;
        console.error(`Scenario ${scenario.images.join(', ')} failed: ${err.stack || err}`);
      } finally {
        await page?.context().close().catch(() => {});
      }
    }
  } finally {
    await browser.close();
    server.kill();
  }
  if (args.compress) compress(written);
  if (!onlyPattern && !failed) removeStaleImages();
  const sizes = written.map((file) => statSync(file).size);
  const total = sizes.reduce((sum, size) => sum + size, 0);
  console.log(`${written.length} images, ${(total / 1024).toFixed(0)} KB in ${path.relative(repoRoot, OUT_DIR)}`);
  written.forEach((file, i) => {
    if (sizes[i] > 300 * 1024) console.warn(`  ${path.basename(file)} is ${(sizes[i] / 1024).toFixed(0)} KB (aim for < 300 KB)`);
  });
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
