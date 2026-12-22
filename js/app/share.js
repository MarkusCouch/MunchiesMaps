// Share popover: copy link, export, GPX import shortcut.
import { qs } from './util.js';
import { appState } from './state.js';
import { copyToClipboard, setDrawerState, showMapToast } from './ui.js';
import { buildShareUrl, updateUrlFromCurrentState } from './url-state.js';
import { buildGpxExport, collectVisiblePoisForExport, downloadGpxExport } from './export.js';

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

export function updateSharePopoverGpxState() {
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

export function exportPoisWithGpx() {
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

export function setupSharePopover() {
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
    const target = /** @type {Node} */ (event.target);
    if (popover.contains(target) || button.contains(target)) return;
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
