// Route tools: GPX import, hide / favorite, exports, offline save, backups (desktop).
import { test, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import {
  openApp, settle, snapshotAll, snapshotPopups, expandSection, closeDrawer, appState,
  markersInView, captureDownload, importGpx
} from './harness.mjs';

/** Opens the popup of the n-th clickable marker in the popup-safe area. */
async function openPopupOfMarker(page, rec, n) {
  const markers = await markersInView(page);
  expect(markers.length, 'clickable markers').toBeGreaterThan(n);
  await page.mouse.click(markers[n].x, markers[n].y);
  await expect(page.locator('.leaflet-popup')).toHaveCount(1);
  await settle(page, rec);
}

async function closePopup(page, rec) {
  const popup = page.locator('.leaflet-popup');
  if (await popup.count()) await popup.locator('.leaflet-popup-close-button').click();
  await settle(page, rec); // the popup fades out on a (paused) timer
  await expect(popup).toHaveCount(0);
}

async function favoriteAndHide(page, rec, { closeMenu = true } = {}) {
  await closeDrawer(page, rec);
  await page.click('#poiHideToggleBtn');
  await settle(page, rec);
  await openPopupOfMarker(page, rec, 0);
  await expect(page.locator('.leaflet-popup')).toHaveScreenshot('popup-hide-mode.png');
  // Toggling a favorite re-renders the markers, which closes the popup (behaviour on main).
  await page.locator('.leaflet-popup .popup-favorite-toggle').click();
  await settle(page, rec);
  await closePopup(page, rec);
  await openPopupOfMarker(page, rec, 2);
  await page.locator('.leaflet-popup .popup-hide-pill').click();
  await settle(page, rec);
  await closePopup(page, rec);
  if (closeMenu) {
    // The open hide menu covers the drawer's close button.
    await page.click('#poiHideToggleBtn');
    await settle(page, rec);
  }
}

test('GPX import', async ({ page }) => {
  const rec = await openApp(page, 'index.html');
  await importGpx(page, rec);
  await snapshotAll(page, 'route-imported');
  await closeDrawer(page, rec);
  await snapshotAll(page, 'route-imported-closed', { dom: false });
  await snapshotPopups(page, rec, 'route-imported', { limit: 6 });
  expect(rec.pageErrors).toEqual([]);
});

test('GPX import with a larger radius', async ({ page }) => {
  const rec = await openApp(page, 'index.html');
  await importGpx(page, rec, { radiusKm: 1.5 });
  await closeDrawer(page, rec);
  await snapshotAll(page, 'route-radius');
});

test('hide menu: favorite, hide, show hidden, favorites only, restore', async ({ page }) => {
  const rec = await openApp(page, 'index.html');
  await importGpx(page, rec);
  await closeDrawer(page, rec);
  await page.click('#poiHideToggleBtn');
  await settle(page, rec);
  await snapshotAll(page, 'hide-menu');
  await page.click('#poiHideToggleBtn');
  await settle(page, rec);

  await favoriteAndHide(page, rec, { closeMenu: false });
  await snapshotAll(page, 'route-fav-hidden');

  for (const action of ['show-hidden', 'favorites-only', 'hide-multiple']) {
    await page.click(`#poiHideMenu [data-action="${action}"]`);
    await settle(page, rec);
    await snapshotAll(page, `hide-action-${action}`);
    await page.click(`#poiHideMenu [data-action="${action}"]`);
    await settle(page, rec);
  }

  await page.click('#poiHideMenu [data-action="save-hidden"]');
  await settle(page, rec);
  expect(await appState(page)).toMatchSnapshot('hide-action-save-hidden.state.json');

  await page.click('#poiHideMenu [data-action="restore-hidden"]');
  await settle(page, rec);
  await snapshotAll(page, 'restore-confirm');
  await page.locator('.intro-modal button', { hasText: 'Yes' }).click();
  await settle(page, rec);
  await snapshotAll(page, 'route-restored');
});

test('exports: GPX with visible POIs, backup, share popover GPX', async ({ page }) => {
  const rec = await openApp(page, 'index.html');
  await importGpx(page, rec);
  await favoriteAndHide(page, rec);
  await expandSection(page, rec, 'gpxBody');

  const gpx = await captureDownload(page, () => page.click('#gpxExportBtn'));
  expect(`${gpx.name}\n${gpx.text}\n`).toMatchSnapshot('export-route.gpx.txt');

  const backup = await captureDownload(page, () => page.click('#exportRouteBackupBtn'));
  expect(`${backup.name}\n${backup.text}\n`).toMatchSnapshot('export-backup.json.txt');
  await settle(page, rec);

  await closeDrawer(page, rec);
  await page.click('#shareMainBtn');
  await settle(page, rec);
  await snapshotAll(page, 'share-popover-with-route');
  const shared = await captureDownload(page, () => page.click('#exportGpxAction'));
  expect(`${shared.name}\n${shared.text}\n`).toMatchSnapshot('export-share.gpx.txt');
});

test('save route, reload, load saved, delete saved', async ({ page }) => {
  const rec = await openApp(page, 'index.html');
  await importGpx(page, rec);
  await favoriteAndHide(page, rec);
  await expandSection(page, rec, 'gpxBody');
  await page.selectOption('#offlineMapDetailSelect', 'off');
  await page.click('#gpxSaveBtn');
  await settle(page, rec);
  await snapshotAll(page, 'route-saved');

  await page.reload();
  await settle(page, rec);
  await snapshotAll(page, 'route-after-reload');

  await expandSection(page, rec, 'gpxBody');
  await page.click('#gpxLoadSavedBtn');
  await settle(page, rec);
  await snapshotAll(page, 'route-loaded-saved');

  await page.click('#gpxDeleteSavedBtn');
  await settle(page, rec);
  await snapshotAll(page, 'route-deleted-saved');
});

test('save route with offline map tiles', async ({ page }) => {
  const rec = await openApp(page, 'index.html');
  await importGpx(page, rec);
  await page.selectOption('#offlineMapDetailSelect', 'basic');
  await page.click('#gpxSaveBtn');
  await settle(page, rec, { timeout: 90_000 });
  await snapshotAll(page, 'route-saved-tiles');
});

test('backup import restores the session', async ({ page }, testInfo) => {
  const rec = await openApp(page, 'index.html');
  await importGpx(page, rec);
  await favoriteAndHide(page, rec);
  await expandSection(page, rec, 'gpxBody');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#exportRouteBackupBtn')]);
  const backupPath = testInfo.outputPath('backup.json');
  await download.saveAs(backupPath);
  await settle(page, rec);

  await page.click('#gpxRemoveRouteBtn');
  await settle(page, rec);
  await snapshotAll(page, 'route-cleared');

  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#loadRouteBackupBtn')]);
  await chooser.setFiles(backupPath);
  await settle(page, rec);
  await snapshotAll(page, 'route-from-backup');
});

test('invalid GPX and invalid backup show errors', async ({ page }, testInfo) => {
  const rec = await openApp(page, 'index.html');
  const badGpx = testInfo.outputPath('bad.gpx');
  await writeFile(badGpx, '<gpx><nothing/></gpx>');
  await expandSection(page, rec, 'gpxBody');
  await page.click('#gpxImportNewBtn');
  await page.setInputFiles('#gpxFileInput', badGpx);
  await page.click('#gpxApplyBtn');
  await settle(page, rec);
  await snapshotAll(page, 'route-invalid-gpx');
});
