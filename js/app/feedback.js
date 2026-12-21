// Quick feedback form.
import {
  APP_VERSION, QUICK_FEEDBACK_ENDPOINT, QUICK_FEEDBACK_RATE_LIMIT_MS, QUICK_FEEDBACK_STORAGE_KEY
} from './config.js';
import { getMapState } from './url-state.js';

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

export function setupQuickFeedbackForm() {
  const form = document.getElementById('quickFeedbackForm');
  if (!form) return;
  const messageEl = /** @type {HTMLTextAreaElement} */ (document.getElementById('quickFeedbackMessage'));
  const statusEl = document.getElementById('quickFeedbackStatus');
  const sendBtn = /** @type {HTMLButtonElement} */ (document.getElementById('quickFeedbackSend'));
  const honeypotEl = /** @type {HTMLInputElement} */ (document.getElementById('quickFeedbackHoneypot'));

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

    let success;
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
