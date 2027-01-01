// Types for the type check of the app modules (`npm run typecheck`, see tsconfig.json). Nothing here
// is loaded by the browser.
//
// The classic scripts in js/ (UMD helpers, offline store, consent, 3D view) put their API on
// `window`. These declarations describe what the app modules use of them; keep them in step with
// the scripts.

/** Offline route package as stored in IndexedDB (see docs/refactor/inventory.md). */
interface OfflineRoutePackage {
  id: string;
  createdAt: number;
  version: string;
  route: { gpxRaw: string; latlngs: number[][]; bbox: number[]; radius: number };
  view?: { center: number[]; zoom: number };
  filters?: { categories: string[]; regions: string[] };
  hiddenPoiIds?: string[];
  favoritePoiIds?: string[];
  /** Only stored when > 0 (see MunchiesRouteStateApi.hidePoisKmFields). */
  hidePoisStartKm?: number;
  hidePoisEndKm?: number;
  pois?: any[];
  mapTexture?: any;
  [key: string]: any;
}

interface OfflineRouteStore {
  /** `replace`: one saved route at a time (the localStorage fallback swaps the stored routes in one write). */
  saveOfflineRoute(pkg: OfflineRoutePackage, options?: { replace?: boolean }): Promise<boolean>;
  loadOfflineRoute(id: string): Promise<OfflineRoutePackage | null>;
  deleteOfflineRoute(id: string): Promise<boolean>;
  listOfflineRoutes(): Promise<OfflineRoutePackage[]>;
  migrateLegacySavedRoute(
    buildPackageFromRawGpx: (rawText: string) => Promise<OfflineRoutePackage | null>
  ): Promise<OfflineRoutePackage | null>;
}

/** js/route-state.js */
interface MunchiesRouteStateApi {
  BACKUP_TYPE: string;
  BACKUP_SCHEMA_VERSION: number;
  getPoiStableId(feature: any, datasetKey: string): string | null;
  sanitizeIdList(list: unknown): string[];
  /** Kilometres as typed ("2.5" or "2,5"), or null if the text is not a plain decimal number. */
  parseKmText(text: unknown): number | null;
  /** "Hide POIs in the first / last … km": a number >= 0 rounded to 0.1 km, anything else 0. */
  sanitizeHidePoisKm(value: unknown): number;
  /** The stored fields `hidePoisStartKm` / `hidePoisEndKm`, only those > 0. */
  hidePoisKmFields(startKm: unknown, endKm: unknown): { hidePoisStartKm?: number; hidePoisEndKm?: number };
  buildHiddenPoiSnapshot(point: any): any;
  createRouteBackup(input: any): any;
  parseRouteBackup(input: unknown): { ok: boolean; backup?: any; error?: string };
}

/** js/gpx-utils.js */
interface MunchiesGpxApi {
  KM_MARKER_INTERVALS: number[];
  MAX_KM_MARKERS: number;
  getElementsByLocalName(root: Document | Element, localName: string): Element[];
  parseGpxText(text: string): { points: { lat: number; lon: number }[]; [key: string]: any };
  buildGpxGeoJson(...args: any[]): any;
  getBaseKmMarkerIntervalForZoom(zoom: number): number;
  getKmMarkerIntervalForZoom(zoom: number, ...args: any[]): number;
}

/** js/map3d.js */
interface MunchiesMap3DApi {
  init(options: any): void;
  /** Opens the 3D view if the start URL asked for it (3d=1); called once the start view is set. */
  openFromUrl(): Promise<void>;
  open(): void;
  close(): void;
  isActive(): boolean;
  notifyDataChanged(): void;
  getShareParams(): Record<string, string> | null;
  getPoiCount(): number | null;
  getDisplayMode(): string;
  getMarkerCounts(): { poi: number; cluster: number };
}

interface RainRadarController {
  isActive(): boolean;
  [key: string]: any;
}

interface Window {
  // Shared with js/map3d.js and the e2e tests (see docs/refactor/inventory.md).
  map: L.Map;
  appState: Record<string, any>;
  rainRadar?: RainRadarController;

  offlineRouteStore?: OfflineRouteStore;
  MunchiesRouteState: MunchiesRouteStateApi;
  MunchiesGpx: MunchiesGpxApi;
  MunchiesMap3D?: MunchiesMap3DApi;
  MunchiesRainRadar: { createRainRadarController(leaflet: typeof L, map: L.Map, options: any): RainRadarController; [key: string]: any };
  MunchiesRainMotion: Record<string, any>;
  munchiesConsent?: { getChoice(): string | null; openSettings(): void; grant(): void; deny(): void };
  /** js/app/ui.js, put on window by js/app/main.js for js/offline-route-store.js. */
  showMapToast?(message: string): void;

  /** Set by js/boot.js before the first paint. */
  __isDarkTheme?: boolean;
  __themePreference?: string;
  /** Test hooks: shorter timeouts in the e2e tests. */
  __mmMotionRetryMs?: number;
  __mmLocationWatchTimeoutMs?: number;
  /** Old iOS detection. */
  MSStream?: unknown;
}

// Vendor globals without bundled types (loaded as classic scripts from vendor/).
declare const opening_hours: any;
declare const i18next: any;

// Flags the app stores on DOM elements.
interface Element {
  /** Popup favorite button: click handler attached (js/app/main.js). */
  __favoriteBound?: boolean;
  /** Popup Hide / Restore button: click handler attached (js/app/main.js). */
  __hideBound?: boolean;
  /** Popup Google Maps link: click handler attached (js/app/main.js). */
  __gmapsBound?: boolean;
}
interface HTMLElement {
  /** Map toast: timer that hides it again (js/app/ui.js). */
  _hideTimer?: ReturnType<typeof setTimeout>;
}
