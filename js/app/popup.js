// POI popup content, map app links and field formatting.
import { escapeHtml } from './util.js';
import { poiVisibilityState } from './state.js';
import { categoryIconHtml } from './icons.js';
import { categoryLabelMap } from './data.js';
import { getPoiStableId, hasActiveRoute, isPoiFavorite } from './poi-visibility.js';

const HIDDEN_POI_TAG_KEYS = new Set([
  'id',
  'osm_type',
  'bundeslandid',
  'categoryid'
]);
const POI_FIELD_LABELS = {
  check_date: 'Last checked'
};

function isHiddenPoiTagKey(key) {
  return HIDDEN_POI_TAG_KEYS.has(String(key || '').toLowerCase());
}

function poiFieldLabel(key) {
  const normalizedKey = String(key || '').trim();
  return POI_FIELD_LABELS[normalizedKey] || normalizedKey;
}

export function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
}

function isAndroid() {
  return /Android/i.test(navigator.userAgent);
}

export function googleMapsWebUrl(lat, lon) {
  return `https://www.google.com/maps?q=${encodeURIComponent(lat + ',' + lon)}`;
}

function googleMapsAndroidIntentUrl(lat, lon) {
  const q = encodeURIComponent(lat + ',' + lon);
  const fallback = encodeURIComponent(googleMapsWebUrl(lat, lon));
  return `intent://maps.google.com/maps?q=${q}#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=${fallback};end`;
}

export function googleMapsIOSSchemeUrl(lat, lon) {
  const q = encodeURIComponent(lat + ',' + lon);
  return `comgooglemaps://?q=${q}`;
}

function mapsHref(lat, lon) {
  if (isAndroid()) return googleMapsAndroidIntentUrl(lat, lon);
  return googleMapsWebUrl(lat, lon);
}

function formatFastFoodChain(chain) {
  const normalized = (chain || '').toString().toLowerCase();
  if (normalized === 'mcdonalds') return "McDonald's";
  if (normalized === 'burger_king') return 'Burger King';
  return normalized ? 'Unknown' : '';
}

function formatFastFoodCuisine(cuisine) {
  const raw = (cuisine || '').toString().trim();
  if (!raw) return '';
  return raw.replaceAll(';', ', ');
}

function isLikelyUrl(value) {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  return /^https?:\/\/\S+$/i.test(v) || /^www\.\S+$/i.test(v);
}

function normalizeUrl(value) {
  const v = String(value || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (/^www\./i.test(v)) return `https://${v}`;
  return v;
}

function toSafeHttpUrl(value) {
  const normalized = normalizeUrl(value);
  if (!normalized) return '';
  try {
    const parsed = new URL(normalized);
    if (!/^https?:$/i.test(parsed.protocol)) return '';
    return parsed.toString();
  } catch (err) {
    return '';
  }
}

function isUrlFieldKey(key) {
  return /(^|:)(website|url)$/i.test(String(key || ''));
}

/**
 * @param {string} [poiId] id of the marker's POI (hidden / favorite state). Without it, the id is
 *   derived from the properties, which lack the OSM id and region for POIs of a saved route package.
 */
export function popupHtml(props, categoryId, lat, lng, poiId) {
  const p = props || {};
  const name = p.name || '(unnamed)';
  const desc = p.description ? p.description : '';
  const catLabel = categoryId ? categoryLabelMap[categoryId] : null;
  const categoryBadge = catLabel
    ? `<span class="popup-cat">${categoryIconHtml(categoryId, 20, 'cat-icon--popup')}<span>${escapeHtml(catLabel)}</span></span>`
    : '';
  const renderField = (label, value, key = '') => {
    if (value == null || String(value).trim() === '') return '';
    const raw = String(value).trim();
    const safeUrl = (isUrlFieldKey(key) || isLikelyUrl(raw)) ? toSafeHttpUrl(raw) : '';
    const renderedValue = safeUrl
      ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(raw)}</a>`
      : escapeHtml(raw);
    return `<div><b>${escapeHtml(label)}</b>: ${renderedValue}</div>`;
  };
  const other = categoryId === 'fast_food'
    ? [
        renderField('Brand', p.brand, 'brand'),
        renderField('Cuisine', formatFastFoodCuisine(p.cuisine), 'cuisine'),
        renderField('Opening hours', p.opening_hours, 'opening_hours'),
        renderField('Phone', p.phone, 'phone'),
        renderField('Website', p.website, 'website'),
        renderField('URL', p.url, 'url'),
        renderField('contact:website', p['contact:website'], 'contact:website'),
        renderField('Chain', formatFastFoodChain(p.chain), 'chain')
      ].filter(Boolean).join('')
    : Object.keys(p)
      .filter(k => !['name','description','cluster','cluster_id','point_count','point_count_abbreviated'].includes(k))
      .filter(k => !isHiddenPoiTagKey(k))
      .filter(k => p[k] != null && String(p[k]).trim() !== '')
      .slice(0, 20)
      .map(k => renderField(poiFieldLabel(k), p[k], k))
      .join('');
  const accommodationTypeField = categoryId === 'accommodation'
    ? renderField('Accommodation type', p.tourism, 'tourism')
    : '';
  const mapHref = mapsHref(lat, lng);
  const mapyHref = categoryId === 'shelters'
    ? `https://mapy.com/en/zakladni?x=${encodeURIComponent(lng)}&y=${encodeURIComponent(lat)}&z=17`
    : '';
  const popupPoiId = poiId || getPoiStableId({ properties: p }, `${p.bundeslandId || ''}__${p.categoryId || categoryId || ''}`);
  const isHidden = popupPoiId ? poiVisibilityState.hiddenPoiIds.has(popupPoiId) : false;
  const isFavorite = popupPoiId ? isPoiFavorite(popupPoiId) : false;
  const isRestoreAction = isHidden && poiVisibilityState.showHiddenActive;
  const hideAction = poiVisibilityState.hideModeActive && popupPoiId
    ? `<button type="button" class="popup-hide-pill" data-poi-id="${escapeHtml(popupPoiId)}" data-action="${isRestoreAction ? 'restore' : 'hide'}"><i class="fa-solid ${isRestoreAction ? 'fa-rotate-left' : 'fa-eye-slash'}" aria-hidden="true"></i><span>${isRestoreAction ? 'Restore' : 'Hide'}</span></button>`
    : '';
  const popupTitle = `<div class="popup-title popup-title--full"><span>${escapeHtml(name)}</span></div>`;
  const showPopupFavoriteToggle = Boolean(popupPoiId && hasActiveRoute());
  const popupFavoriteToggle = showPopupFavoriteToggle
    ? `<button type="button" class="popup-favorite-toggle ${isFavorite ? 'is-active' : ''}" data-poi-id="${escapeHtml(popupPoiId)}" aria-label="${isFavorite ? 'Remove from favorites' : 'Add to favorites'}" title="${isFavorite ? 'Remove from favorites' : 'Add to favorites'}"><i class="${isFavorite ? 'fa-solid fa-star' : 'fa-regular fa-star'}" aria-hidden="true"></i><span class="sr-only">${isFavorite ? 'Remove from favorites' : 'Add to favorites'}</span></button>`
    : '';
  const popupCategoryRow = (popupFavoriteToggle || categoryBadge || hideAction)
    ? `<div class="popup-category-wrap">${popupFavoriteToggle}${categoryBadge}${hideAction || ''}</div>`
    : '';
  return `
        <div class="popup-content">
          ${popupCategoryRow ? `<div class="popup-action-row">${popupCategoryRow}</div>` : ''}
          ${popupTitle}
          ${desc ? `<div class="popup-desc">${escapeHtml(desc)}</div>` : ''}
          ${(accommodationTypeField || other) ? `<div class="popup-extra">${accommodationTypeField}${other}</div>` : ''}
          <div class="popup-footer">
            <a
              class="open-gmaps"
              href="${escapeHtml(mapHref)}"
              target="_blank"
              rel="noopener noreferrer"
              data-lat="${escapeHtml(lat)}"
              data-lng="${escapeHtml(lng)}"
            >Open in Google Maps</a>
            ${mapyHref ? `
              <div>
                <a
                  href="${escapeHtml(mapyHref)}"
                  target="_blank"
                  rel="noopener noreferrer"
                >Open in Mapy.com</a>
              </div>
            ` : ''}
          </div>
        </div>
      `;
}
