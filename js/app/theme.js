// Light/dark theme and the matching base tile layers.
import { THEME_KEY } from './config.js';
import { map } from './map.js';
import { showMapToast } from './ui.js';
import { debouncedUrlUpdate } from './url-state.js';
import { offlineTextureLayer } from './offline.js';

export let baseLayers = null;
export function setBaseLayers(value) { baseLayers = value; }
export let activeBaseLayer = null;
export function setActiveBaseLayer(value) { activeBaseLayer = value; }

export function applyTheme(isDark) {
  const nextIsDark = isDark === true;
  const next = nextIsDark ? 'dark' : 'light';
  document.documentElement.classList.toggle('theme-dark', nextIsDark);
  document.documentElement.dataset.theme = next;
  window.__isDarkTheme = nextIsDark;
  updateMapTheme(next);
}

function updateMapTheme(theme) {
  if (!window.map || !baseLayers) return;
  if (navigator.onLine === false || window.appState?.isOfflineMode === true) {
    if (activeBaseLayer && map.hasLayer(activeBaseLayer)) {
      map.removeLayer(activeBaseLayer);
    }
    activeBaseLayer = null;
    return;
  }
  const target = theme === 'dark' ? 'dark' : 'light';
  const nextLayer = baseLayers[target];
  if (!nextLayer) return;

  if (activeBaseLayer && activeBaseLayer !== nextLayer) {
    map.removeLayer(activeBaseLayer);
  }

  if (!map.hasLayer(nextLayer)) {
    nextLayer.addTo(map);
  }
  if (typeof nextLayer.bringToBack === 'function') {
    nextLayer.bringToBack();
  }
  activeBaseLayer = nextLayer;
}

export function setupThemeToggle() {
  const toggle = /** @type {HTMLInputElement} */ (document.getElementById('darkModeToggle'));
  if (!toggle) return;
  const initial = document.documentElement.dataset.theme === 'dark';
  toggle.checked = initial;

  toggle.addEventListener('change', () => {
    const isDark = toggle.checked;
    applyTheme(isDark);
    localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    if (typeof debouncedUrlUpdate === 'function') {
      debouncedUrlUpdate();
    }
  });
}

export const LIGHT_TILES = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  crossOrigin: 'anonymous',
  attribution: '&copy; OpenStreetMap contributors'
});
export const DARK_TILES = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
  maxZoom: 19,
  subdomains: 'abcd',
  crossOrigin: 'anonymous',
  attribution: '&copy; OpenStreetMap contributors, &copy; <a href="https://carto.com/attributions">CARTO</a>'
});

let tileOfflineNoticeShown = false;
export const handleTileLayerError = () => {
  if (navigator.onLine) return;
  if (offlineTextureLayer || window.appState?.hasImportedGpx || window.appState?.isOfflineMode) {
    console.warn('[offline-tiles] suppressed base tile error while offline package is active');
    return;
  }
  if (tileOfflineNoticeShown) return;
  tileOfflineNoticeShown = true;
  showMapToast('Map tiles are unavailable offline.');
  console.warn('Map tiles are unavailable offline.');
};
