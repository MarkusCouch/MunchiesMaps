// Performance measurement for the refactor: start-up, panning and GPX import, measured in a real
// browser with mocked tiles (no external network). Numbers depend on the machine, so compare
// a reference and the working tree in one run instead of comparing with numbers from elsewhere.
//
// Usage:
//   npm run perf                                  # working tree only
//   npm run perf -- --ref origin/main             # reference vs. working tree, runs interleaved
//   npm run perf -- --runs 7 --profile phone      # more runs, only the phone-like profile
//   npm run perf -- --profile phone-rtt150        # phone with 150 ms per request (mobile network)
//   npm run perf -- --profile all                 # desktop, phone and phone-rtt150 (default: both = desktop, phone)
//   npm run perf -- --http2                       # serve over HTTPS + HTTP/2 like GitHub Pages (use with phone-rtt150)
//   npm run perf -- --only start                  # only scenarios whose name contains "start"
//   npm run perf -- --markdown out.md             # also write the result table as Markdown
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import process from 'node:process';
import { chromium, devices } from 'playwright';
import { repoRoot, workDir, resolveRef, exportReference, describeWorkingTree } from './lib/reference.mjs';
import { LIGHT_TILE, DARK_TILE } from '../tests/regression/tiles.mjs';

const GPX = path.join(repoRoot, 'tests', 'e2e', 'fixtures', 'berlin-route.gpx');

const PROFILES = {
  desktop: { cpu: 1, context: { viewport: { width: 1280, height: 720 } } },
  // Mid-range phone: 4× slower CPU, iPhone-sized viewport with touch.
  phone: {
    cpu: 4,
    context: (({ viewport, deviceScaleFactor, isMobile, hasTouch, userAgent }) => ({ viewport, deviceScaleFactor, isMobile, hasTouch, userAgent }))(devices['iPhone 13'])
  }
};
// The phone on a mobile network: every request waits 150 ms (round trip), bandwidth unlimited.
// Shows costs that localhost hides, e.g. a chain of requests that can only start one after the other.
PROFILES['phone-rtt150'] = { ...PROFILES.phone, latencyMs: 150 };

const SCENARIOS = [
  { name: 'start-berlin-z13', url: 'index.html?v=2&a=52.52000&o=13.40500&z=13' },
  { name: 'start-munich-z12', url: 'index.html?v=2&a=48.13700&o=11.57500&z=12' },
  { name: 'start-munich-z12-badges', url: 'index.html?v=2&a=48.13700&o=11.57500&z=12&b=1' },
  { name: 'start-central-germany-z10', url: 'index.html?v=2&a=51.00000&o=10.00000&z=10' },
  { name: 'pan-berlin-z13', url: 'index.html?v=2&a=52.52000&o=13.40500&z=13', action: panAround },
  { name: 'pan-berlin-z13-badges', url: 'index.html?v=2&a=52.52000&o=13.40500&z=13&b=1', action: panAround },
  { name: 'gpx-import', url: 'index.html?v=2&a=52.52000&o=13.40500&z=13', action: importGpx }
];

const METRICS = [
  ['firstMarkerMs', 'First POI marker (ms)'],
  ['settledMs', 'Idle after start (ms)'],
  ['actionMs', 'Action until idle (ms)'],
  ['tbtMs', 'Total blocking time (ms)'],
  ['longTasks', 'Long tasks (> 50 ms)'],
  ['heapMB', 'JS heap after idle (MB)'],
  ['domNodes', 'DOM nodes'],
  ['requests', 'Requests'],
  ['transferKB', 'Transferred (KB)']
];

function parseArgs(argv) {
  const args = { ref: null, runs: 5, profile: 'both', only: null, markdown: null, http2: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--ref') args.ref = argv[++i];
    else if (a === '--runs') args.runs = Number(argv[++i]);
    else if (a === '--profile') args.profile = argv[++i];
    else if (a === '--only') args.only = argv[++i];
    else if (a === '--markdown') args.markdown = argv[++i];
    else if (a === '--http2') args.http2 = true;
    else { console.error(`Unknown argument: ${a}`); process.exit(2); }
  }
  return args;
}

// Self-signed certificate for --http2 (browsers speak HTTP/2 only over TLS), kept in .regression/tls/.
function ensureCertificate() {
  const dir = path.join(workDir, 'tls');
  const tls = { key: path.join(dir, 'key.pem'), cert: path.join(dir, 'cert.pem') };
  if (!existsSync(tls.key) || !existsSync(tls.cert)) {
    mkdirSync(dir, { recursive: true });
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', tls.key, '-out', tls.cert,
      '-days', '365', '-subj', '/CN=localhost'], { stdio: 'ignore' });
  }
  return tls;
}

function isUp(port, tls) {
  if (!tls) return fetch(`http://localhost:${port}/index.html`).then((r) => r.ok);
  return new Promise((resolve, reject) => {
    https.get(`https://localhost:${port}/index.html`, { rejectUnauthorized: false }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    }).on('error', reject);
  });
}

function startServer(root, port, tls) {
  const serverArgs = [path.join(repoRoot, 'scripts', 'serve-static.mjs'), String(port)];
  if (tls) serverArgs.push('--http2', tls.key, tls.cert);
  const child = spawn(process.execPath, serverArgs, { cwd: root, stdio: 'ignore' });
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + 15_000;
    const probe = async () => {
      try {
        if (await isUp(port, tls)) return resolve(child);
      } catch (_) { /* not yet */ }
      if (Date.now() > deadline) { child.kill(); reject(new Error(`server on ${port} did not start`)); return; }
      setTimeout(probe, 150);
    };
    probe();
  });
}

// --------------------------------------------------------------------------------------------
// Instrumentation (runs in the page before any app script)
// --------------------------------------------------------------------------------------------

function pageInstrumentation() {
  try {
    localStorage.setItem('munchiesMapsHideIntro', 'true');
    localStorage.setItem('munchiesAnalyticsConsent', 'denied');
  } catch (_) { /* ignore */ }
  const perf = { firstMarker: null, lastMutation: 0, longTasks: [] };
  window.__perf = perf;
  new MutationObserver(() => {
    const now = performance.now();
    perf.lastMutation = now;
    if (perf.firstMarker === null && document.querySelector('.leaflet-marker-pane .mm-marker-wrap, .leaflet-marker-pane .cluster-icon-wrap')) {
      perf.firstMarker = now;
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    new PerformanceObserver((list) => {
      list.getEntries().forEach((e) => perf.longTasks.push([e.startTime, e.duration]));
    }).observe({ type: 'longtask', buffered: true });
  } catch (_) { /* unsupported */ }
}

async function waitIdle(page, pending, { quietMs = 1000, timeout = 120_000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    await page.waitForTimeout(100);
    const { now, last } = await page.evaluate(() => ({ now: performance.now(), last: window.__perf.lastMutation }));
    if (pending.size === 0 && now - last >= quietMs) return last;
  }
  throw new Error('page did not become idle');
}

/** Eight drags; actionMs = median time from releasing the mouse until the map is idle again. */
async function panAround(page, pending) {
  const vp = page.viewportSize();
  const cx = Math.round(vp.width / 2); const cy = Math.round(vp.height / 2);
  const moves = [[300, 0], [0, 200], [-300, 0], [0, -200], [250, 150], [-250, -150], [200, -100], [-200, 100]];
  const since = await page.evaluate(() => performance.now());
  const durations = [];
  for (const [dx, dy] of moves) {
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + dx, cy + dy, { steps: 8 });
    await page.mouse.up();
    const released = await page.evaluate(() => performance.now());
    durations.push(Math.max(0, (await waitIdle(page, pending, { quietMs: 600 })) - released));
  }
  return { since, actionMs: median(durations) };
}

async function importGpx(page, pending) {
  await page.click('#layerDrawerToggle');
  await page.click('.accordion-header[data-target="gpxBody"]');
  await page.click('#gpxImportNewBtn');
  await page.setInputFiles('#gpxFileInput', GPX);
  await waitIdle(page, pending, { quietMs: 500 });
  const since = await page.evaluate(() => performance.now());
  await page.click('#gpxApplyBtn');
  return { since };
}

async function measureOnce(browser, baseUrl, scenario, profile) {
  const context = await browser.newContext({ ...profile.context, serviceWorkers: 'block', ignoreHTTPSErrors: true });
  await context.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ contentType: 'image/png', body: LIGHT_TILE }));
  await context.route(/basemaps\.cartocdn\.com/, (r) => r.fulfill({ contentType: 'image/png', body: DARK_TILE }));
  await context.route(/rainviewer\.com|open-meteo\.com|elevation-tiles-prod|googletagmanager\.com|google-analytics\.com|script\.google/, (r) => r.abort());
  await context.addInitScript(pageInstrumentation);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (profile.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
  if (profile.latencyMs) {
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: profile.latencyMs, downloadThroughput: -1, uploadThroughput: -1
    });
  }
  await cdp.send('Performance.enable');

  const pending = new Set();
  const finished = [];
  page.on('request', (r) => { if (r.url().startsWith(baseUrl)) pending.add(r); });
  page.on('requestfinished', (r) => { pending.delete(r); finished.push(r); });
  page.on('requestfailed', (r) => pending.delete(r));

  await page.goto(baseUrl + scenario.url);
  const settled = await waitIdle(page, pending);
  const result = { settledMs: settled };
  let since = 0;
  if (scenario.action) {
    const action = await scenario.action(page, pending);
    since = action.since;
    const idle = await waitIdle(page, pending);
    result.actionMs = action.actionMs ?? idle - since;
  }
  const perf = await page.evaluate(() => window.__perf);
  result.firstMarkerMs = perf.firstMarker;
  const tasks = perf.longTasks.filter(([start]) => start >= since);
  result.longTasks = tasks.length;
  result.tbtMs = tasks.reduce((sum, [, d]) => sum + Math.max(0, d - 50), 0);

  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const metric = (name) => metrics.find((m) => m.name === name)?.value ?? null;
  result.heapMB = metric('JSHeapUsedSize') / (1024 * 1024);
  result.domNodes = metric('Nodes');
  const sizes = await Promise.all(finished.map((r) => r.sizes().catch(() => null)));
  result.requests = finished.length;
  result.transferKB = sizes.reduce((sum, s) => sum + (s ? s.responseBodySize + s.responseHeadersSize : 0), 0) / 1024;
  await context.close();
  return result;
}

const median = (values) => {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};

const fmt = (x) => (x === null || x === undefined ? '–' : (Number.isInteger(x) || Math.abs(x) >= 100 ? Math.round(x).toString() : x.toFixed(1)));

// --------------------------------------------------------------------------------------------

const args = parseArgs(process.argv.slice(2));
const profiles = args.profile === 'both' ? ['desktop', 'phone']
  : args.profile === 'all' ? Object.keys(PROFILES) : [args.profile];
if (profiles.some((name) => !PROFILES[name])) {
  console.error(`Unknown profile "${args.profile}". Use both, all or one of: ${Object.keys(PROFILES).join(', ')}`);
  process.exit(1);
}
const scenarios = SCENARIOS.filter((s) => !args.only || s.name.includes(args.only));
// Not 4190: it is on the Fetch "bad ports" list, newer Node and Chromium refuse to connect to it.
const sides = [{ label: 'current', root: repoRoot, port: 4195 }];
if (args.ref) {
  const ref = resolveRef(args.ref);
  sides.unshift({ label: `ref ${ref.sha.slice(0, 8)}`, root: exportReference(ref.sha), port: 4194 });
  console.log(`Reference: ${ref.name} (${ref.sha.slice(0, 12)})`);
}
console.log(`Current:   ${describeWorkingTree()}`);
console.log(`Runs per scenario: ${args.runs}, profiles: ${profiles.join(', ')}, ${args.http2 ? 'HTTPS + HTTP/2' : 'HTTP/1.1'}\n`);

const tls = args.http2 ? ensureCertificate() : null;
const servers = await Promise.all(sides.map((s) => startServer(s.root, s.port, tls)));
const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
const raw = {};
try {
  for (const profileName of profiles) {
    for (const scenario of scenarios) {
      for (let run = 0; run < args.runs; run += 1) {
        // Interleave the sides so that machine load drifts affect both equally.
        const order = run % 2 ? [...sides].reverse() : sides;
        for (const side of order) {
          const key = `${profileName}|${scenario.name}|${side.label}`;
          const r = await measureOnce(browser, `${tls ? 'https' : 'http'}://localhost:${side.port}/`, scenario, PROFILES[profileName]);
          (raw[key] ||= []).push(r);
          process.stdout.write('.');
        }
      }
    }
  }
} finally {
  await browser.close();
  servers.forEach((s) => s.kill());
}
process.stdout.write('\n\n');

const lines = [];
for (const profileName of profiles) {
  const p = PROFILES[profileName];
  const net = p.latencyMs ? `, ${p.latencyMs} ms per request` : '';
  lines.push(`### Profile: ${profileName} (CPU ×${p.cpu}, ${p.context.viewport.width}×${p.context.viewport.height}${net}, ${tls ? 'HTTP/2' : 'HTTP/1.1'})`, '');
  const header = ['Scenario', 'Metric', ...sides.map((s) => s.label)];
  if (sides.length === 2) header.push('Δ');
  lines.push(`| ${header.join(' | ')} |`, `|${header.map(() => '---').join('|')}|`);
  for (const scenario of scenarios) {
    for (const [key, label] of METRICS) {
      const values = sides.map((s) => median((raw[`${profileName}|${scenario.name}|${s.label}`] || []).map((r) => r[key])));
      if (values.every((v) => v === null)) continue;
      const row = [scenario.name, label, ...values.map(fmt)];
      if (sides.length === 2) {
        const [a, b] = values;
        row.push(a && b !== null ? `${b >= a ? '+' : ''}${(((b - a) / a) * 100).toFixed(0)} %` : '–');
      }
      lines.push(`| ${row.join(' | ')} |`);
    }
  }
  lines.push('');
}
const table = lines.join('\n');
console.log(table);
mkdirSync(workDir, { recursive: true });
const jsonPath = path.join(workDir, `perf-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
writeFileSync(jsonPath, JSON.stringify({ runs: args.runs, profiles, sides: sides.map((s) => s.label), raw }, null, 2));
console.log(`Raw results: ${path.relative(repoRoot, jsonPath)}`);
if (args.markdown) writeFileSync(path.resolve(args.markdown), table + '\n');
