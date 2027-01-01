// Manifest and GeoJSON loading, dataset cache and the filter pipeline (applyFilters).
import {
  APP_VERSION, DATASET_LOAD_CONCURRENCY, DEFAULT_CLUSTER_THRESHOLD, DEFAULT_MIN_POI_ZOOM
} from './config.js';
import { compareTextBase } from './util.js';
import { map } from './map.js';
import { appState, filterState, gpxState } from './state.js';
import { haversineMeters, isPointInBBox } from './geo.js';
import { debouncedUrlUpdate, defaultCategoryIds } from './url-state.js';
import {
  buildCombosForStates, buildRegionGeometryCache, getRegionsAlongRoute, getRegionsIntersectingBounds,
  getRegionsToLoad, normalizeRegionId, normalizeTextToken, refreshActiveRegions, setAutoActiveRegionIds
} from './regions.js';
import { activePoints, renderPois, updateClusteringForViewport } from './poi-layer.js';
import { getPoiStableId } from './poi-visibility.js';
import {
  renderCategoryChecklist, setClusterThreshold, setMinPoiZoom, updateBadgeDependentToggles
} from './controls.js';
import { resetGpxState } from './route.js';

export let categoryLabelMap = {};
export function setCategoryLabelMap(value) { categoryLabelMap = value; }

const MANIFEST_URL = `resources/geojson/manifest.json?v=${APP_VERSION}`;

const datasetCache = new Map();
// Datasets that do not exist (HTTP 404): never requested again.
const missingCache = new Set();
// Datasets whose last request failed otherwise (network, 5xx, the service worker's offline 503): the
// next applyFilters() tries them again, and retryFailedDatasets() starts one when the browser is
// back online.
const failedDatasets = new Set();
export let manifestData = { regions: [], categories: [] };
export function setManifestData(value) { manifestData = value; }

let filterRunId = 0;
let applyFiltersTimer = null;

export function comboKey(bundeslandId, categoryId) {
  return `${bundeslandId}__${categoryId}`;
}

async function runQueue(tasks, limit, runId) {
  if (!Array.isArray(tasks) || !tasks.length) return;
  return new Promise(/** @param {(value?: void) => void} resolve */ (resolve) => {
    let index = 0;
    let active = 0;
    const next = () => {
      if (runId !== filterRunId) {
        resolve();
        return;
      }
      if (index >= tasks.length && active === 0) {
        resolve();
        return;
      }
      while (active < limit && index < tasks.length) {
        const task = tasks[index++];
        active += 1;
        Promise.resolve()
          .then(task)
          .catch((err) => console.error(err))
          .finally(() => {
            active -= 1;
            next();
          });
      }
    };
    next();
  });
}

function isFeatureNearGpx(feature) {
  if (!gpxState.active || !gpxState.sampledPoints.length) return true;
  if (!feature || !feature.geometry || feature.geometry.type !== 'Point') return false;
  const coords = feature.geometry.coordinates || [];
  const lon = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (!isPointInBBox(lat, lon, gpxState.bbox)) return false;

  const radius = gpxState.radiusMeters;
  let minDist = Infinity;
  for (let i = 0; i < gpxState.sampledPoints.length; i++) {
    const pt = gpxState.sampledPoints[i];
    const dist = haversineMeters(lat, lon, pt.lat, pt.lon);
    if (dist < minDist) minDist = dist;
    if (minDist <= radius) break;
  }
  return minDist <= radius;
}

function filteredFeatures(entry) {
  if (!entry || !Array.isArray(entry.originalFeatures)) return [];
  if (!gpxState.active) return entry.originalFeatures;
  if (!gpxState.sampledPoints || !gpxState.sampledPoints.length) return [];
  return entry.originalFeatures.filter((f) => isFeatureNearGpx(f));
}

export function triggerApplyFilters() {
  clearTimeout(applyFiltersTimer);
  applyFiltersTimer = setTimeout(() => applyFilters().catch(err => console.error(err)), 150);
}

/** Runs the filters again if a dataset failed to load; does nothing (no re-render) otherwise. */
export function retryFailedDatasets() {
  if (!failedDatasets.size) return false;
  triggerApplyFilters();
  return true;
}

async function loadGeoJSON(url) {
  const r = await fetch(url);
  if (!r.ok) {
    const err = /** @type {Error & { status?: number }} */ (new Error(`Fetch failed for ${url}: HTTP ${r.status}`));
    err.status = r.status;
    throw err;
  }
  return await r.json();
}

function sortRegions(a, b) {
  const countryA = (a?.country_label || a?.country || '').toString();
  const countryB = (b?.country_label || b?.country || '').toString();
  const byCountry = compareTextBase(countryA, countryB);
  if (byCountry !== 0) return byCountry;
  const labelA = (a?.label || a?.id || '').toString();
  const labelB = (b?.label || b?.id || '').toString();
  return compareTextBase(labelA, labelB);
}

export async function loadManifest() {
  const r = await fetch(MANIFEST_URL);
  if (!r.ok) throw new Error(`Manifest could not be loaded (HTTP ${r.status})`);
  const data = await r.json();
  const rawRegions = Array.isArray(data.regions)
    ? data.regions
    : (Array.isArray(data.bundeslaender) ? data.bundeslaender : []);
  const regions = rawRegions
    .map((region) => {
      const label = region?.label || region?.id || '';
      const countryLabel = region?.country_label || region?.country || '';
      const filterLabel = countryLabel ? `${label} (${countryLabel})` : label;
      return { ...region, filterLabel };
    })
    .sort(sortRegions);
  const categories = Array.isArray(data.categories) ? data.categories : [];
  buildRegionGeometryCache(regions);
  return { regions, categories };
}

function getRegionById(regionId) {
  const regions = Array.isArray(manifestData?.regions) ? manifestData.regions : [];
  return regions.find((region) => region?.id === regionId) || null;
}

function getGeoJsonPath(regionEntry) {
  const explicitPath = String(regionEntry?.path || '').trim().replace(/^\/+|\/+$/g, '');
  if (explicitPath) return explicitPath;

  const normalizedCountry = normalizeTextToken(regionEntry?.country).replace(/[^\w-]/g, '');
  const normalizedRegion = normalizeTextToken(regionEntry?.region).replace(/[^\w-]/g, '');
  if (normalizedCountry && normalizedRegion) {
    return `${normalizedCountry}/${normalizedRegion}`;
  }

  const fallbackId = normalizeRegionId(regionEntry?.id);
  return fallbackId || '';
}

/** Fetches a dataset and keeps its Point features; throws (with `status` for HTTP errors) if it fails. */
async function fetchDatasetEntry(bundeslandId, categoryId) {
  const regionPath = getGeoJsonPath(getRegionById(bundeslandId));
  const url = `resources/geojson/${regionPath}/${categoryId}.geojson?v=${APP_VERSION}`;
  const geojson = await loadGeoJSON(url);
  const features = Array.isArray(geojson.features) ? geojson.features : [];
  const normalized = [];
  features.forEach((f) => {
    if (!f || !f.geometry || f.geometry.type !== 'Point') return;
    const coords = f.geometry.coordinates || [];
    const lon = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    f.properties = f.properties || {};
    f.properties.bundeslandId = bundeslandId;
    f.properties.categoryId = categoryId;
    f.properties.categoryLabel = categoryLabelMap[categoryId];
    normalized.push(f);
  });
  return { status: 'ready', originalFeatures: normalized };
}

async function ensureDataset(bundeslandId, categoryId) {
  const key = comboKey(bundeslandId, categoryId);
  if (datasetCache.has(key)) return datasetCache.get(key);
  if (missingCache.has(key)) return null;

  try {
    const entry = await fetchDatasetEntry(bundeslandId, categoryId);
    datasetCache.set(key, entry);
    failedDatasets.delete(key);
    return entry;
  } catch (err) {
    if (!missingCache.has(key)) {
      const regionPath = getGeoJsonPath(getRegionById(bundeslandId));
      console.warn(`GeoJSON missing for ${regionPath}/${categoryId} (region ${bundeslandId}):`, err);
      if (err?.status === 404) {
        missingCache.add(key);
        failedDatasets.delete(key);
      } else {
        failedDatasets.add(key);
      }
    }
    return null;
  }
}

async function loadDatasetsForCombos(combos, runId) {
  if (!combos.length) return;
  const tasks = combos.map(({ bundeslandId, categoryId }) => async () => {
    if (runId !== filterRunId) return;
    await ensureDataset(bundeslandId, categoryId);
  });
  await runQueue(tasks, DATASET_LOAD_CONCURRENCY, runId);
}

/** The PoiPoint of a dataset feature, or null without coordinates or a stable id. */
function pointFromFeature(f, datasetKey) {
  const coords = f.geometry?.coordinates || [];
  const lon = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const poiId = getPoiStableId(f, datasetKey);
  if (!poiId) return null;
  return { id: poiId, lat, lng: lon, categoryId: f.properties?.categoryId, propsRef: f.properties };
}

async function buildPointsFromCombos(combos, runId) {
  const points = [];
  for (const { key } of combos) {
    if (runId !== filterRunId) return null;
    const entry = datasetCache.get(key);
    if (!entry || entry.status !== 'ready') continue;
    for (const f of filteredFeatures(entry)) {
      const point = pointFromFeature(f, key);
      if (point) points.push(point);
    }
    if (points.length % 2000 === 0) {
      await new Promise(requestAnimationFrame);
    }
  }
  return points;
}

/**
 * The same test as isFeatureNearGpx (within the route radius of a sampled track point, haversine),
 * with the sampled points in a grid: each feature checks the points of its own and the 8 cells
 * around it instead of all of them. Cells are at least the radius wide (110 km per degree is less
 * than the haversine 111.2 km), so no point within the radius lies further than one cell away.
 * For the many datasets of a long route (collectRoutePois).
 * @returns {(feature: any) => boolean}
 */
function buildNearRouteTest() {
  const radius = gpxState.radiusMeters;
  const points = gpxState.sampledPoints;
  const bbox = gpxState.bbox;
  if (!(radius > 0) || !bbox) return isFeatureNearGpx;
  const maxAbsLat = Math.max(Math.abs(bbox.minLat), Math.abs(bbox.maxLat));
  const latCell = radius / 110000;
  const lonCell = radius / (110000 * Math.max(Math.cos((maxAbsLat * Math.PI) / 180), 0.01));
  const grid = new Map();
  points.forEach((pt) => {
    const key = `${Math.floor(pt.lat / latCell)}:${Math.floor(pt.lon / lonCell)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(pt);
  });
  return (feature) => {
    if (!feature || !feature.geometry || feature.geometry.type !== 'Point') return false;
    const coords = feature.geometry.coordinates || [];
    const lon = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
    if (!isPointInBBox(lat, lon, bbox)) return false;
    const cy = Math.floor(lat / latCell);
    const cx = Math.floor(lon / lonCell);
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const cell = grid.get(`${cy + dy}:${cx + dx}`);
        if (!cell) continue;
        for (let i = 0; i < cell.length; i += 1) {
          if (haversineMeters(lat, lon, cell[i].lat, cell[i].lon) <= radius) return true;
        }
      }
    }
    return false;
  };
}

/** The region a POI comes from: its dataset's region, or the region part of its id. */
export function regionOfPoint(point) {
  if (point?.propsRef?.bundeslandId) return point.propsRef.bundeslandId;
  const id = String(point?.id ?? '');
  return id.includes('__') ? id.slice(0, id.indexOf('__')) : null;
}

/** Region ids sorted like the manifest (unknown ones keep their order at the end). */
export function regionIdsInManifestOrder(ids) {
  const order = (manifestData.regions || []).map((region) => region.id);
  const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length);
  return [...ids].sort((a, b) => rank(a) - rank(b));
}

/**
 * Every POI near the route for the selected categories, from all regions along the route, not only
 * those in view: the POI list of an offline route package. The map is not changed. Datasets that
 * are not loaded yet are fetched for this and not kept (a long route would fill the memory), a few at
 * a time. The POIs on the map now (activePoints) are always included, so the list is never smaller
 * than before.
 * @param {{ onProgress?: (progress: { done: number, total: number }) => void }} [options]
 * @returns {Promise<{ points: import('./state.js').PoiPoint[], regions: string[], failedRegions: string[] }>}
 *   `regions`: the regions the POIs came from, in manifest order; `failedRegions`: regions with a
 *   dataset that could not be loaded (network, server), so their POIs may be missing.
 */
export async function collectRoutePois({ onProgress = () => {} } = {}) {
  const points = [];
  const seen = new Set();
  const add = (point) => {
    if (!point || point.id == null || seen.has(point.id)) return;
    seen.add(point.id);
    points.push(point);
  };
  (Array.isArray(activePoints) ? activePoints : []).forEach(add);
  const failed = new Set();
  if (gpxState.active && gpxState.sampledPoints?.length) {
    const regions = getRegionsAlongRoute(manifestData, gpxState.sampledPoints, gpxState.radiusMeters);
    const combos = buildCombosForStates(regions, new Set(filterState.kategorien));
    const isNearRoute = buildNearRouteTest();
    // Near-route points per dataset, appended in dataset order afterwards (the same order every time).
    const perCombo = new Array(combos.length);
    let next = 0;
    let done = 0;
    onProgress({ done, total: combos.length });
    const worker = async () => {
      while (next < combos.length) {
        const index = next++;
        const { key, bundeslandId, categoryId } = combos[index];
        let entry = datasetCache.get(key) || null;
        if (!entry && !missingCache.has(key)) {
          try {
            entry = await fetchDatasetEntry(bundeslandId, categoryId);
          } catch (err) {
            // 404: the dataset does not exist. Anything else: its POIs are missing from the package.
            if (err?.status === 404) missingCache.add(key);
            else failed.add(bundeslandId);
            entry = null;
          }
        }
        perCombo[index] = entry
          ? entry.originalFeatures.filter(isNearRoute).map((f) => pointFromFeature(f, key))
          : [];
        done += 1;
        onProgress({ done, total: combos.length });
      }
    };
    await Promise.all(Array.from({ length: Math.min(DATASET_LOAD_CONCURRENCY, combos.length) }, worker));
    perCombo.forEach((list) => list.forEach(add));
  }
  return {
    points,
    regions: regionIdsInManifestOrder(new Set(points.map(regionOfPoint).filter(Boolean))),
    failedRegions: regionIdsInManifestOrder(failed)
  };
}

export async function applyFilters() {
  if (appState.isOfflineMode) {
    renderPois(activePoints || []);
    return;
  }
  const runId = ++filterRunId;
  const selectedStates = new Set(filterState.bundeslaender);
  const selectedCats = new Set(filterState.kategorien);

  if (!selectedStates.size || !selectedCats.size) {
    renderPois([]);
    return;
  }

  let regionsToLoad = getRegionsToLoad({
    mapBounds: map?.getBounds?.() || null,
    selectedStates,
    manifestData,
    gpxActive: gpxState.active || Boolean(appState.gpxLayer),
    gpxLayer: appState.gpxLayer
  });
  if (!regionsToLoad.size) {
    const fallbackState = Array.from(selectedStates)[0];
    if (fallbackState) regionsToLoad = new Set([fallbackState]);
  }

  const combos = buildCombosForStates(regionsToLoad, selectedCats);
  await loadDatasetsForCombos(combos, runId);
  await new Promise(requestAnimationFrame);
  if (runId !== filterRunId) return;
  const points = await buildPointsFromCombos(combos, runId);
  if (runId !== filterRunId || !points) return;
  renderPois(points);
}

export function resetAllFilters() {
  setAutoActiveRegionIds(getRegionsIntersectingBounds(map.getBounds(), manifestData));
  refreshActiveRegions({ triggerFilters: false });
  filterState.kategorien = defaultCategoryIds(manifestData.categories);
  renderCategoryChecklist();
  resetGpxState();
  appState.showBadges = false;
  appState.hideNoBadges = false;
  appState.includeMissingData = false;
  const badgeToggle = /** @type {HTMLInputElement} */ (document.getElementById('toggleBadges'));
  if (badgeToggle) badgeToggle.checked = false;
  const hideToggle = /** @type {HTMLInputElement} */ (document.getElementById('toggleHideNoBadges'));
  const includeToggle = /** @type {HTMLInputElement} */ (document.getElementById('toggleIncludeMissingOH'));
  if (hideToggle) hideToggle.checked = false;
  if (includeToggle) includeToggle.checked = false;
  updateBadgeDependentToggles(false, false);
  setClusterThreshold(DEFAULT_CLUSTER_THRESHOLD);
  setMinPoiZoom(DEFAULT_MIN_POI_ZOOM);
  updateClusteringForViewport();
  triggerApplyFilters();
  debouncedUrlUpdate();
}
