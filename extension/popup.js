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
      // Fallback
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
  const siteSetup = document.getElementById('site-setup');
  const siteHostEl = document.getElementById('site-host');
  const reloadNeeded = document.getElementById('reload-needed');
  const controls = document.getElementById('controls');

  const btnEnableSite = document.getElementById('btn-enable-site');
  const btnDisableSite = document.getElementById('btn-disable-site');
  const btnDisableSiteAlt = document.getElementById('btn-disable-site-alt');
  const btnReloadActivate = document.getElementById('btn-reload-activate');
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
  let activeHost = null;
  let activeOriginPattern = null;

  function toScriptIds(host) {
    const safe = host.toLowerCase().replace(/[^a-z0-9.-]/g, '_');
    return {
      mainId: `mmr-main-${safe}`,
      bridgeId: `mmr-bridge-${safe}`,
    };
  }

  function callApi(fn, ...args) {
    return new Promise((resolve, reject) => {
      try {
        let settled = false;
        const cb = (res) => {
          if (settled) return;
          settled = true;
          if (extApi.runtime && extApi.runtime.lastError) {
            reject(new Error(extApi.runtime.lastError.message));
          } else {
            resolve(res);
          }
        };
        const maybePromise = fn(...args, cb);
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(
            (res) => {
              if (!settled) {
                settled = true;
                resolve(res);
              }
            },
            (err) => {
              if (!settled) {
                settled = true;
                reject(err);
              }
            }
          );
        }
      } catch (err) {
        reject(err);
      }
    });
  }

  async function isOriginRegistered(host) {
    try {
      const { mainId } = toScriptIds(host);
      const scripts = await callApi(
        extApi.scripting.getRegisteredContentScripts.bind(extApi.scripting),
        { ids: [mainId] }
      );
      return Array.isArray(scripts) && scripts.length > 0;
    } catch {
      return false;
    }
  }

  async function enableForCurrentSite() {
    if (!activeHost || !activeOriginPattern) return;
    try {
      const granted = await callApi(
        extApi.permissions.request.bind(extApi.permissions),
        { origins: [activeOriginPattern] }
      );
      if (!granted) return;

      const { mainId, bridgeId } = toScriptIds(activeHost);
      try {
        await callApi(
          extApi.scripting.unregisterContentScripts.bind(extApi.scripting),
          { ids: [mainId, bridgeId] }
        );
      } catch {
        // Not registered yet
      }

      await callApi(
        extApi.scripting.registerContentScripts.bind(extApi.scripting),
        [
          {
            id: mainId,
            matches: [activeOriginPattern],
            js: ['content-main.js'],
            runAt: 'document_start',
            world: 'MAIN',
            persistAcrossSessions: true,
          },
          {
            id: bridgeId,
            matches: [activeOriginPattern],
            js: ['content-bridge.js'],
            runAt: 'document_start',
            world: 'ISOLATED',
            persistAcrossSessions: true,
          },
        ]
      );

      if (activeTabId != null) {
        await callApi(extApi.tabs.reload.bind(extApi.tabs), activeTabId);
      }
      window.close();
    } catch {
      // Ignore user cancellation
    }
  }

  async function disableForCurrentSite() {
    if (!activeHost || !activeOriginPattern) return;
    try {
      const { mainId, bridgeId } = toScriptIds(activeHost);
      try {
        await callApi(
          extApi.scripting.unregisterContentScripts.bind(extApi.scripting),
          { ids: [mainId, bridgeId] }
        );
      } catch {
        // Ignore
      }
      try {
        await callApi(
          extApi.permissions.remove.bind(extApi.permissions),
          { origins: [activeOriginPattern] }
        );
      } catch {
        // Ignore
      }
      if (activeTabId != null) {
        await callApi(extApi.tabs.reload.bind(extApi.tabs), activeTabId);
      }
      window.close();
    } catch {
      // Ignore
    }
  }

  async function sendTabMessage(tabId, message) {
    try {
      return await callApi(extApi.tabs.sendMessage.bind(extApi.tabs), tabId, message);
    } catch {
      return null;
    }
  }

  function showSection(section) {
    notice.hidden = section !== 'inactive';
    siteSetup.hidden = section !== 'setup';
    reloadNeeded.hidden = section !== 'reload';
    controls.hidden = section !== 'controls';
  }

  function renderControls(state) {
    const s = state.settings;
    showSection('controls');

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
    if (activeTabId == null || !activeHost) {
      badge.textContent = msg('statusOff', 'OFF');
      badge.dataset.active = 'false';
      showSection('inactive');
      return;
    }

    const res = await sendTabMessage(activeTabId, { type: 'getState' });
    if (res && res.ok && res.state && res.state.active && res.state.settings) {
      renderControls(res.state);
      return;
    }

    const registered = await isOriginRegistered(activeHost);
    badge.textContent = msg('statusOff', 'OFF');
    badge.dataset.active = 'false';

    if (registered) {
      showSection('reload');
    } else {
      siteHostEl.textContent = activeHost;
      showSection('setup');
    }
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

  btnEnableSite.addEventListener('click', enableForCurrentSite);
  btnDisableSite.addEventListener('click', disableForCurrentSite);
  btnDisableSiteAlt.addEventListener('click', disableForCurrentSite);
  btnReloadActivate.addEventListener('click', async () => {
    if (activeTabId != null) {
      await callApi(extApi.tabs.reload.bind(extApi.tabs), activeTabId);
      window.close();
    }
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

  callApi(extApi.tabs.query.bind(extApi.tabs), { active: true, currentWindow: true })
    .then((tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || tab.id == null || !tab.url) {
        refreshPopupState();
        return;
      }
      try {
        const parsed = new URL(tab.url);
        if (parsed.protocol === 'https:') {
          activeTabId = tab.id;
          activeHost = parsed.host;
          activeOriginPattern = `${parsed.origin}/*`;
        }
      } catch {
        // Non-URL tab
      }
      refreshPopupState();
    })
    .catch(() => {
      refreshPopupState();
    });
})();
