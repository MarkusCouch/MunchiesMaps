// Phone layout (iPhone 13 viewport, Chromium).
import { test } from '@playwright/test';
import {
  openApp, settle, snapshotAll, snapshotPopups, expandSection, openDrawer, closeDrawer, importGpx
} from './harness.mjs';

const BERLIN_Z14 = 'index.html?v=2&a=52.52000&o=13.40500&z=14';

test('mobile: map, popups', async ({ page }) => {
  const rec = await openApp(page, BERLIN_Z14, { storage: { clusterThreshold: '100000' } });
  await snapshotAll(page, 'mobile-map');
  await snapshotPopups(page, rec, 'mobile-map', { limit: 4 });
});

test('mobile: clusters, intro and drawer', async ({ page }) => {
  const rec = await openApp(page, BERLIN_Z14, { hideIntro: false });
  await snapshotAll(page, 'mobile-intro');
  await page.locator('.intro-modal button', { hasText: 'Close' }).click();
  await settle(page, rec);
  await snapshotAll(page, 'mobile-clusters', { dom: false });
  await openDrawer(page, rec);
  await snapshotAll(page, 'mobile-drawer');
  await expandSection(page, rec, 'badgesBody');
  await snapshotAll(page, 'mobile-drawer-badges', { dom: false });
});

test('mobile: share popover', async ({ page }) => {
  const rec = await openApp(page, BERLIN_Z14);
  await page.click('#shareMainBtn');
  await settle(page, rec);
  await snapshotAll(page, 'mobile-share');
});

test('mobile: GPX import zooms to the route', async ({ page }) => {
  const rec = await openApp(page, 'index.html');
  await importGpx(page, rec);
  await closeDrawer(page, rec);
  await snapshotAll(page, 'mobile-route');
});
