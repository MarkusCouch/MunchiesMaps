// Fixes found while writing the user guide: English texts, correct help texts, the hide menu and the
// drawer, the save state after favorites / hiding, the category list after a backup import.
import { test, expect } from '@playwright/test';
import { openApp } from './helpers.mjs';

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
