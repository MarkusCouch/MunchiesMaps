// Geolocation: current position, last known location, locate button.
import { qs } from './util.js';
import { map } from './map.js';
import { showMapToast } from './ui.js';

// User position marker + accuracy circle
const LAST_KNOWN_LOCATION_KEY = "munchiesmaps.lastKnownLocation";
const LOCATION_PRIMARY_OPTIONS = {
  enableHighAccuracy: true,
  timeout: 60000,
  maximumAge: 300000
};
const LOCATION_FALLBACK_OPTIONS = {
  enableHighAccuracy: false,
  timeout: 20000,
  maximumAge: 600000
};

let userLocationMarker = null;
let userLocationAccuracyCircle = null;

export function getCurrentPositionAsync(options) {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject({ code: "UNSUPPORTED", message: "Geolocation is not supported by this browser." });
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

// iOS reports kCLErrorLocationUnknown (code 2) immediately while GPS is still warming up,
// especially offline. watchPosition keeps listening and usually delivers a fix a few
// seconds later, so it is used as a last attempt before falling back to the last known position.
const LOCATION_WATCH_TIMEOUT_MS = Number(window.__mmLocationWatchTimeoutMs) || 30000;
function watchPositionOnceAsync(timeoutMs = LOCATION_WATCH_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator) || typeof navigator.geolocation.watchPosition !== 'function') {
      reject({ code: "UNSUPPORTED", message: "Geolocation is not supported by this browser." });
      return;
    }
    let lastError = null;
    let watchId = null;
    const finish = (fn, value) => {
      clearTimeout(timer);
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      fn(value);
    };
    const timer = setTimeout(() => finish(reject, lastError || { code: 3, message: 'Location watch timed out.' }), timeoutMs);
    watchId = navigator.geolocation.watchPosition(
      (position) => finish(resolve, position),
      (error) => {
        lastError = error;
        // Permission denied will not recover – stop immediately. Other errors may be transient.
        if (error?.code === 1) finish(reject, error);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}

function classifyLocationError(error) {
  const rawMessage = String(error?.message || '');
  const normalized = rawMessage.toLowerCase();
  if (error?.code === "UNSUPPORTED") {
    return "Geolocation is not supported by this browser.";
  }
  if (error?.code === 1) {
    return "Location permission denied. Enable location access for this site in iOS/Safari settings.";
  }
  if (error?.code === 3) {
    return "Location timed out. Try again outdoors or keep Wi-Fi/Bluetooth enabled on iOS.";
  }
  if (
    error?.code === 2
    || normalized.includes('kclerrordomain')
    || normalized.includes('location unavailable')
  ) {
    return "Live location is currently unavailable. On iOS offline, keep Wi-Fi/Bluetooth enabled and move outdoors for GPS. Offline routes and POIs can still work.";
  }
  return "Could not determine your live location right now. Offline routes and POIs can still work.";
}

export function saveLastKnownLocation(fix) {
  try {
    localStorage.setItem(LAST_KNOWN_LOCATION_KEY, JSON.stringify({
      lat: fix.lat,
      lng: fix.lng,
      accuracy: fix.accuracy,
      timestamp: Date.now()
    }));
  } catch (error) {
    console.warn('Could not persist last known location:', error);
  }
}

export function loadLastKnownLocation() {
  try {
    const raw = localStorage.getItem(LAST_KNOWN_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Number.isFinite(parsed?.lat) || !Number.isFinite(parsed?.lng)) return null;
    return parsed;
  } catch (error) {
    console.warn('Could not read last known location:', error);
    return null;
  }
}

export function updateUserLocationLayers(fix, { isStale = false } = {}) {
  if (!fix) return;
  const ll = /** @type {L.LatLngTuple} */ ([fix.lat, fix.lng]);
  const acc = Number(fix.accuracy);

  if (!userLocationMarker) {
    userLocationMarker = L.circleMarker(ll, { radius: 8, weight: 2, opacity: 0.95, fillOpacity: 0.8 }).addTo(map);
  } else {
    userLocationMarker.setLatLng(ll);
  }
  const markerEl = userLocationMarker.getElement();
  if (markerEl) markerEl.classList.toggle('user-location-marker--stale', isStale);
  userLocationMarker.bindPopup(isStale ? "Last known location" : "Your live location");

  if (Number.isFinite(acc) && acc > 0) {
    if (!userLocationAccuracyCircle) {
      userLocationAccuracyCircle = L.circle(ll, { radius: acc, weight: 1, opacity: 0.35, fillOpacity: 0.08 }).addTo(map);
    } else {
      userLocationAccuracyCircle.setLatLng(ll);
      userLocationAccuracyCircle.setRadius(acc);
    }
    userLocationAccuracyCircle.setStyle({ opacity: isStale ? 0.22 : 0.35, fillOpacity: isStale ? 0.05 : 0.08 });
  }
}

export async function tryGetInitialGeolocation() {
  const fallback = () => loadLastKnownLocation() || null;
  if (!('geolocation' in navigator)) return fallback();

  try {
    const position = await getCurrentPositionAsync({
      enableHighAccuracy: false,
      timeout: 4000,
      maximumAge: 120000
    });
    const fix = {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: position.coords.accuracy,
      timestamp: position.timestamp
    };
    saveLastKnownLocation(fix);
    return fix;
  } catch (error) {
    console.warn('Initial geolocation unavailable:', error);
    return fallback();
  }
}

export async function goToUserLocation() {
  const locateButton = qs('#locateButton');
  locateButton?.classList.add('is-loading');
  locateButton?.setAttribute('aria-busy', 'true');
  showMapToast('Locating…');

  let position = null;
  let lastError = null;
  try {
    position = await getCurrentPositionAsync(LOCATION_PRIMARY_OPTIONS);
  } catch (error) {
    console.warn('Primary geolocation attempt failed:', error);
    lastError = error;
  }

  if (!position) {
    try {
      position = await getCurrentPositionAsync(LOCATION_FALLBACK_OPTIONS);
    } catch (error) {
      console.warn('Fallback geolocation attempt failed:', error);
      lastError = error;
    }
  }

  if (!position && lastError?.code !== 1 && lastError?.code !== "UNSUPPORTED") {
    try {
      showMapToast('Waiting for GPS…');
      position = await watchPositionOnceAsync();
    } catch (error) {
      console.warn('Watch geolocation attempt failed:', error);
      lastError = error;
    }
  }

  if (position) {
    const fix = {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: position.coords.accuracy,
      timestamp: position.timestamp
    };
    saveLastKnownLocation(fix);
    updateUserLocationLayers(fix, { isStale: false });
    map.setView([fix.lat, fix.lng], Math.max(map.getZoom(), 15), { animate: true });
    showMapToast('Live location found.');
  } else {
    const saved = loadLastKnownLocation();
    if (saved) {
      updateUserLocationLayers(saved, { isStale: true });
      map.setView([saved.lat, saved.lng], Math.max(map.getZoom(), 15), { animate: true });
      showMapToast('Live location unavailable. Showing last known position. On iOS, keep Wi-Fi/Bluetooth enabled and move outdoors for GPS.');
    } else {
      showMapToast(classifyLocationError(lastError));
    }
  }

  locateButton?.classList.remove('is-loading');
  locateButton?.removeAttribute('aria-busy');
}
