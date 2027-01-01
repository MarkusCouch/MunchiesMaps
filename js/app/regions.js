// Regions: the active regions follow the viewport (regions whose bbox intersects the map), and which
// regions to load for the view or a route.
import { CLUSTER_DEBOUNCE_MS } from './config.js';
import { debounce, setEquals } from './util.js';
import { map } from './map.js';
import { filterState } from './state.js';
import { bboxIntersects, bboxTouchesOrIntersects, getBoundsBbox } from './geo.js';
import { comboKey, manifestData, triggerApplyFilters } from './data.js';

export let autoActiveRegionIds = new Set();
export function setAutoActiveRegionIds(value) { autoActiveRegionIds = value; }
const regionGeometryCache = new Map();

export function normalizeTextToken(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-');
}

export function normalizeRegionId(value) {
  return normalizeTextToken(value)
    .replace(/[^\w-]/g, '')
    .replace(/_+/g, '-');
}

// Ids of the manifest regions whose bbox intersects the bounds, in manifest order.
export function getRegionsIntersectingBounds(mapBounds, data) {
  const boundsBox = getBoundsBbox(mapBounds);
  if (!boundsBox) return new Set();
  const visible = new Set();
  const items = Array.isArray(data?.regions) ? data.regions : [];
  items.forEach((entry) => {
    const bbox = getRegionBBox(entry);
    if (!bbox) return;
    if (bboxIntersects(boundsBox, bbox)) {
      visible.add(entry.id);
    }
  });
  return visible;
}

// The active regions are the regions in the viewport. Returns true when they changed.
export function refreshActiveRegions({ triggerFilters = true } = {}) {
  // In manifest order, as before (the order of the loaded data follows it).
  const active = new Set((manifestData.regions || [])
    .map((region) => region.id)
    .filter((regionId) => regionId && autoActiveRegionIds.has(regionId)));
  if (setEquals(active, filterState.bundeslaender)) return false;
  filterState.bundeslaender = active;
  if (triggerFilters) {
    triggerApplyFilters();
  }
  return true;
}

function updateAutoActiveRegionsFromViewport({ triggerFilters = true } = {}) {
  if (!map || !manifestData?.regions?.length) return false;
  autoActiveRegionIds = getRegionsIntersectingBounds(map.getBounds(), manifestData);
  return refreshActiveRegions({ triggerFilters });
}

function getRegionBBox(region) {
  const bbox = region?.bbox;
  if (!Array.isArray(bbox) || bbox.length !== 4) return null;
  const west = Number(bbox[0]);
  const south = Number(bbox[1]);
  const east = Number(bbox[2]);
  const north = Number(bbox[3]);
  if (![west, south, east, north].every(Number.isFinite)) return null;
  return [west, south, east, north];
}

export function buildRegionGeometryCache(regions) {
  if (!Array.isArray(regions)) return;
  regions.forEach((region) => {
    if (!region?.id || regionGeometryCache.has(region.id)) return;
    regionGeometryCache.set(region.id, {
      id: region.id,
      name: region.label || region.id,
      bbox: getRegionBBox(region),
      geometry: region.geometry || null
    });
  });
}

function isGPXIntersectingRegion(gpxLayer, regionGeoJson) {
  if (!gpxLayer || !regionGeoJson) return false;
  const gpxBounds = gpxLayer.getBounds?.();
  const gpxBbox = getBoundsBbox(gpxBounds);
  const regionBbox = getRegionBBox(regionGeoJson);
  if (!gpxBbox || !regionBbox) return false;
  return bboxIntersects(gpxBbox, regionBbox);
}

/**
 * Ids of the manifest regions (in manifest order) whose bbox, widened by the route radius, contains
 * a point of the sampled track: the regions that POIs near the route can come from, whatever the map
 * view shows (the offline route package loads them all).
 * @param {any} data The manifest (`regions[]` with `bbox`).
 * @param {{ lat: number, lon: number }[]} sampledPoints
 * @param {number} radiusMeters
 */
export function getRegionsAlongRoute(data, sampledPoints, radiusMeters) {
  const found = new Set();
  const points = Array.isArray(sampledPoints) ? sampledPoints : [];
  if (!points.length) return found;
  // Metres per degree of the haversine rule (Earth radius 6371 km); the longitude buffer uses the
  // cosine of the region's latitude farthest from the equator, so it is wide enough at that edge too.
  const METERS_PER_DEGREE = 111195;
  const latBuffer = radiusMeters / METERS_PER_DEGREE;
  const items = Array.isArray(data?.regions) ? data.regions : [];
  items.forEach((entry) => {
    const bbox = getRegionBBox(entry);
    if (!bbox) return;
    const [west, south, east, north] = bbox;
    const maxAbsLatRad = Math.max(Math.abs(south), Math.abs(north)) * (Math.PI / 180);
    const lonBuffer = radiusMeters / (METERS_PER_DEGREE * Math.max(Math.cos(maxAbsLatRad), 0.0001));
    const minLat = south - latBuffer;
    const maxLat = north + latBuffer;
    const minLon = west - lonBuffer;
    const maxLon = east + lonBuffer;
    for (let i = 0; i < points.length; i += 1) {
      const { lat, lon } = points[i];
      if (lat >= minLat && lat <= maxLat && lon >= minLon && lon <= maxLon) {
        found.add(entry.id);
        return;
      }
    }
  });
  return found;
}

export function buildCombosForStates(stateIdsSet, categoryIdsSet) {
  const combos = [];
  stateIdsSet.forEach((regionId) => {
    categoryIdsSet.forEach((categoryId) => {
      combos.push({ key: comboKey(regionId, categoryId), bundeslandId: regionId, categoryId });
    });
  });
  return combos;
}

/**
 * @param {object} [options]
 * @param {L.LatLngBounds | null} [options.mapBounds]
 * @param {Iterable<string>} [options.selectedStates]
 * @param {any} [options.manifestData]
 * @param {boolean} [options.gpxActive]
 * @param {L.Layer | null} [options.gpxLayer]
 */
export function getRegionsToLoad({
  mapBounds,
  selectedStates,
  manifestData,
  gpxActive = false,
  gpxLayer = null
} = {}) {
  const selected = new Set(selectedStates || []);
  // The active regions in the view, in the order of the selection.
  const inView = getRegionsIntersectingBounds(mapBounds, manifestData);
  const visibleStates = new Set([...selected].filter((stateId) => inView.has(stateId)));
  const items = Array.isArray(manifestData?.regions) ? manifestData.regions : [];
  const regionsById = new Map(items.map((entry) => [entry.id, entry]));

  if (gpxActive && gpxLayer) {
    const gpxVisible = new Set();
    visibleStates.forEach((stateId) => {
      const region = regionsById.get(stateId);
      if (!region) return;
      const regionGeo = regionGeometryCache.get(stateId) || region;
      if (isGPXIntersectingRegion(gpxLayer, regionGeo)) {
        gpxVisible.add(stateId);
      }
    });
    if (!gpxVisible.size && visibleStates.size) {
      return visibleStates;
    }
    return gpxVisible;
  }

  // The active regions follow the view only after a debounced moveend, so they can lag behind it:
  // active regions just outside the view, next to a visible one, are loaded too.
  const adjacentStates = new Set();
  const visibleBboxes = [];
  visibleStates.forEach((stateId) => {
    const bbox = getRegionBBox(regionsById.get(stateId));
    if (bbox) visibleBboxes.push(bbox);
  });
  selected.forEach((stateId) => {
    if (visibleStates.has(stateId)) return;
    const bbox = getRegionBBox(regionsById.get(stateId));
    if (!bbox) return;
    if (visibleBboxes.some((visibleBbox) => bboxTouchesOrIntersects(visibleBbox, bbox, 0.15))) {
      adjacentStates.add(stateId);
    }
  });
  return new Set([...visibleStates, ...adjacentStates]);
}
export const debouncedAutoRegionUpdate = debounce(() => updateAutoActiveRegionsFromViewport(), CLUSTER_DEBOUNCE_MS);
