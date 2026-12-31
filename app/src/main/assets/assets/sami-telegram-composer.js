/**
 * Salim Telegram-Style Chat Composer Enhancer
 * - Upgrades both Channel Chat and Private Chat composers into a spacious Telegram-style pill bar
 * - Folds Gallery / Camera / File buttons into a smooth floating popup sheet (keeps DOM nodes intact for React)
 * - Keeps the Owner/salim00 Trade Signal button visible right inside the pill
 * - Switches the single circular action button smoothly between Mic (empty) and Send (text/attachment/edit)
 * - Fixes Enter key to insert a newline and expand smoothly instead of sending (Ctrl/Cmd+Enter sends on desktop)
 * - Smoothly auto-expands the textarea up to 160px with zero layout jump
 */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var ENH_ATTR = 'data-sami-tg';
  var MIN_HEIGHT = 40;
  var MAX_HEIGHT = 160;
  var activeAttachMenu = null;
  var activeAttachBtn = null;

  function makeSvg(paths, viewBox) {
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', viewBox || '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    for (var i = 0; i < paths.length; i++) {
      var spec = paths[i];
      var el = document.createElementNS(NS, spec.tag || 'path');
      var keys = Object.keys(spec);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (key === 'tag') continue;
        el.setAttribute(key, spec[key]);
      }
      svg.appendChild(el);
    }
    return svg;
  }

  function createPaperclipSvg() {
    return makeSvg([
      {
        d: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48',
      },
    ]);
  }

  function createMicSvg() {
    return makeSvg([
      { d: 'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z' },
      { d: 'M19 10v2a7 7 0 0 1-14 0v-2' },
      { tag: 'line', x1: '12', y1: '19', x2: '12', y2: '23' },
      { tag: 'line', x1: '8', y1: '23', x2: '16', y2: '23' },
    ]);
  }

  function createGallerySvg() {
    return makeSvg([
      { tag: 'rect', x: '3', y: '3', width: '18', height: '18', rx: '3', ry: '3' },
      { tag: 'circle', cx: '8.5', cy: '8.5', r: '1.5' },
      { d: 'M21 15l-5-5L5 21' },
    ]);
  }

  function createCameraSvg() {
    return makeSvg([
      { d: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z' },
      { tag: 'circle', cx: '12', cy: '13', r: '4' },
    ]);
  }

  function createFileSvg() {
    return makeSvg([
      { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' },
      { tag: 'polyline', points: '14 2 14 8 20 8' },
      { tag: 'line', x1: '12', y1: '18', x2: '12', y2: '12' },
      { tag: 'line', x1: '9', y1: '15', x2: '15', y2: '15' },
    ]);
  }

  function classifyRowButtons(row) {
    var result = {
      galleryBtn: null,
      cameraBtn: null,
      fileBtn: null,
      micBtn: null,
      submitBtn: null,
    };
    var btns = row.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (b.getAttribute(ENH_ATTR) === '1' || b.classList.contains('salim-trade-tpl-btn')) continue;
      if (b.getAttribute('type') === 'submit') {
        result.submitBtn = b;
        continue;
      }
      var title = String(b.getAttribute('title') || '');
      if (title.indexOf('معرض') !== -1 || title.indexOf('صورة من') !== -1) {
        result.galleryBtn = b;
      } else if (title.indexOf('كاميرا') !== -1 || title.indexOf('التقاط') !== -1) {
        result.cameraBtn = b;
      } else if (title.indexOf('ملف') !== -1 || title.indexOf('مستند') !== -1) {
        result.fileBtn = b;
      } else if (title.indexOf('صوتية') !== -1 || title.indexOf('تسجيل') !== -1) {
        result.micBtn = b;
      }
    }
    return result;
  }

  function closeAttachMenu() {
    var hadOpen = Boolean(activeAttachMenu);
    if (activeAttachMenu && activeAttachMenu.parentNode) {
      activeAttachMenu.parentNode.removeChild(activeAttachMenu);
    }
    if (activeAttachBtn) {
      activeAttachBtn.classList.remove('is-open');
      activeAttachBtn.setAttribute('aria-expanded', 'false');
    }
    activeAttachMenu = null;
    activeAttachBtn = null;
    return hadOpen;
  }

  // Exposed so Android hardware Back button closes the attachment popup before leaving the chat
  window.__samiCloseComposerAttachMenu = closeAttachMenu;

  function openAttachMenu(row, attachBtn) {
    if (activeAttachBtn === attachBtn && activeAttachMenu) {
      closeAttachMenu();
      return;
    }
    closeAttachMenu();
    if (typeof window.__samiCloseStickerPicker === 'function') {
      try {
        window.__samiCloseStickerPicker();
      } catch (_) {}
    }

    var refs = classifyRowButtons(row);
    var items = [];
    if (refs.galleryBtn) {
      items.push({ label: 'المعرض', cls: 'is-gallery', icon: createGallerySvg, target: refs.galleryBtn });
    }
    if (refs.cameraBtn) {
      items.push({ label: 'الكاميرا', cls: 'is-camera', icon: createCameraSvg, target: refs.cameraBtn });
    }
    if (refs.fileBtn) {
      items.push({ label: 'ملف', cls: 'is-file', icon: createFileSvg, target: refs.fileBtn });
    }
    if (items.length === 0) return;

    var menu = document.createElement('div');
    menu.className = 'sami-tg-attach-menu';
    menu.setAttribute(ENH_ATTR, '1');
    menu.setAttribute('role', 'menu');

    for (var i = 0; i < items.length; i++) {
      (function (item) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sami-tg-attach-item';
        btn.setAttribute('role', 'menuitem');

        var circle = document.createElement('span');
        circle.className = 'sami-tg-attach-circle ' + item.cls;
        circle.appendChild(item.icon());

        var lbl = document.createElement('span');
        lbl.textContent = item.label;

        btn.appendChild(circle);
        btn.appendChild(lbl);
        btn.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          closeAttachMenu();
          if (item.target && !item.target.disabled) {
            item.target.click();
          }
        });
        menu.appendChild(btn);
      })(items[i]);
    }

    row.appendChild(menu);
    attachBtn.classList.add('is-open');
    attachBtn.setAttribute('aria-expanded', 'true');
    activeAttachMenu = menu;
    activeAttachBtn = attachBtn;
  }

  function autoResizeTextarea(ta) {
    if (!ta) return;
    if (!ta.value) {
      if (ta.style.height !== MIN_HEIGHT + 'px') {
        ta.style.height = MIN_HEIGHT + 'px';
      }
      ta.style.overflowY = 'hidden';
      return;
    }

    var prevHeight = ta.style.height || MIN_HEIGHT + 'px';
    var prevTransition = ta.style.transition;
    ta.style.transition = 'none';
    ta.style.height = MIN_HEIGHT + 'px';
    var measured = ta.scrollHeight || MIN_HEIGHT;
    var target = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, measured));
    var targetPx = target + 'px';

    if (prevHeight !== targetPx) {
      ta.style.height = prevHeight;
      void ta.offsetHeight;
      ta.style.transition = prevTransition || '';
      ta.style.height = targetPx;
    } else {
      ta.style.height = targetPx;
      ta.style.transition = prevTransition || '';
    }
    ta.style.overflowY = measured > MAX_HEIGHT ? 'auto' : 'hidden';
  }

  function isEditPlaceholder(ta, submitBtn) {
    var ph = String((ta && ta.getAttribute('placeholder')) || '');
    if (ph.indexOf('التعديل') !== -1) return true;
    var txt = String((submitBtn && submitBtn.textContent) || '');
    return txt.indexOf('حفظ') !== -1;
  }

  function syncRowState(row) {
    var ta = row.querySelector('textarea');
    var refs = classifyRowButtons(row);
    var submitBtn = refs.submitBtn;
    if (!ta || !submitBtn) return;

    var hasText = String(ta.value || '').trim().length > 0;
    var isEditing = isEditPlaceholder(ta, submitBtn);
    var canSend = !submitBtn.disabled || hasText;
    var hasMic = Boolean(refs.micBtn);
    var showSend = hasText || isEditing || (!hasMic && canSend) || (hasMic && !submitBtn.disabled);

    if (isEditing) {
      row.classList.add('is-edit-mode');
    } else {
      row.classList.remove('is-edit-mode');
    }

    if (showSend || !hasMic) {
      row.classList.add('is-send-mode');
      row.classList.remove('is-mic-mode');
    } else {
      row.classList.add('is-mic-mode');
      row.classList.remove('is-send-mode');
    }

    var attachBtn = row.querySelector('.sami-tg-attach-btn');
    if (attachBtn) {
      var hasAnyAttach = Boolean(refs.galleryBtn || refs.cameraBtn || refs.fileBtn);
      attachBtn.style.display = hasAnyAttach ? '' : 'none';
      var anyEnabled =
        (refs.galleryBtn && !refs.galleryBtn.disabled) ||
        (refs.cameraBtn && !refs.cameraBtn.disabled) ||
        (refs.fileBtn && !refs.fileBtn.disabled);
      attachBtn.disabled = Boolean(ta.disabled || !anyEnabled);
    }

    var proxyMicBtn = row.querySelector('.sami-tg-mic-btn');
    if (proxyMicBtn) {
      proxyMicBtn.disabled = Boolean(!refs.micBtn || refs.micBtn.disabled || ta.disabled);
    }

    autoResizeTextarea(ta);
  }

  function enhanceComposerForm(form) {
    if (!form) return;
    var ta = form.querySelector('textarea');
    if (!ta) return;
    var row = ta.parentElement;
    if (!row) return;

    var refs = classifyRowButtons(row);
    // Only enhance chat rows that actually have a submit button
    if (!refs.submitBtn) return;

    if (!form.classList.contains('sami-tg-form')) {
      form.classList.add('sami-tg-form');
    }
    if (!row.classList.contains('sami-tg-row')) {
      row.classList.add('sami-tg-row');
    }

    // Tell Android/iOS soft keyboards to show the Newline (↵) key instead of Send
    if (ta.getAttribute('enterkeyhint') !== 'enter') {
      ta.setAttribute('enterkeyhint', 'enter');
    }

    // Shorten overly long placeholder slightly on narrow screens so it sits cleanly on 1 line
    if (!ta.getAttribute('data-sami-tg-bound')) {
      ta.setAttribute('data-sami-tg-bound', '1');
      var queueRowSync = function () {
        window.requestAnimationFrame(function () {
          syncRowState(row);
        });
      };
      ta.addEventListener('input', queueRowSync);
      ta.addEventListener('change', queueRowSync);
      ta.addEventListener('focus', function () {
        closeAttachMenu();
      });
    }

    if (!form.getAttribute('data-sami-tg-submit')) {
      form.setAttribute('data-sami-tg-submit', '1');
      form.addEventListener('submit', function () {
        closeAttachMenu();
        window.setTimeout(function () {
          syncRowState(row);
        }, 60);
        window.setTimeout(function () {
          syncRowState(row);
        }, 180);
      });
    }

    // Mark original bulky icon buttons as folded (kept in DOM for React & salim-trade-template.js)
    var foldTargets = [refs.galleryBtn, refs.cameraBtn, refs.fileBtn, refs.micBtn];
    for (var f = 0; f < foldTargets.length; f++) {
      if (foldTargets[f] && foldTargets[f].getAttribute('data-sami-tg-folded') !== '1') {
        foldTargets[f].setAttribute('data-sami-tg-folded', '1');
      }
    }

    // Inject sleek Telegram-style paperclip button once
    if (!row.querySelector('.sami-tg-attach-btn')) {
      var attachBtn = document.createElement('button');
      attachBtn.type = 'button';
      attachBtn.className = 'sami-tg-attach-btn';
      attachBtn.setAttribute(ENH_ATTR, '1');
      attachBtn.setAttribute('aria-label', 'إرفاق صورة أو ملف');
      attachBtn.setAttribute('aria-expanded', 'false');
      attachBtn.title = 'إرفاق صورة أو كاميرا أو ملف';
      attachBtn.appendChild(createPaperclipSvg());
      attachBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        openAttachMenu(row, attachBtn);
      });
      row.appendChild(attachBtn);
    }

    // Inject circular Mic proxy button once
    if (!row.querySelector('.sami-tg-mic-btn')) {
      var proxyMic = document.createElement('button');
      proxyMic.type = 'button';
      proxyMic.className = 'sami-tg-mic-btn';
      proxyMic.setAttribute(ENH_ATTR, '1');
      proxyMic.setAttribute('aria-label', 'تسجيل رسالة صوتية');
      proxyMic.title = 'تسجيل رسالة صوتية';
      proxyMic.appendChild(createMicSvg());
      proxyMic.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        closeAttachMenu();
        var latestRefs = classifyRowButtons(row);
        if (latestRefs.micBtn && !latestRefs.micBtn.disabled) {
          latestRefs.micBtn.click();
        }
      });
      row.appendChild(proxyMic);
    }

    syncRowState(row);
  }

  function scanAndEnhanceAll() {
    var forms = document.querySelectorAll('[data-salim-chat-room="1"] form');
    for (var i = 0; i < forms.length; i++) {
      enhanceComposerForm(forms[i]);
    }
    // Fallback if attribute hasn't been stamped yet by sami-navigation.js
    if (forms.length === 0) {
      var chMsgs = document.querySelector('[data-salim-chat-ch]');
      if (chMsgs && chMsgs.parentElement) {
        var chForms = chMsgs.parentElement.querySelectorAll('form');
        for (var j = 0; j < chForms.length; j++) {
          enhanceComposerForm(chForms[j]);
        }
      }
    }
  }

  // Capture-phase Enter handler: plain Enter inserts a newline (never sends!); Ctrl/Cmd+Enter sends on desktop
  document.addEventListener(
    'keydown',
    function (ev) {
      var target = ev.target;
      if (!target || target.tagName !== 'TEXTAREA') return;
      var form = target.closest && target.closest('form.sami-tg-form');
      if (!form) return;

      if (ev.key === 'Escape' && activeAttachMenu) {
        closeAttachMenu();
        return;
      }

      if (ev.key !== 'Enter') return;

      if (ev.ctrlKey || ev.metaKey) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        var sendBtn = form.querySelector('button[type="submit"]');
        if (sendBtn && !sendBtn.disabled) {
          sendBtn.click();
        }
        return;
      }

      // Plain Enter (and Shift+Enter): block React's submit handler so the textarea adds a newline naturally!
      ev.stopImmediatePropagation();
      var row = target.parentElement;
      window.setTimeout(function () {
        if (row) syncRowState(row);
      }, 0);
    },
    true
  );

  // Close attachment popup when tapping anywhere outside
  document.addEventListener(
    'click',
    function (ev) {
      if (!activeAttachMenu) return;
      var t = ev.target;
      if (t && t.closest && (t.closest('.sami-tg-attach-menu') || t.closest('.sami-tg-attach-btn'))) {
        return;
      }
      closeAttachMenu();
    },
    true
  );

  var rafId = 0;
  function scheduleScan() {
    if (rafId) return;
    rafId = window.requestAnimationFrame(function () {
      rafId = 0;
      scanAndEnhanceAll();
    });
  }

  function init() {
    scanAndEnhanceAll();
    try {
      var root = document.getElementById('root') || document.body;
      var obs = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var t = muts[i].target;
          if (t && t.nodeType === 1 && t.closest) {
            if (
              t.closest('.salim-nav-dock-wrap') ||
              t.closest('.salim-ad-carousel-shell') ||
              t.closest('.sami-tg-attach-menu') ||
              t.closest('.sami-stk-picker') ||
              t.closest('.sami-stk-msg-wrap') ||
              t.closest('.sami-stk-reply-preview')
            ) {
              continue;
            }
          }
          scheduleScan();
          return;
        }
      });
      obs.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['disabled', 'placeholder'],
      });
    } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
