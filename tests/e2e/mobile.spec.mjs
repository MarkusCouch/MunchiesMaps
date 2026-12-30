import { test, expect } from '@playwright/test';
import { openApp, importGpx, getRouteState, openDrawerSection } from './helpers.mjs';

test('mobile: GPX import zooms to the whole route and shows POIs', async ({ page }) => {
  await openApp(page);
  await importGpx(page);
  const state = await getRouteState(page);
  expect(state.trackOnMap).toBe(true);
  const fits = await page.evaluate(() => map.getBounds().pad(0.05).contains(appState.gpxLayer.getBounds()));
  expect(fits).toBe(true);
  await expect.poll(() => page.locator('.leaflet-marker-icon').count()).toBeGreaterThan(5);
});

test('mobile: loading a saved route zooms to the whole route and shows POIs', async ({ page }) => {
  await openApp(page);
  await importGpx(page);
  await page.selectOption('#offlineMapDetailSelect', 'off');
  await page.click('#gpxSaveBtn');
  await expect.poll(async () => (await getRouteState(page)).routeSource).toBe('offline-route-package');

  await page.reload();
  await expect(page.locator('#map .leaflet-pane').first()).toBeAttached();
  // Start far away from the route to make sure the map really re-fits.
  await page.evaluate(() => map.setView([48.137, 11.575], 8, { animate: false }));
  await openDrawerSection(page, 'gpxBody');
  await page.click('#gpxLoadSavedBtn');
  await expect.poll(async () => (await getRouteState(page)).trackOnMap).toBe(true);
  await expect.poll(() => page.evaluate(() => map.getBounds().pad(0.05).contains(appState.gpxLayer.getBounds()))).toBe(true);
  await expect.poll(() => page.locator('.leaflet-marker-icon').count()).toBeGreaterThan(5);
});

test('mobile: the 3D view is desktop-only, a shared 3D link opens the 2D map', async ({ page }) => {
  await openApp(page, { url: 'index.html?v=2&a=52.52000&o=13.40500&z=13&3d=1' });
  await expect(page.locator('#map3dBtn')).toBeHidden();
  await expect(page.locator('#map3d')).toBeHidden();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => typeof window.maplibregl)).toBe('undefined');
  expect(await page.evaluate(() => window.MunchiesMap3D.isActive())).toBe(false);
});

/** Map buttons (bottom right) that the bounding box `box` covers. */
async function coveredMapButtons(page, box) {
  const buttons = await page.locator('.map-controls-br > button:visible, #shareMainBtn').evaluateAll(
    (els) => els.map((el) => { const r = el.getBoundingClientRect(); return { id: el.id, x: r.x, y: r.y, width: r.width, height: r.height }; })
  );
  expect(buttons.length).toBeGreaterThanOrEqual(5);
  return buttons.filter((b) => box.x < b.x + b.width && b.x < box.x + box.width && box.y < b.y + b.height && b.y < box.y + box.height)
    .map((b) => b.id);
}

test('mobile: "Hide POIs near start/end" — the menu stays top right, the dialog is touch-sized', async ({ page }) => {
  await openApp(page);
  await importGpx(page);
  await page.click('#layerDrawerClose');
  await page.click('#poiHideToggleBtn');
  const menu = page.locator('#poiHideMenu');
  await expect(menu).toBeVisible();
  const menuBox = await menu.boundingBox();
  expect(Math.round(menuBox.y)).toBe(14);
  expect(Math.round(menuBox.x + menuBox.width)).toBe(page.viewportSize().width - 14);
  expect(await coveredMapButtons(page, menuBox)).toEqual([]);
  // The long entry wraps: the widest old button still sets the width of the menu.
  const widths = await menu.evaluate((el) => ({
    menu: el.getBoundingClientRect().width,
    button: el.querySelector('[data-action="favorites-only"]').getBoundingClientRect().width
  }));
  expect(widths.menu).toBeLessThanOrEqual(widths.button + 18);

  await page.click('#poiHideMenu [data-action="route-trim"]');
  const dialog = page.locator('.route-trim-dialog');
  await expect(dialog).toBeVisible();
  for (const selector of ['#poiTrimStartKm', '#poiTrimEndKm', '[data-trim-action="cancel"]', '[data-trim-action="apply"]']) {
    const box = await page.locator(selector).boundingBox();
    expect(box.height, selector).toBeGreaterThanOrEqual(44);
  }
  expect(await page.locator('#poiTrimStartKm').evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px');
  // A decimal comma, applied with the keyboard's "Done" (Enter).
  await page.fill('#poiTrimStartKm', '2,5');
  await page.locator('#poiTrimStartKm').press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#mapToast')).toHaveText(/POIs near start\/end hidden$/);
  expect(await page.evaluate(() => poiVisibilityState.hidePoisStartKm)).toBe(2.5);
  await expect.poll(async () => (await getRouteState(page)).unsavedChanges).toBe(true);
});

test('mobile landscape: the dialog fits, the menu covers no more map buttons than before', async ({ page }) => {
  await page.setViewportSize({ width: 750, height: 342 });
  await openApp(page);
  await importGpx(page);
  await page.click('#layerDrawerClose');
  await page.click('#poiHideToggleBtn');
  const menu = page.locator('#poiHideMenu');
  await expect(menu).toBeVisible();
  // Before the new entry the menu covered the rain, eye and locate buttons here, not share or drawer.
  const covered = await coveredMapButtons(page, await menu.boundingBox());
  expect(covered).not.toContain('shareMainBtn');
  expect(covered).not.toContain('layerDrawerToggle');

  await page.click('#poiHideMenu [data-action="route-trim"]');
  const dialog = page.locator('.route-trim-dialog');
  await page.fill('#poiTrimStartKm', '5');
  await page.fill('#poiTrimEndKm', '5');
  await page.locator('#poiTrimEndKm').press('Enter'); // with the hint, the dialog is at its tallest
  await expect(page.locator('#poiTrimHint')).toBeInViewport();
  const box = await dialog.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(342);
  await expect(dialog.locator('[data-trim-action="apply"]')).toBeInViewport();
  await dialog.locator('[data-trim-action="cancel"]').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#poiHideMenu [data-action="route-trim"]')).toBeFocused();
});
