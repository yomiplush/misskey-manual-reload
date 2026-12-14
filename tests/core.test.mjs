import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const userscriptCode = fs.readFileSync(
  path.join(rootDir, 'userscript/misskey-manual-reload.user.js'),
  'utf8'
);

function createMockEnvironment(initialStorage = {}) {
  const storageMap = new Map(Object.entries(initialStorage));
  const windowListeners = new Map();
  const postedMessages = [];
  let reloadCount = 0;

  class MockNativeWebSocket {
    constructor(url, protocols) {
      this.url = url;
      this.protocols = protocols;
      this.sent = [];
      this._nativeListeners = new Map();
      this._nativeOnMessage = null;
      this.readyState = 1;
    }
    send(data) {
      this.sent.push(data);
    }
    addEventListener(type, fn) {
      if (!this._nativeListeners.has(type)) this._nativeListeners.set(type, []);
      this._nativeListeners.get(type).push(fn);
    }
    removeEventListener(type, fn) {
      const list = this._nativeListeners.get(type);
      if (!list) return;
      this._nativeListeners.set(type, list.filter((f) => f !== fn));
    }
    get onmessage() {
      return this._nativeOnMessage;
    }
    set onmessage(fn) {
      this._nativeOnMessage = fn;
    }
    // Test helper: simulate server pushing a message
    _emitFromServer(data) {
      const event = { data: typeof data === 'string' ? data : JSON.stringify(data) };
      if (typeof this._nativeOnMessage === 'function') {
        this._nativeOnMessage(event);
      }
      const list = (this._nativeListeners.get('message') || []).slice();
      for (const fn of list) fn(event);
    }
    _emitClose() {
      const list = (this._nativeListeners.get('close') || []).slice();
      for (const fn of list) fn({});
    }
  }

  const scrollingElement = { scrollTop: 0, scrollHeight: 2000, clientHeight: 800 };

  const documentListeners = new Map();

  const mockWindow = {
    WebSocket: MockNativeWebSocket,
    navigator: { language: 'ja-JP' },
    scrollY: 0,
    location: {
      reload() {
        reloadCount++;
      },
    },
    localStorage: {
      getItem(k) {
        return storageMap.has(k) ? storageMap.get(k) : null;
      },
      setItem(k, v) {
        storageMap.set(k, String(v));
      },
    },
    console,
    setTimeout,
    clearTimeout,
    getComputedStyle() {
      return { overflowY: 'visible' };
    },
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = windowListeners.get(type);
      if (!list) return;
      windowListeners.set(type, list.filter((f) => f !== fn));
    },
    postMessage(msg) {
      postedMessages.push(msg);
    },
    document: {
      readyState: 'loading',
      visibilityState: 'visible',
      scrollingElement,
      documentElement: scrollingElement,
      addEventListener(type, fn) {
        if (!documentListeners.has(type)) documentListeners.set(type, []);
        documentListeners.get(type).push(fn);
      },
    },
  };

  const context = vm.createContext({
    window: mockWindow,
    globalThis: mockWindow,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Map,
    Set,
    String,
    Boolean,
    Number,
    RegExp,
    Error,
    setTimeout,
    clearTimeout,
    console,
  });

  vm.runInContext(userscriptCode, context);

  return {
    window: mockWindow,
    api: mockWindow.__misskeyManualReload,
    scrollingElement,
    storageMap,
    postedMessages,
    getReloadCount: () => reloadCount,
    dispatchWindowEvent(type, eventObj) {
      const list = (windowListeners.get(type) || []).slice();
      for (const fn of list) fn(eventObj);
    },
    dispatchDocumentEvent(type, eventObj) {
      const list = (documentListeners.get(type) || []).slice();
      for (const fn of list) fn(eventObj);
    },
  };
}

test('holds timeline note events while enabled and passes main channel events through', () => {
  const env = createMockEnvironment();
  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok&_t=123');

  const receivedViaListener = [];
  const receivedViaOnMessage = [];
  ws.addEventListener('message', (e) => receivedViaListener.push(JSON.parse(e.data)));
  ws.onmessage = (e) => receivedViaOnMessage.push(JSON.parse(e.data));

  // Subscribe to main and homeTimeline
  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'main', id: '1' } }));
  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'homeTimeline', id: '2' } }));

  // Server sends notification on main -> MUST pass through immediately
  ws._emitFromServer({
    type: 'channel',
    body: { id: '1', type: 'notification', body: { id: 'notif-1' } },
  });
  assert.equal(receivedViaListener.length, 1);
  assert.equal(receivedViaOnMessage.length, 1);
  assert.equal(receivedViaListener[0].body.type, 'notification');

  // Server sends 2 notes on homeTimeline -> MUST be buffered
  ws._emitFromServer({
    type: 'channel',
    body: { id: '2', type: 'note', body: { id: 'note-1' } },
  });
  ws._emitFromServer({
    type: 'channel',
    body: { id: '2', type: 'note', body: { id: 'note-2' } },
  });

  assert.equal(receivedViaListener.length, 1, 'timeline notes must not be delivered immediately');
  assert.equal(env.api.getState().pendingCount, 2);

  // Manual refresh flushes both notes in exact FIFO order without full page reload
  const result = env.api.triggerRefresh();
  assert.equal(result.action, 'flush');
  assert.equal(result.flushedCount, 2);
  assert.equal(env.getReloadCount(), 0);
  assert.equal(env.api.getState().pendingCount, 0);
  assert.equal(receivedViaListener.length, 3);
  assert.equal(receivedViaListener[1].body.body.id, 'note-1');
  assert.equal(receivedViaListener[2].body.body.id, 'note-2');
  assert.equal(receivedViaOnMessage.length, 3);
});

test('non-streaming WebSockets pass through untouched', () => {
  const env = createMockEnvironment();
  const ws = new env.window.WebSocket('wss://other.example/chat');
  const received = [];
  ws.addEventListener('message', (e) => received.push(e.data));
  ws._emitFromServer('hello');
  assert.deepEqual(received, ['hello']);
  assert.equal(env.api.getState().connectedSockets, 0);
});

test('disconnecting a timeline channel purges stale buffered notes for that channel only', () => {
  const env = createMockEnvironment();
  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  const received = [];
  ws.addEventListener('message', (e) => received.push(JSON.parse(e.data)));

  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'homeTimeline', id: '10' } }));
  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'localTimeline', id: '11' } }));

  ws._emitFromServer({ type: 'channel', body: { id: '10', type: 'note', body: { id: 'home-1' } } });
  ws._emitFromServer({ type: 'channel', body: { id: '11', type: 'note', body: { id: 'local-1' } } });
  assert.equal(env.api.getState().pendingCount, 2);

  // Disconnect homeTimeline (e.g. user switched tabs)
  ws.send(JSON.stringify({ type: 'disconnect', body: { id: '10' } }));
  assert.equal(env.api.getState().pendingCount, 1);

  env.api.triggerRefresh();
  assert.equal(received.length, 1);
  assert.equal(received[0].body.body.id, 'local-1');
});

test('pauseNoteUpdated setting controls noteUpdated broadcast events', () => {
  const env = createMockEnvironment();
  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  const received = [];
  ws.addEventListener('message', (e) => received.push(JSON.parse(e.data)));

  // Default pauseNoteUpdated is false -> passes through
  ws._emitFromServer({ type: 'noteUpdated', body: { id: 'n1', type: 'reacted', body: {} } });
  assert.equal(received.length, 1);

  // Enable pauseNoteUpdated -> held until refresh
  env.api.updateSettings({ pauseNoteUpdated: true });
  ws._emitFromServer({ type: 'noteUpdated', body: { id: 'n2', type: 'reacted', body: {} } });
  assert.equal(received.length, 1);
  assert.equal(env.api.getState().pendingCount, 1);

  env.api.triggerRefresh();
  assert.equal(received.length, 2);
  assert.equal(received[1].body.id, 'n2');
});

test('disabling manual mode flushes buffered notes and resumes live streaming', () => {
  const env = createMockEnvironment();
  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  const received = [];
  ws.addEventListener('message', (e) => received.push(JSON.parse(e.data)));

  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'globalTimeline', id: '3' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '3', type: 'note', body: { id: 'g1' } } });
  assert.equal(received.length, 0);

  env.api.updateSettings({ enabled: false });
  assert.equal(received.length, 1, 'buffered note flushed on disable');

  ws._emitFromServer({ type: 'channel', body: { id: '3', type: 'note', body: { id: 'g2' } } });
  assert.equal(received.length, 2, 'subsequent notes delivered immediately');
});

test('empty smart refresh returns noop first, then full reload on second pull within 4s', () => {
  const env = createMockEnvironment();
  new env.window.WebSocket('wss://misskey.io/streaming?i=tok');

  const first = env.api.triggerRefresh();
  assert.equal(first.action, 'noop');
  assert.equal(env.getReloadCount(), 0);

  const second = env.api.triggerRefresh();
  assert.equal(second.action, 'reload');
  assert.equal(env.getReloadCount(), 1);
});

test('touch pull-to-refresh at top overrides Misskey pull-to-refresh and triggers flush', () => {
  const env = createMockEnvironment();
  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  const received = [];
  ws.addEventListener('message', (e) => received.push(JSON.parse(e.data)));

  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'hybridTimeline', id: '5' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '5', type: 'note', body: { id: 'h1' } } });

  let prevented = false;
  let moveStopped = false;
  let endStopped = false;
  const target = { nodeType: 1, closest: () => null, parentElement: null };

  env.dispatchWindowEvent('touchstart', {
    target,
    touches: [{ clientX: 100, clientY: 100 }],
  });
  env.dispatchWindowEvent('touchmove', {
    target,
    touches: [{ clientX: 104, clientY: 195 }],
    cancelable: true,
    preventDefault() {
      prevented = true;
    },
    stopImmediatePropagation() {
      moveStopped = true;
    },
    stopPropagation() {},
  });
  env.dispatchWindowEvent('touchend', {
    target,
    stopImmediatePropagation() {
      endStopped = true;
    },
    stopPropagation() {},
  });

  assert.equal(prevented, true, 'native pull-to-refresh prevented');
  assert.equal(moveStopped, true, 'Misskey touchmove pull-to-refresh overridden');
  assert.equal(endStopped, true, 'Misskey touchend pull-to-refresh overridden');
  assert.equal(received.length, 1, 'buffered note flushed on pull release');
  assert.equal(received[0].body.body.id, 'h1');
});

test('touch pull does NOT trigger when scrolled down', () => {
  const env = createMockEnvironment();
  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  const received = [];
  ws.addEventListener('message', (e) => received.push(JSON.parse(e.data)));

  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'homeTimeline', id: '6' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '6', type: 'note', body: { id: 'n6' } } });

  env.scrollingElement.scrollTop = 300;
  env.window.scrollY = 300;
  const target = { nodeType: 1, closest: () => null, parentElement: null };

  env.dispatchWindowEvent('touchstart', {
    target,
    touches: [{ clientX: 100, clientY: 100 }],
  });
  env.dispatchWindowEvent('touchmove', {
    target,
    touches: [{ clientX: 100, clientY: 220 }],
    cancelable: true,
    preventDefault() {},
  });
  env.dispatchWindowEvent('touchend', { target });

  assert.equal(received.length, 0, 'must not refresh while scrolled down');
  assert.equal(env.api.getState().pendingCount, 1);
});

test('wheel overscroll at top triggers flush after threshold', () => {
  const env = createMockEnvironment();
  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  const received = [];
  ws.addEventListener('message', (e) => received.push(JSON.parse(e.data)));

  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'localTimeline', id: '7' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '7', type: 'note', body: { id: 'l7' } } });

  const target = { nodeType: 1, closest: () => null, parentElement: null };
  // Medium threshold is 190px; each wheel event caps at 80px -> 3 events = 240px >= 190px
  env.dispatchWindowEvent('wheel', { target, deltaY: -80 });
  assert.equal(received.length, 0);
  env.dispatchWindowEvent('wheel', { target, deltaY: -80 });
  assert.equal(received.length, 0);
  env.dispatchWindowEvent('wheel', { target, deltaY: -80 });
  assert.equal(received.length, 1, 'wheel overscroll flushed buffered note');
});

test('postMessage bridge responds to getState and updateSettings commands', () => {
  const env = createMockEnvironment();
  env.dispatchWindowEvent('message', {
    source: env.window,
    data: {
      source: 'misskey-manual-reload:to-page',
      payload: { type: 'updateSettings', settings: { sensitivity: 'high', showPendingCount: false } },
    },
  });

  const lastMsg = env.postedMessages[env.postedMessages.length - 1];
  assert.equal(lastMsg.source, 'misskey-manual-reload:from-page');
  assert.equal(lastMsg.payload.settings.sensitivity, 'high');
  assert.equal(lastMsg.payload.settings.showPendingCount, false);
});

test('hovering floating bar moves it from right to left and back to right', async () => {
  const env = createMockEnvironment();
  assert.equal(env.api.getState().barSide, 'right');

  // Mouse hover on right -> moves to left
  assert.equal(env.api.handleBarHover({ pointerType: 'mouse', shiftKey: false }), true);
  assert.equal(env.api.getState().barSide, 'left');

  // Immediate re-trigger within 300ms cooldown is ignored
  assert.equal(env.api.handleBarHover({ pointerType: 'mouse', shiftKey: false }), false);
  assert.equal(env.api.getState().barSide, 'left');

  // Wait past 300ms cooldown, then mouse hover on left -> moves back to right
  await new Promise((r) => setTimeout(r, 320));
  assert.equal(env.api.handleBarHover({ pointerType: 'mouse', shiftKey: false }), true);
  assert.equal(env.api.getState().barSide, 'right');

  // Touch pointer or Shift+hover does NOT dodge
  await new Promise((r) => setTimeout(r, 320));
  assert.equal(env.api.handleBarHover({ pointerType: 'touch', shiftKey: false }), false);
  assert.equal(env.api.handleBarHover({ pointerType: 'mouse', shiftKey: true }), false);
  assert.equal(env.api.getState().barSide, 'right');

  // Disabling dodgeOnHover stops dodging
  env.api.updateSettings({ dodgeOnHover: false });
  assert.equal(env.api.handleBarHover({ pointerType: 'mouse', shiftKey: false }), false);
  assert.equal(env.api.getState().barSide, 'right');
});

test('only timeline notes list fades softly (never whole main/page), flushes at midpoint, then fades back in', async () => {
  const env = createMockEnvironment();
  const mockMain = { tagName: 'MAIN', style: { opacity: '', transition: '' } };
  const mockNotesList = {
    tagName: 'DIV',
    style: { opacity: '', transition: '' },
    parentElement: mockMain,
    querySelectorAll: (sel) => (sel === 'article' ? [{}, {}] : []),
  };
  const mockArticle1 = { tagName: 'ARTICLE', parentElement: mockNotesList };
  const mockArticle2 = { tagName: 'ARTICLE', parentElement: mockNotesList };

  env.window.document.querySelector = () => null;
  env.window.document.querySelectorAll = (sel) =>
    sel.includes('article') ? [mockArticle1, mockArticle2] : [];

  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  const received = [];
  ws.addEventListener('message', (e) => received.push(JSON.parse(e.data)));

  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'homeTimeline', id: '20' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '20', type: 'note', body: { id: 'fade-1' } } });

  const res = env.api.triggerRefresh();
  assert.equal(res.action, 'flush');
  assert.equal(res.flushedCount, 1);
  // Immediately after trigger: ONLY notes list fades softly to 0.15; <main> stays untouched
  assert.equal(mockNotesList.style.opacity, '0.15');
  assert.equal(mockMain.style.opacity, '');
  assert.equal(received.length, 0);

  // After fade-out midpoint (~150ms): note is flushed while faded, fade-in starts
  await new Promise((r) => setTimeout(r, 180));
  assert.equal(received.length, 1);
  assert.equal(received[0].body.body.id, 'fade-1');
  assert.equal(mockNotesList.style.opacity, '1');

  // After fade-in completes (~240ms more): inline styles are cleaned up
  await new Promise((r) => setTimeout(r, 260));
  assert.equal(mockNotesList.style.opacity, '');
  assert.equal(mockNotesList.style.transition, '');
});

test('tab blur mid-pull resets pullIntercepted so pointer events are never stuck blocked', () => {
  const env = createMockEnvironment();
  env.api.activateForMisskey();
  const target = { nodeType: 1, closest: () => null, parentElement: null };

  // Start downward pull at top
  env.dispatchWindowEvent('touchstart', {
    target,
    touches: [{ clientX: 100, clientY: 100 }],
  });
  env.dispatchWindowEvent('touchmove', {
    target,
    touches: [{ clientX: 100, clientY: 140 }],
    cancelable: true,
    preventDefault() {},
    stopImmediatePropagation() {},
    stopPropagation() {},
  });

  // Verify pointermove IS blocked while actively pulling
  let blockedDuringPull = false;
  env.dispatchWindowEvent('pointermove', {
    stopImmediatePropagation() { blockedDuringPull = true; },
    stopPropagation() { blockedDuringPull = true; },
  });
  assert.equal(blockedDuringPull, true, 'pointermove is intercepted during active pull');

  // Switch away from tab without touchend firing
  env.dispatchWindowEvent('blur', {});

  // Returning to tab: pointermove / pointerup MUST NOT be blocked
  let pointerBlocked = false;
  env.dispatchWindowEvent('pointermove', {
    stopImmediatePropagation() { pointerBlocked = true; },
    stopPropagation() { pointerBlocked = true; },
  });
  env.dispatchWindowEvent('pointerup', {
    stopImmediatePropagation() { pointerBlocked = true; },
    stopPropagation() { pointerBlocked = true; },
  });
  assert.equal(pointerBlocked, false, 'pointer events must not stay blocked after tab switch');
});

test('closed WebSockets left behind after backgrounding tab are automatically pruned', () => {
  const env = createMockEnvironment();
  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'homeTimeline', id: '30' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '30', type: 'note', body: { id: 'n30' } } });
  assert.equal(env.api.getState().connectedSockets, 1);
  assert.equal(env.api.getState().pendingCount, 1);

  // Simulate silent socket death while tab was sleeping (readyState = CLOSED = 3, no close event)
  ws.readyState = 3;
  assert.equal(env.api.getState().pendingCount, 0);
  assert.equal(env.api.getState().connectedSockets, 0);
});

test('cross-tab storage event syncs settings and flushes buffer when disabled in another tab', () => {
  const env = createMockEnvironment();
  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  const received = [];
  ws.addEventListener('message', (e) => received.push(JSON.parse(e.data)));

  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'localTimeline', id: '40' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '40', type: 'note', body: { id: 'n40' } } });
  assert.equal(received.length, 0);

  // Another misskey.io tab updates localStorage to disable manual mode
  env.storageMap.set(
    'misskey_manual_reload_settings_v1',
    JSON.stringify({ enabled: false, sensitivity: 'high' })
  );
  env.dispatchWindowEvent('storage', { key: 'misskey_manual_reload_settings_v1' });

  assert.equal(env.api.getState().settings.enabled, false);
  assert.equal(env.api.getState().settings.sensitivity, 'high');
  assert.equal(received.length, 1, 'buffered note flushed when disabled from another tab');
});

test('tab hidden mid-fade immediately flushes notes and restores timeline opacity', () => {
  const env = createMockEnvironment();
  const mockNotesList = {
    tagName: 'DIV',
    style: { opacity: '', transition: '' },
    parentElement: { tagName: 'MAIN' },
    querySelectorAll: (sel) => (sel === 'article' ? [{}, {}] : []),
  };
  const mockArticle = { tagName: 'ARTICLE', parentElement: mockNotesList };
  env.window.document.querySelectorAll = (sel) =>
    sel.includes('article') ? [mockArticle] : [];

  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  const received = [];
  ws.addEventListener('message', (e) => received.push(JSON.parse(e.data)));

  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'homeTimeline', id: '50' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '50', type: 'note', body: { id: 'n50' } } });

  env.api.triggerRefresh();
  assert.equal(mockNotesList.style.opacity, '0.15');

  // User immediately switches browser tab while fade is in progress
  env.window.document.visibilityState = 'hidden';
  env.dispatchDocumentEvent('visibilitychange', {});

  assert.equal(mockNotesList.style.opacity, '', 'opacity restored immediately on tab hide');
  assert.equal(received.length, 1, 'pending note still flushed cleanly on tab hide');
});

test('findTimelineElement skips hidden inactive tab DOM and fades only visible tab timeline', () => {
  const env = createMockEnvironment();
  const hiddenList = {
    tagName: 'DIV',
    style: { opacity: '', transition: '' },
    parentElement: { tagName: 'MAIN' },
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
    querySelectorAll: (sel) => (sel === 'article' ? [{}, {}] : []),
  };
  const hiddenArticle = {
    tagName: 'ARTICLE',
    parentElement: hiddenList,
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
  };

  const visibleList = {
    tagName: 'DIV',
    style: { opacity: '', transition: '' },
    parentElement: { tagName: 'MAIN' },
    getBoundingClientRect: () => ({ width: 600, height: 1200 }),
    querySelectorAll: (sel) => (sel === 'article' ? [{}, {}] : []),
  };
  const visibleArticle = {
    tagName: 'ARTICLE',
    parentElement: visibleList,
    getBoundingClientRect: () => ({ width: 600, height: 120 }),
  };

  env.window.document.querySelectorAll = (sel) =>
    sel.includes('article') ? [hiddenArticle, visibleArticle] : [];

  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'homeTimeline', id: '60' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '60', type: 'note', body: { id: 'n60' } } });

  env.api.triggerRefresh();
  assert.equal(hiddenList.style.opacity, '', 'hidden inactive tab must not be touched');
  assert.equal(visibleList.style.opacity, '0.15', 'visible active tab timeline fades softly');

  // Clean up timer
  env.window.document.visibilityState = 'hidden';
  env.dispatchDocumentEvent('visibilitychange', {});
});

test('stays completely dormant on non-Misskey websites', () => {
  const env = createMockEnvironment();
  // No Misskey DOM markers and no /streaming WebSocket connect yet
  assert.equal(env.api.getState().active, false);

  // Connecting to a non-Misskey WebSocket does NOT activate
  const ws = new env.window.WebSocket('wss://example.com/realtime');
  ws.send(JSON.stringify({ type: 'subscribe', channel: 'chat' }));
  assert.equal(env.api.getState().active, false);
});

test('auto-activates on Sharkey / Misskey forks and holds bubbleTimeline & custom *Timeline channels', () => {
  const env = createMockEnvironment();
  assert.equal(env.api.getState().active, false);

  const ws = new env.window.WebSocket('wss://sharkey.example.social/streaming?i=tok');
  const received = [];
  ws.addEventListener('message', (e) => received.push(JSON.parse(e.data)));

  // Sharkey connects to bubbleTimeline and a fork-specific customTimeline
  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'bubbleTimeline', id: '70' } }));
  assert.equal(env.api.getState().active, true, 'auto-activated on /streaming connect');

  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'customForkTimeline', id: '71' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '70', type: 'note', body: { id: 'bubble-1' } } });
  ws._emitFromServer({ type: 'channel', body: { id: '71', type: 'note', body: { id: 'fork-1' } } });

  assert.equal(received.length, 0, 'both Sharkey bubbleTimeline and fork *Timeline notes are held');
  assert.equal(env.api.getState().pendingCount, 2);

  const res = env.api.triggerRefresh();
  assert.equal(res.action, 'flush');
  assert.equal(res.flushedCount, 2);
  assert.equal(received.length, 2);
  assert.equal(received[0].body.body.id, 'bubble-1');
  assert.equal(received[1].body.body.id, 'fork-1');
});

test('detectMisskeyDom recognizes Sharkey meta application-name and modern data-scroll-anchor timeline', () => {
  const env = createMockEnvironment();
  env.window.document.querySelector = (sel) => {
    if (sel.includes('application-name')) {
      return { getAttribute: () => 'Sharkey' };
    }
    return null;
  };
  assert.equal(env.api.detectMisskeyDom(), true);

  // Also test [data-scroll-anchor] timeline container detection (Misskey 2024+ / Sharkey)
  const mockNotesWrapper = {
    tagName: 'DIV',
    style: { opacity: '', transition: '' },
    parentElement: { tagName: 'DIV' },
    getBoundingClientRect: () => ({ width: 580, height: 1000 }),
  };
  const mockAnchor = {
    parentElement: mockNotesWrapper,
    getBoundingClientRect: () => ({ width: 580, height: 120 }),
  };
  env.window.document.querySelectorAll = (sel) =>
    sel === '[data-scroll-anchor]' ? [mockAnchor] : [];

  const ws = new env.window.WebSocket('wss://sharkey.example.social/streaming?i=tok');
  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'homeTimeline', id: '80' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '80', type: 'note', body: { id: 's80' } } });

  env.api.triggerRefresh();
  assert.equal(mockNotesWrapper.style.opacity, '0.15', 'fades [data-scroll-anchor] parent notes list');

  env.window.document.visibilityState = 'hidden';
  env.dispatchDocumentEvent('visibilitychange', {});
});

test('suppresses Misskey visibilitychange auto-reload when switching browser tabs', () => {
  const env = createMockEnvironment();
  env.api.activateForMisskey();

  let stopped = false;
  env.window.document.visibilityState = 'visible';
  env.dispatchDocumentEvent('visibilitychange', {
    stopImmediatePropagation() { stopped = true; },
    stopPropagation() {},
  });
  assert.equal(stopped, true, 'visibilitychange stopped in capture phase when manual mode is ON');

  // When manual mode is OFF, visibilitychange passes through normally
  env.api.updateSettings({ enabled: false });
  let stoppedWhenOff = false;
  env.dispatchDocumentEvent('visibilitychange', {
    stopImmediatePropagation() { stoppedWhenOff = true; },
    stopPropagation() {},
  });
  assert.equal(stoppedWhenOff, false, 'visibilitychange passes through when manual mode is OFF');
});

test('blocks Misskey background fetchNewer (sinceId) polling while allowing initial load & untilId pagination', async () => {
  const nativeCalls = [];
  const env = createMockEnvironment();
  // Install a mock native fetch before reloading script
  const storageMap = new Map();
  const mockWin = {
    WebSocket: env.window.WebSocket,
    fetch(url, init) {
      nativeCalls.push({ url, init });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([{ id: 'real' }]) });
    },
    navigator: { language: 'ja-JP' },
    scrollY: 0,
    location: { reload() {} },
    localStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
    },
    console,
    setTimeout,
    clearTimeout,
    addEventListener() {},
    removeEventListener() {},
    postMessage() {},
    document: { readyState: 'complete', visibilityState: 'visible', addEventListener() {} },
  };
  const ctx = vm.createContext({
    window: mockWin,
    globalThis: mockWin,
    Date, Math, JSON, Object, Array, Map, Set, String, Boolean, Number, RegExp, Error, Promise,
    setTimeout, clearTimeout, console,
  });
  vm.runInContext(userscriptCode, ctx);
  mockWin.__misskeyManualReload.activateForMisskey();

  // 1. Background polling (sinceId) -> blocked, returns []
  const pollRes = await mockWin.fetch('/api/notes/timeline', {
    method: 'POST',
    body: JSON.stringify({ limit: 10, sinceId: 'abc123' }),
  });
  assert.deepEqual(Array.from(await pollRes.json()), []);
  assert.equal(nativeCalls.length, 0, 'background sinceId polling must not hit network');

  // 2. Initial load (no sinceId) -> passes through
  const initRes = await mockWin.fetch('/api/notes/timeline', {
    method: 'POST',
    body: JSON.stringify({ limit: 10 }),
  });
  assert.deepEqual(await initRes.json(), [{ id: 'real' }]);
  assert.equal(nativeCalls.length, 1);

  // 3. Load older notes (untilId) -> passes through
  const olderRes = await mockWin.fetch('/api/notes/local-timeline', {
    method: 'POST',
    body: JSON.stringify({ limit: 10, untilId: 'xyz789' }),
  });
  assert.deepEqual(await olderRes.json(), [{ id: 'real' }]);
  assert.equal(nativeCalls.length, 2);
});

test('stray wheel events immediately after returning to a browser tab do not trigger reload', () => {
  const env = createMockEnvironment();
  const ws = new env.window.WebSocket('wss://misskey.io/streaming?i=tok');
  const received = [];
  ws.addEventListener('message', (e) => received.push(JSON.parse(e.data)));

  ws.send(JSON.stringify({ type: 'connect', body: { channel: 'homeTimeline', id: '90' } }));
  ws._emitFromServer({ type: 'channel', body: { id: '90', type: 'note', body: { id: 'n90' } } });

  // User returns to browser tab (focus)
  env.dispatchWindowEvent('focus', {});

  // Stray upward wheel events right after tab switch must be ignored during 1.2s grace period
  const target = { nodeType: 1, closest: () => null, parentElement: null };
  env.dispatchWindowEvent('wheel', { target, deltaY: -80 });
  env.dispatchWindowEvent('wheel', { target, deltaY: -80 });
  env.dispatchWindowEvent('wheel', { target, deltaY: -80 });

  assert.equal(received.length, 0, 'no accidental refresh right after switching back to tab');
  assert.equal(env.getReloadCount(), 0);
});
