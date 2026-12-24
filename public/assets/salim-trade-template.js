// Quick Trade Signal Template Builder (exclusively for Owner Salim & salim00 inside Channel Chats)
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var BTN_CLASS = 'salim-trade-tpl-btn';
  var MODAL_ID = 'salim-trade-tpl-modal';
  var LAST_PREFS_KEY = 'salim_trade_tpl_prefs_v1';

  var DEFAULT_SYMBOLS = [
    'XAUUSD',
    'XAGUSD',
    'BTCUSD',
    'النفط',
    'USOIL',
    'EURUSD',
    'GBPUSD',
    'US30',
    'NAS100',
    'ETHUSD',
    'USDJPY',
  ];

  var state = {
    symbol: 'XAUUSD',
    customSymbol: '',
    direction: 'SELL',
    entry: '',
    tp1: '',
    tp2: '',
    tp3: '',
    includeOpen: true,
    stop: '',
    activeComposer: null,
  };

  try {
    var savedRaw = localStorage.getItem(LAST_PREFS_KEY);
    if (savedRaw) {
      var saved = JSON.parse(savedRaw);
      if (saved && typeof saved.symbol === 'string' && saved.symbol.trim()) {
        state.symbol = saved.symbol.trim();
      }
      if (saved && (saved.direction === 'BUY' || saved.direction === 'SELL')) {
        state.direction = saved.direction;
      }
      if (saved && typeof saved.includeOpen === 'boolean') {
        state.includeOpen = saved.includeOpen;
      }
    }
  } catch (_) {}

  function persistPrefs() {
    try {
      localStorage.setItem(
        LAST_PREFS_KEY,
        JSON.stringify({
          symbol: state.symbol,
          direction: state.direction,
          includeOpen: state.includeOpen,
        })
      );
    } catch (_) {}
  }

  function isAuthorizedUser() {
    try {
      var raw = localStorage.getItem('sami_auth_user_session');
      if (!raw) return false;
      var sess = JSON.parse(raw);
      if (!sess || sess.isGuest) return false;
      var id = Number(sess.id || 0);
      var uname = String(sess.username || '').trim().toLowerCase();
      var role = String(sess.role || '').trim().toLowerCase();
      if (id >= 9000000) return false;
      // Only main Owner (id === 1 / Salim) and salim00 (id === 77)
      if (id === 1) return true;
      if (id === 77 || uname === 'salim00') return true;
      // Explicitly deny Salim0 (id === 76) and other restricted admins
      if (id === 76 || uname === 'salim0' || sess.isRestrictedAdmin) return false;
      if (role === 'owner' && uname === 'salim') return true;
      return false;
    } catch (_) {
      return false;
    }
  }

  function normalizeNumberInput(raw) {
    var str = String(raw || '');
    // Convert Arabic-Indic and Eastern Arabic numerals to ASCII digits
    str = str
      .replace(/[\u0660-\u0669]/g, function (d) {
        return String(d.charCodeAt(0) - 0x0660);
      })
      .replace(/[\u06F0-\u06F9]/g, function (d) {
        return String(d.charCodeAt(0) - 0x06f0);
      })
      .replace(/[\u060C,]/g, '.')
      .replace(/[^0-9.]/g, '');
    // Keep only first decimal point
    var firstDot = str.indexOf('.');
    if (firstDot !== -1) {
      str =
        str.slice(0, firstDot + 1) +
        str.slice(firstDot + 1).replace(/\./g, '');
    }
    return str.slice(0, 20);
  }

  function getActiveSymbol() {
    var custom = String(state.customSymbol || '')
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .trim()
      .slice(0, 24);
    if (custom) return custom;
    return String(state.symbol || 'XAUUSD').trim() || 'XAUUSD';
  }

  function getSymbolEmoji(rawSym) {
    var s = String(rawSym || '').trim();
    var u = s.toUpperCase();
    if (u.indexOf('XAU') !== -1 || u.indexOf('GOLD') !== -1 || s.indexOf('ذهب') !== -1) {
      return '\uD83E\uDE99'; // 🪙 Gold coin
    }
    if (u.indexOf('XAG') !== -1 || u.indexOf('SILVER') !== -1 || s.indexOf('فض') !== -1) {
      return '\u26AA'; // ⚪ Silver circle
    }
    if (u.indexOf('BTC') !== -1 || s.indexOf('بيتكوين') !== -1 || s.indexOf('بتكوين') !== -1) {
      return '\uD83D\uDFE0'; // 🟠 Bitcoin orange
    }
    if (u.indexOf('ETH') !== -1 || s.indexOf('إيث') !== -1 || s.indexOf('ايث') !== -1) {
      return '\uD83D\uDC8E'; // 💎 Ethereum
    }
    if (
      u.indexOf('OIL') !== -1 ||
      u.indexOf('WTI') !== -1 ||
      u.indexOf('BRENT') !== -1 ||
      s.indexOf('نفط') !== -1 ||
      s.indexOf('بترول') !== -1
    ) {
      return '\uD83D\uDEE2\uFE0F'; // 🛢️ Oil drum
    }
    if (u.indexOf('GAS') !== -1 || u.indexOf('NGAS') !== -1 || s.indexOf('غاز') !== -1) {
      return '\uD83D\uDD25'; // 🔥 Natural gas
    }
    if (u.indexOf('EUR') !== -1) return '\uD83D\uDCB6'; // 💶 Euro
    if (u.indexOf('GBP') !== -1) return '\uD83D\uDCB7'; // 💷 Pound
    if (u.indexOf('JPY') !== -1) return '\uD83D\uDCB4'; // 💴 Yen
    if (u.indexOf('NAS') !== -1 || u.indexOf('NDX') !== -1 || u.indexOf('US100') !== -1) {
      return '\uD83D\uDCBB'; // 💻 Nasdaq / tech
    }
    if (u.indexOf('US30') !== -1 || u.indexOf('DOW') !== -1) {
      return '\uD83C\uDFDB\uFE0F'; // 🏛️ Dow Jones
    }
    if (u.indexOf('SPX') !== -1 || u.indexOf('US500') !== -1) {
      return '\uD83D\uDCCA'; // 📊 S&P 500
    }
    if (u.indexOf('USD') !== -1) return '\uD83D\uDCB5'; // 💵 Dollar
    return '\uD83D\uDCB9'; // 💹 Market chart
  }

  function formatTradeMessage() {
    var sym = getActiveSymbol();
    var symEmoji = getSymbolEmoji(sym);
    var dir = state.direction === 'BUY' ? 'BUY' : 'SELL';
    var entry = normalizeNumberInput(state.entry).trim();
    var tp1 = normalizeNumberInput(state.tp1).trim();
    var tp2 = normalizeNumberInput(state.tp2).trim();
    var tp3 = normalizeNumberInput(state.tp3).trim();
    var stop = normalizeNumberInput(state.stop).trim();

    var tps = [];
    if (tp1) tps.push('Tp 1 : ' + tp1);
    if (tp2) tps.push('Tp 2 : ' + tp2);
    if (tp3) tps.push('Tp 3 : ' + tp3);

    var headerPrice = entry ? ' ' + entry : '';
    var lines = [];

    lines.push(sym + ' ' + dir + ' NOW' + headerPrice + ' ' + symEmoji);
    if (tps.length > 0) {
      for (var i = 0; i < tps.length; i++) {
        lines.push(tps[i]);
      }
      if (state.includeOpen) {
        lines.push('Tp    : open');
      }
      if (stop) {
        lines.push('Stop : ' + stop);
      }
    } else if (stop) {
      lines.push('Sl : ' + stop);
    }

    return lines.join('\n');
  }

  function getOpenChannelRoot() {
    var msgList = document.querySelector('[data-salim-chat-ch]');
    if (!msgList) return null;
    var chId = String(msgList.getAttribute('data-salim-chat-ch') || '').trim();
    if (!chId) return null;
    // Walk up to the channel chat card container
    var root = msgList.parentElement;
    return root || null;
  }

  function findChannelAttachButton(chatRoot) {
    if (!chatRoot) return null;
    var buttons = chatRoot.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      var title = String(buttons[i].getAttribute('title') || '');
      if (title.indexOf('إرفاق ملف') !== -1 || title.indexOf('مستند') !== -1) {
        return buttons[i];
      }
    }
    return null;
  }

  function findChannelTextarea(chatRoot) {
    if (!chatRoot) return null;
    var ta = chatRoot.querySelector('textarea');
    return ta || null;
  }

  function findChannelSendButton(chatRoot) {
    if (!chatRoot) return null;
    return chatRoot.querySelector('form button[type="submit"], button[type="submit"]');
  }

  function applyTextToComposer(text, autoSend) {
    var chatRoot = state.activeComposer || getOpenChannelRoot();
    if (!chatRoot) return false;
    var ta = findChannelTextarea(chatRoot);
    if (!ta) return false;

    try {
      var proto = window.HTMLTextAreaElement && window.HTMLTextAreaElement.prototype;
      var desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
      if (desc && typeof desc.set === 'function') {
        desc.set.call(ta, text);
      } else {
        ta.value = text;
      }
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (_) {
      ta.value = text;
    }

    // Auto-grow height nicely for multi-line trade template
    try {
      ta.style.height = 'auto';
      ta.style.height = Math.min(140, Math.max(42, ta.scrollHeight || 96)) + 'px';
    } catch (_) {}

    closeModal();

    if (autoSend) {
      setTimeout(function () {
        var sendBtn = findChannelSendButton(chatRoot);
        if (sendBtn && !sendBtn.disabled) {
          sendBtn.click();
        } else {
          try {
            ta.focus();
          } catch (_) {}
        }
      }, 90);
    } else {
      setTimeout(function () {
        try {
          ta.focus();
          if (typeof ta.setSelectionRange === 'function') {
            var len = ta.value.length;
            ta.setSelectionRange(len, len);
          }
        } catch (_) {}
      }, 60);
    }

    return true;
  }

  function closeModal() {
    var existing = document.getElementById(MODAL_ID);
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  function createSignalIconSvg() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.1');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('class', 'w-4 h-4 sm:w-5 sm:h-5');

    var p1 = document.createElementNS(ns, 'path');
    p1.setAttribute('d', 'M3 17l6-6 4 4 7-8');
    svg.appendChild(p1);

    var p2 = document.createElementNS(ns, 'path');
    p2.setAttribute('d', 'M14 7h6v6');
    svg.appendChild(p2);

    return svg;
  }

  function openModal(chatRoot) {
    if (!isAuthorizedUser()) return;
    closeModal();
    state.activeComposer = chatRoot || getOpenChannelRoot();

    var backdrop = document.createElement('div');
    backdrop.id = MODAL_ID;
    backdrop.className = 'salim-tpl-backdrop';
    backdrop.dir = 'rtl';
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeModal();
    });

    var card = document.createElement('div');
    card.className = 'salim-tpl-card';
    card.addEventListener('click', function (e) {
      e.stopPropagation();
    });

    // Header
    var header = document.createElement('div');
    header.className = 'salim-tpl-header';

    var titleWrap = document.createElement('div');
    titleWrap.className = 'salim-tpl-title-wrap';
    var hTitle = document.createElement('div');
    hTitle.className = 'salim-tpl-title';
    hTitle.textContent = 'قالب توصية صفقة';
    var hSub = document.createElement('div');
    hSub.className = 'salim-tpl-subtitle';
    hSub.textContent = 'اختر العملة ثم اضغط Enter للتنقل السريع بين الأسعار';
    titleWrap.appendChild(hTitle);
    titleWrap.appendChild(hSub);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'salim-tpl-close';
    closeBtn.setAttribute('aria-label', 'إغلاق');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', closeModal);

    header.appendChild(titleWrap);
    header.appendChild(closeBtn);
    card.appendChild(header);

    // Body
    var body = document.createElement('div');
    body.className = 'salim-tpl-body';

    // Symbols label + chips
    var symLabel = document.createElement('div');
    symLabel.className = 'salim-tpl-label';
    symLabel.textContent = 'العملة / الأصل';
    body.appendChild(symLabel);

    var chipsGrid = document.createElement('div');
    chipsGrid.className = 'salim-tpl-chips';

    var chipBtns = [];
    var customInput = document.createElement('input');
    customInput.type = 'text';
    customInput.className = 'salim-tpl-custom-sym';
    customInput.placeholder = 'عملة أخرى...';
    customInput.maxLength = 24;
    customInput.value = state.customSymbol;
    customInput.setAttribute('autocomplete', 'off');

    // Declare inputs early for focus chaining
    var entryInput, tp1Input, tp2Input, tp3Input, stopInput, previewEl, openCheck, feedbackEl;

    function updatePreview() {
      if (previewEl) {
        previewEl.textContent = formatTradeMessage();
      }
    }

    function syncSymbolUI() {
      var hasCustom = Boolean(String(state.customSymbol || '').trim());
      for (var c = 0; c < chipBtns.length; c++) {
        var btn = chipBtns[c];
        var active = !hasCustom && btn.getAttribute('data-sym') === state.symbol;
        btn.classList.toggle('is-active', active);
      }
    }

    for (var s = 0; s < DEFAULT_SYMBOLS.length; s++) {
      (function (symName) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'salim-tpl-chip';
        chip.setAttribute('data-sym', symName);
        chip.textContent = getSymbolEmoji(symName) + ' ' + symName;
        chip.addEventListener('click', function () {
          state.symbol = symName;
          state.customSymbol = '';
          customInput.value = '';
          persistPrefs();
          syncSymbolUI();
          updatePreview();
        });
        chipBtns.push(chip);
        chipsGrid.appendChild(chip);
      })(DEFAULT_SYMBOLS[s]);
    }
    body.appendChild(chipsGrid);

    customInput.addEventListener('input', function () {
      state.customSymbol = customInput.value;
      syncSymbolUI();
      updatePreview();
    });
    body.appendChild(customInput);

    // Direction row
    var dirRow = document.createElement('div');
    dirRow.className = 'salim-tpl-dir-row';

    var buyBtn = document.createElement('button');
    buyBtn.type = 'button';
    buyBtn.className = 'salim-tpl-dir-btn salim-tpl-buy';
    buyBtn.textContent = 'BUY شراء';

    var sellBtn = document.createElement('button');
    sellBtn.type = 'button';
    sellBtn.className = 'salim-tpl-dir-btn salim-tpl-sell';
    sellBtn.textContent = 'SELL بيع';

    function syncDirUI() {
      buyBtn.classList.toggle('is-active', state.direction === 'BUY');
      sellBtn.classList.toggle('is-active', state.direction === 'SELL');
    }

    buyBtn.addEventListener('click', function () {
      state.direction = 'BUY';
      persistPrefs();
      syncDirUI();
      updatePreview();
      if (entryInput) entryInput.focus();
    });
    sellBtn.addEventListener('click', function () {
      state.direction = 'SELL';
      persistPrefs();
      syncDirUI();
      updatePreview();
      if (entryInput) entryInput.focus();
    });

    dirRow.appendChild(buyBtn);
    dirRow.appendChild(sellBtn);
    body.appendChild(dirRow);

    // Helper to build smart numeric field with Enter-to-next navigation
    function makeNumField(opts) {
      var wrap = document.createElement('div');
      wrap.className = 'salim-tpl-field' + (opts.full ? ' is-full' : '');

      var lbl = document.createElement('label');
      lbl.className = 'salim-tpl-field-label';
      lbl.textContent = opts.label;

      var inp = document.createElement('input');
      inp.type = 'text';
      inp.dir = 'ltr';
      inp.className = 'salim-tpl-input' + (opts.accent ? ' ' + opts.accent : '');
      inp.placeholder = opts.placeholder || '';
      inp.value = opts.initial || '';
      inp.setAttribute('inputmode', 'decimal');
      inp.setAttribute('pattern', '[0-9.,]*');
      inp.setAttribute('autocomplete', 'off');
      inp.setAttribute('autocorrect', 'off');
      inp.setAttribute('enterkeyhint', opts.enterHint || 'next');

      inp.addEventListener('input', function () {
        var cleaned = normalizeNumberInput(inp.value);
        if (inp.value !== cleaned) inp.value = cleaned;
        opts.onChange(cleaned);
        inp.classList.remove('is-invalid');
        updatePreview();
      });

      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.keyCode === 13) {
          e.preventDefault();
          if (typeof opts.onEnter === 'function') {
            opts.onEnter();
          }
        }
      });

      wrap.appendChild(lbl);
      wrap.appendChild(inp);
      return { wrap: wrap, input: inp };
    }

    // Entry field
    var entryField = makeNumField({
      label: 'سعر الدخول (Entry) *',
      placeholder: '3608',
      initial: state.entry,
      full: true,
      accent: 'is-entry',
      enterHint: 'next',
      onChange: function (v) {
        state.entry = v;
      },
      onEnter: function () {
        if (tp1Input) tp1Input.focus();
      },
    });
    entryInput = entryField.input;
    body.appendChild(entryField.wrap);

    // TP Grid
    var tpGrid = document.createElement('div');
    tpGrid.className = 'salim-tpl-tp-grid';

    var tp1Field = makeNumField({
      label: 'الهدف 1 (Tp 1)',
      placeholder: '3596',
      initial: state.tp1,
      enterHint: 'next',
      onChange: function (v) {
        state.tp1 = v;
      },
      onEnter: function () {
        if (tp2Input) tp2Input.focus();
      },
    });
    tp1Input = tp1Field.input;

    var tp2Field = makeNumField({
      label: 'الهدف 2 (Tp 2)',
      placeholder: '3580',
      initial: state.tp2,
      enterHint: 'next',
      onChange: function (v) {
        state.tp2 = v;
      },
      onEnter: function () {
        if (tp3Input) tp3Input.focus();
      },
    });
    tp2Input = tp2Field.input;

    var tp3Field = makeNumField({
      label: 'الهدف 3 (Tp 3)',
      placeholder: '3550',
      initial: state.tp3,
      enterHint: 'next',
      onChange: function (v) {
        state.tp3 = v;
      },
      onEnter: function () {
        if (stopInput) stopInput.focus();
      },
    });
    tp3Input = tp3Field.input;

    tpGrid.appendChild(tp1Field.wrap);
    tpGrid.appendChild(tp2Field.wrap);
    tpGrid.appendChild(tp3Field.wrap);
    body.appendChild(tpGrid);

    // Open TP toggle + Stop row
    var stopRow = document.createElement('div');
    stopRow.className = 'salim-tpl-stop-row';

    var stopField = makeNumField({
      label: 'وقف الخسارة (Stop / Sl)',
      placeholder: '3618',
      initial: state.stop,
      accent: 'is-stop',
      enterHint: 'done',
      onChange: function (v) {
        state.stop = v;
      },
      onEnter: function () {
        if (!normalizeNumberInput(state.entry).trim()) {
          entryInput.classList.add('is-invalid');
          entryInput.focus();
          return;
        }
        applyTextToComposer(formatTradeMessage(), false);
      },
    });
    stopInput = stopField.input;

    var openLabel = document.createElement('label');
    openLabel.className = 'salim-tpl-open-toggle';
    openCheck = document.createElement('input');
    openCheck.type = 'checkbox';
    openCheck.checked = Boolean(state.includeOpen);
    openCheck.addEventListener('change', function () {
      state.includeOpen = Boolean(openCheck.checked);
      persistPrefs();
      updatePreview();
    });
    var openText = document.createElement('span');
    openText.textContent = 'إضافة Tp : open مع الأهداف';
    openLabel.appendChild(openCheck);
    openLabel.appendChild(openText);

    stopRow.appendChild(stopField.wrap);
    stopRow.appendChild(openLabel);
    body.appendChild(stopRow);

    // Preview box
    var prevHead = document.createElement('div');
    prevHead.className = 'salim-tpl-preview-head';
    var prevTitle = document.createElement('span');
    prevTitle.textContent = 'معاينة الرسالة النهائية';
    var clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'salim-tpl-clear-btn';
    clearBtn.textContent = 'مسح الأرقام';
    clearBtn.addEventListener('click', function () {
      state.entry = '';
      state.tp1 = '';
      state.tp2 = '';
      state.tp3 = '';
      state.stop = '';
      entryInput.value = '';
      tp1Input.value = '';
      tp2Input.value = '';
      tp3Input.value = '';
      stopInput.value = '';
      entryInput.classList.remove('is-invalid');
      updatePreview();
      entryInput.focus();
    });
    prevHead.appendChild(prevTitle);
    prevHead.appendChild(clearBtn);
    body.appendChild(prevHead);

    previewEl = document.createElement('pre');
    previewEl.className = 'salim-tpl-preview';
    previewEl.dir = 'ltr';
    body.appendChild(previewEl);

    feedbackEl = document.createElement('div');
    feedbackEl.className = 'salim-tpl-feedback';
    body.appendChild(feedbackEl);

    card.appendChild(body);

    // Footer actions
    var footer = document.createElement('div');
    footer.className = 'salim-tpl-footer';

    var insertBtn = document.createElement('button');
    insertBtn.type = 'button';
    insertBtn.className = 'salim-tpl-btn-primary';
    insertBtn.textContent = 'إدراج في الرسالة';
    insertBtn.addEventListener('click', function () {
      if (!normalizeNumberInput(state.entry).trim()) {
        entryInput.classList.add('is-invalid');
        feedbackEl.textContent = 'يرجى كتابة سعر الدخول أولاً.';
        entryInput.focus();
        return;
      }
      applyTextToComposer(formatTradeMessage(), false);
    });

    var sendNowBtn = document.createElement('button');
    sendNowBtn.type = 'button';
    sendNowBtn.className = 'salim-tpl-btn-send';
    sendNowBtn.textContent = 'إرسال مباشر';
    sendNowBtn.addEventListener('click', function () {
      if (!normalizeNumberInput(state.entry).trim()) {
        entryInput.classList.add('is-invalid');
        feedbackEl.textContent = 'يرجى كتابة سعر الدخول أولاً.';
        entryInput.focus();
        return;
      }
      applyTextToComposer(formatTradeMessage(), true);
    });

    var copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'salim-tpl-btn-copy';
    copyBtn.textContent = 'نسخ';
    copyBtn.addEventListener('click', function () {
      var txt = formatTradeMessage();
      var done = function () {
        feedbackEl.textContent = 'تم نسخ قالب الصفقة بنجاح.';
        setTimeout(function () {
          if (feedbackEl) feedbackEl.textContent = '';
        }, 2000);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(done).catch(done);
      } else {
        done();
      }
    });

    footer.appendChild(insertBtn);
    footer.appendChild(sendNowBtn);
    footer.appendChild(copyBtn);
    card.appendChild(footer);

    backdrop.appendChild(card);
    document.body.appendChild(backdrop);

    syncSymbolUI();
    syncDirUI();
    updatePreview();

    // Auto-focus Entry with numeric keyboard ready
    setTimeout(function () {
      try {
        entryInput.focus();
      } catch (_) {}
    }, 80);
  }

  function removeInjectedButtons() {
    var existing = document.querySelectorAll('.' + BTN_CLASS);
    for (var i = 0; i < existing.length; i++) {
      if (existing[i].parentNode) existing[i].parentNode.removeChild(existing[i]);
    }
  }

  function syncButtonInjection() {
    var authorized = isAuthorizedUser();
    var chatRoot = getOpenChannelRoot();

    if (!authorized || !chatRoot) {
      removeInjectedButtons();
      if (!chatRoot) closeModal();
      return;
    }

    var attachBtn = findChannelAttachButton(chatRoot);
    if (!attachBtn || !attachBtn.parentNode) {
      removeInjectedButtons();
      return;
    }

    var existing = attachBtn.parentNode.querySelector('.' + BTN_CLASS);
    if (existing) {
      existing.disabled = Boolean(attachBtn.disabled);
      return;
    }

    var tplBtn = document.createElement('button');
    tplBtn.type = 'button';
    tplBtn.className = BTN_CLASS;
    tplBtn.title = 'قالب صفقة جاهز (توصية)';
    tplBtn.setAttribute('aria-label', 'قالب صفقة جاهز');
    tplBtn.disabled = Boolean(attachBtn.disabled);
    tplBtn.appendChild(createSignalIconSvg());
    tplBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      openModal(getOpenChannelRoot());
    });

    // Place immediately next to the (+) add-files button
    attachBtn.parentNode.insertBefore(tplBtn, attachBtn.nextSibling);
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.getElementById(MODAL_ID)) {
      closeModal();
    }
  });

  var rafPending = false;
  function scheduleSync() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(function () {
      rafPending = false;
      syncButtonInjection();
    });
  }

  window.addEventListener('DOMContentLoaded', scheduleSync);
  window.addEventListener('storage', scheduleSync);
  window.addEventListener('salim_active_channel_changed', scheduleSync);
  window.addEventListener('salim_active_channel_closing', function () {
    closeModal();
    scheduleSync();
  });

  try {
    var observer = new MutationObserver(function (muts) {
      if (!isAuthorizedUser()) return;
      for (var i = 0; i < muts.length; i++) {
        var t = muts[i].target;
        if (t && t.nodeType === 1 && t.closest && t.closest('.salim-nav-dock-wrap')) continue;
        scheduleSync();
        return;
      }
    });
    observer.observe(document.getElementById('root') || document.body, {
      childList: true,
      subtree: true,
    });
  } catch (_) {}

  setInterval(scheduleSync, 1800);
})();
