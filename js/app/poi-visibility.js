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
const POI_HIDE_TOGGLE_LABEL = 'Toggle POI hide mode';
const POI_HIDE_TOGGLE_TITLE = 'POI hide mode';

// The field the user changed last (only that one is marked invalid) and the confirmation after a
// change ("19 POIs near start/end hidden"), kept for the route trim it was counted for.
let lastEditedRouteTrimInput = null;
let routeTrimConfirmation = null;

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
  lastEditedRouteTrimInput = null;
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

/**
 * How many of `points` the trim leaves out: near the hidden start / end, not a favorite and not
 * hidden by hand anyway.
 * @param {import('./state.js').PoiPoint[]} points
 */
export function countTrimmedPois(points) {
  let count = 0;
  for (const point of points) {
    if (isPoiTrimmed(point) && !isPoiFavorite(point.id) && !poiVisibilityState.hiddenPoiIds.has(point.id)) count += 1;
  }
  return count;
}

function writeRouteTrimInput(input, km) {
  const text = String(km);
  if (input.value !== text) input.value = text;
}

/** "5 + 5 km is longer than the 7.7 km route – nothing hidden." */
function routeTrimInvalidText(trim) {
  const values = [trim.startKm, trim.endKm].filter((km) => km > 0);
  const total = values.join(' + ');
  const length = trim.lengthKm.toFixed(1);
  const longer = (trim.startKm + trim.endKm).toFixed(1) === length ? 'as long as' : 'longer than';
  return `${total} km is ${longer} the ${length} km route – nothing hidden.`;
}

/**
 * Shows the values in the hide menu (`values: false` leaves the fields as typed), the hint when
 * start + end are as long as the route or the confirmation of the last change, and the dot on the
 * eye button while POIs near start / end are left out.
 */
export function syncRouteTrimControls({ values = true } = {}) {
  const startInput = /** @type {HTMLInputElement | null} */ (qs('#poiTrimStartKm'));
  const endInput = /** @type {HTMLInputElement | null} */ (qs('#poiTrimEndKm'));
  const hint = qs('#poiTrimHint');
  const toggle = qs('#poiHideToggleBtn');
  const trim = getRouteTrim();
  const invalid = Boolean(trim?.invalid);
  if (startInput && endInput) {
    if (values) {
      writeRouteTrimInput(startInput, poiVisibilityState.hidePoisStartKm);
      writeRouteTrimInput(endInput, poiVisibilityState.hidePoisEndKm);
    }
    // Only the field just changed is marked, unless it is 0 (then it is not the one that is too
    // long); after loading a route with such values, every field above 0.
    const nonZero = [startInput, endInput].filter((input, i) => (i ? trim?.endKm : trim?.startKm) > 0);
    const invalidInputs = !invalid ? []
      : (nonZero.includes(lastEditedRouteTrimInput) ? [lastEditedRouteTrimInput] : nonZero);
    [startInput, endInput].forEach((input) => {
      if (invalidInputs.includes(input)) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    });
  }
  if (hint) {
    let text = '';
    if (invalid) text = routeTrimInvalidText(trim);
    else if (trim && routeTrimConfirmation?.trim === trim) text = routeTrimConfirmation.text;
    if (hint.textContent !== text) hint.textContent = text;
    hint.hidden = !text;
    hint.classList.toggle('is-error', invalid);
  }
  if (toggle) {
    const applied = Boolean(trim && !trim.invalid);
    toggle.classList.toggle('has-route-trim', applied);
    toggle.setAttribute('aria-label', applied ? `${POI_HIDE_TOGGLE_LABEL} – POIs near start/end hidden` : POI_HIDE_TOGGLE_LABEL);
    toggle.setAttribute('title', applied ? `${POI_HIDE_TOGGLE_TITLE} (POIs near start/end hidden)` : POI_HIDE_TOGGLE_TITLE);
  }
}

/**
 * The value of a field: "2.5" and "2,5" both are 2.5 km; the previous value while the text is no
 * number (e.g. "abc" or "-"); 0 when empty.
 */
function readRouteTrimInput(input, currentKm) {
  const { parseKmText, sanitizeHidePoisKm } = window.MunchiesRouteState;
  const raw = String(input.value || '').trim();
  if (!raw) return 0;
  const km = parseKmText(raw);
  return km === null ? currentKm : sanitizeHidePoisKm(km);
}

/**
 * Wires the two fields of the hide menu: typing applies after a short pause, Enter and leaving the
 * field (change) at once, which also tidies the field (e.g. "2,5" → "2.5", "-3" → "0"). `onChange`
 * runs when a value changed and the POIs need to be drawn again; `countTrimmed` gives the number of
 * POIs left out for the confirmation.
 * @param {{ onChange?: () => void, countTrimmed?: () => number }} [options]
 */
export function setupRouteTrimControls({ onChange = () => {}, countTrimmed = () => 0 } = {}) {
  const startInput = /** @type {HTMLInputElement | null} */ (qs('#poiTrimStartKm'));
  const endInput = /** @type {HTMLInputElement | null} */ (qs('#poiTrimEndKm'));
  if (!startInput || !endInput) return;
  let timer = null;
  const apply = ({ commit, input }) => {
    clearTimeout(timer);
    timer = null;
    const changed = setRouteTrimKm(
      readRouteTrimInput(startInput, poiVisibilityState.hidePoisStartKm),
      readRouteTrimInput(endInput, poiVisibilityState.hidePoisEndKm)
    );
    lastEditedRouteTrimInput = input;
    if (changed) {
      poiVisibilityState.unsavedChanges = true;
      const trim = getRouteTrim();
      if (trim && !trim.invalid) {
        const count = countTrimmed();
        routeTrimConfirmation = { trim, text: `${count} ${count === 1 ? 'POI' : 'POIs'} near start/end hidden` };
      } else {
        routeTrimConfirmation = null;
      }
    }
    syncRouteTrimControls({ values: commit });
    // In a low menu that scrolls (phone landscape) the new hint can be below the visible part.
    const hint = qs('#poiTrimHint');
    if (changed && hint && !hint.hidden) hint.scrollIntoView?.({ block: 'nearest' });
    if (changed) onChange();
  };
  [startInput, endInput].forEach((input) => {
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => apply({ commit: false, input }), ROUTE_TRIM_INPUT_DELAY_MS);
    });
    input.addEventListener('change', () => apply({ commit: true, input }));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') apply({ commit: true, input });
    });
  });
}

/** Moves the focus into the hide menu (its first control, the close button) after it opened. */
export function focusPoiHideMenu() {
  /** @type {HTMLElement | null} */ (qs('#poiHideMenu')?.querySelector('button, input'))?.focus();
}

/** Closes the hide menu (× button, Esc); the focus goes back to the eye button that opens it. */
export function closePoiHideMenu() {
  // Focus first: a field being edited commits its value (change) while it is still shown.
  /** @type {HTMLElement | null} */ (qs('#poiHideToggleBtn'))?.focus();
  poiVisibilityState.hideModeActive = false;
  updatePoiHideControlsVisibility();
  applyCurrentMapFiltersAndClustering();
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
    btn.setAttribute('aria-expanded', shouldShowMenu ? 'true' : 'false');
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
