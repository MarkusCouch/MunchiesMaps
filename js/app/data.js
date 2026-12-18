// Manifest and GeoJSON loading, dataset cache and the filter pipeline (applyFilters).
import {
  APP_VERSION, DATASET_LOAD_CONCURRENCY, DEFAULT_CLUSTER_THRESHOLD, DEFAULT_MIN_POI_ZOOM
} from './config.js';
import { map } from './map.js';
import { appState, filterState, gpxState, regionManualModeById } from './state.js';
import { haversineMeters, isPointInBBox } from './geo.js';
import { debouncedUrlUpdate, defaultCategoryIds } from './url-state.js';
import {
  autoActiveRegionIds, buildCombosForStates, buildRegionGeometryCache, getEffectiveActiveRegions,
  getRegionsIntersectingBounds, getRegionsToLoad, getVisibleStateIds, isRomaniaRegion,
  normalizeRegionId, normalizeTextToken, renderChecklist, setAutoActiveRegionIds
} from './regions.js';
import { activePoints, renderPois, updateClusteringForViewport } from './poi-layer.js';
import { getPoiStableId } from './poi-visibility.js';
import { setClusterThreshold, setMinPoiZoom, updateBadgeDependentToggles } from './controls.js';
import { resetGpxState } from './route.js';

export let categoryLabelMap = {};
export function setCategoryLabelMap(value) { categoryLabelMap = value; }

const MANIFEST_URL = `resources/geojson/manifest.json?v=${APP_VERSION}`;

const datasetCache = new Map();
const missingCache = new Set();
export let manifestData = { regions: [], bundeslaender: [], categories: [] };
export function setManifestData(value) { manifestData = value; }

let filterRunId = 0;
let applyFiltersTimer = null;

export function comboKey(bundeslandId, categoryId) {
  return `${bundeslandId}__${categoryId}`;
}

async function runQueue(tasks, limit, runId) {
  if (!Array.isArray(tasks) || !tasks.length) return;
  return new Promise((resolve) => {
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

async function loadGeoJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Fetch failed for ${url}: HTTP ${r.status}`);
  return await r.json();
}

function sortRegions(a, b) {
  const countryA = (a?.country_label || a?.country || '').toString();
  const countryB = (b?.country_label || b?.country || '').toString();
  const byCountry = countryA.localeCompare(countryB, undefined, { sensitivity: 'base' });
  if (byCountry !== 0) return byCountry;
  const labelA = (a?.label || a?.id || '').toString();
  const labelB = (b?.label || b?.id || '').toString();
  return labelA.localeCompare(labelB, undefined, { sensitivity: 'base' });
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
  return { regions, bundeslaender: regions, categories };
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

async function ensureDataset(bundeslandId, categoryId) {
  const key = comboKey(bundeslandId, categoryId);
  if (datasetCache.has(key)) return datasetCache.get(key);
  if (missingCache.has(key)) return null;

  const region = getRegionById(bundeslandId);
  const regionPath = getGeoJsonPath(region);
  const url = `resources/geojson/${regionPath}/${categoryId}.geojson?v=${APP_VERSION}`;

  console.log('[dataset-load]', {
    regionId: bundeslandId,
    country: region?.country || region?.country_label || 'unknown',
    path: regionPath,
    category: categoryId
  });
  if (isRomaniaRegion(region)) {
    console.log('[dataset-load][ro]', {
      regionId: bundeslandId,
      country: region?.country,
      countryLabel: region?.country_label,
      manifestRegion: region?.region,
      manifestPath: region?.path,
      resolvedPath: regionPath,
      category: categoryId
    });
  }

  try {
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
    const entry = { status: 'ready', originalFeatures: normalized };
    datasetCache.set(key, entry);
    return entry;
  } catch (err) {
    if (!missingCache.has(key)) {
      console.warn(`GeoJSON missing for ${regionPath}/${categoryId} (region ${bundeslandId}):`, err);
      if (isRomaniaRegion(region)) {
        console.warn('[dataset-load-failed][ro]', {
          regionId: bundeslandId,
          country: region?.country,
          countryLabel: region?.country_label,
          regionIdNormalized: normalizeRegionId(region?.id || region?.region),
          attemptedPath: regionPath,
          category: categoryId
        });
      }
      missingCache.add(key);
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

async function buildPointsFromCombos(combos, runId) {
  const points = [];
  for (const { key } of combos) {
    if (runId !== filterRunId) return null;
    const entry = datasetCache.get(key);
    if (!entry || entry.status !== 'ready') continue;
    const entryKey = key;
    const feats = filteredFeatures(entry);
    for (const f of feats) {
      const coords = f.geometry?.coordinates || [];
      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        const poiId = getPoiStableId(f, entryKey);
        if (!poiId) continue;
        points.push({ id: poiId, lat, lng: lon, categoryId: f.properties?.categoryId, propsRef: f.properties });
      }
    }
    if (points.length % 2000 === 0) {
      await new Promise(requestAnimationFrame);
    }
  }
  return points;
}

async function buildPointsFromReadySelected(selectedStates, selectedCats, runId) {
  const points = [];
  const stateArray = Array.from(selectedStates || []);
  const catArray = Array.from(selectedCats || []);
  for (const bundeslandId of stateArray) {
    for (const categoryId of catArray) {
      if (runId !== filterRunId) return null;
      const key = comboKey(bundeslandId, categoryId);
      const entry = datasetCache.get(key);
      if (!entry || entry.status !== 'ready') continue;
      const feats = filteredFeatures(entry);
      for (const f of feats) {
        const coords = f.geometry?.coordinates || [];
        const lon = Number(coords[0]);
        const lat = Number(coords[1]);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          const poiId = getPoiStableId(f, key);
          if (!poiId) continue;
          points.push({ id: poiId, lat, lng: lon, categoryId: f.properties?.categoryId, propsRef: f.properties });
        }
      }
    }
    if (points.length % 2000 === 0) {
      await new Promise(requestAnimationFrame);
    }
  }
  return points;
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

  const mapBounds = map?.getBounds?.() || null;
  const visibleStates = getVisibleStateIds(mapBounds, selectedStates, manifestData);
  let regionsToLoad = getRegionsToLoad({
    mapBounds,
    selectedStates,
    manifestData,
    gpxActive: gpxState.active || Boolean(appState.gpxLayer),
    gpxLayer: appState.gpxLayer
  });

  if (!regionsToLoad.size && visibleStates.size) {
    regionsToLoad = visibleStates;
  }
  if (!regionsToLoad.size) {
    const fallbackState = Array.from(selectedStates)[0];
    if (fallbackState) regionsToLoad = new Set([fallbackState]);
  }
  console.log('[filters] visible=%d selected=%d regionsToLoad=%d', visibleStates.size, selectedStates.size, regionsToLoad.size);

  const combos = buildCombosForStates(regionsToLoad, selectedCats);
  await loadDatasetsForCombos(combos, runId);
  await new Promise(requestAnimationFrame);
  if (runId !== filterRunId) return;
  const points = await buildPointsFromCombos(combos, runId);
  if (runId !== filterRunId || !points) return;
  renderPois(points);
}

export function resetAllFilters() {
  regionManualModeById.clear();
  setAutoActiveRegionIds(getRegionsIntersectingBounds(map.getBounds(), manifestData));
  filterState.bundeslaender = getEffectiveActiveRegions({
    autoRegionIds: autoActiveRegionIds,
    manualModeById: regionManualModeById,
    allRegionIds: (manifestData.regions || []).map((b) => b.id)
  });
  filterState.kategorien = defaultCategoryIds(manifestData.categories);
  renderChecklist('blList', manifestData.regions, filterState.bundeslaender, 'bl');
  renderChecklist('catList', manifestData.categories, filterState.kategorien, 'cat');
  resetGpxState();
  appState.showBadges = false;
  appState.hideNoBadges = false;
  appState.includeMissingData = false;
  const badgeToggle = document.getElementById('toggleBadges');
  if (badgeToggle) badgeToggle.checked = false;
  const hideToggle = document.getElementById('toggleHideNoBadges');
  const includeToggle = document.getElementById('toggleIncludeMissingOH');
  if (hideToggle) hideToggle.checked = false;
  if (includeToggle) includeToggle.checked = false;
  updateBadgeDependentToggles(false, false);
  setClusterThreshold(DEFAULT_CLUSTER_THRESHOLD);
  setMinPoiZoom(DEFAULT_MIN_POI_ZOOM);
  updateClusteringForViewport();
  triggerApplyFilters();
  if (typeof debouncedUrlUpdate === 'function') {
    debouncedUrlUpdate();
  }
}
