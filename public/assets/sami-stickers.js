/**
 * Salim Telegram-Style Stickers Engine (Channel Chat & Private Chat)
 * - Adds a Telegram smiley button inside the composer pill (RTL start side)
 * - Floating dark-obsidian & gold sticker drawer with 24 crisp vector stickers in 3 packs + Recent
 * - Encodes stickers as [[sticker:ID]] inside regular messages (zero backend migration, instant offline/APK sync)
 * - Renders sticker messages transparently & borderless just like Telegram, keeping header/time/views intact
 * - Safe React coexistence: hides raw <p> without removing it, supports edits & reply quote mini-previews
 * - Exposes window.__samiCloseStickerPicker() for Android hardware Back button dismissal
 */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var ENH_ATTR = 'data-sami-tg';
  var STK_NODE_ATTR = 'data-sami-stk-node';
  var STK_RE = /^\[\[sticker:([a-z0-9_]{2,32})\]\]$/i;
  var RECENT_KEY = 'sami_recent_stickers_v1';
  var MAX_RECENT = 12;

  var activePicker = null;
  var activeToggleBtn = null;
  var activeTab = 'trading';
  var scanRaf = 0;

  // Helper to wrap raw inner SVG artwork in a crisp 160x160 transparent sticker viewport
  function svgWrap(inner) {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160" aria-hidden="true">' +
      inner +
      '</svg>'
    );
  }

  function arBadge(id, y, text, gradStart, gradEnd, textColor, strokeColor, fontSize) {
    return (
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + gradStart + '"/>' +
      '<stop offset="100%" stop-color="' + gradEnd + '"/>' +
      '</linearGradient></defs>' +
      '<rect x="18" y="' + y + '" width="124" height="36" rx="18" fill="url(#' + id + ')" stroke="' + strokeColor + '" stroke-width="4.5"/>' +
      '<rect x="24" y="' + (y + 3) + '" width="112" height="12" rx="6" fill="#ffffff" fill-opacity="0.22"/>' +
      '<text x="80" y="' + (y + 24.5) + '" text-anchor="middle" font-family="Cairo, Arial, sans-serif" font-weight="900" font-size="' + (fontSize || 18) + '" fill="' + textColor + '">' +
      text +
      '</text>'
    );
  }

  var PACKS = [
    { id: 'recent', label: 'الأخيرة', icon: '🕘' },
    { id: 'trading', label: 'تداول', icon: '📈' },
    { id: 'hype', label: 'احتفال', icon: '🔥' },
    { id: 'react', label: 'تفاعل', icon: '😊' },
  ];

  // 24 handcrafted Telegram-style transparent vector stickers (unique gradient IDs per sticker)
  var STICKERS = [
    // ==================== TRADING PACK (8) ====================
    {
      id: 'tp_hit',
      pack: 'trading',
      label: 'تم الهدف',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="tph_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="50%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#b45309"/></linearGradient>' +
        '<linearGradient id="tph_c" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="100%" stop-color="#d97706"/></linearGradient>' +
        '</defs>' +
        '<circle cx="80" cy="68" r="52" fill="#f59e0b" fill-opacity="0.16"/>' +
        '<path d="M44 30h72v26c0 22-16 38-36 38S44 78 44 56V30z" fill="url(#tph_g)" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>' +
        '<path d="M44 38H28c0 20 8 30 22 30" fill="none" stroke="url(#tph_c)" stroke-width="10" stroke-linecap="round"/>' +
        '<path d="M116 38h16c0 20-8 30-22 30" fill="none" stroke="url(#tph_c)" stroke-width="10" stroke-linecap="round"/>' +
        '<path d="M72 90h16v22H72z" fill="url(#tph_g)" stroke="#92400e" stroke-width="2.5"/>' +
        '<rect x="54" y="108" width="52" height="12" rx="6" fill="url(#tph_g)" stroke="#92400e" stroke-width="2.5"/>' +
        '<polygon points="80,44 85,56 98,56 88,64 91,76 80,69 69,76 72,64 62,56 75,56" fill="#fffbeb"/>' +
        '<polygon points="28,22 31,29 38,31 31,34 28,41 25,34 18,31 25,29" fill="#fde047"/>' +
        '<polygon points="132,18 135,24 141,26 135,29 132,35 129,29 123,26 129,24" fill="#fef08a"/>' +
        arBadge('tph_b', 114, 'تم الهدف ✓', '#10b981', '#047857', '#ffffff', '#ecfdf5', 18)
      ),
    },
    {
      id: 'tp1_done',
      pack: 'trading',
      label: 'الهدف 1',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="tp1_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#6ee7b7"/><stop offset="55%" stop-color="#10b981"/><stop offset="100%" stop-color="#047857"/></linearGradient>' +
        '</defs>' +
        '<path d="M80 14l48 18v38c0 30-21 52-48 64-27-12-48-34-48-64V32L80 14z" fill="url(#tp1_g)" stroke="#ffffff" stroke-width="7" stroke-linejoin="round"/>' +
        '<path d="M80 26l36 14v29c0 22-15 39-36 49-21-10-36-27-36-49V40L80 26z" fill="#064e3b" fill-opacity="0.28"/>' +
        '<path d="M56 69l16 17 34-36" fill="none" stroke="#fef9c3" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>' +
        arBadge('tp1_b', 112, 'TP 1 • تم', '#fde047', '#d97706', '#0f172a', '#ffffff', 18)
      ),
    },
    {
      id: 'tp2_done',
      pack: 'trading',
      label: 'الهدف 2',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="tp2_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#34d399"/><stop offset="100%" stop-color="#059669"/></linearGradient>' +
        '<linearGradient id="tp2_f" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stop-color="#ef4444"/><stop offset="55%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#fef08a"/></linearGradient>' +
        '</defs>' +
        '<circle cx="80" cy="68" r="48" fill="#10b981" stroke="#ffffff" stroke-width="6.5"/>' +
        '<circle cx="80" cy="68" r="35" fill="#fef3c7"/>' +
        '<circle cx="80" cy="68" r="22" fill="url(#tp2_g)"/>' +
        '<circle cx="80" cy="68" r="10" fill="#ef4444"/>' +
        '<path d="M120 26l-36 38" stroke="#fde047" stroke-width="6" stroke-linecap="round"/>' +
        '<polygon points="118,22 134,20 124,34" fill="url(#tp2_f)"/>' +
        '<text x="80" y="75" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="16" fill="#ffffff" stroke="#064e3b" stroke-width="1">2</text>' +
        arBadge('tp2_b', 112, 'الهدف الثاني', '#f59e0b', '#b45309', '#0f172a', '#fffbeb', 16.5)
      ),
    },
    {
      id: 'tp3_done',
      pack: 'trading',
      label: 'الهدف 3',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="tp3_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef9c3"/><stop offset="45%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#b45309"/></linearGradient>' +
        '</defs>' +
        '<circle cx="80" cy="70" r="50" fill="url(#tp3_g)" stroke="#ffffff" stroke-width="7"/>' +
        '<circle cx="80" cy="70" r="39" fill="#0f172a" stroke="#fde047" stroke-width="3"/>' +
        '<path d="M52 72l8-22 20 14 20-14 8 22H52z" fill="url(#tp3_g)" stroke="#fef08a" stroke-width="2" stroke-linejoin="round"/>' +
        '<rect x="52" y="76" width="56" height="9" rx="4" fill="#fbbf24"/>' +
        '<text x="80" y="102" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="19" fill="#fef08a">TP 3</text>' +
        '<polygon points="24,42 27,49 34,51 27,54 24,61 21,54 14,51 21,49" fill="#fef08a"/>' +
        '<polygon points="136,36 139,43 146,45 139,48 136,55 133,48 126,45 133,43" fill="#fde047"/>' +
        arBadge('tp3_b', 112, 'ضرب كامل 👑', '#10b981', '#065f46', '#fef9c3', '#fde68a', 17)
      ),
    },
    {
      id: 'buy_now',
      pack: 'trading',
      label: 'شراء ↗',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="buy_bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#10b981"/><stop offset="100%" stop-color="#065f46"/></linearGradient>' +
        '<linearGradient id="buy_ar" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#bbf7d0"/><stop offset="100%" stop-color="#ffffff"/></linearGradient>' +
        '</defs>' +
        '<rect x="20" y="16" width="120" height="106" rx="30" fill="url(#buy_bg)" stroke="#ffffff" stroke-width="6.5"/>' +
        '<rect x="38" y="68" width="12" height="32" rx="3" fill="#34d399" fill-opacity="0.7"/>' +
        '<rect x="58" y="54" width="12" height="46" rx="3" fill="#6ee7b7" fill-opacity="0.85"/>' +
        '<rect x="78" y="38" width="12" height="62" rx="3" fill="#a7f3d0"/>' +
        '<path d="M36 90L72 56l16 14 34-36" fill="none" stroke="url(#buy_ar)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<polyline points="96,34 122,34 122,60" fill="none" stroke="#ffffff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>' +
        arBadge('buy_b', 112, 'شراء • BUY', '#fef08a', '#f59e0b', '#052e16', '#ffffff', 17.5)
      ),
    },
    {
      id: 'sell_now',
      pack: 'trading',
      label: 'بيع ↘',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="sel_bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f43f5e"/><stop offset="100%" stop-color="#9f1239"/></linearGradient>' +
        '</defs>' +
        '<rect x="20" y="16" width="120" height="106" rx="30" fill="url(#sel_bg)" stroke="#ffffff" stroke-width="6.5"/>' +
        '<rect x="42" y="34" width="12" height="42" rx="3" fill="#fda4af" fill-opacity="0.75"/>' +
        '<rect x="64" y="46" width="12" height="46" rx="3" fill="#fecdd3" fill-opacity="0.85"/>' +
        '<rect x="86" y="58" width="12" height="44" rx="3" fill="#ffe4e6"/>' +
        '<path d="M36 38l34 32 16-12 36 36" fill="none" stroke="#ffffff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<polyline points="96,94 122,94 122,68" fill="none" stroke="#ffffff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>' +
        arBadge('sel_b', 112, 'بيع • SELL', '#0f172a', '#1e293b', '#fda4af', '#ffe4e6', 17.5)
      ),
    },
    {
      id: 'zero_dd',
      pack: 'trading',
      label: 'زيرو انعكاس',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="zdd_d" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#bae6fd"/><stop offset="45%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#0369a1"/></linearGradient>' +
        '<linearGradient id="zdd_g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#d97706"/></linearGradient>' +
        '</defs>' +
        '<polygon points="80,18 128,50 108,108 52,108 32,50" fill="url(#zdd_d)" stroke="#ffffff" stroke-width="7" stroke-linejoin="round"/>' +
        '<polygon points="80,26 116,52 98,98 62,98 44,52" fill="#e0f2fe" fill-opacity="0.22"/>' +
        '<text x="80" y="79" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="44" fill="#ffffff" stroke="#0c4a6e" stroke-width="2">0</text>' +
        '<path d="M26 28l6 10 10 3-10 4-6 10-4-10-10-4 10-3z" fill="url(#zdd_g)"/>' +
        '<path d="M134 22l5 8 8 2-8 3-5 8-3-8-8-3 8-2z" fill="#fef08a"/>' +
        arBadge('zdd_b', 112, 'زيرو انعكاس', '#0f172a', '#1e293b', '#fde047', '#fbbf24', 17)
      ),
    },
    {
      id: 'gold_king',
      pack: 'trading',
      label: 'ملك الذهب',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="gk_b1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef9c3"/><stop offset="50%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#b45309"/></linearGradient>' +
        '<linearGradient id="gk_b2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="100%" stop-color="#ca8a04"/></linearGradient>' +
        '</defs>' +
        '<path d="M54 44l10-22 16 14 16-14 10 22H54z" fill="url(#gk_b1)" stroke="#ffffff" stroke-width="5" stroke-linejoin="round"/>' +
        '<circle cx="64" cy="21" r="4.5" fill="#fef08a"/>' +
        '<circle cx="80" cy="18" r="5" fill="#fef9c3"/>' +
        '<circle cx="96" cy="21" r="4.5" fill="#fef08a"/>' +
        '<polygon points="22,102 42,66 118,66 138,102" fill="url(#gk_b1)" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>' +
        '<polygon points="40,74 52,54 108,54 120,74" fill="url(#gk_b2)" stroke="#92400e" stroke-width="2.5" stroke-linejoin="round"/>' +
        '<text x="80" y="95" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="20" fill="#78350f">XAU</text>' +
        '<polygon points="26,56 30,63 37,65 30,68 26,75 23,68 16,65 23,63" fill="#fef08a"/>' +
        arBadge('gk_b', 112, 'ملك الذهب', '#0f172a', '#1e293b', '#fde047', '#f59e0b', 17.5)
      ),
    },

    // ==================== HYPE / CELEBRATION PACK (8) ====================
    {
      id: 'fire_boom',
      pack: 'hype',
      label: 'نار وشرار',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="fb_out" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stop-color="#dc2626"/><stop offset="50%" stop-color="#f97316"/><stop offset="100%" stop-color="#fde047"/></linearGradient>' +
        '<linearGradient id="fb_in" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#fef9c3"/></linearGradient>' +
        '</defs>' +
        '<path d="M84 12c20 26 42 48 42 80 0 26-20 48-46 48s-46-22-46-48c0-18 8-34 20-46 0 14 8 22 14 22 0-26 6-42 16-56z" fill="url(#fb_out)" stroke="#ffffff" stroke-width="7" stroke-linejoin="round"/>' +
        '<path d="M81 58c10 16 21 26 21 44 0 14-10 25-22 25s-22-11-22-25c0-12 7-20 12-26 2 8 6 11 9 11 0-12 1-20 2-29z" fill="url(#fb_in)"/>' +
        '<circle cx="122" cy="30" r="5" fill="#fde047"/>' +
        '<circle cx="38" cy="34" r="4" fill="#fb923c"/>' +
        '<circle cx="132" cy="54" r="3.5" fill="#fef08a"/>'
      ),
    },
    {
      id: 'rocket_moon',
      pack: 'hype',
      label: 'إلى القمة',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="rk_body" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ffffff"/><stop offset="100%" stop-color="#cbd5e1"/></linearGradient>' +
        '<linearGradient id="rk_tip" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#ea580c"/></linearGradient>' +
        '<linearGradient id="rk_fl" x1="1" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="50%" stop-color="#f97316"/><stop offset="100%" stop-color="#dc2626"/></linearGradient>' +
        '</defs>' +
        '<path d="M54 106c-14 4-30 22-34 38 16-4 34-20 38-34z" fill="url(#rk_fl)" stroke="#ffffff" stroke-width="5" stroke-linejoin="round"/>' +
        '<g transform="rotate(45 80 80)">' +
        '<path d="M80 18c22 18 26 48 26 78H54c0-30 4-60 26-78z" fill="url(#rk_body)" stroke="#ffffff" stroke-width="7" stroke-linejoin="round"/>' +
        '<path d="M80 18c13 11 19 26 22 42H58c3-16 9-31 22-42z" fill="url(#rk_tip)"/>' +
        '<path d="M54 78l-22 20 4 14 20-12z" fill="#ef4444" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/>' +
        '<path d="M106 78l22 20-4 14-20-12z" fill="#ef4444" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/>' +
        '<circle cx="80" cy="68" r="13" fill="#0ea5e9" stroke="#e2e8f0" stroke-width="5"/>' +
        '<circle cx="76" cy="64" r="4" fill="#e0f2fe"/>' +
        '</g>' +
        '<polygon points="32,34 35,41 42,43 35,46 32,53 29,46 22,43 29,41" fill="#fef08a"/>' +
        '<polygon points="128,110 131,117 138,119 131,122 128,129 125,122 118,119 125,117" fill="#fde047"/>'
      ),
    },
    {
      id: 'congrats',
      pack: 'hype',
      label: 'مبروك!',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="cg_c" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#fef08a"/></linearGradient>' +
        '</defs>' +
        '<path d="M28 118L60 46l44 44-72 32c-4 2-6-1-4-4z" fill="url(#cg_c)" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>' +
        '<path d="M48 73l29 29M39 94l18 18" stroke="#dc2626" stroke-width="6" stroke-linecap="round"/>' +
        '<path d="M78 38c8-16 20-18 28-8M92 52c14-14 26-10 34 0M106 68c16-4 24 4 28 16" fill="none" stroke="#38bdf8" stroke-width="6" stroke-linecap="round"/>' +
        '<circle cx="116" cy="24" r="6" fill="#f43f5e"/>' +
        '<circle cx="136" cy="48" r="5" fill="#10b981"/>' +
        '<rect x="74" y="14" width="9" height="16" rx="3" transform="rotate(-24 78 22)" fill="#a78bfa"/>' +
        '<polygon points="128,74 133,84 144,86 136,93 138,104 128,98 118,104 120,93 112,86 123,84" fill="#fde047"/>' +
        arBadge('cg_b', 112, 'ألف مبروك!', '#f43f5e', '#be123c', '#ffffff', '#ffe4e6', 17.5)
      ),
    },
    {
      id: 'money_bag',
      pack: 'hype',
      label: 'أرباح',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="mb_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="50%" stop-color="#eab308"/><stop offset="100%" stop-color="#a16207"/></linearGradient>' +
        '</defs>' +
        '<path d="M58 24l10 14h24l10-14c-6-8-14-4-22 0-8-4-16-8-22 0z" fill="url(#mb_g)" stroke="#ffffff" stroke-width="5.5" stroke-linejoin="round"/>' +
        '<path d="M64 42c-26 14-38 38-34 62 4 22 24 34 50 34s46-12 50-34c4-24-8-48-34-62H64z" fill="url(#mb_g)" stroke="#ffffff" stroke-width="7" stroke-linejoin="round"/>' +
        '<rect x="56" y="38" width="48" height="11" rx="5.5" fill="#92400e"/>' +
        '<circle cx="80" cy="86" r="26" fill="#065f46" fill-opacity="0.88" stroke="#fef08a" stroke-width="3.5"/>' +
        '<text x="80" y="99" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="38" fill="#fef08a">$</text>' +
        '<circle cx="28" cy="48" r="5" fill="#34d399"/>' +
        '<circle cx="132" cy="44" r="5" fill="#6ee7b7"/>' +
        '<polygon points="126,20 129,27 136,29 129,32 126,39 123,32 116,29 123,27" fill="#fef08a"/>'
      ),
    },
    {
      id: 'salute_king',
      pack: 'hype',
      label: 'كفو!',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="sk_bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e293b"/><stop offset="100%" stop-color="#090d16"/></linearGradient>' +
        '<linearGradient id="sk_cr" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef9c3"/><stop offset="50%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#b45309"/></linearGradient>' +
        '</defs>' +
        '<circle cx="80" cy="70" r="52" fill="url(#sk_bg)" stroke="#fde047" stroke-width="6.5"/>' +
        '<circle cx="80" cy="70" r="44" fill="none" stroke="#f59e0b" stroke-opacity="0.55" stroke-width="2" stroke-dasharray="6 4"/>' +
        '<path d="M44 82l8-34 28 20 28-20 8 34H44z" fill="url(#sk_cr)" stroke="#fffbeb" stroke-width="3.5" stroke-linejoin="round"/>' +
        '<rect x="44" y="85" width="72" height="11" rx="5.5" fill="url(#sk_cr)"/>' +
        '<circle cx="52" cy="44" r="5.5" fill="#38bdf8"/>' +
        '<circle cx="80" cy="38" r="6.5" fill="#f43f5e"/>' +
        '<circle cx="108" cy="44" r="5.5" fill="#34d399"/>' +
        arBadge('sk_b', 112, 'كفووو يا وحش', '#fbbf24', '#d97706', '#0f172a', '#ffffff', 16)
      ),
    },
    {
      id: 'target_boom',
      pack: 'hype',
      label: 'إصابة!',
      svg: svgWrap(
        '<circle cx="74" cy="84" r="52" fill="#ef4444" stroke="#ffffff" stroke-width="7"/>' +
        '<circle cx="74" cy="84" r="38" fill="#ffffff"/>' +
        '<circle cx="74" cy="84" r="24" fill="#ef4444"/>' +
        '<circle cx="74" cy="84" r="11" fill="#fde047"/>' +
        '<path d="M134 24L78 80" stroke="#0f172a" stroke-width="10" stroke-linecap="round"/>' +
        '<path d="M134 24L78 80" stroke="#fbbf24" stroke-width="5.5" stroke-linecap="round"/>' +
        '<path d="M126 16l20 4-6 20-10-10z" fill="#38bdf8" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/>' +
        '<polygon points="74,68 77,77 86,80 77,83 74,92 71,83 62,80 71,77" fill="#fffbeb"/>'
      ),
    },
    {
      id: 'muscle_win',
      pack: 'hype',
      label: 'وحش!',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="mw_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="60%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#d97706"/></linearGradient>' +
        '</defs>' +
        '<circle cx="80" cy="70" r="54" fill="#f59e0b" fill-opacity="0.16"/>' +
        '<path d="M36 96c0-18 14-28 28-28 12 0 18 8 24 8 6 0 14-8 14-22 0-12-8-22-18-24-8-2-10 8-10 14 0 5-14 6-14-4 0-16 14-28 32-24 22 4 38 24 38 48 0 36-26 56-62 56-22 0-32-10-32-24z" fill="url(#mw_g)" stroke="#ffffff" stroke-width="7" stroke-linejoin="round"/>' +
        '<path d="M62 84c12-10 24-10 34-2" fill="none" stroke="#92400e" stroke-width="4.5" stroke-linecap="round"/>' +
        '<path d="M30 34l8 8M130 30l-8 8M22 60h12M128 64h12" stroke="#fef08a" stroke-width="5" stroke-linecap="round"/>' +
        arBadge('mw_b', 112, 'وحش التداول', '#0f172a', '#1e293b', '#fde047', '#fbbf24', 17)
      ),
    },
    {
      id: 'clap_win',
      pack: 'hype',
      label: 'تصفيق',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="cl_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient>' +
        '</defs>' +
        '<g transform="rotate(-14 70 86)">' +
        '<rect x="46" y="42" width="42" height="68" rx="20" fill="url(#cl_g)" stroke="#ffffff" stroke-width="6"/>' +
        '<line x1="60" y1="42" x2="60" y2="74" stroke="#b45309" stroke-width="3" stroke-linecap="round"/>' +
        '<line x1="74" y1="42" x2="74" y2="74" stroke="#b45309" stroke-width="3" stroke-linecap="round"/>' +
        '</g>' +
        '<g transform="rotate(14 94 86)">' +
        '<rect x="74" y="46" width="44" height="72" rx="21" fill="#fde047" stroke="#ffffff" stroke-width="6"/>' +
        '<line x1="88" y1="46" x2="88" y2="78" stroke="#b45309" stroke-width="3" stroke-linecap="round"/>' +
        '<line x1="103" y1="46" x2="103" y2="78" stroke="#b45309" stroke-width="3" stroke-linecap="round"/>' +
        '</g>' +
        '<path d="M80 18v14M52 24l8 12M108 24l-8 12M30 48l12 6M130 48l-12 6" stroke="#fde047" stroke-width="6" stroke-linecap="round"/>' +
        arBadge('cl_b', 112, 'أحسنت 👏', '#10b981', '#047857', '#ffffff', '#ecfdf5', 17.5)
      ),
    },

    // ==================== REACTIONS PACK (8) ====================
    {
      id: 'salam',
      pack: 'react',
      label: 'السلام عليكم',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="sl_bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#059669"/><stop offset="100%" stop-color="#064e3b"/></linearGradient>' +
        '<linearGradient id="sl_m" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef9c3"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient>' +
        '</defs>' +
        '<circle cx="80" cy="68" r="52" fill="url(#sl_bg)" stroke="#ffffff" stroke-width="6.5"/>' +
        '<circle cx="80" cy="68" r="42" fill="none" stroke="#fde047" stroke-width="2.5" stroke-opacity="0.7"/>' +
        '<path d="M90 36a30 30 0 1 0 12 56 24 24 0 1 1-12-56z" fill="url(#sl_m)"/>' +
        '<polygon points="99,45 102,53 110,54 104,60 105,68 99,64 93,68 94,60 88,54 96,53" fill="#fef9c3"/>' +
        arBadge('sl_b', 112, 'السلام عليكم', '#fef08a', '#f59e0b', '#064e3b', '#ffffff', 16.5)
      ),
    },
    {
      id: 'thanks',
      pack: 'react',
      label: 'شكراً',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="th_h" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fb7185"/><stop offset="55%" stop-color="#e11d48"/><stop offset="100%" stop-color="#9f1239"/></linearGradient>' +
        '</defs>' +
        '<path d="M80 122C34 94 22 66 26 46c4-20 26-30 42-16 5 4 9 10 12 16 3-6 7-12 12-16 16-14 38-4 42 16 4 20-8 48-54 76z" fill="url(#th_h)" stroke="#ffffff" stroke-width="7" stroke-linejoin="round"/>' +
        '<path d="M46 42c4-6 12-9 18-5" fill="none" stroke="#ffe4e6" stroke-width="5" stroke-linecap="round"/>' +
        '<polygon points="126,20 129,27 136,29 129,32 126,39 123,32 116,29 123,27" fill="#fef08a"/>' +
        arBadge('th_b', 112, 'شكراً لك ❤️', '#0f172a', '#1e293b', '#fef08a', '#fbbf24', 17)
      ),
    },
    {
      id: 'hold_wait',
      pack: 'react',
      label: 'انتظار',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="hw_f" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#b45309"/></linearGradient>' +
        '</defs>' +
        '<rect x="40" y="18" width="80" height="14" rx="7" fill="url(#hw_f)" stroke="#ffffff" stroke-width="5"/>' +
        '<rect x="40" y="102" width="80" height="14" rx="7" fill="url(#hw_f)" stroke="#ffffff" stroke-width="5"/>' +
        '<path d="M48 32c0 24 20 30 24 35-4 5-24 11-24 35h64c0-24-20-30-24-35 4-5 24-11 24-35H48z" fill="#e0f2fe" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>' +
        '<path d="M58 46h44c-4 10-14 16-22 18-8-2-18-8-22-18z" fill="#f59e0b"/>' +
        '<line x1="80" y1="64" x2="80" y2="94" stroke="#f59e0b" stroke-width="4" stroke-dasharray="3 3"/>' +
        '<path d="M58 98c8-10 36-10 44 0z" fill="#fbbf24"/>' +
        arBadge('hw_b', 112, 'انتظار بصبر', '#0f172a', '#1e293b', '#fde047', '#f59e0b', 16.5)
      ),
    },
    {
      id: 'watch_chart',
      pack: 'react',
      label: 'نراقب',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="wc_r" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="100%" stop-color="#b45309"/></linearGradient>' +
        '</defs>' +
        '<path d="M104 94l32 32" stroke="url(#wc_r)" stroke-width="18" stroke-linecap="round"/>' +
        '<path d="M104 94l32 32" stroke="#ffffff" stroke-width="18" stroke-opacity="0.22" stroke-linecap="round"/>' +
        '<circle cx="70" cy="64" r="44" fill="#0f172a" stroke="url(#wc_r)" stroke-width="10"/>' +
        '<circle cx="70" cy="64" r="44" fill="none" stroke="#ffffff" stroke-width="3.5"/>' +
        '<rect x="44" y="66" width="9" height="22" rx="2" fill="#f43f5e"/>' +
        '<rect x="60" y="54" width="9" height="32" rx="2" fill="#10b981"/>' +
        '<rect x="76" y="42" width="9" height="38" rx="2" fill="#34d399"/>' +
        '<path d="M46 46c6-8 16-12 26-10" fill="none" stroke="#bae6fd" stroke-width="4" stroke-linecap="round" stroke-opacity="0.65"/>' +
        arBadge('wc_b', 112, 'نراقب السوق', '#1d4ed8', '#1e3a8a', '#ffffff', '#dbeafe', 16.5)
      ),
    },
    {
      id: 'love_it',
      pack: 'react',
      label: 'روعة',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="lv_y" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="60%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient>' +
        '</defs>' +
        '<circle cx="80" cy="76" r="56" fill="url(#lv_y)" stroke="#ffffff" stroke-width="7"/>' +
        '<path d="M56 72c-16-10-20-20-16-28 4-7 13-7 16 1 3-8 12-8 16-1 4 8 0 18-16 28z" fill="#e11d48" stroke="#ffffff" stroke-width="2.5"/>' +
        '<path d="M104 72c-16-10-20-20-16-28 4-7 13-7 16 1 3-8 12-8 16-1 4 8 0 18-16 28z" fill="#e11d48" stroke="#ffffff" stroke-width="2.5"/>' +
        '<path d="M48 90c8 24 56 24 64 0-16 8-48 8-64 0z" fill="#7c2d12"/>' +
        '<path d="M56 102c8 10 40 10 48 0-8-4-40-4-48 0z" fill="#fb7185"/>' +
        '<ellipse cx="40" cy="84" rx="9" ry="5" fill="#fb7185" fill-opacity="0.5"/>' +
        '<ellipse cx="120" cy="84" rx="9" ry="5" fill="#fb7185" fill-opacity="0.5"/>'
      ),
    },
    {
      id: 'ok_ready',
      pack: 'react',
      label: 'جاهز',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="ok_bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#34d399"/><stop offset="100%" stop-color="#059669"/></linearGradient>' +
        '<linearGradient id="ok_h" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef9c3"/><stop offset="100%" stop-color="#fbbf24"/></linearGradient>' +
        '</defs>' +
        '<circle cx="80" cy="68" r="52" fill="url(#ok_bg)" stroke="#ffffff" stroke-width="7"/>' +
        '<path d="M54 62h16v34H54a6 6 0 0 1-6-6V68a6 6 0 0 1 6-6z" fill="#0f172a" stroke="#ffffff" stroke-width="3"/>' +
        '<path d="M70 62l12-28c4-6 12-4 12 4l-2 20h18c8 0 12 7 10 14l-6 20c-2 6-6 8-12 8H70V62z" fill="url(#ok_h)" stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round"/>' +
        arBadge('ok_b', 112, 'جاهزين 👍', '#0f172a', '#1e293b', '#6ee7b7', '#34d399', 17.5)
      ),
    },
    {
      id: 'star_vip',
      pack: 'react',
      label: 'VIP',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="vp_g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef9c3"/><stop offset="48%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#b45309"/></linearGradient>' +
        '</defs>' +
        '<polygon points="80,14 98,54 142,58 109,88 119,130 80,108 41,130 51,88 18,58 62,54" fill="url(#vp_g)" stroke="#ffffff" stroke-width="7" stroke-linejoin="round"/>' +
        '<polygon points="80,32 92,60 122,63 99,84 106,113 80,98 54,113 61,84 38,63 68,60" fill="#0f172a"/>' +
        '<text x="80" y="88" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="25" fill="#fde047" letter-spacing="1">VIP</text>'
      ),
    },
    {
      id: 'laugh_win',
      pack: 'react',
      label: 'أويلليي',
      svg: svgWrap(
        '<defs>' +
        '<linearGradient id="la_y" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="60%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient>' +
        '<linearGradient id="la_t" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#bae6fd"/><stop offset="100%" stop-color="#0284c7"/></linearGradient>' +
        '</defs>' +
        '<g transform="rotate(-10 80 76)">' +
        '<circle cx="80" cy="76" r="54" fill="url(#la_y)" stroke="#ffffff" stroke-width="7"/>' +
        '<path d="M48 60l16 6-16 6M112 60l-16 6 16 6" fill="none" stroke="#78350f" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="M48 86c8 28 56 28 64 0-16 8-48 8-64 0z" fill="#7c2d12"/>' +
        '<path d="M52 88c14 6 42 6 56 0l-3 7c-14 4-36 4-50 0z" fill="#ffffff"/>' +
        '<path d="M36 74c-14 0-22 10-20 18 2 7 12 8 18 2l8-12z" fill="url(#la_t)" stroke="#ffffff" stroke-width="2.5"/>' +
        '<path d="M124 74c14 0 22 10 20 18-2 7-12 8-18 2l-8-12z" fill="url(#la_t)" stroke="#ffffff" stroke-width="2.5"/>' +
        '</g>'
      ),
    },
  ];

  var STICKER_MAP = {};
  for (var si = 0; si < STICKERS.length; si++) {
    STICKER_MAP[STICKERS[si].id] = STICKERS[si];
  }

  function loadRecentIds() {
    try {
      var raw = localStorage.getItem(RECENT_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (id) {
        return Boolean(STICKER_MAP[id]);
      }).slice(0, MAX_RECENT);
    } catch (_) {
      return [];
    }
  }

  function pushRecentId(id) {
    if (!STICKER_MAP[id]) return;
    try {
      var list = loadRecentIds().filter(function (x) {
        return x !== id;
      });
      list.unshift(id);
      if (list.length > MAX_RECENT) list = list.slice(0, MAX_RECENT);
      localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function parseStickerSvg(svgMarkup) {
    try {
      var doc = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
      var el = doc && doc.documentElement;
      if (el && el.tagName && el.tagName.toLowerCase() === 'svg') {
        return document.importNode(el, true);
      }
    } catch (_) {}
    var fallback = document.createElementNS(NS, 'svg');
    fallback.setAttribute('viewBox', '0 0 160 160');
    return fallback;
  }

  function createSmileySvg() {
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');

    var c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', '12');
    c.setAttribute('cy', '12');
    c.setAttribute('r', '9.5');
    svg.appendChild(c);

    var e1 = document.createElementNS(NS, 'circle');
    e1.setAttribute('cx', '9');
    e1.setAttribute('cy', '10');
    e1.setAttribute('r', '1.1');
    e1.setAttribute('fill', 'currentColor');
    e1.setAttribute('stroke', 'none');
    svg.appendChild(e1);

    var e2 = document.createElementNS(NS, 'circle');
    e2.setAttribute('cx', '15');
    e2.setAttribute('cy', '10');
    e2.setAttribute('r', '1.1');
    e2.setAttribute('fill', 'currentColor');
    e2.setAttribute('stroke', 'none');
    svg.appendChild(e2);

    var smile = document.createElementNS(NS, 'path');
    smile.setAttribute('d', 'M8.2 14.3a4.6 4.6 0 0 0 7.6 0');
    svg.appendChild(smile);

    return svg;
  }

  function closeStickerPicker() {
    var hadOpen = Boolean(activePicker);
    if (activePicker && activePicker.parentNode) {
      activePicker.parentNode.removeChild(activePicker);
    }
    if (activeToggleBtn) {
      activeToggleBtn.classList.remove('is-open');
      activeToggleBtn.setAttribute('aria-expanded', 'false');
    }
    activePicker = null;
    activeToggleBtn = null;
    return hadOpen;
  }

  // Global hook for Android hardware Back button & attachment menu coexistence
  window.__samiCloseStickerPicker = closeStickerPicker;

  function setNativeTextareaValue(ta, value) {
    var proto = window.HTMLTextAreaElement && window.HTMLTextAreaElement.prototype;
    var desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && typeof desc.set === 'function') {
      desc.set.call(ta, value);
    } else {
      ta.value = value;
    }
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function sendStickerFromForm(form, stickerId) {
    var stk = STICKER_MAP[stickerId];
    if (!form || !stk) return;
    var ta = form.querySelector('textarea');
    var submitBtn = form.querySelector('button[type="submit"]');
    if (!ta || !submitBtn || ta.disabled) return;

    pushRecentId(stickerId);
    closeStickerPicker();

    var prevDraft = ta.value || '';
    var token = '[[sticker:' + stickerId + ']]';

    form.classList.add('is-sending-stk');
    setNativeTextareaValue(ta, token);

    var attemptSubmit = function (triesLeft) {
      var btn = form.querySelector('button[type="submit"]');
      if (btn && !btn.disabled) {
        btn.click();
        window.setTimeout(function () {
          form.classList.remove('is-sending-stk');
          if (prevDraft && ta.value === '') {
            setNativeTextareaValue(ta, prevDraft);
          } else if (ta.value === token) {
            setNativeTextareaValue(ta, prevDraft);
          }
        }, 140);
        return;
      }
      if (triesLeft > 0) {
        window.setTimeout(function () {
          attemptSubmit(triesLeft - 1);
        }, 45);
      } else {
        form.classList.remove('is-sending-stk');
        setNativeTextareaValue(ta, prevDraft);
      }
    };

    window.setTimeout(function () {
      attemptSubmit(4);
    }, 30);
  }

  function getStickersForTab(tabId) {
    if (tabId === 'recent') {
      var ids = loadRecentIds();
      var out = [];
      for (var i = 0; i < ids.length; i++) {
        if (STICKER_MAP[ids[i]]) out.push(STICKER_MAP[ids[i]]);
      }
      return out;
    }
    return STICKERS.filter(function (s) {
      return s.pack === tabId;
    });
  }

  function renderPickerGrid(gridScroll, form, tabId) {
    while (gridScroll.firstChild) {
      gridScroll.removeChild(gridScroll.firstChild);
    }
    var list = getStickersForTab(tabId);
    if (!list.length) {
      var empty = document.createElement('div');
      empty.className = 'sami-stk-empty';
      empty.textContent = 'لم ترسل أي ملصقات بعد — اختر من القوائم بالأعلى';
      gridScroll.appendChild(empty);
      return;
    }
    var grid = document.createElement('div');
    grid.className = 'sami-stk-grid';
    for (var i = 0; i < list.length; i++) {
      (function (stk) {
        var cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'sami-stk-cell';
        cell.setAttribute('aria-label', 'إرسال ملصق ' + stk.label);
        cell.title = stk.label;
        cell.appendChild(parseStickerSvg(stk.svg));
        var lbl = document.createElement('span');
        lbl.className = 'sami-stk-cell-label';
        lbl.textContent = stk.label;
        cell.appendChild(lbl);
        cell.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          sendStickerFromForm(form, stk.id);
        });
        grid.appendChild(cell);
      })(list[i]);
    }
    gridScroll.appendChild(grid);
  }

  function openStickerPicker(row, form, toggleBtn) {
    if (activeToggleBtn === toggleBtn && activePicker) {
      closeStickerPicker();
      return;
    }
    closeStickerPicker();
    if (typeof window.__samiCloseComposerAttachMenu === 'function') {
      try {
        window.__samiCloseComposerAttachMenu();
      } catch (_) {}
    }

    // Default to Recent if user has sent stickers before, else Trading pack
    var recent = loadRecentIds();
    if (activeTab === 'recent' && recent.length === 0) {
      activeTab = 'trading';
    }

    var picker = document.createElement('div');
    picker.className = 'sami-stk-picker';
    picker.setAttribute(ENH_ATTR, '1');
    picker.setAttribute(STK_NODE_ATTR, '1');
    picker.setAttribute('role', 'dialog');
    picker.setAttribute('aria-label', 'مكتبة الملصقات');

    var header = document.createElement('div');
    header.className = 'sami-stk-header';

    var tabsEl = document.createElement('div');
    tabsEl.className = 'sami-stk-tabs';

    var gridScroll = document.createElement('div');
    gridScroll.className = 'sami-stk-grid-scroll';

    var tabButtons = [];
    for (var i = 0; i < PACKS.length; i++) {
      (function (pack) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sami-stk-tab' + (activeTab === pack.id ? ' is-active' : '');
        btn.textContent = pack.icon + ' ' + pack.label;
        btn.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          activeTab = pack.id;
          for (var j = 0; j < tabButtons.length; j++) {
            tabButtons[j].classList.toggle('is-active', tabButtons[j].getAttribute('data-pack') === pack.id);
          }
          renderPickerGrid(gridScroll, form, pack.id);
          gridScroll.scrollTop = 0;
        });
        btn.setAttribute('data-pack', pack.id);
        tabButtons.push(btn);
        tabsEl.appendChild(btn);
      })(PACKS[i]);
    }

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'sami-stk-close';
    closeBtn.setAttribute('aria-label', 'إغلاق الملصقات');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      closeStickerPicker();
    });

    header.appendChild(tabsEl);
    header.appendChild(closeBtn);
    picker.appendChild(header);
    picker.appendChild(gridScroll);

    renderPickerGrid(gridScroll, form, activeTab);

    row.appendChild(picker);
    toggleBtn.classList.add('is-open');
    toggleBtn.setAttribute('aria-expanded', 'true');
    activePicker = picker;
    activeToggleBtn = toggleBtn;
  }

  function injectToggleButtons() {
    var forms = document.querySelectorAll('form.sami-tg-form');
    for (var i = 0; i < forms.length; i++) {
      var form = forms[i];
      var row = form.querySelector('.sami-tg-row');
      var ta = row && row.querySelector('textarea');
      if (!row || !ta) continue;

      var btn = row.querySelector('.sami-stk-toggle-btn');
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sami-stk-toggle-btn';
        btn.setAttribute(ENH_ATTR, '1');
        btn.setAttribute(STK_NODE_ATTR, '1');
        btn.setAttribute('aria-label', 'إرسال ملصق');
        btn.setAttribute('aria-expanded', 'false');
        btn.title = 'الملصقات';
        btn.appendChild(createSmileySvg());
        (function (r, f, b) {
          b.addEventListener('click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            openStickerPicker(r, f, b);
          });
        })(row, form, btn);
        row.appendChild(btn);
      }
      btn.disabled = Boolean(ta.disabled);
      if (!ta.getAttribute('data-sami-stk-focus')) {
        ta.setAttribute('data-sami-stk-focus', '1');
        ta.addEventListener('focus', function () {
          closeStickerPicker();
        });
      }
      if (!form.getAttribute('data-sami-stk-submit')) {
        form.setAttribute('data-sami-stk-submit', '1');
        form.addEventListener('submit', function () {
          if (!this.classList.contains('is-sending-stk')) {
            closeStickerPicker();
          }
        });
      }
    }
  }

  function hasNonTextMedia(bubble) {
    if (!bubble) return false;
    return Boolean(
      bubble.querySelector('img:not(.rounded-full), audio, a[download], .group\\/file, .group\\/img')
    );
  }

  function removeAdjacentStickerNode(pEl) {
    var next = pEl && pEl.nextElementSibling;
    if (next && next.getAttribute(STK_NODE_ATTR) === '1') {
      if (next.parentNode) next.parentNode.removeChild(next);
    }
    if (pEl) {
      pEl.classList.remove('sami-stk-raw-hidden');
      pEl.removeAttribute('data-sami-stk-id');
    }
  }

  function renderStickersInMessages() {
    var roots = document.querySelectorAll('[data-salim-chat-room="1"]');
    var containers = [];
    for (var ri = 0; ri < roots.length; ri++) {
      containers.push(roots[ri]);
    }
    if (containers.length === 0) {
      var chMsgs = document.querySelector('[data-salim-chat-ch]');
      if (chMsgs && chMsgs.parentElement) containers.push(chMsgs.parentElement);
    }
    if (containers.length === 0) return;

    for (var ci = 0; ci < containers.length; ci++) {
      var ps = containers[ci].querySelectorAll('p');
      for (var i = 0; i < ps.length; i++) {
        var p = ps[i];
        if (p.closest && p.closest('.sami-stk-picker')) continue;

        var raw = String(p.textContent || '').trim();
        var match = raw.length > 0 && raw.length <= 48 ? STK_RE.exec(raw) : null;
        var stk = match ? STICKER_MAP[match[1].toLowerCase()] : null;

        if (!stk) {
          if (p.hasAttribute('data-sami-stk-id')) {
            var oldBubble = p.parentElement;
            removeAdjacentStickerNode(p);
            if (oldBubble && oldBubble.classList.contains('sami-stk-bubble')) {
              oldBubble.classList.remove('sami-stk-bubble');
            }
          }
          continue;
        }

        var isReplyQuote = Boolean(p.closest && p.closest('div.border-r-4'));
        var alreadyId = p.getAttribute('data-sami-stk-id');
        var nextEl = p.nextElementSibling;
        if (alreadyId === stk.id && nextEl && nextEl.getAttribute(STK_NODE_ATTR) === '1') {
          if (!isReplyQuote && p.parentElement && !hasNonTextMedia(p.parentElement)) {
            p.parentElement.classList.add('sami-stk-bubble');
          }
          continue;
        }

        removeAdjacentStickerNode(p);
        p.setAttribute('data-sami-stk-id', stk.id);
        p.classList.add('sami-stk-raw-hidden');

        if (isReplyQuote) {
          var preview = document.createElement('div');
          preview.className = 'sami-stk-reply-preview';
          preview.setAttribute(STK_NODE_ATTR, '1');
          preview.appendChild(parseStickerSvg(stk.svg));
          var label = document.createElement('span');
          label.textContent = 'ملصق: ' + stk.label;
          preview.appendChild(label);
          if (p.parentNode) {
            p.parentNode.insertBefore(preview, p.nextSibling);
          }
        } else {
          var wrap = document.createElement('div');
          wrap.className = 'sami-stk-msg-wrap';
          wrap.setAttribute(STK_NODE_ATTR, '1');
          wrap.setAttribute('data-stk-id', stk.id);
          wrap.setAttribute('role', 'img');
          wrap.setAttribute('aria-label', 'ملصق ' + stk.label);
          wrap.title = stk.label;
          wrap.appendChild(parseStickerSvg(stk.svg));
          wrap.addEventListener('click', function (ev) {
            var el = ev.currentTarget;
            if (!el) return;
            el.classList.remove('is-wiggling');
            void el.offsetWidth;
            el.classList.add('is-wiggling');
          });
          wrap.addEventListener('animationend', function (ev) {
            if (ev.animationName === 'samiStkWiggle' && ev.currentTarget) {
              ev.currentTarget.classList.remove('is-wiggling');
            }
          });
          if (p.parentNode) {
            p.parentNode.insertBefore(wrap, p.nextSibling);
            var bubble = p.parentElement;
            if (bubble && !hasNonTextMedia(bubble)) {
              bubble.classList.add('sami-stk-bubble');
            }
          }
        }
      }
    }
  }

  function runScan() {
    injectToggleButtons();
    renderStickersInMessages();
  }

  function scheduleScan() {
    if (scanRaf) return;
    scanRaf = window.requestAnimationFrame(function () {
      scanRaf = 0;
      runScan();
    });
  }

  // Close picker on outside tap
  document.addEventListener(
    'click',
    function (ev) {
      if (!activePicker) return;
      var t = ev.target;
      if (t && t.closest && (t.closest('.sami-stk-picker') || t.closest('.sami-stk-toggle-btn'))) {
        return;
      }
      closeStickerPicker();
    },
    true
  );

  // Close picker on Escape key
  document.addEventListener(
    'keydown',
    function (ev) {
      if (ev.key === 'Escape' && activePicker) {
        ev.preventDefault();
        closeStickerPicker();
      }
    },
    true
  );

  function init() {
    runScan();
    try {
      var root = document.getElementById('root') || document.body;
      var obs = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var t = muts[i].target;
          if (t && t.nodeType === 1 && t.closest) {
            if (
              t.closest('.sami-stk-picker') ||
              t.closest('.sami-stk-msg-wrap') ||
              t.closest('.sami-stk-reply-preview') ||
              t.closest('.salim-nav-dock-wrap') ||
              t.closest('.salim-ad-carousel-shell')
            ) {
              continue;
            }
          }
          scheduleScan();
          return;
        }
      });
      obs.observe(root, { childList: true, subtree: true, characterData: true });
    } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
