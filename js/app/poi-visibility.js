// Favorite and hidden POIs on a route, hide menu (incl. "Hide first / last … km" of the route).
import { qs } from './util.js';
import { gpxState, poiVisibilityState } from './state.js';
import {
  computeExpandedBBox, cumulativeTrackMeters, isPointInBBox, isWithinMetersOfAny, splitSampledTrack
} from './geo.js';
import { showMapToast } from './ui.js';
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
  // Favorites are saved with the route, like hidden POIs ("Save changes", "Update saved route").
  if (hasActiveRoute()) poiVisibilityState.unsavedChanges = true;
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

const POI_HIDE_TOGGLE_LABEL = 'Toggle POI hide mode';
const POI_HIDE_TOGGLE_TITLE = 'POI hide mode';
const ROUTE_TRIM_ENTRY_LABEL = 'Hide POIs near start/end';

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

let routeAlongCache = null;

/** Distances along the full track (not along the downsampled points) and the route length, per route. */
function getRouteAlong() {
  const points = Array.isArray(gpxState.points) ? gpxState.points : [];
  if (routeAlongCache?.points !== points) {
    const along = cumulativeTrackMeters(points);
    routeAlongCache = { points, along, lengthMeters: points.length ? along[points.length - 1] : 0 };
  }
  return routeAlongCache;
}

/** True if start + end are as long as the route: then nothing is left out. */
function isRouteTrimTooLong(startKm, endKm, lengthMeters) {
  return (startKm > 0 || endKm > 0) && startKm * 1000 >= lengthMeters - endKm * 1000;
}

let routeTrimCache = null;

/**
 * The trimmed parts of the current route, or null when both values are 0 or there is no route.
 * Cached until the route, the radius or a value changes. `invalid`: start + end cover the whole
 * route, then nothing is trimmed.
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
  const { points: track, along, lengthMeters } = getRouteAlong();
  const fromMeters = startKm * 1000;
  const toMeters = lengthMeters - endKm * 1000;
  const invalid = isRouteTrimTooLong(startKm, endKm, lengthMeters);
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

/** "5 + 5 km is longer than the 7.7 km route – nothing hidden." */
function routeTrimInvalidText(startKm, endKm, lengthKm) {
  const total = [startKm, endKm].filter((km) => km > 0).join(' + ');
  const length = lengthKm.toFixed(1);
  const longer = (startKm + endKm).toFixed(1) === length ? 'as long as' : 'longer than';
  return `${total} km is ${longer} the ${length} km route – nothing hidden.`;
}

/**
 * Shows whether POIs near start / end are left out: the menu entry in its active state (with the
 * values in its accessible name) and a dot on the eye button, also while the menu is closed.
 */
export function syncRouteTrimControls() {
  const trim = getRouteTrim();
  const applied = Boolean(trim && !trim.invalid);
  const toggle = qs('#poiHideToggleBtn');
  if (toggle) {
    toggle.classList.toggle('has-route-trim', applied);
    toggle.setAttribute('aria-label', applied ? `${POI_HIDE_TOGGLE_LABEL} – POIs near start/end hidden` : POI_HIDE_TOGGLE_LABEL);
    toggle.setAttribute('title', applied ? `${POI_HIDE_TOGGLE_TITLE} (POIs near start/end hidden)` : POI_HIDE_TOGGLE_TITLE);
  }
  const entry = qs('#poiHideMenu [data-action="route-trim"]');
  if (entry) {
    entry.classList.toggle('is-active', applied);
    if (applied) {
      entry.setAttribute('aria-label', `${ROUTE_TRIM_ENTRY_LABEL} (on: first ${trim.startKm} km, last ${trim.endKm} km)`);
    } else {
      entry.removeAttribute('aria-label');
    }
  }
}

/** A dialog field: the km (0 when empty), or null if the text is no number ("abc", "-"). */
function readRouteTrimField(input) {
  const { parseKmText, sanitizeHidePoisKm } = window.MunchiesRouteState;
  const raw = String(input.value || '').trim();
  if (!raw) return 0;
  const km = parseKmText(raw);
  return km === null ? null : sanitizeHidePoisKm(km);
}

function createRouteTrimElement(tag, { id = '', className = '', text = '' } = {}) {
  const element = document.createElement(tag);
  if (id) element.id = id;
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

/**
 * The "Hide POIs near start/end" dialog, modal like the restore confirmation. The values apply only
 * with Apply (or Enter in a field): then the POIs are drawn again (`onChange`, only if a value
 * changed) and a toast tells how many POIs are left out (`countTrimmed`). Start + end as long as
 * the route, or text that is no number, keep it open with a hint. Cancel, Esc and a click beside it
 * change nothing. The focus stays in the dialog and goes back to `returnFocusTo` when it closes.
 * @param {{ returnFocusTo?: HTMLElement | null, onChange?: () => void, countTrimmed?: () => number }} [options]
 * @returns {Promise<boolean>} true if the values were applied
 */
export function showRouteTrimDialog({ returnFocusTo = null, onChange = () => {}, countTrimmed = () => 0 } = {}) {
  return new Promise((resolve) => {
    const backdrop = createRouteTrimElement('div', { className: 'intro-backdrop' });
    backdrop.setAttribute('role', 'presentation');
    const modal = createRouteTrimElement('div', { className: 'intro-modal route-trim-dialog' });
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'routeTrimDialogTitle');
    modal.setAttribute('aria-describedby', 'routeTrimDialogInfo');
    modal.tabIndex = -1;

    const heading = createRouteTrimElement('h2', { id: 'routeTrimDialogTitle', text: ROUTE_TRIM_ENTRY_LABEL });
    const body = createRouteTrimElement('div', { className: 'intro-body' });
    const info = createRouteTrimElement('p', {
      id: 'routeTrimDialogInfo',
      text: 'POIs you pass again later stay visible. Favorites always stay.'
    });
    const fields = createRouteTrimElement('div', { className: 'route-trim-dialog__fields' });
    const makeField = (id, labelText, km) => {
      const field = createRouteTrimElement('div', { className: 'route-trim-dialog__field' });
      const label = createRouteTrimElement('label', { text: labelText });
      label.htmlFor = id;
      const input = /** @type {HTMLInputElement} */ (createRouteTrimElement('input', { id }));
      input.type = 'text';
      input.value = String(km);
      input.setAttribute('inputmode', 'decimal');
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('spellcheck', 'false');
      input.setAttribute('enterkeyhint', 'done');
      input.setAttribute('aria-describedby', 'poiTrimHint');
      field.append(label, input);
      fields.append(field);
      return input;
    };
    const startInput = makeField('poiTrimStartKm', 'First km', poiVisibilityState.hidePoisStartKm);
    const endInput = makeField('poiTrimEndKm', 'Last km', poiVisibilityState.hidePoisEndKm);
    // The hint lives in a polite status line that is always there, so it is announced when it appears.
    const status = createRouteTrimElement('div', { className: 'route-trim-dialog__status' });
    status.setAttribute('role', 'status');
    const hint = createRouteTrimElement('p', { id: 'poiTrimHint', className: 'poi-trim__hint' });
    hint.hidden = true;
    status.append(hint);
    body.append(info, fields, status);

    const actions = createRouteTrimElement('div', { className: 'intro-actions' });
    const cancelButton = createRouteTrimElement('button', { text: 'Cancel' });
    const applyButton = createRouteTrimElement('button', { text: 'Apply' });
    [cancelButton, applyButton].forEach((button) => { /** @type {HTMLButtonElement} */ (button).type = 'button'; });
    cancelButton.dataset.trimAction = 'cancel';
    applyButton.dataset.trimAction = 'apply';
    actions.append(cancelButton, applyButton);
    modal.append(heading, body, actions);
    backdrop.append(modal);

    const inputs = [startInput, endInput];
    const focusables = [startInput, endInput, cancelButton, applyButton];
    let lastEdited = null;
    inputs.forEach((input) => input.addEventListener('input', () => { lastEdited = input; }));

    const showHint = (text, invalidInputs) => {
      hint.textContent = text;
      hint.hidden = !text;
      // On a low screen the dialog body scrolls: keep the hint in sight.
      if (text) hint.scrollIntoView?.({ block: 'nearest' });
      inputs.forEach((input) => {
        if (invalidInputs.includes(input)) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      });
    };

    const close = (applied) => {
      document.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      returnFocusTo?.focus?.();
      resolve(applied);
    };

    const apply = () => {
      const startKm = readRouteTrimField(startInput);
      const endKm = readRouteTrimField(endInput);
      const notNumbers = inputs.filter((input, i) => (i ? endKm : startKm) === null);
      if (notNumbers.length) {
        showHint('Enter the km as a number, e.g. 2.5.', notNumbers);
        notNumbers[0].focus();
        return;
      }
      const { lengthMeters } = getRouteAlong();
      if (isRouteTrimTooLong(startKm, endKm, lengthMeters)) {
        // Only the field just changed is marked, unless it is 0 (then it is not the one too long).
        const nonZero = inputs.filter((input, i) => (i ? endKm : startKm) > 0);
        showHint(routeTrimInvalidText(startKm, endKm, lengthMeters / 1000), nonZero.includes(lastEdited) ? [lastEdited] : nonZero);
        return;
      }
      const changed = setRouteTrimKm(startKm, endKm);
      if (changed) poiVisibilityState.unsavedChanges = true;
      syncRouteTrimControls();
      close(true);
      if (changed) onChange();
      const count = startKm > 0 || endKm > 0 ? countTrimmed() : 0;
      showMapToast(count > 0 ? `${count} ${count === 1 ? 'POI' : 'POIs'} near start/end hidden` : 'No POIs hidden near start/end');
    };

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close(false);
      } else if (event.key === 'Enter' && inputs.includes(event.target)) {
        event.preventDefault();
        apply();
      } else if (event.key === 'Tab') {
        // Keep the focus in the dialog.
        event.preventDefault();
        const index = focusables.indexOf(/** @type {any} */ (document.activeElement));
        const next = event.shiftKey
          ? (index <= 0 ? focusables.length - 1 : index - 1)
          : (index + 1) % focusables.length;
        focusables[next].focus();
      }
    };

    cancelButton.addEventListener('click', () => close(false));
    applyButton.addEventListener('click', apply);
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) close(false);
    });
    modal.addEventListener('click', (event) => event.stopPropagation());
    document.addEventListener('keydown', onKeyDown, true);
    document.body.appendChild(backdrop);
    startInput.focus();
    startInput.select();
  });
}

/** Moves the focus into the hide menu (its first button) after it opened. */
export function focusPoiHideMenu() {
  /** @type {HTMLElement | null} */ (qs('#poiHideMenu button'))?.focus();
}

/**
 * Closes the hide menu (Esc, or the drawer opening); with `returnFocus` the focus goes back to the
 * eye button that opens it.
 */
export function closePoiHideMenu({ returnFocus = true } = {}) {
  if (returnFocus) /** @type {HTMLElement | null} */ (qs('#poiHideToggleBtn'))?.focus();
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
/**
 * Asks before all hidden POIs are restored (modal: the focus stays in it, Esc is No, and the focus
 * goes back to `returnFocusTo` when it closes).
 * @param {{ returnFocusTo?: HTMLElement | null }} [options]
 * @returns {Promise<boolean>}
 */
export function showRestoreHiddenConfirmation({ returnFocusTo = null } = {}) {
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
      if (returnFocusTo?.isConnected) returnFocusTo.focus();
      resolve(value);
    };

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        cleanup(false);
      } else if (event.key === 'Tab') {
        // Keep the focus in the dialog (No, Yes).
        event.preventDefault();
        const next = document.activeElement === noBtn ? yesBtn : noBtn;
        next.focus();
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
