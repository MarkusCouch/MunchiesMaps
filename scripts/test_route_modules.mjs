import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const RouteState = require('../js/route-state.js');
const Gpx = require('../js/gpx-utils.js');

// --- POI ids -------------------------------------------------------------
assert.equal(
  RouteState.getPoiStableId({ properties: { osm_type: 'way', id: 1065858668, categoryId: 'shelters' } }, 'de-bb__shelters'),
  'de-bb__shelters-shelters-w-1065858668'
);
assert.equal(
  RouteState.getPoiStableId({ properties: { categoryId: 'fuel' }, geometry: { coordinates: [13.4, 52.5] } }, 'de-be__fuel'),
  'de-be__fuel-fuel-u-13.400000-52.500000'
);
assert.equal(RouteState.getPoiStableId({ properties: {} }, ''), null);
assert.equal(RouteState.getPoiStableId({ properties: {}, geometry: { coordinates: ['x', 1] } }, 'k'), null);

// --- id list sanitizing --------------------------------------------------
assert.deepEqual(RouteState.sanitizeIdList(['a', ' a ', 'b', '', null, { x: 1 }, 7, 'x'.repeat(301)]), ['a', 'b', '7']);
assert.deepEqual(RouteState.sanitizeIdList('nope'), []);

// --- backup roundtrip ----------------------------------------------------
const gpx = '<gpx><trk><trkseg><trkpt lat="52.5" lon="13.4"/><trkpt lat="52.6" lon="13.5"/></trkseg></trk></gpx>';
assert.equal(RouteState.createRouteBackup({ gpxRaw: '   ' }), null);
const backup = RouteState.createRouteBackup({
  gpxRaw: gpx,
  radiusMeters: 300,
  hiddenPoiIds: ['h1', 'h1'],
  hiddenPoiSnapshots: [RouteState.buildHiddenPoiSnapshot({ id: 'h1', lat: 1, lng: 2, categoryId: 'fuel', propsRef: { name: 'X' } }), null],
  favoritePoiIds: ['f1'],
  selectedCategories: ['fuel'],
  selectedRegions: ['de-be'],
  activeRouteSource: 'new-gpx-import',
  now: new Date('2026-11-13T10:00:00Z')
});
assert.equal(backup.type, RouteState.BACKUP_TYPE);
assert.equal(backup.createdAt, '2026-11-13T10:00:00.000Z');
assert.deepEqual(backup.hiddenPoiIds, ['h1']);
assert.equal(backup.hiddenPoiSnapshots.length, 1);
assert.equal(backup.hiddenPoiSnapshots[0].name, 'X');

const parsed = RouteState.parseRouteBackup(JSON.stringify(backup));
assert.equal(parsed.ok, true);
assert.equal(parsed.backup.gpxRaw, gpx);
assert.deepEqual(parsed.backup.favoritePoiIds, ['f1']);
assert.deepEqual(parsed.backup.selectedRegions, ['de-be']);
assert.equal(parsed.backup.radiusMeters, 300);

// Older backups without type / selections still load.
const legacy = RouteState.parseRouteBackup({ schemaVersion: 1, gpxRaw: gpx, hiddenPoiIds: ['a'] });
assert.equal(legacy.ok, true);
assert.equal(legacy.backup.selectedCategories, null);
assert.deepEqual(legacy.backup.favoritePoiIds, []);

// "Hide first / last … km": written only when > 0, so a backup with both off is the same as before.
assert.equal('hidePoisStartKm' in backup || 'hidePoisEndKm' in backup, false);
assert.equal(parsed.backup.hidePoisStartKm, 0);
assert.equal(parsed.backup.hidePoisEndKm, 0);
assert.equal(legacy.backup.hidePoisStartKm, 0);
const trimmedBackup = RouteState.createRouteBackup({ gpxRaw: gpx, hidePoisStartKm: 10, hidePoisEndKm: '2.54' });
assert.deepEqual(Object.keys(trimmedBackup).slice(-2), ['hidePoisStartKm', 'hidePoisEndKm']);
assert.equal(trimmedBackup.hidePoisEndKm, 2.5);
const trimmedParsed = RouteState.parseRouteBackup(JSON.stringify(trimmedBackup));
assert.equal(trimmedParsed.backup.hidePoisStartKm, 10);
assert.equal(trimmedParsed.backup.hidePoisEndKm, 2.5);
assert.deepEqual(RouteState.createRouteBackup({ gpxRaw: gpx, hidePoisStartKm: 0, hidePoisEndKm: 15 }).hidePoisEndKm, 15);
assert.equal('hidePoisStartKm' in RouteState.createRouteBackup({ gpxRaw: gpx, hidePoisEndKm: 15 }), false);
for (const bad of [-1, 'abc', null, undefined, true, {}, [], Infinity, NaN, 0.04]) {
  assert.equal(RouteState.sanitizeHidePoisKm(bad), 0, `sanitizeHidePoisKm(${String(bad)})`);
}
assert.equal(RouteState.sanitizeHidePoisKm(' 7.25 '), 7.3);
// Decimal comma: "2,5" is 2.5 km, not 25 (a number field in Chromium dropped the comma).
assert.equal(RouteState.sanitizeHidePoisKm('2,5'), 2.5);
assert.equal(RouteState.sanitizeHidePoisKm('1,25'), 1.3);
assert.equal(RouteState.parseKmText('1,25'), 1.25);
assert.equal(RouteState.parseKmText(' 10 '), 10);
assert.equal(RouteState.parseKmText('2.'), 2);
assert.equal(RouteState.parseKmText('.5'), 0.5);
assert.equal(RouteState.parseKmText('-3'), -3);
for (const garbage of ['', ' ', 'abc', '2,5,1', '1.2.3', '1e3', '0x10', 'Infinity', '-', '.', '2 5', '2km']) {
  assert.equal(RouteState.parseKmText(garbage), null, `parseKmText(${JSON.stringify(garbage)})`);
  assert.equal(RouteState.sanitizeHidePoisKm(garbage), 0);
}
assert.deepEqual(RouteState.hidePoisKmFields(0, 0), {});
assert.deepEqual(RouteState.hidePoisKmFields(1.5, 'x'), { hidePoisStartKm: 1.5 });

// Invalid inputs.
assert.deepEqual(RouteState.parseRouteBackup('{not json'), { ok: false, error: 'invalid-json' });
assert.deepEqual(RouteState.parseRouteBackup('[]'), { ok: false, error: 'invalid-backup' });
assert.deepEqual(RouteState.parseRouteBackup({ schemaVersion: 1, type: 'other', gpxRaw: gpx }), { ok: false, error: 'invalid-backup' });
assert.deepEqual(RouteState.parseRouteBackup({ schemaVersion: 1, gpxRaw: '' }), { ok: false, error: 'missing-route' });
assert.equal(RouteState.parseRouteBackup({ schemaVersion: 1, gpxRaw: gpx, radiusMeters: -5 }).backup.radiusMeters, null);

// --- GPX helpers (DOM-free parts) ---------------------------------------
assert.equal(Gpx.getBaseKmMarkerIntervalForZoom(16), 1);
assert.equal(Gpx.getBaseKmMarkerIntervalForZoom(12), 10);
assert.equal(Gpx.getBaseKmMarkerIntervalForZoom(undefined), 10);
assert.equal(Gpx.getKmMarkerIntervalForZoom(15, 50), 1);
// 600 km visible at zoom 15 would need 600 markers -> next interval within the cap.
assert.equal(Gpx.getKmMarkerIntervalForZoom(15, 600), 5);
assert.equal(Gpx.parseGpxText('<gpx/>', { DOMParser: null }).points.length, 0);
assert.equal(Gpx.buildGpxGeoJson(null), null);

// --- bounding box of a route (js/app/geo.js) -----------------------------
// geo.js imports nothing, so it loads as a module from its text (no "type": "module" needed).
const Geo = await import(`data:text/javascript,${encodeURIComponent(readFileSync(new URL('../js/app/geo.js', import.meta.url), 'utf8'))}`);
// A long recording: Math.min(...lats) threw "Maximum call stack size exceeded" from about 130k points.
const longTrack = Array.from({ length: 200_000 }, (_, i) => [52.4 + (i / 200_000) * 0.25, 13.3 + Math.sin(i / 3000) * 0.05]);
longTrack[123_456] = [52.39, 13.2]; // southernmost and westernmost point
longTrack[7] = [52.7, 13.31]; // northernmost
longTrack[199_999] = [52.6, 13.5]; // easternmost
assert.deepEqual(Geo.computeLatLngBBox(longTrack), [52.39, 13.2, 52.7, 13.5]);
assert.deepEqual(Geo.computeLatLngBBox([[52.5, 13.4]]), [52.5, 13.4, 52.5, 13.4]);
assert.deepEqual(Geo.computeLatLngBBox([[-33.9, 151.2], [-34.1, 150.9]]), [-34.1, 150.9, -33.9, 151.2]);

// --- "Hide first / last … km": distances along the full track (js/app/geo.js) --------------------
{
  // A straight track to the east along the equator: 1 km = 1/111.195 degrees, one point every 50 m.
  const KM = 1 / 111.19492664455873;
  const track = Array.from({ length: 201 }, (_, i) => ({ lat: 0, lon: i * 0.05 * KM })); // 10 km
  const along = Geo.cumulativeTrackMeters(track);
  assert.ok(Math.abs(along[200] - 10_000) < 0.5, `length ${along[200]}`);
  const cut = Geo.pointAtTrackMeters(track, along, 2_525);
  assert.ok(Math.abs(cut.lon - 2.525 * KM) < 1e-9);
  assert.deepEqual(Geo.pointAtTrackMeters(track, along, -5), { lat: 0, lon: 0 });
  assert.deepEqual(Geo.pointAtTrackMeters(track, along, 20_000), { lat: 0, lon: track[200].lon });

  // Sampled like downsamplePoints: every 7th point (350 m apart) and the last one.
  const sampled = Geo.downsamplePoints(track, 29);
  const { kept, trimmed } = Geo.splitSampledTrack(track, along, sampled, 2_000, 10_000 - 1_500);
  // The cuts lie exactly at 2 km and 8.5 km, whatever the sampling.
  assert.ok(Math.abs(kept[0].lon - 2 * KM) < 1e-9 && Math.abs(kept[1].lon - 8.5 * KM) < 1e-9);
  assert.equal(kept.length + trimmed.length, sampled.length + 2);
  assert.ok(trimmed.every((p) => p.lon < 2 * KM || p.lon > 8.5 * KM));
  assert.ok(kept.slice(2).every((p) => p.lon >= 2 * KM && p.lon <= 8.5 * KM));
  // Copies of the sampled points (same coordinates, other objects) are found as well.
  const copies = Geo.splitSampledTrack(track, along, sampled.map((p) => ({ ...p })), 2_000, 8_500);
  assert.equal(copies.trimmed.length, trimmed.length);
  // A point that is not on the track never hides anything.
  assert.equal(Geo.splitSampledTrack(track, along, [{ lat: 5, lon: 5 }], 2_000, 8_500).kept.length, 3);

  // Out and back: the start is passed again at the end, so only the first km is trimmed there.
  const outAndBack = track.concat(track.slice(0, -1).reverse());
  const alongOut = Geo.cumulativeTrackMeters(outAndBack);
  const split = Geo.splitSampledTrack(outAndBack, alongOut, outAndBack, 1_000, alongOut[outAndBack.length - 1]);
  const nearStart = { lat: 0.001, lon: 0.2 * KM }; // ~111 m north of km 0.2
  assert.equal(Geo.isWithinMetersOfAny(nearStart.lat, nearStart.lon, split.trimmed, 300), true);
  assert.equal(Geo.isWithinMetersOfAny(nearStart.lat, nearStart.lon, split.kept, 300), true);
  assert.equal(Geo.isWithinMetersOfAny(nearStart.lat, nearStart.lon, split.kept, 100), false);
}

// --- Offline package: the grid test of collectRoutePois equals isFeatureNearGpx (js/app/data.js) -----
{
  const dataSource = readFileSync(new URL('../js/app/data.js', import.meta.url), 'utf8');
  const extract = (name) => {
    const start = dataSource.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, name);
    let depth = 0;
    for (let i = dataSource.indexOf('{', dataSource.indexOf(')', start)); i < dataSource.length; i += 1) {
      if (dataSource[i] === '{') depth += 1;
      if (dataSource[i] === '}') depth -= 1;
      if (depth === 0) return dataSource.slice(start, i + 1);
    }
    throw new Error(name);
  };
  let seed = 42;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (const [lat0, lon0] of [[52.5, 13.4], [69.6, 18.9], [-33.9, 151.2], [0.5, -78.5]]) {
    for (const radius of [50, 300, 1500, 5000]) {
      const track = [];
      let lat = lat0;
      let lon = lon0;
      for (let i = 0; i < 400; i += 1) {
        lat += (random() - 0.5) * 0.01;
        lon += (random() - 0.5) * 0.02;
        track.push({ lat, lon });
      }
      const sampledPoints = Geo.downsamplePoints(track, 150);
      const gpxState = { active: true, sampledPoints, radiusMeters: radius, bbox: Geo.computeExpandedBBox(sampledPoints, radius) };
      const [isFeatureNearGpx, buildNearRouteTest] = new Function(
        'gpxState', 'isPointInBBox', 'haversineMeters',
        `${extract('isFeatureNearGpx')}; ${extract('buildNearRouteTest')}; return [isFeatureNearGpx, buildNearRouteTest];`
      )(gpxState, Geo.isPointInBBox, Geo.haversineMeters);
      const grid = buildNearRouteTest();
      const { minLat, maxLat, minLon, maxLon } = gpxState.bbox;
      let near = 0;
      for (let i = 0; i < 4000; i += 1) {
        // Points in and around the route's bbox, many of them close to the radius.
        const pt = track[Math.floor(random() * track.length)];
        const f = i % 2
          ? { geometry: { type: 'Point', coordinates: [pt.lon + (random() - 0.5) * radius / 30000, pt.lat + (random() - 0.5) * radius / 60000] } }
          : { geometry: { type: 'Point', coordinates: [minLon + random() * (maxLon - minLon), minLat + random() * (maxLat - minLat)] } };
        const expected = isFeatureNearGpx(f);
        assert.equal(grid(f), expected, `route at ${lat0},${lon0}, radius ${radius}, feature ${f.geometry.coordinates}`);
        if (expected) near += 1;
      }
      assert.ok(near > 100, `enough features near the route (${near})`);
    }
  }
}

console.log('route module tests passed');

// --- Rain radar palette (ported from Rainy) ------------------------------
const Rain = require('../js/rain-radar.js');
assert.equal(Rain.rgbToDbz(0x00, 0xa3, 0xe0, 255), 20);
assert.equal(Rain.rgbToDbz(0x00, 0xa3, 0xe0, 0), null);
assert.equal(Rain.rgbToDbz(1, 2, 3, 255), null);
assert.equal(Rain.radarClassForDbz(5).name, 'very light');
assert.equal(Rain.radarClassForDbz(20).name, 'moderate');
assert.equal(Rain.radarClassForDbz(60).name, 'very heavy');
const px = [0x00, 0xa3, 0xe0, 255, 1, 2, 3, 255];
Rain.recolorPixels(px);
assert.deepEqual(px, [40, 207, 214, 202, 1, 2, 3, 0]);
assert.equal(
  Rain.radarTileUrl('https://tilecache.rainviewer.com', { path: '/v2/radar/x' }, { z: 6, x: 33, y: 21 }),
  'https://tilecache.rainviewer.com/v2/radar/x/256/6/33/21/2/0_0.png'
);
console.log('rain radar palette tests passed');

// --- Rain motion (ported from Rainy's tests) -----------------------------
const Motion = require('../js/rain-motion.js');
{
  const width = 40; const height = 40;
  const first = new Int16Array(width * height).fill(-999);
  const second = new Int16Array(width * height).fill(-999);
  for (let y = 10; y < 17; y += 1) {
    for (let x = 11; x < 19; x += 1) {
      first[y * width + x] = 30 + ((x + y) % 8);
      second[(y + 2) * width + x + 3] = 30 + ((x + y) % 8);
    }
  }
  const shift = Motion.estimateShift(first, second, width, height, 8, 15);
  assert.ok(Math.abs(shift.dx - 3) < 0.55 && Math.abs(shift.dy - 2) < 0.55 && shift.score > 0.95);
}
{
  const position = { lat: 48.137, lng: 11.575 };
  const g = Motion.computeTimelineGeometry(position, 120, 30);
  for (let h = 1; h <= 4; h += 1) assert.ok(Math.abs(Motion.haversineKm(position, g[`point${h}`]) - 30 * h) < 0.2);
  assert.equal(g.distance4, 120);
}
{
  const now = 1_800_000_000;
  const response = (speed = 30, direction = 270, time = now) => ({ hourly: { time: [time], wind_speed_700hPa: [speed], wind_direction_700hPa: [direction] } });
  const wind = await Motion.chooseDisplayMotion({ ok: false, reason: 'not-enough-rain' }, {}, async () => Motion.windMotionFromResponse(response(), now));
  assert.equal(wind.source, 'wind');
  assert.equal(wind.bearing, 90); // wind from west travels east
  const position = { lat: 51.05, lng: 13.74 };
  assert.ok(Motion.computeTimelineGeometry(position, wind.bearing, wind.speedKmh).point4.lng < position.lng);
  const radar = { ok: true, speedKmh: 25, bearing: 120 };
  const mustNotFetch = () => { throw new Error('must not fetch'); };
  assert.equal(await Motion.chooseDisplayMotion(radar, {}, mustNotFetch), radar);
  // Unlike Rainy, an unclear radar pattern also falls back to wind: the arrow should always show.
  const windFallback = await Motion.chooseDisplayMotion({ ok: false, reason: 'inconsistent' }, {}, async () => Motion.windMotionFromResponse(response(), now));
  assert.equal(windFallback.source, 'wind');
  for (const data of [{}, response(null), response(30, null), response(30, 270, now - 7200)]) {
    assert.equal(Motion.windMotionFromResponse(data, now), null);
  }
  assert.deepEqual(Motion.windMotionFromResponse(response(0), now), { ok: false, reason: 'calm' });
  // 700 hPa missing -> 10 m wind.
  const surface = Motion.windMotionFromResponse({ hourly: { time: [now - 3600, now], wind_speed_10m: [5, 12], wind_direction_10m: [0, 180] } }, now);
  assert.equal(surface.source, 'wind-surface');
  assert.equal(surface.speedKmh, 12);
  assert.equal(surface.bearing, 0); // wind from south travels north
  // Picks the hour closest to now.
  const closest = Motion.windMotionFromResponse({ hourly: { time: [now - 3600, now + 600], wind_speed_700hPa: [10, 40], wind_direction_700hPa: [90, 90] } }, now);
  assert.equal(closest.speedKmh, 40);
  assert.equal(await Motion.chooseDisplayMotion({ ok: false, reason: 'not-enough-rain' }, {}, async () => { throw new Error('offline'); }), null);
}
{
  // Full pipeline: a rain blob moving east by 2 px (512 px tiles, zoom 7) per 10 min frame.
  const size = 512;
  const blob = (offset) => {
    const values = new Int16Array(size * size).fill(-999);
    for (let y = 200; y < 300; y += 1) for (let x = 150 + offset; x < 260 + offset; x += 1) values[y * size + x] = 25 + ((x * 7 + y * 3) % 15);
    return { values, width: size, height: size };
  };
  const now = 1_800_000_000;
  const meta = { host: 'h', frames: [{ time: now - 1200, path: '/a' }, { time: now - 600, path: '/b' }, { time: now, path: '/c' }] };
  const fields = { '/a': blob(0), '/b': blob(8), '/c': blob(16) };
  const result = await Motion.computeDisplayMotion({ lat: 52.5, lng: 13.4 }, meta, {
    loadField: async (host, frame) => fields[frame.path],
    loadWind: () => { throw new Error('wind must not be used when radar motion is clear'); }
  });
  assert.equal(result.motion.source, 'radar');
  assert.ok(Math.abs(result.motion.bearing - 90) < 10, `bearing ${result.motion.bearing}`);
  assert.ok(result.motion.speedKmh > 5 && result.motion.speedKmh < 140);
  assert.ok(result.geometry.point4.lng < 13.4);

  // Radar images unavailable -> wind arrow instead of an error.
  const fallback = await Motion.computeDisplayMotion({ lat: 52.5, lng: 13.4 }, meta, {
    loadField: async () => { throw new Error('HTTP 404'); },
    loadWind: async () => ({ ok: true, source: 'wind', speedKmh: 20, bearing: 45 })
  });
  assert.equal(fallback.motion.source, 'wind');
  assert.equal(fallback.radarReason, 'radar-unavailable');
  // Calm air -> no arrow, explicit reason.
  const calm = await Motion.computeDisplayMotion({ lat: 52.5, lng: 13.4 }, meta, {
    loadField: async () => { throw new Error('HTTP 404'); },
    loadWind: async () => ({ ok: false, reason: 'calm' })
  });
  assert.equal(calm.motion, null);
  assert.equal(calm.reason, 'calm');
}
console.log('rain motion tests passed');
