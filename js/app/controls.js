// Drawer controls: category checklist, cluster threshold, minimum POI zoom, badge toggles.
import {
  CLUSTER_THRESHOLD_KEY, DEFAULT_CLUSTER_THRESHOLD, DEFAULT_MIN_POI_ZOOM, MIN_POI_ZOOM_KEY,
  MIN_POI_ZOOM_MAX, MIN_POI_ZOOM_MIN
} from './config.js';
import { map } from './map.js';
import { appState, filterState, gpxState } from './state.js';
import { debouncedUrlUpdate } from './url-state.js';
import { createCategoryIconElement } from './icons.js';
import { manifestData, triggerApplyFilters } from './data.js';
import { updateClusteringForViewport } from './poi-layer.js';

export const storedClusterThresholdValue = localStorage.getItem(CLUSTER_THRESHOLD_KEY);
export let viewportClusterThreshold = parseClusterThreshold(storedClusterThresholdValue);
export let minPoiZoom = parseMinPoiZoom(localStorage.getItem(MIN_POI_ZOOM_KEY));
export function setMinPoiZoomValue(value) { minPoiZoom = value; }

function parseClusterThreshold(value) {
  if (value == null) return DEFAULT_CLUSTER_THRESHOLD;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return DEFAULT_CLUSTER_THRESHOLD;
  return Math.max(0, Math.floor(numeric));
}

export function clampMinPoiZoom(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_MIN_POI_ZOOM;
  return Math.min(MIN_POI_ZOOM_MAX, Math.max(MIN_POI_ZOOM_MIN, Math.floor(numeric)));
}

export function parseMinPoiZoom(value) {
  if (value == null) return DEFAULT_MIN_POI_ZOOM;
  return clampMinPoiZoom(value);
}

function clampClusterThreshold(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return Math.max(0, Math.floor(numeric));
}

export function setClusterThreshold(value, { source = 'system' } = {}) {
  const clamped = clampClusterThreshold(value);
  viewportClusterThreshold = clamped;
  if (source === 'manual') {
    appState.clusterThresholdManual = true;
    appState.clusterThresholdAutoDirty = false;
  } else if (source === 'auto') {
    appState.clusterThresholdManual = false;
    appState.clusterThresholdAutoDirty = false;
  }
  syncClusterThresholdInput();
  if (clamped === DEFAULT_CLUSTER_THRESHOLD) {
    localStorage.removeItem(CLUSTER_THRESHOLD_KEY);
  } else {
    localStorage.setItem(CLUSTER_THRESHOLD_KEY, String(clamped));
  }
  return clamped;
}

export function setMinPoiZoom(value) {
  const clamped = clampMinPoiZoom(value);
  minPoiZoom = clamped;
  syncMinPoiZoomInput();
  if (clamped === DEFAULT_MIN_POI_ZOOM) {
    localStorage.removeItem(MIN_POI_ZOOM_KEY);
  } else {
    localStorage.setItem(MIN_POI_ZOOM_KEY, String(clamped));
  }
  return clamped;
}

// Category checklist (#catList): one checkbox per manifest category, bound to the set that is
// filterState.kategorien at render time.
export function renderCategoryChecklist() {
  const categories = manifestData.categories;
  const container = document.getElementById('catList');
  container.innerHTML = '';
  categories.forEach((item, idx) => {
    const row = document.createElement('label');
    row.classList.add('checkrow');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = item.id;
    cb.checked = filterState.kategorien.has(item.id);
    cb.id = `cat-${idx}`;
    cb.addEventListener('change', (e) => {
      // The selection in use now (a backup import replaces the Set).
      const selected = filterState.kategorien;
      if (/** @type {HTMLInputElement} */ (e.target).checked) {
        selected.add(item.id);
      } else {
        selected.delete(item.id);
      }
      triggerApplyFilters();
      debouncedUrlUpdate();
    });
    const text = document.createElement('span');
    text.textContent = item.label;
    row.appendChild(cb);
    row.appendChild(createCategoryIconElement(item.id, 22, 'cat-icon--list'));
    row.appendChild(text);
    container.appendChild(row);
  });
}

export function selectAllCategories() {
  manifestData.categories.forEach((item) => filterState.kategorien.add(item.id));
  renderCategoryChecklist();
  triggerApplyFilters();
  debouncedUrlUpdate();
}

export function selectNoCategories() {
  filterState.kategorien.clear();
  renderCategoryChecklist();
  triggerApplyFilters();
  debouncedUrlUpdate();
}

export function setupClusterThresholdControl() {
  const input = /** @type {HTMLInputElement} */ (document.getElementById('clusterThresholdInput'));
  if (!input) return;

  const applyThreshold = () => {
    setClusterThreshold(input.value, { source: 'manual' });
    updateClusteringForViewport();
  };

  input.value = String(viewportClusterThreshold);
  input.addEventListener('change', applyThreshold);
  input.addEventListener('blur', applyThreshold);
}

export function setupMinPoiZoomControl() {
  const input = /** @type {HTMLInputElement} */ (document.getElementById('minPoiZoomInput'));
  if (!input) return;

  const applyMinPoiZoom = () => {
    setMinPoiZoom(input.value);
    updateClusteringForViewport();
    debouncedUrlUpdate();
  };

  input.value = String(minPoiZoom);
  input.addEventListener('change', applyMinPoiZoom);
  input.addEventListener('blur', applyMinPoiZoom);
}

export function syncClusterThresholdInput() {
  const input = /** @type {HTMLInputElement} */ (document.getElementById('clusterThresholdInput'));
  if (input) input.value = String(viewportClusterThreshold);
}

export function syncMinPoiZoomInput() {
  const input = /** @type {HTMLInputElement} */ (document.getElementById('minPoiZoomInput'));
  if (input) input.value = String(minPoiZoom);
}

export function shouldShowPoisAtCurrentZoom() {
  if (!map || typeof map.getZoom !== 'function') return true;
  if (gpxState.active || appState.hasImportedGpx) return true;
  return map.getZoom() >= minPoiZoom;
}

export function setupBadgeToggle() {
  const toggle = /** @type {HTMLInputElement} */ (document.getElementById('toggleBadges'));
  if (!toggle) return;
  toggle.checked = appState.showBadges;
  toggle.addEventListener('change', () => {
    appState.showBadges = toggle.checked;
    updateBadgeDependentToggles(toggle.checked, true);
    updateClusteringForViewport();
    debouncedUrlUpdate();
  });
  updateBadgeDependentToggles(toggle.checked, false);
}

export function setupHideNoBadgesToggle() {
  const toggle = /** @type {HTMLInputElement} */ (document.getElementById('toggleHideNoBadges'));
  if (!toggle) return;
  toggle.checked = appState.hideNoBadges;
  toggle.addEventListener('change', () => {
    appState.hideNoBadges = toggle.checked;
    updateClusteringForViewport();
    debouncedUrlUpdate();
  });
}

export function setupIncludeMissingToggle() {
  const toggle = /** @type {HTMLInputElement} */ (document.getElementById('toggleIncludeMissingOH'));
  if (!toggle) return;
  toggle.checked = appState.includeMissingData;
  toggle.addEventListener('change', () => {
    appState.includeMissingData = toggle.checked;
    updateClusteringForViewport();
    debouncedUrlUpdate();
  });
}

export function updateBadgeDependentToggles(enabled, resetState) {
  const hideToggle = /** @type {HTMLInputElement} */ (document.getElementById('toggleHideNoBadges'));
  const includeToggle = /** @type {HTMLInputElement} */ (document.getElementById('toggleIncludeMissingOH'));
  if (!hideToggle || !includeToggle) return;
  hideToggle.disabled = !enabled;
  includeToggle.disabled = !enabled;
  const hideRow = hideToggle.closest('.checkrow');
  const includeRow = includeToggle.closest('.checkrow');
  if (hideRow) hideRow.classList.toggle('is-disabled', !enabled);
  if (includeRow) includeRow.classList.toggle('is-disabled', !enabled);
  if (!enabled && resetState) {
    hideToggle.checked = false;
    includeToggle.checked = false;
    appState.hideNoBadges = false;
    appState.includeMissingData = false;
  }
}
