// Geometry helpers: bounding boxes, distances, tile coordinates.

export function getBoundsBbox(bounds) {
  if (!bounds) return null;
  return [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
}

export function bboxIntersects(a, b) {
  if (!a || !b) return false;
  return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
}

function expandBBox(bbox, marginDeg = 0.15) {
  if (!Array.isArray(bbox) || bbox.length !== 4) return null;
  const west = Number(bbox[0]);
  const south = Number(bbox[1]);
  const east = Number(bbox[2]);
  const north = Number(bbox[3]);
  const margin = Number(marginDeg);
  if (![west, south, east, north, margin].every(Number.isFinite)) return null;
  return [west - margin, south - margin, east + margin, north + margin];
}

export function bboxTouchesOrIntersects(a, b, marginDeg = 0.15) {
  const bboxA = expandBBox(a, marginDeg);
  const bboxB = expandBBox(b, marginDeg);
  if (!bboxA || !bboxB) return false;
  return bboxIntersects(bboxA, bboxB);
}

/**
 * Bounding box `[minLat, minLng, maxLat, maxLng]` of `[lat, lng]` pairs (route package format).
 * A loop on purpose: `Math.min(...values)` exceeds the call stack for long tracks (100k+ points).
 * @param {number[][]} latlngs
 * @returns {number[]}
 */
export function computeLatLngBBox(latlngs) {
  let minLat = Infinity;
  let minLng = Infinity;
  let maxLat = -Infinity;
  let maxLng = -Infinity;
  for (let i = 0; i < latlngs.length; i += 1) {
    const lat = latlngs[i][0];
    const lng = latlngs[i][1];
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  return [minLat, minLng, maxLat, maxLng];
}

export function lon2tile(lon, z) { return Math.floor(((lon + 180) / 360) * (2 ** z)); }
export function lat2tile(lat, z) {
  const rad = (lat * Math.PI) / 180;
  return Math.floor((1 - Math.log(Math.tan(rad) + (1 / Math.cos(rad))) / Math.PI) / 2 * (2 ** z));
}

export function downsamplePoints(points, maxPoints = 2000) {
  if (!Array.isArray(points) || !points.length) return [];
  const step = Math.max(1, Math.ceil(points.length / maxPoints));
  const sampled = points.filter((_, idx) => idx % step === 0);
  const last = points[points.length - 1];
  if (sampled[sampled.length - 1] !== last) {
    sampled.push(last);
  }
  return sampled;
}

export function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function computeExpandedBBox(points, radiusMeters) {
  if (!points.length) return null;
  let minLat = points[0].lat, maxLat = points[0].lat, minLon = points[0].lon, maxLon = points[0].lon;
  points.forEach(({ lat, lon }) => {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  });
  const latBuffer = radiusMeters / 111320;
  const avgLatRad = ((minLat + maxLat) / 2) * (Math.PI / 180);
  const lonBuffer = radiusMeters / (111320 * Math.max(Math.cos(avgLatRad), 0.0001));
  return {
    minLat: minLat - latBuffer,
    maxLat: maxLat + latBuffer,
    minLon: minLon - lonBuffer,
    maxLon: maxLon + lonBuffer
  };
}

export function isPointInBBox(lat, lon, bbox) {
  if (!bbox) return true;
  return !(lat < bbox.minLat || lat > bbox.maxLat || lon < bbox.minLon || lon > bbox.maxLon);
}

/** True if (lat, lon) lies within `radiusMeters` of one of `points` (`{ lat, lon }`). */
export function isWithinMetersOfAny(lat, lon, points, radiusMeters) {
  for (let i = 0; i < points.length; i += 1) {
    if (haversineMeters(lat, lon, points[i].lat, points[i].lon) <= radiusMeters) return true;
  }
  return false;
}

/**
 * Distance along a track from its first point, in metres, for every point (`{ lat, lon }`).
 * The last value is the route length (the same sum as route.js computeRouteLengthKm).
 * @param {{ lat: number, lon: number }[]} points
 * @returns {Float64Array}
 */
export function cumulativeTrackMeters(points) {
  const along = new Float64Array(points.length);
  for (let i = 1; i < points.length; i += 1) {
    along[i] = along[i - 1] + haversineMeters(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon);
  }
  return along;
}

/** The point at `meters` along the track, interpolated between its two neighbours. */
export function pointAtTrackMeters(points, along, meters) {
  const last = points.length - 1;
  if (last < 0) return null;
  if (meters <= 0) return { lat: points[0].lat, lon: points[0].lon };
  if (meters >= along[last]) return { lat: points[last].lat, lon: points[last].lon };
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (along[mid] <= meters) lo = mid;
    else hi = mid;
  }
  const span = along[hi] - along[lo];
  const t = span > 0 ? (meters - along[lo]) / span : 0;
  return {
    lat: points[lo].lat + (points[hi].lat - points[lo].lat) * t,
    lon: points[lo].lon + (points[hi].lon - points[lo].lon) * t
  };
}

/**
 * Splits the sampled points of a track (downsamplePoints: every n-th point of `points` and the last
 * one) by their distance along the full track: `kept` are those from `fromMeters` to `toMeters`, plus
 * the two cut positions themselves, `trimmed` the ones before and after. Distances come from the full
 * track, so the cuts are exact whatever the sampling.
 * @param {{ lat: number, lon: number }[]} points The full track.
 * @param {Float64Array} along cumulativeTrackMeters(points)
 * @param {{ lat: number, lon: number }[]} sampled In track order, taken from `points`.
 * @param {number} fromMeters
 * @param {number} toMeters
 */
export function splitSampledTrack(points, along, sampled, fromMeters, toMeters) {
  /** @type {{ lat: number, lon: number }[]} */
  const kept = [];
  /** @type {{ lat: number, lon: number }[]} */
  const trimmed = [];
  const length = points.length ? along[points.length - 1] : 0;
  if (fromMeters > 0) kept.push(pointAtTrackMeters(points, along, fromMeters));
  if (toMeters < length) kept.push(pointAtTrackMeters(points, along, toMeters));
  let j = 0;
  for (const point of sampled) {
    // Find the point in the full track: the same object, or the same coordinates.
    let k = j;
    while (k < points.length && points[k] !== point
      && (points[k].lat !== point.lat || points[k].lon !== point.lon)) k += 1;
    if (k >= points.length) {
      // Not part of the track (should not happen): never let it hide a POI.
      kept.push(point);
      continue;
    }
    j = k;
    if (along[k] >= fromMeters && along[k] <= toMeters) kept.push(point);
    else trimmed.push(point);
  }
  return { kept, trimmed };
}
