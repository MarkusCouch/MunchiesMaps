// Map, filters, drawer, sharing and overlays (desktop).
import { test, expect } from '@playwright/test';
import {
  BERLIN, openApp, settle, snapshotAll, snapshotPopups, expandSection, collapseSection, openDrawer, closeDrawer,
  domOutline, appState, markersInView, CANVAS_THRESHOLD
} from './harness.mjs';

const view = (lat, lng, z, extra = '') => `index.html?v=2&a=${lat}&o=${lng}&z=${z}${extra}`;
const BERLIN_Z13 = view('52.52000', '13.40500', 13);
const PLAIN = { storage: { clusterThreshold: '100000' } };

test.describe('start', () => {
  test('boot with geolocation', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(BERLIN);
    const rec = await openApp(page, 'index.html');
    await snapshotAll(page, 'boot-geolocation');
    expect(rec.pageErrors).toEqual([]);
  });

  test('boot without geolocation falls back to the default view', async ({ page }) => {
    const rec = await openApp(page, 'index.html');
    await snapshotAll(page, 'boot-fallback');
    expect(rec.pageErrors).toEqual([]);
  });

  test('intro popup on first visit', async ({ page }) => {
    const rec = await openApp(page, BERLIN_Z13, { hideIntro: false });
    await snapshotAll(page, 'intro');
    await page.locator('.intro-modal button', { hasText: 'Close' }).click();
    await settle(page, rec);
    expect(await appState(page)).toMatchSnapshot('intro-closed.state.json');
  });

  test('consent banner on first visit', async ({ page }) => {
    const rec = await openApp(page, BERLIN_Z13, { consent: null });
    await snapshotAll(page, 'consent-banner');
    await page.click('[data-consent="denied"]');
    await settle(page, rec);
    expect(await appState(page)).toMatchSnapshot('consent-declined.state.json');
    await openDrawer(page, rec);
    await page.click('#privacySettingsBtn');
    await settle(page, rec);
    await snapshotAll(page, 'privacy-settings');
  });
});

test.describe('POI display', () => {
  test('shared view, default filters (clusters)', async ({ page }) => {
    const rec = await openApp(page, BERLIN_Z13);
    await snapshotAll(page, 'shared-berlin-z13');
    expect(rec.pageErrors).toEqual([]);
  });

  test('zoomed out view (z11)', async ({ page }) => {
    await openApp(page, view('52.52000', '13.40500', 11));
    await snapshotAll(page, 'berlin-z11');
  });

  test('plain markers and popups of every marker type', async ({ page }) => {
    const rec = await openApp(page, view('52.51000', '13.40000', 15), PLAIN);
    await snapshotAll(page, 'plain-berlin-z15');
    await snapshotPopups(page, rec, 'plain-berlin-z15', { limit: 10 });
  });

  test('dark theme with night badges, hide-no-badge and missing hours', async ({ page }) => {
    const rec = await openApp(page, view('48.13700', '11.57500', 15, '&t=d&b=1&h=1&m=1'), PLAIN);
    await snapshotAll(page, 'munich-dark-badges');
    await snapshotPopups(page, rec, 'munich-dark-badges', { limit: 6 });
  });

  test('badges on, all POIs', async ({ page }) => {
    await openApp(page, view('48.13700', '11.57500', 15, '&b=1'), PLAIN);
    await snapshotAll(page, 'munich-badges');
  });

  test('category subset', async ({ page }) => {
    await openApp(page, view('50.08000', '14.42000', 14, '&c=fu,dw,tp'), PLAIN);
    await snapshotAll(page, 'prague-categories');
  });

  test('min POI zoom above the shared zoom ignores the shared view', async ({ page }) => {
    await openApp(page, view('52.52000', '13.40500', 10, '&pz=12'));
    await snapshotAll(page, 'min-poi-zoom');
  });

  test('legacy URL parameters are understood and normalized', async ({ page }) => {
    await openApp(page, 'index.html?lat=52.52&lng=13.405&zoom=14&theme=dark&badges=1&categories=fuel,drinking_water');
    await snapshotAll(page, 'legacy-params');
  });

  test('duplicate country aliases in the region state are merged', async ({ page }) => {
    await openApp(page, view('50.08000', '14.42000', 12, '&s=cz:1o;pl:pa8;czechia:1o;germany:cnc;poland:pa8'));
    await snapshotAll(page, 'region-aliases');
  });

  test('Turkey region state (more than 53 regions)', async ({ page }) => {
    await openApp(page, view('41.01000', '28.97000', 12, '&s=tr:' + (2n ** 80n + 5n).toString(36)));
    await snapshotAll(page, 'region-turkey');
  });
});

// Panning with the arrow keys (Leaflet: 80 px per key press). Deterministic with the paused clock,
// unlike a mouse drag with inertia.
async function panWithKeys(page, rec, keys) {
  await page.locator('#map').focus();
  for (const key of keys) {
    await page.keyboard.press(key);
    await settle(page, rec);
  }
}

test.describe('panning', () => {
  test('pan in cluster mode', async ({ page }) => {
    const rec = await openApp(page, BERLIN_Z13);
    await panWithKeys(page, rec, ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown']);
    await snapshotAll(page, 'pan-berlin-z13-clusters');
    expect(rec.pageErrors).toEqual([]);
  });

  test('pan with an open popup', async ({ page }) => {
    const rec = await openApp(page, view('52.51000', '13.40000', 15), PLAIN);
    const [marker] = await markersInView(page);
    await page.mouse.click(marker.x, marker.y);
    await settle(page, rec);
    await expect(page.locator('.leaflet-popup')).toHaveCount(1);
    await panWithKeys(page, rec, ['ArrowLeft']);
    await snapshotAll(page, 'pan-with-open-popup');
    expect(rec.pageErrors).toEqual([]);
  });
});

test.describe('drawer', () => {
  const SECTIONS = ['catSection', 'badgesBody', 'gpxBody', 'optionsBody', 'blSection', 'clusterBody', 'zoomBody', 'feedbackBody'];

  test('every drawer section', async ({ page }) => {
    const rec = await openApp(page, BERLIN_Z13);
    await openDrawer(page, rec);
    await snapshotAll(page, 'drawer-open');
    for (const target of SECTIONS) {
      await expandSection(page, rec, target);
      const header = page.locator(`.accordion-header[data-target="${target}"]`);
      await header.scrollIntoViewIfNeeded();
      await settle(page, rec);
      await expect(page.locator('#layerDrawer')).toHaveScreenshot(`drawer-${target}.png`);
      expect(await domOutline(page, '#layerDrawer')).toMatchSnapshot(`drawer-${target}.dom.txt`);
      // Nested sections (region, cluster, zoom) live inside "optionsBody": keep that one open.
      if (target !== 'optionsBody') await collapseSection(page, rec, target);
    }
    await collapseSection(page, rec, 'optionsBody');
    await closeDrawer(page, rec);
    expect(await appState(page)).toMatchSnapshot('drawer-closed.state.json');
  });

  test('country group expanded, region switched off and kept after reload', async ({ page }) => {
    const rec = await openApp(page, view('52.52000', '13.40500', 14));
    await expandSection(page, rec, 'blSection');
    const group = page.locator('#blList .country-group', { has: page.locator('input[value="de-be"]') });
    await group.locator('.country-header-toggle').click();
    await settle(page, rec);
    await group.locator('input[value="de-be"]').scrollIntoViewIfNeeded();
    await expect(page.locator('#layerDrawer')).toHaveScreenshot('region-germany-expanded.png');
    await group.locator('input[value="de-be"]').click();
    await settle(page, rec);
    await snapshotAll(page, 'region-berlin-off');
    await page.reload();
    await settle(page, rec);
    await snapshotAll(page, 'region-berlin-off-reload', { screenshot: false });
  });

  test('categories: none, one, all', async ({ page }) => {
    const rec = await openApp(page, BERLIN_Z13, PLAIN);
    await expandSection(page, rec, 'catSection');
    await page.click('#catSelectNone');
    await settle(page, rec);
    expect(await appState(page)).toMatchSnapshot('categories-none.state.json');
    await page.locator('#catList input[type="checkbox"]').nth(2).click();
    await settle(page, rec);
    await snapshotAll(page, 'categories-one');
    await page.click('#catSelectAll');
    await settle(page, rec);
    expect(await appState(page)).toMatchSnapshot('categories-all.state.json');
  });

  test('badge toggles, dark mode, cluster threshold, min POI zoom and reset', async ({ page }) => {
    const rec = await openApp(page, view('48.13700', '11.57500', 14));
    await expandSection(page, rec, 'badgesBody');
    await page.click('#toggleBadges');
    await settle(page, rec);
    await page.click('#toggleHideNoBadges');
    await settle(page, rec);
    await page.click('#toggleIncludeMissingOH');
    await settle(page, rec);
    await snapshotAll(page, 'settings-badges');
    await page.click('label[for="darkModeToggle"]');
    await settle(page, rec);
    await expandSection(page, rec, 'clusterBody');
    await page.fill('#clusterThresholdInput', '20');
    await page.press('#clusterThresholdInput', 'Enter');
    await settle(page, rec);
    await expandSection(page, rec, 'zoomBody');
    await page.fill('#minPoiZoomInput', '12');
    await page.press('#minPoiZoomInput', 'Enter');
    await settle(page, rec);
    await snapshotAll(page, 'settings-changed');
    await page.locator('#resetAllBtn').scrollIntoViewIfNeeded();
    await page.click('#resetAllBtn');
    await settle(page, rec);
    await snapshotAll(page, 'settings-reset');
  });

  test('feedback form', async ({ page }) => {
    const rec = await openApp(page, BERLIN_Z13);
    await expandSection(page, rec, 'feedbackBody');
    await page.fill('#quickFeedbackMessage', 'Regression test message');
    await page.click('#quickFeedbackSend');
    await settle(page, rec);
    await expect(page.locator('#layerDrawer')).toHaveScreenshot('feedback-sent.png');
    expect(await domOutline(page, '#feedbackBody')).toMatchSnapshot('feedback-sent.dom.txt');
    expect(await appState(page)).toMatchSnapshot('feedback-sent.state.json');
  });
});

test.describe('controls', () => {
  test('share popover, copy link and GPX export without route', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const rec = await openApp(page, view('52.52000', '13.40500', 14, '&t=d&b=1&c=fu,ff'));
    await page.click('#shareMainBtn');
    await settle(page, rec);
    await snapshotAll(page, 'share-popover');
    await page.click('#shareLinkAction');
    await settle(page, rec);
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip.replace(/http:\/\/localhost:\d+/, '<origin>') + '\n').toMatchSnapshot('share-link.txt');
    await snapshotAll(page, 'share-copied', { dom: false });
    await page.click('#exportGpxAction');
    await settle(page, rec);
    await snapshotAll(page, 'share-gpx-without-route', { dom: false });
  });

  test('locate button', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(BERLIN);
    const rec = await openApp(page, view('48.13700', '11.57500', 13));
    await page.click('#locateButton');
    await settle(page, rec);
    await snapshotAll(page, 'locate');
  });

  test('rain mode on and off', async ({ page }) => {
    const rec = await openApp(page, view('52.52000', '13.40500', 13));
    await page.click('#rainRadarBtn');
    await settle(page, rec);
    await snapshotAll(page, 'rain-on', { threshold: CANVAS_THRESHOLD });
    await page.click('#rainRadarBtn');
    await settle(page, rec);
    await snapshotAll(page, 'rain-off');
  });

  test('3D view state (no screenshot: WebGL output is not pixel-stable)', async ({ page }) => {
    const rec = await openApp(page, view('52.52000', '13.40500', 14));
    const button = page.locator('#map3dBtn');
    test.skip(await button.isHidden(), 'No WebGL in this browser.');
    await button.click();
    await expect(page.locator('#map3d canvas.maplibregl-canvas')).toBeVisible();
    await settle(page, rec, { quietMs: 1500 });
    const markerCount = await page.locator('#map3d .maplibregl-marker').count();
    expect(`${markerCount}\n`).toMatchSnapshot('map3d-markers.txt');
    expect(await appState(page)).toMatchSnapshot('map3d-on.state.json');
    await button.click();
    await settle(page, rec);
    await snapshotAll(page, 'map3d-off');
  });
});

test.describe('static pages', () => {
  for (const [name, url] of [
    ['seo-overview', 'map/'],
    ['seo-country', 'map/drinking-water/slovenia/'],
    ['imprint', 'legal/imprint.html'],
    ['privacy', 'legal/privacy.html']
  ]) {
    test(name, async ({ page }) => {
      await page.route(/googletagmanager\.com|google-analytics\.com/, (route) => route.abort());
      await page.goto(url);
      await page.evaluate(() => document.fonts.ready);
      expect(await domOutline(page)).toMatchSnapshot(`${name}.dom.txt`);
      await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
    });
  }
});

