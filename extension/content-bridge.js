/**
 * Isolated-world bridge between the extension popup and the page's MAIN world.
 */
(function initBridge() {
  'use strict';

  const extApi = typeof browser !== 'undefined' ? browser : chrome;
  const BRIDGE_SOURCE_TO_PAGE = 'misskey-manual-reload:to-page';
  const BRIDGE_SOURCE_FROM_PAGE = 'misskey-manual-reload:from-page';

  let latestState = null;

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== BRIDGE_SOURCE_FROM_PAGE || !data.payload) return;
    latestState = data.payload;
  });

  function sendToPage(payload) {
    window.postMessage(
      {
        source: BRIDGE_SOURCE_TO_PAGE,
        payload,
      },
      '*'
    );
  }

  extApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (message.type === 'getState') {
      const onReply = (event) => {
        if (event.source !== window) return;
        const data = event.data;
        if (!data || data.source !== BRIDGE_SOURCE_FROM_PAGE || !data.payload) return;
        window.removeEventListener('message', onReply);
        clearTimeout(timer);
        latestState = data.payload;
        sendResponse({ ok: true, state: latestState });
      };
      const timer = setTimeout(() => {
        window.removeEventListener('message', onReply);
        sendResponse({ ok: Boolean(latestState), state: latestState });
      }, 300);
      window.addEventListener('message', onReply);
      sendToPage({ type: 'getState' });
      return true;
    }

    if (message.type === 'updateSettings' && message.settings) {
      sendToPage({ type: 'updateSettings', settings: message.settings });
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'refresh') {
      sendToPage({ type: 'refresh', forceFullReload: Boolean(message.forceFullReload) });
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });
})();
