// Differential regression suite: renders the app of a reference commit and of the working tree in
// the same environment and compares screenshots, DOM outlines and state snapshots.
// Run it through `npm run regression` (scripts/regression-compare.mjs), not directly.
import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const APP_ROOT = path.resolve(process.env.REGRESSION_APP_ROOT || repoRoot);
const SNAPSHOT_DIR = path.resolve(process.env.REGRESSION_SNAPSHOT_DIR || path.join(repoRoot, '.regression', 'baseline'));
const PORT = Number(process.env.REGRESSION_PORT || 4180);
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;

const shared = {
  timezoneId: 'Europe/Berlin',
  locale: 'de-DE',
  serviceWorkers: 'block',
  acceptDownloads: true,
  trace: 'off',
  // The page clock is paused, so nothing waits on page timers: a stuck step fails fast instead of
  // running into the 2-minute test timeout.
  actionTimeout: 15_000,
  launchOptions: executablePath ? { executablePath } : {}
};

export default defineConfig({
  testDir: here,
  testMatch: /\.spec\.mjs$/,
  outputDir: path.join(repoRoot, '.regression', 'test-results'),
  snapshotPathTemplate: `${SNAPSHOT_DIR}/{projectName}/{testFilePath}/{arg}{ext}`,
  timeout: 120_000,
  expect: {
    timeout: 15_000,
    // Same machine, same browser, same fonts: every pixel must match exactly. (Only screenshots
    // over the rain radar canvases pass a small tolerance, see app.spec.mjs.)
    toHaveScreenshot: { maxDiffPixels: 0, threshold: 0, animations: 'disabled', caret: 'hide', scale: 'css' }
  },
  fullyParallel: true,
  workers: Number(process.env.REGRESSION_WORKERS || 3),
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: path.join(repoRoot, '.regression', 'report'), open: 'never' }]],
  use: { baseURL: `http://localhost:${PORT}/`, ...shared },
  projects: [
    { name: 'desktop', testIgnore: /mobile\.spec\.mjs/, use: { ...devices['Desktop Chrome'], ...shared } },
    {
      name: 'mobile',
      testMatch: /mobile\.spec\.mjs/,
      use: { ...devices['iPhone 13'], browserName: 'chromium', defaultBrowserType: 'chromium', ...shared }
    }
  ],
  webServer: {
    command: `node ${JSON.stringify(path.join(repoRoot, 'scripts', 'serve-static.mjs'))} ${PORT}`,
    cwd: APP_ROOT,
    url: `http://localhost:${PORT}/index.html`,
    reuseExistingServer: false,
    timeout: 30_000
  }
});
