// Shared helpers for the differential regression suite (see tests/regression/README.md).
//
// Rules for everything in this folder:
// - Drive the app only through URLs, clicks, keyboard and the DOM. Never read app internals
//   (window.map, appState, …): those move during the refactor, the observable behaviour must not.
// - Make every run deterministic: fixed clock, timezone, locale, mocked tiles and external APIs.
import { expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIGHT_TILE, DARK_TILE, RADAR_TILE } from './tiles.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

export const FIXED_TIME = new Date('2026-12-17T22:30:00+01:00');
export const BERLIN = { latitude: 52.52, longitude: 13.405, accuracy: 25 };

// ---------------------------------------------------------------------------------------------
// Page preparation
// ---------------------------------------------------------------------------------------------

/**
 * Mocks every external host, freezes the clock and installs DOM observers.
 * Returns a recorder with page errors and pending same-origin requests.
 */
export async function preparePage(page, { hideIntro = true, consent = 'denied', storage = {} } = {}) {
  const recorder = { pageErrors: [], pending: new Set() };
  page.on('pageerror', (err) => recorder.pageErrors.push(err.message));
  page.on('request', (req) => recorder.pending.add(req));
  page.on('requestfinished', (req) => recorder.pending.delete(req));
  page.on('requestfailed', (req) => recorder.pending.delete(req));

  const ctx = page.context();
  const nowSec = Math.floor(FIXED_TIME.getTime() / 1000);
  await ctx.route(/tile\.openstreetmap\.org/, (route) => route.fulfill({ contentType: 'image/png', body: LIGHT_TILE }));
  await ctx.route(/basemaps\.cartocdn\.com/, (route) => route.fulfill({ contentType: 'image/png', body: DARK_TILE }));
  await ctx.route('https://api.rainviewer.com/public/weather-maps.json', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      host: 'https://tilecache.rainviewer.com',
      radar: { past: [{ time: nowSec - 600, path: '/v2/radar/a' }, { time: nowSec, path: '/v2/radar/b' }] }
    })
  }));
  await ctx.route(/tilecache\.rainviewer\.com/, (route) => route.fulfill({ contentType: 'image/png', body: RADAR_TILE }));
  await ctx.route(/api\.open-meteo\.com/, (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ hourly: { time: [nowSec], wind_speed_700hPa: [32], wind_direction_700hPa: [250] } })
  }));
  await ctx.route(/elevation-tiles-prod|googletagmanager\.com|google-analytics\.com|script\.google\.com|script\.googleusercontent\.com/,
    (route) => route.abort());

  // The page clock is paused and only advanced by settle(). Without this, results depend on CPU
  // load: e.g. leaflet.markercluster's chunked loading splits work by elapsed Date.now() time.
  await page.clock.install({ time: new Date(FIXED_TIME.getTime() - 1000) });
  await page.clock.pauseAt(FIXED_TIME);

  await page.addInitScript(({ hideIntro: hide, consent: consentChoice, storage: extra }) => {
    try {
      if (hide) localStorage.setItem('munchiesMapsHideIntro', 'true');
      if (consentChoice) localStorage.setItem('munchiesAnalyticsConsent', consentChoice);
      Object.entries(extra || {}).forEach(([k, v]) => localStorage.setItem(k, v));
    } catch (_) { /* ignore */ }
    // Seeded Math.random (mulberry32): e.g. the backup file name picks a random snack name.
    let seed = 0x5eed;
    Math.random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    window.__regression = { mutations: 0, toasts: [] };
    const observer = new MutationObserver((records) => {
      window.__regression.mutations += records.length;
      for (const rec of records) {
        const el = rec.target.nodeType === 1 ? rec.target : rec.target.parentElement;
        const toast = el && el.closest && el.closest('#mapToast');
        if (toast) {
          const text = toast.textContent.trim();
          const list = window.__regression.toasts;
          if (text && list[list.length - 1] !== text) list.push(text);
        }
      }
    });
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  }, { hideIntro, consent, storage });

  return recorder;
}

export async function openApp(page, url = 'index.html', options = {}) {
  const recorder = await preparePage(page, options);
  await page.goto(url);
  await expect(page.locator('#map .leaflet-pane').first()).toBeAttached();
  await settle(page, recorder);
  return recorder;
}

/**
 * Advances the paused page clock in steps until the app is idle: no same-origin request in flight,
 * no DOM mutation for `quietMs` of page time, and no transient toast on screen. Every user action
 * should be followed by settle(); it also keeps two taps from looking like a double tap.
 */
export async function settle(page, recorder, { quietMs = 1500, timeout = 60_000 } = {}) {
  const STEP_MS = 100;
  const deadline = Date.now() + timeout;
  await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
  let last = -1;
  let quietFor = 0;
  while (Date.now() < deadline) {
    await page.clock.runFor(STEP_MS);
    await page.waitForTimeout(20); // real time for network, decoding and painting
    const state = await page.evaluate(() => ({
      mutations: window.__regression ? window.__regression.mutations : 0,
      toast: Boolean(document.querySelector('#mapToast.is-visible'))
    }));
    const pendingLocal = recorder
      ? Array.from(recorder.pending).filter((r) => r.url().startsWith('http://localhost')).length
      : 0;
    if (state.mutations !== last || pendingLocal > 0 || state.toast) {
      last = state.mutations;
      quietFor = 0;
    } else if ((quietFor += STEP_MS) >= quietMs) {
      return;
    }
  }
  throw new Error('settle(): app did not become idle in time');
}

// ---------------------------------------------------------------------------------------------
// Snapshots
// ---------------------------------------------------------------------------------------------

/** Replaces values that legitimately differ between builds or between two runs. */
export function normalizeText(text) {
  return String(text)
    .replace(/http:\/\/localhost:\d+/g, '<origin>')
    .replace(/([?&])v=[0-9a-f]{8,}/g, '$1v=<hash>')
    .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, '<iso-time>')
    .replace(/\b1\d{12}\b/g, '<epoch-ms>')
    .replace(/\broute-m[0-9a-z]{7}\b/g, 'route-<time36>'); // offline route id = Date.now() in base 36
}

/**
 * Serializes the visible document as an indented outline: one element per line, attributes
 * sorted, form state (checked / value / disabled) included. Map tiles are left out (covered by
 * screenshots, their load order is not deterministic) and marker-pane children are sorted.
 */
export async function domOutline(page, rootSelector = 'body') {
  const text = await page.evaluate((selector) => {
    const SKIP_TAGS = new Set(['SCRIPT', 'NOSCRIPT', 'TEMPLATE']);
    const lines = [];
    const attrLine = (el) => {
      const attrs = Array.from(el.attributes)
        .map((a) => [a.name, a.value])
        .sort((x, y) => (x[0] < y[0] ? -1 : 1))
        .map(([n, v]) => (v === '' ? n : `${n}="${v}"`));
      if (el instanceof HTMLInputElement) {
        if (el.type === 'checkbox' || el.type === 'radio') attrs.push(`:checked=${el.checked}`);
        else if (el.type !== 'file') attrs.push(`:value=${JSON.stringify(el.value)}`);
      }
      if (el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) attrs.push(`:value=${JSON.stringify(el.value)}`);
      if ('disabled' in el && el.disabled) attrs.push(':disabled');
      return attrs.length ? ' ' + attrs.join(' ') : '';
    };
    const walk = (node, depth) => {
      const pad = '  '.repeat(depth);
      if (node.nodeType === Node.TEXT_NODE) {
        const t = node.textContent.replace(/\s+/g, ' ').trim();
        if (t) lines.push(pad + '"' + t + '"');
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || SKIP_TAGS.has(node.tagName)) return;
      if (node.classList.contains('leaflet-tile-pane')) {
        lines.push(pad + '<div class="leaflet-tile-pane"> (tiles omitted)');
        return;
      }
      lines.push(pad + '<' + node.tagName.toLowerCase() + attrLine(node) + '>');
      let children = Array.from(node.childNodes);
      if (node.classList.contains('leaflet-marker-pane') || node.classList.contains('leaflet-shadow-pane')) {
        children = children.slice().sort((a, b) => (a.outerHTML || '').localeCompare(b.outerHTML || ''));
      }
      children.forEach((c) => walk(c, depth + 1));
    };
    const root = document.querySelector(selector);
    if (!root) return '(missing ' + selector + ')';
    walk(root, 0);
    return lines.join('\n');
  }, rootSelector);
  return normalizeText(text.replace(/ d="([^"]{200,})"/g, (_, d) => ` d="<${d.length} chars, ${hash(d)}>"`)) + '\n';
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

/** URL, storage, toasts and other non-DOM state that users or other code depend on. */
export async function appState(page) {
  const state = await page.evaluate(async () => {
    const storage = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      storage[key] = localStorage.getItem(key);
    }
    const idb = {};
    if (indexedDB.databases) {
      const dbs = await indexedDB.databases();
      for (const info of dbs.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        idb[`${info.name}@${info.version}`] = await new Promise((resolve) => {
          const req = indexedDB.open(info.name);
          req.onerror = () => resolve('(open failed)');
          req.onsuccess = () => {
            const db = req.result;
            const stores = Array.from(db.objectStoreNames).sort();
            if (!stores.length) { db.close(); resolve({}); return; }
            const tx = db.transaction(stores, 'readonly');
            const out = {};
            stores.forEach((name) => {
              const r = tx.objectStore(name).getAll();
              r.onsuccess = () => { out[name] = r.result; };
            });
            tx.oncomplete = () => { db.close(); resolve(out); };
            tx.onerror = () => { db.close(); resolve('(read failed)'); };
          };
        });
      }
    }
    return {
      url: location.pathname + location.search + location.hash,
      title: document.title,
      theme: document.documentElement.dataset.theme || null,
      htmlClass: document.documentElement.className,
      toasts: window.__regression ? window.__regression.toasts.slice() : [],
      localStorage: Object.fromEntries(Object.entries(storage).sort(([a], [b]) => (a < b ? -1 : 1))),
      indexedDB: idb,
      markers: Array.from(document.querySelectorAll('.leaflet-marker-pane > *'))
        .reduce((acc, el) => { acc[el.className] = (acc[el.className] || 0) + 1; return acc; }, {})
    };
  });
  return JSON.stringify(normalizeValue(state), shortenLongStrings, 2) + '\n';
}

/** Sorts object keys and normalizes strings and epoch timestamps, keeping the JSON valid. */
function normalizeValue(value) {
  if (Array.isArray(value)) return value.map(normalizeValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, normalizeValue(value[k])]));
  }
  if (typeof value === 'string') return normalizeText(value);
  if (typeof value === 'number' && value >= 1e12 && value < 2e12) return '<epoch-ms>';
  return value;
}

function shortenLongStrings(_key, value) {
  if (typeof value === 'string' && value.length > 400) return `<${value.length} chars, ${hash(value)}>`;
  return value;
}

/** Full set of snapshots for one app state. */
export async function snapshotAll(page, name, { screenshot = true, dom = true, state = true, fullPage = false, threshold } = {}) {
  if (state) expect(await appState(page)).toMatchSnapshot(`${name}.state.json`);
  if (dom) expect(await domOutline(page)).toMatchSnapshot(`${name}.dom.txt`);
  if (screenshot) await expect(page).toHaveScreenshot(`${name}.png`, { fullPage, ...(threshold !== undefined ? { threshold } : {}) });
}

/**
 * Per-pixel colour tolerance for screenshots over canvas layers (rain radar): the compositor
 * anti-aliases rounded corners above canvases slightly differently between runs.
 */
export const CANVAS_THRESHOLD = 0.05;

// ---------------------------------------------------------------------------------------------
// Interaction helpers (DOM only)
// ---------------------------------------------------------------------------------------------

export const poiMarkerSelector = '.leaflet-marker-pane .leaflet-marker-icon.mm-marker-wrap';

/**
 * Clickable marker elements (not covered by other elements), sorted top→bottom, left→right.
 * By default only markers in the lower middle of the map are returned, where a popup usually
 * fits above the marker without Leaflet auto-panning the map. Whether it really fits depends on
 * the fonts of the machine, so snapshotPopups() also handles popups that need auto-pan.
 */
export async function markersInView(page, selector = poiMarkerSelector, { popupSafe = true } = {}) {
  return page.evaluate(({ sel, safe }) => {
    const vw = window.innerWidth; const vh = window.innerHeight;
    const narrow = vw < 600;
    const minTop = safe ? vh * 0.55 : 80;
    // Popups are up to ~350 px wide: on phones only markers near the horizontal center fit.
    const minLeft = safe ? (narrow ? vw * 0.4 : 160) : 40;
    return Array.from(document.querySelectorAll(sel))
      .map((el, index) => ({ el, index, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.left >= minLeft && r.top >= minTop && r.right <= vw - minLeft && r.bottom <= vh - 50)
      .filter(({ el, r }) => {
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return hit && (hit === el || el.contains(hit));
      })
      .sort((a, b) => (a.r.top - b.r.top) || (a.r.left - b.r.left))
      .map(({ el, r }) => ({
        signature: el.innerHTML,
        x: Math.round(r.left + r.width / 2),
        y: Math.round(r.top + r.height / 2)
      }));
  }, { sel: selector, safe: popupSafe });
}

/** Screen offset of the map pane: it changes when the map pans (DOM only, no app internals). */
async function mapPaneOffset(page) {
  const r = await page.locator('#map .leaflet-map-pane').boundingBox();
  return { x: r.x, y: r.y };
}

/** Clickable marker with the given icon closest to a screen point (after a pan and re-render). */
async function markerNear(page, signature, point) {
  const candidates = (await markersInView(page, poiMarkerSelector, { popupSafe: false }))
    .filter((m) => m.signature === signature)
    .map((m) => ({ ...m, d: Math.hypot(m.x - point.x, m.y - point.y) }))
    .sort((a, b) => a.d - b.d);
  return candidates.length && candidates[0].d < 20 ? candidates[0] : null;
}

/**
 * Opens popups for up to `limit` markers with different icons (one per category/badge variant)
 * and snapshots their content. Each popup is closed again via its close button.
 *
 * Known app behaviour before incremental panning: when Leaflet auto-pans a popup into view, the
 * re-render after the pan replaced the marker and the popup closed by itself. Since pans only add
 * and remove the markers that enter or leave the view, markers in view and their popups stay. When
 * comparing against an older ref the popup can still close: then it is opened a
 * second time at the marker's new position (now it fits) and a note is added to the snapshot, so
 * the behaviour stays visible in the comparison. Marker positions are read again before every
 * click because a pan moves all markers.
 */
export async function snapshotPopups(page, recorder, name, { limit = 6, screenshotFirst = true } = {}) {
  const popup = page.locator('.leaflet-popup');
  const content = popup.locator('.leaflet-popup-content');
  const seen = new Set();
  const popups = [];
  while (popups.length < limit) {
    const next = (await markersInView(page)).find((m) => !seen.has(m.signature));
    if (!next) break;
    seen.add(next.signature);
    const paneBefore = await mapPaneOffset(page);
    await page.mouse.click(next.x, next.y);
    await expect(popup, 'a popup opens after the marker click').toHaveCount(1);
    await settle(page, recorder);
    let note = '';
    if ((await popup.count()) === 0) {
      const paneAfter = await mapPaneOffset(page);
      const moved = { x: next.x + paneAfter.x - paneBefore.x, y: next.y + paneAfter.y - paneBefore.y };
      const again = await markerNear(page, next.signature, moved);
      expect(again, 'marker of the popup that closed itself, after the auto-pan').not.toBeNull();
      await page.mouse.click(again.x, again.y);
      await expect(popup, 'the popup opens again').toHaveCount(1);
      await settle(page, recorder);
      await expect(popup, 'the reopened popup stays open (no second auto-pan)').toHaveCount(1);
      note = '<!-- popup closed itself after auto-pan and was opened again -->\n';
    }
    popups.push(note + normalizeText(await content.innerHTML()));
    if (screenshotFirst && popups.length === 1) await expect(popup).toHaveScreenshot(`${name}.popup.png`);
    await popup.locator('.leaflet-popup-close-button').click();
    await settle(page, recorder); // the popup fades out on a (paused) timer
    await expect(popup).toHaveCount(0);
  }
  expect(popups.length, 'markers available for popup snapshots').toBeGreaterThan(0);
  expect(popups.join('\n\n----\n\n') + '\n').toMatchSnapshot(`${name}.popups.html.txt`);
}

export async function openDrawer(page, recorder) {
  if ((await page.locator('#layerDrawer').getAttribute('aria-hidden')) !== 'false') {
    await page.click('#layerDrawerToggle');
  }
  await settle(page, recorder);
}

export async function closeDrawer(page, recorder) {
  if ((await page.locator('#layerDrawer').getAttribute('aria-hidden')) === 'false') {
    await page.click('#layerDrawerClose');
  }
  await settle(page, recorder);
}

/** Expands an accordion section of the drawer, including the sections it is nested in. */
export async function expandSection(page, recorder, targetId) {
  await openDrawer(page, recorder);
  const chain = await page.evaluate((id) => {
    const ids = [id];
    let el = document.querySelector(`.accordion-header[data-target="${id}"]`);
    while (el && (el = el.parentElement && el.parentElement.closest('.accordion-body'))) ids.unshift(el.id);
    return ids;
  }, targetId);
  for (const id of chain) {
    const header = page.locator(`.accordion-header[data-target="${id}"]`);
    if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
    await expect(header).toHaveAttribute('aria-expanded', 'true');
    await settle(page, recorder);
  }
}

export async function collapseSection(page, recorder, targetId) {
  const header = page.locator(`.accordion-header[data-target="${targetId}"]`);
  if ((await header.getAttribute('aria-expanded')) === 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await settle(page, recorder);
}

/** Reads a download triggered by `action` and returns its name and normalized text. */
export async function captureDownload(page, action) {
  const [download] = await Promise.all([page.waitForEvent('download'), action()]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return { name: download.suggestedFilename(), text: normalizeText(Buffer.concat(chunks).toString('utf8')) };
}

// ---------------------------------------------------------------------------------------------
// Route tools
// ---------------------------------------------------------------------------------------------

export const BERLIN_GPX = path.join(here, '..', 'e2e', 'fixtures', 'berlin-route.gpx');

export async function importGpx(page, rec, { radiusKm = null } = {}) {
  await expandSection(page, rec, 'gpxBody');
  await page.click('#gpxImportNewBtn');
  await page.setInputFiles('#gpxFileInput', BERLIN_GPX);
  if (radiusKm !== null) await page.fill('#gpxRadiusKm', String(radiusKm));
  await page.click('#gpxApplyBtn');
  await settle(page, rec);
}
