// Generic UI: toast, clipboard, drawer, accordions, app version.
import { APP_VERSION } from './config.js';
import { on, qs, qsa } from './util.js';

export function setAppVersion() {
  const versionEl = document.getElementById('appVersion');
  if (versionEl) versionEl.textContent = APP_VERSION;
}

export async function copyToClipboard(text) {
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

export function showMapToast(message) {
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

export function setupDrawerWidthMeasurement() {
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

export function setAccordionHandlers() {
  const drawerContent = qs('#layerDrawer .menu-content');
  const refreshDrawerLayout = () => {
    if (!drawerContent) return;
    requestAnimationFrame(() => {
      // Re-setting scrollTop makes Safari recompute the tap areas of the drawer after an accordion
      // toggle (commit 19fe1da).
      // eslint-disable-next-line no-self-assign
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

let drawerOpenListener = null;
/** Runs whenever the drawer opens (main.js closes the hide menu, which would cover it). */
export function setDrawerOpenListener(listener) { drawerOpenListener = listener; }

export function setDrawerState(isOpen) {
  const drawer = qs('#layerDrawer');
  const backdrop = qs('#layerDrawerBackdrop');
  const toggleBtn = qs('#layerDrawerToggle');
  if (!drawer || !backdrop || !toggleBtn) return;
  const opens = isOpen && !drawer.classList.contains('open');
  drawer.classList.toggle('open', isOpen);
  drawer.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
  backdrop.classList.toggle('open', isOpen);
  backdrop.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
  toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  if (opens) drawerOpenListener?.();
}

export function setupDrawer() {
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
