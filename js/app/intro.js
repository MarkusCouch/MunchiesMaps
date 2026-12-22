// Intro popup shown on the first visit.
import { INTRO_HIDE_KEY } from './config.js';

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

export function setupIntroPopup() {
  if (!shouldShowIntro()) return;
  const { backdrop, modal, checkbox, closeBtn } = buildIntroPopup();
  const previousFocus = /** @type {HTMLElement | null} */ (document.activeElement);

  const focusableElements = () => {
    return Array.from(/** @type {NodeListOf<HTMLElement>} */ (modal.querySelectorAll('button, input, [href], [tabindex]:not([tabindex="-1"])')))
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
