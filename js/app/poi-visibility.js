// Favorite and hidden POIs on a route, hide menu (incl. "Hide first / last … km" of the route).
import { qs } from './util.js';
import { gpxState, poiVisibilityState } from './state.js';
import {
  computeExpandedBBox, cumulativeTrackMeters, isPointInBBox, isWithinMetersOfAny, splitSampledTrack
} from './geo.js';
import { applyCurrentMapFiltersAndClustering } from './route.js';

export function getPoiStableId(feature, datasetKey) {
  return window.MunchiesRouteState.getPoiStableId(feature, datasetKey);
}
export function isPoiFavorite(poiId) {
  return Boolean(poiId && poiVisibilityState.favoritePoiIds.has(poiId));
}
export function clearFavoritePoiIds({ refreshMap = true } = {}) {
  const hadFavorites = poiVisibilityState.favoritePoiIds.size > 0;
  const favoritesOnlyWasActive = Boolean(poiVisibilityState.favoritesOnlyActive);
  poiVisibilityState.favoritePoiIds.clear();
  poiVisibilityState.favoritesOnlyActive = false;
  if (refreshMap && (hadFavorites || favoritesOnlyWasActive)) {
    applyCurrentMapFiltersAndClustering();
  }
  if (favoritesOnlyWasActive) updatePoiHideControlsVisibility();
}
export function getCurrentFavoritePoiIdsArray() {
  return Array.from(poiVisibilityState.favoritePoiIds || []);
}
export function restoreFavoritePoiIds(favoriteIds = [], { refreshMap = true } = {}) {
  poiVisibilityState.favoritePoiIds = new Set(
    Array.isArray(favoriteIds) ? favoriteIds.map(String).filter(Boolean) : []
  );
  poiVisibilityState.favoritesOnlyActive = false;
  if (refreshMap) {
    applyCurrentMapFiltersAndClustering();
    updatePoiHideControlsVisibility();
  }
}
export function togglePoiFavorite(poiId) {
  if (!poiId) return false;
  if (poiVisibilityState.favoritePoiIds.has(poiId)) {
    poiVisibilityState.favoritePoiIds.delete(poiId);
  } else {
    poiVisibilityState.favoritePoiIds.add(poiId);
  }
  return poiVisibilityState.favoritePoiIds.has(poiId);
}
export function updatePopupFavoriteButtonState(buttonEl, isFavorite) {
  if (!buttonEl) return;
  const iconEl = buttonEl.querySelector('i');
  buttonEl.classList.toggle('is-active', Boolean(isFavorite));
  buttonEl.setAttribute('aria-label', isFavorite ? 'Remove from favorites' : 'Add to favorites');
  buttonEl.setAttribute('title', isFavorite ? 'Remove from favorites' : 'Add to favorites');
  if (iconEl) iconEl.className = isFavorite ? 'fa-solid fa-star' : 'fa-regular fa-star';
}
export function hasActiveRoute() {
  return Boolean(gpxState?.active);
}

// --- "Hide first / last … km" of the route -------------------------------------------------------
// Only the part of the route from `hidePoisStartKm` to `hidePoisEndKm` before the end counts: a POI
// is left out when it lies within the route radius of the trimmed start or end but not of that part.
// So on a loop or an out-and-back route a POI near the start stays when the route passes it again.
// Like hidden POIs this is a display filter (poi-layer.js filterDisplayablePoints, which also keeps
// favorites): activePoints and saved route packages keep the trimmed POIs.

const ROUTE_TRIM_INPUT_DELAY_MS = 600;

/** The values as they are stored with the route: `{ hidePoisStartKm?, hidePoisEndKm? }`, only those > 0. */
export function getRouteTrimFields() {
  return window.MunchiesRouteState.hidePoisKmFields(
    poiVisibilityState.hidePoisStartKm, poiVisibilityState.hidePoisEndKm
  );
}

/** Sets both values (sanitized: >= 0 in 0.1 km steps, anything else is 0). True if one changed. */
export function setRouteTrimKm(startKm, endKm) {
  const { sanitizeHidePoisKm } = window.MunchiesRouteState;
  const start = sanitizeHidePoisKm(startKm);
  const end = sanitizeHidePoisKm(endKm);
  const changed = start !== poiVisibilityState.hidePoisStartKm || end !== poiVisibilityState.hidePoisEndKm;
  poiVisibilityState.hidePoisStartKm = start;
  poiVisibilityState.hidePoisEndKm = end;
  return changed;
}

let routeTrimCache = null;

/**
 * The trimmed parts of the current route, or null when both values are 0 or there is no route.
 * Cached until the route, the radius or a value changes. `invalid`: start + end cover the whole
 * route, then nothing is trimmed (the menu shows a hint instead).
 */
function getRouteTrim() {
  const startKm = poiVisibilityState.hidePoisStartKm || 0;
  const endKm = poiVisibilityState.hidePoisEndKm || 0;
  if (!gpxState.active || (startKm <= 0 && endKm <= 0)) return null;
  const { points, sampledPoints, radiusMeters } = gpxState;
  const cached = routeTrimCache;
  if (cached && cached.points === points && cached.sampledPoints === sampledPoints
    && cached.radiusMeters === radiusMeters && cached.startKm === startKm && cached.endKm === endKm) {
    return cached;
  }
  const track = Array.isArray(points) ? points : [];
  // Distances along the full track, not along the downsampled points.
  const along = cumulativeTrackMeters(track);
  const lengthMeters = track.length ? along[track.length - 1] : 0;
  const fromMeters = startKm * 1000;
  const toMeters = lengthMeters - endKm * 1000;
  const invalid = fromMeters >= toMeters;
  const parts = invalid
    ? { kept: [], trimmed: [] }
    : splitSampledTrack(track, along, Array.isArray(sampledPoints) ? sampledPoints : [], fromMeters, toMeters);
  routeTrimCache = {
    points,
    sampledPoints,
    radiusMeters,
    startKm,
    endKm,
    lengthKm: lengthMeters / 1000,
    invalid,
    kept: parts.kept,
    trimmed: parts.trimmed,
    trimmedBBox: parts.trimmed.length ? computeExpandedBBox(parts.trimmed, radiusMeters) : null,
    /** @type {Map<string, boolean>} */
    byPoiId: new Map()
  };
  return routeTrimCache;
}

/**
 * True if the POI lies only near the hidden first / last km of the route. Favorites are not checked
 * here: filterDisplayablePoints keeps them.
 * @param {import('./state.js').PoiPoint} point
 */
export function isPoiTrimmed(point) {
  const trim = getRouteTrim();
  if (!trim || trim.invalid || !trim.trimmedBBox || !point) return false;
  let trimmed = trim.byPoiId.get(point.id);
  if (trimmed === undefined) {
    trimmed = isPointInBBox(point.lat, point.lng, trim.trimmedBBox)
      && isWithinMetersOfAny(point.lat, point.lng, trim.trimmed, trim.radiusMeters)
      && !isWithinMetersOfAny(point.lat, point.lng, trim.kept, trim.radiusMeters);
    trim.byPoiId.set(point.id, trimmed);
  }
  return trimmed;
}

function writeRouteTrimInput(input, km) {
  const text = String(km);
  if (input.value !== text) input.value = text;
}

/**
 * Shows the values in the hide menu (`values: false` leaves the fields as typed) and the hint when
 * start + end are as long as the route.
 */
export function syncRouteTrimControls({ values = true } = {}) {
  const startInput = /** @type {HTMLInputElement | null} */ (qs('#poiTrimStartKm'));
  const endInput = /** @type {HTMLInputElement | null} */ (qs('#poiTrimEndKm'));
  const hint = qs('#poiTrimHint');
  if (!startInput || !endInput) return;
  if (values) {
    writeRouteTrimInput(startInput, poiVisibilityState.hidePoisStartKm);
    writeRouteTrimInput(endInput, poiVisibilityState.hidePoisEndKm);
  }
  const trim = getRouteTrim();
  const invalid = Boolean(trim?.invalid);
  [startInput, endInput].forEach((input) => {
    if (invalid) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  });
  const text = invalid ? `Covers the whole ${trim.lengthKm.toFixed(1)} km route. Not applied.` : '';
  if (hint && hint.textContent !== text) hint.textContent = text;
}

/** The value of a field: the previous one while it holds no number yet (e.g. "2." or "-"), 0 when empty. */
function readRouteTrimInput(input, currentKm) {
  if (input.validity?.badInput) return currentKm;
  const raw = String(input.value || '').trim();
  return raw ? window.MunchiesRouteState.sanitizeHidePoisKm(raw) : 0;
}

/**
 * Wires the two fields of the hide menu: typing applies after a short pause, Enter and leaving the
 * field (change) at once, which also tidies the field (e.g. "-3" → "0"). `onChange` runs when a value
 * changed and the POIs need to be drawn again.
 * @param {{ onChange?: () => void }} [options]
 */
export function setupRouteTrimControls({ onChange = () => {} } = {}) {
  const startInput = /** @type {HTMLInputElement | null} */ (qs('#poiTrimStartKm'));
  const endInput = /** @type {HTMLInputElement | null} */ (qs('#poiTrimEndKm'));
  if (!startInput || !endInput) return;
  let timer = null;
  const apply = ({ commit }) => {
    clearTimeout(timer);
    timer = null;
    const changed = setRouteTrimKm(
      readRouteTrimInput(startInput, poiVisibilityState.hidePoisStartKm),
      readRouteTrimInput(endInput, poiVisibilityState.hidePoisEndKm)
    );
    if (changed) poiVisibilityState.unsavedChanges = true;
    syncRouteTrimControls({ values: commit });
    if (changed) onChange();
  };
  [startInput, endInput].forEach((input) => {
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => apply({ commit: false }), ROUTE_TRIM_INPUT_DELAY_MS);
    });
    input.addEventListener('change', () => apply({ commit: true }));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') apply({ commit: true });
    });
  });
}

function syncPoiHideMenuState() {
  const menu = qs('#poiHideMenu');
  if (!menu) return;
  const showHiddenButton = menu.querySelector('[data-action="show-hidden"]');
  const hideMultipleButton = menu.querySelector('[data-action="hide-multiple"]');
  showHiddenButton?.classList.toggle('is-active', Boolean(poiVisibilityState.showHiddenActive));
  hideMultipleButton?.classList.toggle('is-active', Boolean(poiVisibilityState.hideMultipleActive));
  const favoritesOnlyButton = menu.querySelector('[data-action="favorites-only"]');
  if (favoritesOnlyButton) {
    const routeActive = hasActiveRoute();
    favoritesOnlyButton.hidden = !routeActive;
    favoritesOnlyButton.disabled = !routeActive;
  }
  favoritesOnlyButton?.classList.toggle('is-active', Boolean(poiVisibilityState.favoritesOnlyActive));
}
export function resetPoiVisibilityState({ clearHidden = true } = {}) {
  poiVisibilityState.hideModeActive = false;
  poiVisibilityState.hideMultipleActive = false;
  poiVisibilityState.showHiddenActive = false;
  poiVisibilityState.favoritesOnlyActive = false;
  poiVisibilityState.unsavedChanges = false;
  if (clearHidden) {
    poiVisibilityState.hiddenPoiIds = new Set();
    poiVisibilityState.hidePoisStartKm = 0;
    poiVisibilityState.hidePoisEndKm = 0;
  }
}
export function updatePoiHideControlsVisibility() {
  const btn = qs('#poiHideToggleBtn');
  const menu = qs('#poiHideMenu');
  const hasRoute = hasActiveRoute();
  if (!hasRoute) {
    resetPoiVisibilityState();
  }
  if (!poiVisibilityState.hideModeActive) {
    poiVisibilityState.hideMultipleActive = false;
    poiVisibilityState.showHiddenActive = false;
  }
  const shouldShowButton = hasRoute;
  const shouldShowMenu = hasRoute && poiVisibilityState.hideModeActive;
  if (btn) {
    btn.classList.toggle('is-visible', shouldShowButton);
    btn.classList.toggle('is-active', shouldShowMenu);
    btn.hidden = !shouldShowButton;
  }
  if (menu) {
    menu.classList.toggle('is-visible', shouldShowMenu);
    menu.hidden = !shouldShowMenu;
  }
  syncPoiHideMenuState();
  syncRouteTrimControls();
}
export function showRestoreHiddenConfirmation() {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'intro-backdrop';
    backdrop.setAttribute('role', 'presentation');

    const modal = document.createElement('div');
    modal.className = 'intro-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Restore hidden POIs confirmation');
    modal.tabIndex = -1;

    const heading = document.createElement('h2');
    heading.textContent = 'Are you sure to restore all POIs?';

    const actions = document.createElement('div');
    actions.className = 'intro-actions';
    actions.style.justifyContent = 'flex-end';

    const noBtn = document.createElement('button');
    noBtn.type = 'button';
    noBtn.textContent = 'No';
    noBtn.style.background = 'var(--action-bg)';
    noBtn.style.color = 'var(--text)';
    noBtn.style.borderColor = 'var(--btn-border)';

    const yesBtn = document.createElement('button');
    yesBtn.type = 'button';
    yesBtn.textContent = 'Yes';
    yesBtn.style.background = 'var(--action-bg)';
    yesBtn.style.color = 'var(--text)';
    yesBtn.style.borderColor = 'var(--btn-border)';

    actions.appendChild(noBtn);
    actions.appendChild(yesBtn);
    modal.appendChild(heading);
    modal.appendChild(actions);
    backdrop.appendChild(modal);

    const cleanup = (value) => {
      document.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      resolve(value);
    };

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        cleanup(false);
      }
    };

    noBtn.addEventListener('click', () => cleanup(false));
    yesBtn.addEventListener('click', () => cleanup(true));
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) cleanup(false);
    });
    modal.addEventListener('click', (event) => event.stopPropagation());
    document.addEventListener('keydown', onKeyDown, true);
    document.body.appendChild(backdrop);
    noBtn.focus();
  });
}
