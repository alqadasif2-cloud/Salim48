/**
 * Salim Channel Message Views Engine (Telegram-style Eye Counter)
 * - Tracks unique views per channel message with IntersectionObserver + batched API sync
 * - Persists seen keys locally to avoid redundant network/Firestore writes
 * - Renders a clean Telegram-style eye icon + view count at the trailing corner of channel messages
 */
(function () {
  'use strict';

  var SEEN_STORAGE_KEY = 'sami_seen_ch_msgs_v1';
  var GUEST_KEY_STORAGE = 'sami_guest_viewer_key_v1';
  var MAX_STORED_SEEN = 1500;
  var BATCH_DELAY_MS = 450;
  var MAX_BATCH_SIZE = 25;

  var viewsCache = new Map(); // messageId -> { viewCount: number, viewedBy: string[] }
  var listeners = new Set();
  var pendingByChannel = new Map(); // channelId -> Set<messageId>
  var flushTimers = new Map(); // channelId -> timeoutId
  var inFlightIds = new Set(); // `${channelId}::${messageId}`
  var seenKeysSet = loadSeenKeys();

  function loadSeenKeys() {
    var set = new Set();
    try {
      if (typeof localStorage !== 'undefined') {
        var raw = localStorage.getItem(SEEN_STORAGE_KEY);
        if (raw) {
          var arr = JSON.parse(raw);
          if (Array.isArray(arr)) {
            for (var i = 0; i < arr.length; i++) {
              if (typeof arr[i] === 'string' && arr[i]) set.add(arr[i]);
            }
          }
        }
      }
    } catch (_) {}
    return set;
  }

  function saveSeenKeys() {
    try {
      if (typeof localStorage !== 'undefined') {
        var arr = Array.from(seenKeysSet);
        if (arr.length > MAX_STORED_SEEN) {
          arr = arr.slice(arr.length - MAX_STORED_SEEN);
          seenKeysSet = new Set(arr);
        }
        localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(arr));
      }
    } catch (_) {}
  }

  function getSessionRaw() {
    try {
      if (typeof localStorage === 'undefined') return null;
      var raw =
        localStorage.getItem('sami_auth_user_session') ||
        localStorage.getItem('sami_active_session');
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function getGuestViewerKey() {
    try {
      if (typeof localStorage !== 'undefined') {
        var existing = localStorage.getItem(GUEST_KEY_STORAGE);
        if (existing && /^g_[a-zA-Z0-9_-]{4,48}$/.test(existing)) {
          return existing;
        }
        var created =
          'g_' +
          Date.now().toString(36) +
          '_' +
          Math.random().toString(36).slice(2, 10);
        localStorage.setItem(GUEST_KEY_STORAGE, created);
        return created;
      }
    } catch (_) {}
    return 'g_web_anon';
  }

  function getViewerKey(currentUser) {
    var u = currentUser && currentUser.id ? currentUser : getSessionRaw();
    if (u && u.id) {
      var uid = Number(u.id);
      if (uid > 0 && uid < 9000000 && !u.isGuest) {
        return 'u_' + uid;
      }
    }
    return getGuestViewerKey();
  }

  function isAndroidLocalAssetOrigin() {
    try {
      if (typeof window === 'undefined' || !window.location) return false;
      var host = String(window.location.hostname || '').toLowerCase();
      var proto = String(window.location.protocol || '').toLowerCase();
      return (
        host === 'appassets.androidplatform.net' ||
        host === 'appassets.local' ||
        proto === 'file:'
      );
    } catch (_) {
      return false;
    }
  }

  function sanitizeBaseUrl(raw) {
    var clean = String(raw || '').trim().replace(/\/+$/, '');
    if (!clean || !/^https?:\/\//i.test(clean)) return '';
    if (
      clean.indexOf('wrwn7qrad4n') !== -1 ||
      clean.indexOf('rpvmvaahv4u3nbrp2mr4yz') !== -1
    ) {
      return '';
    }
    return clean;
  }

  function getApiUrl(path) {
    try {
      if (!path) return path;
      if (/^https?:\/\//i.test(path)) return path;
      if (typeof window !== 'undefined' && typeof window.__samiApiUrl === 'function') {
        return window.__samiApiUrl(path);
      }
      if (typeof window !== 'undefined' && typeof window._samiApiUrl === 'function') {
        return window._samiApiUrl(path);
      }
      var isApk = isAndroidLocalAssetOrigin();
      var base = '';
      if (
        typeof window !== 'undefined' &&
        typeof window.getSamiServerBaseUrl === 'function'
      ) {
        base = sanitizeBaseUrl(window.getSamiServerBaseUrl());
      }
      if (!base && isApk && typeof localStorage !== 'undefined') {
        base = sanitizeBaseUrl(localStorage.getItem('sami_push_server_url') || '');
      }
      if (
        !base &&
        isApk &&
        typeof window !== 'undefined' &&
        window.SamiBridge &&
        typeof window.SamiBridge.getRemoteServerUrl === 'function'
      ) {
        base = sanitizeBaseUrl(window.SamiBridge.getRemoteServerUrl() || '');
      }
      if (!base && isApk && typeof localStorage !== 'undefined') {
        base = sanitizeBaseUrl(localStorage.getItem('sami_push_server_base_url') || '');
      }
      if (!base && isApk && typeof window !== 'undefined' && window.DEFAULT_SAMI_SERVER_URL) {
        base = sanitizeBaseUrl(window.DEFAULT_SAMI_SERVER_URL);
      }
      if (!base && isApk) {
        base = 'https://ais-pre-oidvpecjr6xxwt5d6dhbyl-877998647748.europe-west2.run.app';
      }
      if (base) {
        return base + path;
      }
    } catch (_) {}
    return path;
  }

  function parseJsonSafe(resp) {
    return resp
      .text()
      .then(function (txt) {
        var parsed = null;
        if (txt) {
          try {
            parsed = JSON.parse(txt);
          } catch (_) {
            parsed = null;
          }
        }
        return { ok: resp.ok, status: resp.status, data: parsed };
      })
      .catch(function () {
        return { ok: resp.ok, status: resp.status, data: null };
      });
  }

  function getAuthToken(explicitUser) {
    try {
      var sessionUser = getSessionRaw();
      if (
        explicitUser &&
        explicitUser.token &&
        (!sessionUser ||
          !sessionUser.token ||
          Number(explicitUser.id) === Number(sessionUser.id))
      ) {
        if (!sessionUser || !sessionUser.token) return String(explicitUser.token);
        return String(sessionUser.token || explicitUser.token);
      }
      if (sessionUser && sessionUser.token) return String(sessionUser.token);
      if (explicitUser && explicitUser.token) return String(explicitUser.token);
      if (typeof localStorage !== 'undefined') {
        var tok = localStorage.getItem('sami_jwt_token');
        if (tok) return String(tok);
      }
    } catch (_) {}
    return '';
  }

  function getAuthHeaders(explicitUser) {
    var headers = { 'Content-Type': 'application/json' };
    try {
      var sessionUser = getSessionRaw();
      var u = (sessionUser && sessionUser.id ? sessionUser : null) || explicitUser;
      if (u && u.id) {
        headers['x-sami-session'] = encodeURIComponent(
          JSON.stringify({
            id: u.id,
            username: u.username || '',
            displayName: u.displayName || '',
            role: u.role || 'user',
            isGuest: Boolean(u.isGuest),
          })
        );
      }
      var token = getAuthToken(explicitUser);
      if (token) {
        headers.Authorization = 'Bearer ' + token;
      }
    } catch (_) {}
    return headers;
  }

  function formatApiErrorAr(res, fallbackMsg) {
    var serverErr =
      res && res.data && typeof res.data.error === 'string' && res.data.error.trim()
        ? res.data.error.trim()
        : '';
    if (res && res.status === 401) {
      return (
        serverErr ||
        'انتهت صلاحية الجلسة أو يلزم تسجيل الدخول مجدداً لعرض إعدادات المشاهدات ورسائل القنوات.'
      );
    }
    if (res && res.status === 403) {
      return serverErr || 'هذا الحساب غير مصرح له بإدارة المشاهدات.';
    }
    if (res && res.status === 404) {
      return serverErr || 'تعذر الوصول إلى نقطة خدمة المشاهدات على الخادم (404).';
    }
    if (serverErr) return serverErr;
    return fallbackMsg || 'تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى.';
  }

  function notifyListeners() {
    listeners.forEach(function (fn) {
      try {
        fn();
      } catch (_) {}
    });
  }

  function mergeIntoCache(messageId, serverCount, serverViewedBy, adminViewsUpdatedAt) {
    if (!messageId) return { viewCount: 0, viewedBy: [], adminViewsUpdatedAt: 0 };
    var prev = viewsCache.get(messageId) || { viewCount: 0, viewedBy: [], adminViewsUpdatedAt: 0 };
    var mergedSet = new Set(prev.viewedBy || []);
    if (Array.isArray(serverViewedBy)) {
      for (var i = 0; i < serverViewedBy.length; i++) {
        if (serverViewedBy[i]) mergedSet.add(String(serverViewedBy[i]));
      }
    }
    var nextViewed = Array.from(mergedSet);
    var prevAdminAt = Number(prev.adminViewsUpdatedAt || 0);
    var nextAdminAt = Number(adminViewsUpdatedAt || 0);
    var nextCount =
      nextAdminAt > prevAdminAt
        ? Math.max(1, Number(serverCount || 1))
        : prevAdminAt > nextAdminAt
          ? Math.max(1, Number(prev.viewCount || 1))
          : Math.max(
              Number(prev.viewCount || 0),
              Number(serverCount || 0),
              nextViewed.length
            );
    var entry = {
      viewCount: nextCount,
      viewedBy: nextViewed,
      adminViewsUpdatedAt: Math.max(prevAdminAt, nextAdminAt),
    };
    viewsCache.set(messageId, entry);
    return entry;
  }

  function getDisplayViewCount(msg, viewerKey) {
    if (!msg || !msg.id) return 1;
    var cached = viewsCache.get(msg.id);
    var msgViewed = Array.isArray(msg.viewedBy) ? msg.viewedBy : [];
    var cachedViewed = cached && Array.isArray(cached.viewedBy) ? cached.viewedBy : [];
    var msgAdminAt = Number(msg.adminViewsUpdatedAt || 0);
    var cachedAdminAt = cached ? Number(cached.adminViewsUpdatedAt || 0) : 0;
    var baseCount =
      msgAdminAt > cachedAdminAt
        ? Math.max(1, Number(msg.viewCount || 1))
        : cachedAdminAt > msgAdminAt
          ? Math.max(1, Number(cached.viewCount || 1))
          : Math.max(
              Number(msg.viewCount || 0),
              msgViewed.length,
              cached ? Number(cached.viewCount || 0) : 0,
              cachedViewed.length
            );
    var seenKey = viewerKey + ':' + msg.channelId + ':' + msg.id;
    var viewerAlreadyCounted =
      (viewerKey && msgViewed.indexOf(viewerKey) !== -1) ||
      (viewerKey && cachedViewed.indexOf(viewerKey) !== -1);
    if (!viewerAlreadyCounted && seenKeysSet.has(seenKey) && baseCount === 0) {
      return 1;
    }
    return Math.max(1, baseCount);
  }

  function flushChannelBatch(channelId, currentUser) {
    var timer = flushTimers.get(channelId);
    if (timer) {
      clearTimeout(timer);
      flushTimers.delete(channelId);
    }
    var set = pendingByChannel.get(channelId);
    if (!set || set.size === 0) return;

    var allIds = Array.from(set);
    pendingByChannel.delete(channelId);

    var viewerKey = getViewerKey(currentUser);
    var batch = allIds.slice(0, MAX_BATCH_SIZE);
    var remainder = allIds.slice(MAX_BATCH_SIZE);
    if (remainder.length > 0) {
      pendingByChannel.set(channelId, new Set(remainder));
      scheduleFlush(channelId, currentUser);
    }

    batch.forEach(function (id) {
      inFlightIds.add(channelId + '::' + id);
    });

    fetch(getApiUrl('/api/channels/' + encodeURIComponent(channelId) + '/messages/views'), {
      method: 'POST',
      headers: getAuthHeaders(currentUser),
      body: JSON.stringify({
        messageIds: batch,
        viewerKey: viewerKey,
      }),
    })
      .then(function (resp) {
        return resp.ok ? resp.json() : null;
      })
      .then(function (data) {
        batch.forEach(function (id) {
          inFlightIds.delete(channelId + '::' + id);
          seenKeysSet.add(viewerKey + ':' + channelId + ':' + id);
        });
        saveSeenKeys();

        if (data && data.views && typeof data.views === 'object') {
          var updatedAny = false;
          Object.keys(data.views).forEach(function (msgId) {
            var info = data.views[msgId];
            if (info && typeof info === 'object') {
              mergeIntoCache(msgId, info.viewCount, info.viewedBy);
              updatedAny = true;
            }
          });
          if (updatedAny) notifyListeners();
        }
      })
      .catch(function () {
        batch.forEach(function (id) {
          inFlightIds.delete(channelId + '::' + id);
        });
      });
  }

  function scheduleFlush(channelId, currentUser) {
    if (flushTimers.has(channelId)) return;
    var tid = setTimeout(function () {
      flushTimers.delete(channelId);
      flushChannelBatch(channelId, currentUser);
    }, BATCH_DELAY_MS);
    flushTimers.set(channelId, tid);
  }

  function queueMessageView(msg, currentUser) {
    if (!msg || !msg.id || !msg.channelId || msg.isDeleted) return;
    if (msg.conversationId || msg.receiverId) return;

    var channelId = String(msg.channelId);
    var msgId = String(msg.id);
    var viewerKey = getViewerKey(currentUser);
    var seenKey = viewerKey + ':' + channelId + ':' + msgId;

    var cached = mergeIntoCache(msgId, msg.viewCount, msg.viewedBy);
    var alreadyInMsg =
      (Array.isArray(msg.viewedBy) && msg.viewedBy.indexOf(viewerKey) !== -1) ||
      (Array.isArray(cached.viewedBy) && cached.viewedBy.indexOf(viewerKey) !== -1);

    if (alreadyInMsg) {
      if (!seenKeysSet.has(seenKey)) {
        seenKeysSet.add(seenKey);
        saveSeenKeys();
      }
      return;
    }

    if (seenKeysSet.has(seenKey)) {
      return;
    }

    if (inFlightIds.has(channelId + '::' + msgId)) {
      return;
    }

    // Optimistic bump for instant Telegram-like feedback
    var nextOptimisticViewed = cached.viewedBy.indexOf(viewerKey) === -1
      ? cached.viewedBy.concat([viewerKey])
      : cached.viewedBy;
    var nextOptimisticCount = Math.max(
      Number(cached.viewCount || 0) + (cached.viewedBy.indexOf(viewerKey) === -1 ? 1 : 0),
      nextOptimisticViewed.length,
      1
    );
    viewsCache.set(msgId, {
      viewCount: nextOptimisticCount,
      viewedBy: nextOptimisticViewed,
    });
    notifyListeners();

    var pending = pendingByChannel.get(channelId);
    if (!pending) {
      pending = new Set();
      pendingByChannel.set(channelId, pending);
    }
    pending.add(msgId);

    if (pending.size >= MAX_BATCH_SIZE) {
      flushChannelBatch(channelId, currentUser);
    } else {
      scheduleFlush(channelId, currentUser);
    }
  }

  function formatViewCount(n) {
    var num = Math.max(1, Math.floor(Number(n) || 1));
    if (num >= 1000000) {
      var m = (num / 1000000).toFixed(1).replace(/\.0$/, '');
      return m + 'M';
    }
    if (num >= 10000) {
      return Math.floor(num / 1000) + 'K';
    }
    if (num >= 1000) {
      var k = (num / 1000).toFixed(1).replace(/\.0$/, '');
      return k + 'K';
    }
    return String(num);
  }

  function canSeeChannelViewCount(explicitUser) {
    var u = (explicitUser && explicitUser.id ? explicitUser : null) || getSessionRaw();
    if (!u || u.isGuest) return false;
    var id = Number(u.id || 0);
    var uname = String(u.username || '').trim().toLowerCase();
    var role = String(u.role || '').trim().toLowerCase();
    if (id >= 9000000) return false;
    if (id === 1) return true;
    if (id === 77 || uname === 'salim00') return true;
    if (id === 76 || uname === 'salim0' || u.isRestrictedAdmin) return false;
    if (role === 'owner' && uname === 'salim') return true;
    return false;
  }

  function SamiChannelMessageViews(props) {
    var msg = props && props.msg;
    var currentUser = props && props.currentUser;

    var R =
      (typeof window !== 'undefined' && (window.__SAMI_REACT || window.React)) ||
      null;
    if (!R || !R.createElement) return null;

    var isEligible = Boolean(
      msg &&
      msg.id &&
      msg.channelId &&
      !msg.isDeleted &&
      !msg.conversationId &&
      !msg.receiverId
    );

    var elRef = R.useRef(null);
    var tickState = R.useState(0);
    var setTick = tickState[1];

    R.useEffect(function () {
      var onUpdate = function () {
        setTick(function (t) {
          return t + 1;
        });
      };
      listeners.add(onUpdate);
      return function () {
        listeners.delete(onUpdate);
      };
    }, []);

    R.useEffect(
      function () {
        if (!isEligible) return;
        mergeIntoCache(msg.id, msg.viewCount, msg.viewedBy, msg.adminViewsUpdatedAt);

        var node = elRef.current;
        if (!node || typeof IntersectionObserver !== 'function') {
          queueMessageView(msg, currentUser);
          return;
        }

        var triggered = false;
        var observer = new IntersectionObserver(
          function (entries) {
            if (triggered) return;
            for (var i = 0; i < entries.length; i++) {
              if (entries[i].isIntersecting) {
                triggered = true;
                observer.disconnect();
                queueMessageView(msg, currentUser);
                break;
              }
            }
          },
          { threshold: 0.1 }
        );
        observer.observe(node);

        return function () {
          observer.disconnect();
        };
      },
      [isEligible, msg && msg.id, msg && msg.channelId, msg && msg.viewCount, msg && msg.adminViewsUpdatedAt, currentUser && currentUser.id]
    );

    R.useEffect(
      function () {
        if (!isEligible) return;
        var scheduledCount = Number(msg && msg.scheduledViewCount || 0);
        var applyAt = Number(msg && msg.scheduledViewApplyAt || 0);
        if (scheduledCount <= 0 || msg.scheduledViewApplied || applyAt <= 0) return;

        var remaining = applyAt - Date.now();
        if (remaining <= 0) {
          mergeIntoCache(msg.id, scheduledCount, msg.viewedBy, applyAt);
          notifyListeners();
          return;
        }
        if (remaining > 20 * 60 * 1000) return;

        var tid = setTimeout(function () {
          mergeIntoCache(msg.id, scheduledCount, msg.viewedBy, applyAt);
          notifyListeners();
        }, remaining + 80);

        return function () {
          clearTimeout(tid);
        };
      },
      [
        isEligible,
        msg && msg.id,
        msg && msg.scheduledViewCount,
        msg && msg.scheduledViewApplyAt,
        msg && msg.scheduledViewApplied,
      ]
    );

    if (!isEligible) return null;

    // Keep tracking views silently for regular users/guests, but display the eye & count ONLY to Owner and salim00
    if (!canSeeChannelViewCount(currentUser)) {
      return R.createElement('span', {
        ref: elRef,
        'aria-hidden': 'true',
        className: 'pointer-events-none select-none',
        style: {
          position: 'absolute',
          width: '1px',
          height: '1px',
          padding: 0,
          margin: '-1px',
          overflow: 'hidden',
          opacity: 0,
        },
      });
    }

    var viewerKey = getViewerKey(currentUser);
    var count = getDisplayViewCount(msg, viewerKey);
    var formatted = formatViewCount(count);
    var isOwnerMsg =
      msg.senderRole === 'owner' || Number(msg.senderId) === 1;

    var badgeClass = isOwnerMsg
      ? 'ms-auto inline-flex items-center gap-1 text-[10.5px] font-bold text-amber-300/85 select-none shrink-0 leading-none'
      : 'ms-auto inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-400/90 select-none shrink-0 leading-none';

    return R.createElement(
      'span',
      {
        ref: elRef,
        dir: 'ltr',
        className: badgeClass,
        title: 'المشاهدات: ' + count.toLocaleString('en-US'),
        'aria-label': 'عدد المشاهدات ' + count,
      },
      R.createElement(
        'svg',
        {
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: '2',
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          className: 'w-3.5 h-3.5 opacity-90 shrink-0',
          'aria-hidden': 'true',
        },
        R.createElement('path', {
          d: 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0',
        }),
        R.createElement('circle', { cx: '12', cy: '12', r: '3' })
      ),
      R.createElement(
        'span',
        {
          className: "font-['JetBrains_Mono',monospace] tabular-nums tracking-tight",
        },
        formatted
      )
    );
  }

  var VIEWS_CONFIG_CACHE_KEY = 'sami_channel_views_config_v1';
  var FIRESTORE_VIEWS_CONFIG_URL =
    'https://firestore.googleapis.com/v1/projects/gen-lang-client-0204359963/databases/ai-studio-salimtradingchal-bcaa5f8f-e98b-4bbc-970c-93cebfd67fe2/documents/counters/channel_views_config';

  function loadCachedViewsConfig() {
    try {
      if (typeof localStorage === 'undefined') return { perChannel: {}, updatedAt: 0 };
      var raw = localStorage.getItem(VIEWS_CONFIG_CACHE_KEY);
      if (!raw) return { perChannel: {}, updatedAt: 0 };
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.perChannel && typeof parsed.perChannel === 'object') {
        return {
          perChannel: parsed.perChannel,
          updatedAt: Number(parsed.updatedAt || 0),
        };
      }
    } catch (_) {}
    return { perChannel: {}, updatedAt: 0 };
  }

  function saveCachedViewsConfig(perChannelMap, updatedAt) {
    try {
      if (typeof localStorage === 'undefined') return;
      if (!perChannelMap || typeof perChannelMap !== 'object') return;
      localStorage.setItem(
        VIEWS_CONFIG_CACHE_KEY,
        JSON.stringify({
          perChannel: perChannelMap,
          updatedAt: Number(updatedAt || Date.now()),
        })
      );
    } catch (_) {}
  }

  function decodeFirestoreValue(val) {
    if (!val || typeof val !== 'object') return undefined;
    if ('booleanValue' in val) return Boolean(val.booleanValue);
    if ('integerValue' in val) return Number(val.integerValue);
    if ('doubleValue' in val) return Number(val.doubleValue);
    if ('stringValue' in val) return String(val.stringValue);
    if ('nullValue' in val) return null;
    if (val.mapValue && val.mapValue.fields) {
      var out = {};
      var keys = Object.keys(val.mapValue.fields);
      for (var i = 0; i < keys.length; i++) {
        out[keys[i]] = decodeFirestoreValue(val.mapValue.fields[keys[i]]);
      }
      return out;
    }
    return undefined;
  }

  function fetchViewsConfigFromFirestoreRest() {
    return fetch(FIRESTORE_VIEWS_CONFIG_URL, { method: 'GET', cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) return null;
        return r.json();
      })
      .then(function (doc) {
        if (!doc || !doc.fields) return null;
        var decoded = decodeFirestoreValue({ mapValue: { fields: doc.fields } });
        if (decoded && decoded.perChannel && typeof decoded.perChannel === 'object') {
          return {
            perChannel: decoded.perChannel,
            updatedAt: Number(decoded.updatedAt || 0),
          };
        }
        return null;
      })
      .catch(function () {
        return null;
      });
  }

  function mergePerChannelMaps(a, b) {
    var out = {};
    var mapA = a && typeof a === 'object' ? a : {};
    var mapB = b && typeof b === 'object' ? b : {};
    var keys = Object.keys(mapA).concat(Object.keys(mapB));
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!k || Object.prototype.hasOwnProperty.call(out, k)) continue;
      var ra = mapA[k];
      var rb = mapB[k];
      if (ra && rb) {
        out[k] = Number(rb.updatedAt || 0) >= Number(ra.updatedAt || 0) ? rb : ra;
      } else {
        out[k] = rb || ra;
      }
    }
    return out;
  }

  function getDefaultRule() {
    return {
      enabled: false,
      mode: 'range',
      minCount: 20,
      maxCount: 60,
      fixedCount: 50,
      delayMinutes: 3,
    };
  }

  function formatRuleBadge(rule) {
    if (!rule || !rule.enabled) return 'متوقف';
    if (rule.mode === 'fixed') {
      return 'مفعّل: ' + Math.max(1, Number(rule.fixedCount || 1)).toLocaleString('en-US');
    }
    var mn = Math.max(1, Number(rule.minCount || 20));
    var mx = Math.max(mn, Number(rule.maxCount || 60));
    return 'مفعّل: ' + mn + ' - ' + mx;
  }

  function SamiAdminChannelViewsPanel(props) {
    var currentUser = props && props.currentUser;
    var R =
      (typeof window !== 'undefined' && (window.__SAMI_REACT || window.React)) ||
      null;
    if (!R || !R.createElement) return null;

    var expandedState = R.useState(false);
    var expanded = expandedState[0];
    var setExpanded = expandedState[1];

    var loadingState = R.useState(true);
    var loading = loadingState[0];
    var setLoading = loadingState[1];

    var savingState = R.useState(false);
    var saving = savingState[0];
    var setSaving = savingState[1];

    var channelsState = R.useState([]);
    var channels = channelsState[0];
    var setChannels = channelsState[1];

    var perChannelState = R.useState(function () {
      return loadCachedViewsConfig().perChannel || {};
    });
    var perChannel = perChannelState[0];
    var setPerChannel = perChannelState[1];

    var selectedChannelIdState = R.useState('');
    var selectedChannelId = selectedChannelIdState[0];
    var setSelectedChannelId = selectedChannelIdState[1];

    var enabledState = R.useState(false);
    var enabled = enabledState[0];
    var setEnabled = enabledState[1];

    var modeState = R.useState('range');
    var mode = modeState[0];
    var setMode = modeState[1];

    var minState = R.useState('20');
    var minCount = minState[0];
    var setMinCount = minState[1];

    var maxState = R.useState('60');
    var maxCount = maxState[0];
    var setMaxCount = maxState[1];

    var fixedState = R.useState('50');
    var fixedCount = fixedState[0];
    var setFixedCount = fixedState[1];

    var delayState = R.useState('3');
    var delayMinutes = delayState[0];
    var setDelayMinutes = delayState[1];

    var noticeState = R.useState(null);
    var notice = noticeState[0];
    var setNotice = noticeState[1];

    var lastCountState = R.useState('4');
    var lastCount = lastCountState[0];
    var setLastCount = lastCountState[1];

    var recentMessagesState = R.useState([]);
    var recentMessages = recentMessagesState[0];
    var setRecentMessages = recentMessagesState[1];

    var loadingRecentState = R.useState(false);
    var loadingRecent = loadingRecentState[0];
    var setLoadingRecent = loadingRecentState[1];

    var selectedMsgIdsState = R.useState([]);
    var selectedMsgIds = selectedMsgIdsState[0];
    var setSelectedMsgIds = selectedMsgIdsState[1];

    var applyNowState = R.useState(true);
    var applyNow = applyNowState[0];
    var setApplyNow = applyNowState[1];

    var applyingLastState = R.useState(false);
    var applyingLast = applyingLastState[0];
    var setApplyingLast = applyingLastState[1];

    var channelsErrorState = R.useState('');
    var channelsError = channelsErrorState[0];
    var setChannelsError = channelsErrorState[1];

    var configErrorState = R.useState('');
    var configError = configErrorState[0];
    var setConfigError = configErrorState[1];

    var recentErrorState = R.useState('');
    var recentError = recentErrorState[0];
    var setRecentError = recentErrorState[1];

    var loadReqSeqRef = R.useRef(0);
    var recentReqSeqRef = R.useRef(0);
    var selectedChannelIdRef = R.useRef('');
    selectedChannelIdRef.current = selectedChannelId;

    var syncEditorFromRule = function (rule) {
      var r = rule || getDefaultRule();
      setEnabled(Boolean(r.enabled));
      setMode(r.mode === 'fixed' ? 'fixed' : 'range');
      setMinCount(String(r.minCount != null ? r.minCount : 20));
      setMaxCount(String(r.maxCount != null ? r.maxCount : 60));
      setFixedCount(String(r.fixedCount != null ? r.fixedCount : 50));
      setDelayMinutes(String(r.delayMinutes != null ? r.delayMinutes : 3));
    };

    var loadChannelsAndConfig = function () {
      var seq = ++loadReqSeqRef.current;
      setLoading(true);
      setChannelsError('');
      setConfigError('');
      var headers = getAuthHeaders(currentUser);
      Promise.all([
        fetch(getApiUrl('/api/channels'), {
          method: 'GET',
          headers: headers,
          cache: 'no-store',
        })
          .then(parseJsonSafe)
          .catch(function () {
            return { ok: false, status: 0, data: null };
          }),
        fetch(getApiUrl('/api/admin/channel-views-config'), {
          method: 'GET',
          headers: headers,
          cache: 'no-store',
        })
          .then(parseJsonSafe)
          .catch(function () {
            return { ok: false, status: 0, data: null };
          }),
      ])
        .then(function (results) {
          if (seq !== loadReqSeqRef.current) return;
          var chRes = results[0];
          var cfgRes = results[1];

          var chList = null;
          if (chRes && chRes.ok && chRes.data && Array.isArray(chRes.data.channels)) {
            chList = chRes.data.channels;
            setChannels(chList);
            setChannelsError('');
          } else {
            setChannelsError(
              formatApiErrorAr(
                chRes,
                'تعذر جلب قائمة القنوات من الخادم. تأكد من الاتصال ثم اضغط إعادة المحاولة.'
              )
            );
          }

          var pc = null;
          var pcUpdatedAt = 0;
          var serverConfigOk = Boolean(
            cfgRes &&
              cfgRes.ok &&
              cfgRes.data &&
              cfgRes.data.config &&
              cfgRes.data.config.perChannel &&
              typeof cfgRes.data.config.perChannel === 'object'
          );

          var finalizeAfterConfig = function (resolvedPc, resolvedUpdatedAt, hadServerErr) {
            if (seq !== loadReqSeqRef.current) return;
            var localSaved = loadCachedViewsConfig();
            var mergedPc = resolvedPc
              ? mergePerChannelMaps(localSaved.perChannel, resolvedPc)
              : localSaved.perChannel;
            var nextUpdatedAt = Math.max(
              Number(localSaved.updatedAt || 0),
              Number(resolvedUpdatedAt || 0)
            );
            if (resolvedPc) {
              saveCachedViewsConfig(mergedPc, nextUpdatedAt || Date.now());
            }
            if (Object.keys(mergedPc).length > 0 || serverConfigOk) {
              setPerChannel(mergedPc);
            }
            if (!hadServerErr || resolvedPc) {
              setConfigError('');
            } else {
              setConfigError(
                formatApiErrorAr(
                  cfgRes,
                  'تعذر جلب إعدادات المشاهدات من الخادم.'
                )
              );
            }

            if (chList && chList.length > 0) {
              var curSelected = selectedChannelIdRef.current;
              var stillExists = false;
              if (curSelected) {
                for (var s = 0; s < chList.length; s++) {
                  if (chList[s] && chList[s].id === curSelected) {
                    stillExists = true;
                    break;
                  }
                }
              }
              var rulesMap = mergedPc || perChannel || {};
              var nextId = stillExists ? curSelected : '';
              if (!nextId) {
                for (var i = 0; i < chList.length; i++) {
                  var ch = chList[i];
                  if (ch && ch.id && rulesMap[ch.id] && rulesMap[ch.id].enabled) {
                    nextId = ch.id;
                    break;
                  }
                }
              }
              if (!nextId && chList[0] && chList[0].id) {
                nextId = chList[0].id;
              }
              if (nextId) {
                setSelectedChannelId(nextId);
                if (!stillExists || resolvedPc || Object.keys(rulesMap).length > 0) {
                  syncEditorFromRule(rulesMap[nextId]);
                }
              }
            }
          };

          if (serverConfigOk) {
            pc = cfgRes.data.config.perChannel;
            pcUpdatedAt = Number(cfgRes.data.config.updatedAt || 0);
            finalizeAfterConfig(pc, pcUpdatedAt, false);
          } else {
            // Resilient fallback to Firestore REST so previously enabled channels stay visible even on APK / transient server error
            return fetchViewsConfigFromFirestoreRest().then(function (cloudCfg) {
              if (cloudCfg) {
                finalizeAfterConfig(cloudCfg.perChannel, cloudCfg.updatedAt, true);
              } else {
                finalizeAfterConfig(null, 0, true);
              }
            });
          }
        })
        .finally(function () {
          if (seq === loadReqSeqRef.current) setLoading(false);
        });
    };

    var tokenFingerprint = getAuthToken(currentUser);

    R.useEffect(
      function () {
        loadChannelsAndConfig();
      },
      [currentUser && currentUser.id, tokenFingerprint]
    );

    R.useEffect(
      function () {
        if (!expanded) return;
        if (channels.length === 0 || channelsError || configError) {
          loadChannelsAndConfig();
        }
      },
      [expanded]
    );

    var selectLastN = function (list, n) {
      var arr = Array.isArray(list) ? list : [];
      var count = Math.max(1, Math.min(arr.length || 1, Math.floor(Number(n) || 1)));
      if (arr.length === 0) {
        setSelectedMsgIds([]);
        return;
      }
      var slice = arr.slice(-count);
      setSelectedMsgIds(
        slice.map(function (m) {
          return m.id;
        })
      );
    };

    var fetchRecentForChannel = function (chId, preferredLastCount) {
      var seq = ++recentReqSeqRef.current;
      if (!chId) {
        setRecentMessages([]);
        setSelectedMsgIds([]);
        setRecentError('');
        setLoadingRecent(false);
        return;
      }
      setLoadingRecent(true);
      setRecentError('');
      fetch(
        getApiUrl(
          '/api/admin/channels/' +
            encodeURIComponent(chId) +
            '/recent-messages?limit=15'
        ),
        {
          method: 'GET',
          headers: getAuthHeaders(currentUser),
          cache: 'no-store',
        }
      )
        .then(parseJsonSafe)
        .then(function (res) {
          if (seq !== recentReqSeqRef.current) return;
          if (!res || !res.ok || !res.data || !Array.isArray(res.data.messages)) {
            setRecentMessages([]);
            setSelectedMsgIds([]);
            setRecentError(
              formatApiErrorAr(
                res,
                'تعذر جلب أحدث رسائل القناة من الخادم.'
              )
            );
            return;
          }
          var list = res.data.messages;
          setRecentMessages(list);
          setRecentError('');
          selectLastN(
            list,
            preferredLastCount != null ? preferredLastCount : lastCount
          );
        })
        .catch(function () {
          if (seq !== recentReqSeqRef.current) return;
          setRecentMessages([]);
          setSelectedMsgIds([]);
          setRecentError('تعذر الاتصال بالخادم لجلب أحدث رسائل القناة.');
        })
        .finally(function () {
          if (seq === recentReqSeqRef.current) setLoadingRecent(false);
        });
    };

    R.useEffect(
      function () {
        if (!expanded || !selectedChannelId) return;
        fetchRecentForChannel(selectedChannelId, lastCount);
      },
      [expanded, selectedChannelId, tokenFingerprint]
    );

    var selectChannel = function (chId) {
      setSelectedChannelId(chId);
      syncEditorFromRule(perChannel[chId]);
      setNotice(null);
    };

    var parsedMin = Math.max(1, parseInt(minCount, 10) || 1);
    var parsedMax = Math.max(parsedMin, parseInt(maxCount, 10) || parsedMin);
    var parsedFixed = Math.max(1, parseInt(fixedCount, 10) || 1);
    var parsedDelay = Math.max(0, Number(delayMinutes));
    if (!Number.isFinite(parsedDelay)) parsedDelay = 3;

    var selectedChannel = null;
    for (var ci = 0; ci < channels.length; ci++) {
      if (channels[ci] && channels[ci].id === selectedChannelId) {
        selectedChannel = channels[ci];
        break;
      }
    }
    var selectedChannelName = selectedChannel
      ? selectedChannel.name
      : 'القناة المختارة';

    var activeChannels = [];
    for (var ai = 0; ai < channels.length; ai++) {
      var ach = channels[ai];
      if (ach && ach.id && perChannel[ach.id] && perChannel[ach.id].enabled) {
        activeChannels.push({ channel: ach, rule: perChannel[ach.id] });
      }
    }

    var saveChannelRule = function (targetChannelId, rulePayload, successVerb, onError) {
      if (!targetChannelId || saving) return;
      setSaving(true);
      setNotice(null);

      var body = {
        channelId: targetChannelId,
        enabled: Boolean(rulePayload.enabled),
        mode: rulePayload.mode === 'fixed' ? 'fixed' : 'range',
        minCount: rulePayload.minCount,
        maxCount: rulePayload.maxCount,
        fixedCount: rulePayload.fixedCount,
        delayMinutes: rulePayload.delayMinutes,
      };

      fetch(getApiUrl('/api/admin/channel-views-config'), {
        method: 'PUT',
        headers: getAuthHeaders(currentUser),
        body: JSON.stringify(body),
      })
        .then(parseJsonSafe)
        .then(function (res) {
          if (!res.ok || !res.data || !res.data.success) {
            throw new Error(formatApiErrorAr(res, 'تعذر حفظ الإعدادات'));
          }
          var nextPerChannel =
            (res.data.config && res.data.config.perChannel) || {};
          var nextUpdatedAt = Number((res.data.config && res.data.config.updatedAt) || Date.now());
          saveCachedViewsConfig(nextPerChannel, nextUpdatedAt);
          setPerChannel(nextPerChannel);
          setConfigError('');
          if (targetChannelId === selectedChannelId) {
            syncEditorFromRule(nextPerChannel[targetChannelId]);
          }
          var chTitle = targetChannelId;
          for (var k = 0; k < channels.length; k++) {
            if (channels[k] && channels[k].id === targetChannelId) {
              chTitle = channels[k].name;
              break;
            }
          }
          var savedRule = nextPerChannel[targetChannelId];
          setNotice({
            type: 'ok',
            text:
              successVerb ||
              (savedRule && savedRule.enabled
                ? 'تم حفظ وتفعيل المشاهدات لقناة "' + chTitle + '" بنجاح.'
                : 'تم إيقاف المشاهدات التلقائية لقناة "' + chTitle + '".'),
          });
        })
        .catch(function (err) {
          if (typeof onError === 'function') {
            try {
              onError();
            } catch (_) {}
          }
          setNotice({
            type: 'err',
            text: (err && err.message) || 'تعذر حفظ الإعدادات',
          });
        })
        .finally(function () {
          setSaving(false);
        });
    };

    var handleSave = function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (!selectedChannelId) {
        setNotice({ type: 'err', text: 'اختر قناة أولاً لحفظ إعداداتها.' });
        return;
      }
      saveChannelRule(selectedChannelId, {
        enabled: Boolean(enabled),
        mode: mode === 'fixed' ? 'fixed' : 'range',
        minCount: parsedMin,
        maxCount: parsedMax,
        fixedCount: parsedFixed,
        delayMinutes: parsedDelay,
      });
    };

    var presets = [
      { label: '1 - 20', min: 1, max: 20 },
      { label: '20 - 60', min: 20, max: 60 },
      { label: '20 - 100', min: 20, max: 100 },
      { label: '50 - 200', min: 50, max: 200 },
    ];

    var headerSummary =
      activeChannels.length > 0
        ? 'مفعّل لـ ' +
          activeChannels.length +
          (activeChannels.length === 1 ? ' قناة' : ' قنوات') +
          ' (كل قناة بعددها المستقل)'
        : 'غير مفعّل لأي قناة — تظهر المشاهدات الحقيقية فقط';

    var channelPreviewText = enabled
      ? mode === 'fixed'
        ? 'مفعّل لقناة "' +
          selectedChannelName +
          '": أي رسالة جديدة فيها سيظهر بجانبها ' +
          parsedFixed.toLocaleString('en-US') +
          ' مشاهدة بعد مرور ' +
          parsedDelay +
          ' دقائق.'
        : 'مفعّل لقناة "' +
          selectedChannelName +
          '": أي رسالة جديدة فيها سيظهر بجانبها عدد عشوائي محصور بين ' +
          parsedMin.toLocaleString('en-US') +
          ' و ' +
          parsedMax.toLocaleString('en-US') +
          ' مشاهدة بعد مرور ' +
          parsedDelay +
          ' دقائق.'
      : 'متوقف لقناة "' +
        selectedChannelName +
        '": تظهر المشاهدات الحقيقية فقط.';

    return R.createElement(
      'div',
      {
        dir: 'rtl',
        className:
          'bg-[#121824] border border-amber-500/35 rounded-2xl p-4 space-y-3 shadow-lg',
      },
      // Header bar (click to expand/collapse + status badge)
      R.createElement(
        'div',
        {
          className: 'flex items-center justify-between gap-2 cursor-pointer select-none',
          onClick: function () {
            setExpanded(function (v) {
              return !v;
            });
          },
        },
        R.createElement(
          'div',
          { className: 'flex items-center gap-2 min-w-0' },
          R.createElement(
            'div',
            {
              className:
                'w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0',
            },
            R.createElement(
              'svg',
              {
                viewBox: '0 0 24 24',
                fill: 'none',
                stroke: 'currentColor',
                strokeWidth: '2',
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                className: 'w-4 h-4',
              },
              R.createElement('path', {
                d: 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0',
              }),
              R.createElement('circle', { cx: '12', cy: '12', r: '3' })
            )
          ),
          R.createElement(
            'div',
            { className: 'min-w-0' },
            R.createElement(
              'h3',
              { className: 'text-sm font-black text-amber-400 truncate' },
              'مشاهدات رسائل القنوات التلقائية (لكل قناة)'
            ),
            R.createElement(
              'p',
              { className: 'text-[11px] text-slate-400 truncate' },
              loading ? 'جاري التحميل...' : headerSummary
            )
          )
        ),
        R.createElement(
          'div',
          { className: 'flex items-center gap-2 shrink-0' },
          R.createElement(
            'span',
            {
              className:
                activeChannels.length > 0
                  ? 'text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300'
                  : 'text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-400',
            },
            activeChannels.length > 0 ? 'مفعّل (' + activeChannels.length + ')' : 'متوقف'
          ),
          R.createElement(
            'span',
            { className: 'text-xs text-slate-400 font-bold' },
            expanded ? '▲' : '▼'
          )
        )
      ),

      // Collapsible settings body
      expanded &&
        R.createElement(
          'form',
          { onSubmit: handleSave, className: 'space-y-3 pt-2 border-t border-slate-800/80' },

          // Currently enabled channels summary strip
          activeChannels.length > 0 &&
            R.createElement(
              'div',
              { className: 'bg-[#0b101a] border border-emerald-500/30 rounded-xl p-2.5 space-y-1.5' },
              R.createElement(
                'div',
                { className: 'text-[11px] font-black text-emerald-300' },
                'القنوات المفعّلة حالياً (' + activeChannels.length + '):'
              ),
              R.createElement(
                'div',
                { className: 'flex flex-wrap gap-1.5' },
                activeChannels.map(function (item) {
                  var ch = item.channel;
                  var rule = item.rule;
                  var desc =
                    rule.mode === 'fixed'
                      ? String(rule.fixedCount)
                      : rule.minCount + '-' + rule.maxCount;
                  return R.createElement(
                    'div',
                    {
                      key: 'active-' + ch.id,
                      className:
                        'inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-[11px]',
                    },
                    R.createElement(
                      'button',
                      {
                        type: 'button',
                        onClick: function () {
                          selectChannel(ch.id);
                        },
                        className: 'font-bold text-white hover:text-amber-300 cursor-pointer',
                      },
                      ch.name + ' (' + desc + ' • ' + rule.delayMinutes + 'د)'
                    ),
                    R.createElement(
                      'button',
                      {
                        type: 'button',
                        title: 'إيقاف هذه القناة',
                        disabled: saving,
                        onClick: function () {
                          saveChannelRule(ch.id, {
                            enabled: false,
                            mode: rule.mode,
                            minCount: rule.minCount,
                            maxCount: rule.maxCount,
                            fixedCount: rule.fixedCount,
                            delayMinutes: rule.delayMinutes,
                          });
                        },
                        className:
                          'text-rose-300 hover:text-rose-200 font-black px-1 cursor-pointer',
                      },
                      '×'
                    )
                  );
                })
              )
            ),

          configError &&
            R.createElement(
              'div',
              {
                className:
                  'bg-rose-500/15 border border-rose-500/40 rounded-xl px-3 py-2 text-[11px] font-bold text-rose-200 flex items-center justify-between gap-2',
              },
              R.createElement('span', { className: 'leading-relaxed' }, configError),
              R.createElement(
                'button',
                {
                  type: 'button',
                  onClick: loadChannelsAndConfig,
                  disabled: loading,
                  className:
                    'px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 text-[10.5px] font-black text-white shrink-0 cursor-pointer',
                },
                loading ? '...' : 'إعادة المحاولة'
              )
            ),

          // Channel Picker
          R.createElement(
            'div',
            { className: 'space-y-1.5' },
            R.createElement(
              'div',
              { className: 'flex items-center justify-between gap-2' },
              R.createElement(
                'label',
                { className: 'block text-[11px] font-black text-amber-300' },
                '1) اختر القناة لتخصيص مشاهداتها:'
              ),
              R.createElement(
                'button',
                {
                  type: 'button',
                  disabled: loading,
                  onClick: function () {
                    loadChannelsAndConfig();
                    if (selectedChannelId) {
                      fetchRecentForChannel(selectedChannelId, lastCount);
                    }
                  },
                  className:
                    'px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10.5px] font-bold text-slate-200 cursor-pointer shrink-0',
                },
                loading ? '...' : 'تحديث القنوات'
              )
            ),
            channelsError && channels.length === 0
              ? R.createElement(
                  'div',
                  {
                    className:
                      'bg-rose-500/15 border border-rose-500/40 rounded-xl px-3 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-2',
                  },
                  R.createElement('span', { className: 'leading-relaxed' }, channelsError),
                  R.createElement(
                    'button',
                    {
                      type: 'button',
                      onClick: loadChannelsAndConfig,
                      disabled: loading,
                      className:
                        'px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 text-[10.5px] font-black text-white shrink-0 cursor-pointer',
                    },
                    'إعادة المحاولة'
                  )
                )
              : channels.length === 0
              ? R.createElement(
                  'div',
                  {
                    className:
                      'bg-[#0b101a] border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-400',
                  },
                  loading ? 'جاري جلب القنوات...' : 'لا توجد قنوات متاحة حالياً.'
                )
              : R.createElement(
                  'div',
                  {
                    className:
                      'grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-0.5',
                  },
                  channels.map(function (ch) {
                    var isSel = ch.id === selectedChannelId;
                    var rule = perChannel[ch.id];
                    var isOn = Boolean(rule && rule.enabled);
                    return R.createElement(
                      'button',
                      {
                        key: ch.id,
                        type: 'button',
                        onClick: function () {
                          selectChannel(ch.id);
                        },
                        className:
                          'flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-right transition cursor-pointer ' +
                          (isSel
                            ? 'bg-amber-400/15 border-amber-400 text-white shadow'
                            : 'bg-[#0b101a] border-slate-800 text-slate-300 hover:border-slate-600'),
                      },
                      R.createElement(
                        'span',
                        { className: 'text-xs font-bold truncate' },
                        ch.name || ch.id
                      ),
                      R.createElement(
                        'span',
                        {
                          dir: 'ltr',
                          className:
                            'text-[10px] font-black px-1.5 py-0.5 rounded shrink-0 ' +
                            (isOn
                              ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300'
                              : 'bg-slate-800 border border-slate-700 text-slate-400'),
                        },
                        formatRuleBadge(rule)
                      )
                    );
                  })
                )
          ),

          // Editor for the selected channel
          selectedChannelId &&
            R.createElement(
              'div',
              { className: 'space-y-3 pt-2 border-t border-slate-800/80' },

              // Enable / Disable switch row for selected channel
              R.createElement(
                'div',
                {
                  className:
                    'flex items-center justify-between gap-3 bg-[#0b101a] border border-slate-800 rounded-xl px-3 py-2.5',
                },
                R.createElement(
                  'div',
                  { className: 'min-w-0' },
                  R.createElement(
                    'div',
                    { className: 'text-xs font-black text-white truncate' },
                    'تفعيل لقناة: ' + selectedChannelName
                  ),
                  R.createElement(
                    'div',
                    { className: 'text-[10.5px] text-slate-400 mt-0.5' },
                    'يطبق فقط على الرسائل الجديدة في هذه القناة دون غيرها'
                  )
                ),
                R.createElement(
                  'button',
                  {
                    type: 'button',
                    disabled: saving,
                    onClick: function () {
                      var prevEnabled = enabled;
                      var nextEnabled = !prevEnabled;
                      setEnabled(nextEnabled);
                      saveChannelRule(
                        selectedChannelId,
                        {
                          enabled: nextEnabled,
                          mode: mode === 'fixed' ? 'fixed' : 'range',
                          minCount: parsedMin,
                          maxCount: parsedMax,
                          fixedCount: parsedFixed,
                          delayMinutes: parsedDelay,
                        },
                        undefined,
                        function () {
                          setEnabled(prevEnabled);
                        }
                      );
                    },
                    className:
                      'px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer border shrink-0 disabled:opacity-60 ' +
                      (enabled
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'),
                  },
                  saving ? '...' : enabled ? 'مفعّل ✓' : 'تفعيل'
                )
              ),

              // Mode selector: Random Range vs Exact Number
              R.createElement(
                'div',
                { className: 'grid grid-cols-2 gap-2' },
                R.createElement(
                  'button',
                  {
                    type: 'button',
                    onClick: function () {
                      setMode('range');
                    },
                    className:
                      'py-2 px-3 rounded-xl text-xs font-black border transition cursor-pointer ' +
                      (mode === 'range'
                        ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                        : 'bg-[#0b101a] text-slate-300 border-slate-800 hover:border-slate-700'),
                  },
                  'عدد عشوائي ضمن نطاق'
                ),
                R.createElement(
                  'button',
                  {
                    type: 'button',
                    onClick: function () {
                      setMode('fixed');
                    },
                    className:
                      'py-2 px-3 rounded-xl text-xs font-black border transition cursor-pointer ' +
                      (mode === 'fixed'
                        ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                        : 'bg-[#0b101a] text-slate-300 border-slate-800 hover:border-slate-700'),
                  },
                  'كتابة عدد محدد يدوياً'
                )
              ),

              // Mode body: Range presets + Min/Max OR Fixed input
              mode === 'range'
                ? R.createElement(
                    'div',
                    { className: 'space-y-2.5' },
                    R.createElement(
                      'div',
                      { className: 'flex flex-wrap items-center gap-1.5' },
                      R.createElement(
                        'span',
                        { className: 'text-[11px] font-bold text-slate-400 ml-1' },
                        'نطاقات سريعة:'
                      ),
                      presets.map(function (p) {
                        var isSel =
                          Number(minCount) === p.min && Number(maxCount) === p.max;
                        return R.createElement(
                          'button',
                          {
                            key: p.label,
                            type: 'button',
                            dir: 'ltr',
                            onClick: function () {
                              setMinCount(String(p.min));
                              setMaxCount(String(p.max));
                              setEnabled(true);
                            },
                            className:
                              'px-2.5 py-1 rounded-lg text-[11px] font-black font-[\'JetBrains_Mono\',monospace] border transition cursor-pointer ' +
                              (isSel
                                ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                                : 'bg-[#0b101a] border-slate-700 text-slate-300 hover:border-amber-400/50'),
                          },
                          p.label
                        );
                      })
                    ),
                    R.createElement(
                      'div',
                      { className: 'grid grid-cols-2 gap-2.5' },
                      R.createElement(
                        'div',
                        null,
                        R.createElement(
                          'label',
                          { className: 'block text-[11px] font-bold text-slate-400 mb-1' },
                          'من (الحد الأدنى)'
                        ),
                        R.createElement('input', {
                          type: 'number',
                          min: '1',
                          max: '1000000',
                          dir: 'ltr',
                          value: minCount,
                          onChange: function (e) {
                            setMinCount(e.target.value);
                          },
                          className:
                            'w-full bg-[#0b101a] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-[\'JetBrains_Mono\',monospace] outline-none focus:border-amber-400',
                        })
                      ),
                      R.createElement(
                        'div',
                        null,
                        R.createElement(
                          'label',
                          { className: 'block text-[11px] font-bold text-slate-400 mb-1' },
                          'إلى (الحد الأقصى)'
                        ),
                        R.createElement('input', {
                          type: 'number',
                          min: '1',
                          max: '1000000',
                          dir: 'ltr',
                          value: maxCount,
                          onChange: function (e) {
                            setMaxCount(e.target.value);
                          },
                          className:
                            'w-full bg-[#0b101a] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-[\'JetBrains_Mono\',monospace] outline-none focus:border-amber-400',
                        })
                      )
                    )
                  )
                : R.createElement(
                    'div',
                    null,
                    R.createElement(
                      'label',
                      { className: 'block text-[11px] font-bold text-slate-400 mb-1' },
                      'اكتب عدد المشاهدات لكل رسالة جديدة في هذه القناة'
                    ),
                    R.createElement('input', {
                      type: 'number',
                      min: '1',
                      max: '1000000',
                      dir: 'ltr',
                      value: fixedCount,
                      onChange: function (e) {
                        setFixedCount(e.target.value);
                      },
                      placeholder: 'مثال: 50',
                      className:
                        'w-full bg-[#0b101a] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-[\'JetBrains_Mono\',monospace] outline-none focus:border-amber-400',
                    })
                  ),

              // Delay minutes field (default 3 minutes)
              R.createElement(
                'div',
                { className: 'grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end' },
                R.createElement(
                  'div',
                  null,
                  R.createElement(
                    'label',
                    { className: 'block text-[11px] font-bold text-slate-400 mb-1' },
                    'يظهر العدد بعد مرور (بالدقائق)'
                  ),
                  R.createElement('input', {
                    type: 'number',
                    min: '0',
                    max: '1440',
                    step: '0.5',
                    dir: 'ltr',
                    value: delayMinutes,
                    onChange: function (e) {
                      setDelayMinutes(e.target.value);
                    },
                    className:
                      'w-full bg-[#0b101a] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-[\'JetBrains_Mono\',monospace] outline-none focus:border-amber-400',
                  })
                ),
                R.createElement(
                  'button',
                  {
                    type: 'button',
                    onClick: function () {
                      setDelayMinutes('3');
                    },
                    className:
                      'py-2 px-3 rounded-xl bg-[#0b101a] border border-slate-700 hover:border-amber-400/50 text-[11px] font-bold text-amber-300 transition cursor-pointer',
                  },
                  'ضبط على 3 دقائق (الافتراضي)'
                )
              ),

              // Live preview summary for selected channel
              R.createElement(
                'div',
                {
                  className:
                    'bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2 text-[11px] text-amber-200 leading-relaxed',
                },
                channelPreviewText
              ),

              notice &&
                R.createElement(
                  'div',
                  {
                    className:
                      'rounded-xl px-3 py-2 text-xs font-bold border ' +
                      (notice.type === 'ok'
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-300'),
                  },
                  notice.text
                ),

              R.createElement(
                'button',
                {
                  type: 'submit',
                  disabled: saving,
                  className:
                    'w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-black text-xs transition cursor-pointer',
                },
                saving
                  ? 'جاري الحفظ...'
                  : 'حفظ إعدادات الرسائل الجديدة لقناة "' + selectedChannelName + '"'
              ),

              // Apply view counts retroactively to the last N existing messages in this channel
              R.createElement(
                'div',
                {
                  className:
                    'mt-3 pt-3 border-t border-slate-800/90 bg-[#0b101a] border border-sky-500/30 rounded-2xl p-3 space-y-2.5',
                },
                R.createElement(
                  'div',
                  { className: 'flex items-center justify-between gap-2' },
                  R.createElement(
                    'div',
                    null,
                    R.createElement(
                      'div',
                      { className: 'text-xs font-black text-sky-300' },
                      'تطبيق على آخر رسائل قناة "' + selectedChannelName + '"'
                    ),
                    R.createElement(
                      'div',
                      { className: 'text-[10.5px] text-slate-400 mt-0.5' },
                      'اختر آخر 2 أو 3 أو 4 رسائل (أو حددها يدوياً) ليُطبق عليها العدد أعلاه'
                    )
                  ),
                  R.createElement(
                    'button',
                    {
                      type: 'button',
                      disabled: loadingRecent,
                      onClick: function () {
                        fetchRecentForChannel(selectedChannelId, lastCount);
                      },
                      className:
                        'px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10.5px] font-bold text-slate-200 cursor-pointer shrink-0',
                    },
                    loadingRecent ? '...' : 'تحديث'
                  )
                ),

                // Quick last N presets + manual count input
                R.createElement(
                  'div',
                  { className: 'flex flex-wrap items-center gap-1.5' },
                  [1, 2, 3, 4, 5, 10].map(function (nVal) {
                    var isCur =
                      Number(lastCount) === nVal &&
                      selectedMsgIds.length === Math.min(nVal, recentMessages.length);
                    return R.createElement(
                      'button',
                      {
                        key: 'last-' + nVal,
                        type: 'button',
                        onClick: function () {
                          setLastCount(String(nVal));
                          selectLastN(recentMessages, nVal);
                        },
                        className:
                          'px-2.5 py-1 rounded-lg text-[11px] font-black border transition cursor-pointer ' +
                          (isCur
                            ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                            : 'bg-[#121824] border-slate-700 text-slate-300 hover:border-sky-400/50'),
                      },
                      'آخر ' + nVal
                    );
                  }),
                  R.createElement('input', {
                    type: 'number',
                    min: '1',
                    max: '100',
                    dir: 'ltr',
                    value: lastCount,
                    onChange: function (e) {
                      var v = e.target.value;
                      setLastCount(v);
                      var parsed = parseInt(v, 10);
                      if (parsed > 0) {
                        selectLastN(recentMessages, parsed);
                      }
                    },
                    title: 'اكتب عدد آخر الرسائل',
                    className:
                      'w-16 bg-[#121824] border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white text-center font-[\'JetBrains_Mono\',monospace] outline-none focus:border-sky-400',
                  })
                ),

                // Preview list of recent messages with checkboxes
                loadingRecent
                  ? R.createElement(
                      'div',
                      { className: 'text-[11px] text-slate-400 py-2 text-center' },
                      'جاري جلب أحدث رسائل القناة...'
                    )
                  : recentError
                    ? R.createElement(
                        'div',
                        {
                          className:
                            'bg-rose-500/15 border border-rose-500/40 rounded-xl px-3 py-2 text-[11px] font-bold text-rose-200 flex items-center justify-between gap-2',
                        },
                        R.createElement('span', { className: 'leading-relaxed' }, recentError),
                        R.createElement(
                          'button',
                          {
                            type: 'button',
                            onClick: function () {
                              fetchRecentForChannel(selectedChannelId, lastCount);
                            },
                            className:
                              'px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 text-[10.5px] font-black text-white shrink-0 cursor-pointer',
                          },
                          'إعادة المحاولة'
                        )
                      )
                  : recentMessages.length === 0
                    ? R.createElement(
                        'div',
                        { className: 'text-[11px] text-slate-500 py-2 text-center' },
                        'لا توجد رسائل في هذه القناة حالياً.'
                      )
                    : R.createElement(
                        'div',
                        { className: 'space-y-1 max-h-44 overflow-y-auto pr-0.5' },
                        recentMessages
                          .slice()
                          .reverse()
                          .map(function (rm, revIdx) {
                            var isChecked = selectedMsgIds.indexOf(rm.id) !== -1;
                            var snippet = rm.text
                              ? rm.text
                              : rm.hasImage
                                ? '📷 صورة'
                                : rm.hasAudio
                                  ? '🎤 رسالة صوتية'
                                  : rm.hasFile
                                    ? '📎 ' + (rm.fileName || 'ملف')
                                    : 'رسالة';
                            return R.createElement(
                              'button',
                              {
                                key: rm.id,
                                type: 'button',
                                onClick: function () {
                                  setSelectedMsgIds(function (prev) {
                                    if (prev.indexOf(rm.id) !== -1) {
                                      return prev.filter(function (id) {
                                        return id !== rm.id;
                                      });
                                    }
                                    return prev.concat([rm.id]);
                                  });
                                },
                                className:
                                  'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-right transition cursor-pointer ' +
                                  (isChecked
                                    ? 'bg-sky-500/15 border-sky-400/60 text-white'
                                    : 'bg-[#121824] border-slate-800 text-slate-400 hover:border-slate-700'),
                              },
                              R.createElement(
                                'div',
                                { className: 'flex items-center gap-2 min-w-0' },
                                R.createElement(
                                  'span',
                                  {
                                    className:
                                      'w-4 h-4 rounded flex items-center justify-center text-[10px] font-black shrink-0 border ' +
                                      (isChecked
                                        ? 'bg-sky-400 border-sky-300 text-slate-950'
                                        : 'bg-slate-900 border-slate-700 text-transparent'),
                                  },
                                  '✓'
                                ),
                                R.createElement(
                                  'span',
                                  { className: 'text-[10px] text-amber-300 font-bold shrink-0' },
                                  '#' + (revIdx + 1)
                                ),
                                R.createElement(
                                  'span',
                                  { className: 'text-[11px] truncate' },
                                  snippet
                                )
                              ),
                              R.createElement(
                                'span',
                                {
                                  dir: 'ltr',
                                  className:
                                    'text-[10.5px] font-black font-[\'JetBrains_Mono\',monospace] text-slate-300 shrink-0',
                                },
                                '👁 ' + Number(rm.viewCount || 1).toLocaleString('en-US')
                              )
                            );
                          })
                      ),

                // Timing toggle: Immediately vs after delayMinutes
                R.createElement(
                  'div',
                  { className: 'grid grid-cols-2 gap-1.5' },
                  R.createElement(
                    'button',
                    {
                      type: 'button',
                      onClick: function () {
                        setApplyNow(true);
                      },
                      className:
                        'py-1.5 px-2 rounded-lg text-[11px] font-black border transition cursor-pointer ' +
                        (applyNow
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-[#121824] border-slate-800 text-slate-400'),
                    },
                    'تطبيق فوراً الآن'
                  ),
                  R.createElement(
                    'button',
                    {
                      type: 'button',
                      onClick: function () {
                        setApplyNow(false);
                      },
                      className:
                        'py-1.5 px-2 rounded-lg text-[11px] font-black border transition cursor-pointer ' +
                        (!applyNow
                          ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                          : 'bg-[#121824] border-slate-800 text-slate-400'),
                    },
                    'بعد مرور ' + parsedDelay + ' دقائق'
                  )
                ),

                // Apply button for last N / selected messages
                R.createElement(
                  'button',
                  {
                    type: 'button',
                    disabled:
                      applyingLast ||
                      !selectedChannelId ||
                      recentMessages.length === 0 ||
                      (selectedMsgIds.length === 0 && !(parseInt(lastCount, 10) > 0)),
                    onClick: function () {
                      if (applyingLast || !selectedChannelId) return;
                      var parsedLast = Math.max(1, parseInt(lastCount, 10) || 4);
                      var targetIds =
                        selectedMsgIds.length > 0 ? selectedMsgIds : undefined;
                      setApplyingLast(true);
                      setNotice(null);
                      fetch(getApiUrl('/api/admin/channel-views-apply-last'), {
                        method: 'POST',
                        headers: getAuthHeaders(currentUser),
                        body: JSON.stringify({
                          channelId: selectedChannelId,
                          lastCount: parsedLast,
                          messageIds: targetIds,
                          mode: mode === 'fixed' ? 'fixed' : 'range',
                          minCount: parsedMin,
                          maxCount: parsedMax,
                          fixedCount: parsedFixed,
                          delayMinutes: applyNow ? 0 : parsedDelay,
                        }),
                      })
                        .then(parseJsonSafe)
                        .then(function (res) {
                          if (!res.ok || !res.data || !res.data.success) {
                            throw new Error(
                              formatApiErrorAr(res, 'تعذر تطبيق المشاهدات')
                            );
                          }
                          var updated = Array.isArray(res.data.messages)
                            ? res.data.messages
                            : [];
                          if (res.data.appliedImmediately) {
                            for (var ui = 0; ui < updated.length; ui++) {
                              var um = updated[ui];
                              if (um && um.id) {
                                mergeIntoCache(
                                  um.id,
                                  um.viewCount,
                                  null,
                                  um.adminViewsUpdatedAt || res.data.adminViewsUpdatedAt
                                );
                              }
                            }
                            notifyListeners();
                          }
                          fetchRecentForChannel(selectedChannelId, parsedLast);
                          setNotice({
                            type: 'ok',
                            text: res.data.appliedImmediately
                              ? 'تم تحديث المشاهدات لعدد ' +
                                res.data.updatedCount +
                                ' رسالة في قناة "' +
                                selectedChannelName +
                                '" بنجاح ✓'
                              : 'تمت جدولة المشاهدات لعدد ' +
                                res.data.updatedCount +
                                ' رسالة لتظهر بعد ' +
                                res.data.delayMinutes +
                                ' دقائق ✓',
                          });
                        })
                        .catch(function (err) {
                          setNotice({
                            type: 'err',
                            text: (err && err.message) || 'تعذر تطبيق المشاهدات',
                          });
                        })
                        .finally(function () {
                          setApplyingLast(false);
                        });
                    },
                    className:
                      'w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-black text-xs transition cursor-pointer',
                  },
                  applyingLast
                    ? 'جاري التطبيق...'
                    : 'تطبيق العدد على ' +
                        (selectedMsgIds.length > 0
                          ? selectedMsgIds.length + ' رسائل محددة'
                          : 'آخر ' + Math.max(1, parseInt(lastCount, 10) || 4) + ' رسائل') +
                        (applyNow ? ' الآن' : ' بعد ' + parsedDelay + ' د')
                )
              )
            )
        )
    );
  }

  if (typeof window !== 'undefined') {
    window.SamiChannelMessageViews = SamiChannelMessageViews;
    window.SamiAdminChannelViewsPanel = SamiAdminChannelViewsPanel;
    window.__SalimChannelViews = {
      getCached: function (msgId) {
        return viewsCache.get(msgId) || null;
      },
      mergeIntoCache: mergeIntoCache,
      notifyListeners: notifyListeners,
      formatViewCount: formatViewCount,
    };
  }
})();
