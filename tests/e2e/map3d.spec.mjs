import { test, expect } from '@playwright/test';
import { openApp, importGpx, closeDrawer } from './helpers.mjs';

test('3D view opens lazily, keeps the URL in sync and closes again', async ({ page }) => {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  // Terrain tiles are external; CSP is still checked before the request is aborted.
  await page.context().route(/elevation-tiles-prod/, (route) => route.abort());
  const { pageErrors } = await openApp(page);

  const button = page.locator('#map3dBtn');
  test.skip(await button.isHidden(), 'No WebGL in this browser: the 3D button is hidden by design.');

  // MapLibre must not be part of the initial page load.
  expect(await page.evaluate(() => typeof window.maplibregl)).toBe('undefined');

  await importGpx(page);
  await closeDrawer(page);

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#map3d canvas.maplibregl-canvas')).toBeVisible();
  await expect(page).toHaveURL(/[?&]3d=1/);
  await expect(page.locator('#rainRadarBtn')).toBeDisabled();

  // POIs are mirrored even though terrain tiles are blocked here.
  await expect.poll(() => page.evaluate(() => window.MunchiesMap3D.getPoiCount())).toBeGreaterThan(10);

  // The Leaflet map follows the 3D camera, so region loading and the share link keep working.
  const zoomBefore = await page.evaluate(() => map.getZoom());
  await page.locator('#map3d .maplibregl-ctrl-zoom-in').click();
  await expect.poll(() => page.evaluate(() => map.getZoom())).toBe(zoomBefore + 1);

  // Box zoom (Shift+drag) moves the camera without an originalEvent; Leaflet and the URL follow too.
  const zoomBeforeBox = await page.evaluate(() => map.getZoom());
  const area = await page.locator('#map3d').boundingBox();
  const cx = area.x + area.width / 2;
  const cy = area.y + area.height / 2;
  await page.keyboard.down('Shift');
  await page.mouse.move(cx - 90, cy - 60);
  await page.mouse.down();
  await page.mouse.move(cx + 90, cy + 60, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect.poll(() => page.evaluate(() => map.getZoom())).toBeGreaterThan(zoomBeforeBox);
  const zoomAfterBox = await page.evaluate(() => map.getZoom());
  await expect(page).toHaveURL(new RegExp(`[?&]z=${zoomAfterBox}(&|$)`));

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#map3d')).toBeHidden();
  await expect(page).not.toHaveURL(/[?&]3d=1/);
  await expect(page.locator('#rainRadarBtn')).toBeEnabled();

  expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('a shared 3D link opens the 3D view directly', async ({ page }) => {
  await page.context().route(/elevation-tiles-prod/, (route) => route.abort());
  await openApp(page, { url: 'index.html?v=2&a=52.52000&o=13.40500&z=13&3d=1&p=45&r=30' });
  const button = page.locator('#map3dBtn');
  test.skip(await button.isHidden(), 'No WebGL in this browser.');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#map3d canvas.maplibregl-canvas')).toBeVisible();
  await expect(page).toHaveURL(/[?&]p=45/);
  await expect(page).toHaveURL(/[?&]r=30/);
});

test('3D markers follow the clustering threshold and the minimum POI zoom, using the 2D icons', async ({ page }) => {
  await page.context().route(/elevation-tiles-prod/, (route) => route.abort());
  await openApp(page);
  const button = page.locator('#map3dBtn');
  test.skip(await button.isHidden(), 'No WebGL in this browser.');
  await importGpx(page);
  await closeDrawer(page);
  await button.click();
  await expect.poll(() => page.evaluate(() => window.MunchiesMap3D.getPoiCount())).toBeGreaterThan(10);

  const setInput = async (selector, value) => {
    await page.evaluate(({ selector, value }) => {
      const input = document.querySelector(selector);
      input.value = String(value);
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, { selector, value });
  };

  // Threshold above the visible count: no clusters, plain 2D-style icons only.
  await setInput('#clusterThresholdInput', 100000);
  await expect.poll(() => page.evaluate(() => window.MunchiesMap3D.getDisplayMode())).toBe('plain');
  await expect.poll(() => page.locator('#map3d .map3d-marker .mm-marker').count()).toBeGreaterThan(0);
  await expect(page.locator('#map3d .map3d-marker .cluster-icon')).toHaveCount(0);

  // Threshold 0: clustering on, with the 2D cluster bubbles.
  await setInput('#clusterThresholdInput', 0);
  await expect.poll(() => page.evaluate(() => window.MunchiesMap3D.getDisplayMode())).toBe('cluster');
  await expect.poll(() => page.locator('#map3d .map3d-marker .cluster-icon').count()).toBeGreaterThan(0);
});

test('3D view hides POIs below the minimum POI zoom like the 2D map', async ({ page }) => {
  await page.context().route(/elevation-tiles-prod/, (route) => route.abort());
  await openApp(page, { url: 'index.html?v=2&a=52.52000&o=13.40500&z=13&3d=1' });
  const button = page.locator('#map3dBtn');
  test.skip(await button.isHidden(), 'No WebGL in this browser.');
  await expect.poll(() => page.evaluate(() => window.MunchiesMap3D.getDisplayMode())).not.toBe('hidden');
  await page.evaluate(() => {
    const input = document.querySelector('#minPoiZoomInput');
    input.value = '15';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(() => page.evaluate(() => window.MunchiesMap3D.getDisplayMode())).toBe('hidden');
  await expect(page.locator('#map3d .map3d-marker')).toHaveCount(0);
});

test('a shared 3D link keeps its view when the manifest arrives late', async ({ page }) => {
  // The 3D view used to open before the app had applied the link's view: it then wrote the fallback
  // view (Berlin, zoom 11) into the URL and the Leaflet map. Potsdam, so the fallback cannot pass.
  await page.context().route(/elevation-tiles-prod|open-meteo\.com|rainviewer\.com/, (route) => route.abort());
  await page.route(/resources\/geojson\/manifest\.json/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  const { pageErrors } = await openApp(page, { url: 'index.html?v=2&a=52.40000&o=13.06000&z=13&3d=1&p=45&r=30' });
  const button = page.locator('#map3dBtn');
  test.skip(await button.isHidden(), 'No WebGL in this browser.');

  // While the link waits for the start view: loading state, and rain mode cannot be switched on
  // (it would remember the fallback view and restore it when the 3D view switches it off).
  await expect(button).toHaveAttribute('aria-busy', 'true');
  await expect(button).toHaveText('…');
  await expect(page.locator('#rainRadarBtn')).toBeDisabled();

  await expect(button).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
  await expect(button).not.toHaveAttribute('aria-busy', /.*/);
  await expect(page.locator('#map3d canvas.maplibregl-canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.MunchiesMap3D.getPoiCount())).not.toBeNull();
  // Give a late camera event the chance to overwrite the view.
  await page.waitForTimeout(1500);
  const mapView = await page.evaluate(() => ({ lat: map.getCenter().lat, lng: map.getCenter().lng, zoom: map.getZoom() }));
  expect(mapView.zoom).toBe(13);
  // Leaflet snaps the centre to whole pixels: a few 1e-5 degrees off the link, never more.
  expect(Math.abs(mapView.lat - 52.4)).toBeLessThan(1e-4);
  expect(Math.abs(mapView.lng - 13.06)).toBeLessThan(1e-4);
  // The URL shows exactly this view, still with the 3D parameters.
  const params = new URL(page.url()).searchParams;
  expect({ a: params.get('a'), o: params.get('o'), z: params.get('z'), '3d': params.get('3d'), p: params.get('p'), r: params.get('r') })
    .toEqual({ a: mapView.lat.toFixed(5), o: mapView.lng.toFixed(5), z: '13', '3d': '1', p: '45', r: '30' });
  expect(pageErrors).toEqual([]);
});

test('3D popups: the favorite star and Hide work as in 2D', async ({ page }) => {
  await page.context().route(/elevation-tiles-prod/, (route) => route.abort());
  const { pageErrors } = await openApp(page);
  const button = page.locator('#map3dBtn');
  test.skip(await button.isHidden(), 'No WebGL in this browser.');
  await importGpx(page);
  await closeDrawer(page);
  await button.click();
  await expect.poll(() => page.evaluate(() => window.MunchiesMap3D.getPoiCount())).toBeGreaterThan(10);
  // Plain markers (no clusters), so single POIs can be clicked.
  await page.evaluate(() => {
    const input = document.querySelector('#clusterThresholdInput');
    input.value = '100000';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const poiMarkers3d = page.locator('#map3d .map3d-marker:has(.mm-marker)');
  await expect.poll(() => poiMarkers3d.count()).toBeGreaterThan(3);

  const popup = page.locator('#map3d .maplibregl-popup');
  await poiMarkers3d.nth(0).dispatchEvent('click');
  await expect(popup).toHaveCount(1);
  const favoriteId = await popup.locator('.popup-favorite-toggle').getAttribute('data-poi-id');
  await popup.locator('.popup-favorite-toggle').click();
  await expect.poll(() => page.evaluate(() => [...poiVisibilityState.favoritePoiIds])).toEqual([favoriteId]);
  await expect(popup.locator('.popup-favorite-toggle')).toHaveClass(/is-active/);
  await expect.poll(() => page.locator('#map3d .map3d-marker.mm-marker--favorite').count()).toBe(1);

  // Hide mode on: the popup offers "Hide", which hides the POI and closes the popup.
  await page.click('#poiHideToggleBtn');
  await expect(page.locator('#poiHideMenu')).toBeVisible();
  const countBefore = await page.evaluate(() => window.MunchiesMap3D.getPoiCount());
  await poiMarkers3d.nth(2).dispatchEvent('click');
  await expect(popup).toHaveCount(1);
  const hideButton = popup.locator('.popup-hide-pill');
  const hiddenId = await hideButton.getAttribute('data-poi-id');
  await hideButton.click();
  await expect(popup).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => [...poiVisibilityState.hiddenPoiIds])).toEqual([hiddenId]);
  await expect.poll(() => page.evaluate(() => window.MunchiesMap3D.getPoiCount())).toBe(countBefore - 1);
  expect(pageErrors).toEqual([]);
});
