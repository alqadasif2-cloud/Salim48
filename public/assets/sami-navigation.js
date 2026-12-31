/**
 * Salim Global Navigation, Sticky Controls Tagging & Hardware Back Button Engine
 * - Enables Android hardware/system Back button & browser Back gesture across the SPA
 * - Closing order: Overlay/Modal -> Channel Chat -> Private Chat -> Private Inbox -> Sub-view -> Home Tab -> Exit App
 * - Pushes lightweight history entries so older APKs (canGoBack -> goBack) and mobile browsers also work seamlessly
 * - Tags active chat rooms & Admin tab bar for sticky/fixed control CSS rules
 */
(function () {
  'use strict';

  var HISTORY_FLAG = '__samiBackState';
  var syntheticDepth = 0;
  var lastStateKey = '';
  var suppressPopCount = 0;
  var suppressPopTimer = 0;
  var syncTimer = 0;
  var initialized = false;
  var handlingBack = false;

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (el.offsetParent === null) {
        var cs = window.getComputedStyle(el);
        if (!cs || cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') {
          return false;
        }
      }
      var rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    } catch (_) {
      return false;
    }
  }

  function safeClick(el) {
    if (!el || typeof el.click !== 'function') return false;
    try {
      el.click();
      return true;
    } catch (_) {
      return false;
    }
  }

  function getActiveTabKey() {
    var activeBtn = document.querySelector('.salim-nav__item.is-active[data-salim-tab]');
    if (activeBtn) return activeBtn.getAttribute('data-salim-tab') || 'dashboard';
    var ariaBtn = document.querySelector('.salim-nav__item[aria-current="page"]');
    if (ariaBtn) return ariaBtn.getAttribute('data-salim-tab') || 'dashboard';
    var fallbackNav = document.querySelector('nav.salim-nav-dock');
    if (fallbackNav) {
      var btns = fallbackNav.querySelectorAll('button');
      for (var i = 0; i < btns.length; i++) {
        var cls = btns[i].className || '';
        if (cls.indexOf('text-amber-400') !== -1 || cls.indexOf('text-amber-300') !== -1) {
          var txt = (btns[i].textContent || '').trim();
          if (txt.indexOf('الرئيسية') !== -1) return 'dashboard';
          if (txt.indexOf('الإدارة') !== -1) return 'admin';
          if (txt.indexOf('المساعد') !== -1) return 'ai_assistant';
          if (txt.indexOf('القنوات') !== -1) return 'channels';
          if (txt.indexOf('خاص') !== -1) return 'private_chat';
          if (txt.indexOf('السجل') !== -1 || txt.indexOf('الصفقات') !== -1) return 'history';
          if (txt.indexOf('المحطات') !== -1) return 'roadmap';
          if (txt.indexOf('الإعدادات') !== -1) return 'settings';
        }
      }
    }
    return 'dashboard';
  }

  function findChannelBackButton() {
    var btn = document.querySelector('button[title="العودة إلى قائمة القنوات"]');
    return isVisible(btn) ? btn : null;
  }

  function findPrivateInboxBackButton() {
    var btns = document.querySelectorAll('main button');
    for (var i = 0; i < btns.length; i++) {
      if (!isVisible(btns[i])) continue;
      var txt = (btns[i].textContent || '').trim();
      if (txt === 'رجوع للقنوات') return btns[i];
    }
    return null;
  }

  function findActiveChatBackButton() {
    var room = document.querySelector('[data-salim-chat-room="1"]');
    if (!room) return null;
    var byTitle = room.querySelector('button[title="العودة إلى قائمة القنوات"]');
    if (isVisible(byTitle)) return byTitle;
    var btns = room.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      if (!isVisible(btns[i])) continue;
      var txt = (btns[i].textContent || '').trim();
      if (txt === 'رجوع' || txt === 'رجوع للقنوات') {
        return btns[i];
      }
    }
    return null;
  }

  function findSubViewBackButton() {
    var mainEl = document.querySelector('main');
    if (!mainEl) return null;
    var btns = mainEl.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (!isVisible(b)) continue;
      if (b.closest && b.closest('.salim-nav-dock-wrap, nav.salim-nav-dock')) continue;
      var txt = (b.textContent || '').trim();
      var title = (b.getAttribute('title') || '').trim();
      if (
        txt === 'رجوع' ||
        txt === 'العودة' ||
        txt === 'رجوع للإعدادات' ||
        txt === 'رجوع للقنوات' ||
        title === 'رجوع' ||
        title === 'العودة'
      ) {
        return b;
      }
    }
    return null;
  }

  function findTopModalAndCloseButton() {
    // Pick the topmost visible fixed modal overlay (z-50 / z-60 / custom modal backdrops)
    var candidates = document.querySelectorAll(
      '.hp-quick-menu-backdrop, .salim-ad-admin-backdrop, .sami-modal-backdrop, div.fixed.inset-0'
    );
    var topModal = null;
    var topZ = -1;

    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (!isVisible(el)) continue;
      // Ignore decorative wallpapers/backdrops that don't capture clicks
      if (el.getAttribute('aria-hidden') === 'true') continue;
      var cs = null;
      try {
        cs = window.getComputedStyle(el);
      } catch (_) {}
      if (cs && cs.pointerEvents === 'none') continue;
      var cls = String(el.className || '');
      if (cls.indexOf('salim-app-bg') !== -1 || cls.indexOf('salim-channels-backdrop') !== -1) continue;
      // Must have interactive content or a high z-index
      var z = cs ? parseInt(cs.zIndex, 10) : 0;
      if (!isFinite(z)) z = 0;
      if (z < 40 && cls.indexOf('backdrop') === -1) continue;
      if (z >= topZ) {
        topZ = z;
        topModal = el;
      }
    }

    if (!topModal) return null;

    var closeLabels = [
      'إغلاق المعاينة',
      'إغلاق',
      'لاحقاً',
      'لاحقًا',
      'إلغاء',
      'رجوع',
      '×',
      '✕',
      '✖',
      'x',
      'X',
    ];
    var btns = topModal.querySelectorAll('button');
    for (var bi = 0; bi < btns.length; bi++) {
      var b = btns[bi];
      if (!isVisible(b) || b.disabled) continue;
      var t = (b.textContent || '').trim();
      var aria = (b.getAttribute('aria-label') || '').trim();
      var title = (b.getAttribute('title') || '').trim();
      for (var li = 0; li < closeLabels.length; li++) {
        var lbl = closeLabels[li];
        if (t === lbl || aria === lbl || title === lbl || aria.indexOf('إغلاق') !== -1 || title.indexOf('إغلاق') !== -1) {
          return { modal: topModal, closeBtn: b, isMandatory: false };
        }
      }
    }

    // Modal is open with NO dismiss button (e.g., mandatory app update dialog) — block back exit safely
    return { modal: topModal, closeBtn: null, isMandatory: true };
  }

  function findHomeTabButton() {
    var btn = document.querySelector('[data-salim-tab="dashboard"]');
    if (isVisible(btn)) return btn;
    var nav = document.querySelector('nav.salim-nav-dock');
    if (nav) {
      var btns = nav.querySelectorAll('button');
      for (var i = 0; i < btns.length; i++) {
        var txt = (btns[i].textContent || '').trim();
        if (txt.indexOf('الرئيسية') !== -1) return btns[i];
      }
    }
    return null;
  }

  function tagLayoutElements() {
    // 1. Tag active chat room container (channel chat or private chat)
    var mainEl = document.querySelector('main');
    var inChat = false;
    if (mainEl) {
      var divs = mainEl.querySelectorAll('div.rounded-3xl.overflow-hidden');
      for (var i = 0; i < divs.length; i++) {
        var d = divs[i];
        var cls = String(d.className || '');
        if (cls.indexOf('flex-col') !== -1 && (cls.indexOf('100dvh') !== -1 || cls.indexOf('100vh') !== -1)) {
          if (d.getAttribute('data-salim-chat-room') !== '1') {
            d.setAttribute('data-salim-chat-room', '1');
          }
          inChat = true;
        }
      }

      // 2. Tag Admin section tab bar so CSS keeps it sticky at the top on every subsection
      var grids = mainEl.querySelectorAll('div');
      for (var gi = 0; gi < grids.length; gi++) {
        var g = grids[gi];
        var gcls = String(g.className || '');
        if (gcls.indexOf('lg:grid-cols-6') !== -1 && gcls.indexOf('bg-[#0e1420]') !== -1) {
          if (g.getAttribute('data-salim-admin-tabs') !== '1') {
            g.setAttribute('data-salim-admin-tabs', '1');
          }
          break;
        }
      }
    }

    // Fallback detection for any open channel or private chat room
    if (!inChat && (document.querySelector('[data-salim-chat-ch]') || findChannelBackButton() || findActiveChatBackButton())) {
      inChat = true;
    }

    // 3. Body state classes for precise CSS scoping
    var tab = getActiveTabKey();
    var isLogin = !document.querySelector('.salim-nav-dock-wrap, nav.salim-nav-dock');
    var isDashboard = !isLogin && tab === 'dashboard' && !inChat && Boolean(document.querySelector('.salim-hp-shell'));

    document.body.classList.toggle('salim-on-dashboard', isDashboard);
    document.body.classList.toggle('salim-in-chat', !isLogin && inChat);
    document.body.classList.toggle('salim-on-admin', !isLogin && tab === 'admin');
  }

  function computeCurrentNavState() {
    var modalInfo = findTopModalAndCloseButton();
    if (modalInfo) return { key: 'modal', depth: 3 };
    if (findChannelBackButton()) return { key: 'channel_chat', depth: 2 };
    if (findActiveChatBackButton()) return { key: 'private_chat_room', depth: 2 };
    if (findPrivateInboxBackButton()) return { key: 'private_inbox', depth: 2 };
    var subBack = findSubViewBackButton();
    if (subBack) return { key: 'subview', depth: 2 };
    var tab = getActiveTabKey();
    if (tab && tab !== 'dashboard') return { key: 'tab:' + tab, depth: 1 };
    return { key: 'dashboard', depth: 0 };
  }

  function pushSyntheticEntry(stateKey) {
    try {
      if (!window.history || typeof window.history.pushState !== 'function') return;
      var payload = {};
      payload[HISTORY_FLAG] = stateKey;
      payload.depth = syntheticDepth + 1;
      window.history.pushState(payload, '');
      syntheticDepth += 1;
    } catch (_) {}
  }

  function popSyntheticEntryQuietly() {
    try {
      if (syntheticDepth <= 0 || !window.history || typeof window.history.back !== 'function') return;
      syntheticDepth -= 1;
      suppressPopCount += 1;
      if (suppressPopTimer) window.clearTimeout(suppressPopTimer);
      suppressPopTimer = window.setTimeout(function () {
        suppressPopCount = 0;
        suppressPopTimer = 0;
      }, 350);
      window.history.back();
    } catch (_) {}
  }

  function syncNavigationState() {
    tagLayoutElements();
    var isLogin = !document.querySelector('.salim-nav-dock-wrap, nav.salim-nav-dock');
    if (isLogin) {
      lastStateKey = 'login';
      return;
    }
    var st = computeCurrentNavState();
    if (!initialized) {
      initialized = true;
      lastStateKey = st.key;
      if (st.depth > 0 && syntheticDepth === 0) {
        pushSyntheticEntry(st.key);
      }
      return;
    }
    if (handlingBack) {
      lastStateKey = st.key;
      return;
    }
    if (st.key !== lastStateKey) {
      var prevKey = lastStateKey;
      lastStateKey = st.key;
      // Push a history entry whenever user moves into a modal, chat, inbox, subview, or non-home tab
      if (st.depth > 0) {
        var shouldPush =
          prevKey === 'dashboard' ||
          prevKey === 'login' ||
          (st.key === 'modal' && prevKey !== 'modal') ||
          ((st.key === 'channel_chat' || st.key === 'private_chat_room' || st.key === 'private_inbox' || st.key === 'subview') &&
            prevKey.indexOf('tab:') === 0) ||
          (st.key === 'private_chat_room' && prevKey === 'private_inbox');
        if (shouldPush) {
          pushSyntheticEntry(st.key);
        }
      }
    }
  }

  function scheduleSync() {
    if (syncTimer) return;
    syncTimer = window.setTimeout(function () {
      syncTimer = 0;
      syncNavigationState();
    }, 60);
  }

  function performBackStep() {
    // 0. Dismiss open Telegram composer popups (attachment menu / sticker picker) first
    if (typeof window.__samiCloseStickerPicker === 'function') {
      try {
        if (window.__samiCloseStickerPicker()) return true;
      } catch (_) {}
    }
    if (typeof window.__samiCloseComposerAttachMenu === 'function') {
      try {
        if (window.__samiCloseComposerAttachMenu()) return true;
      } catch (_) {}
    }

    // 1. Dismiss topmost modal (unless mandatory update dialog)
    var modalInfo = findTopModalAndCloseButton();
    if (modalInfo) {
      if (modalInfo.isMandatory) {
        return true; // Consume Back press so user cannot bypass mandatory update
      }
      if (modalInfo.closeBtn) {
        safeClick(modalInfo.closeBtn);
        return true;
      }
      return true;
    }

    // 2. Exit active Channel chat back to Channels list
    var chBack = findChannelBackButton();
    if (chBack) {
      safeClick(chBack);
      return true;
    }

    // 3. Exit active Private chat room back to inbox or Channels list
    var chatBack = findActiveChatBackButton();
    if (chatBack) {
      safeClick(chatBack);
      return true;
    }

    // 4. Exit Private inbox back to Channels list
    var inboxBack = findPrivateInboxBackButton();
    if (inboxBack) {
      safeClick(inboxBack);
      return true;
    }

    // 5. Exit any sub-view with an explicit back button (e.g. Trade Guide in Settings)
    var subBack = findSubViewBackButton();
    if (subBack) {
      safeClick(subBack);
      return true;
    }

    // 6. On any non-home tab, return to Home (dashboard)
    var activeTab = getActiveTabKey();
    if (activeTab && activeTab !== 'dashboard') {
      var homeBtn = findHomeTabButton();
      if (homeBtn) {
        safeClick(homeBtn);
        return true;
      }
    }

    // 7. Already on Home screen with nothing open -> allow OS to minimize/exit
    return false;
  }

  function handleHardwareBack() {
    if (handlingBack) return true;
    handlingBack = true;
    var didHandle = false;
    try {
      didHandle = performBackStep();
      if (didHandle && syntheticDepth > 0) {
        popSyntheticEntryQuietly();
      }
    } catch (_) {
      didHandle = false;
    }
    window.setTimeout(function () {
      handlingBack = false;
      syncNavigationState();
    }, 120);
    return didHandle;
  }

  function onPopState() {
    if (suppressPopCount > 0) {
      suppressPopCount -= 1;
      return;
    }
    if (syntheticDepth > 0) {
      syntheticDepth -= 1;
    }
    if (handlingBack) return;
    handlingBack = true;
    var didHandle = false;
    try {
      didHandle = performBackStep();
    } catch (_) {
      didHandle = false;
    }
    // If we stepped back to another non-home layer (e.g. channel -> channels list), keep 1 synthetic guard for next Back press
    window.setTimeout(function () {
      handlingBack = false;
      syncNavigationState();
      if (didHandle) {
        var nextSt = computeCurrentNavState();
        if (nextSt.depth > 0 && syntheticDepth === 0) {
          pushSyntheticEntry(nextSt.key);
        }
      }
    }, 120);
  }

  // Expose global hook for Android MainActivity OnBackPressedCallback
  window.__samiHandleHardwareBack = handleHardwareBack;
  window.__samiSyncNavigation = syncNavigationState;

  window.addEventListener('popstate', onPopState);
  window.addEventListener('salim_bottom_nav_ready', scheduleSync);

  function boot() {
    syncNavigationState();
    try {
      var isNoiseMutation = function (mut) {
        var t = mut && mut.target;
        if (!t || t.nodeType !== 1 || !t.closest) return false;
        return Boolean(
          t.closest('.salim-ad-carousel-shell') ||
          t.closest('.salim-ch-electric-slot') ||
          t.closest('.salim-electric-canvas') ||
          t.closest('.salim-ch-filigree-layer') ||
          t.closest('.salim-vault-filigree-layer') ||
          t.closest('.salim-pm-filigree-layer') ||
          t.closest('.salim-ch-unread-badge') ||
          t.closest('.salim-nav-traveler')
        );
      };
      var observer = new MutationObserver(function (muts) {
        if (muts && muts.length) {
          var relevant = false;
          for (var i = 0; i < muts.length; i++) {
            if (!isNoiseMutation(muts[i])) {
              relevant = true;
              break;
            }
          }
          if (!relevant) return;
        }
        scheduleSync();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    } catch (_) {}
    document.addEventListener(
      'click',
      function (ev) {
        try {
          var t = ev && ev.target;
          if (t && t.closest) {
            var adminTabBtn = t.closest('[data-salim-admin-tabs="1"] > button');
            if (adminTabBtn && window.scrollY > 100) {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }
        } catch (_) {}
        scheduleSync();
      },
      true
    );
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
