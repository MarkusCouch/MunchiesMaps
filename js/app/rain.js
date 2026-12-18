// Rain radar mode (RainViewer frames, wind motion).
import { map } from './map.js';
import { showMapToast } from './ui.js';
import {
  getCurrentPositionAsync, loadLastKnownLocation, saveLastKnownLocation, updateUserLocationLayers
} from './location.js';

export function setupRainRadar() {
  const button = document.getElementById('rainRadarBtn');
  const legend = document.getElementById('rainRadarLegend');
  const timeEl = document.getElementById('rainRadarTime');
  const motionEl = document.getElementById('rainRadarMotion');
  const Motion = window.MunchiesRainMotion;
  if (!button || !window.MunchiesRainRadar || !Motion) return;

  const mapEl = map.getContainer();
  let motionLayer = null;
  let motionGeometry = null;
  let motionPosition = null;
  let viewBeforeRadar = null;
  let motionRunId = 0;
  let motionRetryTimer = null;
  const MOTION_RETRY_MS = Number(window.__mmMotionRetryMs) || 30000;

  const updateIntermediateMarkers = () => {
    const spacing = motionGeometry
      ? map.latLngToContainerPoint(motionGeometry.point1).distanceTo(map.latLngToContainerPoint(motionGeometry.point2))
      : 0;
    mapEl.classList.toggle('rain-motion-show-intermediate', map.getZoom() >= 8 && spacing >= 52);
  };
  map.on('zoomend', updateIntermediateMarkers);

  const clearMotion = () => {
    if (motionLayer) map.removeLayer(motionLayer);
    motionLayer = null;
    motionGeometry = null;
    if (motionEl) { motionEl.textContent = ''; motionEl.hidden = true; }
  };

  // Arrow origin: fresh GPS fix, else a recent last known position, else the map center.
  const resolveMotionPosition = async () => {
    try {
      const position = await getCurrentPositionAsync({ enableHighAccuracy: false, timeout: 6000, maximumAge: 600000 });
      const fix = { lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy, timestamp: position.timestamp };
      saveLastKnownLocation(fix);
      updateUserLocationLayers(fix, { isStale: false });
      return { lat: fix.lat, lng: fix.lng, source: 'gps' };
    } catch (_) {
      const saved = loadLastKnownLocation();
      if (saved && Date.now() - Number(saved.timestamp || 0) < 60 * 60 * 1000) {
        return { lat: saved.lat, lng: saved.lng, source: 'last-known' };
      }
      const center = map.getCenter();
      return { lat: center.lat, lng: center.lng, source: 'map-center' };
    }
  };

  const fitToMotion = () => {
    if (!motionGeometry) return;
    map.fitBounds(Motion.motionBounds(L, motionGeometry), {
      paddingTopLeft: [48, 110],
      paddingBottomRight: [72, 48],
      maxZoom: 10,
      animate: true
    });
  };

  const renderMotion = (motion, { fit }) => {
    clearMotion();
    motionGeometry = Motion.computeTimelineGeometry(motionPosition, motion.bearing, motion.speedKmh);
    motionLayer = Motion.createMotionLayer(L, motionGeometry, motion).addTo(map);
    const where = motionPosition.source === 'map-center' ? 'map center' : 'your location';
    const label = motion.source === 'radar'
      ? 'Rain moving'
      : motion.source === 'wind' ? 'Wind aloft (≈3 km)' : 'Wind (10 m)';
    if (motionEl) {
      motionEl.textContent = `${label} toward ${Motion.bearingToCompass(motion.bearing)} · ${Math.round(motion.speedKmh)} km/h · from ${where}`;
      motionEl.hidden = false;
    }
    if (fit) fitToMotion();
    updateIntermediateMarkers();
  };

  // Like Rainy: measured rain motion first, otherwise the wind aloft. No error texts – if there is
  // no data at all, only the position stays visible and the arrow is retried shortly after.
  const updateMotion = async (metadata, { fit = false } = {}) => {
    const runId = ++motionRunId;
    clearTimeout(motionRetryTimer);
    if (!motionPosition) motionPosition = await resolveMotionPosition();
    if (runId !== motionRunId || !controller.isActive()) return;
    let motion = null;
    try {
      motion = (await Motion.computeDisplayMotion(motionPosition, metadata)).motion;
    } catch (error) {
      console.warn('[rain-radar] radar motion failed, using wind aloft', error);
    }
    if (!motion) {
      try {
        const wind = await Motion.loadWindMotion(motionPosition);
        if (wind && wind.ok) motion = wind;
      } catch (error) {
        console.warn('[rain-radar] wind aloft unavailable', error);
      }
    }
    if (runId !== motionRunId || !controller.isActive()) return;
    if (motion) {
      renderMotion(motion, { fit });
      return;
    }
    clearMotion();
    if (fit) map.setView([motionPosition.lat, motionPosition.lng], Math.min(map.getZoom(), 8), { animate: true });
    motionRetryTimer = setTimeout(() => {
      if (controller.isActive()) updateMotion(metadata, { fit });
    }, MOTION_RETRY_MS);
  };

  let firstFrame = true;
  const controller = window.MunchiesRainRadar.createRainRadarController(L, map, {
    onFrame: (metadata) => {
      updateMotion(metadata, { fit: firstFrame });
      firstFrame = false;
    },
    onStatus: ({ state, time, message }) => {
      const on = state === 'on' || state === 'loading';
      button.classList.toggle('is-active', on);
      button.classList.toggle('is-loading', state === 'loading');
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', on ? 'Hide rain radar' : 'Show rain radar');
      if (legend) legend.hidden = !on;
      // POIs are hidden while the radar is on and come back when it is switched off.
      mapEl.classList.toggle('rain-mode', on);
      if (timeEl) timeEl.textContent = state === 'on' && time ? `· ${time}` : (state === 'loading' ? '· loading…' : '');
      if (state === 'error') {
        controller.disable();
        showMapToast(message || 'Rain radar is unavailable right now.');
      }
      if (state === 'off') {
        motionRunId += 1;
        clearTimeout(motionRetryTimer);
        clearMotion();
        motionPosition = null;
        firstFrame = true;
        if (viewBeforeRadar) {
          map.setView(viewBeforeRadar.center, viewBeforeRadar.zoom, { animate: true });
          viewBeforeRadar = null;
        }
      }
    }
  });
  window.rainRadar = controller;
  button.addEventListener('click', () => {
    if (!controller.isActive() && navigator.onLine === false) {
      showMapToast('Rain radar needs an internet connection.');
      return;
    }
    if (!controller.isActive()) viewBeforeRadar = { center: map.getCenter(), zoom: map.getZoom() };
    controller.toggle();
  });
}
