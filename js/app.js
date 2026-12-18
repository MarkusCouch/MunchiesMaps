const qs = (selector, root = document) => root.querySelector(selector);
const qsa = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const on = (el, event, handler, options) => el && el.addEventListener(event, handler, options);
if (!window.L || typeof L.map !== 'function' || typeof L.marker !== 'function' || typeof L.divIcon !== 'function') {
  document.body.innerHTML = '<div class="app-fallback"><div class="app-fallback__card"><strong>Map libraries unavailable.</strong><p>Please reload and try again.</p></div></div>';
  throw new Error('Leaflet unavailable or incomplete');
}

if (typeof L.markerClusterGroup !== 'function') {
  document.body.innerHTML = '<div class="app-fallback"><div class="app-fallback__card"><strong>Map libraries unavailable.</strong><p>Please reload and try again.</p></div></div>';
  throw new Error('Leaflet.markercluster unavailable or incomplete');
}

const THEME_KEY = 'theme';
const CLUSTER_THRESHOLD_KEY = 'clusterThreshold';
const MIN_POI_ZOOM_KEY = 'minPoiZoom';
const APP_VERSION = "0.5";
const QUICK_FEEDBACK_ENDPOINT = "https://script.google.com/macros/s/AKfycbzewIElOyqoS0xeGWab6MWoCZq67qs9uKEEAVwJzMRWJDE5ebxZlNwESaZQnNP_pAKVAA/exec";
const QUICK_FEEDBACK_RATE_LIMIT_MS = 60000;
const QUICK_FEEDBACK_STORAGE_KEY = 'quickFeedbackLastSubmit';
const INTRO_HIDE_KEY = 'munchiesMapsHideIntro';
const OFFLINE_MAP_DETAIL_KEY = 'offlineMapDetail';
const DEFAULT_OFFLINE_MAP_DETAIL = 'standard';
const SHARE_SCHEMA_VERSION = "2";
const SHARE_URL_UPDATE_DEBOUNCE_MS = 300;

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
const REGION_UI_GROUPS = {
  al: [
    {
      id: 'al-default',
      label: null,
      regionIds: ['al-north', 'al-center', 'al-south']
    }
  ],
  ro: [
    {
      id: 'ro-transylvania-center',
      label: 'Transsilvanien / Zentrum',
      regionIds: ['ro-ab', 'ro-bn', 'ro-bv', 'ro-cj', 'ro-cv', 'ro-hr', 'ro-hd', 'ro-mm', 'ro-ms', 'ro-sb', 'ro-sj', 'ro-sm']
    },
    {
      id: 'ro-west-banat-crisana',
      label: 'Westen / Banat / Crișana',
      regionIds: ['ro-ar', 'ro-bh', 'ro-cs', 'ro-tm']
    },
    {
      id: 'ro-moldavia',
      label: 'Moldau',
      regionIds: ['ro-bc', 'ro-bt', 'ro-is', 'ro-nt', 'ro-sv', 'ro-vn', 'ro-vs', 'ro-gl']
    },
    {
      id: 'ro-wallachia-south',
      label: 'Walachei / Süden',
      regionIds: ['ro-ag', 'ro-br', 'ro-bz', 'ro-cl', 'ro-db', 'ro-dj', 'ro-gj', 'ro-gr', 'ro-il', 'ro-mh', 'ro-ot', 'ro-ph', 'ro-tr', 'ro-vl']
    },
    {
      id: 'ro-bucharest-ilfov',
      label: 'Bukarest / Ilfov',
      regionIds: ['ro-b', 'ro-if']
    },
    {
      id: 'ro-dobrogea-black-sea',
      label: 'Dobrudscha / Schwarzmeerraum',
      regionIds: ['ro-ct', 'ro-tl']
    }
  ],
  rs: [
    {
      id: 'rs-belgrade',
      label: 'Belgrade',
      regionIds: ['rs-00']
    },
    {
      id: 'rs-vojvodina',
      label: 'Vojvodina',
      regionIds: ['rs-01', 'rs-02', 'rs-03', 'rs-04', 'rs-05', 'rs-06', 'rs-07']
    },
    {
      id: 'rs-west-central-serbia',
      label: 'West & Central Serbia',
      regionIds: ['rs-08', 'rs-09', 'rs-10', 'rs-12', 'rs-13', 'rs-16', 'rs-17', 'rs-19']
    },
    {
      id: 'rs-eastern-serbia',
      label: 'Eastern Serbia',
      regionIds: ['rs-11', 'rs-14', 'rs-15', 'rs-22']
    },
    {
      id: 'rs-southern-serbia',
      label: 'Southern Serbia',
      regionIds: ['rs-18', 'rs-20', 'rs-21', 'rs-23', 'rs-24']
    }
  ],
  tr: [
    {
      id: 'tr-marmara',
      label: 'Marmara',
      regionIds: ['tr-10', 'tr-16', 'tr-17', 'tr-22', 'tr-34', 'tr-39', 'tr-41', 'tr-54', 'tr-59', 'tr-77']
    },
    {
      id: 'tr-aegean',
      label: 'Ägäis',
      regionIds: ['tr-03', 'tr-09', 'tr-20', 'tr-35', 'tr-43', 'tr-45', 'tr-48', 'tr-64']
    },
    {
      id: 'tr-mediterranean',
      label: 'Mittelmeer',
      regionIds: ['tr-07', 'tr-15', 'tr-27', 'tr-31', 'tr-32', 'tr-33', 'tr-46', 'tr-79', 'tr-80']
    },
    {
      id: 'tr-central-anatolia',
      label: 'Zentralanatolien',
      regionIds: ['tr-06', 'tr-18', 'tr-26', 'tr-38', 'tr-40', 'tr-42', 'tr-50', 'tr-51', 'tr-58', 'tr-66', 'tr-68', 'tr-70', 'tr-71']
    },
    {
      id: 'tr-black-sea',
      label: 'Schwarzmeerregion',
      regionIds: ['tr-05', 'tr-08', 'tr-14', 'tr-19', 'tr-28', 'tr-29', 'tr-37', 'tr-53', 'tr-55', 'tr-57', 'tr-60', 'tr-61', 'tr-67', 'tr-69', 'tr-74', 'tr-78', 'tr-81']
    },
    {
      id: 'tr-eastern-anatolia',
      label: 'Ostanatolien',
      regionIds: ['tr-04', 'tr-12', 'tr-13', 'tr-23', 'tr-24', 'tr-25', 'tr-30', 'tr-36', 'tr-44', 'tr-49', 'tr-62', 'tr-65', 'tr-75', 'tr-76']
    },
    {
      id: 'tr-southeastern-anatolia',
      label: 'Südostanatolien',
      regionIds: ['tr-01', 'tr-02', 'tr-21', 'tr-47', 'tr-56', 'tr-63', 'tr-72', 'tr-73']
    }
  ]
};

function syncRegionOrderFromManifest(regions) {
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
const INTRO_TITLE = 'Munchies Maps - Alpha 0.5';
const INTRO_PARAGRAPHS_TOP = [
  'Munchies Maps is an early-stage, community-driven map with a special focus on POIs for cyclists of all kind.',
  'It was originally built with nightride-stops in mind, but it turned out to be also pretty useful for daytime rides, touring, bikepacking, brevets and long-distance cycling.',
  'Feedback from real-world use is highly appreciated and helps improve data quality, usability and future features.',
  'The project is designed as a practical reference tool rather than a routing or navigation app. It is actively developed and already usable, but it is still in Alpha. Features, data coverage and behavior may change at any time.'
];
const INTRO_DATA_TITLE = 'Data & reliability';
const INTRO_DATA_TEXT = [
  'Munchies Maps uses data from OpenStreetMap and other community-maintained sources.',
  'Because this data depends on local contributions and tagging quality, individual points of interest may be missing, incomplete, outdated or wrong.',
  'Please treat this map as a helpful guide, not a guarantee, especially at night. If you rely on a specific POI for your ride, it is always a good idea to double-check before you go.',
  'Map data is based on © OpenStreetMap contributors and licensed under the Open Database License (ODbL).'
];
const INTRO_FIRST_UPDATE_TITLE = 'First Major Update 🎉';
const INTRO_FIRST_UPDATE_TEXT = 'With the first major update, Munchies Maps now includes most European countries and is no longer limited to the first pilot regions. You can explore night-friendly points of interest across a much wider area, filter them by category, region and night availability, and save routes for later use.';

const INTRO_TODAY_TITLE = 'What works today:';
const INTRO_TODAY_BULLETS = [
  'Night-friendly points of interest such as food, fuel, water, toilets, shelters, accommodation and vending',
  'Coverage for most European countries',
  'Filters for categories, countries, regions and night availability',
  'Option to include POIs with missing or unknown opening hours',
  'GPX import and export of POI-enriched GPX files for common bike computers and ride apps',
  'Route saving for later use',
  'Offline capabilities',
  'Open any POI directly in Google Maps for navigation',
  'Open shelters in Mapy.com for additional details and direct routing',
  'Dark mode and mobile-friendly interface',
  'Community feedback via the built-in feedback form'
];

function shouldShowIntro() {
  return localStorage.getItem(INTRO_HIDE_KEY) !== 'true';
}

function buildIntroPopup() {
  const backdrop = document.createElement('div');
  backdrop.className = 'intro-backdrop';
  backdrop.setAttribute('role', 'presentation');

  const modal = document.createElement('div');
  modal.className = 'intro-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Munchies Maps intro');

  const body = document.createElement('div');
  body.className = 'intro-body';

  const appendParagraph = (text) => {
    const p = document.createElement('p');
    p.textContent = text;
    body.appendChild(p);
  };

  const appendStrongLine = (text) => {
    const p = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = text;
    p.appendChild(strong);
    body.appendChild(p);
  };

  const heading = document.createElement('h1');
  heading.textContent = INTRO_TITLE;
  body.appendChild(heading);

  INTRO_PARAGRAPHS_TOP.forEach((paragraph) => appendParagraph(paragraph));

  appendStrongLine(INTRO_DATA_TITLE);
  INTRO_DATA_TEXT.forEach((paragraph) => appendParagraph(paragraph));

  appendStrongLine(INTRO_FIRST_UPDATE_TITLE);
  appendParagraph(INTRO_FIRST_UPDATE_TEXT);

  appendStrongLine(INTRO_TODAY_TITLE);
  const todayList = document.createElement('ul');
  INTRO_TODAY_BULLETS.forEach((item) => {
    const li = document.createElement('li');
    li.textContent = item;
    todayList.appendChild(li);
  });
  body.appendChild(todayList);


  const actions = document.createElement('div');
  actions.className = 'intro-actions';

  const checkboxLabel = document.createElement('label');
  checkboxLabel.setAttribute('for', 'introDoNotShow');

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.id = 'introDoNotShow';
  checkboxLabel.appendChild(checkbox);
  checkboxLabel.appendChild(document.createTextNode('Do not show this again'));

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = 'Close';

  actions.appendChild(checkboxLabel);
  actions.appendChild(closeBtn);

  modal.appendChild(body);
  modal.appendChild(actions);
  backdrop.appendChild(modal);

  return { backdrop, modal, checkbox, closeBtn };
}

function setupIntroPopup() {
  if (!shouldShowIntro()) return;
  const { backdrop, modal, checkbox, closeBtn } = buildIntroPopup();
  const previousFocus = document.activeElement;

  const focusableElements = () => {
    return Array.from(modal.querySelectorAll('button, input, [href], [tabindex]:not([tabindex="-1"])'))
      .filter((el) => !el.hasAttribute('disabled'));
  };

  const trapFocus = (event) => {
    if (event.key !== 'Tab') return;
    const items = focusableElements();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const closePopup = (storePreference) => {
    if (storePreference && checkbox.checked) {
      localStorage.setItem(INTRO_HIDE_KEY, 'true');
    }
    document.removeEventListener('keydown', handleKeydown);
    backdrop.remove();
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
  };

  const handleKeydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closePopup(false);
      return;
    }
    trapFocus(event);
  };

  closeBtn.addEventListener('click', () => closePopup(true));
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) {
      closePopup(true);
    }
  });
  modal.addEventListener('click', (event) => event.stopPropagation());
  document.addEventListener('keydown', handleKeydown);

  document.body.appendChild(backdrop);
  const focusables = focusableElements();
  if (focusables.length) {
    focusables[0].focus();
  } else {
    modal.focus();
  }
}

const DEFAULT_CLUSTER_THRESHOLD = 200;
const DEFAULT_MIN_POI_ZOOM = 9;
const MIN_POI_ZOOM_MIN = 6;
const MIN_POI_ZOOM_MAX = 19;

const DEFAULT_MARKER_SIZE = 30;
const DEFAULT_MARKER_ICON_SIZE = 15;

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

function resolveLayerKey(layerKey) {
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

function escapeText(value, { xml = false } = {}) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, xml ? '&apos;' : '&#39;');
}

const escapeHtml = (value) => escapeText(value);
const escapeXml = (value) => escapeText(value, { xml: true });

function createCategoryIconElement(categoryId, size = 22, extraClass = '') {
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

function categoryIconHtml(categoryId, size = 22, extraClass = '') {
  const { key, config } = getLayerIconConfig(categoryId);
  const classes = ['cat-icon', extraClass];
  if (key === 'drinking_water') classes.push('cat-icon--water');
  const cls = classes.filter(Boolean).join(' ');
  const dim = `${size}px`;
  const fontSize = Math.round(size * 0.65);
  return `<span class="${cls}" style="width:${dim};height:${dim};color:${config.color};font-size:${fontSize}px;"><i class="${config.iconClass}" aria-hidden="true"></i></span>`;
}

let categoryLabelMap = {};

let baseLayers = null;
let activeBaseLayer = null;

function applyTheme(isDark) {
  const nextIsDark = isDark === true;
  const next = nextIsDark ? 'dark' : 'light';
  document.documentElement.classList.toggle('theme-dark', nextIsDark);
  document.documentElement.dataset.theme = next;
  window.__isDarkTheme = nextIsDark;
  updateMapTheme(next);
}

function updateMapTheme(theme) {
  if (!window.map || !baseLayers) return;
  if (navigator.onLine === false || window.appState?.isOfflineMode === true) {
    if (activeBaseLayer && map.hasLayer(activeBaseLayer)) {
      map.removeLayer(activeBaseLayer);
    }
    activeBaseLayer = null;
    return;
  }
  const target = theme === 'dark' ? 'dark' : 'light';
  const nextLayer = baseLayers[target];
  if (!nextLayer) return;

  if (activeBaseLayer && activeBaseLayer !== nextLayer) {
    map.removeLayer(activeBaseLayer);
  }

  if (!map.hasLayer(nextLayer)) {
    nextLayer.addTo(map);
  }
  if (typeof nextLayer.bringToBack === 'function') {
    nextLayer.bringToBack();
  }
  activeBaseLayer = nextLayer;
}

function setupThemeToggle() {
  const toggle = document.getElementById('darkModeToggle');
  if (!toggle) return;
  const initial = document.documentElement.dataset.theme === 'dark';
  toggle.checked = initial;

  toggle.addEventListener('change', () => {
    const isDark = toggle.checked;
    applyTheme(isDark);
    localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    if (typeof debouncedUrlUpdate === 'function') {
      debouncedUrlUpdate();
    }
  });
}

function setAppVersion() {
  const versionEl = document.getElementById('appVersion');
  if (versionEl) versionEl.textContent = APP_VERSION;
}

function getMapState() {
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

function parseRegionStateParam(value) {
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

function runRegionStateSelfChecks() {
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

function defaultCategoryIds(list) {
  return new Set(
    (Array.isArray(list) ? list : [])
      .map((item) => item.id)
      .filter((id) => id && id !== 'accommodation')
  );
}

function setEquals(a, b) {
  if (!(a instanceof Set) || !(b instanceof Set)) return false;
  if (a.size !== b.size) return false;
  for (const value of a) {
    if (!b.has(value)) return false;
  }
  return true;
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

function applyShareStateFromUrl(data) {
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
    minPoiZoom = clampMinPoiZoom(state.pz);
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

function buildShareUrl({ includeHash = false } = {}) {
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

function updateUrlFromCurrentState({ replace = true } = {}) {
  if (!window.map || typeof map.getCenter !== 'function') return;
  // Rain mode zooms out to the arrow temporarily – never persist that view in the URL.
  if (window.rainRadar?.isActive?.()) return;
  const url = buildShareUrl();
  if (replace) {
    window.history.replaceState(null, '', url);
  }
}

async function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-1000px';
  textarea.style.left = '-1000px';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

function showMapToast(message) {
  const toastEl = document.getElementById('mapToast');
  if (!toastEl) return;
  toastEl.textContent = message || '';
  toastEl.classList.toggle('is-visible', Boolean(message));
  if (toastEl._hideTimer) clearTimeout(toastEl._hideTimer);
  if (message) {
    toastEl._hideTimer = setTimeout(() => {
      toastEl.textContent = '';
      toastEl.classList.remove('is-visible');
    }, 2000);
  }
}

const sharePopoverState = {
  copyStatus: 'idle',
  copyMessage: '',
  hideTimer: null
};

function clearSharePopoverStatus() {
  const statusEl = document.getElementById('shareLinkStatus');
  if (!statusEl) return;
  if (sharePopoverState.hideTimer) {
    clearTimeout(sharePopoverState.hideTimer);
    sharePopoverState.hideTimer = null;
  }
  sharePopoverState.copyStatus = 'idle';
  sharePopoverState.copyMessage = '';
  statusEl.textContent = '';
  statusEl.classList.add('is-hidden');
  statusEl.removeAttribute('data-status');
}

function setSharePopoverStatus(status, message) {
  const statusEl = document.getElementById('shareLinkStatus');
  if (!statusEl) return;
  if (sharePopoverState.hideTimer) {
    clearTimeout(sharePopoverState.hideTimer);
    sharePopoverState.hideTimer = null;
  }
  sharePopoverState.copyStatus = status;
  sharePopoverState.copyMessage = message || '';
  statusEl.textContent = sharePopoverState.copyMessage;
  statusEl.classList.toggle('is-hidden', !sharePopoverState.copyMessage);
  if (status && status !== 'idle') {
    statusEl.dataset.status = status === 'error' ? 'error' : 'success';
  } else {
    statusEl.removeAttribute('data-status');
  }
  if (sharePopoverState.copyMessage) {
    sharePopoverState.hideTimer = setTimeout(() => {
      clearSharePopoverStatus();
    }, 2000);
  }
}

function updateSharePopoverGpxState() {
  const helper = document.getElementById('shareGpxHelper');
  if (!helper) return;
  const hasGpx = Boolean(appState.hasImportedGpx);
  helper.classList.toggle('is-hidden', hasGpx);
}

function setSharePopoverOpen(isOpen) {
  const popover = document.getElementById('sharePopover');
  const button = document.getElementById('shareMainBtn');
  if (!popover || !button) return;
  popover.classList.toggle('is-open', isOpen);
  popover.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
  button.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  if (isOpen) {
    updateSharePopoverGpxState();
  } else {
    clearSharePopoverStatus();
  }
}

async function handleShareLinkAction() {
  try {
    const url = buildShareUrl();
    updateUrlFromCurrentState({ replace: true });
    await copyToClipboard(url);
    setSharePopoverStatus('success', 'Link copied.');
  } catch (err) {
    setSharePopoverStatus('error', 'Copy failed.');
  }
}

function exportPoisWithGpx() {
  const visiblePois = collectVisiblePoisForExport();
  const xml = buildGpxExport(appState.gpxTrackLatLngs, visiblePois);
  downloadGpxExport(xml);
  return visiblePois.length;
}

function handleExportPoisWithGpx() {
  const hasGpx = Boolean(appState.hasImportedGpx);
  if (!hasGpx) {
    showMapToast('Import a GPX first.');
    openGpxImportUI();
    return;
  }
  const exportedCount = exportPoisWithGpx();
  if (exportedCount > 0) {
    showMapToast('POIs exported to GPX.');
  } else {
    showMapToast('Route exported without POIs.');
  }
}

function openGpxImportUI() {
  setDrawerState(true);
  const gpxHeader = qs('.accordion-header[data-target="gpxBody"]');
  const gpxBody = qs('#gpxBody');
  if (gpxBody && gpxHeader) {
    gpxBody.classList.add('open');
    gpxHeader.setAttribute('aria-expanded', 'true');
  }
  const gpxSection = qs('#gpxSection');
  if (gpxSection) {
    gpxSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function setupSharePopover() {
  const button = document.getElementById('shareMainBtn');
  const popover = document.getElementById('sharePopover');
  const shareAction = document.getElementById('shareLinkAction');
  const exportAction = document.getElementById('exportGpxAction');
  if (!button || !popover || !shareAction || !exportAction) return;

  button.addEventListener('click', (event) => {
    event.stopPropagation();
    const isOpen = popover.classList.contains('is-open');
    setSharePopoverOpen(!isOpen);
  });

  document.addEventListener('click', (event) => {
    if (!popover.classList.contains('is-open')) return;
    if (popover.contains(event.target) || button.contains(event.target)) return;
    setSharePopoverOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && popover.classList.contains('is-open')) {
      setSharePopoverOpen(false);
    }
  });

  shareAction.addEventListener('click', async () => {
    await handleShareLinkAction();
  });

  exportAction.addEventListener('click', () => {
    handleExportPoisWithGpx();
    setSharePopoverOpen(false);
  });
}

function updateSharedViewPromptVisibility() {
  const promptEl = document.getElementById('sharedViewPrompt');
  if (!promptEl) return;
  if (pendingSharedView && !pendingSharedViewSeen) {
    promptEl.style.display = 'block';
  } else {
    promptEl.style.display = 'none';
  }
}

function setupSharedViewPrompt() {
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

function setQuickFeedbackStatus(statusEl, message, tone) {
  if (!statusEl) return;
  statusEl.textContent = message || '';
  statusEl.classList.toggle('is-visible', Boolean(message));
  if (tone) {
    statusEl.dataset.status = tone;
  } else {
    delete statusEl.dataset.status;
  }
}

function payloadToFormData(payload) {
  const flattened = {
    message: payload.message || '',
    page_url: payload.page_url || '',
    timestamp_iso: payload.timestamp_iso || '',
    user_agent: payload.user_agent || '',
    map_state: payload.map_state ? JSON.stringify(payload.map_state) : '',
    app_version: payload.app_version || ''
  };
  return new URLSearchParams(flattened).toString();
}

async function sendQuickFeedback(payload) {
  if (!QUICK_FEEDBACK_ENDPOINT || QUICK_FEEDBACK_ENDPOINT.includes('<PUT_YOUR_ENDPOINT_HERE>')) {
    throw new Error('Feedback endpoint not configured.');
  }

  await fetch(QUICK_FEEDBACK_ENDPOINT, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: payloadToFormData(payload)
  });

  // With no-cors the response is opaque; treat "no exception thrown" as success.
  return true;
}

function setupQuickFeedbackForm() {
  const form = document.getElementById('quickFeedbackForm');
  if (!form) return;
  const messageEl = document.getElementById('quickFeedbackMessage');
  const statusEl = document.getElementById('quickFeedbackStatus');
  const sendBtn = document.getElementById('quickFeedbackSend');
  const honeypotEl = document.getElementById('quickFeedbackHoneypot');

  const setStatus = (message, tone) => setQuickFeedbackStatus(statusEl, message, tone);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (honeypotEl && honeypotEl.value.trim()) {
      return;
    }

    const message = (messageEl?.value || '').trim();
    if (!message) {
      setStatus('Please enter feedback.', 'error');
      return;
    }

    const lastSubmit = Number(localStorage.getItem(QUICK_FEEDBACK_STORAGE_KEY) || 0);
    const now = Date.now();
    if (now - lastSubmit < QUICK_FEEDBACK_RATE_LIMIT_MS) {
      setStatus('Please wait a minute before sending more feedback.', 'error');
      return;
    }

    const payload = {
      message,
      page_url: window.location.href,
      timestamp_iso: new Date().toISOString(),
      user_agent: navigator.userAgent,
      map_state: getMapState(),
      app_version: APP_VERSION
    };

    if (sendBtn) sendBtn.disabled = true;
    setStatus('', '');

    let success = false;
    try {
      await sendQuickFeedback(payload);
      success = true;
    } catch (err) {
      success = false;
    }

    if (success) {
      localStorage.setItem(QUICK_FEEDBACK_STORAGE_KEY, String(Date.now()));
      if (messageEl) messageEl.value = '';
      setStatus('Thanks — feedback received.', 'success');
      setTimeout(() => {
        if (sendBtn) sendBtn.disabled = false;
      }, 1200);
    } else {
      setStatus('Could not send. Please try again.', 'error');
      if (sendBtn) sendBtn.disabled = false;
    }
  });
}

  const map = L.map('map', { zoomControl: true, preferCanvas: true });
  window.map = map;
  const gpxKilometerMarkerLayer = L.layerGroup().addTo(map);

const FALLBACK_VIEW = { center: [52.52, 13.405], zoom: 11 };
// Ensure the map has an initial view before any custom layers render.
map.setView(FALLBACK_VIEW.center, FALLBACK_VIEW.zoom);

map.on('popupopen', (e) => {
  const popupEl = e.popup && e.popup.getElement ? e.popup.getElement() : null;
  if (!popupEl) return;
  const hideActionBtn = popupEl.querySelector('.popup-hide-pill');
  if (hideActionBtn) {
    hideActionBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const poiId = hideActionBtn.getAttribute('data-poi-id');
      const action = hideActionBtn.getAttribute('data-action');
      if (!poiId) return;
      if (action === 'restore') poiVisibilityState.hiddenPoiIds.delete(poiId);
      else poiVisibilityState.hiddenPoiIds.add(poiId);
      poiVisibilityState.unsavedChanges = true;
      map.closePopup();
      applyCurrentMapFiltersAndClustering({ reason: 'popup-hide-toggle' });
    });
  }
  const favoriteBtn = popupEl.querySelector('.popup-favorite-toggle');
  if (favoriteBtn && !favoriteBtn.__favoriteBound) {
    favoriteBtn.__favoriteBound = true;
    favoriteBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const poiId = favoriteBtn.getAttribute('data-poi-id');
      if (!poiId) return;
      const isFavorite = togglePoiFavorite(poiId);
      updatePopupFavoriteButtonState(favoriteBtn, isFavorite);
      applyCurrentMapFiltersAndClustering({ reason: 'popup-favorite-toggle' });
    });
  }
  const link = popupEl.querySelector('a.open-gmaps');
  if (!link) return;

  if (link.__gmapsBound) return;
  link.__gmapsBound = true;

  link.addEventListener('click', (evt) => {
    const lat = link.dataset.lat;
    const lng = link.dataset.lng;
    if (!lat || !lng) return;

    if (isIOS()) {
      evt.preventDefault();

      const appUrl = googleMapsIOSSchemeUrl(lat, lng);
      const webUrl = googleMapsWebUrl(lat, lng);

      let didLeavePage = false;
      let fallbackTimer = null;

      const cancelFallback = () => {
        didLeavePage = true;
        if (fallbackTimer) clearTimeout(fallbackTimer);
        fallbackTimer = null;
      };

      const onVis = () => {
        if (document.visibilityState === 'hidden') cancelFallback();
      };
      const onPageHide = () => cancelFallback();
      const onBlur = () => cancelFallback();

      document.addEventListener('visibilitychange', onVis, { passive: true });
      window.addEventListener('pagehide', onPageHide, { passive: true });
      window.addEventListener('blur', onBlur, { passive: true });

      window.location.href = appUrl;

      fallbackTimer = setTimeout(() => {
        document.removeEventListener('visibilitychange', onVis);
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('blur', onBlur);

        if (!didLeavePage && document.visibilityState === 'visible') {
          window.location.assign(webUrl);
        }
      }, 1200);
    }
  }, { passive: false });
});

const LIGHT_TILES = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  crossOrigin: 'anonymous',
  attribution: '&copy; OpenStreetMap contributors'
});
const DARK_TILES = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
  maxZoom: 19,
  subdomains: 'abcd',
  crossOrigin: 'anonymous',
  attribution: '&copy; OpenStreetMap contributors, &copy; <a href="https://carto.com/attributions">CARTO</a>'
});

let tileOfflineNoticeShown = false;
const handleTileLayerError = () => {
  if (navigator.onLine) return;
  if (offlineTextureLayer || window.appState?.hasImportedGpx || window.appState?.isOfflineMode) {
    console.warn('[offline-tiles] suppressed base tile error while offline package is active');
    return;
  }
  if (tileOfflineNoticeShown) return;
  tileOfflineNoticeShown = true;
  showMapToast('Map tiles are unavailable offline.');
  console.warn('Map tiles are unavailable offline.');
};
LIGHT_TILES.on('tileerror', handleTileLayerError);
DARK_TILES.on('tileerror', handleTileLayerError);

baseLayers = { light: LIGHT_TILES, dark: DARK_TILES };

const initialTheme = window.__isDarkTheme === true;
applyTheme(initialTheme);
if (navigator.onLine === false && activeBaseLayer && map.hasLayer(activeBaseLayer)) {
  map.removeLayer(activeBaseLayer);
  activeBaseLayer = null;
}

const MANIFEST_URL = `resources/geojson/manifest.json?v=${APP_VERSION}`;

const filterState = {
  bundeslaender: new Set(),
  kategorien: new Set()
};
const regionManualModeById = new Map();
let autoActiveRegionIds = new Set();
const appState = window.appState = window.appState || {};
Object.assign(appState, {
  showBadges: appState.showBadges ?? false,
  hideNoBadges: appState.hideNoBadges ?? false,
  includeMissingData: appState.includeMissingData ?? false,
  isOfflineMode: appState.isOfflineMode ?? (!navigator.onLine),
  hasImportedGpx: appState.hasImportedGpx ?? false,
  gpxTrackLatLngs: appState.gpxTrackLatLngs ?? [],
  gpxLayer: appState.gpxLayer ?? null
});
window.addEventListener('offline', () => { appState.isOfflineMode = true; });
window.addEventListener('online', () => { if (!appState.hasImportedGpx) appState.isOfflineMode = false; });
let pendingSharedView = null;
let pendingSharedViewSeen = false;
const DEBUG_BADGES = false;

const DEFAULT_GPX_RADIUS_KM = 0.3;
const SAVED_GPX_ROUTE_KEY = 'munchiesmaps.savedGpxRoute';
const OFFLINE_PACKAGE_VERSION = '1.2.0';
const OFFLINE_TILE_SNAPSHOT_DEFAULT = true;
const OFFLINE_TILE_SNAPSHOT_ZOOM = 13;
const OFFLINE_TILE_CORRIDOR_BUFFER_TILES = 1;
const OFFLINE_TILE_SNAPSHOT_MAX_TOTAL_BYTES = 60 * 1024 * 1024;
const OFFLINE_TILE_SNAPSHOT_MAX_TILE_BYTES = 600 * 1024;
const OFFLINE_TILE_SNAPSHOT_BUFFER_RATIO = 0.15;
const OFFLINE_TILE_SNAPSHOT_MIN_BUFFER_DEG = 0.01;
const OFFLINE_CONTEXT_TILE_ZOOM = 10;
const OFFLINE_CONTEXT_BBOX_BUFFER_RATIO = 0.35;
const OFFLINE_CONTEXT_TILE_ENABLED = true;
const OFFLINE_TILE_CACHE_NAME = 'munchiesmaps-offline-tiles-v1';
const OFFLINE_TILE_PROVIDER = {
  id: 'osm-light',
  template: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  subdomains: ['a', 'b', 'c'],
  attribution: '&copy; OpenStreetMap contributors'
};
const OFFLINE_MAP_DETAIL_PRESETS = {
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
const GPX_KM_MARKER_INTERVAL_KM = 5;
const GPX_KM_MARKER_INTERVALS = window.MunchiesGpx.KM_MARKER_INTERVALS;
const GPX_MAX_KM_MARKERS = window.MunchiesGpx.MAX_KM_MARKERS;
const HIDDEN_POI_TAG_KEYS = new Set([
  'id',
  'osm_type',
  'bundeslandid',
  'categoryid'
]);
const POI_FIELD_LABELS = {
  check_date: 'Last checked'
};
const poiVisibilityState = {
  hideModeActive: false,
  hideMultipleActive: false,
  showHiddenActive: false,
  favoritesOnlyActive: false,
  hiddenPoiIds: new Set(),
  favoritePoiIds: new Set(),
  unsavedChanges: false,
  routeHash: null
};

const gpxState = {
  points: [],
  sampledPoints: [],
  radiusMeters: DEFAULT_GPX_RADIUS_KM * 1000,
  bbox: null,
  active: false,
  geoJson: null,
  rawText: null,
  uiMode: 'standard',
  routeLengthKm: 0
};

function isHiddenPoiTagKey(key) {
  return HIDDEN_POI_TAG_KEYS.has(String(key || '').toLowerCase());
}

function poiFieldLabel(key) {
  const normalizedKey = String(key || '').trim();
  return POI_FIELD_LABELS[normalizedKey] || normalizedKey;
}
const regionGeometryCache = new Map();

let gpxTrackLayer = null;
let currentKmMarkerIntervalKm = null;
let currentKmMarkerRenderKey = null;

const datasetCache = new Map();
const missingCache = new Set();
let manifestData = { regions: [], bundeslaender: [], categories: [] };
let expandedCountries = new Set();

let filterRunId = 0;
let applyFiltersTimer = null;
const storedClusterThresholdValue = localStorage.getItem(CLUSTER_THRESHOLD_KEY);
let viewportClusterThreshold = parseClusterThreshold(storedClusterThresholdValue);
let minPoiZoom = parseMinPoiZoom(localStorage.getItem(MIN_POI_ZOOM_KEY));
let zoomHintActive = false;
const CLUSTER_DEBOUNCE_MS = 200;
const GRID_CELL_SIZE = 0.05; // ~5km cells for viewport counting
const MARKER_CACHE_LIMIT = 5000;
const DATASET_LOAD_CONCURRENCY = 4;
const BACKGROUND_BATCH_SIZE_STATES = 2;
const BACKGROUND_RENDER_DEBOUNCE_MS = 250;

let activePoints = [];
let gridIndex = new Map();
let currentMode = null;
let renderCounter = 0;
const markerCache = new Map();
appState.clusterThresholdManual = appState.clusterThresholdManual ?? Boolean(storedClusterThresholdValue);
appState.clusterThresholdAutoDirty = appState.clusterThresholdAutoDirty ?? true;

const ASSUME_24H_LAYERS = new Set(['drinking_water', 'vending_snacks', 'shelters', 'toilets_public']);
const NIGHT_OPEN_LAYERS = new Set(['supermarkets', 'kiosks', 'fuel', 'bakerys_cafes', 'fast_food', 'accommodation']);
const OPEN_24H_PATTERNS = [
  /24\s*\/\s*7/i,
  /24\s*\/\s*24/i,
  /\b24\s*h\b/i,
  /24\s*stunden/i,
  /(^|[^\d])0?\s*:\s*00\s*-\s*24\s*:\s*00/i,
  /00\s*:\s*00\s*-\s*00\s*:\s*00/i
];

function runBadgeDiagnostics() {
  if (!DEBUG_BADGES) return;
  const samples = [
    'Mo-Su,PH 08:00-01:00',
    'Mo-Sa,PH 08:00-22:00',
    '09:30-24:30',
    '08:00+',
    '24/24',
    '24h',
    '24 Stunden offen',
    '0:00-24:00'
  ];

  samples.forEach((value) => {
    const normalized = normalizeOpeningHours(value);
    const parsed = parseOpeningHours(normalized);
    const open24Match = OPEN_24H_PATTERNS.some((pattern) => pattern.test(normalized));
    const alwaysOpen = parsed ? isAlwaysOpen(parsed) : null;
    const openAt21ViaLib = parsed ? isOpenAfter21ViaLib(parsed) : null;
    const openAt21Fallback = isOpenAfter21(normalized);
    console.log('Badge diagnostics', {
      opening_hours: value,
      open24Match,
      parsed: Boolean(parsed),
      alwaysOpen,
      openAt21ViaLib,
      openAt21Fallback
    });
  });
}

function comboKey(bundeslandId, categoryId) {
  return `${bundeslandId}__${categoryId}`;
}

function getPoiStableId(feature, datasetKey) {
  return window.MunchiesRouteState.getPoiStableId(feature, datasetKey);
}
function isPoiFavorite(poiId) {
  return Boolean(poiId && poiVisibilityState.favoritePoiIds.has(poiId));
}
function clearFavoritePoiIds({ refreshMap = true } = {}) {
  const hadFavorites = poiVisibilityState.favoritePoiIds.size > 0;
  const favoritesOnlyWasActive = Boolean(poiVisibilityState.favoritesOnlyActive);
  poiVisibilityState.favoritePoiIds.clear();
  poiVisibilityState.favoritesOnlyActive = false;
  if (refreshMap && (hadFavorites || favoritesOnlyWasActive)) {
    applyCurrentMapFiltersAndClustering({ reason: 'favorites-cleared' });
  }
  if (favoritesOnlyWasActive) updatePoiHideControlsVisibility();
}
function getCurrentFavoritePoiIdsArray() {
  return Array.from(poiVisibilityState.favoritePoiIds || []);
}
function restoreFavoritePoiIds(favoriteIds = [], { refreshMap = true } = {}) {
  poiVisibilityState.favoritePoiIds = new Set(
    Array.isArray(favoriteIds) ? favoriteIds.map(String).filter(Boolean) : []
  );
  poiVisibilityState.favoritesOnlyActive = false;
  if (refreshMap) {
    applyCurrentMapFiltersAndClustering({ reason: 'favorites-restored' });
    updatePoiHideControlsVisibility();
  }
}
function togglePoiFavorite(poiId) {
  if (!poiId) return false;
  if (poiVisibilityState.favoritePoiIds.has(poiId)) {
    poiVisibilityState.favoritePoiIds.delete(poiId);
  } else {
    poiVisibilityState.favoritePoiIds.add(poiId);
  }
  return poiVisibilityState.favoritePoiIds.has(poiId);
}
function updatePopupFavoriteButtonState(buttonEl, isFavorite) {
  if (!buttonEl) return;
  const iconEl = buttonEl.querySelector('i');
  buttonEl.classList.toggle('is-active', Boolean(isFavorite));
  buttonEl.setAttribute('aria-label', isFavorite ? 'Remove from favorites' : 'Add to favorites');
  buttonEl.setAttribute('title', isFavorite ? 'Remove from favorites' : 'Add to favorites');
  if (iconEl) iconEl.className = isFavorite ? 'fa-solid fa-star' : 'fa-regular fa-star';
}

function normalizeTextToken(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-');
}

function normalizeCountryCode(value) {
  const key = normalizeTextToken(value);
  if (!key) return '';
  if (['ro', 'rou', 'romania'].includes(key)) return 'ro';
  return key;
}

function normalizeRegionId(value) {
  return normalizeTextToken(value)
    .replace(/[^\w-]/g, '')
    .replace(/_+/g, '-');
}

function isRomaniaRegion(region) {
  const normalizedCountry = normalizeCountryCode(region?.country);
  const normalizedCountryLabel = normalizeCountryCode(region?.country_label);
  const normalizedId = normalizeRegionId(region?.id || region?.region);
  return normalizedCountry === 'ro'
    || normalizedCountryLabel === 'ro'
    || normalizedId.startsWith('ro-');
}

function groupRegionsByCountry(items) {
  const groups = new Map();
  items.forEach((region) => {
    const rawCountry = region?.country || region?.country_label || 'unknown';
    const countryCode = normalizeCountryCode(rawCountry) || 'unknown';
    const countryLabel = (region?.country_label || region?.country || 'Unknown').toString();
    if (!groups.has(countryCode)) {
      groups.set(countryCode, { countryCode, countryLabel, regions: [] });
    }
    groups.get(countryCode).regions.push(region);
  });

  return Array.from(groups.values())
    .sort((a, b) => a.countryLabel.localeCompare(b.countryLabel, undefined, { sensitivity: 'base' }))
    .map((group) => ({
      ...group,
      regions: group.regions.sort((a, b) => {
        const labelA = (a?.label || a?.id || '').toString();
        const labelB = (b?.label || b?.id || '').toString();
        return labelA.localeCompare(labelB, undefined, { sensitivity: 'base' });
      })
    }));
}

function getRegionUiGroupsForCountry(countryCode) {
  const key = normalizeCountryCode(countryCode);
  return Array.isArray(REGION_UI_GROUPS[key]) ? REGION_UI_GROUPS[key] : null;
}

function buildRegionUiBuckets(group) {
  const uiGroups = getRegionUiGroupsForCountry(group?.countryCode);
  if (!uiGroups?.length) {
    return [{ id: `${group.countryCode}-default`, label: null, regions: group.regions }];
  }

  const byId = new Map(group.regions.map((region) => [normalizeRegionId(region?.id || region?.region), region]));
  const assigned = new Set();
  const buckets = uiGroups.map((uiGroup) => {
    const regions = uiGroup.regionIds
      .map((regionId) => byId.get(normalizeRegionId(regionId)))
      .filter(Boolean);
    regions.forEach((region) => assigned.add(normalizeRegionId(region?.id || region?.region)));
    return {
      id: uiGroup.id,
      label: uiGroup.label,
      regions
    };
  }).filter((bucket) => bucket.regions.length > 0);

  const unassigned = group.regions.filter((region) => !assigned.has(normalizeRegionId(region?.id || region?.region)));
  if (unassigned.length > 0) {
    buckets.push({
      id: `${group.countryCode}-other`,
      label: 'Weitere Regionen',
      regions: unassigned
    });
  }

  if (normalizeCountryCode(group?.countryCode) === 'ro') {
    console.log('[region-ui-buckets][ro]', {
      country: group?.countryCode,
      bucketSummary: buckets.map((bucket) => ({
        id: bucket.id,
        label: bucket.label,
        regions: bucket.regions.map((region) => normalizeRegionId(region?.id || region?.region))
      }))
    });
  }

  return buckets;
}

function isSingleAreaCountryGroup(group) {
  if (!group || !Array.isArray(group.regions) || group.regions.length !== 1) return false;
  const onlyRegion = group.regions[0];
  const normalizedCountry = normalizeCountryCode(group.countryCode);
  const normalizedRegionId = normalizeRegionId(onlyRegion?.id || onlyRegion?.region);
  return Boolean(normalizedCountry && normalizedRegionId && normalizedCountry === normalizedRegionId);
}

function getCurrentSelectedRegions() {
  return filterState.bundeslaender;
}

function renderRegionChecklist(containerId, items, _selectedSet, setName) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  const groups = groupRegionsByCountry(items);
  const currentSelectedSet = getCurrentSelectedRegions();

  console.log('[region-filter-render]', {
    countries: groups.length,
    regions: items.length
  });

  groups.forEach((group, countryIndex) => {
    const countryWrapper = document.createElement('div');
    countryWrapper.classList.add('country-group');
    const singleAreaCountry = isSingleAreaCountryGroup(group);

    const countryHeader = document.createElement('div');
    countryHeader.classList.add('country-header');

    const countryToggleBtn = document.createElement('button');
    countryToggleBtn.type = 'button';
    countryToggleBtn.classList.add('country-header-toggle');
    countryToggleBtn.setAttribute('aria-expanded', expandedCountries.has(group.countryCode) ? 'true' : 'false');

    const countryCb = document.createElement('input');
    countryCb.type = 'checkbox';
    countryCb.id = `${setName}-country-${countryIndex}`;

    const selectedCount = group.regions.filter((region) => currentSelectedSet.has(region.id)).length;
    countryCb.checked = selectedCount === group.regions.length && group.regions.length > 0;
    countryCb.indeterminate = selectedCount > 0 && selectedCount < group.regions.length;

    countryCb.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    countryCb.addEventListener('change', (e) => {
      e.stopPropagation();
      const shouldSelect = e.target.checked;
      group.regions.forEach((region) => {
        const nextMode = computeManualModeFromCheckbox(region.id, shouldSelect);
        setManualRegionMode(region.id, nextMode);
      });
      const changed = refreshEffectiveRegionState({ triggerFilters: false, rerenderChecklist: false, updateUrl: false });
      const activeRegionCount = group.regions.filter((region) => filterState.bundeslaender.has(region.id)).length;
      console.log('[region-filter-country-toggle]', {
        country: group.countryCode,
        activeRegions: activeRegionCount
      });
      renderRegionChecklist(containerId, items, filterState.bundeslaender, setName);
      if (changed) {
        triggerApplyFilters();
        if (typeof debouncedUrlUpdate === 'function') debouncedUrlUpdate();
      }
    });

    const toggleCountry = () => {
      const isOpen = expandedCountries.has(group.countryCode);
      expandedCountries = isOpen ? new Set() : new Set([group.countryCode]);
      renderRegionChecklist(containerId, items, filterState.bundeslaender, setName);
    };

    if (!singleAreaCountry) {
      countryToggleBtn.addEventListener('click', toggleCountry);
    } else {
      countryToggleBtn.disabled = true;
      countryToggleBtn.setAttribute('aria-expanded', 'false');
    }

    const countryText = document.createElement('span');
    countryText.textContent = group.countryLabel;
    countryToggleBtn.appendChild(countryText);
    if (!singleAreaCountry) {
      const chevron = document.createElement('span');
      chevron.classList.add('chevron');
      chevron.setAttribute('aria-hidden', 'true');
      chevron.innerHTML = '<i class="fa-solid fa-chevron-right"></i>';
      countryToggleBtn.appendChild(chevron);
    }
    countryHeader.appendChild(countryCb);
    countryHeader.appendChild(countryToggleBtn);

    const regionsWrapper = document.createElement('div');
    regionsWrapper.classList.add('country-regions');
    const isExpanded = expandedCountries.has(group.countryCode);
    regionsWrapper.hidden = singleAreaCountry ? true : !isExpanded;
    if (!singleAreaCountry) {
      countryToggleBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
    }

    console.log('[region-filter-country]', {
      country: group.countryLabel,
      regions: group.regions.length
    });
    if (normalizeCountryCode(group.countryCode) === 'ro') {
      console.log('[region-filter-country][ro]', {
        country: group.countryCode,
        countryLabel: group.countryLabel,
        regionIds: group.regions.map((region) => normalizeRegionId(region?.id || region?.region))
      });
    }

    if (!singleAreaCountry) {
      const uiBuckets = buildRegionUiBuckets(group);
      let regionIndex = 0;
      uiBuckets.forEach((bucket) => {
        const bucketWrapper = document.createElement('div');
        bucketWrapper.classList.add('region-ui-group');
        if (bucket.label) {
          const bucketTitle = document.createElement('div');
          bucketTitle.classList.add('region-ui-group-title');
          bucketTitle.textContent = bucket.label;
          bucketWrapper.appendChild(bucketTitle);
        }

        const bucketItems = document.createElement('div');
        bucketItems.classList.add('region-ui-group-items');

        bucket.regions.forEach((region) => {
          const row = document.createElement('label');
          row.classList.add('checkrow');
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.value = region.id;
          cb.checked = currentSelectedSet.has(region.id);
          cb.id = `${setName}-region-${countryIndex}-${regionIndex}`;
          regionIndex += 1;
          cb.addEventListener('change', (e) => {
            const nextMode = computeManualModeFromCheckbox(region.id, e.target.checked);
            setManualRegionMode(region.id, nextMode);
            const changed = refreshEffectiveRegionState({ triggerFilters: false, rerenderChecklist: false, updateUrl: false });
            renderRegionChecklist(containerId, items, filterState.bundeslaender, setName);
            if (changed) {
              triggerApplyFilters();
              if (typeof debouncedUrlUpdate === 'function') debouncedUrlUpdate();
            }
          });

          const text = document.createElement('span');
          text.textContent = region.label || region.id;
          const mode = getRegionSelectionMode(region.id);
          row.dataset.regionMode = mode;
          if (mode === 'forcedOn') {
            row.title = 'Manually activated';
          } else if (mode === 'forcedOff') {
            row.title = 'Manually deactivated';
          } else if (autoActiveRegionIds.has(region.id)) {
            row.title = 'Automatically active (viewport)';
          } else {
            row.title = 'Automatically inactive (outside viewport)';
          }
          row.appendChild(cb);
          row.appendChild(text);
          bucketItems.appendChild(row);
        });

        bucketWrapper.appendChild(bucketItems);
        regionsWrapper.appendChild(bucketWrapper);
      });
    }

    countryWrapper.appendChild(countryHeader);
    countryWrapper.appendChild(regionsWrapper);
    container.appendChild(countryWrapper);
  });
}

function renderChecklist(containerId, items, selectedSet, setName) {
  if (setName === 'bl') {
    renderRegionChecklist(containerId, items, selectedSet, setName);
    return;
  }
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  items.forEach((item, idx) => {
    const row = document.createElement('label');
    row.classList.add('checkrow');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = item.id;
    cb.checked = selectedSet.has(item.id);
    cb.id = `${setName}-${idx}`;
    cb.addEventListener('change', (e) => {
      if (e.target.checked) {
        selectedSet.add(item.id);
      } else {
        selectedSet.delete(item.id);
      }
      triggerApplyFilters();
      if (typeof debouncedUrlUpdate === 'function') {
        debouncedUrlUpdate();
      }
    });
    let dot = null;
    if (setName === 'cat') {
      dot = createCategoryIconElement(item.id, 22, 'cat-icon--list');
    }
    const text = document.createElement('span');
    text.textContent = item.filterLabel || item.label;
    row.appendChild(cb);
    if (dot) { row.appendChild(dot); }
    row.appendChild(text);
    container.appendChild(row);
  });
}

function selectAll(items, set, containerId, setName) {
  items.forEach(v => set.add(v.id));
  renderChecklist(containerId, items, set, setName);
  triggerApplyFilters();
  if (typeof debouncedUrlUpdate === 'function') {
    debouncedUrlUpdate();
  }
}

function selectNone(set, containerId, setName, items) {
  set.clear();
  renderChecklist(containerId, items, set, setName);
  triggerApplyFilters();
  if (typeof debouncedUrlUpdate === 'function') {
    debouncedUrlUpdate();
  }
}

function debounce(fn, delay) {
  let t = null;
  return (...args) => {
    if (t) clearTimeout(t);
    t = setTimeout(() => fn(...args), delay);
  };
}

function getBoundsBbox(bounds) {
  if (!bounds) return null;
  return [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
}

function bboxIntersects(a, b) {
  if (!a || !b) return false;
  return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
}

function expandBBox(bbox, marginDeg = 0.15) {
  if (!Array.isArray(bbox) || bbox.length !== 4) return null;
  const west = Number(bbox[0]);
  const south = Number(bbox[1]);
  const east = Number(bbox[2]);
  const north = Number(bbox[3]);
  const margin = Number(marginDeg);
  if (![west, south, east, north, margin].every(Number.isFinite)) return null;
  return [west - margin, south - margin, east + margin, north + margin];
}

function bboxTouchesOrIntersects(a, b, marginDeg = 0.15) {
  const bboxA = expandBBox(a, marginDeg);
  const bboxB = expandBBox(b, marginDeg);
  if (!bboxA || !bboxB) return false;
  return bboxIntersects(bboxA, bboxB);
}

function getVisibleStateIds(mapBounds, selectedStateIds, data) {
  const boundsBox = getBoundsBbox(mapBounds);
  if (!boundsBox) return new Set();
  const visible = new Set();
  const items = Array.isArray(data?.regions) ? data.regions : (Array.isArray(data?.bundeslaender) ? data.bundeslaender : []);
  const byId = new Map(items.map((entry) => [entry.id, entry]));
  selectedStateIds.forEach((stateId) => {
    const entry = byId.get(stateId);
    const bbox = getRegionBBox(entry);
    if (!bbox) return;
    if (bboxIntersects(boundsBox, bbox)) {
      visible.add(stateId);
    }
  });
  return visible;
}

function getRegionsIntersectingBounds(mapBounds, data) {
  const boundsBox = getBoundsBbox(mapBounds);
  if (!boundsBox) return new Set();
  const visible = new Set();
  const items = Array.isArray(data?.regions) ? data.regions : (Array.isArray(data?.bundeslaender) ? data.bundeslaender : []);
  items.forEach((entry) => {
    const bbox = getRegionBBox(entry);
    if (!bbox) return;
    if (bboxIntersects(boundsBox, bbox)) {
      visible.add(entry.id);
    }
  });
  return visible;
}

function getEffectiveActiveRegions({
  autoRegionIds = new Set(),
  manualModeById = new Map(),
  allRegionIds = []
} = {}) {
  const effective = new Set();
  allRegionIds.forEach((regionId) => {
    const mode = manualModeById.get(regionId) || 'auto';
    if (mode === 'forcedOff') return;
    if (mode === 'forcedOn' || autoRegionIds.has(regionId)) {
      effective.add(regionId);
    }
  });
  return effective;
}

function getRegionSelectionMode(regionId) {
  return regionManualModeById.get(regionId) || 'auto';
}

function setManualRegionMode(regionId, nextMode) {
  if (!regionId) return;
  if (nextMode === 'forcedOn' || nextMode === 'forcedOff') {
    regionManualModeById.set(regionId, nextMode);
  } else {
    regionManualModeById.delete(regionId);
  }
}

function computeManualModeFromCheckbox(regionId, shouldBeChecked) {
  const isAutoActive = autoActiveRegionIds.has(regionId);
  if (shouldBeChecked) {
    return isAutoActive ? 'auto' : 'forcedOn';
  }
  return isAutoActive ? 'forcedOff' : 'auto';
}

function refreshEffectiveRegionState({
  triggerFilters = true,
  rerenderChecklist = true,
  updateUrl = true
} = {}) {
  const allRegionIds = (manifestData.regions || []).map((region) => region.id).filter(Boolean);
  const effective = getEffectiveActiveRegions({
    autoRegionIds: autoActiveRegionIds,
    manualModeById: regionManualModeById,
    allRegionIds
  });
  if (setEquals(effective, filterState.bundeslaender)) return false;
  filterState.bundeslaender = effective;
  if (rerenderChecklist) {
    renderChecklist('blList', manifestData.regions, filterState.bundeslaender, 'bl');
  }
  if (triggerFilters) {
    triggerApplyFilters();
  }
  if (updateUrl && typeof debouncedUrlUpdate === 'function') {
    debouncedUrlUpdate();
  }
  return true;
}

function updateAutoActiveRegionsFromViewport({ triggerFilters = true, rerenderChecklist = true, updateUrl = true } = {}) {
  if (!map || !manifestData?.regions?.length) return false;
  autoActiveRegionIds = getRegionsIntersectingBounds(map.getBounds(), manifestData);
  return refreshEffectiveRegionState({ triggerFilters, rerenderChecklist, updateUrl });
}

function findRegionByLocationBbox(lat, lng, regions) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (!Array.isArray(regions) || !regions.length) return null;
  for (let i = 0; i < regions.length; i += 1) {
    const region = regions[i];
    const bbox = region?.bbox;
    if (!Array.isArray(bbox) || bbox.length !== 4) continue;
    const west = Number(bbox[0]);
    const south = Number(bbox[1]);
    const east = Number(bbox[2]);
    const north = Number(bbox[3]);
    if (![west, south, east, north].every(Number.isFinite)) continue;
    if (lng >= west && lng <= east && lat >= south && lat <= north) {
      return region || null;
    }
  }
  return null;
}

function getRegionBBox(region) {
  const bbox = region?.bbox;
  if (!Array.isArray(bbox) || bbox.length !== 4) return null;
  const west = Number(bbox[0]);
  const south = Number(bbox[1]);
  const east = Number(bbox[2]);
  const north = Number(bbox[3]);
  if (![west, south, east, north].every(Number.isFinite)) return null;
  return [west, south, east, north];
}

function buildRegionGeometryCache(regions) {
  if (!Array.isArray(regions)) return;
  regions.forEach((region) => {
    if (!region?.id || regionGeometryCache.has(region.id)) return;
    regionGeometryCache.set(region.id, {
      id: region.id,
      name: region.label || region.id,
      bbox: getRegionBBox(region),
      geometry: region.geometry || null
    });
  });
}

function isGPXIntersectingRegion(gpxLayer, regionGeoJson) {
  if (!gpxLayer || !regionGeoJson) return false;
  const gpxBounds = gpxLayer.getBounds?.();
  const gpxBbox = getBoundsBbox(gpxBounds);
  const regionBbox = getRegionBBox(regionGeoJson);
  if (!gpxBbox || !regionBbox) return false;
  return bboxIntersects(gpxBbox, regionBbox);
}

function autoSelectRegionsByGpxRoute() {
  if (!appState.gpxLayer || !Array.isArray(manifestData?.regions) || !manifestData.regions.length) return false;
  buildRegionGeometryCache(manifestData.regions);

  const matchingRegionIds = new Set();
  manifestData.regions.forEach((region) => {
    const regionGeo = regionGeometryCache.get(region.id) || region;
    if (isGPXIntersectingRegion(appState.gpxLayer, regionGeo)) {
      matchingRegionIds.add(region.id);
    }
  });

  if (!matchingRegionIds.size) return false;

  matchingRegionIds.forEach((regionId) => {
    setManualRegionMode(regionId, 'forcedOn');
  });
  refreshEffectiveRegionState({ triggerFilters: false, rerenderChecklist: true, updateUrl: true });
  showMapToast(`${matchingRegionIds.size} region(s) along the route activated.`);
  return true;
}

function buildCombosForStates(stateIdsSet, categoryIdsSet) {
  const combos = [];
  stateIdsSet.forEach((regionId) => {
    categoryIdsSet.forEach((categoryId) => {
      combos.push({ key: comboKey(regionId, categoryId), bundeslandId: regionId, categoryId });
    });
  });
  return combos;
}

function getRegionsToLoad({
  mapBounds,
  selectedStates,
  manifestData,
  gpxActive = false,
  gpxLayer = null
} = {}) {
  const selected = new Set(selectedStates || []);
  const visibleStates = getVisibleStateIds(mapBounds, selected, manifestData);
  const items = Array.isArray(manifestData?.regions) ? manifestData.regions : (Array.isArray(manifestData?.bundeslaender) ? manifestData.bundeslaender : []);
  const regionsById = new Map(items.map((entry) => [entry.id, entry]));
  console.debug('[regions] selected=%d visible=%d gpxActive=%s', selected.size, visibleStates.size, Boolean(gpxActive && gpxLayer));

  if (gpxActive && gpxLayer) {
    const gpxVisible = new Set();
    visibleStates.forEach((stateId) => {
      const region = regionsById.get(stateId);
      if (!region) return;
      const regionGeo = regionGeometryCache.get(stateId) || region;
      if (isGPXIntersectingRegion(gpxLayer, regionGeo)) {
        gpxVisible.add(stateId);
      }
    });
    if (!gpxVisible.size && visibleStates.size) {
      console.debug('[regions] gpx no intersections in viewport, fallback visible=%d', visibleStates.size);
      return visibleStates;
    }
    console.debug('[regions] gpx intersections=%d', gpxVisible.size);
    return gpxVisible;
  }

  const adjacentStates = new Set();
  const visibleBboxes = [];
  visibleStates.forEach((stateId) => {
    const bbox = getRegionBBox(regionsById.get(stateId));
    if (bbox) visibleBboxes.push(bbox);
  });
  selected.forEach((stateId) => {
    if (visibleStates.has(stateId)) return;
    const bbox = getRegionBBox(regionsById.get(stateId));
    if (!bbox) return;
    if (visibleBboxes.some((visibleBbox) => bboxTouchesOrIntersects(visibleBbox, bbox, 0.15))) {
      adjacentStates.add(stateId);
    }
  });
  console.debug('[regions] adjacent=%d', adjacentStates.size);
  return new Set([...visibleStates, ...adjacentStates]);
}

function idleYield(timeout = 1200) {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => resolve(), { timeout });
    } else {
      setTimeout(resolve, 0);
    }
  });
}

async function runQueue(tasks, limit, runId) {
  if (!Array.isArray(tasks) || !tasks.length) return;
  return new Promise((resolve) => {
    let index = 0;
    let active = 0;
    const next = () => {
      if (runId !== filterRunId) {
        resolve();
        return;
      }
      if (index >= tasks.length && active === 0) {
        resolve();
        return;
      }
      while (active < limit && index < tasks.length) {
        const task = tasks[index++];
        active += 1;
        Promise.resolve()
          .then(task)
          .catch((err) => console.error(err))
          .finally(() => {
            active -= 1;
            next();
          });
      }
    };
    next();
  });
}

function chunkArray(items, size) {
  const chunks = [];
  if (!Array.isArray(items) || size <= 0) return chunks;
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function clampRadiusKm(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const clamped = Math.max(0, numeric);
  return Math.round(clamped * 10) / 10;
}

function formatRadiusKm(value) {
  return clampRadiusKm(value).toFixed(1);
}


let gpxApplyHandlerBound = false;

function setupGpxApplyControls() {
  if (gpxApplyHandlerBound) return;
  gpxApplyHandlerBound = true;

  const radiusInput = qs('#gpxRadiusKm');
  if (radiusInput) {
    on(radiusInput, 'change', () => {
      radiusInput.value = formatRadiusKm(radiusInput.value);
    });
    on(radiusInput, 'blur', () => {
      radiusInput.value = formatRadiusKm(radiusInput.value);
    });
  }

  on(qs('#gpxApplyBtn'), 'click', () => {
    handleGpxApply().catch((err) => {
      console.error('[gpx] apply failed', err);
      const errorEl = document.getElementById('gpxError');
      if (errorEl) errorEl.textContent = 'Could not import GPX. Please try another file.';
    });
  });

  on(qs('#resetAllBtn'), 'click', resetAllFilters);
}

function parseClusterThreshold(value) {
  if (value == null) return DEFAULT_CLUSTER_THRESHOLD;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return DEFAULT_CLUSTER_THRESHOLD;
  return Math.max(0, Math.floor(numeric));
}

function clampMinPoiZoom(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_MIN_POI_ZOOM;
  return Math.min(MIN_POI_ZOOM_MAX, Math.max(MIN_POI_ZOOM_MIN, Math.floor(numeric)));
}

function parseMinPoiZoom(value) {
  if (value == null) return DEFAULT_MIN_POI_ZOOM;
  return clampMinPoiZoom(value);
}

function hasPendingSharedView() {
  return Boolean(
    pendingSharedView &&
    Number.isFinite(pendingSharedView.lat) &&
    Number.isFinite(pendingSharedView.lng) &&
    Number.isFinite(pendingSharedView.z)
  );
}

function clampClusterThreshold(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return Math.max(0, Math.floor(numeric));
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Could not read the file.'));
    reader.readAsText(file);
  });
}

// GPX parsing lives in js/gpx-utils.js (unit-testable without the app).
const { getElementsByLocalName, parseGpxText, buildGpxGeoJson, getBaseKmMarkerIntervalForZoom, getKmMarkerIntervalForZoom } = window.MunchiesGpx;





function computeRouteLengthKm(latlngs) {
  const points = (Array.isArray(latlngs) ? latlngs : [])
    .map((pt) => L.latLng(pt?.lat ?? pt?.[0], pt?.lng ?? pt?.[1]))
    .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));

  let meters = 0;

  for (let i = 1; i < points.length; i += 1) {
    meters += haversineMeters(
      points[i - 1].lat,
      points[i - 1].lng,
      points[i].lat,
      points[i].lng
    );
  }

  return meters / 1000;
}

function computeVisibleRouteLengthKm(latlngs, bounds) {
  if (!bounds || typeof bounds.contains !== 'function') {
    return computeRouteLengthKm(latlngs);
  }

  const points = (Array.isArray(latlngs) ? latlngs : [])
    .map((pt) => L.latLng(pt?.lat ?? pt?.[0], pt?.lng ?? pt?.[1]))
    .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));

  let meters = 0;

  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (!bounds.contains(a) && !bounds.contains(b)) continue;
    meters += haversineMeters(a.lat, a.lng, b.lat, b.lng);
  }

  return meters / 1000;
}

function buildKilometerMarkers(latlngs, intervalKm = GPX_KM_MARKER_INTERVAL_KM, {
  bounds = null,
  maxMarkers = GPX_MAX_KM_MARKERS
} = {}) {
  if (!Array.isArray(latlngs) || latlngs.length < 2) return [];
  const intervalMeters = Number(intervalKm) * 1000;
  if (!Number.isFinite(intervalMeters) || intervalMeters <= 0) return [];
  const markerCap = Number.isFinite(maxMarkers) && maxMarkers > 0 ? Math.floor(maxMarkers) : GPX_MAX_KM_MARKERS;

  const markers = [];
  let cumulativeMeters = 0;
  let nextMarkerAtMeters = intervalMeters;

  for (let i = 1; i < latlngs.length; i++) {
    const start = L.latLng(latlngs[i - 1]);
    const end = L.latLng(latlngs[i]);
    const segmentMeters = start.distanceTo(end);
    if (!Number.isFinite(segmentMeters) || segmentMeters <= 0) continue;

    while ((cumulativeMeters + segmentMeters) >= nextMarkerAtMeters) {
      const segmentOffset = nextMarkerAtMeters - cumulativeMeters;
      const ratio = segmentOffset / segmentMeters;
      const lat = start.lat + ((end.lat - start.lat) * ratio);
      const lng = start.lng + ((end.lng - start.lng) * ratio);
      const markerLatLng = L.latLng(lat, lng);
      if (!bounds || bounds.contains(markerLatLng)) {
        markers.push({
          latlng: markerLatLng,
          km: Math.round(nextMarkerAtMeters / 1000)
        });
        if (markers.length >= markerCap) break;
      }
      nextMarkerAtMeters += intervalMeters;
    }

    if (markers.length >= markerCap) break;
    cumulativeMeters += segmentMeters;
  }

  return markers;
}

function clearGpxKilometerMarkers() {
  gpxKilometerMarkerLayer.clearLayers();
}

function renderGpxKilometerMarkers(latlngs, {
  intervalKm = GPX_KM_MARKER_INTERVAL_KM,
  bounds = null,
  maxMarkers = GPX_MAX_KM_MARKERS
} = {}) {
  clearGpxKilometerMarkers();
  const markerCap = Number.isFinite(maxMarkers) && maxMarkers > 0 ? Math.floor(maxMarkers) : GPX_MAX_KM_MARKERS;
  const kilometerMarkers = buildKilometerMarkers(latlngs, intervalKm, { bounds, maxMarkers: markerCap });
  let markersRendered = 0;
  kilometerMarkers.forEach((entry) => {
    if (markersRendered >= markerCap) return;
    if (bounds && !bounds.contains(entry.latlng)) return;
    const markerLabel = String(entry.km);
    const icon = L.divIcon({
      className: 'gpx-km-marker',
      html: `<span class="gpx-km-marker-label" title="${entry.km} km" aria-label="${entry.km} km">${markerLabel}</span>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    });
    L.marker(entry.latlng, {
      icon,
      interactive: false,
      keyboard: false
    }).addTo(gpxKilometerMarkerLayer);
    markersRendered += 1;
  });
}

function getBufferedMapBoundsForKmMarkers() {
  const bounds = map?.getBounds?.();
  if (!bounds || typeof bounds.pad !== 'function') return bounds || null;
  return bounds.pad(0.25);
}

function getKmMarkerRenderKey(intervalKm, bounds) {
  const z = Math.round(map?.getZoom?.() || 0);
  if (!bounds || !bounds.toBBoxString) return `${intervalKm}:no-bounds:${z}`;
  const rounded = bounds.toBBoxString()
    .split(',')
    .map((value) => Number(value).toFixed(2))
    .join(',');
  return `${intervalKm}:${z}:${rounded}`;
}

function refreshGpxKilometerMarkersForZoom({ reason = 'zoom-change' } = {}) {
  if (
    !appState?.hasImportedGpx ||
    !Array.isArray(appState.gpxTrackLatLngs) ||
    !appState.gpxTrackLatLngs.length
  ) {
    return;
  }

  const routeLengthKm = Number.isFinite(gpxState.routeLengthKm)
    ? gpxState.routeLengthKm
    : computeRouteLengthKm(appState.gpxTrackLatLngs);
  gpxState.routeLengthKm = routeLengthKm;

  const bounds = getBufferedMapBoundsForKmMarkers();
  const visibleRouteLengthKm = bounds
    ? computeVisibleRouteLengthKm(appState.gpxTrackLatLngs, bounds)
    : routeLengthKm;
  const intervalKm = getKmMarkerIntervalForZoom(map.getZoom(), visibleRouteLengthKm || routeLengthKm);
  const renderKey = getKmMarkerRenderKey(intervalKm, bounds);

  console.log('[gpx-km-markers] interval selected', {
    zoom: map.getZoom(),
    routeLengthKm,
    visibleRouteLengthKm,
    intervalKm,
    renderKey,
    markerLimit: GPX_MAX_KM_MARKERS
  });

  if (renderKey === currentKmMarkerRenderKey) {
    return;
  }

  currentKmMarkerIntervalKm = intervalKm;
  currentKmMarkerRenderKey = renderKey;

  console.log('[gpx-km-markers] refresh', {
    reason,
    zoom: map.getZoom(),
    routeLengthKm,
    visibleRouteLengthKm,
    intervalKm,
    renderKey
  });

  renderGpxKilometerMarkers(appState.gpxTrackLatLngs, {
    intervalKm,
    bounds,
    maxMarkers: GPX_MAX_KM_MARKERS
  });
}

function clearGpxTrack() {
  clearGpxKilometerMarkers();
  if (gpxTrackLayer) {
    map.removeLayer(gpxTrackLayer);
    gpxTrackLayer = null;
    appState.gpxLayer = null;
  }
}

function renderGpxTrack(geoJson) {
  clearGpxTrack();
  if (!geoJson || !Array.isArray(geoJson.features) || !geoJson.features.length) return;
  gpxTrackLayer = L.geoJSON(geoJson, {
    style: {
      color: '#ff0000',
      weight: 3,
      opacity: 0.9
    }
  }).addTo(map);
  appState.gpxLayer = gpxTrackLayer;
  if (gpxTrackLayer.bringToBack) {
    gpxTrackLayer.bringToBack();
  }
}

function gpxBBoxToLatLngBounds(bbox) {
  if (!bbox || typeof bbox !== 'object') return null;
  const { minLat, maxLat, minLon, maxLon } = bbox;
  if (![minLat, maxLat, minLon, maxLon].every((value) => Number.isFinite(value))) return null;
  const bounds = L.latLngBounds([minLat, minLon], [maxLat, maxLon]);
  return bounds.isValid() ? bounds : null;
}

function applyRouteFitBounds(bounds, { padding = 28, maxZoom = 16, reason = 'route-fit' } = {}) {
  if (!map || !bounds || !bounds.isValid?.()) return false;
  map.invalidateSize(false);
  console.log('[route-view] fit bounds', {
    reason,
    bbox: bounds.toBBoxString?.(),
    padding,
    maxZoom
  });
  map.fitBounds(bounds, {
    padding: [padding, padding],
    maxZoom,
    animate: !isIOS()
  });
  requestAnimationFrame(() => {
    map.invalidateSize(false);
    updateClusteringForViewport();
  });
  return true;
}

function fitMapToGpxTrack({ padding = 28, maxZoom = 16 } = {}) {
  if (!map) return false;
  const expandedBounds = gpxBBoxToLatLngBounds(gpxState.bbox);
  if (expandedBounds) {
    return applyRouteFitBounds(expandedBounds, { padding, maxZoom, reason: 'gpx-expanded-bbox' });
  }
  if (!gpxTrackLayer) return false;
  const fallbackBounds = gpxTrackLayer.getBounds?.();
  if (!fallbackBounds || !fallbackBounds.isValid || !fallbackBounds.isValid()) return false;
  return applyRouteFitBounds(fallbackBounds, { padding, maxZoom, reason: 'gpx-track-fallback' });
}

function waitForMapStabilizedAfterFit(timeoutMs = 1200) {
  if (!map) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      map.off('moveend', onMoveEnd);
      clearTimeout(timer);
      resolve();
    };
    const onMoveEnd = () => done();
    const timer = setTimeout(done, timeoutMs);
    map.once('moveend', onMoveEnd);
  });
}

function recomputeAutoClusterThreshold(force = false) {
  if (!map || !gpxState.active) return;
  if (appState.clusterThresholdManual && !force) return;
  const visibleCount = getVisiblePoiCount(map.getBounds());
  setClusterThreshold(visibleCount, { source: 'auto' });
}

function syncPoiZoomForRouteView(reason = 'route-view') {
  if (!map) return;
  const hasRoute = Boolean(gpxState.active || appState.hasImportedGpx);
  if (!hasRoute) return;
  console.log('[route-view] poi zoom synced', {
    reason,
    zoom: map.getZoom(),
    minPoiZoom
  });
  syncMinPoiZoomInput();
}

function syncRouteClusterThresholdToVisible(reason = 'route-view') {
  if (!map) return;
  const visibleCount = getVisiblePoiCount(map.getBounds());
  appState.clusterThresholdManual = false;
  appState.clusterThresholdAutoDirty = true;
  setClusterThreshold(Math.max(viewportClusterThreshold, visibleCount), { source: 'auto' });
  appState.clusterThresholdAutoDirty = false;
  console.log('[route-view] cluster threshold synced', {
    reason,
    visibleCount,
    viewportClusterThreshold
  });
}

function refreshClusterUiState() {
  syncClusterThresholdInput();
  syncMinPoiZoomInput();
}

function refreshRouteDependentClustering({ reason = 'route-change' } = {}) {
  console.log('[cluster] recompute', {
    reason,
    activePoints: activePoints?.length || 0,
    hasGpx: Boolean(appState?.hasImportedGpx),
    gpxPoints: appState?.gpxTrackLatLngs?.length || 0,
    mapZoom: map?.getZoom?.(),
    bounds: map?.getBounds?.()?.toBBoxString?.(),
    autoDirty: appState?.clusterThresholdAutoDirty
  });

  if (Array.isArray(activePoints)) {
    rebuildGridIndex(activePoints);
  }
  if (appState.clusterThresholdAutoDirty) {
    recomputeAutoClusterThreshold();
    appState.clusterThresholdAutoDirty = false;
  }
  if (typeof updateClusteringForViewport === 'function') {
    updateClusteringForViewport();
  }
  if (typeof refreshClusterUiState === 'function') {
    refreshClusterUiState();
  }
}

async function applyCurrentMapFiltersAndClustering({ reason = 'manual-apply', refreshRouteClustering = false } = {}) {
  await applyFilters();
  if (refreshRouteClustering) {
    refreshRouteDependentClustering({ reason });
  } else {
    updateClusteringForViewport();
  }
  if (typeof debouncedUrlUpdate === 'function') {
    debouncedUrlUpdate();
  }
}

const GPX_CACHE_STORAGE_KEY = 'munchiesmaps_cached_gpx_route_v2';
let offlineRouteIndex = [];
let activeOfflineRouteId = null;
let activeRouteSource = null;

function getActiveRouteStorageKind() {
  if (activeOfflineRouteId) return 'offline-route-package';
  if (activeRouteSource === 'gpx-cache') return 'gpx-cache';
  if (activeRouteSource === 'new-gpx-import') return 'new-gpx-import';
  if (activeRouteSource === 'backup-import') return 'backup-import';
  return null;
}

function getCachedGpxRoute() {
  const raw = localStorage.getItem(GPX_CACHE_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'string') {
      return { gpxRaw: parsed, hiddenPoiIds: [], favoritePoiIds: [], offlineRouteId: null };
    }
    if (parsed && typeof parsed === 'object') {
      const gpxRaw = typeof parsed.gpxRaw === 'string' ? parsed.gpxRaw : '';
      const hiddenPoiIds = Array.isArray(parsed.hiddenPoiIds) ? parsed.hiddenPoiIds : [];
      const favoritePoiIds = Array.isArray(parsed.favoritePoiIds) ? parsed.favoritePoiIds : [];
      const offlineRouteId = typeof parsed.offlineRouteId === 'string' && parsed.offlineRouteId.trim()
        ? parsed.offlineRouteId.trim()
        : null;
      return { ...parsed, gpxRaw, hiddenPoiIds, favoritePoiIds, offlineRouteId };
    }
  } catch (_) {
    return { gpxRaw: raw, hiddenPoiIds: [], favoritePoiIds: [], offlineRouteId: null };
  }
  return null;
}

function setCachedGpxRoute(route) {
  localStorage.setItem(GPX_CACHE_STORAGE_KEY, JSON.stringify(route));
}

function saveCachedGpxRoutePatch(patch = {}) {
  const current = getCachedGpxRoute();
  if (!current || typeof current.gpxRaw !== 'string' || !current.gpxRaw.trim()) return false;
  const next = { ...current, ...patch };
  setCachedGpxRoute(next);
  return true;
}


function updateCachedGpxHiddenPoiIds(hiddenPoiIds) {
  const hiddenIdsArray = Array.from(hiddenPoiIds || []);
  const rawText = typeof gpxState.rawText === 'string' ? gpxState.rawText.trim() : '';
  if (!rawText) return false;

  const cached = getCachedGpxRoute();
  if (cached?.gpxRaw && cached.gpxRaw.trim() === rawText) {
    setCachedGpxRoute({
      ...cached,
      gpxRaw: cached.gpxRaw,
      hiddenPoiIds: hiddenIdsArray,
      savedAt: cached.savedAt || new Date().toISOString()
    });
    return true;
  }

  const hasSavedRouteState = hasSavedGpxRoute();
  if (!hasSavedRouteState) return false;
  setCachedGpxRoute({
    ...(cached && typeof cached === 'object' ? cached : {}),
    gpxRaw: rawText,
    hiddenPoiIds: hiddenIdsArray,
    savedAt: cached?.savedAt || new Date().toISOString()
  });
  return true;
}

function updateCachedGpxFavoritePoiIds(favoritePoiIds) {
  const favoriteIdsArray = Array.isArray(favoritePoiIds)
    ? favoritePoiIds.map(String).filter(Boolean)
    : [];
  const rawText = typeof gpxState.rawText === 'string' ? gpxState.rawText.trim() : '';
  if (!rawText) return false;

  const cached = getCachedGpxRoute();
  if (cached?.gpxRaw && cached.gpxRaw.trim() === rawText) {
    setCachedGpxRoute({
      ...cached,
      gpxRaw: cached.gpxRaw,
      favoritePoiIds: favoriteIdsArray,
      savedAt: cached.savedAt || new Date().toISOString()
    });
    return true;
  }

  const hasSavedRouteState = hasSavedGpxRoute();
  if (!hasSavedRouteState) return false;
  setCachedGpxRoute({
    ...(cached && typeof cached === 'object' ? cached : {}),
    gpxRaw: rawText,
    favoritePoiIds: favoriteIdsArray,
    savedAt: cached?.savedAt || new Date().toISOString()
  });
  return true;
}

async function listSavedOfflineRoutes() {
  if (!window.offlineRouteStore) return [];
  try {
    const rows = await window.offlineRouteStore.listOfflineRoutes();
    offlineRouteIndex = Array.isArray(rows) ? rows : [];
  } catch (err) {
    console.warn('[offline-route] list failed', err);
    offlineRouteIndex = [];
  }
  return offlineRouteIndex;
}

async function getMostRecentSavedRoute() {
  const rows = await listSavedOfflineRoutes();
  return rows[0] || null;
}

function hasSavedGpxRoute() {
  return offlineRouteIndex.length > 0 || Boolean(getCachedGpxRoute()?.gpxRaw);
}

function setGpxUiMode(mode) {
  const hasSaved = hasSavedGpxRoute();
  const normalizedMode = mode === 'cache-found' || mode === 'import-open' || mode === 'standard'
    ? mode
    : 'standard';
  if (normalizedMode === 'cache-found' && !hasSaved) {
    gpxState.uiMode = 'standard';
    return gpxState.uiMode;
  }
  gpxState.uiMode = normalizedMode;
  return gpxState.uiMode;
}

function routeHasUnsavedChanges() {
  return Boolean(poiVisibilityState.unsavedChanges);
}

function refreshGpxUiState() {
  const exportBtn = document.getElementById('gpxExportBtn');
  const saveBtn = document.getElementById('gpxSaveBtn');
  const loadSavedBtn = document.getElementById('gpxLoadSavedBtn');
  const deleteSavedBtn = document.getElementById('gpxDeleteSavedBtn');
  const importNewBtn = document.getElementById('gpxImportNewBtn');
  const removeRouteBtn = document.getElementById('gpxRemoveRouteBtn');
  const loadBackupBtn = document.getElementById('loadRouteBackupBtn');
  const exportBackupBtn = document.getElementById('exportRouteBackupBtn');
  const offlineStatus = document.getElementById('offlineRouteStatus');
  const cacheActions = document.getElementById('gpxCacheActions');
  const importMenu = document.getElementById('gpxImportMenu');
  const offlineGroup = document.querySelector('[data-route-action-group="offline-save"]');
  const hasRoute = Boolean(gpxState.active);
  const hasSaved = hasSavedGpxRoute();
  const showImportMenu = gpxState.uiMode === 'import-open';
  const unsavedChanges = routeHasUnsavedChanges();
  const storageKind = getActiveRouteStorageKind();

  if (cacheActions) cacheActions.classList.add('is-visible');
  if (importMenu) importMenu.classList.toggle('is-visible', showImportMenu);
  if (offlineGroup) {
    offlineGroup.hidden = !hasRoute;
    offlineGroup.classList.toggle('is-empty', !hasRoute);
  }
  // Once the route is saved (and unchanged), the detail picker is no longer relevant.
  const routeIsSaved = (storageKind === 'offline-route-package' || storageKind === 'gpx-cache') && !unsavedChanges;
  const detailRow = document.getElementById('offlineMapDetailRow');
  const detailHint = document.getElementById('offlineMapDetailHint');
  if (detailRow) detailRow.hidden = routeIsSaved;
  if (detailHint) detailHint.hidden = routeIsSaved;

  if (loadSavedBtn) loadSavedBtn.classList.toggle('is-visible', hasSaved && !hasRoute);

  if (importNewBtn) {
    importNewBtn.classList.add('is-visible');
    importNewBtn.textContent = (!hasRoute && !hasSaved) ? 'Import GPX' : 'Import new GPX';
  }

  if (loadBackupBtn) {
    loadBackupBtn.classList.toggle('is-visible', !hasRoute);
    loadBackupBtn.hidden = hasRoute;
  }

  if (saveBtn) {
    if (!hasRoute) {
      saveBtn.classList.remove('is-visible');
      saveBtn.hidden = true;
      saveBtn.disabled = true;
    } else {
      saveBtn.classList.add('is-visible');
      saveBtn.hidden = false;
      if (storageKind === 'offline-route-package' || storageKind === 'gpx-cache') {
        if (unsavedChanges) {
          saveBtn.textContent = 'Update saved route';
          saveBtn.disabled = false;
        } else {
          saveBtn.textContent = 'Saved';
          saveBtn.disabled = true;
        }
      } else {
        saveBtn.textContent = 'Save Route';
        saveBtn.disabled = false;
      }
    }
  }

  if (removeRouteBtn) removeRouteBtn.classList.toggle('is-visible', hasRoute);
  if (deleteSavedBtn) deleteSavedBtn.classList.toggle('is-visible', hasSaved);
  if (exportBtn) {
    exportBtn.classList.toggle('is-visible', hasRoute);
    exportBtn.disabled = !hasRoute;
  }
  if (exportBackupBtn) {
    exportBackupBtn.classList.toggle('is-visible', hasRoute);
    exportBackupBtn.hidden = !hasRoute;
  }

  if (offlineStatus) {
    offlineStatus.textContent = hasSaved ? 'Available offline' : 'No offline package saved';
  }
  syncGpxRouteActionGroups();
  updateSharePopoverGpxState();
}


function syncGpxRouteActionGroups() {
  const groups = Array.from(document.querySelectorAll('.gpx-route-action-group'));
  groups.forEach((group) => {
    if (group.hidden) {
      group.classList.add('is-empty');
      return;
    }
    const controls = Array.from(group.querySelectorAll('button, input, select, label, p, div'));
    const hasVisibleControl = controls.some((control) => {
      if (control === group) return false;
      if (control.hidden) return false;
      if (control.classList.contains('is-hidden')) return false;
      return getComputedStyle(control).display !== 'none';
    });
    group.classList.toggle('is-empty', !hasVisibleControl);
  });
}

function buildRawGpxFromTrackLatLngs() {
  const track = Array.isArray(appState.gpxTrackLatLngs)
    ? appState.gpxTrackLatLngs.filter((pt) => Number.isFinite(pt?.lat) && Number.isFinite(pt?.lng))
    : [];
  if (!track.length) return '';
  const xml = buildGpxExport(track, []);
  return typeof xml === 'string' ? xml.trim() : '';
}

function freezePoiForOffline(point) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return null;
  const props = point.propsRef || {};
  return {
    id: String(point.id || '').trim() || null,
    lat: point.lat,
    lng: point.lng,
    category: point.categoryId || 'default',
    properties: {
      name: props.name || '',
      description: props.description || '',
      opening_hours: props.opening_hours || '',
      access: props.access || '',
      operator: props.operator || '',
      fee: props.fee || '',
      website: props.website || '',
      url: props.url || '',
      cuisine: props.cuisine || '',
      brand: props.brand || '',
      phone: props.phone || '',
      chain: props.chain || '',
      shelter_type: props.shelter_type || '',
      covered: props.covered || '',
      bench: props.bench || '',
      table: props.table || '',
      capacity: props.capacity || ''
    }
  };
}

function buildGridTexturePackage() {
  return { type: 'grid', fallbackColor: '#3b4252' };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function lon2tile(lon, z) { return Math.floor(((lon + 180) / 360) * (2 ** z)); }
function lat2tile(lat, z) {
  const rad = (lat * Math.PI) / 180;
  return Math.floor((1 - Math.log(Math.tan(rad) + (1 / Math.cos(rad))) / Math.PI) / 2 * (2 ** z));
}

function buildBufferedBoundsFromBBox(routeBBox, bufferRatio = OFFLINE_TILE_SNAPSHOT_BUFFER_RATIO) {
  if (!Array.isArray(routeBBox) || routeBBox.length !== 4) return null;
  const minLat = Number(routeBBox[0]);
  const minLng = Number(routeBBox[1]);
  const maxLat = Number(routeBBox[2]);
  const maxLng = Number(routeBBox[3]);
  if (![minLat, minLng, maxLat, maxLng].every(Number.isFinite)) return null;
  const latSpan = Math.max(Math.abs(maxLat - minLat), OFFLINE_TILE_SNAPSHOT_MIN_BUFFER_DEG);
  const lngSpan = Math.max(Math.abs(maxLng - minLng), OFFLINE_TILE_SNAPSHOT_MIN_BUFFER_DEG);
  const latPad = Math.max(latSpan * Math.max(0, bufferRatio), OFFLINE_TILE_SNAPSHOT_MIN_BUFFER_DEG);
  const lngPad = Math.max(lngSpan * Math.max(0, bufferRatio), OFFLINE_TILE_SNAPSHOT_MIN_BUFFER_DEG);
  const south = clamp(Math.min(minLat, maxLat) - latPad, -85, 85);
  const north = clamp(Math.max(minLat, maxLat) + latPad, -85, 85);
  const west = clamp(Math.min(minLng, maxLng) - lngPad, -180, 180);
  const east = clamp(Math.max(minLng, maxLng) + lngPad, -180, 180);
  return L.latLngBounds(L.latLng(south, west), L.latLng(north, east));
}

function dedupeTileCoords(coordsList = []) {
  const seen = new Set();
  const deduped = [];
  for (const coords of coordsList) {
    const key = `${coords?.z}/${coords?.x}/${coords?.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push({ x: coords.x, y: coords.y, z: coords.z });
  }
  return deduped;
}

function buildTileCoordsForBounds(bounds, zoom) {
  const world = 2 ** zoom;
  const minX = clamp(lon2tile(bounds.getWest(), zoom), 0, world - 1);
  const maxX = clamp(lon2tile(bounds.getEast(), zoom), 0, world - 1);
  const minY = clamp(lat2tile(bounds.getNorth(), zoom), 0, world - 1);
  const maxY = clamp(lat2tile(bounds.getSouth(), zoom), 0, world - 1);
  const center = bounds.getCenter();
  const centerX = lon2tile(center.lng, zoom);
  const centerY = lat2tile(center.lat, zoom);
  const coordsList = [];
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      coordsList.push({ x, y, z: zoom, dist: Math.abs(x - centerX) + Math.abs(y - centerY) });
    }
  }
  coordsList.sort((a, b) => a.dist - b.dist);
  return coordsList.map(({ x, y, z }) => ({ x, y, z }));
}

function tileToBBox(x, y, z) {
  const n = 2 ** z;
  const west = (x / n) * 360 - 180;
  const east = ((x + 1) / n) * 360 - 180;
  const north = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const south = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI;
  return [west, south, east, north];
}

function tileCenterLatLng(x, y, z) {
  const [west, south, east, north] = tileToBBox(x, y, z);
  return L.latLng((south + north) / 2, (west + east) / 2);
}

function getOfflineTileUrl(coords) {
  const subdomains = OFFLINE_TILE_PROVIDER.subdomains || ['a'];
  const subdomain = subdomains[Math.abs(coords.x + coords.y) % subdomains.length];
  return OFFLINE_TILE_PROVIDER.template
    .replace('{s}', subdomain)
    .replace('{z}', String(coords.z))
    .replace('{x}', String(coords.x))
    .replace('{y}', String(coords.y));
}

function getRouteCorridorTileCoords(latlngs, zoom, {
  corridorBufferTiles = 0
} = {}) {
  const points = (Array.isArray(latlngs) ? latlngs : [])
    .map((pt) => L.latLng(pt?.lat ?? pt?.[0], pt?.lng ?? pt?.[1]))
    .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));
  if (!points.length) return [];
  const world = 2 ** zoom;
  const radius = Math.max(0, Math.floor(Number(corridorBufferTiles) || 0));
  const seen = new Set();
  const ordered = [];
  const addLatLngPoint = (latlng) => {
    const tileX = clamp(lon2tile(latlng.lng, zoom), 0, world - 1);
    const tileY = clamp(lat2tile(latlng.lat, zoom), 0, world - 1);
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dy = -radius; dy <= radius; dy += 1) {
        const nx = tileX + dx;
        const ny = tileY + dy;
        if (nx < 0 || ny < 0 || nx >= world || ny >= world) continue;
        const key = `${zoom}/${nx}/${ny}`;
        if (seen.has(key)) continue;
        seen.add(key);
        ordered.push({ x: nx, y: ny, z: zoom });
      }
    }
  };

  const sampled = downsamplePoints(points, 2000);
  for (let idx = 0; idx < sampled.length; idx += 1) {
    const start = sampled[idx];
    addLatLngPoint(start);
    if (idx >= sampled.length - 1) continue;
    const end = sampled[idx + 1];
    const tileAX = clamp(lon2tile(start.lng, zoom), 0, world - 1);
    const tileAY = clamp(lat2tile(start.lat, zoom), 0, world - 1);
    const tileBX = clamp(lon2tile(end.lng, zoom), 0, world - 1);
    const tileBY = clamp(lat2tile(end.lat, zoom), 0, world - 1);
    const steps = Math.max(
      Math.abs(tileBX - tileAX),
      Math.abs(tileBY - tileAY),
      1
    );
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const lat = start.lat + ((end.lat - start.lat) * t);
      const lng = start.lng + ((end.lng - start.lng) * t);
      addLatLngPoint(L.latLng(lat, lng));
    }
  }
  return ordered;
}

function estimateDataUrlBytes(dataUrl) {
  if (typeof dataUrl !== 'string') return 0;
  const payload = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
  return Math.ceil((payload.length * 3) / 4);
}

async function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => resolve('');
    fr.readAsDataURL(blob);
  });
}

async function tileUrlToDataUrlViaImage(url, size = 256, timeoutMs = 10000) {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve({ ok: false, dataUrl: '', reason: 'image-timeout' });
    }, timeoutMs);

    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    img.onload = () => {
      if (done) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          done = true;
          clearTimeout(timer);
          resolve({ ok: false, dataUrl: '', reason: 'canvas-context-unavailable' });
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/png');
        done = true;
        clearTimeout(timer);
        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
          resolve({ ok: true, dataUrl, reason: 'image-canvas' });
        } else {
          resolve({ ok: false, dataUrl: '', reason: 'invalid-canvas-dataurl' });
        }
      } catch (err) {
        done = true;
        clearTimeout(timer);
        resolve({
          ok: false,
          dataUrl: '',
          reason: err?.message || 'canvas-failed',
          name: err?.name
        });
      }
    };

    img.onerror = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ ok: false, dataUrl: '', reason: 'image-error' });
    };

    img.src = url;
  });
}

async function fetchTileDataUrl(url, {
  timeoutMs = 5000,
  size = 256,
  preferImageFallback = false
} = {}) {
  const fetchOptions = (typeof isIOS === 'function' && isIOS())
    ? { mode: 'cors' }
    : { mode: 'cors', cache: 'force-cache' };

  const tryImageFallback = async (fetchErr) => {
    console.log('[offline-tiles] fetch failed, trying image fallback', {
      url,
      name: fetchErr?.name,
      message: fetchErr?.message
    });

    const fallback = await tileUrlToDataUrlViaImage(url, size, Math.max(timeoutMs, 10000));
    if (fallback.ok) {
      return {
        ok: true,
        dataUrl: fallback.dataUrl,
        bytes: estimateDataUrlBytes(fallback.dataUrl),
        method: fallback.reason || 'image-canvas'
      };
    }

    return {
      ok: false,
      dataUrl: '',
      bytes: 0,
      method: 'none',
      error: fallback.reason || fetchErr?.message || 'tile-load-failed',
      name: fallback.name || fetchErr?.name || '',
      fallbackTried: true
    };
  };

  if (preferImageFallback) {
    return tryImageFallback({ name: 'ImageFallbackOnly', message: 'preferImageFallback enabled' });
  }

  try {
    const res = await fetchWithTimeout(url, fetchOptions, timeoutMs);
    if (!res.ok) {
      console.log('[offline-tiles] tile fetch HTTP error', {
        url,
        status: res.status,
        statusText: res.statusText || ''
      });
      throw new Error(`HTTP ${res.status} ${res.statusText || ''}`.trim());
    }
    const blob = await res.blob();
    if (blob.size > OFFLINE_TILE_SNAPSHOT_MAX_TILE_BYTES) {
      throw new Error(`tile too large: ${blob.size}`);
    }
    const dataUrl = await blobToDataUrl(blob);
    if (!dataUrl || !dataUrl.startsWith('data:')) {
      throw new Error('invalid fetch data URL');
    }
    return {
      ok: true,
      dataUrl,
      bytes: estimateDataUrlBytes(dataUrl),
      method: 'fetch',
      fallbackTried: false
    };
  } catch (fetchErr) {
    return tryImageFallback(fetchErr);
  }
}

async function loadTileDataUrlForOffline(url, {
  isIosDevice = false,
  timeoutMs = 10000,
  size = 256
} = {}) {
  if (isIosDevice) {
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (blob.size > OFFLINE_TILE_SNAPSHOT_MAX_TILE_BYTES) {
        throw new Error(`tile too large: ${blob.size}`);
      }
      const dataUrl = await blobToDataUrl(blob);
      if (!dataUrl || !dataUrl.startsWith('data:')) {
        throw new Error('invalid fetch data URL');
      }
      return {
        ok: true,
        dataUrl,
        method: 'fetch',
        bytes: estimateDataUrlBytes(dataUrl)
      };
    } catch (fetchErr) {
      console.log('[offline-tiles] iOS fetch failed, trying image fallback', {
        url,
        name: fetchErr?.name,
        message: fetchErr?.message
      });
      const fallback = await tileUrlToDataUrlViaImage(url, size, timeoutMs);
      if (fallback.ok) {
        return {
          ok: true,
          dataUrl: fallback.dataUrl,
          method: fallback.reason || 'image-canvas',
          bytes: estimateDataUrlBytes(fallback.dataUrl)
        };
      }
      return {
        ok: false,
        dataUrl: '',
        method: 'none',
        error: fallback.reason || fetchErr?.message || 'tile-load-failed',
        name: fallback.name || fetchErr?.name || ''
      };
    }
  }

  return fetchTileDataUrl(url, {
    timeoutMs,
    size
  });
}

function getOfflineMapDetailSetting() {
  const value = localStorage.getItem(OFFLINE_MAP_DETAIL_KEY);
  if (['off', 'basic', 'standard', 'high', 'very_high'].includes(value)) return value;
  return DEFAULT_OFFLINE_MAP_DETAIL;
}

function setOfflineMapDetailSetting(value) {
  const normalized = ['off', 'basic', 'standard', 'high', 'very_high'].includes(value) ? value : DEFAULT_OFFLINE_MAP_DETAIL;
  localStorage.setItem(OFFLINE_MAP_DETAIL_KEY, normalized);
  return normalized;
}

function formatOfflineSaveProgress(progress) {
  const total = Math.max(0, Number(progress?.totalPlanned || 0));
  const processed = Math.max(0, Number(progress?.processed || 0));
  const saved = Math.max(0, Number(progress?.saved || 0));
  const failed = Math.max(0, Number(progress?.failed || 0));
  const percent = total > 0
    ? Math.min(100, Math.max(0, Math.round((processed / total) * 100)))
    : 0;
  return {
    percent,
    total,
    processed,
    saved,
    failed,
    text: `Saving offline map tiles: ${percent}%\n${total} tiles are loading, ${saved} saved, ${failed} failed`
  };
}

function getOfflineMapDetailPreset(detail) {
  return OFFLINE_MAP_DETAIL_PRESETS[detail] || OFFLINE_MAP_DETAIL_PRESETS.standard;
}

function getEffectiveOfflineMapDetailPreset(detail) {
  const base = OFFLINE_MAP_DETAIL_PRESETS[detail] || OFFLINE_MAP_DETAIL_PRESETS.standard;
  return {
    ...base,
    detail: OFFLINE_MAP_DETAIL_PRESETS[detail] ? detail : 'standard',
    iosSafeMode: typeof isIOS === 'function' && isIOS()
  };
}

function fetchWithTimeout(url, options = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal })
    .finally(() => clearTimeout(timer));
}

async function tryBuildTileSnapshotTexture(routeBBox, {
  latlngs = [],
  enabled = true,
  snapshotZoom = OFFLINE_TILE_SNAPSHOT_ZOOM,
  corridorBufferTiles = OFFLINE_TILE_CORRIDOR_BUFFER_TILES,
  onProgress = null
} = {}) {
  if (!enabled) return buildGridTexturePackage();
  const routeZoom = Number.isFinite(snapshotZoom)
    ? Math.max(0, Math.floor(snapshotZoom))
    : OFFLINE_TILE_SNAPSHOT_ZOOM;
  const contextZoom = Number.isFinite(OFFLINE_CONTEXT_TILE_ZOOM)
    ? Math.max(0, Math.floor(OFFLINE_CONTEXT_TILE_ZOOM))
    : 10;
  const routeCandidates = dedupeTileCoords(getRouteCorridorTileCoords(latlngs, routeZoom, {
    corridorBufferTiles
  }));
  console.log('[offline-tiles] route corridor', {
    snapshotZoom: routeZoom,
    corridorBufferTiles,
    routeCandidates: routeCandidates.length
  });
  const effectiveRouteCandidates = routeCandidates.length
    ? routeCandidates
    : buildTileCoordsForBounds(buildBufferedBoundsFromBBox(routeBBox), routeZoom);
  const contextBounds = (OFFLINE_CONTEXT_TILE_ENABLED && enabled)
    ? buildBufferedBoundsFromBBox(routeBBox, OFFLINE_CONTEXT_BBOX_BUFFER_RATIO)
    : null;
  const contextCandidates = contextBounds
    ? dedupeTileCoords(buildTileCoordsForBounds(contextBounds, contextZoom))
    : [];
  const requested = [
    ...effectiveRouteCandidates.map((coords) => ({ ...coords, role: 'route' })),
    ...contextCandidates.map((coords) => ({ ...coords, role: 'context' }))
  ];
  const tiles = [];
  let totalBytes = 0;
  let failed = 0;
  let routeTileCount = 0;
  let contextTileCount = 0;
  onProgress?.({
    phase: 'planning',
    snapshotZoom: routeZoom,
    contextZoom,
    totalPlanned: requested.length,
    routeCandidates: effectiveRouteCandidates.length,
    contextCandidates: contextCandidates.length
  });
  for (let i = 0; i < requested.length; i += 1) {
    const coords = requested[i];
    const url = getOfflineTileUrl(coords);
    try {
      const loaded = await fetchTileDataUrl(url, {
        timeoutMs: 15000,
        size: 256
      });
      if (!loaded.ok || !loaded.dataUrl) {
        throw new Error(loaded.error || loaded.reason || 'tile-load-failed');
      }
      const bytes = estimateDataUrlBytes(loaded.dataUrl);
      if (bytes > OFFLINE_TILE_SNAPSHOT_MAX_TILE_BYTES) {
        throw new Error('tile too large');
      }
      if ((totalBytes + bytes) > OFFLINE_TILE_SNAPSHOT_MAX_TOTAL_BYTES) {
        console.warn('[offline-tiles] dataUrl byte budget reached', {
          totalBytes,
          maxTotalBytes: OFFLINE_TILE_SNAPSHOT_MAX_TOTAL_BYTES,
          savedTiles: tiles.length
        });
        break;
      }
      totalBytes += bytes;
      tiles.push({
        x: coords.x,
        y: coords.y,
        z: coords.z,
        role: coords.role || 'route',
        dataUrl: loaded.dataUrl
      });
      if (coords.role === 'context') {
        contextTileCount += 1;
      } else {
        routeTileCount += 1;
      }
    } catch (err) {
      failed += 1;
      console.warn('[offline-tiles] dataUrl tile failed', {
        coords,
        url,
        message: err?.message || err?.name || err
      });
    }
    onProgress?.({
      phase: 'tiles',
      snapshotZoom: routeZoom,
      contextZoom,
      processed: i + 1,
      totalPlanned: requested.length,
      saved: tiles.length,
      failed,
      totalBytes
    });
  }
  if (!tiles.length) return buildGridTexturePackage();
  return {
    type: 'tiles',
    tileSize: 256,
    tileProvider: OFFLINE_TILE_PROVIDER.id,
    tileProviderTemplate: OFFLINE_TILE_PROVIDER.template,
    baseZoom: routeZoom,
    zoom: routeZoom,
    snapshotZoom: routeZoom,
    contextZoom,
    minAvailableZoom: Math.min(routeZoom, contextZoom),
    maxAvailableZoom: routeZoom,
    fallbackColor: '#3b4252',
    attribution: OFFLINE_TILE_PROVIDER.attribution,
    totalBytes,
    routeTileCount,
    contextTileCount,
    tiles
  };
}

async function buildOfflineRoutePackage(rawText, { onProgress } = {}) {
  console.log('[offline-route] save start');
  const latlngs = (appState.gpxTrackLatLngs || []).map((pt) => [pt.lat ?? pt[0], pt.lng ?? pt[1]]).filter((pt) => Number.isFinite(pt[0]) && Number.isFinite(pt[1]));
  if (!latlngs.length) return null;
  const lats = latlngs.map((pt) => pt[0]);
  const lngs = latlngs.map((pt) => pt[1]);
  const pois = activePoints.map(freezePoiForOffline).filter(Boolean);
  const routeBBox = [Math.min(...lats), Math.min(...lngs), Math.max(...lats), Math.max(...lngs)];
  const detail = getOfflineMapDetailSetting();
  const preset = getEffectiveOfflineMapDetailPreset(detail);
  const snapshotZoom = Number.isFinite(preset.snapshotZoom)
    ? preset.snapshotZoom
    : OFFLINE_TILE_SNAPSHOT_ZOOM;
  console.log('[offline-route] save setting', { detail, preset });
  let mapTexture = buildGridTexturePackage();
  if (!preset.enabled) {
    mapTexture.detail = detail;
    mapTexture.snapshotZoom = null;
  } else {
    mapTexture = await tryBuildTileSnapshotTexture(routeBBox, {
      latlngs,
      enabled: Boolean(preset.enabled),
      snapshotZoom,
      corridorBufferTiles: Number.isFinite(preset.corridorBufferTiles)
        ? preset.corridorBufferTiles
        : OFFLINE_TILE_CORRIDOR_BUFFER_TILES,
      onProgress
    });
    if (!mapTexture || mapTexture.type !== 'tiles' || !Array.isArray(mapTexture.tiles) || !mapTexture.tiles.length) {
      mapTexture = buildGridTexturePackage();
      mapTexture.detail = detail;
      mapTexture.snapshotZoom = null;
    } else {
      mapTexture.detail = detail;
      mapTexture.snapshotZoom = mapTexture.snapshotZoom ?? mapTexture.baseZoom ?? snapshotZoom;
    }
  }
  return {
    id: `route-${Date.now().toString(36)}`,
    createdAt: Date.now(),
    version: OFFLINE_PACKAGE_VERSION,
    route: {
      gpxRaw: rawText || '',
      latlngs,
      bbox: routeBBox,
      radius: gpxState.radiusMeters
    },
    view: { center: [map.getCenter().lat, map.getCenter().lng], zoom: map.getZoom() },
    filters: {
      categories: Array.from(filterState.kategorien || []),
      regions: Array.from(filterState.bundeslaender || [])
    },
    hiddenPoiIds: Array.from(poiVisibilityState.hiddenPoiIds || []),
    favoritePoiIds: getCurrentFavoritePoiIdsArray(),
    pois,
    mapTexture,
    offlineSaveMeta: {
      detail,
      snapshotZoom: preset.enabled ? snapshotZoom : null,
      iosSafeMode: Boolean(preset.iosSafeMode)
    }
  };
}

async function clearExistingOfflineRoutesAndTiles() {
  const rows = await listSavedOfflineRoutes();
  for (const row of rows) {
    const pkg = await window.offlineRouteStore.loadOfflineRoute(row.id);
    if (pkg?.mapTexture?.tiles?.length) {
      await deleteOfflineTilesForPackage(pkg).catch(() => {});
    }
    await window.offlineRouteStore.deleteOfflineRoute(row.id);
  }
  activeOfflineRouteId = null;
}

async function saveCurrentRouteToCache({ onProgress } = {}) {
  if (!appState.hasImportedGpx) return { ok: false, reason: 'no-route' };
  const rawText = (typeof gpxState.rawText === 'string' && gpxState.rawText.trim()) ? gpxState.rawText.trim() : buildRawGpxFromTrackLatLngs();
  if (!rawText) return { ok: false, reason: 'no-raw-gpx' };
  try {
    await clearExistingOfflineRoutesAndTiles();
    const pkg = await buildOfflineRoutePackage(rawText, { onProgress });
    if (!pkg) return { ok: false, reason: 'package-failed' };
    await window.offlineRouteStore.saveOfflineRoute(pkg);
    setCachedGpxRoute({
      gpxRaw: rawText,
      hiddenPoiIds: Array.from(poiVisibilityState.hiddenPoiIds || []),
      favoritePoiIds: getCurrentFavoritePoiIdsArray(),
      savedAt: new Date().toISOString(),
      offlineRouteId: pkg.id || null
    });
    activeOfflineRouteId = pkg.id;
    activeRouteSource = 'offline-route-package';
    // Everything (route, hidden POIs, favorites) is persisted now.
    poiVisibilityState.unsavedChanges = false;
    await listSavedOfflineRoutes();
    setGpxUiMode('cache-found');
    refreshGpxUiState();
    const detail = pkg.mapTexture?.detail || getOfflineMapDetailSetting();
    return {
      ok: true,
      id: pkg.id,
      tileCount: pkg.mapTexture?.tiles?.length || 0,
      routeTileCount: pkg.mapTexture?.routeTileCount || 0,
      contextTileCount: pkg.mapTexture?.contextTileCount || 0,
      totalBytes: pkg.mapTexture?.totalBytes || 0,
      textureType: pkg.mapTexture?.type || 'grid',
      detail,
      snapshotZoom: pkg.mapTexture?.snapshotZoom || pkg.mapTexture?.baseZoom || null,
      iosSafeMode: Boolean(pkg.offlineSaveMeta?.iosSafeMode)
    };
  } catch (err) {
    console.error('[offline-route] save failed', err);
    return { ok: false, reason: err?.message || 'unknown' };
  }
}

let offlineTextureLayer = null;
function clearOfflineTexture() {
  if (offlineTextureLayer) {
    map.removeLayer(offlineTextureLayer);
    offlineTextureLayer = null;
  }
  map.getContainer().style.background = '';
  map.getContainer().style.backgroundSize = '';
}

function redrawOfflineTilesSoon() {
  requestAnimationFrame(() => {
    if (offlineTextureLayer?.redraw) offlineTextureLayer.redraw();
    if (map?.invalidateSize) map.invalidateSize(false);
    setTimeout(() => {
      if (offlineTextureLayer?.redraw) offlineTextureLayer.redraw();
    }, 250);
  });
}

function loadImageFromDataUrl(dataUrl) {
  return new Promise((resolve) => {
    if (!dataUrl) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function applyOfflineTexture(pkg) {
  if (navigator.onLine) {
    clearOfflineTexture();
    return;
  }
  map.getContainer().dataset.offlineTileMode = 'none';
  clearOfflineTexture();
  if (!pkg?.mapTexture || pkg.mapTexture.type !== 'tiles' || !Array.isArray(pkg.mapTexture.tiles) || pkg.mapTexture.tiles.length === 0) {
    map.getContainer().dataset.offlineTileMode = 'fallback';
    map.getContainer().style.background = 'radial-gradient(circle at 25% 25%, rgba(255,255,255,0.18), transparent 35%), linear-gradient(90deg, rgba(255,255,255,0.18) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.18) 1px, transparent 1px), #3b4252';
    map.getContainer().style.backgroundSize = 'auto, 32px 32px, 32px 32px, auto';
    return;
  }
  const hasDataUrlTiles = pkg.mapTexture.tiles.some((tile) => typeof tile?.dataUrl === 'string' && tile.dataUrl.startsWith('data:image/'));
  const hasOnlyUrlTiles = pkg.mapTexture.tiles.some((tile) => tile?.url) && !hasDataUrlTiles;
  if (!hasDataUrlTiles || hasOnlyUrlTiles) {
    showMapToast('Saved route uses an old offline map format. Please save it again.');
    map.getContainer().dataset.offlineTileMode = 'fallback';
    map.getContainer().style.background = 'radial-gradient(circle at 25% 25%, rgba(255,255,255,0.18), transparent 35%), linear-gradient(90deg, rgba(255,255,255,0.18) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.18) 1px, transparent 1px), #3b4252';
    map.getContainer().style.backgroundSize = 'auto, 32px 32px, 32px 32px, auto';
    return;
  }
  map.getContainer().dataset.offlineTileMode = 'tiles';
  const routeTileMap = new Map();
  const contextTileMap = new Map();
  (pkg.mapTexture.tiles || []).forEach((tile) => {
    if (!tile?.dataUrl) return;
    const key = `${tile.z}/${tile.x}/${tile.y}`;
    const role = tile.role || 'route';
    if (role === 'context') {
      contextTileMap.set(key, tile.dataUrl);
    } else {
      routeTileMap.set(key, tile.dataUrl);
    }
  });
  const routeZoom = Number(pkg.mapTexture.snapshotZoom)
    || Number(pkg.mapTexture.baseZoom)
    || OFFLINE_TILE_SNAPSHOT_ZOOM;
  const contextZoom = Number(pkg.mapTexture.contextZoom)
    || OFFLINE_CONTEXT_TILE_ZOOM;
  let createTileLogCount = 0;
  const drawFallbackGrid = (ctx, size, color = (pkg.mapTexture.fallbackColor || '#3b4252')) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, 0, size, size);
    const step = Math.max(16, Math.floor(size / 4));
    ctx.beginPath();
    for (let i = step; i < size; i += step) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
    }
    ctx.stroke();
  };
  async function drawContextBaseForTile(ctx, coords, size, contextTiles, contextTileZoom) {
    drawFallbackGrid(ctx, size);

    if (!Number.isFinite(contextTileZoom)) return false;

    if (coords.z === contextTileZoom) {
      const dataUrl = contextTiles.get(`${contextTileZoom}/${coords.x}/${coords.y}`);
      const img = await loadImageFromDataUrl(dataUrl);
      if (!img) return false;
      ctx.drawImage(img, 0, 0, size, size);
      return true;
    }

    if (coords.z > contextTileZoom) {
      const delta = coords.z - contextTileZoom;
      const scale = 2 ** delta;
      const parentX = Math.floor(coords.x / scale);
      const parentY = Math.floor(coords.y / scale);
      const key = `${contextTileZoom}/${parentX}/${parentY}`;
      const dataUrl = contextTiles.get(key);
      const img = await loadImageFromDataUrl(dataUrl);
      if (!img) return false;

      const srcSize = size / scale;
      const srcX = (coords.x % scale) * srcSize;
      const srcY = (coords.y % scale) * srcSize;

      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, size, size);
      return true;
    }

    if (coords.z < contextTileZoom) {
      const delta = contextTileZoom - coords.z;
      const scale = 2 ** delta;
      if (scale > 8) return false;

      const startX = coords.x * scale;
      const startY = coords.y * scale;
      const childSize = size / scale;
      let drewAny = false;

      for (let dx = 0; dx < scale; dx += 1) {
        for (let dy = 0; dy < scale; dy += 1) {
          const key = `${contextTileZoom}/${startX + dx}/${startY + dy}`;
          const dataUrl = contextTiles.get(key);
          if (!dataUrl) continue;
          const img = await loadImageFromDataUrl(dataUrl);
          if (!img) continue;

          ctx.drawImage(img, dx * childSize, dy * childSize, childSize, childSize);
          drewAny = true;
        }
      }

      return drewAny;
    }

    return false;
  }

  async function drawRouteOverlayForTile(ctx, coords, size, routeTiles, routeTileZoom) {
    if (!Number.isFinite(routeTileZoom)) return false;

    if (coords.z === routeTileZoom) {
      const dataUrl = routeTiles.get(`${routeTileZoom}/${coords.x}/${coords.y}`);
      const img = await loadImageFromDataUrl(dataUrl);
      if (!img) return false;
      ctx.drawImage(img, 0, 0, size, size);
      return true;
    }

    if (coords.z > routeTileZoom) {
      const delta = coords.z - routeTileZoom;
      const scale = 2 ** delta;
      const parentX = Math.floor(coords.x / scale);
      const parentY = Math.floor(coords.y / scale);
      const key = `${routeTileZoom}/${parentX}/${parentY}`;
      const dataUrl = routeTiles.get(key);
      const img = await loadImageFromDataUrl(dataUrl);
      if (!img) return false;

      const srcSize = size / scale;
      const srcX = (coords.x % scale) * srcSize;
      const srcY = (coords.y % scale) * srcSize;

      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, size, size);
      return true;
    }

    if (coords.z < routeTileZoom) {
      const delta = routeTileZoom - coords.z;
      const scale = 2 ** delta;
      if (scale > 8) return false;

      const startX = coords.x * scale;
      const startY = coords.y * scale;
      const childSize = size / scale;
      let drewAny = false;

      for (let dx = 0; dx < scale; dx += 1) {
        for (let dy = 0; dy < scale; dy += 1) {
          const key = `${routeTileZoom}/${startX + dx}/${startY + dy}`;
          const dataUrl = routeTiles.get(key);
          if (!dataUrl) continue;
          const img = await loadImageFromDataUrl(dataUrl);
          if (!img) continue;

          ctx.drawImage(img, dx * childSize, dy * childSize, childSize, childSize);
          drewAny = true;
        }
      }

      return drewAny;
    }

    return false;
  }

  offlineTextureLayer = L.gridLayer({
    tileSize: Number(pkg.mapTexture.tileSize) || 256,
    noWrap: false,
    opacity: 1
  });
  offlineTextureLayer.createTile = function createTile(coords, done) {
    const size = Number(pkg.mapTexture.tileSize) || 256;
    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = size;
    tileCanvas.height = size;
    const ctx = tileCanvas.getContext('2d');
    (async () => {
      drawFallbackGrid(ctx, size);

      const drewContext = await drawContextBaseForTile(ctx, coords, size, contextTileMap, contextZoom);
      const drewRoute = await drawRouteOverlayForTile(ctx, coords, size, routeTileMap, routeZoom);

      if (createTileLogCount < 30) {
        console.log('[offline-tiles] render tile', {
          requested: `${coords.z}/${coords.x}/${coords.y}`,
          routeZoom,
          contextZoom,
          drewContext,
          drewRoute
        });
        createTileLogCount += 1;
      }

      done?.(null, tileCanvas);
    })().catch((err) => {
      console.warn('[offline-tiles] createTile failed', err);
      drawFallbackGrid(ctx, size);
      done?.(null, tileCanvas);
    });
    return tileCanvas;
  };
  offlineTextureLayer.addTo(map);
  if (offlineTextureLayer.bringToBack) {
    offlineTextureLayer.bringToBack();
  }
  redrawOfflineTilesSoon();
}

async function deleteOfflineTilesForPackage(pkg) {
  const tiles = Array.isArray(pkg?.mapTexture?.tiles) ? pkg.mapTexture.tiles : [];
  if (!tiles.length || !('caches' in window)) return { deleted: 0, total: 0 };

  const cache = await caches.open(OFFLINE_TILE_CACHE_NAME);
  let deleted = 0;
  const urlTiles = tiles.filter((tile) => tile?.url);

  for (const tile of urlTiles) {
    const ok = await cache.delete(tile.url, { ignoreVary: true });
    if (ok) deleted += 1;
  }

  console.log('[offline-tiles] deleted old route tiles', {
    deleted,
    total: urlTiles.length
  });

  return {
    deleted,
    total: urlTiles.length
  };
}

function fitMapToOfflineRoutePackage(pkg, { padding = 28, maxZoom = 14 } = {}) {
  const expandedBounds = gpxBBoxToLatLngBounds(gpxState.bbox);
  if (expandedBounds) {
    return applyRouteFitBounds(expandedBounds, { padding, maxZoom, reason: 'offline-expanded-bbox' });
  }
  const latlngs = Array.isArray(pkg?.route?.latlngs)
    ? pkg.route.latlngs
      .map(([lat, lng]) => L.latLng(lat, lng))
      .filter((ll) => Number.isFinite(ll.lat) && Number.isFinite(ll.lng))
    : [];
  if (!latlngs.length) return false;
  const bounds = L.latLngBounds(latlngs);
  if (!bounds.isValid()) return false;
  return applyRouteFitBounds(bounds, { padding, maxZoom, reason: 'offline-track-fallback' });
}

async function loadSavedRouteFromCache() {
  const cached = getCachedGpxRoute();
  if (cached?.gpxRaw) {
    console.debug('[gpx-cache] loading cached route hiddenPoiIds', Array.isArray(cached.hiddenPoiIds) ? cached.hiddenPoiIds.length : 0);
    if (cached.offlineRouteId && window.offlineRouteStore) {
      try {
        const pkg = await window.offlineRouteStore.loadOfflineRoute(cached.offlineRouteId);
        if (pkg?.route?.latlngs?.length) {
          if (!Array.isArray(pkg.hiddenPoiIds) || !pkg.hiddenPoiIds.length) {
            pkg.hiddenPoiIds = Array.isArray(cached.hiddenPoiIds) ? cached.hiddenPoiIds : [];
          }
          if (!Array.isArray(pkg.favoritePoiIds) || !pkg.favoritePoiIds.length) {
            pkg.favoritePoiIds = Array.isArray(cached.favoritePoiIds) ? cached.favoritePoiIds : [];
          }
          return renderOfflineRoutePackage(pkg);
        }
      } catch (err) {
        console.warn('[gpx-cache] linked offline package load failed', err);
      }
    }
    activeOfflineRouteId = null;
    await handleGpxApply({
      rawGpxText: cached.gpxRaw,
      skipFitToTrack: false,
      autoSelectRegions: true,
      uiModeAfterApply: 'cache-found',
      routeSource: 'gpx-cache',
      hiddenPoiIds: Array.isArray(cached.hiddenPoiIds) ? cached.hiddenPoiIds : [],
      favoritePoiIds: Array.isArray(cached.favoritePoiIds) ? cached.favoritePoiIds : []
    });
    return true;
  }
  const pkg = await getMostRecentSavedRoute();
  if (!pkg) return false;
  return renderOfflineRoutePackage(pkg);
}

async function updateLinkedOfflineRouteHiddenPoiIds(hiddenIds) {
  if (!window.offlineRouteStore) return false;
  const cached = getCachedGpxRoute();
  const offlineRouteId = activeOfflineRouteId || cached?.offlineRouteId || null;
  if (!offlineRouteId) return false;
  const pkg = await window.offlineRouteStore.loadOfflineRoute(offlineRouteId);
  if (!pkg) return false;
  const currentRaw = typeof gpxState.rawText === 'string' ? gpxState.rawText.trim() : '';
  const pkgRaw = typeof pkg?.route?.gpxRaw === 'string' ? pkg.route.gpxRaw.trim() : '';
  if (currentRaw && pkgRaw && currentRaw !== pkgRaw) return false;
  pkg.hiddenPoiIds = Array.from(hiddenIds || []);
  await window.offlineRouteStore.saveOfflineRoute(pkg);
  await listSavedOfflineRoutes();
  return true;
}

async function updateLinkedOfflineRouteFavoritePoiIds(favoriteIds) {
  if (!window.offlineRouteStore) return false;
  const cached = getCachedGpxRoute();
  const offlineRouteId = activeOfflineRouteId || cached?.offlineRouteId || null;
  if (!offlineRouteId) return false;
  const pkg = await window.offlineRouteStore.loadOfflineRoute(offlineRouteId);
  if (!pkg) return false;
  const currentRaw = typeof gpxState.rawText === 'string' ? gpxState.rawText.trim() : '';
  const pkgRaw = typeof pkg?.route?.gpxRaw === 'string' ? pkg.route.gpxRaw.trim() : '';
  if (currentRaw && pkgRaw && currentRaw !== pkgRaw) return false;
  pkg.favoritePoiIds = Array.isArray(favoriteIds)
    ? favoriteIds.map(String).filter(Boolean)
    : [];
  await window.offlineRouteStore.saveOfflineRoute(pkg);
  await listSavedOfflineRoutes();
  return true;
}

async function autoLoadSavedRouteWhenOffline() {
  if (navigator.onLine !== false) return false;
  if (!window.offlineRouteStore) return false;
  if (appState.hasImportedGpx) return false;

  try {
    const pkg = await getMostRecentSavedRoute();
    if (!pkg) {
      console.log('[offline-route] auto-load skipped: no saved route');
      return false;
    }

    const ok = renderOfflineRoutePackage(pkg);
    if (ok) {
      console.log('[offline-route] auto-loaded saved route');
      showMapToast('Saved route loaded for offline use.');
      return true;
    }

    console.warn('[offline-route] auto-load failed: invalid package');
    return false;
  } catch (err) {
    console.warn('[offline-route] auto-load failed', err);
    return false;
  }
}

async function clearSavedRouteCache() {
  localStorage.removeItem(GPX_CACHE_STORAGE_KEY);
  const pkg = await getMostRecentSavedRoute();
  if (pkg) {
    await window.offlineRouteStore.deleteOfflineRoute(pkg.id);
  }
  activeOfflineRouteId = null;
  activeRouteSource = null;
  await listSavedOfflineRoutes();
  setGpxUiMode('standard');
  refreshGpxUiState();
}

function renderOfflineRoutePackage(pkg) {
  if (!pkg?.route?.latlngs?.length) return false;
  activeOfflineRouteId = pkg.id || null;
  activeRouteSource = 'offline-route-package';
  const shouldUseOfflineTexture = navigator.onLine === false;
  const hasTileTexture = pkg?.mapTexture?.type === 'tiles' && Array.isArray(pkg?.mapTexture?.tiles) && pkg.mapTexture.tiles.length > 0;
  if (shouldUseOfflineTexture) {
    Object.values(baseLayers || {}).forEach((layer) => {
      if (layer && map.hasLayer(layer)) map.removeLayer(layer);
    });
    if (activeBaseLayer && map.hasLayer(activeBaseLayer)) {
      map.removeLayer(activeBaseLayer);
    }
    activeBaseLayer = null;
  } else {
    clearOfflineTexture();
    applyTheme(document.documentElement.dataset.theme === 'dark');
  }
  clearPoiLayers();
  markerCache.clear();
  gpxState.active = true;
  gpxState.rawText = pkg.route.gpxRaw || '';
  gpxState.radiusMeters = Number(pkg.route.radius) || (DEFAULT_GPX_RADIUS_KM * 1000);
  poiVisibilityState.hiddenPoiIds = new Set(Array.isArray(pkg.hiddenPoiIds) ? pkg.hiddenPoiIds : []);
  poiVisibilityState.hideModeActive = false;
  poiVisibilityState.hideMultipleActive = false;
  poiVisibilityState.showHiddenActive = false;
  restoreFavoritePoiIds(Array.isArray(pkg.favoritePoiIds) ? pkg.favoritePoiIds : [], { refreshMap: false });
  poiVisibilityState.unsavedChanges = false;
  appState.hasImportedGpx = true;
  updatePoiHideControlsVisibility();
  appState.clusterThresholdManual = false;
  appState.clusterThresholdAutoDirty = true;
  appState.isOfflineMode = shouldUseOfflineTexture;
  appState.gpxTrackLatLngs = pkg.route.latlngs.map(([lat, lng]) => L.latLng(lat, lng));
  gpxState.points = appState.gpxTrackLatLngs.map((ll) => ({ lat: ll.lat, lon: ll.lng }));
  gpxState.sampledPoints = downsamplePoints(gpxState.points);
  gpxState.bbox = computeExpandedBBox(gpxState.sampledPoints, gpxState.radiusMeters);
  map.setMinZoom(0);
  map.setMaxZoom(19);

  const trackGeoJson = {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: pkg.route.latlngs.map(([lat, lng]) => [lng, lat])
      },
      properties: {}
    }]
  };
  renderGpxTrack(trackGeoJson);
  const offlinePois = Array.isArray(pkg.pois) ? pkg.pois : [];
  activePoints = offlinePois.map((poi, index) => {
    const lat = Number(poi?.lat);
    const lng = Number(poi?.lng);
    const categoryId = poi?.category || 'default';
    const normalizedId = String(poi?.id || '').trim();
    return {
      id: normalizedId || `offline-${index}-${categoryId}-${lat.toFixed(6)}-${lng.toFixed(6)}`,
      lat,
      lng,
      categoryId,
      propsRef: {
        ...(poi?.properties || {}),
        categoryId,
        categoryLabel: categoryLabelMap[categoryId] || markerLabel(categoryId, poi?.properties || {})
      }
    };
  }).filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng));
  const restoredHiddenCount = poiVisibilityState.hiddenPoiIds.size;
  const hasRestoredHiddenPoiMatch = restoredHiddenCount > 0
    && activePoints.some((point) => poiVisibilityState.hiddenPoiIds.has(point.id));
  console.debug('[offline-route] restored hidden POIs', {
    restoredHiddenCount,
    hasRestoredHiddenPoiMatch,
    offlinePoiCount: activePoints.length
  });
  rebuildGridIndex(activePoints);

  let hasFittedToRoute = false;
  if (shouldUseOfflineTexture && hasTileTexture) {
    applyOfflineTexture(pkg);
    hasFittedToRoute = fitMapToOfflineRoutePackage(pkg);
    offlineTextureLayer?.redraw?.();
    map.invalidateSize(false);
  } else if (shouldUseOfflineTexture) {
    applyOfflineTexture(pkg);
    hasFittedToRoute = fitMapToOfflineRoutePackage(pkg);
    offlineTextureLayer?.redraw?.();
    map.invalidateSize(false);
  } else {
    clearOfflineTexture();
    applyTheme(document.documentElement.dataset.theme === 'dark');
    hasFittedToRoute = fitMapToOfflineRoutePackage(pkg);
    if (!hasFittedToRoute) {
      if (Array.isArray(pkg.view?.center) && Number.isFinite(pkg.view.center[0]) && Number.isFinite(pkg.view.center[1])) {
        map.setView(pkg.view.center, Number.isFinite(pkg.view.zoom) ? pkg.view.zoom : 12, { animate: false });
        hasFittedToRoute = true;
      } else {
        hasFittedToRoute = fitMapToGpxTrack({ padding: 28, maxZoom: 16 });
      }
    }
  }
  syncPoiZoomForRouteView('offline-route-load');
  syncRouteClusterThresholdToVisible('offline-route-load');
  refreshRouteDependentClustering({ reason: hasFittedToRoute ? 'offline-route-load-after-fit' : 'offline-route-load-no-fit' });
  if (hasFittedToRoute) {
    requestAnimationFrame(() => {
      map.invalidateSize(false);
      gpxState.routeLengthKm = computeRouteLengthKm(appState.gpxTrackLatLngs);
      currentKmMarkerIntervalKm = null;
      currentKmMarkerRenderKey = null;
      refreshGpxKilometerMarkersForZoom({ reason: 'offline-route-load-after-fit' });
      syncRouteClusterThresholdToVisible('offline-route-load-raf');
      refreshRouteDependentClustering({ reason: 'offline-route-load-after-fit-raf' });
      setTimeout(() => {
        syncRouteClusterThresholdToVisible('offline-route-load-timeout');
        refreshRouteDependentClustering({ reason: 'offline-route-load-after-fit-timeout' });
      }, 100);
    });
  } else {
    gpxState.routeLengthKm = computeRouteLengthKm(appState.gpxTrackLatLngs);
    currentKmMarkerIntervalKm = null;
    currentKmMarkerRenderKey = null;
    refreshGpxKilometerMarkersForZoom({ reason: 'offline-route-load-no-fit' });
  }
  setGpxUiMode('cache-found');
  refreshGpxUiState();
  return true;
}

function buildPoiExportData(point) {
  if (!point) return null;
  const props = point.propsRef || {};
  const categoryLabel = props.categoryLabel || categoryLabelMap[point.categoryId] || markerLabel(point.categoryId, props);
  const name = (props.name || categoryLabel || 'POI').trim();
  const type = point.categoryId || categoryLabel || 'poi';
  const cmt = cmtKeywordForCategory(point.categoryId);
  const descParts = [];
  if (props.opening_hours) descParts.push(`opening_hours=${props.opening_hours}`);
  if (props.access) descParts.push(`access=${props.access}`);
  if (props.operator) descParts.push(`operator=${props.operator}`);
  if (props.check_date) descParts.push(`check_date=${props.check_date}`);
  if (props.fee) descParts.push(`fee=${props.fee}`);
  if (props.url) descParts.push(`url=${props.url}`);
  const desc = descParts.length ? descParts.join('; ') : '';
  return {
    lat: point.lat,
    lon: point.lng,
    name,
    desc,
    cmt,
    type
  };
}

function cmtKeywordForCategory(category) {
  const safeCategory = category || '';
  const byCategory = {
    supermarkets: 'convenience_store',
    kiosks: 'convenience_store',
    vending_snacks: 'control',
    shelters: 'camping',
    accommodation: 'lodging',
    bakerys_cafes: 'coffee',
    drinking_water: 'water',
    toilets_public: 'restroom',
    fuel: 'gas',
    fast_food: 'food'
  };
  return byCategory[safeCategory] || 'dot';
}

function collectVisiblePoisForExport() {
  if (!map) return [];
  const bounds = map.getBounds();
  const visiblePoints = getVisiblePoints(bounds, 0);
  const unique = new Set();
  const result = [];
  visiblePoints.forEach((point) => {
    const data = buildPoiExportData(point);
    if (!data) return;
    const key = `${Number(data.lat).toFixed(6)}|${Number(data.lon).toFixed(6)}|${data.name}`;
    if (unique.has(key)) return;
    unique.add(key);
    result.push(data);
  });
  return result;
}









function buildGpxExport(trackLatLngs, visiblePois) {
  const trackPoints = Array.isArray(trackLatLngs) ? trackLatLngs : [];
  const pois = Array.isArray(visiblePois) ? visiblePois : [];
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Munchies Maps" xmlns="http://www.topografix.com/GPX/1/1">',
    '<trk><name>Imported route + POIs</name><trkseg>'
  ];
  trackPoints.forEach((latlng) => {
    const lat = latlng.lat ?? latlng[0];
    const lon = latlng.lng ?? latlng[1];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    lines.push(`<trkpt lat="${lat}" lon="${lon}"></trkpt>`);
  });
  lines.push('</trkseg></trk>');
  pois.forEach((poi) => {
    if (!Number.isFinite(poi.lat) || !Number.isFinite(poi.lon)) return;
    lines.push(`<wpt lat="${poi.lat}" lon="${poi.lon}">`);
    if (poi.name) {
      lines.push(`<name>${escapeXml(poi.name)}</name>`);
    }
    if (poi.cmt) {
      lines.push(`<cmt>${escapeXml(poi.cmt)}</cmt>`);
    }
    if (poi.desc) {
      lines.push(`<desc>${escapeXml(poi.desc)}</desc>`);
    }
    lines.push('<sym>Dot</sym>');
    lines.push(`<type>${escapeXml(poi.type)}</type>`);
    lines.push('</wpt>');
  });
  lines.push('</gpx>');
  return lines.join('');
}

function downloadGpxExport(xml) {
  const blob = new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'munchiesmaps_route_with_pois.gpx';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function downloadRouteBackup(content, fileName) {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

const SNACK_BACKUP_NAMES = [
  'pretzel-pedals',
  'taco-trails',
  'donut-detour',
  'pizza-paceline',
  'cookie-cruise',
  'waffle-wheels',
  'ramen-ride',
  'bagel-brevet',
  'burrito-bikepack',
  'falafel-freewheel',
  'nachos-nightshift',
  'croissant-climb',
  'brownie-bonking',
  'muffin-miles',
  'sandwich-sprint',
  'fries-fixie',
  'popcorn-pacer',
  'pancake-pursuit',
  'dumpling-descent'
];

function getBackupDateTimeParts(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return {
    dateStr: `${year}-${month}-${day}`,
    timeStr: `${hours}${minutes}`
  };
}

function getRandomSnackBackupName() {
  return SNACK_BACKUP_NAMES[Math.floor(Math.random() * SNACK_BACKUP_NAMES.length)] || 'snack-spin';
}

function buildRouteBackupPayload() {
  const hiddenPoiIds = Array.from(poiVisibilityState.hiddenPoiIds || []);
  const hiddenPoiSnapshots = hiddenPoiIds.map((id) => {
    const point = activePoints.find((entry) => String(entry?.id) === String(id));
    return window.MunchiesRouteState.buildHiddenPoiSnapshot(point);
  });
  return window.MunchiesRouteState.createRouteBackup({
    gpxRaw: gpxState.rawText,
    routeHash: poiVisibilityState.routeHash,
    radiusMeters: gpxState.radiusMeters,
    hiddenPoiIds,
    hiddenPoiSnapshots,
    selectedCategories: Array.from(filterState.kategorien || []),
    selectedRegions: Array.from(filterState.bundeslaender || []),
    favoritePoiIds: getCurrentFavoritePoiIdsArray(),
    activeRouteSource
  });
}

function setupGpxExportButton() {
  const exportBtn = document.getElementById('gpxExportBtn');
  const saveBtn = document.getElementById('gpxSaveBtn');
  const refreshTilesBtn = document.getElementById('gpxRefreshTilesBtn');
  const loadSavedBtn = document.getElementById('gpxLoadSavedBtn');
  const deleteSavedBtn = document.getElementById('gpxDeleteSavedBtn');
  const importNewBtn = document.getElementById('gpxImportNewBtn');
  const removeRouteBtn = document.getElementById('gpxRemoveRouteBtn');
  const loadRouteBackupBtn = document.getElementById('loadRouteBackupBtn');
  const exportRouteBackupBtn = document.getElementById('exportRouteBackupBtn');
  setGpxUiMode(hasSavedGpxRoute() ? 'cache-found' : 'standard');
  refreshGpxUiState();
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      if (!appState?.hasImportedGpx) {
        showMapToast('Import a GPX first.');
        return;
      }
      const exportedCount = exportPoisWithGpx();
      if (exportedCount > 0) {
        showMapToast('POIs exported to GPX.');
      } else {
        showMapToast('Route exported without POIs.');
      }
    });
  }
  if (saveBtn) {
    const handleSaveRoute = async () => {
      const progressEl = document.getElementById('offlineSaveProgress');
      const setOfflineSaveProgress = (text) => {
        if (progressEl) progressEl.textContent = text;
      };
      saveBtn.disabled = true;
      if (refreshTilesBtn) refreshTilesBtn.disabled = true;
      try {
        setOfflineSaveProgress('Preparing offline route package…');
        showMapToast('Refreshing and saving offline route…');
        const result = await saveCurrentRouteToCache({
          onProgress: (progress) => {
            if (progress?.phase === 'planning') {
              const total = Number(progress?.totalPlanned || 0);
              const snapshotZoom = progress?.snapshotZoom ? ` at zoom ${progress.snapshotZoom}` : '';
              setOfflineSaveProgress(
                `Preparing offline map tiles${snapshotZoom}…\n${total} tiles are loading, 0 saved, 0 failed`
              );
              return;
            }
            const formatted = formatOfflineSaveProgress(progress);
            setOfflineSaveProgress(formatted.text);
          }
        });
        console.log('[offline-route] save result', result);
        if (result?.ok) {
          if (result.tileCount > 0) {
            const sizeMb = (Number(result.totalBytes || 0) / 1024 / 1024).toFixed(1);
            const hasReliableSize = Number(result.totalBytes || 0) > 0;
            const routeTiles = Number(result.routeTileCount || 0);
            const contextTiles = Number(result.contextTileCount || 0);
            showMapToast(
              routeTiles > 0 || contextTiles > 0
                ? `Route saved with ${routeTiles} route tiles and ${contextTiles} context tiles.`
                : `Route saved with ${result.tileCount} offline map tiles.`
            );
            setOfflineSaveProgress(
              hasReliableSize
                ? (result.snapshotZoom != null
                  ? ((routeTiles > 0 || contextTiles > 0)
                    ? `Saved ${routeTiles} route tiles and ${contextTiles} context tiles at route zoom ${result.snapshotZoom} (~${sizeMb} MB).`
                    : `Saved ${result.tileCount} map tiles at zoom ${result.snapshotZoom} (~${sizeMb} MB).`)
                  : `Saved ${result.tileCount} map tiles (~${sizeMb} MB).`)
                : (result.snapshotZoom != null
                  ? ((routeTiles > 0 || contextTiles > 0)
                    ? `Saved ${routeTiles} route tiles and ${contextTiles} context tiles at route zoom ${result.snapshotZoom}.`
                    : `Saved ${result.tileCount} map tiles at zoom ${result.snapshotZoom}.`)
                  : `Saved ${result.tileCount} map tiles.`)
            );
          } else {
            showMapToast('Route saved without offline map tiles.');
            setOfflineSaveProgress('Route saved without offline map tiles.');
          }
        } else {
          console.warn('[offline-route] save failed reason', result?.reason);
          if (result?.reason === 'no-route' || result?.reason === 'no-raw-gpx') {
            showMapToast('No route to save.');
            setOfflineSaveProgress(`Could not save route: ${result?.reason || 'unknown error'}`);
          } else {
            showMapToast('Could not save route.');
            setOfflineSaveProgress(`Could not save route: ${result?.reason || 'unknown error'}`);
          }
        }
        refreshGpxUiState();
      } finally {
        saveBtn.disabled = false;
        if (refreshTilesBtn) refreshTilesBtn.disabled = false;
      }
    };
    saveBtn.addEventListener('click', () => handleSaveRoute());
    if (refreshTilesBtn) {
      refreshTilesBtn.addEventListener('click', () => handleSaveRoute());
    }
  }
  if (loadSavedBtn) {
    loadSavedBtn.addEventListener('click', () => {
      loadSavedRouteFromCache()
        .then((ok) => {
          if (ok) {
            showMapToast('Saved route loaded.');
          } else {
            showMapToast('No offline route available');
          }
        })
        .catch(() => {
          showMapToast('Saved route is invalid and was removed.');
        });
    });
  }
  if (removeRouteBtn) {
    removeRouteBtn.addEventListener('click', () => {
      resetGpxState();
      showMapToast('Route removed from map.');
    });
  }
  if (deleteSavedBtn) {
    deleteSavedBtn.addEventListener('click', async () => {
      if (!hasSavedGpxRoute()) return;
      await clearSavedRouteCache();
      showMapToast('Saved route removed.');
    });
  }
  if (importNewBtn) {
    importNewBtn.addEventListener('click', () => {
      setGpxUiMode('import-open');
      refreshGpxUiState();
    });
  }
  if (exportRouteBackupBtn) {
    exportRouteBackupBtn.addEventListener('click', async () => {
      const backup = buildRouteBackupPayload();
      if (!backup) {
        showMapToast('No route data available for backup');
        return;
      }
      const { dateStr, timeStr } = getBackupDateTimeParts(new Date());
      const snack = getRandomSnackBackupName();
      const fileName = `munchies-backup-${dateStr}-${timeStr}-${snack}.json`;
      const json = JSON.stringify(backup, null, 2);
      if (navigator.share && typeof File !== 'undefined') {
        try {
          const file = new File([json], fileName, { type: 'application/json' });
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file], title: fileName });
            return;
          }
        } catch (error) {
          console.warn('Route backup share failed, using download fallback.', error);
        }
      }
      downloadRouteBackup(json, fileName);
    });
  }
  if (loadRouteBackupBtn) {
    loadRouteBackupBtn.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,.munchies-route.json,application/json';
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const text = await readFileAsText(file);
          const parsed = window.MunchiesRouteState.parseRouteBackup(text);
          if (!parsed.ok) {
            showMapToast(parsed.error === 'missing-route' ? 'Backup is missing route data' : 'Invalid route backup file');
            return;
          }
          const { backup } = parsed;
          const hiddenPoiIds = backup.hiddenPoiIds;
          await handleGpxApply({
            rawGpxText: backup.gpxRaw,
            routeSource: 'backup-import',
            hiddenPoiIds,
            favoritePoiIds: backup.favoritePoiIds,
            uiModeAfterApply: 'import-open',
            skipFitToTrack: false,
            autoSelectRegions: true
          });
          if (backup.radiusMeters) {
            const radiusKm = clampRadiusKm(backup.radiusMeters / 1000);
            gpxState.radiusMeters = radiusKm * 1000;
            const radiusInput = document.getElementById('gpxRadiusKm');
            if (radiusInput) radiusInput.value = radiusKm.toFixed(1);
          }
          if (backup.selectedCategories) filterState.kategorien = new Set(backup.selectedCategories);
          if (backup.selectedRegions) filterState.bundeslaender = new Set(backup.selectedRegions);
          poiVisibilityState.hiddenPoiIds = new Set(hiddenPoiIds);
          poiVisibilityState.hideModeActive = false;
          poiVisibilityState.hideMultipleActive = false;
          poiVisibilityState.showHiddenActive = false;
          restoreFavoritePoiIds(backup.favoritePoiIds, { refreshMap: false });
          poiVisibilityState.unsavedChanges = false;
          updatePoiHideControlsVisibility();
          refreshGpxUiState();
          await applyCurrentMapFiltersAndClustering({ reason: 'backup-import', refreshRouteClustering: true });
          showMapToast('Route backup loaded');
        } catch (error) {
          console.error('Route backup import failed', error);
          showMapToast('Could not load route backup');
        }
      });
      input.click();
    });
  }
}





function setupRainRadar() {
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

function setupOfflineMapDetailControl() {
  const select = document.getElementById('offlineMapDetailSelect');
  const hint = document.getElementById('offlineMapDetailHint');
  if (!select) return;
  if (hint) {
    hint.textContent = 'Offline maps are saved along the route at the selected detail level. A coarse surrounding map is included for context.';
  }
  select.value = getOfflineMapDetailSetting();
  select.addEventListener('change', () => {
    const value = setOfflineMapDetailSetting(select.value);
    const preset = getEffectiveOfflineMapDetailPreset(value);
    showMapToast(
      preset.enabled
        ? `Offline map detail: ${preset.label}`
        : 'Offline map detail: No map'
    );
  });
}

function downsamplePoints(points, maxPoints = 2000) {
  if (!Array.isArray(points) || !points.length) return [];
  const step = Math.max(1, Math.ceil(points.length / maxPoints));
  const sampled = points.filter((_, idx) => idx % step === 0);
  const last = points[points.length - 1];
  if (sampled[sampled.length - 1] !== last) {
    sampled.push(last);
  }
  return sampled;
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function computeExpandedBBox(points, radiusMeters) {
  if (!points.length) return null;
  let minLat = points[0].lat, maxLat = points[0].lat, minLon = points[0].lon, maxLon = points[0].lon;
  points.forEach(({ lat, lon }) => {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  });
  const latBuffer = radiusMeters / 111320;
  const avgLatRad = ((minLat + maxLat) / 2) * (Math.PI / 180);
  const lonBuffer = radiusMeters / (111320 * Math.max(Math.cos(avgLatRad), 0.0001));
  return {
    minLat: minLat - latBuffer,
    maxLat: maxLat + latBuffer,
    minLon: minLon - lonBuffer,
    maxLon: maxLon + lonBuffer
  };
}

function isPointInBBox(lat, lon, bbox) {
  if (!bbox) return true;
  return !(lat < bbox.minLat || lat > bbox.maxLat || lon < bbox.minLon || lon > bbox.maxLon);
}

function isFeatureNearGpx(feature) {
  if (!gpxState.active || !gpxState.sampledPoints.length) return true;
  if (!feature || !feature.geometry || feature.geometry.type !== 'Point') return false;
  const coords = feature.geometry.coordinates || [];
  const lon = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (!isPointInBBox(lat, lon, gpxState.bbox)) return false;

  const radius = gpxState.radiusMeters;
  let minDist = Infinity;
  for (let i = 0; i < gpxState.sampledPoints.length; i++) {
    const pt = gpxState.sampledPoints[i];
    const dist = haversineMeters(lat, lon, pt.lat, pt.lon);
    if (dist < minDist) minDist = dist;
    if (minDist <= radius) break;
  }
  return minDist <= radius;
}

function filteredFeatures(entry) {
  if (!entry || !Array.isArray(entry.originalFeatures)) return [];
  if (!gpxState.active) return entry.originalFeatures;
  if (!gpxState.sampledPoints || !gpxState.sampledPoints.length) return [];
  return entry.originalFeatures.filter((f) => isFeatureNearGpx(f));
}

function triggerApplyFilters() {
  clearTimeout(applyFiltersTimer);
  applyFiltersTimer = setTimeout(() => applyFilters().catch(err => console.error(err)), 150);
}

function measureDrawerWidth() {
  const drawer = document.getElementById('layerDrawer');
  if (!drawer) return;
  const headers = drawer.querySelectorAll('.accordion-header');
  if (!headers.length) return;

  // Allow natural sizing to measure intrinsic widths
  drawer.style.width = 'auto';

  let maxHeaderWidth = 0;
  headers.forEach((header) => {
    maxHeaderWidth = Math.max(maxHeaderWidth, header.scrollWidth);
  });

  const BUFFER = 24;
  const MIN_WIDTH = 260;
  const MAX_WIDTH = Math.min(window.innerWidth * 0.92, 420);
  const targetWidth = Math.min(Math.max(maxHeaderWidth + BUFFER, MIN_WIDTH), MAX_WIDTH);

  drawer.style.width = `${targetWidth}px`;
}

function setupDrawerWidthMeasurement() {
  const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  // Measure once immediately and again after fonts settle to avoid jumps
  measureDrawerWidth();
  fontsReady.then(measureDrawerWidth).catch(() => measureDrawerWidth());

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(measureDrawerWidth, 150);
  });
}

function setClusterThreshold(value, { source = 'system' } = {}) {
  const clamped = clampClusterThreshold(value);
  viewportClusterThreshold = clamped;
  if (source === 'manual') {
    appState.clusterThresholdManual = true;
    appState.clusterThresholdAutoDirty = false;
  } else if (source === 'auto') {
    appState.clusterThresholdManual = false;
    appState.clusterThresholdAutoDirty = false;
  }
  syncClusterThresholdInput();
  if (clamped === DEFAULT_CLUSTER_THRESHOLD) {
    localStorage.removeItem(CLUSTER_THRESHOLD_KEY);
  } else {
    localStorage.setItem(CLUSTER_THRESHOLD_KEY, String(clamped));
  }
  return clamped;
}

function setMinPoiZoom(value) {
  const clamped = clampMinPoiZoom(value);
  minPoiZoom = clamped;
  syncMinPoiZoomInput();
  if (clamped === DEFAULT_MIN_POI_ZOOM) {
    localStorage.removeItem(MIN_POI_ZOOM_KEY);
  } else {
    localStorage.setItem(MIN_POI_ZOOM_KEY, String(clamped));
  }
  return clamped;
}

function setupClusterThresholdControl() {
  const input = document.getElementById('clusterThresholdInput');
  if (!input) return;

  const applyThreshold = () => {
    setClusterThreshold(input.value, { source: 'manual' });
    updateClusteringForViewport();
  };

  input.value = String(viewportClusterThreshold);
  input.addEventListener('change', applyThreshold);
  input.addEventListener('blur', applyThreshold);
}

function setupMinPoiZoomControl() {
  const input = document.getElementById('minPoiZoomInput');
  if (!input) return;

  const applyMinPoiZoom = () => {
    setMinPoiZoom(input.value);
    updateClusteringForViewport();
    if (typeof debouncedUrlUpdate === 'function') debouncedUrlUpdate();
  };

  input.value = String(minPoiZoom);
  input.addEventListener('change', applyMinPoiZoom);
  input.addEventListener('blur', applyMinPoiZoom);
}

function syncClusterThresholdInput() {
  const input = document.getElementById('clusterThresholdInput');
  if (input) input.value = String(viewportClusterThreshold);
}

function syncMinPoiZoomInput() {
  const input = document.getElementById('minPoiZoomInput');
  if (input) input.value = String(minPoiZoom);
}

function shouldShowPoisAtCurrentZoom() {
  if (!map || typeof map.getZoom !== 'function') return true;
  if (gpxState.active || appState.hasImportedGpx) return true;
  return map.getZoom() >= minPoiZoom;
}

function setupBadgeToggle() {
  const toggle = document.getElementById('toggleBadges');
  if (!toggle) return;
  toggle.checked = appState.showBadges;
  toggle.addEventListener('change', () => {
    appState.showBadges = toggle.checked;
    updateBadgeDependentToggles(toggle.checked, true);
    updateClusteringForViewport();
    if (typeof debouncedUrlUpdate === 'function') {
      debouncedUrlUpdate();
    }
  });
  updateBadgeDependentToggles(toggle.checked, false);
}

function setupHideNoBadgesToggle() {
  const toggle = document.getElementById('toggleHideNoBadges');
  if (!toggle) return;
  toggle.checked = appState.hideNoBadges;
  toggle.addEventListener('change', () => {
    appState.hideNoBadges = toggle.checked;
    updateClusteringForViewport();
    if (typeof debouncedUrlUpdate === 'function') {
      debouncedUrlUpdate();
    }
  });
}

function setupIncludeMissingToggle() {
  const toggle = document.getElementById('toggleIncludeMissingOH');
  if (!toggle) return;
  toggle.checked = appState.includeMissingData;
  toggle.addEventListener('change', () => {
    appState.includeMissingData = toggle.checked;
    updateClusteringForViewport();
    if (typeof debouncedUrlUpdate === 'function') {
      debouncedUrlUpdate();
    }
  });
}

function updateBadgeDependentToggles(enabled, resetState) {
  const hideToggle = document.getElementById('toggleHideNoBadges');
  const includeToggle = document.getElementById('toggleIncludeMissingOH');
  if (!hideToggle || !includeToggle) return;
  hideToggle.disabled = !enabled;
  includeToggle.disabled = !enabled;
  const hideRow = hideToggle.closest('.checkrow');
  const includeRow = includeToggle.closest('.checkrow');
  if (hideRow) hideRow.classList.toggle('is-disabled', !enabled);
  if (includeRow) includeRow.classList.toggle('is-disabled', !enabled);
  if (!enabled && resetState) {
    hideToggle.checked = false;
    includeToggle.checked = false;
    appState.hideNoBadges = false;
    appState.includeMissingData = false;
  }
}

function setAccordionHandlers() {
  const drawerContent = qs('#layerDrawer .menu-content');
  const refreshDrawerLayout = () => {
    if (!drawerContent) return;
    requestAnimationFrame(() => {
      drawerContent.scrollTop = drawerContent.scrollTop;
      void drawerContent.offsetHeight;
    });
  };

  qsa('.accordion-header[data-target]').forEach((header) => {
    const targetId = header.getAttribute('data-target');
    const body = qs(`#${targetId}`);
    if (!body) return;
    const toggle = (activeHeader) => {
      const next = !body.classList.contains('open');
      body.classList.toggle('open', next);
      activeHeader.setAttribute('aria-expanded', next ? 'true' : 'false');
      refreshDrawerLayout();
      // Debug helper: temporarily inspect tap geometry via getBoundingClientRect() on activeHeader/body.
    };

    on(header, 'click', (event) => {
      const activeHeader = event.currentTarget;
      if (!activeHeader) return;
      toggle(activeHeader);
    });

    if (header.tagName !== 'BUTTON') {
      on(header, 'keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          const activeHeader = event.currentTarget || event.target.closest('.accordion-header');
          if (!activeHeader) return;
          toggle(activeHeader);
        }
      });
    }
  });
}

function setDrawerState(isOpen) {
  const drawer = qs('#layerDrawer');
  const backdrop = qs('#layerDrawerBackdrop');
  const toggleBtn = qs('#layerDrawerToggle');
  if (!drawer || !backdrop || !toggleBtn) return;
  drawer.classList.toggle('open', isOpen);
  drawer.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
  backdrop.classList.toggle('open', isOpen);
  backdrop.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
  toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

function setupDrawer() {
  const drawer = qs('#layerDrawer');
  const backdrop = qs('#layerDrawerBackdrop');
  const toggleBtn = qs('#layerDrawerToggle');
  const closeBtn = qs('#layerDrawerClose');

  const openDrawer = () => setDrawerState(true);
  const closeDrawer = () => setDrawerState(false);

  on(toggleBtn, 'click', () => {
    if (drawer.classList.contains('open')) {
      closeDrawer();
    } else {
      openDrawer();
    }
  });
  on(closeBtn, 'click', closeDrawer);
  on(backdrop, 'click', closeDrawer);
  on(document, 'keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('open')) closeDrawer();
  });
}

function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
}

function isAndroid() {
  return /Android/i.test(navigator.userAgent);
}

function isMobile() {
  return isIOS() || isAndroid();
}

function googleMapsWebUrl(lat, lon) {
  return `https://www.google.com/maps?q=${encodeURIComponent(lat + ',' + lon)}`;
}

function googleMapsAndroidIntentUrl(lat, lon) {
  const q = encodeURIComponent(lat + ',' + lon);
  const fallback = encodeURIComponent(googleMapsWebUrl(lat, lon));
  return `intent://maps.google.com/maps?q=${q}#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=${fallback};end`;
}

function googleMapsIOSSchemeUrl(lat, lon) {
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

function popupHtml(props, categoryId, lat, lng) {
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
  const popupPoiId = getPoiStableId({ properties: p }, `${p.bundeslandId || ''}__${p.categoryId || categoryId || ''}`);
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

const MARKER_ICON_CACHE = new Map();

function markerLabel(layerKey, featureProps) {
  const { key, config } = getLayerIconConfig(layerKey, featureProps);
  return config.label || categoryLabelMap[key] || layerKey || 'Location';
}

function normalizeOpeningHours(value) {
  if (typeof value !== 'string') return '';
  return value.trim();
}

function safeGetState(openingHours, date) {
  if (!openingHours || typeof openingHours.getState !== 'function') return null;
  try {
    const state = openingHours.getState(date);
    return typeof state === 'boolean' ? state : null;
  } catch (err) {
    return null;
  }
}

function isAlwaysOpen(openingHours) {
  if (!openingHours) return null;
  if (typeof openingHours.is_24_7 === 'boolean') return openingHours.is_24_7;
  if (typeof openingHours.is_24_7 === 'function') return openingHours.is_24_7();
  if (typeof openingHours.is24_7 === 'function') return openingHours.is24_7();
  if (typeof openingHours.getState !== 'function') return null;

  let sawUnknown = false;
  const base = new Date();
  base.setHours(12, 0, 0, 0);
  const hours = [0, 6, 12, 18, 23];
  for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
    for (const hour of hours) {
      const sample = new Date(base);
      sample.setDate(base.getDate() + dayOffset);
      sample.setHours(hour, 0, 0, 0);
      const state = safeGetState(openingHours, sample);
      if (state === null) {
        sawUnknown = true;
        continue;
      }
      if (state === false) return false;
    }
  }
  if (sawUnknown) return null;
  return true;
}

function isOpenAtTimeAnyDay(openingHours, hour, minute = 0) {
  if (!openingHours || typeof openingHours.getState !== 'function') return null;
  const base = new Date();
  base.setHours(12, 0, 0, 0);
  let sawUnknown = false;
  for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
    const sample = new Date(base);
    sample.setDate(base.getDate() + dayOffset);
    sample.setHours(hour, minute, 0, 0);
    const state = safeGetState(openingHours, sample);
    if (state === true) return true;
    if (state === null) sawUnknown = true;
  }
  if (sawUnknown) return null;
  return false;
}

function isOpenAfter21ViaLib(openingHours) {
  return isOpenAtTimeAnyDay(openingHours, 21, 0);
}

function isOpenAfter21(openingHoursString) {
  if (typeof openingHoursString !== 'string') return false;
  const normalized = openingHoursString
    .replace(/^opening_hours\s*:\s*/i, '')
    .trim()
    .replace(/\s*([,;])\s*/g, '$1')
    .replace(/\s*-\s*/g, '-');
  if (!normalized) return false;

  const rules = normalized.split(';').map((rule) => rule.trim()).filter(Boolean);
  const timeRangeRegex = /(\d{1,2}:\d{2})-(\d{1,2}:\d{2})/g;
  const openEndedRegex = /(\d{1,2}:\d{2})\s*\+/g;
  const openEndedRangeRegex = /(\d{1,2}:\d{2})-(\d{1,2}:\d{2})\s*\+/g;
  const targetMinutes = 21 * 60;

  const parseMinutes = (time) => {
    const [hourStr, minuteStr] = time.split(':');
    const hour = Number.parseInt(hourStr, 10);
    const minute = Number.parseInt(minuteStr, 10);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
    if (hour === 24 && minute >= 0 && minute <= 59) return 24 * 60 + minute;
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return hour * 60 + minute;
  };

  for (const rule of rules) {
    timeRangeRegex.lastIndex = 0;
    openEndedRegex.lastIndex = 0;
    openEndedRangeRegex.lastIndex = 0;
    let match;
    let foundRange = false;

    while ((match = openEndedRangeRegex.exec(rule)) !== null) {
      const start = parseMinutes(match[1]);
      if (start === null) continue;
      if (targetMinutes >= start) return true;
    }

    while ((match = openEndedRegex.exec(rule)) !== null) {
      const start = parseMinutes(match[1]);
      if (start === null) continue;
      if (targetMinutes >= start) return true;
    }

    while ((match = timeRangeRegex.exec(rule)) !== null) {
      foundRange = true;
      const start = parseMinutes(match[1]);
      const end = parseMinutes(match[2]);
      if (start === null || end === null) continue;
      if (end >= start) {
        if (targetMinutes >= start && targetMinutes < end) return true;
      } else {
        if (targetMinutes >= start || targetMinutes < end) return true;
      }
    }
    if (!foundRange) continue;
  }
  return false;
}

function parseOpeningHours(value) {
  if (typeof opening_hours !== 'function') return null;
  try {
    return new opening_hours(value);
  } catch (err) {
    return null;
  }
}

// Badge priority: 24h overrides 🌙; assume 24h if missing opening_hours for selected layers.
function getBadgeType(layerKey, props = {}) {
  const normalizedLayer = resolveLayerKey(layerKey, props);
  const openingHoursRaw = normalizeOpeningHours(props.opening_hours);
  const assumes24h = ASSUME_24H_LAYERS.has(normalizedLayer);
  const isNightLayer = NIGHT_OPEN_LAYERS.has(normalizedLayer);
  let badgeType = null;

  if (!openingHoursRaw) {
    badgeType = assumes24h ? 'twentyfour' : null;
    if (DEBUG_BADGES && (assumes24h || isNightLayer)) {
      console.log('Badge check', { layerKey: normalizedLayer, opening_hours: openingHoursRaw, badgeType });
    }
    return badgeType;
  }

  if (OPEN_24H_PATTERNS.some((pattern) => pattern.test(openingHoursRaw))) {
    badgeType = 'twentyfour';
    if (DEBUG_BADGES && (assumes24h || isNightLayer)) {
      console.log('Badge check', { layerKey: normalizedLayer, opening_hours: openingHoursRaw, badgeType });
    }
    return badgeType;
  }

  const parsed = parseOpeningHours(openingHoursRaw);
  const alwaysOpen = parsed ? isAlwaysOpen(parsed) : null;

  if (alwaysOpen === true) {
    badgeType = 'twentyfour';
    if (DEBUG_BADGES && (assumes24h || isNightLayer)) {
      console.log('Badge check', { layerKey: normalizedLayer, opening_hours: openingHoursRaw, badgeType });
    }
    return badgeType;
  }
  if (!isNightLayer) {
    if (DEBUG_BADGES && (assumes24h || isNightLayer)) {
      console.log('Badge check', { layerKey: normalizedLayer, opening_hours: openingHoursRaw, badgeType });
    }
    return null;
  }

  if (parsed) {
    const openAt21 = isOpenAfter21ViaLib(parsed);
    if (openAt21 === true) {
      badgeType = 'moon';
      if (DEBUG_BADGES && (assumes24h || isNightLayer)) {
        console.log('Badge check', { layerKey: normalizedLayer, opening_hours: openingHoursRaw, badgeType });
      }
      return badgeType;
    }
    if (openAt21 === false) {
      if (DEBUG_BADGES && (assumes24h || isNightLayer)) {
        console.log('Badge check', { layerKey: normalizedLayer, opening_hours: openingHoursRaw, badgeType });
      }
      return null;
    }
  }

  const openLate = isOpenAfter21(openingHoursRaw);
  badgeType = openLate ? 'moon' : null;
  if (DEBUG_BADGES && (assumes24h || isNightLayer)) {
    console.log('Badge check', { layerKey: normalizedLayer, opening_hours: openingHoursRaw, badgeType });
  }
  return badgeType;
}

function getLayerMarkerIcon(layerKey, featureProps = {}, _options = {}) {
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

function createClusterIcon(cluster) {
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

const poiPlain = L.layerGroup();

const poiCluster = L.markerClusterGroup({
  showCoverageOnHover: false,
  spiderfyOnMaxZoom: true,
  disableClusteringAtZoom: 18,
  chunkedLoading: true,
  chunkInterval: 50,
  chunkDelay: 25,
  removeOutsideVisibleBounds: true,
  iconCreateFunction: createClusterIcon
});
// leaflet.markercluster bug: with chunkedLoading, addLayers() keeps processing chunks in a
// timeout even after the group was removed from the map (cluster -> plain switch during fast
// zooming), and then throws on `this._map.getMinZoom()`. Skip those leftover chunks; the next
// renderWithMode() clears and re-adds the markers anyway.
const originalClusterAddLayer = poiCluster._addLayer;
poiCluster._addLayer = function guardedAddLayer(...args) {
  if (!this._map) return undefined;
  return originalClusterAddLayer.apply(this, args);
};
// The last chunk then calls _recursivelyAddChildrenToMap() on the top cluster, same problem.
if (L.MarkerCluster && !L.MarkerCluster.prototype.__mmGuarded) {
  const originalAddChildrenToMap = L.MarkerCluster.prototype._recursivelyAddChildrenToMap;
  L.MarkerCluster.prototype._recursivelyAddChildrenToMap = function guardedAddChildrenToMap(...args) {
    if (!this._group || !this._group._map) return undefined;
    return originalAddChildrenToMap.apply(this, args);
  };
  L.MarkerCluster.prototype.__mmGuarded = true;
}

function pruneMarkerCache() {
  if (markerCache.size <= MARKER_CACHE_LIMIT) return;
  const entries = Array.from(markerCache.entries()).sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  const excess = markerCache.size - MARKER_CACHE_LIMIT;
  for (let i = 0; i < excess; i++) {
    markerCache.delete(entries[i][0]);
  }
}

function markerFromPoint(point) {
  if (!point) return null;
  const { id, lat, lng, categoryId, propsRef } = point;
  if (id == null) return null;
  const markerIcon = getLayerMarkerIcon(categoryId, propsRef);
  const cached = markerCache.get(id);
  if (cached) {
    cached.lastUsed = renderCounter;
    cached.marker.setLatLng([lat, lng]);
    cached.marker.setIcon(markerIcon);
    cached.marker.setPopupContent(() => popupHtml(propsRef, categoryId, lat, lng));
    cached.marker.options.poiData = {
      name: propsRef?.name,
      category: categoryId,
      opening_hours: propsRef?.opening_hours,
      access: propsRef?.access,
      operator: propsRef?.operator,
      fee: propsRef?.fee,
      url: propsRef?.url
    };
    const cachedEl = cached.marker.getElement?.();
    if (cachedEl) {
      cachedEl.classList.toggle('mm-marker--hidden', poiVisibilityState.hiddenPoiIds.has(id) && poiVisibilityState.showHiddenActive);
      cachedEl.classList.toggle('mm-marker--favorite', hasActiveRoute() && isPoiFavorite(id));
    }
    return cached.marker;
  }
  const marker = L.marker([lat, lng], { icon: markerIcon });
  marker.on('click', (event) => {
    if (!(poiVisibilityState.hideModeActive && poiVisibilityState.hideMultipleActive)) return;
    poiVisibilityState.hiddenPoiIds.add(id);
    poiVisibilityState.unsavedChanges = true;
    if (event?.originalEvent) {
      event.originalEvent.preventDefault();
      event.originalEvent.stopPropagation();
    }
    marker.closePopup();
    applyCurrentMapFiltersAndClustering({ reason: 'hide-multiple-tap' });
  });
  marker.bindPopup(() => popupHtml(propsRef, categoryId, lat, lng));
  marker.options.poiData = {
    name: propsRef?.name,
    category: categoryId,
    opening_hours: propsRef?.opening_hours,
    access: propsRef?.access,
    operator: propsRef?.operator,
    fee: propsRef?.fee,
    url: propsRef?.url
  };
  markerCache.set(id, { marker, lastUsed: renderCounter });
  marker.on('add', () => {
    const el = marker.getElement?.();
    if (!el) return;
    el.classList.toggle('mm-marker--hidden', poiVisibilityState.hiddenPoiIds.has(id) && poiVisibilityState.showHiddenActive);
    el.classList.toggle('mm-marker--favorite', hasActiveRoute() && isPoiFavorite(id));
  });
  return marker;
}

function gridKey(lng, lat) {
  const x = Math.floor(lng / GRID_CELL_SIZE);
  const y = Math.floor(lat / GRID_CELL_SIZE);
  return `${x}:${y}`;
}

function rebuildGridIndex(points) {
  const index = new Map();
  points.forEach((pt, idx) => {
    const key = gridKey(pt.lng, pt.lat);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(idx);
  });
  gridIndex = index;
}

function collectIndicesInSegment(south, north, west, east) {
  const minX = Math.floor(west / GRID_CELL_SIZE);
  const maxX = Math.floor(east / GRID_CELL_SIZE);
  const minY = Math.floor(south / GRID_CELL_SIZE);
  const maxY = Math.floor(north / GRID_CELL_SIZE);
  const indices = [];
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      const pts = gridIndex.get(`${x}:${y}`);
      if (!pts) continue;
      for (const idx of pts) {
        const pt = activePoints[idx];
        if (!pt) continue;
        if (pt.lat >= south && pt.lat <= north && pt.lng >= west && pt.lng <= east) {
          indices.push(idx);
        }
      }
    }
  }
  return indices;
}

function getPaddedBounds(bounds, paddingPx = 0) {
  if (!map || !bounds || !paddingPx) return bounds;
  const size = map.getSize();
  const topLeft = map.containerPointToLatLng(L.point(-paddingPx, -paddingPx));
  const bottomRight = map.containerPointToLatLng(L.point(size.x + paddingPx, size.y + paddingPx));
  return L.latLngBounds(topLeft, bottomRight);
}

function getVisiblePointIndices(bounds, paddingPx = 0) {
  const padded = paddingPx ? getPaddedBounds(bounds, paddingPx) : bounds;
  if (!padded) return [];
  const south = padded.getSouth();
  const north = padded.getNorth();
  const west = padded.getWest();
  const east = padded.getEast();

  if (west <= east) {
    return collectIndicesInSegment(south, north, west, east);
  }

  const left = collectIndicesInSegment(south, north, west, 180);
  const right = collectIndicesInSegment(south, north, -180, east);
  return left.concat(right);
}

function getVisiblePoints(bounds, paddingPx = 0) {
  const points = getVisiblePointIndices(bounds, paddingPx)
    .map((idx) => activePoints[idx])
    .filter(Boolean);
  return filterDisplayablePoints(points);
}

// Hidden/favourite/badge filters shared by the 2D markers and the 3D view.
function filterDisplayablePoints(points) {
  const visibilityFiltered = points.filter((point) => {
    const isHidden = poiVisibilityState.hiddenPoiIds.has(point.id);
    if (isHidden && !poiVisibilityState.showHiddenActive) return false;
    if (poiVisibilityState.favoritesOnlyActive && !isPoiFavorite(point.id)) return false;
    return true;
  });
  if (!appState.showBadges || !appState.hideNoBadges) {
    return visibilityFiltered;
  }
  const badgeMemo = new Map();
  return visibilityFiltered.filter((point) => {
    if (!point) return false;
    if (!badgeMemo.has(point.id)) {
      badgeMemo.set(point.id, getBadgeType(point.categoryId, point.propsRef));
    }
    const badgeType = badgeMemo.get(point.id);
    if (badgeType === 'twentyfour' || badgeType === 'moon') {
      return true;
    }
    if (appState.includeMissingData) {
      const openingHoursRaw = normalizeOpeningHours(point.propsRef?.opening_hours);
      return !openingHoursRaw;
    }
    return false;
  });
}

function getVisiblePoiCount(bounds) {
  if (!map) return 0;
  if (!shouldShowPoisAtCurrentZoom()) return 0;
  const viewportBounds = bounds || map.getBounds();
  return getVisiblePoints(viewportBounds, 0).length;
}

function updateVisiblePoiCountStatus(count) {
  const statusEl = document.getElementById('visiblePoiCountStatus');
  if (!statusEl) return;
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  statusEl.textContent = `Visible POIs: ${safeCount}`;
}

function clearPoiLayers() {
  poiCluster.clearLayers();
  poiPlain.clearLayers();
  if (map.hasLayer(poiPlain)) map.removeLayer(poiPlain);
  if (map.hasLayer(poiCluster)) map.removeLayer(poiCluster);
  currentMode = null;
}

function renderWithMode(mode) {
  const normalizedMode = mode === 'cluster' ? 'cluster' : 'plain';
  if (!map) return;

  const bounds = map.getBounds();
  const paddingPx = normalizedMode === 'cluster' ? 300 : 0;
  renderCounter++;

  const visiblePoints = getVisiblePoints(bounds, paddingPx);

  poiCluster.clearLayers();
  poiPlain.clearLayers();

  if (!visiblePoints.length) {
    if (map.hasLayer(poiPlain)) map.removeLayer(poiPlain);
    if (map.hasLayer(poiCluster)) map.removeLayer(poiCluster);
    currentMode = normalizedMode;
    pruneMarkerCache();
    return;
  }

  if (normalizedMode === 'cluster') {
    const markers = visiblePoints.map((pt) => markerFromPoint(pt)).filter(Boolean);
    poiCluster.addLayers(markers);
    if (!map.hasLayer(poiCluster)) map.addLayer(poiCluster);
    if (map.hasLayer(poiPlain)) map.removeLayer(poiPlain);
  } else {
    visiblePoints.forEach((pt) => {
      const marker = markerFromPoint(pt);
      if (marker) poiPlain.addLayer(marker);
    });
    if (!map.hasLayer(poiPlain)) map.addLayer(poiPlain);
    if (map.hasLayer(poiCluster)) map.removeLayer(poiCluster);
  }

  pruneMarkerCache();
  currentMode = normalizedMode;
}

function renderPois(pointsArray) {
  activePoints = Array.isArray(pointsArray) ? pointsArray : [];
  rebuildGridIndex(activePoints);
  updateClusteringForViewport();
}

function updateClusteringForViewport() {
  if (!map) return;
  window.MunchiesMap3D?.notifyDataChanged?.();
  if (!shouldShowPoisAtCurrentZoom()) {
    updateVisiblePoiCountStatus(0);
    clearPoiLayers();
    if (!zoomHintActive) {
      showMapToast('Zoome weiter hinein, um POIs anzuzeigen.');
      zoomHintActive = true;
    }
    return;
  }
  zoomHintActive = false;
  const bounds = map.getBounds();
  const visibleCount = getVisiblePoiCount(bounds);
  updateVisiblePoiCountStatus(visibleCount);
  const nextMode = visibleCount > viewportClusterThreshold ? 'cluster' : 'plain';
  renderWithMode(nextMode);
}

const debouncedViewportUpdate = debounce(() => updateClusteringForViewport(), CLUSTER_DEBOUNCE_MS);
const debouncedAutoRegionUpdate = debounce(() => updateAutoActiveRegionsFromViewport(), CLUSTER_DEBOUNCE_MS);
const debouncedUrlUpdate = debounce(() => updateUrlFromCurrentState({ replace: true }), SHARE_URL_UPDATE_DEBOUNCE_MS);
const debouncedGpxKmMarkerRefresh = debounce(
  () => refreshGpxKilometerMarkersForZoom({ reason: 'moveend' }),
  CLUSTER_DEBOUNCE_MS
);
map.on('moveend', debouncedViewportUpdate);
map.on('zoomend', debouncedViewportUpdate);
map.on('moveend', debouncedAutoRegionUpdate);
map.on('zoomend', debouncedAutoRegionUpdate);
map.on('moveend', debouncedUrlUpdate);
map.on('zoomend', debouncedUrlUpdate);
map.on('zoomend', () => {
  refreshGpxKilometerMarkersForZoom({ reason: 'zoomend' });
});
map.on('moveend', debouncedGpxKmMarkerRefresh);

if (window.MunchiesMap3D) {
  window.MunchiesMap3D.init({
    getMap: () => map,
    getPoints: () => (Array.isArray(activePoints) ? filterDisplayablePoints(activePoints) : []),
    getRouteLatLngs: () => (Array.isArray(appState.gpxTrackLatLngs) ? appState.gpxTrackLatLngs : []),
    // Same rules as updateClusteringForViewport: min POI zoom, then the clustering threshold.
    getPoiDisplayMode: () => {
      if (!shouldShowPoisAtCurrentZoom()) return 'hidden';
      return getVisiblePoiCount(map.getBounds()) > viewportClusterThreshold ? 'cluster' : 'plain';
    },
    // Markup of the 2D Leaflet markers, reused for the 3D DOM markers.
    getMarkerSpec: (point) => {
      const opts = getLayerMarkerIcon(point.categoryId, point.propsRef).options;
      const classes = [opts.className];
      if (poiVisibilityState.hiddenPoiIds.has(point.id) && poiVisibilityState.showHiddenActive) classes.push('mm-marker--hidden');
      if (hasActiveRoute() && isPoiFavorite(point.id)) classes.push('mm-marker--favorite');
      const size = Array.isArray(opts.iconSize) ? opts.iconSize[0] : DEFAULT_MARKER_SIZE;
      return { html: opts.html, className: classes.join(' '), size };
    },
    getMarkerStateKey: () => [
      appState.showBadges ? 1 : 0,
      poiVisibilityState.showHiddenActive ? 1 : 0,
      Array.from(poiVisibilityState.hiddenPoiIds).join(','),
      hasActiveRoute() ? Array.from(poiVisibilityState.favoritePoiIds).join(',') : ''
    ].join('|'),
    getClusterSpec: (count) => {
      const opts = createClusterIcon({ getChildCount: () => count }).options;
      return { html: opts.html, className: opts.className, size: opts.iconSize.x };
    },
    popupHtml: (point) => popupHtml(point.propsRef, point.categoryId, point.lat, point.lng),
    isDark: () => document.documentElement.dataset.theme === 'dark',
    toast: (message) => showMapToast(message),
    updateUrl: () => updateUrlFromCurrentState({ replace: true }),
    disableRainRadar: () => { if (window.rainRadar?.isActive?.()) document.getElementById('rainRadarBtn')?.click(); }
  });
}

async function loadGeoJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Fetch failed for ${url}: HTTP ${r.status}`);
  return await r.json();
}

function sortRegions(a, b) {
  const countryA = (a?.country_label || a?.country || '').toString();
  const countryB = (b?.country_label || b?.country || '').toString();
  const byCountry = countryA.localeCompare(countryB, undefined, { sensitivity: 'base' });
  if (byCountry !== 0) return byCountry;
  const labelA = (a?.label || a?.id || '').toString();
  const labelB = (b?.label || b?.id || '').toString();
  return labelA.localeCompare(labelB, undefined, { sensitivity: 'base' });
}

async function loadManifest() {
  const r = await fetch(MANIFEST_URL);
  if (!r.ok) throw new Error(`Manifest could not be loaded (HTTP ${r.status})`);
  const data = await r.json();
  const rawRegions = Array.isArray(data.regions)
    ? data.regions
    : (Array.isArray(data.bundeslaender) ? data.bundeslaender : []);
  const regions = rawRegions
    .map((region) => {
      const label = region?.label || region?.id || '';
      const countryLabel = region?.country_label || region?.country || '';
      const filterLabel = countryLabel ? `${label} (${countryLabel})` : label;
      return { ...region, filterLabel };
    })
    .sort(sortRegions);
  const categories = Array.isArray(data.categories) ? data.categories : [];
  buildRegionGeometryCache(regions);
  return { regions, bundeslaender: regions, categories };
}

function getRegionById(regionId) {
  const regions = Array.isArray(manifestData?.regions) ? manifestData.regions : [];
  return regions.find((region) => region?.id === regionId) || null;
}

function getGeoJsonPath(regionEntry) {
  const explicitPath = String(regionEntry?.path || '').trim().replace(/^\/+|\/+$/g, '');
  if (explicitPath) return explicitPath;

  const normalizedCountry = normalizeTextToken(regionEntry?.country).replace(/[^\w-]/g, '');
  const normalizedRegion = normalizeTextToken(regionEntry?.region).replace(/[^\w-]/g, '');
  if (normalizedCountry && normalizedRegion) {
    return `${normalizedCountry}/${normalizedRegion}`;
  }

  const fallbackId = normalizeRegionId(regionEntry?.id);
  return fallbackId || '';
}

async function ensureDataset(bundeslandId, categoryId) {
  const key = comboKey(bundeslandId, categoryId);
  if (datasetCache.has(key)) return datasetCache.get(key);
  if (missingCache.has(key)) return null;

  const region = getRegionById(bundeslandId);
  const regionPath = getGeoJsonPath(region);
  const url = `resources/geojson/${regionPath}/${categoryId}.geojson?v=${APP_VERSION}`;

  console.log('[dataset-load]', {
    regionId: bundeslandId,
    country: region?.country || region?.country_label || 'unknown',
    path: regionPath,
    category: categoryId
  });
  if (isRomaniaRegion(region)) {
    console.log('[dataset-load][ro]', {
      regionId: bundeslandId,
      country: region?.country,
      countryLabel: region?.country_label,
      manifestRegion: region?.region,
      manifestPath: region?.path,
      resolvedPath: regionPath,
      category: categoryId
    });
  }

  try {
    const geojson = await loadGeoJSON(url);
    const features = Array.isArray(geojson.features) ? geojson.features : [];
    const normalized = [];
    features.forEach((f) => {
      if (!f || !f.geometry || f.geometry.type !== 'Point') return;
      const coords = f.geometry.coordinates || [];
      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      f.properties = f.properties || {};
      f.properties.bundeslandId = bundeslandId;
      f.properties.categoryId = categoryId;
      f.properties.categoryLabel = categoryLabelMap[categoryId];
      normalized.push(f);
    });
    const entry = { status: 'ready', originalFeatures: normalized };
    datasetCache.set(key, entry);
    return entry;
  } catch (err) {
    if (!missingCache.has(key)) {
      console.warn(`GeoJSON missing for ${regionPath}/${categoryId} (region ${bundeslandId}):`, err);
      if (isRomaniaRegion(region)) {
        console.warn('[dataset-load-failed][ro]', {
          regionId: bundeslandId,
          country: region?.country,
          countryLabel: region?.country_label,
          regionIdNormalized: normalizeRegionId(region?.id || region?.region),
          attemptedPath: regionPath,
          category: categoryId
        });
      }
      missingCache.add(key);
    }
    return null;
  }
}

async function loadDatasetsForCombos(combos, runId) {
  if (!combos.length) return;
  const tasks = combos.map(({ bundeslandId, categoryId }) => async () => {
    if (runId !== filterRunId) return;
    await ensureDataset(bundeslandId, categoryId);
  });
  await runQueue(tasks, DATASET_LOAD_CONCURRENCY, runId);
}

async function buildPointsFromCombos(combos, runId) {
  const points = [];
  for (const { key } of combos) {
    if (runId !== filterRunId) return null;
    const entry = datasetCache.get(key);
    if (!entry || entry.status !== 'ready') continue;
    const entryKey = key;
    const feats = filteredFeatures(entry);
    for (const f of feats) {
      const coords = f.geometry?.coordinates || [];
      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        const poiId = getPoiStableId(f, entryKey);
        if (!poiId) continue;
        points.push({ id: poiId, lat, lng: lon, categoryId: f.properties?.categoryId, propsRef: f.properties });
      }
    }
    if (points.length % 2000 === 0) {
      await new Promise(requestAnimationFrame);
    }
  }
  return points;
}

async function buildPointsFromReadySelected(selectedStates, selectedCats, runId) {
  const points = [];
  const stateArray = Array.from(selectedStates || []);
  const catArray = Array.from(selectedCats || []);
  for (const bundeslandId of stateArray) {
    for (const categoryId of catArray) {
      if (runId !== filterRunId) return null;
      const key = comboKey(bundeslandId, categoryId);
      const entry = datasetCache.get(key);
      if (!entry || entry.status !== 'ready') continue;
      const feats = filteredFeatures(entry);
      for (const f of feats) {
        const coords = f.geometry?.coordinates || [];
        const lon = Number(coords[0]);
        const lat = Number(coords[1]);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          const poiId = getPoiStableId(f, key);
          if (!poiId) continue;
          points.push({ id: poiId, lat, lng: lon, categoryId: f.properties?.categoryId, propsRef: f.properties });
        }
      }
    }
    if (points.length % 2000 === 0) {
      await new Promise(requestAnimationFrame);
    }
  }
  return points;
}

async function applyFilters() {
  if (appState.isOfflineMode) {
    renderPois(activePoints || []);
    return;
  }
  const runId = ++filterRunId;
  const selectedStates = new Set(filterState.bundeslaender);
  const selectedCats = new Set(filterState.kategorien);

  if (!selectedStates.size || !selectedCats.size) {
    renderPois([]);
    return;
  }

  const mapBounds = map?.getBounds?.() || null;
  const visibleStates = getVisibleStateIds(mapBounds, selectedStates, manifestData);
  let regionsToLoad = getRegionsToLoad({
    mapBounds,
    selectedStates,
    manifestData,
    gpxActive: gpxState.active || Boolean(appState.gpxLayer),
    gpxLayer: appState.gpxLayer
  });

  if (!regionsToLoad.size && visibleStates.size) {
    regionsToLoad = visibleStates;
  }
  if (!regionsToLoad.size) {
    const fallbackState = Array.from(selectedStates)[0];
    if (fallbackState) regionsToLoad = new Set([fallbackState]);
  }
  console.log('[filters] visible=%d selected=%d regionsToLoad=%d', visibleStates.size, selectedStates.size, regionsToLoad.size);

  const combos = buildCombosForStates(regionsToLoad, selectedCats);
  await loadDatasetsForCombos(combos, runId);
  await new Promise(requestAnimationFrame);
  if (runId !== filterRunId) return;
  const points = await buildPointsFromCombos(combos, runId);
  if (runId !== filterRunId || !points) return;
  renderPois(points);
}

function resetGpxState() {
  gpxState.active = false;
  poiVisibilityState.hideModeActive = false;
  poiVisibilityState.hideMultipleActive = false;
  poiVisibilityState.showHiddenActive = false;
  clearFavoritePoiIds({ refreshMap: false });
  poiVisibilityState.hiddenPoiIds.clear();
  poiVisibilityState.unsavedChanges = false;
  poiVisibilityState.routeHash = null;
  activeRouteSource = null;
  gpxState.points = [];
  gpxState.sampledPoints = [];
  gpxState.radiusMeters = DEFAULT_GPX_RADIUS_KM * 1000;
  gpxState.bbox = null;
  gpxState.geoJson = null;
  gpxState.rawText = null;
  gpxState.routeLengthKm = 0;
  currentKmMarkerIntervalKm = null;
  currentKmMarkerRenderKey = null;
  appState.hasImportedGpx = false;
  appState.clusterThresholdAutoDirty = true;
  if (navigator.onLine) appState.isOfflineMode = false;
  appState.gpxTrackLatLngs = [];
  appState.gpxLayer = null;
  const fileInput = document.getElementById('gpxFileInput');
  const radiusInput = document.getElementById('gpxRadiusKm');
  const err = document.getElementById('gpxError');
  clearGpxTrack();
  if (fileInput) fileInput.value = '';
  if (radiusInput) radiusInput.value = DEFAULT_GPX_RADIUS_KM.toFixed(1);
  if (err) err.textContent = '';
  setGpxUiMode(hasSavedGpxRoute() ? 'cache-found' : 'standard');
  refreshGpxUiState();
  updatePoiHideControlsVisibility();
  refreshRouteDependentClustering({ reason: 'gpx-reset' });
}

async function handleGpxApply({ rawGpxText = null, skipFitToTrack = false, autoSelectRegions = true, uiModeAfterApply = 'import-open', routeSource = 'new-gpx-import', hiddenPoiIds = null, favoritePoiIds = null } = {}) {
  const errorEl = document.getElementById('gpxError');
  const radiusInput = document.getElementById('gpxRadiusKm');
  const fileInput = document.getElementById('gpxFileInput');
  if (errorEl) errorEl.textContent = '';

  const clampedKm = clampRadiusKm(radiusInput ? radiusInput.value : DEFAULT_GPX_RADIUS_KM);
  if (radiusInput) radiusInput.value = clampedKm.toFixed(1);
  const radiusMeters = clampedKm * 1000;

  let trackPoints = gpxState.points;
  let gpxGeoJson = gpxState.geoJson;
  let gpxRawText = gpxState.rawText;
  const file = fileInput?.files?.[0];
  const hasNewFile = Boolean(file);
  const hasRawTextInput = typeof rawGpxText === 'string' && rawGpxText.trim().length > 0;
  if (hasRawTextInput) {
    try {
      const normalizedRaw = rawGpxText.trim();
      const parsed = parseGpxText(normalizedRaw);
      trackPoints = parsed.points;
      gpxGeoJson = buildGpxGeoJson(parsed.xml);
      gpxRawText = normalizedRaw;
    } catch (err) {
      if (errorEl) errorEl.textContent = 'Saved GPX route is invalid.';
      throw err;
    }
  } else if (file) {
    try {
      const text = await readFileAsText(file);
      const parsed = parseGpxText(text);
      trackPoints = parsed.points;
      gpxGeoJson = buildGpxGeoJson(parsed.xml);
      gpxRawText = text;
    } catch (err) {
      if (errorEl) errorEl.textContent = 'Could not read the file.';
      return;
    }
  } else if (!trackPoints || !trackPoints.length) {
    if (errorEl) errorEl.textContent = 'Please select a valid GPX file.';
    return;
  }

  if (!trackPoints || !trackPoints.length) {
    if (errorEl) errorEl.textContent = 'Please select a valid GPX file.';
    return;
  }

  const sampled = downsamplePoints(trackPoints);
  if (!sampled.length) {
    if (errorEl) errorEl.textContent = 'No points found in the GPX file.';
    return;
  }

  const shouldRestoreSavedHiddenPois = Array.isArray(hiddenPoiIds);
  const shouldRestoreSavedFavoritePois = Array.isArray(favoritePoiIds);
  // New manual GPX imports intentionally clear previously hidden POIs.
  // GPX cache / offline package loads pass hiddenPoiIds so they are restored after reset.
  resetPoiVisibilityState({ clearHidden: routeSource === 'new-gpx-import' });
  clearFavoritePoiIds({ refreshMap: false });
  gpxState.points = trackPoints;
  gpxState.sampledPoints = sampled;
  gpxState.radiusMeters = radiusMeters;
  gpxState.bbox = computeExpandedBBox(sampled, radiusMeters);
  gpxState.geoJson = gpxGeoJson;
  gpxState.rawText = gpxRawText;
  gpxState.active = true;
  poiVisibilityState.routeHash = simpleStableHash(gpxRawText || trackPoints.map((pt) => `${pt.lat},${pt.lon}`).join('|'));
  activeRouteSource = routeSource;
  activeOfflineRouteId = routeSource === 'offline-route-package' ? activeOfflineRouteId : null;
  if (shouldRestoreSavedHiddenPois) {
    poiVisibilityState.hiddenPoiIds = new Set(hiddenPoiIds);
  }
  if (shouldRestoreSavedFavoritePois) {
    restoreFavoritePoiIds(favoritePoiIds, { refreshMap: false });
  }
  updatePoiHideControlsVisibility();
  appState.hasImportedGpx = true;
  appState.clusterThresholdManual = false;
  appState.clusterThresholdAutoDirty = true;
  appState.gpxTrackLatLngs = trackPoints.map((pt) => L.latLng(pt.lat, pt.lon));
  console.log('[gpx] route loaded, scheduling cluster refresh', {
    points: appState.gpxTrackLatLngs?.length || 0,
    bbox: gpxState.bbox
  });

  console.log('GPX points:', trackPoints.length, 'sampled:', sampled.length, 'radiusMeters:', radiusMeters);

  renderGpxTrack(gpxGeoJson);
  if (autoSelectRegions && (hasNewFile || hasRawTextInput)) {
    autoSelectRegionsByGpxRoute();
  }
  let hasFittedToTrack = false;
  if (!skipFitToTrack && (hasNewFile || hasRawTextInput)) {
    hasFittedToTrack = fitMapToGpxTrack({ padding: 28, maxZoom: 16 });
  }
  if (hasFittedToTrack) {
    await waitForMapStabilizedAfterFit();
    syncPoiZoomForRouteView('gpx-import-after-fit');
    gpxState.routeLengthKm = computeRouteLengthKm(appState.gpxTrackLatLngs);
    currentKmMarkerIntervalKm = null;
    currentKmMarkerRenderKey = null;
    refreshGpxKilometerMarkersForZoom({ reason: 'gpx-import-after-fit' });
  } else {
    syncPoiZoomForRouteView('gpx-import-no-fit');
    gpxState.routeLengthKm = computeRouteLengthKm(appState.gpxTrackLatLngs);
    currentKmMarkerIntervalKm = null;
    currentKmMarkerRenderKey = null;
    refreshGpxKilometerMarkersForZoom({ reason: 'gpx-import-no-fit' });
  }
  setGpxUiMode(uiModeAfterApply);
  refreshGpxUiState();
  updatePoiHideControlsVisibility();

  await applyCurrentMapFiltersAndClustering({
    reason: hasFittedToTrack ? 'gpx-import-after-fit' : 'gpx-import-no-fit',
    refreshRouteClustering: true
  });
  syncRouteClusterThresholdToVisible(hasFittedToTrack ? 'gpx-import-after-fit' : 'gpx-import-no-fit');
  updateClusteringForViewport();
  if (hasFittedToTrack) {
    requestAnimationFrame(() => {
      map.invalidateSize(false);
      syncRouteClusterThresholdToVisible('gpx-import-after-fit-raf');
      refreshRouteDependentClustering({ reason: 'gpx-import-after-fit-raf' });
      setTimeout(() => {
        syncRouteClusterThresholdToVisible('gpx-import-after-fit-timeout');
        refreshRouteDependentClustering({ reason: 'gpx-import-after-fit-timeout' });
      }, 100);
    });
  }
}

function resetAllFilters() {
  regionManualModeById.clear();
  autoActiveRegionIds = getRegionsIntersectingBounds(map.getBounds(), manifestData);
  filterState.bundeslaender = getEffectiveActiveRegions({
    autoRegionIds: autoActiveRegionIds,
    manualModeById: regionManualModeById,
    allRegionIds: (manifestData.regions || []).map((b) => b.id)
  });
  filterState.kategorien = defaultCategoryIds(manifestData.categories);
  renderChecklist('blList', manifestData.regions, filterState.bundeslaender, 'bl');
  renderChecklist('catList', manifestData.categories, filterState.kategorien, 'cat');
  resetGpxState();
  appState.showBadges = false;
  appState.hideNoBadges = false;
  appState.includeMissingData = false;
  const badgeToggle = document.getElementById('toggleBadges');
  if (badgeToggle) badgeToggle.checked = false;
  const hideToggle = document.getElementById('toggleHideNoBadges');
  const includeToggle = document.getElementById('toggleIncludeMissingOH');
  if (hideToggle) hideToggle.checked = false;
  if (includeToggle) includeToggle.checked = false;
  updateBadgeDependentToggles(false, false);
  setClusterThreshold(DEFAULT_CLUSTER_THRESHOLD);
  setMinPoiZoom(DEFAULT_MIN_POI_ZOOM);
  updateClusteringForViewport();
  triggerApplyFilters();
  if (typeof debouncedUrlUpdate === 'function') {
    debouncedUrlUpdate();
  }
}

// User position marker + accuracy circle
const LAST_KNOWN_LOCATION_KEY = "munchiesmaps.lastKnownLocation";
const LOCATION_PRIMARY_OPTIONS = {
  enableHighAccuracy: true,
  timeout: 60000,
  maximumAge: 300000
};
const LOCATION_FALLBACK_OPTIONS = {
  enableHighAccuracy: false,
  timeout: 20000,
  maximumAge: 600000
};

let userLocationMarker = null;
let userLocationAccuracyCircle = null;

function getCurrentPositionAsync(options) {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject({ code: "UNSUPPORTED", message: "Geolocation is not supported by this browser." });
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

// iOS reports kCLErrorLocationUnknown (code 2) immediately while GPS is still warming up,
// especially offline. watchPosition keeps listening and usually delivers a fix a few
// seconds later, so it is used as a last attempt before falling back to the last known position.
const LOCATION_WATCH_TIMEOUT_MS = Number(window.__mmLocationWatchTimeoutMs) || 30000;
function watchPositionOnceAsync(timeoutMs = LOCATION_WATCH_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator) || typeof navigator.geolocation.watchPosition !== 'function') {
      reject({ code: "UNSUPPORTED", message: "Geolocation is not supported by this browser." });
      return;
    }
    let lastError = null;
    let watchId = null;
    const finish = (fn, value) => {
      clearTimeout(timer);
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      fn(value);
    };
    const timer = setTimeout(() => finish(reject, lastError || { code: 3, message: 'Location watch timed out.' }), timeoutMs);
    watchId = navigator.geolocation.watchPosition(
      (position) => finish(resolve, position),
      (error) => {
        lastError = error;
        // Permission denied will not recover – stop immediately. Other errors may be transient.
        if (error?.code === 1) finish(reject, error);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}

function classifyLocationError(error) {
  const rawMessage = String(error?.message || '');
  const normalized = rawMessage.toLowerCase();
  if (error?.code === "UNSUPPORTED") {
    return "Geolocation is not supported by this browser.";
  }
  if (error?.code === 1) {
    return "Location permission denied. Enable location access for this site in iOS/Safari settings.";
  }
  if (error?.code === 3) {
    return "Location timed out. Try again outdoors or keep Wi-Fi/Bluetooth enabled on iOS.";
  }
  if (
    error?.code === 2
    || normalized.includes('kclerrordomain')
    || normalized.includes('location unavailable')
  ) {
    return "Live location is currently unavailable. On iOS offline, keep Wi-Fi/Bluetooth enabled and move outdoors for GPS. Offline routes and POIs can still work.";
  }
  return "Could not determine your live location right now. Offline routes and POIs can still work.";
}

function saveLastKnownLocation(fix) {
  try {
    localStorage.setItem(LAST_KNOWN_LOCATION_KEY, JSON.stringify({
      lat: fix.lat,
      lng: fix.lng,
      accuracy: fix.accuracy,
      timestamp: Date.now()
    }));
  } catch (error) {
    console.warn('Could not persist last known location:', error);
  }
}

function loadLastKnownLocation() {
  try {
    const raw = localStorage.getItem(LAST_KNOWN_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Number.isFinite(parsed?.lat) || !Number.isFinite(parsed?.lng)) return null;
    return parsed;
  } catch (error) {
    console.warn('Could not read last known location:', error);
    return null;
  }
}

function updateUserLocationLayers(fix, { isStale = false } = {}) {
  if (!fix) return;
  const ll = [fix.lat, fix.lng];
  const acc = Number(fix.accuracy);

  if (!userLocationMarker) {
    userLocationMarker = L.circleMarker(ll, { radius: 8, weight: 2, opacity: 0.95, fillOpacity: 0.8 }).addTo(map);
  } else {
    userLocationMarker.setLatLng(ll);
  }
  const markerEl = userLocationMarker.getElement();
  if (markerEl) markerEl.classList.toggle('user-location-marker--stale', isStale);
  userLocationMarker.bindPopup(isStale ? "Last known location" : "Your live location");

  if (Number.isFinite(acc) && acc > 0) {
    if (!userLocationAccuracyCircle) {
      userLocationAccuracyCircle = L.circle(ll, { radius: acc, weight: 1, opacity: 0.35, fillOpacity: 0.08 }).addTo(map);
    } else {
      userLocationAccuracyCircle.setLatLng(ll);
      userLocationAccuracyCircle.setRadius(acc);
    }
    userLocationAccuracyCircle.setStyle({ opacity: isStale ? 0.22 : 0.35, fillOpacity: isStale ? 0.05 : 0.08 });
  }
}

async function tryGetInitialGeolocation() {
  const fallback = () => loadLastKnownLocation() || null;
  if (!('geolocation' in navigator)) return fallback();

  try {
    const position = await getCurrentPositionAsync({
      enableHighAccuracy: false,
      timeout: 4000,
      maximumAge: 120000
    });
    const fix = {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: position.coords.accuracy,
      timestamp: position.timestamp
    };
    saveLastKnownLocation(fix);
    return fix;
  } catch (error) {
    console.warn('Initial geolocation unavailable:', error);
    return fallback();
  }
}

async function goToUserLocation() {
  const locateButton = qs('#locateButton');
  locateButton?.classList.add('is-loading');
  locateButton?.setAttribute('aria-busy', 'true');
  showMapToast('Locating…');

  let position = null;
  let lastError = null;
  try {
    position = await getCurrentPositionAsync(LOCATION_PRIMARY_OPTIONS);
  } catch (error) {
    console.warn('Primary geolocation attempt failed:', error);
    lastError = error;
  }

  if (!position) {
    try {
      position = await getCurrentPositionAsync(LOCATION_FALLBACK_OPTIONS);
    } catch (error) {
      console.warn('Fallback geolocation attempt failed:', error);
      lastError = error;
    }
  }

  if (!position && lastError?.code !== 1 && lastError?.code !== "UNSUPPORTED") {
    try {
      showMapToast('Waiting for GPS…');
      position = await watchPositionOnceAsync();
    } catch (error) {
      console.warn('Watch geolocation attempt failed:', error);
      lastError = error;
    }
  }

  if (position) {
    const fix = {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: position.coords.accuracy,
      timestamp: position.timestamp
    };
    saveLastKnownLocation(fix);
    updateUserLocationLayers(fix, { isStale: false });
    map.setView([fix.lat, fix.lng], Math.max(map.getZoom(), 15), { animate: true });
    showMapToast('Live location found.');
  } else {
    const saved = loadLastKnownLocation();
    if (saved) {
      updateUserLocationLayers(saved, { isStale: true });
      map.setView([saved.lat, saved.lng], Math.max(map.getZoom(), 15), { animate: true });
      showMapToast('Live location unavailable. Showing last known position. On iOS, keep Wi-Fi/Bluetooth enabled and move outdoors for GPS.');
    } else {
      showMapToast(classifyLocationError(lastError));
    }
  }

  locateButton?.classList.remove('is-loading');
  locateButton?.removeAttribute('aria-busy');
}

setupIntroPopup();
on(qs('#locateButton'), 'click', () => goToUserLocation());
function simpleStableHash(text) {
  const input = String(text || '');
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) { h ^= input.charCodeAt(i); h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24); }
  return (h >>> 0).toString(16);
}
function hasActiveRoute() {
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
function resetPoiVisibilityState({ clearHidden = true } = {}) {
  poiVisibilityState.hideModeActive = false;
  poiVisibilityState.hideMultipleActive = false;
  poiVisibilityState.showHiddenActive = false;
  poiVisibilityState.favoritesOnlyActive = false;
  poiVisibilityState.unsavedChanges = false;
  if (clearHidden) {
    poiVisibilityState.hiddenPoiIds = new Set();
  }
}
function updatePoiHideControlsVisibility() {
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
on(qs('#poiHideToggleBtn'), 'click', () => {
  poiVisibilityState.hideModeActive = !poiVisibilityState.hideModeActive;
  updatePoiHideControlsVisibility();
  applyCurrentMapFiltersAndClustering({ reason: 'poi-hide-mode-toggle' });
});
function showRestoreHiddenConfirmation() {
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

on(qs('#poiHideMenu'), 'click', async (event) => {
  const action = event?.target?.getAttribute?.('data-action');
  if (!action) return;
  if (action === 'show-hidden') poiVisibilityState.showHiddenActive = !poiVisibilityState.showHiddenActive;
  if (action === 'favorites-only') {
    if (!hasActiveRoute()) return;
    poiVisibilityState.favoritesOnlyActive = !poiVisibilityState.favoritesOnlyActive;
  }
  if (action === 'restore-hidden') {
    const shouldRestore = await showRestoreHiddenConfirmation();
    if (!shouldRestore) return;
    poiVisibilityState.hiddenPoiIds.clear();
    poiVisibilityState.unsavedChanges = true;
    showMapToast('All hidden POIs restored');
  }
  if (action === 'hide-multiple') { poiVisibilityState.hideMultipleActive = !poiVisibilityState.hideMultipleActive; if (poiVisibilityState.hideMultipleActive) showMapToast('You can now hide POIs by one single tap on the icon'); }
  if (action === 'save-hidden') {
    // Save changes keeps the route cache/package synchronized to avoid stale hidden/favorite POI state.
    const storageKind = getActiveRouteStorageKind();
    const hiddenIds = Array.from(poiVisibilityState.hiddenPoiIds);
    const favoriteIds = getCurrentFavoritePoiIdsArray();
    let saved = false;
    const offlineSaved = await updateLinkedOfflineRouteHiddenPoiIds(hiddenIds);
    const offlineFavoritesSaved = await updateLinkedOfflineRouteFavoritePoiIds(favoriteIds);
    if (gpxState.rawText) {
      saved = updateCachedGpxHiddenPoiIds(hiddenIds) || saved;
      saved = updateCachedGpxFavoritePoiIds(favoriteIds) || saved;
    }
    saved = offlineSaved || offlineFavoritesSaved || saved;
    if (storageKind === 'new-gpx-import') {
      // Unsaved imports should not silently discard hidden-state edits.
      if (!saved && !hasSavedGpxRoute()) {
        showMapToast('POI visibility changes apply to this unsaved route only');
      }
    } else if (storageKind === 'gpx-cache') {
      // Keep previous no-op behavior if neither cache nor linked offline package can be updated.
      saved = Boolean(saved);
    }
    if (saved) {
      poiVisibilityState.unsavedChanges = false;
      showMapToast('POI visibility saved for this route');
    }
  }
  applyCurrentMapFiltersAndClustering({ reason: `poi-hide-${action}` });
  updatePoiHideControlsVisibility();
});
updatePoiHideControlsVisibility();
runRegionStateSelfChecks();

(async () => {
  setAccordionHandlers();
  setupDrawer();
  setupDrawerWidthMeasurement();
  setAppVersion();
  on(qs('#privacySettingsBtn'), 'click', () => window.munchiesConsent?.openSettings());
  setupRainRadar();
  setupThemeToggle();
  setupClusterThresholdControl();
  setupMinPoiZoomControl();
  setupOfflineMapDetailControl();
  setupBadgeToggle();
  setupHideNoBadgesToggle();
  setupIncludeMissingToggle();
  setupGpxApplyControls();
  if (window.offlineRouteStore?.migrateLegacySavedRoute) {
    await window.offlineRouteStore.migrateLegacySavedRoute(async (rawText) => {
      const parsed = parseGpxText(rawText);
      const latlngs = parsed.points.map((pt) => [pt.lat, pt.lon]);
      if (!latlngs.length) return null;
      const lats = latlngs.map((pt) => pt[0]);
      const lngs = latlngs.map((pt) => pt[1]);
      return {
        id: `route-${Date.now().toString(36)}`,
        createdAt: Date.now(),
        version: OFFLINE_PACKAGE_VERSION,
        route: {
          gpxRaw: rawText,
          latlngs,
          bbox: [Math.min(...lats), Math.min(...lngs), Math.max(...lats), Math.max(...lngs)],
          radius: DEFAULT_GPX_RADIUS_KM * 1000
        },
        view: { center: FALLBACK_VIEW.center, zoom: FALLBACK_VIEW.zoom },
        filters: { categories: [], regions: [] },
        pois: [],
        mapTexture: buildGridTexturePackage()
      };
    });
  }
  await listSavedOfflineRoutes();
  setupGpxExportButton();
  setupQuickFeedbackForm();
  setupSharePopover();
  setupSharedViewPrompt();
  runBadgeDiagnostics();

  if (!navigator.onLine) {
    appState.isOfflineMode = true;
    manifestData = { regions: [], bundeslaender: [], categories: [] };
  } else {
    try {
      manifestData = await loadManifest();
    } catch (err) {
      console.warn('Manifest unavailable, continuing with empty data:', err);
      showMapToast('Offline manifest unavailable. Showing app shell only.');
      manifestData = { regions: [], bundeslaender: [], categories: [] };
    }
  }
  syncRegionOrderFromManifest(manifestData.regions);

  categoryLabelMap = (manifestData.categories || []).reduce((acc, cat) => {
    acc[cat.id] = cat.label;
    return acc;
  }, {});

  applyShareStateFromUrl(manifestData);
  autoActiveRegionIds = getRegionsIntersectingBounds(map.getBounds(), manifestData);

  renderChecklist('blList', manifestData.regions, filterState.bundeslaender, 'bl');
  renderChecklist('catList', manifestData.categories, filterState.kategorien, 'cat');

  const hasShared = hasPendingSharedView();
  if (hasShared) {
    map.whenReady(() => {
      map.setView([pendingSharedView.lat, pendingSharedView.lng], pendingSharedView.z, { animate: false });
    });
    pendingSharedViewSeen = true;
    updateSharedViewPromptVisibility();
  } else {
    const initialFix = await tryGetInitialGeolocation();
    if (initialFix) {
      updateUserLocationLayers(initialFix);
      map.setView([initialFix.lat, initialFix.lng], Math.max(map.getZoom(), 15), { animate: false });
    } else {
      map.setView(FALLBACK_VIEW.center, FALLBACK_VIEW.zoom, { animate: false });
    }
    updateUrlFromCurrentState({ replace: true });
  }
  autoActiveRegionIds = getRegionsIntersectingBounds(map.getBounds(), manifestData);
  refreshEffectiveRegionState({ triggerFilters: false, rerenderChecklist: true, updateUrl: false });
  map.whenReady(() => map.invalidateSize());
  await applyFilters();
  await autoLoadSavedRouteWhenOffline();

  on(qs('#catSelectAll'), 'click', () => selectAll(manifestData.categories, filterState.kategorien, 'catList', 'cat'));
  on(qs('#catSelectNone'), 'click', () => selectNone(filterState.kategorien, 'catList', 'cat', manifestData.categories));

})().catch(err => {
  console.warn('Loading warning:', err);
  showMapToast('Loading warning. Running in reduced mode.');
  map.setView(FALLBACK_VIEW.center, FALLBACK_VIEW.zoom);
});
