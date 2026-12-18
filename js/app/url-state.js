// Share URL format: region/category encoding, reading and writing the URL, shared-view prompt.
import {
  DEFAULT_MIN_POI_ZOOM, MIN_POI_ZOOM_KEY, SHARE_SCHEMA_VERSION, SHARE_URL_UPDATE_DEBOUNCE_MS,
  THEME_KEY
} from './config.js';
import { debounce, setEquals } from './util.js';
import { map } from './map.js';
import { appState, filterState, regionManualModeById } from './state.js';
import { applyTheme } from './theme.js';
import { normalizeCountryCode, normalizeRegionId } from './regions.js';
import { manifestData } from './data.js';
import {
  clampMinPoiZoom, minPoiZoom, parseMinPoiZoom, setMinPoiZoomValue, syncMinPoiZoomInput,
  updateBadgeDependentToggles
} from './controls.js';

const STATE_CODE_TO_ID = {
  BW: 'Baden-Wuerttemberg',
  BY: 'Bayern',
  BE: 'Berlin',
  BB: 'Brandenburg',
  HB: 'Bremen',
  HH: 'Hamburg',
  HE: 'Hessen',
  MV: 'Mecklenburg-Vorpommern',
  NI: 'Niedersachsen',
  NW: 'Nordrhein-Westfalen',
  RP: 'Rheinland-Pfalz',
  SL: 'Saarland',
  SN: 'Sachsen',
  ST: 'Sachsen-Anhalt',
  SH: 'Schleswig-Holstein',
  TH: 'Thueringen'
};
let REGION_ORDER = {
  // ISO 3166-2 ids as used in resources/geojson/manifest.json. Same order as the former long ids
  // (de-baden-wuerttemberg … de-thueringen), so existing de:<mask> links keep their meaning.
  de: [
    'de-bw', 'de-by', 'de-be', 'de-bb', 'de-hb', 'de-hh', 'de-he', 'de-mv',
    'de-ni', 'de-nw', 'de-rp', 'de-sl', 'de-sn', 'de-st', 'de-sh', 'de-th'
  ],
  cz: [
    'cz-jihocesky', 'cz-jihomoravsky', 'cz-karlovarsky', 'cz-kralovehradecky', 'cz-liberecky', 'cz-moravskoslezsky',
    'cz-olomoucky', 'cz-pardubicky', 'cz-plzensky', 'cz-praha', 'cz-stredocesky', 'cz-ustecky', 'cz-vysocina', 'cz-zlinsky'
  ],
  ch: [
    'ch-aargau', 'ch-appenzell-ausserrhoden', 'ch-appenzell-innerrhoden', 'ch-basel-landschaft', 'ch-basel-stadt',
    'ch-bern', 'ch-fribourg', 'ch-geneve', 'ch-glarus', 'ch-graubuenden', 'ch-jura', 'ch-luzern', 'ch-neuchatel',
    'ch-nidwalden', 'ch-obwalden', 'ch-schaffhausen', 'ch-schwyz', 'ch-solothurn', 'ch-st-gallen', 'ch-thurgau',
    'ch-ticino', 'ch-uri', 'ch-valais', 'ch-vaud', 'ch-zug', 'ch-zurich'
  ],
  at: [
    'at-burgenland', 'at-karnten', 'at-niederosterreich', 'at-oberosterreich', 'at-salzburg',
    'at-steiermark', 'at-tirol', 'at-vorarlberg', 'at-wien'
  ],
  al: [
    'al-north', 'al-center', 'al-south'
  ],
  macedonia: [
    'macedonia'
  ],
  si: [
    'si031', 'si032', 'si033', 'si034', 'si035', 'si036',
    'si037', 'si038', 'si041', 'si042', 'si043', 'si044'
  ],
  hr: [
    'hr-osjecko-baranjska-zupanija', 'hr-vukovarsko-srijemska-zupanija', 'hr-brodsko-posavska-zupanija',
    'hr-viroviticko-podravska-zupanija', 'hr-pozesko-slavonska-zupanija', 'hr-sisacko-moslavacka-zupanija',
    'hr-bjelovarsko-bilogorska-zupanija', 'hr-medimurska-zupanija', 'hr-koprivnicko-krizevacka-zupanija',
    'hr-varazdinska-zupanija', 'hr-krapinsko-zagorska-zupanija', 'hr-grad-zagreb', 'hr-zagrebacka-zupanija',
    'hr-karlovacka-zupanija', 'hr-istarska-zupanija', 'hr-primorsko-goranska-zupanija', 'hr-licko-senjska-zupanija',
    'hr-zadarska-zupanija', 'hr-sibensko-kninska-zupanija', 'hr-splitsko-dalmatinska-zupanija',
    'hr-dubrovacko-neretvanska-zupanija'
  ],
  it: [
    'it-65', 'it-77', 'it-78', 'it-72', 'it-45', 'it-36', 'it-62', 'it-42', 'it-25', 'it-57',
    'it-67', 'it-21', 'it-75', 'it-88', 'it-82', 'it-52', 'it-32', 'it-55', 'it-23', 'it-34'
  ],
  fr: [
    'fr-cvl', 'fr-idf', 'fr-pdl', 'fr-pac', 'fr-20r', 'fr-bre', 'fr-976', 'fr-972',
    'fr-971', 'fr-ges', 'fr-ara', 'fr-bfc', 'fr-naq', 'fr-occ', 'fr-nor', 'fr-hdf'
  ],
  fi: [
    'fi-01', 'fi-02', 'fi-03', 'fi-04', 'fi-05', 'fi-06', 'fi-07', 'fi-08', 'fi-09', 'fi-10',
    'fi-11', 'fi-12', 'fi-13', 'fi-14', 'fi-15', 'fi-16', 'fi-17', 'fi-18', 'fi-19'
  ],
  pt: [
    'pt-01', 'pt-02', 'pt-03', 'pt-04', 'pt-05', 'pt-06', 'pt-07', 'pt-08', 'pt-09', 'pt-10',
    'pt-11', 'pt-12', 'pt-13', 'pt-14', 'pt-15', 'pt-16', 'pt-17', 'pt-18', 'pt-20', 'pt-30'
  ],
  pl: [
    'pl-02', 'pl-04', 'pl-06', 'pl-08', 'pl-10', 'pl-12', 'pl-14', 'pl-16',
    'pl-18', 'pl-20', 'pl-22', 'pl-24', 'pl-26', 'pl-28', 'pl-30', 'pl-32'
  ],
  bg: [
    'bg-01', 'bg-02', 'bg-03', 'bg-04', 'bg-05', 'bg-06', 'bg-07', 'bg-08', 'bg-09', 'bg-10',
    'bg-11', 'bg-12', 'bg-13', 'bg-14', 'bg-15', 'bg-16', 'bg-17', 'bg-18', 'bg-19', 'bg-20',
    'bg-21', 'bg-22', 'bg-23', 'bg-24', 'bg-25', 'bg-26', 'bg-27', 'bg-28'
  ],
  'bosnia-herzegovina': [
    'ba-brc', 'ba-bih', 'ba-srp'
  ],
  ro: [
    'ro-ab', 'ro-ag', 'ro-ar', 'ro-b', 'ro-bc', 'ro-bh', 'ro-bn', 'ro-br', 'ro-bt', 'ro-bv',
    'ro-bz', 'ro-cj', 'ro-cl', 'ro-cs', 'ro-ct', 'ro-cv', 'ro-db', 'ro-dj', 'ro-gj', 'ro-gl',
    'ro-gr', 'ro-hd', 'ro-hr', 'ro-if', 'ro-il', 'ro-is', 'ro-mh', 'ro-mm', 'ro-ms', 'ro-nt',
    'ro-ot', 'ro-ph', 'ro-sb', 'ro-sj', 'ro-sm', 'ro-sv', 'ro-tl', 'ro-tm', 'ro-tr', 'ro-vl',
    'ro-vn', 'ro-vs'
  ],
  rs: [
    'rs-00', 'rs-01', 'rs-02', 'rs-03', 'rs-04', 'rs-05', 'rs-06', 'rs-07', 'rs-08', 'rs-09',
    'rs-10', 'rs-11', 'rs-12', 'rs-13', 'rs-14', 'rs-15', 'rs-16', 'rs-17', 'rs-18', 'rs-19',
    'rs-20', 'rs-21', 'rs-22', 'rs-23', 'rs-24'
  ],
  tr: [
    'tr-01', 'tr-02', 'tr-03', 'tr-04', 'tr-05', 'tr-06', 'tr-07', 'tr-08', 'tr-09', 'tr-10',
    'tr-11', 'tr-12', 'tr-13', 'tr-14', 'tr-15', 'tr-16', 'tr-17', 'tr-18', 'tr-19', 'tr-20',
    'tr-21', 'tr-22', 'tr-23', 'tr-24', 'tr-25', 'tr-26', 'tr-27', 'tr-28', 'tr-29', 'tr-30',
    'tr-31', 'tr-32', 'tr-33', 'tr-34', 'tr-35', 'tr-36', 'tr-37', 'tr-38', 'tr-39', 'tr-40',
    'tr-41', 'tr-42', 'tr-43', 'tr-44', 'tr-45', 'tr-46', 'tr-47', 'tr-48', 'tr-49', 'tr-50',
    'tr-51', 'tr-52', 'tr-53', 'tr-54', 'tr-55', 'tr-56', 'tr-57', 'tr-58', 'tr-59', 'tr-60',
    'tr-61', 'tr-62', 'tr-63', 'tr-64', 'tr-65', 'tr-66', 'tr-67', 'tr-68', 'tr-69', 'tr-70',
    'tr-71', 'tr-72', 'tr-73', 'tr-74', 'tr-75', 'tr-76', 'tr-77', 'tr-78', 'tr-79', 'tr-80',
    'tr-81'
  ],
  ie: [
    'ie-c', 'ie-l', 'ie-m', 'ie-u'
  ],
  me: [
    'me'
  ],
  gb: [
    'gb-eng', 'gb-sct', 'gb-wls', 'gb-nir'
  ],
  kg: [
    'kg'
  ]
};
let REGION_COUNTRIES = Object.keys(REGION_ORDER);
const COUNTRY_URL_ALIASES = {
  de: 'de', germany: 'de', cz: 'cz', czechia: 'cz', pl: 'pl', poland: 'pl',
  ch: 'ch', switzerland: 'ch', at: 'at', austria: 'at', gb: 'gb', 'great-britain': 'gb', great_britain: 'gb',
  fr: 'fr', france: 'fr', it: 'it', italy: 'it', fi: 'fi', finland: 'fi', pt: 'pt', portugal: 'pt',
  bg: 'bg', bulgaria: 'bg', ro: 'ro', romania: 'ro', rs: 'rs', serbia: 'rs', tr: 'tr', turkey: 'tr',
  ie: 'ie', ireland: 'ie', me: 'me', montenegro: 'me', gr: 'gr', greece: 'gr', si: 'si', slovenia: 'si',
  hr: 'hr', croatia: 'hr', al: 'al', albania: 'al', be: 'be', belgium: 'be', dk: 'dk', denmark: 'dk',
  hu: 'hu', hungary: 'hu', lu: 'lu', luxembourg: 'lu', nl: 'nl', netherlands: 'nl', no: 'no', norway: 'no',
  se: 'se', sweden: 'se', es: 'es', spain: 'es', ba: 'ba', 'bosnia-herzegovina': 'ba', bosnia_herzegovina: 'ba',
  xk: 'xk', kosovo: 'xk', mk: 'mk', macedonia: 'mk', 'north-macedonia': 'mk', north_macedonia: 'mk',
  sk: 'sk', slowakei: 'sk', slovakia: 'sk',
  kg: 'kg', kyrgyzstan: 'kg'
};
const URL_COUNTRY_TO_REGION_ORDER_KEY = {
  ba: 'bosnia-herzegovina',
  mk: 'macedonia'
};
const URL_COUNTRY_ORDER = REGION_COUNTRIES
  .map((country) => canonicalUrlCountryCode(country))
  .filter((country, index, arr) => country && arr.indexOf(country) === index);

function normalizeUrlCountryToken(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-');
}
function canonicalUrlCountryCode(value) {
  const token = normalizeUrlCountryToken(value);
  const canonical = COUNTRY_URL_ALIASES[token] || '';
  if (!canonical) return '';
  const key = getRegionOrderKeyForUrlCountry(canonical);
  return Array.isArray(REGION_ORDER[key]) ? canonical : '';
}
function getRegionOrderKeyForUrlCountry(urlCountry) {
  return URL_COUNTRY_TO_REGION_ORDER_KEY[urlCountry] || urlCountry;
}

export function syncRegionOrderFromManifest(regions) {
  if (!Array.isArray(regions) || !regions.length) return;
  const nextOrder = { ...REGION_ORDER };
  regions.forEach((region) => {
    const countryCode = normalizeCountryCode(region?.country || region?.country_label);
    const regionId = normalizeRegionId(region?.id || region?.region);
    if (!countryCode || !regionId) return;
    if (!Array.isArray(nextOrder[countryCode])) nextOrder[countryCode] = [];
    if (!nextOrder[countryCode].includes(regionId)) nextOrder[countryCode].push(regionId);
  });
  REGION_ORDER = nextOrder;
  REGION_COUNTRIES = Object.keys(REGION_ORDER);
}

const CAT_CODE_TO_ID = {
  ff: 'fast_food',
  tp: 'toilets_public',
  dw: 'drinking_water',
  sh: 'shelters',
  ac: 'accommodation',
  fu: 'fuel',
  sm: 'supermarkets',
  vc: 'vending_snacks',
  bc: 'bakerys_cafes',
  ki: 'kiosks'
};

const CAT_ID_TO_CODE = Object.entries(CAT_CODE_TO_ID)
  .reduce((acc, [code, id]) => {
    acc[id] = code;
    return acc;
  }, {});

export function getMapState() {
  if (!window.map || typeof window.map.getCenter !== 'function') return null;
  const center = window.map.getCenter();
  if (!center) return null;
  return {
    zoom: window.map.getZoom(),
    center: { lat: center.lat, lng: center.lng }
  };
}

function getUrlParams() {
  return new URLSearchParams(window.location.search);
}

function toFixedCoord(n, digits = 5) {
  return Number(n).toFixed(digits);
}

function parseCsv(value) {
  return String(value || '').split(',').map((s) => s.trim()).filter(Boolean);
}

function getRegionOrder(country) {
  const urlCountry = canonicalUrlCountryCode(country);
  const key = getRegionOrderKeyForUrlCountry(urlCountry || String(country || '').toLowerCase());
  return Array.isArray(REGION_ORDER[key]) ? REGION_ORDER[key] : [];
}

function encodeActiveRegions(country, activeRegions) {
  const order = getRegionOrder(country);
  if (!order.length) return null;
  const selected = activeRegions instanceof Set ? activeRegions : new Set(activeRegions || []);
  const bitString = order.map((regionId) => (selected.has(regionId) ? '1' : '0')).join('');
  // BigInt: countries with more than 53 regions (e.g. Turkey, 81) exceed Number precision.
  return BigInt(`0b${bitString}`).toString(36);
}

function parseBase36BigInt(token) {
  let value = 0n;
  for (const char of token) {
    const digit = parseInt(char, 36);
    if (!Number.isFinite(digit)) return null;
    value = value * 36n + BigInt(digit);
  }
  return value;
}

function decodeActiveRegions(country, code) {
  const order = getRegionOrder(country);
  if (!order.length) return null;
  const token = String(code || '').trim().toLowerCase();
  if (!/^[0-9a-z]+$/.test(token)) return null;
  const value = parseBase36BigInt(token);
  if (value === null) return null;
  const bits = value.toString(2);
  if (bits.length > order.length) return null;
  const normalizedBits = bits.padStart(order.length, '0');
  const selected = new Set();
  normalizedBits.split('').forEach((bit, index) => {
    if (bit === '1') selected.add(order[index]);
  });
  return selected;
}

function getDefaultRegionStateByCountry() {
  return REGION_COUNTRIES.reduce((acc, country) => {
    acc[country] = new Set(getRegionOrder(country));
    return acc;
  }, {});
}

function normalizeRegionStateByUrlCountry(stateByCountry) {
  const normalized = {};
  for (const [rawCountry, selection] of Object.entries(stateByCountry || {})) {
    const urlCountry = canonicalUrlCountryCode(rawCountry);
    if (!urlCountry || !(selection instanceof Set)) continue;
    if (!(normalized[urlCountry] instanceof Set)) normalized[urlCountry] = new Set();
    selection.forEach((regionId) => normalized[urlCountry].add(regionId));
  }
  return normalized;
}

function serializeRegionStateByCountry(stateByCountry, { includeDefaults = false } = {}) {
  const normalized = normalizeRegionStateByUrlCountry(stateByCountry);
  const parts = [];
  URL_COUNTRY_ORDER.forEach((country) => {
    const selection = normalized[country];
    if (!(selection instanceof Set)) return;
    const defaultSet = new Set(getRegionOrder(country));
    if (!includeDefaults && (setEquals(selection, defaultSet) || selection.size === 0)) return;
    const encoded = encodeActiveRegions(country, selection);
    if (encoded && encoded !== '0') {
      parts.push(`${country}:${encoded}`);
    }
  });
  return parts.join(';');
}

export function parseRegionStateParam(value) {
  const result = {};
  const raw = String(value || '').trim();
  if (!raw) return result;
  const segments = raw.split(';').map((segment) => segment.trim()).filter(Boolean);
  segments.forEach((segment) => {
    const [countryRaw, codeRaw] = segment.split(':');
    const country = canonicalUrlCountryCode(countryRaw);
    if (!country || !codeRaw) return;
    const decoded = decodeActiveRegions(country, codeRaw);
    if (!(decoded instanceof Set)) return;
    const existing = result[country];
    if (!(existing instanceof Set)) {
      result[country] = decoded;
      return;
    }
    if (decoded.size === 0) return;
    decoded.forEach((regionId) => existing.add(regionId));
  });
  return result;
}

function readRegionStateFromUrl() {
  const params = getUrlParams();
  const version = params.get('v');
  const rawCompactState = params.get('s');
  if (version === SHARE_SCHEMA_VERSION && rawCompactState != null) {
    const parsedRegionState = parseRegionStateParam(rawCompactState);
    const presentCountries = REGION_COUNTRIES.filter((country) => parsedRegionState[country] instanceof Set);
    const missingCountries = REGION_COUNTRIES.filter((country) => !(parsedRegionState[country] instanceof Set));
    console.debug(
      '[url-region-state] source=new present=%o missing=%o defaults=%o',
      presentCountries,
      missingCountries,
      missingCountries
    );
    return {
      source: 'new',
      regionStateByCountry: parsedRegionState,
      shouldMigrate: missingCountries.length > 0
    };
  }

  const legacyRaw = firstParam(params, ['states', 's']);
  if (legacyRaw == null) {
    return {
      source: 'default',
      regionStateByCountry: {},
      shouldMigrate: false
    };
  }

  const tokens = parseCsv(legacyRaw);
  const ids = tokens.map((token) => STATE_CODE_TO_ID[token] || token);
  const legacyStateSet = new Set(ids);
  if (!legacyStateSet.size) {
    return {
      source: 'default',
      regionStateByCountry: {},
      shouldMigrate: false
    };
  }

  const legacyByCountry = {};
  let hasKnownRegion = false;
  REGION_COUNTRIES.forEach((country) => {
    const order = getRegionOrder(country);
    const nextSet = new Set(order.filter((id) => legacyStateSet.has(id)));
    if (nextSet.size > 0) {
      legacyByCountry[country] = nextSet;
      hasKnownRegion = true;
    }
  });
  if (!hasKnownRegion) {
    return {
      source: 'default',
      regionStateByCountry: {},
      shouldMigrate: false
    };
  }
  const presentCountries = REGION_COUNTRIES.filter((country) => legacyByCountry[country] instanceof Set);
  const missingCountries = REGION_COUNTRIES.filter((country) => !(legacyByCountry[country] instanceof Set));
  console.debug(
    '[url-region-state] source=legacy present=%o missing=%o defaults=%o',
    presentCountries,
    missingCountries,
    missingCountries
  );
  return {
    source: 'legacy',
    regionStateByCountry: legacyByCountry,
    shouldMigrate: true
  };
}

function writeRegionStateToUrl(regionStateByCountry, { replace = true, includeDefaults = false } = {}) {
  const url = new URL(window.location.href);
  const compact = serializeRegionStateByCountry(regionStateByCountry, { includeDefaults });
  url.searchParams.set('v', SHARE_SCHEMA_VERSION);
  if (compact) {
    url.searchParams.set('s', compact);
  } else {
    url.searchParams.delete('s');
  }
  url.searchParams.delete('states');
  if (replace) {
    const canonicalHref = url.toString();
    if (canonicalHref !== window.location.href) {
      window.history.replaceState(null, '', canonicalHref);
    }
  } else {
    window.history.pushState(null, '', url.toString());
  }
}

// Region state for URLs: only countries where the user switched regions on/off in the menu.
// Regions that are merely active because they are in the viewport ("auto") are not written –
// otherwise a reload or bookmark would freeze them and force every other region off.
function getManualRegionStateByCountry() {
  return REGION_COUNTRIES.reduce((acc, country) => {
    const order = getRegionOrder(country);
    if (!order.some((id) => regionManualModeById.has(id))) return acc;
    acc[country] = new Set(order.filter((id) => regionManualModeById.get(id) !== 'forcedOff'));
    return acc;
  }, {});
}

function getRegionStateByCountryFromSelectedStates(selectedStates) {
  const selected = selectedStates instanceof Set ? selectedStates : new Set(selectedStates || []);
  return REGION_COUNTRIES.reduce((acc, country) => {
    const order = getRegionOrder(country);
    const countrySet = new Set(order.filter((regionId) => selected.has(regionId)));
    acc[country] = countrySet;
    return acc;
  }, {});
}

export function runRegionStateSelfChecks() {
  const checks = [];
  REGION_COUNTRIES.forEach((country) => {
    const order = getRegionOrder(country);
    const allSelected = new Set(order);
    const encodedAll = encodeActiveRegions(country, allSelected);
    const decodedAll = decodeActiveRegions(country, encodedAll);
    checks.push(setEquals(allSelected, decodedAll));

    const encodedNone = encodeActiveRegions(country, new Set());
    const decodedNone = decodeActiveRegions(country, encodedNone);
    checks.push(setEquals(new Set(), decodedNone));

    const sample = new Set(order.filter((_, index) => index % 2 === 0));
    const encodedSample = encodeActiveRegions(country, sample);
    const decodedSample = decodeActiveRegions(country, encodedSample);
    checks.push(setEquals(sample, decodedSample));
  });
  checks.push(decodeActiveRegions('de', '***') === null);

  const migrationSample = parseRegionStateParam('de:1;cz:0');
  checks.push(migrationSample.de instanceof Set && migrationSample.cz instanceof Set);
  const duplicateAliasSample = parseRegionStateParam('de:0;germany:8');
  checks.push(encodeActiveRegions('de', duplicateAliasSample.de || new Set()) === '8');
  if (checks.some((ok) => !ok)) {
    console.warn('[url-region-state] self-check failed');
  }
}

function normalizeTheme(value) {
  const normalized = String(value || '').toLowerCase();
  if (normalized === 'd' || normalized === 'dark') return 'dark';
  if (normalized === 'l' || normalized === 'light') return 'light';
  return null;
}

function normalize01(value) {
  if (value === '1' || value === 1 || value === true) return true;
  if (value === '0' || value === 0 || value === false) return false;
  return null;
}

function firstParam(params, keys) {
  for (const key of keys) {
    const value = params.get(key);
    if (value != null && String(value).trim() !== '') {
      return value;
    }
  }
  return null;
}

function allIds(list) {
  return new Set((Array.isArray(list) ? list : []).map((item) => item.id).filter(Boolean));
}

export function defaultCategoryIds(list) {
  return new Set(
    (Array.isArray(list) ? list : [])
      .map((item) => item.id)
      .filter((id) => id && id !== 'accommodation')
  );
}

function boolTo01(value) {
  return value ? '1' : '0';
}

function readShareStateFromUrl() {
  const params = getUrlParams();
  const version = params.get('v');
  if (version && version !== '1' && version !== SHARE_SCHEMA_VERSION) {
    return {};
  }

  const state = {};
  const regionStateFromUrl = readRegionStateFromUrl();
  state.regionState = regionStateFromUrl;

  const lat = firstParam(params, ['a', 'lat']);
  const lng = firstParam(params, ['o', 'lng']);
  const zoom = firstParam(params, ['z', 'zoom']);
  if (lat !== null) state.lat = Number(lat);
  if (lng !== null) state.lng = Number(lng);
  if (zoom !== null) state.z = Number(zoom);

  const theme = normalizeTheme(firstParam(params, ['t', 'theme']));
  if (theme) state.theme = theme;

  const badges = normalize01(firstParam(params, ['b', 'badges']));
  if (badges !== null) state.b = badges;

  const hideNoBadges = normalize01(firstParam(params, ['h', 'hideNoBadges']));
  if (hideNoBadges !== null) state.h = hideNoBadges;

  const includeMissing = normalize01(firstParam(params, ['m', 'includeMissing']));
  if (includeMissing !== null) state.m = includeMissing;

  const poiZoom = firstParam(params, ['pz', 'minPoiZoom']);
  if (poiZoom !== null) state.pz = parseMinPoiZoom(poiZoom);

  const rawCategories = firstParam(params, ['c', 'categories']);
  if (rawCategories == null) {
    state.categories = null;
  } else {
    const tokens = parseCsv(rawCategories);
    const ids = tokens.map((token) => CAT_CODE_TO_ID[token] || token);
    state.categories = new Set(ids);
  }

  state.states = null;

  return state;
}

export function applyShareStateFromUrl(data) {
  const state = readShareStateFromUrl();
  regionManualModeById.clear();

  filterState.bundeslaender = allIds(data.regions);
  filterState.kategorien = defaultCategoryIds(data.categories);

  if (state.theme === 'light' || state.theme === 'dark') {
    const isDark = state.theme === 'dark';
    applyTheme(isDark);
    localStorage.setItem(THEME_KEY, state.theme);
    const toggle = document.getElementById('darkModeToggle');
    if (toggle) toggle.checked = isDark;
  }

  if (state.categories instanceof Set) {
    const validIds = allIds(data.categories);
    const nextSet = new Set(Array.from(state.categories).filter((id) => validIds.has(id)));
    if (nextSet.size > 0) {
      filterState.kategorien = nextSet;
    }
  }

  const regionSource = state.regionState || { source: 'default', regionStateByCountry: {}, shouldMigrate: false };
  if (regionSource.source !== 'default') {
    // Only countries that are explicitly part of the URL state are forced on/off. All other
    // regions stay in automatic (viewport) mode – previously every region missing from the URL
    // was forced off, which hid e.g. all of Germany when a link only mentioned cz/pl.
    const validIds = allIds(data.regions);
    const scopedIds = new Set();
    const selectedIds = new Set();
    REGION_COUNTRIES.forEach((country) => {
      const override = regionSource.regionStateByCountry?.[country];
      if (!(override instanceof Set)) return;
      getRegionOrder(country).forEach((id) => { if (validIds.has(id)) scopedIds.add(id); });
      override.forEach((id) => { if (validIds.has(id)) { scopedIds.add(id); selectedIds.add(id); } });
    });
    if (scopedIds.size > 0) {
      const nextSet = new Set(filterState.bundeslaender);
      scopedIds.forEach((id) => {
        if (selectedIds.has(id)) {
          nextSet.add(id);
          regionManualModeById.set(id, 'forcedOn');
        } else {
          nextSet.delete(id);
          regionManualModeById.set(id, 'forcedOff');
        }
      });
      filterState.bundeslaender = nextSet;
    }
  }

  const activeRegionsByCountry = REGION_COUNTRIES.reduce((acc, country) => {
    const order = getRegionOrder(country);
    acc[country] = order.filter((id) => filterState.bundeslaender.has(id)).length;
    return acc;
  }, {});
  console.debug('[url-region-state] active-regions-per-country=%o', activeRegionsByCountry);

  if (typeof state.b === 'boolean') {
    appState.showBadges = state.b;
    const toggle = document.getElementById('toggleBadges');
    if (toggle) toggle.checked = state.b;
    updateBadgeDependentToggles(state.b, false);
  }

  if (typeof state.h === 'boolean') {
    appState.hideNoBadges = state.h;
    const toggle = document.getElementById('toggleHideNoBadges');
    if (toggle) toggle.checked = state.h;
  }

  if (typeof state.m === 'boolean') {
    appState.includeMissingData = state.m;
    const toggle = document.getElementById('toggleIncludeMissingOH');
    if (toggle) toggle.checked = state.m;
  }

  if (Number.isFinite(state.pz)) {
    setMinPoiZoomValue(clampMinPoiZoom(state.pz));
    if (minPoiZoom === DEFAULT_MIN_POI_ZOOM) {
      localStorage.removeItem(MIN_POI_ZOOM_KEY);
    } else {
      localStorage.setItem(MIN_POI_ZOOM_KEY, String(minPoiZoom));
    }
    syncMinPoiZoomInput();
  }

  // A view at or below the POI zoom threshold shows no POIs at all. Such URLs usually come from
  // a reload or bookmark taken while zoomed out (e.g. in rain mode), not from a deliberate share,
  // so they are ignored and the app starts normally (own location / fallback view).
  const sharedViewShowsPois = Number.isFinite(state.z) && state.z > minPoiZoom;
  if (Number.isFinite(state.lat) && Number.isFinite(state.lng) && sharedViewShowsPois) {
    pendingSharedView = { lat: state.lat, lng: state.lng, z: state.z };
  } else {
    pendingSharedView = null;
  }

  if (regionSource.shouldMigrate) {
    const nextRegionState = getRegionStateByCountryFromSelectedStates(filterState.bundeslaender);
    writeRegionStateToUrl(nextRegionState, { replace: true, includeDefaults: false });
  }
}

export function buildShareUrl({ includeHash = false } = {}) {
  if (!window.map || typeof map.getCenter !== 'function') return window.location.href;
  const center = map.getCenter();
  const params = new URLSearchParams();
  params.set('v', SHARE_SCHEMA_VERSION);
  params.set('a', toFixedCoord(center.lat));
  params.set('o', toFixedCoord(center.lng));
  params.set('z', String(map.getZoom()));
  const theme = document.documentElement.dataset.theme === 'dark' ? 'd' : 'l';
  if (theme !== 'l') params.set('t', theme);
  if (appState.showBadges !== false) params.set('b', boolTo01(appState.showBadges));
  if (appState.hideNoBadges !== false) params.set('h', boolTo01(appState.hideNoBadges));
  if (appState.includeMissingData !== false) params.set('m', boolTo01(appState.includeMissingData));
  if (minPoiZoom !== DEFAULT_MIN_POI_ZOOM) params.set('pz', String(minPoiZoom));

  const regionStateByCountry = getManualRegionStateByCountry();
  const compactState = serializeRegionStateByCountry(regionStateByCountry);
  if (compactState) params.set('s', compactState);

  const defaultCategories = defaultCategoryIds(manifestData.categories);
  if (!setEquals(filterState.kategorien, defaultCategories)) {
    const tokens = Array.from(filterState.kategorien || [])
      .map((id) => CAT_ID_TO_CODE[id] || id)
      .sort();
    if (tokens.length) {
      params.set('c', tokens.join(','));
    }
  }
  const map3dParams = window.MunchiesMap3D?.getShareParams?.();
  if (map3dParams) {
    Object.entries(map3dParams).forEach(([key, value]) => params.set(key, value));
  }
  const base = window.location.origin + window.location.pathname;
  const hash = includeHash ? window.location.hash : '';
  return `${base}?${params.toString()}${hash}`;
}

export function updateUrlFromCurrentState({ replace = true } = {}) {
  if (!window.map || typeof map.getCenter !== 'function') return;
  // Rain mode zooms out to the arrow temporarily – never persist that view in the URL.
  if (window.rainRadar?.isActive?.()) return;
  const url = buildShareUrl();
  if (replace) {
    window.history.replaceState(null, '', url);
  }
}

export function updateSharedViewPromptVisibility() {
  const promptEl = document.getElementById('sharedViewPrompt');
  if (!promptEl) return;
  if (pendingSharedView && !pendingSharedViewSeen) {
    promptEl.style.display = 'block';
  } else {
    promptEl.style.display = 'none';
  }
}

export function setupSharedViewPrompt() {
  const promptEl = document.getElementById('sharedViewPrompt');
  const goBtn = document.getElementById('goSharedViewBtn');
  const dismissBtn = document.getElementById('dismissSharedViewBtn');
  if (!promptEl || !goBtn || !dismissBtn) return;

  goBtn.addEventListener('click', () => {
    if (!pendingSharedView || !map) return;
    map.setView([pendingSharedView.lat, pendingSharedView.lng], pendingSharedView.z, { animate: true });
    pendingSharedViewSeen = true;
    updateSharedViewPromptVisibility();
  });

  dismissBtn.addEventListener('click', () => {
    pendingSharedViewSeen = true;
    updateSharedViewPromptVisibility();
  });
}
export let pendingSharedView = null;
export let pendingSharedViewSeen = false;
export function setPendingSharedViewSeen(value) { pendingSharedViewSeen = value; }

export function hasPendingSharedView() {
  return Boolean(
    pendingSharedView &&
    Number.isFinite(pendingSharedView.lat) &&
    Number.isFinite(pendingSharedView.lng) &&
    Number.isFinite(pendingSharedView.z)
  );
}
export const debouncedUrlUpdate = debounce(() => updateUrlFromCurrentState({ replace: true }), SHARE_URL_UPDATE_DEBOUNCE_MS);
