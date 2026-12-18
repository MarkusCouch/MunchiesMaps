// App-wide constants: storage keys, versions, endpoints, defaults and tuning values.

export const THEME_KEY = 'theme';
export const CLUSTER_THRESHOLD_KEY = 'clusterThreshold';
export const MIN_POI_ZOOM_KEY = 'minPoiZoom';
export const APP_VERSION = "0.5";
export const QUICK_FEEDBACK_ENDPOINT = "https://script.google.com/macros/s/AKfycbzewIElOyqoS0xeGWab6MWoCZq67qs9uKEEAVwJzMRWJDE5ebxZlNwESaZQnNP_pAKVAA/exec";
export const QUICK_FEEDBACK_RATE_LIMIT_MS = 60000;
export const QUICK_FEEDBACK_STORAGE_KEY = 'quickFeedbackLastSubmit';
export const INTRO_HIDE_KEY = 'munchiesMapsHideIntro';
export const OFFLINE_MAP_DETAIL_KEY = 'offlineMapDetail';
export const DEFAULT_OFFLINE_MAP_DETAIL = 'standard';
export const SHARE_SCHEMA_VERSION = "2";
export const SHARE_URL_UPDATE_DEBOUNCE_MS = 300;

export const DEFAULT_CLUSTER_THRESHOLD = 200;
export const DEFAULT_MIN_POI_ZOOM = 9;
export const MIN_POI_ZOOM_MIN = 6;
export const MIN_POI_ZOOM_MAX = 19;

export const DEFAULT_MARKER_SIZE = 30;
export const DEFAULT_MARKER_ICON_SIZE = 15;

export const DEFAULT_GPX_RADIUS_KM = 0.3;
const SAVED_GPX_ROUTE_KEY = 'munchiesmaps.savedGpxRoute';
export const OFFLINE_PACKAGE_VERSION = '1.2.0';
const OFFLINE_TILE_SNAPSHOT_DEFAULT = true;
export const OFFLINE_TILE_SNAPSHOT_ZOOM = 13;
export const OFFLINE_TILE_CORRIDOR_BUFFER_TILES = 1;
export const OFFLINE_TILE_SNAPSHOT_MAX_TOTAL_BYTES = 60 * 1024 * 1024;
export const OFFLINE_TILE_SNAPSHOT_MAX_TILE_BYTES = 600 * 1024;
export const OFFLINE_TILE_SNAPSHOT_BUFFER_RATIO = 0.15;
export const OFFLINE_TILE_SNAPSHOT_MIN_BUFFER_DEG = 0.01;
export const OFFLINE_CONTEXT_TILE_ZOOM = 10;
export const OFFLINE_CONTEXT_BBOX_BUFFER_RATIO = 0.35;
export const OFFLINE_CONTEXT_TILE_ENABLED = true;
export const OFFLINE_TILE_CACHE_NAME = 'munchiesmaps-offline-tiles-v1';
export const OFFLINE_TILE_PROVIDER = {
  id: 'osm-light',
  template: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  subdomains: ['a', 'b', 'c'],
  attribution: '&copy; OpenStreetMap contributors'
};
export const OFFLINE_MAP_DETAIL_PRESETS = {
  off: {
    enabled: false,
    snapshotZoom: null,
    corridorBufferTiles: 0,
    label: 'No map',
    description: 'Route and POIs only'
  },
  basic: {
    enabled: true,
    snapshotZoom: 12,
    corridorBufferTiles: OFFLINE_TILE_CORRIDOR_BUFFER_TILES,
    label: 'Low',
    description: 'Zoom 12, smaller offline package'
  },
  standard: {
    enabled: true,
    snapshotZoom: 13,
    corridorBufferTiles: OFFLINE_TILE_CORRIDOR_BUFFER_TILES,
    label: 'Medium',
    description: 'Zoom 13, balanced detail and storage'
  },
  high: {
    enabled: true,
    snapshotZoom: 14,
    corridorBufferTiles: OFFLINE_TILE_CORRIDOR_BUFFER_TILES,
    label: 'High',
    description: 'Zoom 14, higher detail and larger offline package'
  },
  very_high: {
    enabled: true,
    snapshotZoom: 16,
    corridorBufferTiles: OFFLINE_TILE_CORRIDOR_BUFFER_TILES,
    label: 'Very high',
    description: 'Zoom 16, maximum detail and largest offline package'
  }
};
export const GPX_KM_MARKER_INTERVAL_KM = 5;
const GPX_KM_MARKER_INTERVALS = window.MunchiesGpx.KM_MARKER_INTERVALS;
export const GPX_MAX_KM_MARKERS = window.MunchiesGpx.MAX_KM_MARKERS;
export const CLUSTER_DEBOUNCE_MS = 200;
export const GRID_CELL_SIZE = 0.05; // ~5km cells for viewport counting
export const MARKER_CACHE_LIMIT = 5000;
export const DATASET_LOAD_CONCURRENCY = 4;
const BACKGROUND_BATCH_SIZE_STATES = 2;
const BACKGROUND_RENDER_DEBOUNCE_MS = 250;
