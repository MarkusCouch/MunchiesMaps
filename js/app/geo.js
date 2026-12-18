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

export function lon2tile(lon, z) { return Math.floor(((lon + 180) / 360) * (2 ** z)); }
export function lat2tile(lat, z) {
  const rad = (lat * Math.PI) / 180;
  return Math.floor((1 - Math.log(Math.tan(rad) + (1 / Math.cos(rad))) / Math.PI) / 2 * (2 ** z));
}

function tileToBBox(x, y, z) {
  const n = 2 ** z;
  const west = (x / n) * 360 - 180;
  const east = ((x + 1) / n) * 360 - 180;
  const north = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const south = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI;
  return [west, south, east, north];
}

function tileCenterLatLng(x, y, z) {
  const [west, south, east, north] = tileToBBox(x, y, z);
  return L.latLng((south + north) / 2, (west + east) / 2);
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
