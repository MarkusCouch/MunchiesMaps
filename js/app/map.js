// The Leaflet map instance. Stops with a fallback message if the map libraries are missing.

if (!window.L || typeof L.map !== 'function' || typeof L.marker !== 'function' || typeof L.divIcon !== 'function') {
  document.body.innerHTML = '<div class="app-fallback"><div class="app-fallback__card"><strong>Map libraries unavailable.</strong><p>Please reload and try again.</p></div></div>';
  throw new Error('Leaflet unavailable or incomplete');
}

if (typeof L.markerClusterGroup !== 'function') {
  document.body.innerHTML = '<div class="app-fallback"><div class="app-fallback__card"><strong>Map libraries unavailable.</strong><p>Please reload and try again.</p></div></div>';
  throw new Error('Leaflet.markercluster unavailable or incomplete');
}

export const map = L.map('map', { zoomControl: true, preferCanvas: true });
window.map = map;
export const gpxKilometerMarkerLayer = L.layerGroup().addTo(map);

/** @type {{ center: L.LatLngTuple, zoom: number }} */
export const FALLBACK_VIEW = { center: [52.52, 13.405], zoom: 11 };
// Ensure the map has an initial view before any custom layers render.
map.setView(FALLBACK_VIEW.center, FALLBACK_VIEW.zoom);
