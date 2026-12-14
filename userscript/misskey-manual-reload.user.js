// ==UserScript==
// @name         Misskey Manual Reload
// @name:ja      Misskey 手動更新 (リアルタイム更新停止)
// @namespace    https://github.com/yomiplush/misskey-manual-reload
// @version      1.5.1
// @description  Stop real-time timeline updates on Misskey, Sharkey, and Misskey forks and refresh manually via swipe/pull, drag, or scroll.
// @description:ja Misskey / Sharkey 等のフォーク全般でリアルタイム更新を止め、スワイプ・ドラッグ・スクロールで手動更新するアクセシビリティスクリプト（iOS Userscripts / Android Firefox Tampermonkey 対応）
// @author       YomiPlush
// @license      MIT
// @homepageURL  https://github.com/yomiplush/misskey-manual-reload
// @supportURL   https://github.com/yomiplush/misskey-manual-reload/issues
// @downloadURL  https://raw.githubusercontent.com/yomiplush/misskey-manual-reload/main/userscript/misskey-manual-reload.user.js
// @updateURL    https://raw.githubusercontent.com/yomiplush/misskey-manual-reload/main/userscript/misskey-manual-reload.user.js
// @match        https://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

/**
 * Misskey Manual Reload — Core Script
 *
 * Stops real-time timeline streaming updates on Misskey (e.g. misskey.io)
 * and lets the user manually refresh via pull/swipe down, scroll up at top,
 * drag handle, or tap/click.
 *
 * Designed with accessibility for neurodivergent users in mind:
 * - Zero involuntary timeline movement or layout shifts while reading
 * - Calm, low-stimulation UI that respects prefers-reduced-motion & Misskey theme
 * - Full user control over refresh method, pending count visibility, and gestures
 */
(function initMisskeyManualReload(globalScope) {
  'use strict';

  const pageWindow =
    typeof unsafeWindow !== 'undefined' && unsafeWindow
      ? unsafeWindow
      : globalScope;

  if (!pageWindow || pageWindow.__misskeyManualReloadInstalled) {
    return;
  }
  pageWindow.__misskeyManualReloadInstalled = true;

  const STORAGE_KEY = 'misskey_manual_reload_settings_v1';
  const BRIDGE_SOURCE_TO_PAGE = 'misskey-manual-reload:to-page';
  const BRIDGE_SOURCE_FROM_PAGE = 'misskey-manual-reload:from-page';
  const MAX_BUFFER_SIZE = 200;

  const TIMELINE_CHANNELS = new Set([
    'homeTimeline',
    'localTimeline',
    'hybridTimeline',
    'globalTimeline',
    'bubbleTimeline',
    'mediaTimeline',
    'recommendedTimeline',
    'trendingTimeline',
    'userTimeline',
    'userList',
    'hashtag',
    'roleTimeline',
    'antenna',
    'channel',
  ]);

  const MISSKEY_APP_ROOT_SELECTOR =
    '#misskey_app, #sharkey_app, #firefish_app, #calckey_app, #cherrypick_app, #iceshrimp_app, #catodon_app, #misskey_meta, #misskey_clientCtx';

  const MISSKEY_META_PATTERN =
    /misskey|sharkey|firefish|calckey|cherrypick|foundkey|iceshrimp|catodon|meisskey/i;

  const TIMELINE_API_PATTERN =
    /\/api\/(?:notes\/(?:timeline|local-timeline|hybrid-timeline|global-timeline|bubble-timeline|user-list-timeline|mentions|[\w-]+-timeline)|antennas\/notes|channels\/timeline|roles\/notes)(?:\?|$)/i;

  function isTimelineChannelName(channelName) {
    if (!channelName) return false;
    return TIMELINE_CHANNELS.has(channelName) || /Timeline$/.test(channelName);
  }

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    refreshMode: 'smart', // 'smart' (flush buffer, fallback reload) | 'reload' (always location.reload)
    pauseNoteUpdated: false,
    showPendingCount: true,
    showFloatingBar: true,
    dodgeOnHover: true,
    fadeTransition: true,
    enableTouchPull: true,
    enableWheelReload: true,
    sensitivity: 'medium', // 'low' | 'medium' | 'high'
  });

  const SENSITIVITY_THRESHOLDS = Object.freeze({
    low: { touchPx: 110, wheelPx: 300 },
    medium: { touchPx: 75, wheelPx: 190 },
    high: { touchPx: 50, wheelPx: 120 },
  });

  const I18N = {
    ja: {
      paused: '手動更新',
      live: '自動更新中',
      reloadNow: '更新',
      settings: '設定',
      pullToRefresh: '下に引いて更新',
      scrollToRefresh: '上にスクロールして更新',
      releaseToRefresh: '離して更新',
      reloading: '再読み込み中…',
      loadedNotes: (n) => `${n}件の新着を表示しました`,
      noNewNotes: '新着はありません（もう一度で再読込）',
      pendingCount: (n) => `+${n}`,
      pendingDetail: (n) => `（新着 ${n}件）`,
      settingEnabled: 'リアルタイム更新を止める',
      settingMode: '更新方法',
      modeSmart: '新着をそのまま反映（推奨）',
      modeReload: 'ページ全体を再読み込み',
      settingPauseReactions: 'リアクション等のリアルタイム変化も止める',
      settingShowCount: '新着件数を表示する',
      settingShowBar: '画面上の操作バーを表示する',
      settingDodgeOnHover: 'マウスオーバーで左右によける',
      settingFadeTransition: '更新時にフェード演出を使う',
      settingTouchPull: 'スワイプ（下に引く）で更新',
      settingWheelReload: '最上部での上スクロールで更新',
      settingSensitivity: '操作の感度',
      sensLow: '低め（誤操作防止）',
      sensMedium: '標準',
      sensHigh: '高め（軽い操作）',
      fullReloadBtn: 'ページを再読み込み',
      close: '閉じる',
      dragHint: 'クリックまたは下にドラッグで更新',
    },
    en: {
      paused: 'Manual',
      live: 'Live',
      reloadNow: 'Refresh',
      settings: 'Settings',
      pullToRefresh: 'Pull down to refresh',
      scrollToRefresh: 'Scroll up to refresh',
      releaseToRefresh: 'Release to refresh',
      reloading: 'Reloading…',
      loadedNotes: (n) => `Loaded ${n} new ${n === 1 ? 'note' : 'notes'}`,
      noNewNotes: 'No new notes (pull again to reload)',
      pendingCount: (n) => `+${n}`,
      pendingDetail: (n) => ` (${n} new)`,
      settingEnabled: 'Pause real-time timeline updates',
      settingMode: 'Refresh method',
      modeSmart: 'Apply buffered notes (recommended)',
      modeReload: 'Full page reload',
      settingPauseReactions: 'Also pause live reactions & edits',
      settingShowCount: 'Show pending note count',
      settingShowBar: 'Show floating control bar',
      settingDodgeOnHover: 'Move bar to opposite side on hover',
      settingFadeTransition: 'Fade timeline out/in on refresh',
      settingTouchPull: 'Swipe / pull down to refresh',
      settingWheelReload: 'Scroll up at top to refresh',
      settingSensitivity: 'Gesture sensitivity',
      sensLow: 'Low (prevent accidents)',
      sensMedium: 'Medium',
      sensHigh: 'High (light gesture)',
      fullReloadBtn: 'Full Page Reload',
      close: 'Close',
      dragHint: 'Click or drag down to refresh',
    },
  };

  function detectLang() {
    try {
      const lang = (pageWindow.navigator && pageWindow.navigator.language) || 'ja';
      return lang.toLowerCase().startsWith('ja') ? 'ja' : 'en';
    } catch {
      return 'ja';
    }
  }

  const t = I18N[detectLang()];

  function sanitizeSettings(raw) {
    const merged = Object.assign({}, DEFAULT_SETTINGS);
    if (!raw || typeof raw !== 'object') return merged;
    if (typeof raw.enabled === 'boolean') merged.enabled = raw.enabled;
    if (raw.refreshMode === 'smart' || raw.refreshMode === 'reload') {
      merged.refreshMode = raw.refreshMode;
    }
    if (typeof raw.pauseNoteUpdated === 'boolean') {
      merged.pauseNoteUpdated = raw.pauseNoteUpdated;
    }
    if (typeof raw.showPendingCount === 'boolean') {
      merged.showPendingCount = raw.showPendingCount;
    }
    if (typeof raw.showFloatingBar === 'boolean') {
      merged.showFloatingBar = raw.showFloatingBar;
    }
    if (typeof raw.dodgeOnHover === 'boolean') {
      merged.dodgeOnHover = raw.dodgeOnHover;
    }
    if (typeof raw.fadeTransition === 'boolean') {
      merged.fadeTransition = raw.fadeTransition;
    }
    if (typeof raw.enableTouchPull === 'boolean') {
      merged.enableTouchPull = raw.enableTouchPull;
    }
    if (typeof raw.enableWheelReload === 'boolean') {
      merged.enableWheelReload = raw.enableWheelReload;
    }
    if (raw.sensitivity === 'low' || raw.sensitivity === 'medium' || raw.sensitivity === 'high') {
      merged.sensitivity = raw.sensitivity;
    }
    return merged;
  }

  function loadSettings() {
    try {
      const raw = pageWindow.localStorage && pageWindow.localStorage.getItem(STORAGE_KEY);
      if (!raw) return sanitizeSettings(null);
      return sanitizeSettings(JSON.parse(raw));
    } catch {
      return sanitizeSettings(null);
    }
  }

  function saveSettings(next) {
    try {
      if (pageWindow.localStorage) {
        pageWindow.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      }
    } catch {
      // Ignore storage quota or private mode errors
    }
  }

  let settings = loadSettings();
  let isActivated = false;
  let gesturesInstalled = false;

  function getThresholds() {
    return SENSITIVITY_THRESHOLDS[settings.sensitivity] || SENSITIVITY_THRESHOLDS.medium;
  }

  // =========================================================================
  // 1. WebSocket /streaming Interceptor
  // =========================================================================

  const activeSockets = new Set();
  const NativeWebSocket = pageWindow.WebSocket;

  function isStreamingUrl(url) {
    try {
      const str = String(url);
      return /^wss?:\/\/[^/]+\/streaming(\?|$)/i.test(str) || /\/streaming(\?|$)/i.test(str);
    } catch {
      return false;
    }
  }

  function safeJsonParse(data) {
    if (typeof data !== 'string') return null;
    if (data.length === 0 || (data[0] !== '{' && data[0] !== '[')) return null;
    try {
      return JSON.parse(data);
    } catch {
      return null;
    }
  }

  function shouldHoldMessage(parsed, channelMap, currentSettings) {
    if (!currentSettings.enabled || !parsed || typeof parsed !== 'object') {
      return { hold: false, channelId: null };
    }

    if (parsed.type === 'channel' && parsed.body && typeof parsed.body === 'object') {
      const channelId = parsed.body.id != null ? String(parsed.body.id) : null;
      const channelName = channelId ? channelMap.get(channelId) : null;
      if (channelName && isTimelineChannelName(channelName) && parsed.body.type === 'note') {
        return { hold: true, channelId };
      }
    }

    if (currentSettings.pauseNoteUpdated && parsed.type === 'noteUpdated') {
      return { hold: true, channelId: '__broadcast__' };
    }

    return { hold: false, channelId: null };
  }

  function pruneClosedSockets() {
    let pruned = false;
    for (const sock of activeSockets) {
      // WebSocket.CLOSING === 2, WebSocket.CLOSED === 3
      if (sock.readyState === 2 || sock.readyState === 3) {
        activeSockets.delete(sock);
        sock._mmrBuffer = [];
        sock._mmrOverflowed = false;
        pruned = true;
      }
    }
    return pruned;
  }

  function getTotalPendingCount() {
    pruneClosedSockets();
    let total = 0;
    for (const sock of activeSockets) {
      total += sock._mmrBuffer.length;
    }
    return total;
  }

  function hasAnyOverflow() {
    pruneClosedSockets();
    for (const sock of activeSockets) {
      if (sock._mmrOverflowed) return true;
    }
    return false;
  }

  if (typeof NativeWebSocket === 'function') {
    class MisskeyManualWebSocket extends NativeWebSocket {
      constructor(url, protocols) {
        if (protocols !== undefined) {
          super(url, protocols);
        } else {
          super(url);
        }

        this._mmrIsStreaming = isStreamingUrl(url);
        this._mmrChannelMap = new Map();
        this._mmrBuffer = [];
        this._mmrOverflowed = false;
        this._mmrListeners = [];
        this._mmrOnMessage = null;

        if (!this._mmrIsStreaming) {
          return;
        }

        activeSockets.add(this);

        super.addEventListener('message', (event) => {
          const parsed = safeJsonParse(event.data);
          const decision = shouldHoldMessage(parsed, this._mmrChannelMap, settings);
          if (decision.hold) {
            if (this._mmrBuffer.length >= MAX_BUFFER_SIZE) {
              this._mmrOverflowed = true;
              this._mmrBuffer.shift();
            }
            this._mmrBuffer.push({
              channelId: decision.channelId,
              event,
            });
            notifyStateChanged();
            return;
          }
          this._mmrDispatchMessage(event);
        });

        super.addEventListener('close', () => {
          activeSockets.delete(this);
          this._mmrBuffer = [];
          this._mmrOverflowed = false;
          notifyStateChanged();
        });
      }

      send(data) {
        if (this._mmrIsStreaming) {
          const parsed = safeJsonParse(data);
          if (parsed && parsed.body && typeof parsed.body === 'object') {
            if (parsed.type === 'connect' && parsed.body.id != null && parsed.body.channel) {
              this._mmrChannelMap.set(String(parsed.body.id), String(parsed.body.channel));
              activateForMisskey('websocket');
            } else if (parsed.type === 'disconnect' && parsed.body.id != null) {
              const id = String(parsed.body.id);
              this._mmrChannelMap.delete(id);
              const before = this._mmrBuffer.length;
              this._mmrBuffer = this._mmrBuffer.filter((item) => item.channelId !== id);
              if (this._mmrBuffer.length !== before) {
                notifyStateChanged();
              }
            }
          }
        }
        return super.send(data);
      }

      addEventListener(type, listener, options) {
        if (this._mmrIsStreaming && type === 'message' && listener) {
          const exists = this._mmrListeners.some((entry) => entry.listener === listener);
          if (!exists) {
            const once = Boolean(options && typeof options === 'object' && options.once);
            this._mmrListeners.push({ listener, once });
          }
          return;
        }
        return super.addEventListener(type, listener, options);
      }

      removeEventListener(type, listener, options) {
        if (this._mmrIsStreaming && type === 'message' && listener) {
          this._mmrListeners = this._mmrListeners.filter((entry) => entry.listener !== listener);
          return;
        }
        return super.removeEventListener(type, listener, options);
      }

      get onmessage() {
        if (this._mmrIsStreaming) {
          return this._mmrOnMessage;
        }
        return super.onmessage;
      }

      set onmessage(fn) {
        if (this._mmrIsStreaming) {
          this._mmrOnMessage = typeof fn === 'function' ? fn : null;
          return;
        }
        super.onmessage = fn;
      }

      _mmrDispatchMessage(event) {
        if (typeof this._mmrOnMessage === 'function') {
          try {
            this._mmrOnMessage.call(this, event);
          } catch (err) {
            if (pageWindow.console && pageWindow.console.error) {
              pageWindow.console.error('[MisskeyManualReload] onmessage error:', err);
            }
          }
        }

        const snapshot = this._mmrListeners.slice();
        for (const entry of snapshot) {
          if (entry.once) {
            this._mmrListeners = this._mmrListeners.filter((item) => item !== entry);
          }
          try {
            if (typeof entry.listener === 'function') {
              entry.listener.call(this, event);
            } else if (entry.listener && typeof entry.listener.handleEvent === 'function') {
              entry.listener.handleEvent(event);
            }
          } catch (err) {
            if (pageWindow.console && pageWindow.console.error) {
              pageWindow.console.error('[MisskeyManualReload] listener error:', err);
            }
          }
        }
      }

      _mmrFlush() {
        const queued = this._mmrBuffer.splice(0, this._mmrBuffer.length);
        const overflowed = this._mmrOverflowed;
        this._mmrOverflowed = false;
        for (const item of queued) {
          this._mmrDispatchMessage(item.event);
        }
        return { flushedCount: queued.length, overflowed };
      }
    }

    try {
      pageWindow.WebSocket = MisskeyManualWebSocket;
    } catch {
      Object.defineProperty(pageWindow, 'WebSocket', {
        value: MisskeyManualWebSocket,
        writable: true,
        configurable: true,
      });
    }
  }

  // =========================================================================
  // 1b. Fetch Polling Interceptor (blocks Misskey background fetchNewer sinceId)
  // =========================================================================

  const NativeFetch = pageWindow.fetch;
  if (typeof NativeFetch === 'function') {
    const wrappedFetch = function misskeyManualFetch(input, init) {
      if (isActivated && settings.enabled) {
        try {
          const url = typeof input === 'string' ? input : input && input.url ? input.url : '';
          if (TIMELINE_API_PATTERN.test(url)) {
            const rawBody = init && typeof init.body === 'string' ? init.body : null;
            if (rawBody) {
              const parsedBody = safeJsonParse(rawBody);
              if (
                parsedBody &&
                typeof parsedBody === 'object' &&
                parsedBody.sinceId &&
                !parsedBody.untilId
              ) {
                const ResponseCtor = pageWindow.Response;
                if (typeof ResponseCtor === 'function') {
                  return Promise.resolve(
                    new ResponseCtor('[]', {
                      status: 200,
                      headers: { 'Content-Type': 'application/json' },
                    })
                  );
                }
                return Promise.resolve({
                  ok: true,
                  status: 200,
                  json: () => Promise.resolve([]),
                  text: () => Promise.resolve('[]'),
                });
              }
            }
          }
        } catch {
          // Fall through to native fetch on any inspection error
        }
      }
      return NativeFetch.apply(this, arguments);
    };

    try {
      pageWindow.fetch = wrappedFetch;
    } catch {
      Object.defineProperty(pageWindow, 'fetch', {
        value: wrappedFetch,
        writable: true,
        configurable: true,
      });
    }
  }

  // =========================================================================
  // 2. Refresh & Settings Controller
  // =========================================================================

  let lastEmptyRefreshAt = 0;
  let toastTimer = null;
  let isFadeTransitioning = false;
  let activeFadeCleanup = null;
  let refreshCooldownUntil = 0;

  const FADE_OUT_MS = 130;
  const FADE_IN_MS = 200;
  const FADE_MIN_OPACITY = '0.15';

  function cleanupFade() {
    if (typeof activeFadeCleanup === 'function') {
      const fn = activeFadeCleanup;
      activeFadeCleanup = null;
      fn();
    }
    isFadeTransitioning = false;
  }

  function prefersReducedMotion() {
    try {
      return Boolean(
        pageWindow.matchMedia &&
          pageWindow.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch {
      return false;
    }
  }

  function isWholePageContainer(el) {
    if (!el) return true;
    const tag = el.tagName ? String(el.tagName).toUpperCase() : '';
    const id = el.id ? String(el.id) : '';
    return (
      tag === 'MAIN' ||
      tag === 'BODY' ||
      tag === 'HTML' ||
      id === 'misskey_app' ||
      id === 'sharkey_app' ||
      id === 'firefish_app' ||
      id === 'calckey_app' ||
      id === 'cherrypick_app' ||
      id === 'iceshrimp_app' ||
      id === 'catodon_app'
    );
  }

  function isElementVisible(el) {
    if (!el) return false;
    if (el.isConnected === false) return false;
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (rect && rect.width === 0 && rect.height === 0) return false;
    }
    return true;
  }

  function findTimelineElement() {
    const doc = pageWindow.document;
    if (!doc) return null;

    if (typeof doc.querySelectorAll === 'function') {
      const feeds = doc.querySelectorAll('[role="feed"]');
      for (let i = 0; i < feeds.length; i++) {
        if (!isWholePageContainer(feeds[i]) && isElementVisible(feeds[i])) {
          return feeds[i];
        }
      }

      // Modern Misskey / Sharkey (MkStreamingNotesTimeline.vue) marks notes with [data-scroll-anchor]
      const anchors = doc.querySelectorAll('[data-scroll-anchor]');
      for (let i = 0; i < anchors.length; i++) {
        const anchor = anchors[i];
        if (!isElementVisible(anchor)) continue;
        const parent = anchor.parentElement;
        if (parent && !isWholePageContainer(parent) && isElementVisible(parent)) {
          return parent;
        }
      }
    } else if (typeof doc.querySelector === 'function') {
      const feed = doc.querySelector('[role="feed"]');
      if (feed && !isWholePageContainer(feed) && isElementVisible(feed)) return feed;
    }

    // Locate only the VISIBLE notes list wrapper containing <article> items (never hidden tabs or main/page)
    if (typeof doc.querySelectorAll === 'function') {
      const articles = doc.querySelectorAll('main article, article');
      for (let i = 0; i < articles.length; i++) {
        const first = articles[i];
        if (!isElementVisible(first)) continue;
        let parent = first.parentElement;
        let hops = 0;
        while (parent && hops < 3 && !isWholePageContainer(parent)) {
          const count =
            typeof parent.querySelectorAll === 'function'
              ? parent.querySelectorAll('article').length
              : 0;
          if (count >= 2 && isElementVisible(parent)) {
            return parent;
          }
          parent = parent.parentElement;
          hops++;
        }
        if (first.parentElement && !isWholePageContainer(first.parentElement) && isElementVisible(first.parentElement)) {
          return first.parentElement;
        }
      }
    }

    return null;
  }

  function runWithFadeTransition(onMidpoint) {
    const el = settings.fadeTransition && !prefersReducedMotion() ? findTimelineElement() : null;

    if (!el || !el.style || isFadeTransitioning) {
      return onMidpoint();
    }

    isFadeTransitioning = true;
    const prevTransition = el.style.transition;
    const prevOpacity = el.style.opacity;
    let fadeOutTimer = null;
    let fadeInTimer = null;
    let midpointRan = false;

    const restoreStyles = () => {
      if (fadeOutTimer) pageWindow.clearTimeout(fadeOutTimer);
      if (fadeInTimer) pageWindow.clearTimeout(fadeInTimer);
      fadeOutTimer = null;
      fadeInTimer = null;
      if (el && el.style) {
        el.style.transition = prevTransition;
        el.style.opacity = prevOpacity;
      }
      isFadeTransitioning = false;
      activeFadeCleanup = null;
    };

    activeFadeCleanup = () => {
      if (!midpointRan) {
        midpointRan = true;
        try { onMidpoint(); } catch {}
      }
      restoreStyles();
    };

    el.style.transition = `opacity ${FADE_OUT_MS}ms ease-out`;
    el.style.opacity = FADE_MIN_OPACITY;

    fadeOutTimer = pageWindow.setTimeout(() => {
      fadeOutTimer = null;
      if (!midpointRan) {
        midpointRan = true;
        try {
          onMidpoint();
        } catch {}
      }
      if (!isFadeTransitioning) return;
      const fadeIn = () => {
        if (!isFadeTransitioning) return;
        el.style.transition = `opacity ${FADE_IN_MS}ms ease-in`;
        el.style.opacity = prevOpacity || '1';
        fadeInTimer = pageWindow.setTimeout(() => {
          restoreStyles();
        }, FADE_IN_MS + 20);
      };
      if (typeof pageWindow.requestAnimationFrame === 'function') {
        pageWindow.requestAnimationFrame(fadeIn);
      } else {
        fadeInTimer = pageWindow.setTimeout(fadeIn, 16);
      }
    }, FADE_OUT_MS + 10);

    return null;
  }

  function performPageReload() {
    showToast(t.reloading);
    if (pageWindow.location && typeof pageWindow.location.reload === 'function') {
      pageWindow.location.reload();
    }
  }

  function flushAllBuffers() {
    pruneClosedSockets();
    let totalFlushed = 0;
    let anyOverflow = false;
    for (const sock of activeSockets) {
      const res = sock._mmrFlush();
      totalFlushed += res.flushedCount;
      if (res.overflowed) anyOverflow = true;
    }
    notifyStateChanged();
    return { totalFlushed, anyOverflow };
  }

  function triggerRefresh(options) {
    pruneClosedSockets();
    const forceFullReload = Boolean(options && options.forceFullReload);
    const now = Date.now();
    if (!forceFullReload && now < refreshCooldownUntil) {
      return { action: 'cooldown', flushedCount: 0 };
    }

    if (forceFullReload || settings.refreshMode === 'reload' || activeSockets.size === 0 || hasAnyOverflow()) {
      refreshCooldownUntil = now + 500;
      performPageReload();
      return { action: 'reload', flushedCount: 0 };
    }

    const pendingBefore = getTotalPendingCount();
    if (pendingBefore > 0) {
      refreshCooldownUntil = now + 500;
      lastEmptyRefreshAt = 0;
      const doFlush = () => {
        const { totalFlushed } = flushAllBuffers();
        if (totalFlushed > 0) {
          showToast(t.loadedNotes(totalFlushed));
        }
        return totalFlushed;
      };
      const immediateCount = runWithFadeTransition(doFlush);
      return {
        action: 'flush',
        flushedCount: typeof immediateCount === 'number' ? immediateCount : pendingBefore,
      };
    }

    if (now - lastEmptyRefreshAt < 4000) {
      refreshCooldownUntil = now + 500;
      lastEmptyRefreshAt = 0;
      performPageReload();
      return { action: 'reload', flushedCount: 0 };
    }

    lastEmptyRefreshAt = now;
    showToast(t.noNewNotes);
    return { action: 'noop', flushedCount: 0 };
  }

  function updateSettings(partial) {
    const wasEnabled = settings.enabled;
    settings = sanitizeSettings(Object.assign({}, settings, partial));
    saveSettings(settings);

    // If user turned manual mode OFF, flush buffered notes immediately so timeline catches up
    if (wasEnabled && !settings.enabled) {
      flushAllBuffers();
    }

    notifyStateChanged();
    return Object.assign({}, settings);
  }

  // =========================================================================
  // 3. Calm, Accessible Shadow-DOM UI
  // =========================================================================

  const ui = {
    mounted: false,
    host: null,
    shadow: null,
    bar: null,
    statusBtn: null,
    statusIcon: null,
    statusText: null,
    countBadge: null,
    refreshBtn: null,
    settingsBtn: null,
    panel: null,
    pullBanner: null,
    pullText: null,
    pullFill: null,
    toast: null,
    liveRegion: null,
    settingsOpen: false,
    barSide: 'right',
    dodgeCooldownUntil: 0,
  };

  function handleBarHover(event) {
    if (!settings.dodgeOnHover || ui.settingsOpen) return false;
    if (event && event.pointerType === 'touch') return false;
    if (event && event.shiftKey) return false;
    const now = Date.now();
    if (now < ui.dodgeCooldownUntil) return false;
    ui.barSide = ui.barSide === 'right' ? 'left' : 'right';
    ui.dodgeCooldownUntil = now + 300;
    renderUI();
    return true;
  }

  function showToast(message) {
    if (!ui.mounted || !ui.toast) return;
    ui.toast.textContent = message;
    ui.toast.dataset.visible = 'true';
    if (ui.liveRegion) {
      ui.liveRegion.textContent = message;
    }
    if (toastTimer) {
      pageWindow.clearTimeout(toastTimer);
    }
    toastTimer = pageWindow.setTimeout(() => {
      if (ui.toast) {
        ui.toast.dataset.visible = 'false';
      }
    }, 2800);
  }

  function setPullIndicator(visible, progress, label) {
    if (!ui.mounted || !ui.pullBanner) return;
    ui.pullBanner.dataset.visible = visible ? 'true' : 'false';
    if (visible) {
      const clamped = Math.max(0, Math.min(1, progress));
      ui.pullText.textContent = label;
      ui.pullFill.style.transform = `scaleX(${clamped.toFixed(3)})`;
      ui.pullBanner.dataset.ready = clamped >= 1 ? 'true' : 'false';
    }
  }

  function syncOverscrollOverride() {
    const doc = pageWindow.document;
    if (!doc || typeof doc.getElementById !== 'function' || typeof doc.createElement !== 'function') {
      return;
    }
    const styleId = 'mmr-overscroll-override';
    const existing = doc.getElementById(styleId);
    const shouldBlockNative = Boolean(settings.enabled && settings.enableTouchPull);

    if (shouldBlockNative && !existing) {
      const style = doc.createElement('style');
      style.id = styleId;
      style.textContent = 'html, body { overscroll-behavior-y: contain !important; }';
      const parent = doc.head || doc.documentElement;
      if (parent && typeof parent.appendChild === 'function') {
        parent.appendChild(style);
      }
    } else if (!shouldBlockNative && existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  function renderUI() {
    if (!isActivated) return;
    syncOverscrollOverride();
    if (!ui.mounted) return;
    // Self-heal if SPA re-hydration detached our Shadow DOM host from document.body
    const doc = pageWindow.document;
    if (ui.host && ui.host.isConnected === false && doc && doc.body) {
      doc.body.appendChild(ui.host);
    }
    const pending = getTotalPendingCount();

    ui.bar.style.display = settings.showFloatingBar ? 'inline-flex' : 'none';
    ui.bar.dataset.enabled = settings.enabled ? 'true' : 'false';
    ui.bar.dataset.side = ui.barSide;
    if (ui.toast) ui.toast.dataset.side = ui.barSide;
    if (ui.panel) ui.panel.dataset.side = ui.barSide;

    const statusLabel = settings.enabled ? t.paused : t.live;
    const showBadge = settings.enabled && settings.showPendingCount && pending > 0;
    const badgeText = pending > 99 ? '+99+' : t.pendingCount(pending);

    if (ui.statusIcon) ui.statusIcon.textContent = settings.enabled ? '⏸' : '▶';
    if (ui.statusText) ui.statusText.textContent = statusLabel;
    if (ui.countBadge) {
      ui.countBadge.textContent = showBadge ? badgeText : '';
      ui.countBadge.hidden = !showBadge;
    }
    ui.statusBtn.setAttribute('aria-pressed', settings.enabled ? 'true' : 'false');
    ui.statusBtn.setAttribute(
      'aria-label',
      showBadge ? `${statusLabel} (${pending})` : statusLabel
    );

    ui.refreshBtn.textContent = `↻ ${t.reloadNow}`;
    ui.refreshBtn.title = t.dragHint;

    if (ui.panel) {
      syncSettingsForm();
    }
  }

  function syncSettingsForm() {
    if (!ui.shadow) return;
    const setChecked = (id, val) => {
      const el = ui.shadow.getElementById(id);
      if (el) el.checked = Boolean(val);
    };
    const setValue = (id, val) => {
      const el = ui.shadow.getElementById(id);
      if (el) el.value = String(val);
    };

    setChecked('mmr-enabled', settings.enabled);
    setValue('mmr-mode', settings.refreshMode);
    setChecked('mmr-pause-reactions', settings.pauseNoteUpdated);
    setChecked('mmr-show-count', settings.showPendingCount);
    setChecked('mmr-show-bar', settings.showFloatingBar);
    setChecked('mmr-dodge-hover', settings.dodgeOnHover);
    setChecked('mmr-fade-transition', settings.fadeTransition);
    setChecked('mmr-touch-pull', settings.enableTouchPull);
    setChecked('mmr-wheel-reload', settings.enableWheelReload);
    setValue('mmr-sensitivity', settings.sensitivity);
  }

  function toggleSettingsPanel(force) {
    if (!ui.mounted || !ui.panel) return;
    ui.settingsOpen = typeof force === 'boolean' ? force : !ui.settingsOpen;
    ui.panel.dataset.open = ui.settingsOpen ? 'true' : 'false';
    ui.settingsBtn.setAttribute('aria-expanded', ui.settingsOpen ? 'true' : 'false');
    if (ui.settingsOpen) {
      syncSettingsForm();
    }
  }

  function mountUI() {
    const doc = pageWindow.document;
    if (!doc || !doc.body || ui.mounted) return;

    const host = doc.createElement('div');
    host.id = 'misskey-manual-reload-root';
    host.style.cssText = 'all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483640;';
    doc.body.appendChild(host);
    ui.host = host;

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host {
          --mmr-bg: var(--MI_THEME-panel, var(--panel, rgba(28, 30, 36, 0.92)));
          --mmr-fg: var(--MI_THEME-fg, var(--fg, #e9edf2));
          --mmr-accent: var(--MI_THEME-accent, var(--accent, #86b300));
          --mmr-border: var(--MI_THEME-divider, var(--divider, rgba(140, 150, 165, 0.28)));
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Hiragino Sans", "Noto Sans JP", sans-serif;
          font-size: 13px;
          line-height: 1.4;
          color: var(--mmr-fg);
        }
        * { box-sizing: border-box; }
        .mmr-sr {
          position: absolute;
          width: 1px;
          height: 1px;
          overflow: hidden;
          clip: rect(0, 0, 0, 0);
          white-space: nowrap;
        }
        .mmr-pull-banner {
          position: fixed;
          top: 10px;
          left: 50%;
          transform: translateX(-50%) translateY(-16px);
          opacity: 0;
          pointer-events: none;
          background: var(--mmr-bg);
          color: var(--mmr-fg);
          border: 1px solid var(--mmr-border);
          border-radius: 999px;
          padding: 8px 16px 10px;
          min-width: 200px;
          text-align: center;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.22);
          backdrop-filter: blur(8px);
          transition: opacity 0.14s ease, transform 0.14s ease;
          z-index: 2147483645;
        }
        .mmr-pull-banner[data-visible="true"] {
          opacity: 1;
          transform: translateX(-50%) translateY(0);
        }
        .mmr-pull-banner[data-ready="true"] {
          border-color: var(--mmr-accent);
        }
        .mmr-pull-text {
          font-weight: 600;
          font-size: 13px;
          margin-bottom: 5px;
        }
        .mmr-pull-track {
          height: 4px;
          width: 100%;
          background: var(--mmr-border);
          border-radius: 999px;
          overflow: hidden;
        }
        .mmr-pull-fill {
          height: 100%;
          width: 100%;
          background: var(--mmr-accent);
          transform-origin: left center;
          transform: scaleX(0);
        }
        .mmr-bar {
          position: fixed;
          bottom: max(14px, env(safe-area-inset-bottom, 14px));
          right: 14px;
          left: auto;
          display: inline-flex;
          align-items: center;
          flex-wrap: nowrap;
          width: max-content;
          max-width: calc(100vw - 24px);
          gap: 4px;
          padding: 4px;
          background: var(--mmr-bg);
          color: var(--mmr-fg);
          border: 1px solid var(--mmr-border);
          border-radius: 999px;
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2);
          backdrop-filter: blur(8px);
          user-select: none;
          -webkit-user-select: none;
          touch-action: none;
          pointer-events: auto;
          z-index: 2147483642;
        }
        .mmr-bar[data-side="left"] {
          left: 14px;
          right: auto;
        }
        .mmr-bar[data-enabled="true"] {
          border-color: var(--mmr-accent);
        }
        .mmr-btn {
          appearance: none;
          border: none;
          background: transparent;
          color: var(--mmr-fg);
          font: inherit;
          font-weight: 600;
          line-height: 1.2;
          padding: 7px 11px;
          min-height: 36px;
          flex: 0 0 auto;
          min-width: 0;
          border-radius: 999px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          white-space: nowrap;
        }
        .mmr-count {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-variant-numeric: tabular-nums;
          font-size: 11px;
          line-height: 1;
          padding: 2px 6px;
          border-radius: 999px;
          background: rgba(134, 179, 0, 0.22);
          color: var(--mmr-fg);
        }
        .mmr-count[hidden] {
          display: none !important;
        }
        .mmr-btn:hover {
          background: rgba(128, 128, 128, 0.16);
        }
        .mmr-btn:focus-visible {
          outline: 2px solid var(--mmr-accent);
          outline-offset: 1px;
        }
        .mmr-btn-refresh {
          background: rgba(134, 179, 0, 0.16);
          cursor: grab;
        }
        .mmr-btn-refresh:active {
          cursor: grabbing;
        }
        .mmr-toast {
          position: fixed;
          bottom: calc(max(14px, env(safe-area-inset-bottom, 14px)) + 54px);
          right: 14px;
          left: auto;
          background: var(--mmr-bg);
          color: var(--mmr-fg);
          border: 1px solid var(--mmr-border);
          border-radius: 10px;
          padding: 8px 14px;
          font-size: 13px;
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2);
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.15s ease;
          z-index: 2147483644;
        }
        .mmr-toast[data-side="left"] {
          left: 14px;
          right: auto;
        }
        .mmr-toast[data-visible="true"] {
          opacity: 1;
        }
        .mmr-panel {
          position: fixed;
          bottom: calc(max(14px, env(safe-area-inset-bottom, 14px)) + 54px);
          right: 14px;
          left: auto;
          width: min(320px, calc(100vw - 28px));
          max-height: 75vh;
          overflow-y: auto;
          background: var(--mmr-bg);
          color: var(--mmr-fg);
          border: 1px solid var(--mmr-border);
          border-radius: 14px;
          padding: 14px 16px;
          box-shadow: 0 8px 28px rgba(0, 0, 0, 0.3);
          backdrop-filter: blur(10px);
          display: none;
          pointer-events: auto;
          z-index: 2147483646;
        }
        .mmr-panel[data-side="left"] {
          left: 14px;
          right: auto;
        }
        .mmr-panel[data-open="true"] {
          display: block;
        }
        .mmr-panel-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 10px;
          padding-bottom: 8px;
          border-bottom: 1px solid var(--mmr-border);
          font-weight: 700;
          font-size: 14px;
        }
        .mmr-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 7px 0;
        }
        .mmr-row label {
          flex: 1;
          cursor: pointer;
        }
        .mmr-row input[type="checkbox"] {
          width: 18px;
          height: 18px;
          accent-color: var(--mmr-accent);
          cursor: pointer;
        }
        .mmr-row-col {
          display: flex;
          flex-direction: column;
          gap: 5px;
          padding: 7px 0;
        }
        .mmr-row-col select {
          width: 100%;
          padding: 7px 9px;
          border-radius: 8px;
          border: 1px solid var(--mmr-border);
          background: var(--mmr-bg);
          color: var(--mmr-fg);
          font: inherit;
        }
        .mmr-actions {
          margin-top: 10px;
          padding-top: 10px;
          border-top: 1px solid var(--mmr-border);
          display: flex;
          justify-content: space-between;
          gap: 8px;
        }
        .mmr-action-btn {
          flex: 1;
          padding: 8px 10px;
          border-radius: 8px;
          border: 1px solid var(--mmr-border);
          background: transparent;
          color: var(--mmr-fg);
          font: inherit;
          font-weight: 600;
          cursor: pointer;
        }
        .mmr-action-btn:hover {
          background: rgba(128, 128, 128, 0.16);
        }
        @media (max-width: 640px) {
          .mmr-bar {
            bottom: calc(72px + env(safe-area-inset-bottom, 0px));
            right: 12px;
            gap: 2px;
            padding: 3px;
          }
          .mmr-bar[data-side="left"] {
            left: 12px;
            right: auto;
          }
          .mmr-btn {
            font-size: 12px;
            padding: 6px 9px;
            min-height: 34px;
            gap: 4px;
          }
          .mmr-toast,
          .mmr-panel {
            bottom: calc(122px + env(safe-area-inset-bottom, 0px));
            right: 12px;
          }
          .mmr-toast[data-side="left"],
          .mmr-panel[data-side="left"] {
            left: 12px;
            right: auto;
          }
        }
        @media (max-width: 480px) {
          .mmr-status-text {
            display: none;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .mmr-pull-banner, .mmr-toast {
            transition: none;
          }
        }
      </style>

      <div class="mmr-sr" aria-live="polite" id="mmr-live"></div>

      <div class="mmr-pull-banner" id="mmr-pull-banner" data-visible="false" data-ready="false" aria-hidden="true">
        <div class="mmr-pull-text" id="mmr-pull-text"></div>
        <div class="mmr-pull-track"><div class="mmr-pull-fill" id="mmr-pull-fill"></div></div>
      </div>

      <div class="mmr-toast" id="mmr-toast" data-visible="false" role="status"></div>

      <div class="mmr-bar" id="mmr-bar" data-enabled="true" data-side="right" role="region" aria-label="Misskey Manual Reload">
        <button type="button" class="mmr-btn" id="mmr-status-btn">
          <span class="mmr-status-icon" id="mmr-status-icon" aria-hidden="true">⏸</span>
          <span class="mmr-status-text" id="mmr-status-text"></span>
          <span class="mmr-count" id="mmr-count" hidden></span>
        </button>
        <button type="button" class="mmr-btn mmr-btn-refresh" id="mmr-refresh-btn"></button>
        <button type="button" class="mmr-btn" id="mmr-settings-btn" aria-expanded="false" aria-label="${t.settings}">⚙</button>
      </div>

      <div class="mmr-panel" id="mmr-panel" data-open="false" role="dialog" aria-label="${t.settings}">
        <div class="mmr-panel-head">
          <span>Misskey Manual Reload</span>
          <button type="button" class="mmr-btn" id="mmr-close-btn" aria-label="${t.close}">✕</button>
        </div>
        <div class="mmr-row">
          <label for="mmr-enabled">${t.settingEnabled}</label>
          <input type="checkbox" id="mmr-enabled" />
        </div>
        <div class="mmr-row-col">
          <label for="mmr-mode">${t.settingMode}</label>
          <select id="mmr-mode">
            <option value="smart">${t.modeSmart}</option>
            <option value="reload">${t.modeReload}</option>
          </select>
        </div>
        <div class="mmr-row">
          <label for="mmr-pause-reactions">${t.settingPauseReactions}</label>
          <input type="checkbox" id="mmr-pause-reactions" />
        </div>
        <div class="mmr-row">
          <label for="mmr-show-count">${t.settingShowCount}</label>
          <input type="checkbox" id="mmr-show-count" />
        </div>
        <div class="mmr-row">
          <label for="mmr-show-bar">${t.settingShowBar}</label>
          <input type="checkbox" id="mmr-show-bar" />
        </div>
        <div class="mmr-row">
          <label for="mmr-dodge-hover">${t.settingDodgeOnHover}</label>
          <input type="checkbox" id="mmr-dodge-hover" />
        </div>
        <div class="mmr-row">
          <label for="mmr-fade-transition">${t.settingFadeTransition}</label>
          <input type="checkbox" id="mmr-fade-transition" />
        </div>
        <div class="mmr-row">
          <label for="mmr-touch-pull">${t.settingTouchPull}</label>
          <input type="checkbox" id="mmr-touch-pull" />
        </div>
        <div class="mmr-row">
          <label for="mmr-wheel-reload">${t.settingWheelReload}</label>
          <input type="checkbox" id="mmr-wheel-reload" />
        </div>
        <div class="mmr-row-col">
          <label for="mmr-sensitivity">${t.settingSensitivity}</label>
          <select id="mmr-sensitivity">
            <option value="low">${t.sensLow}</option>
            <option value="medium">${t.sensMedium}</option>
            <option value="high">${t.sensHigh}</option>
          </select>
        </div>
        <div class="mmr-actions">
          <button type="button" class="mmr-action-btn" id="mmr-full-reload-btn">${t.fullReloadBtn}</button>
        </div>
      </div>
    `;

    ui.shadow = shadow;
    ui.bar = shadow.getElementById('mmr-bar');
    ui.statusBtn = shadow.getElementById('mmr-status-btn');
    ui.statusIcon = shadow.getElementById('mmr-status-icon');
    ui.statusText = shadow.getElementById('mmr-status-text');
    ui.countBadge = shadow.getElementById('mmr-count');
    ui.refreshBtn = shadow.getElementById('mmr-refresh-btn');
    ui.settingsBtn = shadow.getElementById('mmr-settings-btn');
    ui.panel = shadow.getElementById('mmr-panel');
    ui.pullBanner = shadow.getElementById('mmr-pull-banner');
    ui.pullText = shadow.getElementById('mmr-pull-text');
    ui.pullFill = shadow.getElementById('mmr-pull-fill');
    ui.toast = shadow.getElementById('mmr-toast');
    ui.liveRegion = shadow.getElementById('mmr-live');
    ui.mounted = true;

    ui.bar.addEventListener('pointerenter', handleBarHover);

    ui.statusBtn.addEventListener('click', () => {
      updateSettings({ enabled: !settings.enabled });
    });

    // Click or drag downward on the refresh button to trigger refresh
    let btnDragStartY = null;
    let btnDragged = false;
    ui.refreshBtn.addEventListener('pointerdown', (e) => {
      btnDragStartY = e.clientY;
      btnDragged = false;
      if (ui.refreshBtn.setPointerCapture && e.pointerId != null) {
        try { ui.refreshBtn.setPointerCapture(e.pointerId); } catch {}
      }
    });
    ui.refreshBtn.addEventListener('pointermove', (e) => {
      if (btnDragStartY === null) return;
      const dy = e.clientY - btnDragStartY;
      if (dy > 10) {
        btnDragged = true;
        const progress = Math.min(1, dy / 48);
        setPullIndicator(true, progress, progress >= 1 ? t.releaseToRefresh : t.pullToRefresh);
      }
    });
    const finishBtnDrag = (e) => {
      if (btnDragStartY === null) return;
      const dy = e.clientY - btnDragStartY;
      btnDragStartY = null;
      setPullIndicator(false, 0, '');
      if (btnDragged) {
        if (dy >= 48) {
          triggerRefresh();
        }
      } else {
        triggerRefresh();
      }
    };
    ui.refreshBtn.addEventListener('pointerup', finishBtnDrag);
    ui.refreshBtn.addEventListener('pointercancel', () => {
      btnDragStartY = null;
      setPullIndicator(false, 0, '');
    });

    ui.settingsBtn.addEventListener('click', () => toggleSettingsPanel());
    shadow.getElementById('mmr-close-btn').addEventListener('click', () => toggleSettingsPanel(false));
    shadow.getElementById('mmr-full-reload-btn').addEventListener('click', () => {
      toggleSettingsPanel(false);
      triggerRefresh({ forceFullReload: true });
    });

    const bindCheckbox = (id, key) => {
      const el = shadow.getElementById(id);
      if (!el) return;
      el.addEventListener('change', () => updateSettings({ [key]: el.checked }));
    };
    const bindSelect = (id, key) => {
      const el = shadow.getElementById(id);
      if (!el) return;
      el.addEventListener('change', () => updateSettings({ [key]: el.value }));
    };

    bindCheckbox('mmr-enabled', 'enabled');
    bindSelect('mmr-mode', 'refreshMode');
    bindCheckbox('mmr-pause-reactions', 'pauseNoteUpdated');
    bindCheckbox('mmr-show-count', 'showPendingCount');
    bindCheckbox('mmr-show-bar', 'showFloatingBar');
    bindCheckbox('mmr-dodge-hover', 'dodgeOnHover');
    bindCheckbox('mmr-fade-transition', 'fadeTransition');
    bindCheckbox('mmr-touch-pull', 'enableTouchPull');
    bindCheckbox('mmr-wheel-reload', 'enableWheelReload');
    bindSelect('mmr-sensitivity', 'sensitivity');

    renderUI();
  }

  // =========================================================================
  // 4. Gesture Listeners (Touch Pull / Wheel Overscroll / Keyboard)
  // =========================================================================

  function isIgnoredTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(
      target.closest(
        'input, textarea, select, [contenteditable="true"], [role="dialog"], #misskey-manual-reload-root'
      )
    );
  }

  function findScrollContainer(target) {
    const doc = pageWindow.document;
    let el = target && target.nodeType === 1 ? target : null;
    while (el && el !== doc.body && el !== doc.documentElement) {
      try {
        const style = pageWindow.getComputedStyle(el);
        const overflowY = style && style.overflowY;
        if (
          (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
          el.scrollHeight > el.clientHeight + 2
        ) {
          return el;
        }
      } catch {
        break;
      }
      el = el.parentElement;
    }
    return (doc && (doc.scrollingElement || doc.documentElement)) || null;
  }

  function isAtTop(scrollEl) {
    const elTop = scrollEl && typeof scrollEl.scrollTop === 'number' ? scrollEl.scrollTop : 0;
    const winTop = typeof pageWindow.scrollY === 'number' ? pageWindow.scrollY : 0;
    return elTop <= 2 && winTop <= 2;
  }

  function getPullLabel(progress, isWheel) {
    if (progress >= 1) return t.releaseToRefresh;
    const base = isWheel ? t.scrollToRefresh : t.pullToRefresh;
    const pending = getTotalPendingCount();
    if (settings.showPendingCount && pending > 0) {
      return `${base}${t.pendingDetail(pending)}`;
    }
    return base;
  }

  function installGestures() {
    if (!pageWindow.addEventListener) return;

    // --- Touch Pull-to-Refresh (iOS Safari & Android Firefox) ---
    // Runs in capture phase and stops propagation once a downward pull at top is confirmed,
    // overriding Misskey's built-in pull-to-refresh so the two never interfere.
    let touchActive = false;
    let pullIntercepted = false;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchPullDist = 0;
    let touchScrollEl = null;
    let pullSafetyTimer = null;

    // --- Wheel / Trackpad Overscroll at Top (Desktop Scroll-to-Refresh) ---
    let wheelAccum = 0;
    let wheelResetTimer = null;
    let wheelCooldownUntil = 0;

    function clearPullSafetyTimer() {
      if (pullSafetyTimer) {
        pageWindow.clearTimeout(pullSafetyTimer);
        pullSafetyTimer = null;
      }
    }

    function resetGestureState() {
      touchActive = false;
      pullIntercepted = false;
      touchPullDist = 0;
      touchScrollEl = null;
      clearPullSafetyTimer();
      wheelAccum = 0;
      if (wheelResetTimer) {
        pageWindow.clearTimeout(wheelResetTimer);
        wheelResetTimer = null;
      }
      setPullIndicator(false, 0, '');
    }

    pageWindow.addEventListener(
      'touchstart',
      (e) => {
        if (!settings.enableTouchPull) return;
        if (!e.touches || e.touches.length !== 1) {
          resetGestureState();
          return;
        }
        if (isIgnoredTarget(e.target)) {
          resetGestureState();
          return;
        }
        touchScrollEl = findScrollContainer(e.target);
        if (!isAtTop(touchScrollEl)) {
          touchActive = false;
          pullIntercepted = false;
          return;
        }
        touchActive = true;
        pullIntercepted = false;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchPullDist = 0;
      },
      { passive: true, capture: true }
    );

    pageWindow.addEventListener(
      'touchmove',
      (e) => {
        if (!touchActive || !settings.enableTouchPull) return;
        if (!e.touches || e.touches.length !== 1) {
          resetGestureState();
          return;
        }
        const dx = e.touches[0].clientX - touchStartX;
        const dy = e.touches[0].clientY - touchStartY;

        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) * 0.85 || !isAtTop(touchScrollEl)) {
          resetGestureState();
          return;
        }

        if (dy > 8) {
          pullIntercepted = true;
          touchPullDist = dy;
          clearPullSafetyTimer();
          pullSafetyTimer = pageWindow.setTimeout(resetGestureState, 6000);

          const { touchPx } = getThresholds();
          const progress = Math.min(1, dy / touchPx);
          setPullIndicator(true, progress, getPullLabel(progress, false));

          // Override both browser native pull-to-refresh and Misskey's built-in pull-to-refresh
          if (e.cancelable && typeof e.preventDefault === 'function') {
            e.preventDefault();
          }
          if (typeof e.stopImmediatePropagation === 'function') {
            e.stopImmediatePropagation();
          }
          if (typeof e.stopPropagation === 'function') {
            e.stopPropagation();
          }
        }
      },
      { passive: false, capture: true }
    );

    const endTouch = (e) => {
      if (!touchActive) return;
      const dist = touchPullDist;
      const wasIntercepted = pullIntercepted;
      resetGestureState();

      if (wasIntercepted) {
        if (e && typeof e.stopImmediatePropagation === 'function') {
          e.stopImmediatePropagation();
        }
        if (e && typeof e.stopPropagation === 'function') {
          e.stopPropagation();
        }
      }

      const { touchPx } = getThresholds();
      if (dist >= touchPx) {
        triggerRefresh();
      }
    };

    pageWindow.addEventListener('touchend', endTouch, { passive: false, capture: true });
    pageWindow.addEventListener(
      'touchcancel',
      (e) => {
        if (pullIntercepted && e) {
          if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
          if (typeof e.stopPropagation === 'function') e.stopPropagation();
        }
        resetGestureState();
      },
      { passive: true, capture: true }
    );

    // Block Misskey's pointer-based pull-to-refresh handlers while our touch pull is active
    pageWindow.addEventListener(
      'pointermove',
      (e) => {
        if (pullIntercepted) {
          if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
          if (typeof e.stopPropagation === 'function') e.stopPropagation();
        }
      },
      { passive: true, capture: true }
    );
    pageWindow.addEventListener(
      'pointerup',
      (e) => {
        if (pullIntercepted) {
          if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
          if (typeof e.stopPropagation === 'function') e.stopPropagation();
        }
      },
      { passive: true, capture: true }
    );

    pageWindow.addEventListener(
      'wheel',
      (e) => {
        if (!settings.enableWheelReload) return;
        if (isIgnoredTarget(e.target)) return;
        const now = Date.now();
        if (now < wheelCooldownUntil) return;

        const scrollEl = findScrollContainer(e.target);
        if (e.deltaY < 0 && isAtTop(scrollEl)) {
          wheelAccum += Math.min(Math.abs(e.deltaY), 80);
          const { wheelPx } = getThresholds();
          const progress = Math.min(1, wheelAccum / wheelPx);
          setPullIndicator(true, progress, getPullLabel(progress, true));

          if (wheelResetTimer) pageWindow.clearTimeout(wheelResetTimer);
          if (wheelAccum >= wheelPx) {
            wheelAccum = 0;
            wheelCooldownUntil = now + 1200;
            setPullIndicator(false, 0, '');
            triggerRefresh();
            return;
          }
          wheelResetTimer = pageWindow.setTimeout(() => {
            wheelAccum = 0;
            setPullIndicator(false, 0, '');
          }, 650);
        } else if (e.deltaY > 0 && wheelAccum > 0) {
          wheelAccum = 0;
          if (wheelResetTimer) pageWindow.clearTimeout(wheelResetTimer);
          setPullIndicator(false, 0, '');
        }
      },
      { passive: true, capture: true }
    );

    // --- Keyboard Shortcut: Alt+R for manual refresh ---
    pageWindow.addEventListener('keydown', (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'r' || e.key === 'R')) {
        if (isIgnoredTarget(e.target)) return;
        e.preventDefault();
        triggerRefresh();
      }
    });

    // --- Tab Switch, Visibility, Cross-Tab Sync & SPA Route Resilience ---
    function onTabInterrupt() {
      resetGestureState();
      cleanupFade();
    }

    function onTabResume() {
      const now = Date.now();
      // Grace period after returning to tab so stray trackpad/wheel/touch events never trigger refresh
      wheelCooldownUntil = Math.max(wheelCooldownUntil, now + 1200);
      refreshCooldownUntil = Math.max(refreshCooldownUntil, now + 1000);
      resetGestureState();
      cleanupFade();
      const wasEnabled = settings.enabled;
      settings = loadSettings();
      pruneClosedSockets();
      if (wasEnabled && !settings.enabled) {
        flushAllBuffers();
      } else {
        notifyStateChanged();
      }
    }

    pageWindow.addEventListener('blur', onTabInterrupt);
    pageWindow.addEventListener('pagehide', onTabInterrupt);
    pageWindow.addEventListener('focus', onTabResume);
    pageWindow.addEventListener('popstate', () => {
      onTabInterrupt();
      lastEmptyRefreshAt = 0;
    });

    if (pageWindow.document && typeof pageWindow.document.addEventListener === 'function') {
      // Capture phase so we suppress Misskey's MkStreamingNotesTimeline visibilitychange
      // auto-release/reload when switching browser tabs while manual mode is enabled.
      pageWindow.document.addEventListener(
        'visibilitychange',
        (e) => {
          const isHidden = pageWindow.document.visibilityState === 'hidden';
          if (isHidden) {
            onTabInterrupt();
          } else {
            onTabResume();
          }
          if (isActivated && settings.enabled && e) {
            if (typeof e.stopImmediatePropagation === 'function') {
              e.stopImmediatePropagation();
            }
            if (typeof e.stopPropagation === 'function') {
              e.stopPropagation();
            }
          }
        },
        { capture: true }
      );
    }

    // Sync settings immediately when changed in another misskey.io browser tab
    pageWindow.addEventListener('storage', (e) => {
      if (e && e.key && e.key !== STORAGE_KEY) return;
      const wasEnabled = settings.enabled;
      settings = loadSettings();
      if (wasEnabled && !settings.enabled) {
        flushAllBuffers();
      } else {
        notifyStateChanged();
      }
    });

    // Reset transient gesture/fade state on SPA route transitions (history.pushState / replaceState)
    if (pageWindow.history) {
      for (const method of ['pushState', 'replaceState']) {
        const orig = pageWindow.history[method];
        if (typeof orig === 'function') {
          try {
            pageWindow.history[method] = function wrappedHistoryMethod(...args) {
              const result = orig.apply(this, args);
              onTabInterrupt();
              lastEmptyRefreshAt = 0;
              return result;
            };
          } catch {
            // Ignore read-only history properties
          }
        }
      }
    }
  }

  // =========================================================================
  // 5. Misskey / Sharkey / Fork Auto-Detection & Lazy Activation
  // =========================================================================

  function detectMisskeyDom() {
    const doc = pageWindow.document;
    if (!doc || typeof doc.querySelector !== 'function') return false;
    try {
      if (doc.querySelector(MISSKEY_APP_ROOT_SELECTOR)) {
        return true;
      }
      const appMeta = doc.querySelector('meta[name="application-name"], meta[name="generator"]');
      if (appMeta && typeof appMeta.getAttribute === 'function') {
        const content = appMeta.getAttribute('content') || '';
        if (MISSKEY_META_PATTERN.test(content)) {
          return true;
        }
      }
    } catch {
      return false;
    }
    return false;
  }

  function activateForMisskey() {
    if (isActivated) return;
    isActivated = true;
    if (!gesturesInstalled) {
      gesturesInstalled = true;
      installGestures();
    }
    const doc = pageWindow.document;
    if (doc) {
      if (doc.readyState === 'loading' && typeof doc.addEventListener === 'function') {
        doc.addEventListener('DOMContentLoaded', mountUI, { once: true });
      } else {
        mountUI();
      }
    }
    notifyStateChanged();
  }

  // =========================================================================
  // 6. Extension Popup Bridge (postMessage) & Public API
  // =========================================================================

  function getSnapshot() {
    return {
      active: isActivated,
      settings: Object.assign({}, settings),
      pendingCount: getTotalPendingCount(),
      connectedSockets: activeSockets.size,
      overflowed: hasAnyOverflow(),
      barSide: ui.barSide,
    };
  }

  function notifyStateChanged() {
    renderUI();
    try {
      if (typeof pageWindow.postMessage === 'function') {
        pageWindow.postMessage(
          {
            source: BRIDGE_SOURCE_FROM_PAGE,
            payload: getSnapshot(),
          },
          '*'
        );
      }
    } catch {
      // Ignore bridge postMessage issues
    }
  }

  if (pageWindow.addEventListener) {
    pageWindow.addEventListener('message', (event) => {
      if (event.source !== pageWindow) return;
      const data = event.data;
      if (!data || data.source !== BRIDGE_SOURCE_TO_PAGE || !data.payload) return;
      const detail = data.payload;
      if (detail.type === 'getState') {
        if (!isActivated && detectMisskeyDom()) {
          activateForMisskey();
        } else {
          notifyStateChanged();
        }
      } else if (detail.type === 'updateSettings' && detail.settings) {
        updateSettings(detail.settings);
      } else if (detail.type === 'refresh') {
        triggerRefresh({ forceFullReload: Boolean(detail.forceFullReload) });
      }
    });
  }

  // Expose debug / test API on window
  pageWindow.__misskeyManualReload = {
    getState: getSnapshot,
    updateSettings,
    triggerRefresh,
    flushAllBuffers,
    handleBarHover,
    activateForMisskey,
    detectMisskeyDom,
    TIMELINE_CHANNELS,
  };

  // Check DOM markers lazily so non-Misskey websites stay completely untouched
  if (pageWindow.document) {
    const checkDomAndActivate = () => {
      if (detectMisskeyDom()) {
        activateForMisskey();
      }
    };
    if (pageWindow.document.readyState === 'loading' && typeof pageWindow.document.addEventListener === 'function') {
      pageWindow.document.addEventListener('DOMContentLoaded', checkDomAndActivate, { once: true });
    } else {
      checkDomAndActivate();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
