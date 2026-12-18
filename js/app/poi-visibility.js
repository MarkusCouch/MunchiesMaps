// Favorite and hidden POIs on a route, hide menu.
import { qs } from './util.js';
import { gpxState, poiVisibilityState } from './state.js';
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
    applyCurrentMapFiltersAndClustering({ reason: 'favorites-cleared' });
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
    applyCurrentMapFiltersAndClustering({ reason: 'favorites-restored' });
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
