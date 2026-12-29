// Loading of the GeoJSON datasets: a failed request must not hide an area until the next reload.
import { test, expect } from '@playwright/test';
import { openApp, openDrawerSection, poiMarkers } from './helpers.mjs';

// Berlin, drinking water only: one dataset in view (de-be), with POIs around the centre.
const URL = 'index.html?v=2&a=52.52000&o=13.40500&z=13&c=dw';
const DATASET = /resources\/geojson\/germany\/de-be\/drinking_water\.geojson/;

/** Answers the first request with `fail`, all later ones normally. Returns the request counter. */
async function failFirstRequest(page, fail) {
  const counter = { requests: 0 };
  await page.route(DATASET, async (route) => {
    counter.requests += 1;
    if (counter.requests === 1) await fail(route);
    else await route.continue();
  });
  return counter;
}

/** Runs the filters again: one more category (its dataset is loaded), then back to the old ones. */
async function rerunFilters(page) {
  await openDrawerSection(page, 'catSection');
  const other = page.locator('#catList input[value="fast_food"]');
  const otherLoaded = page.waitForResponse(/resources\/geojson\/germany\/de-be\/fast_food\.geojson/);
  await other.check();
  await otherLoaded;
  await other.uncheck();
}

test('a dataset that failed with HTTP 500 loads on the next filter run', async ({ page }) => {
  const counter = await failFirstRequest(page, (route) => route.fulfill({ status: 500, body: 'server error' }));
  const { pageErrors } = await openApp(page, { url: URL });
  await expect.poll(() => counter.requests).toBe(1);
  await expect(poiMarkers(page)).toHaveCount(0);

  await rerunFilters(page);
  await expect.poll(() => counter.requests).toBe(2);
  await expect.poll(() => poiMarkers(page).count()).toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
});

test('a dataset whose request was aborted loads when the browser is online again', async ({ page, context }) => {
  const counter = await failFirstRequest(page, (route) => route.abort('internetdisconnected'));
  const { pageErrors } = await openApp(page, { url: URL });
  await expect.poll(() => counter.requests).toBe(1);
  await expect(poiMarkers(page)).toHaveCount(0);

  await context.setOffline(true);
  await context.setOffline(false);
  await expect.poll(() => counter.requests).toBe(2);
  await expect.poll(() => poiMarkers(page).count()).toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
});

test('a dataset that does not exist (HTTP 404) is requested only once', async ({ page }) => {
  let requests = 0;
  await page.route(DATASET, (route) => {
    requests += 1;
    return route.fulfill({ status: 404, body: 'not found' });
  });
  await openApp(page, { url: URL });
  await expect.poll(() => requests).toBe(1);
  await rerunFilters(page);
  expect(requests).toBe(1);
});

test('coming back online without a failed dataset changes nothing on the map', async ({ page, context }) => {
  const { pageErrors } = await openApp(page, { url: URL });
  await expect.poll(() => poiMarkers(page).count()).toBeGreaterThan(0);
  const popup = page.locator('.leaflet-popup');
  await expect(async () => {
    await poiMarkers(page).first().click({ force: true, timeout: 2_000 });
    await expect(popup).toHaveCount(1, { timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  // A filter run would rebuild the markers and close the popup.
  await context.setOffline(true);
  await context.setOffline(false);
  await page.waitForTimeout(1000);
  await expect(popup).toHaveCount(1);
  expect(pageErrors).toEqual([]);
});
