// Category icons and marker/cluster icons.
import { DEFAULT_MARKER_ICON_SIZE, DEFAULT_MARKER_SIZE } from './config.js';
import { escapeHtml } from './util.js';
import { appState } from './state.js';
import { getBadgeType } from './badges.js';
import { categoryLabelMap } from './data.js';

const LAYER_ICON_CONFIG = {
  fast_food: {
    iconClass: 'fa-solid fa-burger',
    color: '#E53935',
    hoverColor: '#FF6F60',
    outlineColor: '#FF6F60',
    label: 'Fast Food'
  },
  toilets_public: { iconClass: 'fa-solid fa-toilet', color: '#2F80ED', label: 'Toilets' },
  drinking_water: { iconClass: 'fa-solid fa-droplet', color: '#56CCF2', label: 'Drinking Water' },
  shelters: { iconClass: 'fa-solid fa-campground', color: '#6FCF97', label: 'Shelter' },
  accommodation: {
    iconClass: 'fa-solid fa-bed',
    color: '#8A6A4F',
    hoverColor: '#8A6A4F',
    outlineColor: '#8A6A4F',
    label: 'Accommodation'
  },
  fuel: { iconClass: 'fa-solid fa-gas-pump', color: '#F2C94C', label: 'Fuel' },
  supermarkets: { iconClass: 'fa-solid fa-cart-shopping', color: '#9B51E0', label: 'Supermarkets' },
  // Door-closed uses an access/service metaphor for vending machines (not a food type).
  vending_snacks: {
    iconClass: 'fa-solid fa-door-closed',
    color: '#8E8A86',
    hoverColor: '#B7B2AD',
    outlineColor: '#B7B2AD',
    label: 'Vending (Snacks & Drinks)'
  },
  bakerys_cafes: { iconClass: 'fa-solid fa-mug-saucer', color: '#F2994A', label: 'Bakeries & Cafes' },
  kiosks: { iconClass: 'fa-solid fa-store', color: '#27AE60', label: 'Kiosks' },
  default: { iconClass: 'fa-solid fa-location-dot', color: '#6b7280', label: 'Points of Interest' }
};

export function resolveLayerKey(layerKey) {
  return layerKey || 'default';
}

function isAccommodationCamping(featureProps = {}) {
  const tourism = String(featureProps?.tourism || '').trim();
  return tourism === 'camp_site' || tourism === 'caravan_site';
}

function getLayerIconConfig(layerKey, featureProps) {
  const resolvedKey = resolveLayerKey(layerKey, featureProps);
  const baseConfig = LAYER_ICON_CONFIG[resolvedKey] || LAYER_ICON_CONFIG.default;
  if (resolvedKey === 'accommodation' && isAccommodationCamping(featureProps)) {
    return {
      key: resolvedKey,
      config: { ...baseConfig, iconClass: 'fa-solid fa-campground' }
    };
  }
  return {
    key: resolvedKey,
    config: baseConfig
  };
}

export function createCategoryIconElement(categoryId, size = 22, extraClass = '') {
  const { key, config } = getLayerIconConfig(categoryId);
  const el = document.createElement('span');
  el.className = ['cat-icon', extraClass].filter(Boolean).join(' ');
  if (key === 'drinking_water') el.classList.add('cat-icon--water');
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.color = config.color;
  el.style.fontSize = `${Math.round(size * 0.65)}px`;
  const icon = document.createElement('i');
  icon.className = config.iconClass;
  icon.setAttribute('aria-hidden', 'true');
  el.appendChild(icon);
  return el;
}

export function categoryIconHtml(categoryId, size = 22, extraClass = '') {
  const { key, config } = getLayerIconConfig(categoryId);
  const classes = ['cat-icon', extraClass];
  if (key === 'drinking_water') classes.push('cat-icon--water');
  const cls = classes.filter(Boolean).join(' ');
  const dim = `${size}px`;
  const fontSize = Math.round(size * 0.65);
  return `<span class="${cls}" style="width:${dim};height:${dim};color:${config.color};font-size:${fontSize}px;"><i class="${config.iconClass}" aria-hidden="true"></i></span>`;
}

const MARKER_ICON_CACHE = new Map();

export function markerLabel(layerKey, featureProps) {
  const { key, config } = getLayerIconConfig(layerKey, featureProps);
  return config.label || categoryLabelMap[key] || layerKey || 'Location';
}

export function getLayerMarkerIcon(layerKey, featureProps = {}, _options = {}) {
  const { key, config } = getLayerIconConfig(layerKey, featureProps);
  const size = config.size || DEFAULT_MARKER_SIZE;
  const iconSize = config.iconSize || DEFAULT_MARKER_ICON_SIZE;
  const badgeType = appState.showBadges ? getBadgeType(key, featureProps) : null;
  const iconClassKey = config.iconClass || '';
  const cacheKey = `${key}-${iconClassKey}-${size}-${iconSize}-${appState.showBadges ? 'badges' : 'nobadges'}-${badgeType || 'none'}`;
  if (MARKER_ICON_CACHE.has(cacheKey)) return MARKER_ICON_CACHE.get(cacheKey);
  const label = markerLabel(key, featureProps);
  const hoverColor = config.hoverColor || config.color;
  const outlineColor = config.outlineColor || 'rgba(255,255,255,0.25)';
  const badgeHtml = appState.showBadges && badgeType
    ? badgeType === 'twentyfour'
      ? '<span class="mm-badge mm-badge--247" title="Durchgehend geöffnet">24h</span>'
      : '<span class="mm-badge mm-badge--moon" title="Nach 21 Uhr geöffnet">🌙</span>'
    : '';
  const favoriteBadgeHtml = '<span class="mm-marker-favorite-badge" aria-hidden="true"><i class="fa-solid fa-star"></i></span>';
  const html = `
        <span class="mm-marker"
              style="--marker-color:${config.color};--marker-hover-color:${hoverColor};--marker-outline-color:${outlineColor};--marker-size:${size}px;--marker-icon-size:${iconSize}px;"
              role="img"
              aria-label="${escapeHtml(label)} marker"
              title="${escapeHtml(label)}">
          <i class="${config.iconClass}" aria-hidden="true"></i>
          ${favoriteBadgeHtml}
          ${badgeHtml}
        </span>
      `;
  const icon = L.divIcon({
    className: 'mm-marker-wrap',
    html,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2]
  });
  MARKER_ICON_CACHE.set(cacheKey, icon);
  return icon;
}

export function createClusterIcon(cluster) {
  const count = cluster.getChildCount();
  const sizeClass =
    count >= 100 ? 'cluster-icon--large' : count >= 25 ? 'cluster-icon--medium' : 'cluster-icon--small';
  const size = sizeClass === 'cluster-icon--large' ? 48 : sizeClass === 'cluster-icon--medium' ? 40 : 34;
  return L.divIcon({
    html: `<div class="cluster-icon ${sizeClass}"><span>${count}</span></div>`,
    className: 'cluster-icon-wrap',
    iconSize: L.point(size, size)
  });
}
