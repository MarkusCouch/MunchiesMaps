// Fixes found while writing the user guide: English texts, correct help texts, the hide menu and the
// drawer, the save state after favorites / hiding, the category list after a backup import.
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  closeDrawer, closePopup, getRouteState, importGpx, openApp, openDrawerSection, openPoiPopup
} from './helpers.mjs';

const BACKUP_V1 = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'compat', 'inputs', 'route-backup-v1.json');

test('the zoom hint and the badge tooltips are in English', async ({ page }) => {
  await openApp(page, { url: 'index.html?v=2&a=52.52000&o=13.40500&z=15&b=1' });
  await expect.poll(() => page.locator('.mm-badge').count()).toBeGreaterThan(0);
  const titles = await page.locator('.mm-badge').evaluateAll((els) => [...new Set(els.map((el) => el.getAttribute('title')))].sort());
  expect(titles.every((title) => ['Open around the clock', 'Open at 21:00'].includes(title)), titles.join(', ')).toBe(true);

  await page.evaluate(() => map.setZoom(7, { animate: false }));
  await expect(page.locator('#mapToast')).toHaveText('Zoom in to see POIs.');
});

test('the help texts match the rules of the cluster threshold and the minimum POI zoom', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.cluster-helper')).toHaveText('Clusters are applied when the number of visible POIs is above this value.');
  await expect(page.locator('.zoom-helper')).toContainText('POIs are hidden when the map zoom is below the selected level.');
});

test('the category is spelled "Bakeries & Cafes" (the id bakerys_cafes stays)', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('#catList')).toContainText('Bakeries & Cafes');
  await expect(page.locator('#catList')).not.toContainText('Bakerys');
  await expect(page.locator('#catList input[value="bakerys_cafes"]')).toHaveCount(1);
});

test('after a backup import the category list shows and changes the restored categories', async ({ page }) => {
  await openApp(page);
  await openDrawerSection(page, 'gpxBody');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#loadRouteBackupBtn')]);
  await chooser.setFiles(BACKUP_V1);
  await expect.poll(async () => (await getRouteState(page)).routeSource).toBe('backup-import');
  const restored = ['bakerys_cafes', 'drinking_water', 'fast_food', 'toilets_public'];
  const checked = () => page.locator('#catList input:checked').evaluateAll((els) => els.map((el) => el.value).sort());
  await expect.poll(checked).toEqual(restored);

  await openDrawerSection(page, 'catSection');
  await page.locator('#catList input[value="fast_food"]').uncheck();
  expect(await page.evaluate(() => [...filterState.kategorien].sort())).toEqual(['bakerys_cafes', 'drinking_water', 'toilets_public']);
  expect(await checked()).toEqual(['bakerys_cafes', 'drinking_water', 'toilets_public']);
});

test('opening the drawer closes the hide menu, which would cover its close button', async ({ page }) => {
  await openApp(page);
  await importGpx(page);
  await closeDrawer(page);
  await page.click('#poiHideToggleBtn');
  await expect(page.locator('#poiHideMenu')).toBeVisible();
  await page.click('#layerDrawerToggle');
  await expect(page.locator('#poiHideMenu')).toBeHidden();
  await expect(page.locator('#poiHideToggleBtn')).toHaveAttribute('aria-expanded', 'false');
  // The drawer's close button is not covered any more: a plain click reaches it.
  await page.click('#layerDrawerClose');
  await expect(page.locator('#layerDrawer')).toHaveAttribute('aria-hidden', 'true');

  // With the focus in the menu (keyboard), it moves into the drawer.
  await page.click('#poiHideToggleBtn');
  await expect(page.locator('#poiHideMenu [data-action="restore-hidden"]')).toBeFocused();
  await page.evaluate(() => document.getElementById('layerDrawerToggle').click());
  await expect(page.locator('#poiHideMenu')).toBeHidden();
  await expect(page.locator('#layerDrawerClose')).toBeFocused();
});

test('a favorite or a hidden POI on a saved route shows "Update saved route"', async ({ page }) => {
  await openApp(page);
  await importGpx(page);
  await page.selectOption('#offlineMapDetailSelect', 'off');
  await page.click('#gpxSaveBtn');
  const saveButton = page.locator('#gpxSaveBtn');
  await expect(saveButton).toHaveText('Saved', { timeout: 30_000 });
  await closeDrawer(page);

  // Favorite from a popup.
  await openPoiPopup(page, { startIndex: 3 });
  await page.locator('.leaflet-popup .popup-favorite-toggle').click();
  await expect.poll(async () => (await getRouteState(page)).unsavedChanges).toBe(true);
  await expect(saveButton).toHaveText('Update saved route');
  await expect(saveButton).toBeEnabled();
  if (await page.locator('.leaflet-popup').count()) await closePopup(page);

  // "Save changes" in the hide menu stores it: the route tools say so at once.
  await page.click('#poiHideToggleBtn');
  await page.click('#poiHideMenu [data-action="save-hidden"]');
  await expect(saveButton).toHaveText('Saved');

  // Hide from a popup (hide mode is on while the menu is open).
  await openPoiPopup(page, { startIndex: 8 });
  await page.locator('.leaflet-popup .popup-hide-pill').click();
  await expect(saveButton).toHaveText('Update saved route');
  await page.click('#poiHideMenu [data-action="save-hidden"]');
  await expect(saveButton).toHaveText('Saved');

  // Hide with "Hide multiple" (one tap on a marker).
  await page.click('#poiHideMenu [data-action="hide-multiple"]');
  const hiddenBefore = (await getRouteState(page)).hidden.length;
  // Markers are drawn again in chunks after "Save changes": retry a click that hit a replaced one.
  await expect(async () => {
    await page.locator('.leaflet-marker-icon.mm-marker-wrap').nth(5).click({ force: true, timeout: 2_000 });
    expect((await getRouteState(page)).hidden.length).toBe(hiddenBefore + 1);
  }).toPass({ timeout: 15_000 });
  await expect(saveButton).toHaveText('Update saved route');
});

test('no dead controls: no hidden "Refresh offline map tiles" button, no shared-view prompt', async ({ page }) => {
  await openApp(page, { url: 'index.html?v=2&a=52.52000&o=13.41200&z=14' });
  await expect(page.locator('#gpxRefreshTilesBtn, #sharedViewPrompt, #goSharedViewBtn, #dismissSharedViewBtn')).toHaveCount(0);
  // A shared link still opens at its view.
  await expect.poll(() => page.evaluate(() => [map.getZoom(), map.getCenter().lat.toFixed(2), map.getCenter().lng.toFixed(2)])).toEqual([14, '52.52', '13.41']);
});

test('the restore confirmation keeps the focus, Esc cancels and the focus returns to the menu', async ({ page }) => {
  await openApp(page);
  await importGpx(page);
  await closeDrawer(page);
  await page.click('#poiHideToggleBtn');
  const restore = page.locator('#poiHideMenu [data-action="restore-hidden"]');
  await restore.click();
  const dialog = page.locator('.intro-modal[aria-modal="true"]');
  await expect(dialog).toBeVisible();
  const no = dialog.getByRole('button', { name: 'No' });
  const yes = dialog.getByRole('button', { name: 'Yes' });
  await expect(no).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(yes).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(no).toBeFocused(); // not the page behind it
  await page.keyboard.press('Shift+Tab');
  await expect(yes).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#poiHideMenu')).toBeVisible();
  await expect(restore).toBeFocused();
});
