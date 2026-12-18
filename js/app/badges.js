// Opening-hours badges (open 24h, open at night) based on opening_hours.js.
import { resolveLayerKey } from './icons.js';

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

export function normalizeOpeningHours(value) {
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

export function parseOpeningHours(value) {
  if (typeof opening_hours !== 'function') return null;
  try {
    return new opening_hours(value);
  } catch (err) {
    return null;
  }
}

// Parsing an opening_hours string and sampling it is the most expensive part of rendering with badges.
// The results depend only on the string and on today's date (the samples cover the 7 days from today),
// so they are computed once per string and day and shared by all POIs with the same string.
const openingHoursFactsCache = new Map();
let openingHoursFactsDay = '';

function getOpeningHoursFacts(openingHoursRaw) {
  const now = new Date();
  const day = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  if (day !== openingHoursFactsDay) {
    openingHoursFactsCache.clear();
    openingHoursFactsDay = day;
  }
  let facts = openingHoursFactsCache.get(openingHoursRaw);
  if (!facts) {
    // Only the results are kept, not the parsed object (it is large and there can be thousands).
    const parsed = parseOpeningHours(openingHoursRaw);
    const alwaysOpen = parsed ? isAlwaysOpen(parsed) : null;
    facts = {
      parsed: Boolean(parsed),
      alwaysOpen,
      // Only needed for night layers that are not open 24/7.
      openAt21: parsed && alwaysOpen !== true ? isOpenAfter21ViaLib(parsed) : null,
      openLate: undefined // regex fallback, computed on first use
    };
    openingHoursFactsCache.set(openingHoursRaw, facts);
  }
  return facts;
}

// Badge priority: 24h overrides 🌙; assume 24h if missing opening_hours for selected layers.
export function getBadgeType(layerKey, props = {}) {
  const normalizedLayer = resolveLayerKey(layerKey, props);
  const openingHoursRaw = normalizeOpeningHours(props.opening_hours);

  if (!openingHoursRaw) {
    return ASSUME_24H_LAYERS.has(normalizedLayer) ? 'twentyfour' : null;
  }

  if (OPEN_24H_PATTERNS.some((pattern) => pattern.test(openingHoursRaw))) {
    return 'twentyfour';
  }

  const facts = getOpeningHoursFacts(openingHoursRaw);

  if (facts.alwaysOpen === true) {
    return 'twentyfour';
  }
  if (!NIGHT_OPEN_LAYERS.has(normalizedLayer)) {
    return null;
  }

  if (facts.parsed) {
    if (facts.openAt21 === true) {
      return 'moon';
    }
    if (facts.openAt21 === false) {
      return null;
    }
  }

  if (facts.openLate === undefined) facts.openLate = isOpenAfter21(openingHoursRaw);
  return facts.openLate ? 'moon' : null;
}
