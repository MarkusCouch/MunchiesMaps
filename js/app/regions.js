// Region selection: manual/auto modes, region checklist, viewport and route based selection.
import { CLUSTER_DEBOUNCE_MS } from './config.js';
import { debounce, setEquals } from './util.js';
import { map } from './map.js';
import { appState, filterState, regionManualModeById } from './state.js';
import { bboxIntersects, bboxTouchesOrIntersects, getBoundsBbox } from './geo.js';
import { showMapToast } from './ui.js';
import { debouncedUrlUpdate } from './url-state.js';
import { createCategoryIconElement } from './icons.js';
import { comboKey, manifestData, triggerApplyFilters } from './data.js';

const REGION_UI_GROUPS = {
  al: [
    {
      id: 'al-default',
      label: null,
      regionIds: ['al-north', 'al-center', 'al-south']
    }
  ],
  ro: [
    {
      id: 'ro-transylvania-center',
      label: 'Transsilvanien / Zentrum',
      regionIds: ['ro-ab', 'ro-bn', 'ro-bv', 'ro-cj', 'ro-cv', 'ro-hr', 'ro-hd', 'ro-mm', 'ro-ms', 'ro-sb', 'ro-sj', 'ro-sm']
    },
    {
      id: 'ro-west-banat-crisana',
      label: 'Westen / Banat / Crișana',
      regionIds: ['ro-ar', 'ro-bh', 'ro-cs', 'ro-tm']
    },
    {
      id: 'ro-moldavia',
      label: 'Moldau',
      regionIds: ['ro-bc', 'ro-bt', 'ro-is', 'ro-nt', 'ro-sv', 'ro-vn', 'ro-vs', 'ro-gl']
    },
    {
      id: 'ro-wallachia-south',
      label: 'Walachei / Süden',
      regionIds: ['ro-ag', 'ro-br', 'ro-bz', 'ro-cl', 'ro-db', 'ro-dj', 'ro-gj', 'ro-gr', 'ro-il', 'ro-mh', 'ro-ot', 'ro-ph', 'ro-tr', 'ro-vl']
    },
    {
      id: 'ro-bucharest-ilfov',
      label: 'Bukarest / Ilfov',
      regionIds: ['ro-b', 'ro-if']
    },
    {
      id: 'ro-dobrogea-black-sea',
      label: 'Dobrudscha / Schwarzmeerraum',
      regionIds: ['ro-ct', 'ro-tl']
    }
  ],
  rs: [
    {
      id: 'rs-belgrade',
      label: 'Belgrade',
      regionIds: ['rs-00']
    },
    {
      id: 'rs-vojvodina',
      label: 'Vojvodina',
      regionIds: ['rs-01', 'rs-02', 'rs-03', 'rs-04', 'rs-05', 'rs-06', 'rs-07']
    },
    {
      id: 'rs-west-central-serbia',
      label: 'West & Central Serbia',
      regionIds: ['rs-08', 'rs-09', 'rs-10', 'rs-12', 'rs-13', 'rs-16', 'rs-17', 'rs-19']
    },
    {
      id: 'rs-eastern-serbia',
      label: 'Eastern Serbia',
      regionIds: ['rs-11', 'rs-14', 'rs-15', 'rs-22']
    },
    {
      id: 'rs-southern-serbia',
      label: 'Southern Serbia',
      regionIds: ['rs-18', 'rs-20', 'rs-21', 'rs-23', 'rs-24']
    }
  ],
  tr: [
    {
      id: 'tr-marmara',
      label: 'Marmara',
      regionIds: ['tr-10', 'tr-16', 'tr-17', 'tr-22', 'tr-34', 'tr-39', 'tr-41', 'tr-54', 'tr-59', 'tr-77']
    },
    {
      id: 'tr-aegean',
      label: 'Ägäis',
      regionIds: ['tr-03', 'tr-09', 'tr-20', 'tr-35', 'tr-43', 'tr-45', 'tr-48', 'tr-64']
    },
    {
      id: 'tr-mediterranean',
      label: 'Mittelmeer',
      regionIds: ['tr-07', 'tr-15', 'tr-27', 'tr-31', 'tr-32', 'tr-33', 'tr-46', 'tr-79', 'tr-80']
    },
    {
      id: 'tr-central-anatolia',
      label: 'Zentralanatolien',
      regionIds: ['tr-06', 'tr-18', 'tr-26', 'tr-38', 'tr-40', 'tr-42', 'tr-50', 'tr-51', 'tr-58', 'tr-66', 'tr-68', 'tr-70', 'tr-71']
    },
    {
      id: 'tr-black-sea',
      label: 'Schwarzmeerregion',
      regionIds: ['tr-05', 'tr-08', 'tr-14', 'tr-19', 'tr-28', 'tr-29', 'tr-37', 'tr-53', 'tr-55', 'tr-57', 'tr-60', 'tr-61', 'tr-67', 'tr-69', 'tr-74', 'tr-78', 'tr-81']
    },
    {
      id: 'tr-eastern-anatolia',
      label: 'Ostanatolien',
      regionIds: ['tr-04', 'tr-12', 'tr-13', 'tr-23', 'tr-24', 'tr-25', 'tr-30', 'tr-36', 'tr-44', 'tr-49', 'tr-62', 'tr-65', 'tr-75', 'tr-76']
    },
    {
      id: 'tr-southeastern-anatolia',
      label: 'Südostanatolien',
      regionIds: ['tr-01', 'tr-02', 'tr-21', 'tr-47', 'tr-56', 'tr-63', 'tr-72', 'tr-73']
    }
  ]
};
export let autoActiveRegionIds = new Set();
export function setAutoActiveRegionIds(value) { autoActiveRegionIds = value; }
const regionGeometryCache = new Map();
let expandedCountries = new Set();

export function normalizeTextToken(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-');
}

export function normalizeCountryCode(value) {
  const key = normalizeTextToken(value);
  if (!key) return '';
  if (['ro', 'rou', 'romania'].includes(key)) return 'ro';
  return key;
}

export function normalizeRegionId(value) {
  return normalizeTextToken(value)
    .replace(/[^\w-]/g, '')
    .replace(/_+/g, '-');
}

export function isRomaniaRegion(region) {
  const normalizedCountry = normalizeCountryCode(region?.country);
  const normalizedCountryLabel = normalizeCountryCode(region?.country_label);
  const normalizedId = normalizeRegionId(region?.id || region?.region);
  return normalizedCountry === 'ro'
    || normalizedCountryLabel === 'ro'
    || normalizedId.startsWith('ro-');
}

function groupRegionsByCountry(items) {
  const groups = new Map();
  items.forEach((region) => {
    const rawCountry = region?.country || region?.country_label || 'unknown';
    const countryCode = normalizeCountryCode(rawCountry) || 'unknown';
    const countryLabel = (region?.country_label || region?.country || 'Unknown').toString();
    if (!groups.has(countryCode)) {
      groups.set(countryCode, { countryCode, countryLabel, regions: [] });
    }
    groups.get(countryCode).regions.push(region);
  });

  return Array.from(groups.values())
    .sort((a, b) => a.countryLabel.localeCompare(b.countryLabel, undefined, { sensitivity: 'base' }))
    .map((group) => ({
      ...group,
      regions: group.regions.sort((a, b) => {
        const labelA = (a?.label || a?.id || '').toString();
        const labelB = (b?.label || b?.id || '').toString();
        return labelA.localeCompare(labelB, undefined, { sensitivity: 'base' });
      })
    }));
}

function getRegionUiGroupsForCountry(countryCode) {
  const key = normalizeCountryCode(countryCode);
  return Array.isArray(REGION_UI_GROUPS[key]) ? REGION_UI_GROUPS[key] : null;
}

function buildRegionUiBuckets(group) {
  const uiGroups = getRegionUiGroupsForCountry(group?.countryCode);
  if (!uiGroups?.length) {
    return [{ id: `${group.countryCode}-default`, label: null, regions: group.regions }];
  }

  const byId = new Map(group.regions.map((region) => [normalizeRegionId(region?.id || region?.region), region]));
  const assigned = new Set();
  const buckets = uiGroups.map((uiGroup) => {
    const regions = uiGroup.regionIds
      .map((regionId) => byId.get(normalizeRegionId(regionId)))
      .filter(Boolean);
    regions.forEach((region) => assigned.add(normalizeRegionId(region?.id || region?.region)));
    return {
      id: uiGroup.id,
      label: uiGroup.label,
      regions
    };
  }).filter((bucket) => bucket.regions.length > 0);

  const unassigned = group.regions.filter((region) => !assigned.has(normalizeRegionId(region?.id || region?.region)));
  if (unassigned.length > 0) {
    buckets.push({
      id: `${group.countryCode}-other`,
      label: 'Weitere Regionen',
      regions: unassigned
    });
  }

  if (normalizeCountryCode(group?.countryCode) === 'ro') {
    console.log('[region-ui-buckets][ro]', {
      country: group?.countryCode,
      bucketSummary: buckets.map((bucket) => ({
        id: bucket.id,
        label: bucket.label,
        regions: bucket.regions.map((region) => normalizeRegionId(region?.id || region?.region))
      }))
    });
  }

  return buckets;
}

function isSingleAreaCountryGroup(group) {
  if (!group || !Array.isArray(group.regions) || group.regions.length !== 1) return false;
  const onlyRegion = group.regions[0];
  const normalizedCountry = normalizeCountryCode(group.countryCode);
  const normalizedRegionId = normalizeRegionId(onlyRegion?.id || onlyRegion?.region);
  return Boolean(normalizedCountry && normalizedRegionId && normalizedCountry === normalizedRegionId);
}

function getCurrentSelectedRegions() {
  return filterState.bundeslaender;
}

function renderRegionChecklist(containerId, items, _selectedSet, setName) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  const groups = groupRegionsByCountry(items);
  const currentSelectedSet = getCurrentSelectedRegions();

  console.log('[region-filter-render]', {
    countries: groups.length,
    regions: items.length
  });

  groups.forEach((group, countryIndex) => {
    const countryWrapper = document.createElement('div');
    countryWrapper.classList.add('country-group');
    const singleAreaCountry = isSingleAreaCountryGroup(group);

    const countryHeader = document.createElement('div');
    countryHeader.classList.add('country-header');

    const countryToggleBtn = document.createElement('button');
    countryToggleBtn.type = 'button';
    countryToggleBtn.classList.add('country-header-toggle');
    countryToggleBtn.setAttribute('aria-expanded', expandedCountries.has(group.countryCode) ? 'true' : 'false');

    const countryCb = document.createElement('input');
    countryCb.type = 'checkbox';
    countryCb.id = `${setName}-country-${countryIndex}`;

    const selectedCount = group.regions.filter((region) => currentSelectedSet.has(region.id)).length;
    countryCb.checked = selectedCount === group.regions.length && group.regions.length > 0;
    countryCb.indeterminate = selectedCount > 0 && selectedCount < group.regions.length;

    countryCb.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    countryCb.addEventListener('change', (e) => {
      e.stopPropagation();
      const shouldSelect = e.target.checked;
      group.regions.forEach((region) => {
        const nextMode = computeManualModeFromCheckbox(region.id, shouldSelect);
        setManualRegionMode(region.id, nextMode);
      });
      const changed = refreshEffectiveRegionState({ triggerFilters: false, rerenderChecklist: false, updateUrl: false });
      const activeRegionCount = group.regions.filter((region) => filterState.bundeslaender.has(region.id)).length;
      console.log('[region-filter-country-toggle]', {
        country: group.countryCode,
        activeRegions: activeRegionCount
      });
      renderRegionChecklist(containerId, items, filterState.bundeslaender, setName);
      if (changed) {
        triggerApplyFilters();
        if (typeof debouncedUrlUpdate === 'function') debouncedUrlUpdate();
      }
    });

    const toggleCountry = () => {
      const isOpen = expandedCountries.has(group.countryCode);
      expandedCountries = isOpen ? new Set() : new Set([group.countryCode]);
      renderRegionChecklist(containerId, items, filterState.bundeslaender, setName);
    };

    if (!singleAreaCountry) {
      countryToggleBtn.addEventListener('click', toggleCountry);
    } else {
      countryToggleBtn.disabled = true;
      countryToggleBtn.setAttribute('aria-expanded', 'false');
    }

    const countryText = document.createElement('span');
    countryText.textContent = group.countryLabel;
    countryToggleBtn.appendChild(countryText);
    if (!singleAreaCountry) {
      const chevron = document.createElement('span');
      chevron.classList.add('chevron');
      chevron.setAttribute('aria-hidden', 'true');
      chevron.innerHTML = '<i class="fa-solid fa-chevron-right"></i>';
      countryToggleBtn.appendChild(chevron);
    }
    countryHeader.appendChild(countryCb);
    countryHeader.appendChild(countryToggleBtn);

    const regionsWrapper = document.createElement('div');
    regionsWrapper.classList.add('country-regions');
    const isExpanded = expandedCountries.has(group.countryCode);
    regionsWrapper.hidden = singleAreaCountry ? true : !isExpanded;
    if (!singleAreaCountry) {
      countryToggleBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
    }

    console.log('[region-filter-country]', {
      country: group.countryLabel,
      regions: group.regions.length
    });
    if (normalizeCountryCode(group.countryCode) === 'ro') {
      console.log('[region-filter-country][ro]', {
        country: group.countryCode,
        countryLabel: group.countryLabel,
        regionIds: group.regions.map((region) => normalizeRegionId(region?.id || region?.region))
      });
    }

    if (!singleAreaCountry) {
      const uiBuckets = buildRegionUiBuckets(group);
      let regionIndex = 0;
      uiBuckets.forEach((bucket) => {
        const bucketWrapper = document.createElement('div');
        bucketWrapper.classList.add('region-ui-group');
        if (bucket.label) {
          const bucketTitle = document.createElement('div');
          bucketTitle.classList.add('region-ui-group-title');
          bucketTitle.textContent = bucket.label;
          bucketWrapper.appendChild(bucketTitle);
        }

        const bucketItems = document.createElement('div');
        bucketItems.classList.add('region-ui-group-items');

        bucket.regions.forEach((region) => {
          const row = document.createElement('label');
          row.classList.add('checkrow');
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.value = region.id;
          cb.checked = currentSelectedSet.has(region.id);
          cb.id = `${setName}-region-${countryIndex}-${regionIndex}`;
          regionIndex += 1;
          cb.addEventListener('change', (e) => {
            const nextMode = computeManualModeFromCheckbox(region.id, e.target.checked);
            setManualRegionMode(region.id, nextMode);
            const changed = refreshEffectiveRegionState({ triggerFilters: false, rerenderChecklist: false, updateUrl: false });
            renderRegionChecklist(containerId, items, filterState.bundeslaender, setName);
            if (changed) {
              triggerApplyFilters();
              if (typeof debouncedUrlUpdate === 'function') debouncedUrlUpdate();
            }
          });

          const text = document.createElement('span');
          text.textContent = region.label || region.id;
          const mode = getRegionSelectionMode(region.id);
          row.dataset.regionMode = mode;
          if (mode === 'forcedOn') {
            row.title = 'Manually activated';
          } else if (mode === 'forcedOff') {
            row.title = 'Manually deactivated';
          } else if (autoActiveRegionIds.has(region.id)) {
            row.title = 'Automatically active (viewport)';
          } else {
            row.title = 'Automatically inactive (outside viewport)';
          }
          row.appendChild(cb);
          row.appendChild(text);
          bucketItems.appendChild(row);
        });

        bucketWrapper.appendChild(bucketItems);
        regionsWrapper.appendChild(bucketWrapper);
      });
    }

    countryWrapper.appendChild(countryHeader);
    countryWrapper.appendChild(regionsWrapper);
    container.appendChild(countryWrapper);
  });
}

export function renderChecklist(containerId, items, selectedSet, setName) {
  if (setName === 'bl') {
    renderRegionChecklist(containerId, items, selectedSet, setName);
    return;
  }
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  items.forEach((item, idx) => {
    const row = document.createElement('label');
    row.classList.add('checkrow');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = item.id;
    cb.checked = selectedSet.has(item.id);
    cb.id = `${setName}-${idx}`;
    cb.addEventListener('change', (e) => {
      if (e.target.checked) {
        selectedSet.add(item.id);
      } else {
        selectedSet.delete(item.id);
      }
      triggerApplyFilters();
      if (typeof debouncedUrlUpdate === 'function') {
        debouncedUrlUpdate();
      }
    });
    let dot = null;
    if (setName === 'cat') {
      dot = createCategoryIconElement(item.id, 22, 'cat-icon--list');
    }
    const text = document.createElement('span');
    text.textContent = item.filterLabel || item.label;
    row.appendChild(cb);
    if (dot) { row.appendChild(dot); }
    row.appendChild(text);
    container.appendChild(row);
  });
}

export function selectAll(items, set, containerId, setName) {
  items.forEach(v => set.add(v.id));
  renderChecklist(containerId, items, set, setName);
  triggerApplyFilters();
  if (typeof debouncedUrlUpdate === 'function') {
    debouncedUrlUpdate();
  }
}

export function selectNone(set, containerId, setName, items) {
  set.clear();
  renderChecklist(containerId, items, set, setName);
  triggerApplyFilters();
  if (typeof debouncedUrlUpdate === 'function') {
    debouncedUrlUpdate();
  }
}

export function getVisibleStateIds(mapBounds, selectedStateIds, data) {
  const boundsBox = getBoundsBbox(mapBounds);
  if (!boundsBox) return new Set();
  const visible = new Set();
  const items = Array.isArray(data?.regions) ? data.regions : (Array.isArray(data?.bundeslaender) ? data.bundeslaender : []);
  const byId = new Map(items.map((entry) => [entry.id, entry]));
  selectedStateIds.forEach((stateId) => {
    const entry = byId.get(stateId);
    const bbox = getRegionBBox(entry);
    if (!bbox) return;
    if (bboxIntersects(boundsBox, bbox)) {
      visible.add(stateId);
    }
  });
  return visible;
}

export function getRegionsIntersectingBounds(mapBounds, data) {
  const boundsBox = getBoundsBbox(mapBounds);
  if (!boundsBox) return new Set();
  const visible = new Set();
  const items = Array.isArray(data?.regions) ? data.regions : (Array.isArray(data?.bundeslaender) ? data.bundeslaender : []);
  items.forEach((entry) => {
    const bbox = getRegionBBox(entry);
    if (!bbox) return;
    if (bboxIntersects(boundsBox, bbox)) {
      visible.add(entry.id);
    }
  });
  return visible;
}

export function getEffectiveActiveRegions({
  autoRegionIds = new Set(),
  manualModeById = new Map(),
  allRegionIds = []
} = {}) {
  const effective = new Set();
  allRegionIds.forEach((regionId) => {
    const mode = manualModeById.get(regionId) || 'auto';
    if (mode === 'forcedOff') return;
    if (mode === 'forcedOn' || autoRegionIds.has(regionId)) {
      effective.add(regionId);
    }
  });
  return effective;
}

function getRegionSelectionMode(regionId) {
  return regionManualModeById.get(regionId) || 'auto';
}

export function setManualRegionMode(regionId, nextMode) {
  if (!regionId) return;
  if (nextMode === 'forcedOn' || nextMode === 'forcedOff') {
    regionManualModeById.set(regionId, nextMode);
  } else {
    regionManualModeById.delete(regionId);
  }
}

function computeManualModeFromCheckbox(regionId, shouldBeChecked) {
  const isAutoActive = autoActiveRegionIds.has(regionId);
  if (shouldBeChecked) {
    return isAutoActive ? 'auto' : 'forcedOn';
  }
  return isAutoActive ? 'forcedOff' : 'auto';
}

export function refreshEffectiveRegionState({
  triggerFilters = true,
  rerenderChecklist = true,
  updateUrl = true
} = {}) {
  const allRegionIds = (manifestData.regions || []).map((region) => region.id).filter(Boolean);
  const effective = getEffectiveActiveRegions({
    autoRegionIds: autoActiveRegionIds,
    manualModeById: regionManualModeById,
    allRegionIds
  });
  if (setEquals(effective, filterState.bundeslaender)) return false;
  filterState.bundeslaender = effective;
  if (rerenderChecklist) {
    renderChecklist('blList', manifestData.regions, filterState.bundeslaender, 'bl');
  }
  if (triggerFilters) {
    triggerApplyFilters();
  }
  if (updateUrl && typeof debouncedUrlUpdate === 'function') {
    debouncedUrlUpdate();
  }
  return true;
}

function updateAutoActiveRegionsFromViewport({ triggerFilters = true, rerenderChecklist = true, updateUrl = true } = {}) {
  if (!map || !manifestData?.regions?.length) return false;
  autoActiveRegionIds = getRegionsIntersectingBounds(map.getBounds(), manifestData);
  return refreshEffectiveRegionState({ triggerFilters, rerenderChecklist, updateUrl });
}

function findRegionByLocationBbox(lat, lng, regions) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (!Array.isArray(regions) || !regions.length) return null;
  for (let i = 0; i < regions.length; i += 1) {
    const region = regions[i];
    const bbox = region?.bbox;
    if (!Array.isArray(bbox) || bbox.length !== 4) continue;
    const west = Number(bbox[0]);
    const south = Number(bbox[1]);
    const east = Number(bbox[2]);
    const north = Number(bbox[3]);
    if (![west, south, east, north].every(Number.isFinite)) continue;
    if (lng >= west && lng <= east && lat >= south && lat <= north) {
      return region || null;
    }
  }
  return null;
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

export function autoSelectRegionsByGpxRoute() {
  if (!appState.gpxLayer || !Array.isArray(manifestData?.regions) || !manifestData.regions.length) return false;
  buildRegionGeometryCache(manifestData.regions);

  const matchingRegionIds = new Set();
  manifestData.regions.forEach((region) => {
    const regionGeo = regionGeometryCache.get(region.id) || region;
    if (isGPXIntersectingRegion(appState.gpxLayer, regionGeo)) {
      matchingRegionIds.add(region.id);
    }
  });

  if (!matchingRegionIds.size) return false;

  matchingRegionIds.forEach((regionId) => {
    setManualRegionMode(regionId, 'forcedOn');
  });
  refreshEffectiveRegionState({ triggerFilters: false, rerenderChecklist: true, updateUrl: true });
  showMapToast(`${matchingRegionIds.size} region(s) along the route activated.`);
  return true;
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

export function getRegionsToLoad({
  mapBounds,
  selectedStates,
  manifestData,
  gpxActive = false,
  gpxLayer = null
} = {}) {
  const selected = new Set(selectedStates || []);
  const visibleStates = getVisibleStateIds(mapBounds, selected, manifestData);
  const items = Array.isArray(manifestData?.regions) ? manifestData.regions : (Array.isArray(manifestData?.bundeslaender) ? manifestData.bundeslaender : []);
  const regionsById = new Map(items.map((entry) => [entry.id, entry]));
  console.debug('[regions] selected=%d visible=%d gpxActive=%s', selected.size, visibleStates.size, Boolean(gpxActive && gpxLayer));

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
      console.debug('[regions] gpx no intersections in viewport, fallback visible=%d', visibleStates.size);
      return visibleStates;
    }
    console.debug('[regions] gpx intersections=%d', gpxVisible.size);
    return gpxVisible;
  }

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
  console.debug('[regions] adjacent=%d', adjacentStates.size);
  return new Set([...visibleStates, ...adjacentStates]);
}
export const debouncedAutoRegionUpdate = debounce(() => updateAutoActiveRegionsFromViewport(), CLUSTER_DEBOUNCE_MS);
