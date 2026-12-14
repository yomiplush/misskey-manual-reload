(function initPopup() {
  'use strict';

  const extApi = typeof browser !== 'undefined' ? browser : chrome;

  function msg(key, fallback) {
    try {
      if (extApi && extApi.i18n && typeof extApi.i18n.getMessage === 'function') {
        const localized = extApi.i18n.getMessage(key);
        if (localized) return localized;
      }
    } catch {
      // Fallback to default text
    }
    return fallback || key;
  }

  function applyI18n() {
    if (extApi && extApi.i18n && typeof extApi.i18n.getUILanguage === 'function') {
      document.documentElement.lang = extApi.i18n.getUILanguage();
    }
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      const translated = msg(key, el.textContent);
      if (translated) {
        el.textContent = translated;
      }
    });
  }

  applyI18n();

  const badge = document.getElementById('status-badge');
  const notice = document.getElementById('inactive-notice');
  const controls = document.getElementById('controls');

  const btnRefresh = document.getElementById('btn-refresh');
  const btnFullReload = document.getElementById('btn-full-reload');

  const fields = {
    enabled: document.getElementById('opt-enabled'),
    refreshMode: document.getElementById('opt-mode'),
    pauseNoteUpdated: document.getElementById('opt-pause-reactions'),
    showPendingCount: document.getElementById('opt-show-count'),
    showFloatingBar: document.getElementById('opt-show-bar'),
    dodgeOnHover: document.getElementById('opt-dodge-hover'),
    fadeTransition: document.getElementById('opt-fade-transition'),
    enableTouchPull: document.getElementById('opt-touch-pull'),
    enableWheelReload: document.getElementById('opt-wheel-reload'),
    sensitivity: document.getElementById('opt-sensitivity'),
  };

  let activeTabId = null;

  function queryActiveTab() {
    return new Promise((resolve) => {
      extApi.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve(tabs && tabs[0] ? tabs[0] : null);
      });
    });
  }

  function sendTabMessage(tabId, message) {
    return new Promise((resolve) => {
      try {
        extApi.tabs.sendMessage(tabId, message, (response) => {
          if (extApi.runtime && extApi.runtime.lastError) {
            resolve(null);
            return;
          }
          resolve(response || null);
        });
      } catch {
        resolve(null);
      }
    });
  }

  function renderState(state) {
    if (!state || !state.active || !state.settings) {
      badge.textContent = msg('statusOff', 'OFF');
      badge.dataset.active = 'false';
      notice.hidden = false;
      controls.hidden = true;
      return;
    }

    const s = state.settings;
    notice.hidden = true;
    controls.hidden = false;

    const pendingText =
      s.enabled && s.showPendingCount && state.pendingCount > 0
        ? ` (+${state.pendingCount > 99 ? '99+' : state.pendingCount})`
        : '';
    badge.textContent = s.enabled
      ? `⏸ ${msg('statusManual', 'Manual')}${pendingText}`
      : `▶ ${msg('statusLive', 'Live')}`;
    badge.dataset.active = s.enabled ? 'true' : 'false';

    fields.enabled.checked = Boolean(s.enabled);
    fields.refreshMode.value = s.refreshMode;
    fields.pauseNoteUpdated.checked = Boolean(s.pauseNoteUpdated);
    fields.showPendingCount.checked = Boolean(s.showPendingCount);
    fields.showFloatingBar.checked = Boolean(s.showFloatingBar);
    fields.dodgeOnHover.checked = Boolean(s.dodgeOnHover);
    fields.fadeTransition.checked = Boolean(s.fadeTransition);
    fields.enableTouchPull.checked = Boolean(s.enableTouchPull);
    fields.enableWheelReload.checked = Boolean(s.enableWheelReload);
    fields.sensitivity.value = s.sensitivity;
  }

  async function refreshPopupState() {
    if (activeTabId == null) return;
    const res = await sendTabMessage(activeTabId, { type: 'getState' });
    renderState(res && res.ok ? res.state : null);
  }

  async function pushSetting(partial) {
    if (activeTabId == null) return;
    await sendTabMessage(activeTabId, { type: 'updateSettings', settings: partial });
    await refreshPopupState();
  }

  Object.entries(fields).forEach(([key, el]) => {
    el.addEventListener('change', () => {
      const value = el.type === 'checkbox' ? el.checked : el.value;
      pushSetting({ [key]: value });
    });
  });

  btnRefresh.addEventListener('click', async () => {
    if (activeTabId == null) return;
    await sendTabMessage(activeTabId, { type: 'refresh', forceFullReload: false });
    await refreshPopupState();
  });

  btnFullReload.addEventListener('click', async () => {
    if (activeTabId == null) return;
    await sendTabMessage(activeTabId, { type: 'refresh', forceFullReload: true });
    window.close();
  });

  queryActiveTab().then((tab) => {
    if (!tab || tab.id == null) {
      renderState(null);
      return;
    }
    activeTabId = tab.id;
    refreshPopupState();
  });
})();
