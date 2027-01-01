/**
 * Salim Channels Page — Premium Advertising Banner Carousel, Admin Banner Manager,
 * Bespoke Gold Emblems, Laurel Crests & Liquid Silk FX.
 * Non-destructive enhancer strictly scoped to `.salim-channels-stage`.
 * Only inserts tagged nodes (`data-salim-ch-enh="1"`) without removing React-owned DOM elements.
 */
(function () {
  'use strict';

  var ENH_ATTR = 'data-salim-ch-enh';
  var ENH_DONE = 'data-salim-ch-ready';
  var AUTO_PLAY_MS = 5200;

  var DEFAULT_BANNERS = [
    {
      id: 'banner_salim_vip',
      title: 'قناة Salim VIP',
      subtitle: 'توصيات وتحليلات حصرية وإدارة صفقات احترافية بأعلى دقة',
      badge: 'VIP حصري',
      ctaLabel: 'عرض باقة VIP',
      imageUrl: '/assets/banners/banner-vip.jpg',
      linkType: 'package',
      linkTarget: 'VIP',
      order: 1,
      isActive: true,
    },
    {
      id: 'banner_salim_analysis',
      title: 'التحليل والتداول الاحترافي',
      subtitle: 'متابعة يومية لحركة الأسواق العالمية ومناطق الدخول الذكية',
      badge: 'تحليل يومي',
      ctaLabel: 'دخول القناة العامة',
      imageUrl: '/assets/banners/banner-analysis.jpg',
      linkType: 'channel',
      linkTarget: 'العامة',
      order: 2,
      isActive: true,
    },
    {
      id: 'banner_salim_scalping',
      title: 'قناة Salim Scalping',
      subtitle: 'صفقات سريعة ومدروسة لاقتناص الفرص اللحظية بثقة وانضباط',
      badge: 'Scalping',
      ctaLabel: 'استكشف Scalping',
      imageUrl: '/assets/banners/banner-scalping.jpg',
      linkType: 'package',
      linkTarget: 'Scalping',
      order: 3,
      isActive: true,
    },
    {
      id: 'banner_salim_journey',
      title: 'باقات الرحلة إلى 3000$ · 5000$ · 10,000$',
      subtitle: 'خطط نمو متدرجة لتطوير رأس المال وفق استراتيجية واضحة',
      badge: 'باقات الرحلة',
      ctaLabel: 'تصفح الباقات',
      imageUrl: '/assets/banners/banner-journey.jpg',
      linkType: 'section',
      linkTarget: 'packages',
      order: 4,
      isActive: true,
    },
    {
      id: 'banner_salim_gold',
      title: 'Physical Gold — شراء وبيع الذهب',
      subtitle: 'تغطية شاملة لفرص الذهب المادي ونقاط الشراء والبيع المميزة',
      badge: 'الذهب المادي',
      ctaLabel: 'تصفح قناة الذهب',
      imageUrl: '/assets/banners/banner-gold.jpg',
      linkType: 'channel',
      linkTarget: 'Gold',
      order: 5,
      isActive: true,
    },
  ];

  /* ---------- 1. SATIN CHAMPAGNE GOLD GRADIENT DEFS (UNIQUE PER SVG) ---------- */
  var svgUidSeq = 0;
  function nextUid(prefix) {
    svgUidSeq += 1;
    return String(prefix || 'sg') + '_' + svgUidSeq + '_';
  }

  function goldDefs(idPrefix) {
    return (
      '<defs>' +
      '<linearGradient id="' + idPrefix + 'g1" x1="0%" y1="0%" x2="100%" y2="100%">' +
      '<stop offset="0%" stop-color="#fff8d6"/>' +
      '<stop offset="28%" stop-color="#f6d679"/>' +
      '<stop offset="62%" stop-color="#c9952a"/>' +
      '<stop offset="100%" stop-color="#6b4b12"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + idPrefix + 'g2" x1="0%" y1="0%" x2="0%" y2="100%">' +
      '<stop offset="0%" stop-color="#fffbe6"/>' +
      '<stop offset="46%" stop-color="#edd072"/>' +
      '<stop offset="82%" stop-color="#b8841e"/>' +
      '<stop offset="100%" stop-color="#7c5613"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + idPrefix + 'g3" x1="100%" y1="0%" x2="0%" y2="100%">' +
      '<stop offset="0%" stop-color="#fff2b5"/>' +
      '<stop offset="44%" stop-color="#d4a034"/>' +
      '<stop offset="100%" stop-color="#52370b"/>' +
      '</linearGradient>' +
      '<radialGradient id="' + idPrefix + 'rg" cx="50%" cy="34%" r="64%">' +
      '<stop offset="0%" stop-color="#f8d876" stop-opacity="0.34"/>' +
      '<stop offset="55%" stop-color="#c69024" stop-opacity="0.10"/>' +
      '<stop offset="100%" stop-color="#000000" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<radialGradient id="' + idPrefix + 'spec" cx="35%" cy="28%" r="55%">' +
      '<stop offset="0%" stop-color="#ffffff" stop-opacity="0.72"/>' +
      '<stop offset="42%" stop-color="#ffe9a6" stop-opacity="0.22"/>' +
      '<stop offset="100%" stop-color="#b8841e" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<filter id="' + idPrefix + 'ds" x="-22%" y="-22%" width="144%" height="144%">' +
      '<feDropShadow dx="0" dy="2.5" stdDeviation="2.1" flood-color="#000000" flood-opacity="0.65"/>' +
      '</filter>' +
      '</defs>'
    );
  }

  /* ---------- 2. LIQUID SILK WAVE SVGs ---------- */
  function createSilkWavesSvg(className, uid) {
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<svg class="' + className + '" viewBox="0 0 600 180" preserveAspectRatio="none" aria-hidden="true" ' + ENH_ATTR + '="1">' +
      '<defs>' +
      '<linearGradient id="silk_' + uid + '" x1="0%" y1="0%" x2="100%" y2="100%">' +
      '<stop offset="0%" stop-color="#fff0a8" stop-opacity="0.0"/>' +
      '<stop offset="30%" stop-color="#f5c654" stop-opacity="0.28"/>' +
      '<stop offset="65%" stop-color="#ffe794" stop-opacity="0.36"/>' +
      '<stop offset="100%" stop-color="#b87a14" stop-opacity="0.0"/>' +
      '</linearGradient>' +
      '<linearGradient id="silkB_' + uid + '" x1="100%" y1="0%" x2="0%" y2="100%">' +
      '<stop offset="0%" stop-color="#ffe588" stop-opacity="0.0"/>' +
      '<stop offset="45%" stop-color="#f2bd46" stop-opacity="0.24"/>' +
      '<stop offset="100%" stop-color="#8b5a0d" stop-opacity="0.0"/>' +
      '</linearGradient>' +
      '</defs>' +
      '<path d="M-20,148 C90,92 175,168 310,118 C430,72 520,136 620,64" fill="none" stroke="url(#silk_' + uid + ')" stroke-width="1.4"/>' +
      '<path d="M-20,162 C110,108 195,174 335,126 C455,84 535,144 620,82" fill="none" stroke="url(#silk_' + uid + ')" stroke-width="0.85" opacity="0.65"/>' +
      '<path d="M-20,132 C80,76 165,152 295,104 C415,58 505,122 620,46" fill="none" stroke="url(#silkB_' + uid + ')" stroke-width="0.9" opacity="0.58"/>' +
      '<path d="M-10,18 C120,62 230,8 370,48 C480,78 545,28 615,44" fill="none" stroke="url(#silkB_' + uid + ')" stroke-width="1.05" opacity="0.45"/>' +
      '</svg>';
    return wrap.firstChild;
  }

  function createBackdropSilkSvg() {
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<svg class="salim-ch-silk-bg-svg" viewBox="0 0 800 1200" preserveAspectRatio="xMidYMid slice" aria-hidden="true" ' + ENH_ATTR + '="1">' +
      '<defs>' +
      '<linearGradient id="bgSilkA" x1="0%" y1="0%" x2="100%" y2="100%">' +
      '<stop offset="0%" stop-color="#f5c654" stop-opacity="0"/>' +
      '<stop offset="35%" stop-color="#ffdf7d" stop-opacity="0.22"/>' +
      '<stop offset="70%" stop-color="#c98e20" stop-opacity="0.16"/>' +
      '<stop offset="100%" stop-color="#7a5109" stop-opacity="0"/>' +
      '</linearGradient>' +
      '</defs>' +
      '<path d="M-60,120 C160,30 320,240 540,140 C690,72 780,120 860,60" fill="none" stroke="url(#bgSilkA)" stroke-width="2.2"/>' +
      '<path d="M-60,148 C180,62 340,268 560,168 C700,104 790,148 860,88" fill="none" stroke="url(#bgSilkA)" stroke-width="1.0" opacity="0.6"/>' +
      '<path d="M-60,620 C140,510 310,730 560,590 C700,510 780,580 860,480" fill="none" stroke="url(#bgSilkA)" stroke-width="2.0"/>' +
      '<path d="M-60,654 C160,548 330,764 580,624 C720,544 790,606 860,518" fill="none" stroke="url(#bgSilkA)" stroke-width="1.0" opacity="0.5"/>' +
      '<path d="M-60,1030 C160,920 340,1120 560,1010 C710,938 780,1020 860,950" fill="none" stroke="url(#bgSilkA)" stroke-width="2.4"/>' +
      '<path d="M-60,1062 C180,956 360,1152 580,1042 C725,972 795,1050 860,982" fill="none" stroke="url(#bgSilkA)" stroke-width="1.1" opacity="0.65"/>' +
      '</svg>';
    return wrap.firstChild;
  }

  /* ---------- 3. BESPOKE 3D METALLIC GOLD VECTOR SVG EMBLEMS ---------- */
  function svgMedalRosette() {
    var uid = nextUid('md');
    return (
      '<svg viewBox="0 0 48 48" width="32" height="32" fill="none" aria-hidden="true">' +
      goldDefs(uid) +
      '<circle cx="24" cy="19" r="16" fill="url(#' + uid + 'rg)"/>' +
      '<g filter="url(#' + uid + 'ds)">' +
      '<path d="M18 28 L14 44 L24 39.2 L34 44 L30 28 Z" fill="url(#' + uid + 'g3)" stroke="#fff4c8" stroke-width="0.8" stroke-linejoin="round"/>' +
      '<path d="M24 30 L24 39.2 L34 44 L30 28 Z" fill="#3f2a06" opacity="0.34"/>' +
      '<circle cx="24" cy="19" r="12.5" fill="url(#' + uid + 'g1)" stroke="#fff8dc" stroke-width="1"/>' +
      '<circle cx="24" cy="19" r="9.8" fill="#171107" stroke="url(#' + uid + 'g2)" stroke-width="1.15"/>' +
      '<circle cx="24" cy="19" r="9.8" fill="url(#' + uid + 'spec)" opacity="0.36"/>' +
      '<circle cx="24" cy="19" r="12.5" fill="none" stroke="#855f16" stroke-width="0.5" stroke-dasharray="1.8 1.8"/>' +
      '<text x="24" y="21.9" text-anchor="middle" font-size="8.2" font-weight="900" font-family="Alexandria, Cairo, Arial, sans-serif" fill="#ffe99c" letter-spacing="0.4">VIP</text>' +
      '<polygon points="24,10.6 25.1,12.6 27.3,12.9 25.7,14.4 26.1,16.5 24,15.5 21.9,16.5 22.3,14.4 20.7,12.9 22.9,12.6" fill="#fff3c4" opacity="0.92" transform="scale(0.55) translate(19.6 6.2)"/>' +
      '</g>' +
      '</svg>'
    );
  }

  function svgRoyalCrown(sizeW, sizeH, uidBase) {
    var uid = nextUid(uidBase || 'cr');
    return (
      '<svg viewBox="0 0 64 56" width="' + sizeW + '" height="' + sizeH + '" aria-hidden="true">' +
      goldDefs(uid) +
      '<ellipse cx="32" cy="30" rx="28" ry="22" fill="url(#' + uid + 'rg)"/>' +
      '<g filter="url(#' + uid + 'ds)">' +
      '<path d="M12 39 L8 22 L20 29 L32 13 L44 29 L56 22 L52 39 Z" fill="#23190a" opacity="0.72"/>' +
      '<path d="M10 39 L5.5 18.5 L19.5 28 L32 10.5 L44.5 28 L58.5 18.5 L54 39 Z" fill="url(#' + uid + 'g1)" stroke="#fff6d0" stroke-width="1" stroke-linejoin="round"/>' +
      '<path d="M19.5 28 L32 12 L32 39 L10 39 Z" fill="url(#' + uid + 'spec)" opacity="0.42"/>' +
      '<path d="M44.5 28 L32 12 L32 39 L54 39 Z" fill="#4f3509" opacity="0.32"/>' +
      '<path d="M22 39 L26.5 25.5 L32 16 L37.5 25.5 L42 39 Z" fill="url(#' + uid + 'g2)" stroke="#fff7d6" stroke-width="0.65" opacity="0.88"/>' +
      '<rect x="10.5" y="39" width="43" height="6.2" rx="3.1" fill="url(#' + uid + 'g2)" stroke="#fff6cc" stroke-width="0.85"/>' +
      '<line x1="14" y1="41.2" x2="50" y2="41.2" stroke="#fffbe6" stroke-width="0.8" opacity="0.75"/>' +
      '<circle cx="22" cy="42.1" r="1.45" fill="#fff7d6" stroke="#7d5510" stroke-width="0.5"/>' +
      '<circle cx="32" cy="42.1" r="1.8" fill="#10b981" stroke="#fff3c4" stroke-width="0.6"/>' +
      '<circle cx="42" cy="42.1" r="1.45" fill="#fff7d6" stroke="#7d5510" stroke-width="0.5"/>' +
      '<circle cx="5.5" cy="17.2" r="2.7" fill="url(#' + uid + 'g2)" stroke="#fff8dc" stroke-width="0.75"/>' +
      '<circle cx="58.5" cy="17.2" r="2.7" fill="url(#' + uid + 'g2)" stroke="#fff8dc" stroke-width="0.75"/>' +
      '<polygon points="32,5 35.6,9.5 32,13.6 28.4,9.5" fill="url(#' + uid + 'g2)" stroke="#fffbe6" stroke-width="0.8"/>' +
      '<circle cx="32" cy="9.4" r="1.15" fill="#ffffff" opacity="0.9"/>' +
      '<circle cx="32" cy="30" r="2.2" fill="#fff6cc" stroke="#855f16" stroke-width="0.6"/>' +
      '</g>' +
      '</svg>'
    );
  }

  function svgAirplane3D() {
    var uid = nextUid('pl');
    return (
      '<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">' +
      goldDefs(uid) +
      '<circle cx="32" cy="32" r="27" fill="url(#' + uid + 'rg)"/>' +
      '<g filter="url(#' + uid + 'ds)">' +
      '<path d="M10 47 Q19 42 27 37" fill="none" stroke="url(#' + uid + 'g2)" stroke-width="1.8" stroke-linecap="round" opacity="0.48"/>' +
      '<path d="M14 50 Q21 46 26 42" fill="none" stroke="#fff4c4" stroke-width="1.1" stroke-linecap="round" opacity="0.34"/>' +
      '<g transform="rotate(-26 32 32)">' +
      '<path d="M54 32 C54 29 49.5 27.6 44 27.6 L35 27.6 L21.5 11.5 L15.5 11.5 L23.5 27.6 L13.5 27.6 L8.5 21.5 L5 21.5 L8 32 L5 42.5 L8.5 42.5 L13.5 36.4 L23.5 36.4 L15.5 52.5 L21.5 52.5 L35 36.4 L44 36.4 C49.5 36.4 54 35 54 32 Z" fill="url(#' + uid + 'g1)" stroke="#fff7d6" stroke-width="1.05" stroke-linejoin="round"/>' +
      '<path d="M35 32 L21.5 52.5 L15.5 52.5 L23.5 36.4 L13.5 36.4 L8.5 42.5 L5 42.5 L8 32 Z" fill="#4f3509" opacity="0.28"/>' +
      '<path d="M15.5 11.5 L21.5 11.5 L35 27.6 L28.5 27.6 Z" fill="#fff8dc" opacity="0.44"/>' +
      '<path d="M13 30.1 L47 30.1" stroke="#fffbe8" stroke-width="1.4" stroke-linecap="round" opacity="0.88"/>' +
      '<path d="M44 29.3 C48 29.3 50.8 30.2 51.6 32 C50.8 33.8 48 34.7 44 34.7 Z" fill="#fff6cc" opacity="0.52"/>' +
      '<circle cx="42.5" cy="31.5" r="1.2" fill="#23190a" opacity="0.55"/>' +
      '</g>' +
      '</g>' +
      '</svg>'
    );
  }

  function svgDiamond3D() {
    var uid = nextUid('dm');
    return (
      '<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">' +
      goldDefs(uid) +
      '<circle cx="32" cy="32" r="26" fill="url(#' + uid + 'rg)"/>' +
      '<g filter="url(#' + uid + 'ds)">' +
      '<polygon points="16,15 48,15 57,27 32,53 7,27" fill="url(#' + uid + 'g1)" stroke="#fff8dc" stroke-width="1.15" stroke-linejoin="round"/>' +
      '<polygon points="16,15 26,27 7,27" fill="#fff7d2" opacity="0.62"/>' +
      '<polygon points="16,15 32,15 26,27" fill="#ffe89c" opacity="0.42"/>' +
      '<polygon points="32,15 48,15 38,27" fill="#c99020" opacity="0.5"/>' +
      '<polygon points="48,15 57,27 38,27" fill="#8b6012" opacity="0.56"/>' +
      '<polygon points="22,27 42,27 32,53" fill="url(#' + uid + 'g2)" opacity="0.86"/>' +
      '<polygon points="7,27 22,27 32,53" fill="#ffe9a6" opacity="0.28"/>' +
      '<polygon points="42,27 57,27 32,53" fill="#4f3509" opacity="0.38"/>' +
      '<polygon points="22,15 42,15 38,27 26,27" fill="url(#' + uid + 'spec)" opacity="0.68"/>' +
      '<polyline points="7,27 57,27" fill="none" stroke="#fffbe8" stroke-width="1.15"/>' +
      '<polyline points="16,15 26,27 32,53 38,27 48,15" fill="none" stroke="#fff6d0" stroke-width="0.95" opacity="0.85"/>' +
      '<polyline points="22,27 32,15 42,27" fill="none" stroke="#fffbe6" stroke-width="0.7" opacity="0.65"/>' +
      '<path d="M47 10 L48.3 13.5 L51.8 14.8 L48.3 16.1 L47 19.6 L45.7 16.1 L42.2 14.8 L45.7 13.5 Z" fill="#fffbe6" opacity="0.95"/>' +
      '<circle cx="15" cy="21" r="1.4" fill="#fffbe6" opacity="0.85"/>' +
      '</g>' +
      '</svg>'
    );
  }

  function svgVipShield3D() {
    var uid = nextUid('vp');
    return (
      '<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">' +
      goldDefs(uid) +
      '<circle cx="32" cy="32" r="27" fill="url(#' + uid + 'rg)"/>' +
      '<g filter="url(#' + uid + 'ds)">' +
      '<path d="M12.5 39 C7.5 31.5 8.5 21 15 15.5 M10.5 28.5 C5.8 25 5.8 20 9.5 16 M15.5 44 C19 48.5 23.5 51.5 28 53" fill="none" stroke="url(#' + uid + 'g2)" stroke-width="2.1" stroke-linecap="round"/>' +
      '<path d="M51.5 39 C56.5 31.5 55.5 21 49 15.5 M53.5 28.5 C58.2 25 58.2 20 54.5 16 M48.5 44 C45 48.5 40.5 51.5 36 53" fill="none" stroke="url(#' + uid + 'g2)" stroke-width="2.1" stroke-linecap="round"/>' +
      '<path d="M32 7.5 L49.5 13.8 L47.2 31.5 C45.8 41.8 39 48.5 32 53 C25 48.5 18.2 41.8 16.8 31.5 L14.5 13.8 Z" fill="url(#' + uid + 'g1)" stroke="#fff7d6" stroke-width="1" stroke-linejoin="round"/>' +
      '<path d="M32 12 L45.2 16.8 L43.4 31 C42.2 39.2 37.2 44.5 32 48.2 C26.8 44.5 21.8 39.2 20.6 31 L18.8 16.8 Z" fill="#140f06" stroke="#c9952a" stroke-width="0.95" stroke-linejoin="round"/>' +
      '<path d="M32 12 L45.2 16.8 L43.4 31 C42.2 39.2 37.2 44.5 32 48.2 Z" fill="#000000" opacity="0.28"/>' +
      '<path d="M32 12 L18.8 16.8 L20.6 31 C21.8 39.2 26.8 44.5 32 48.2 Z" fill="url(#' + uid + 'spec)" opacity="0.24"/>' +
      '<polygon points="32,16.5 34.4,19.8 32,22.2 29.6,19.8" fill="url(#' + uid + 'g2)" stroke="#fff8dc" stroke-width="0.5"/>' +
      '<text x="32" y="34.5" text-anchor="middle" font-size="12.6" font-weight="900" font-family="Alexandria, Cairo, Arial, sans-serif" fill="url(#' + uid + 'g2)" letter-spacing="0.8">VIP</text>' +
      '<line x1="25" y1="38.2" x2="39" y2="38.2" stroke="url(#' + uid + 'g2)" stroke-width="0.9" stroke-linecap="round" opacity="0.72"/>' +
      '</g>' +
      '</svg>'
    );
  }

  function svgRisingChart3D() {
    var uid = nextUid('rc');
    return (
      '<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">' +
      goldDefs(uid) +
      '<circle cx="32" cy="32" r="27" fill="url(#' + uid + 'rg)"/>' +
      '<g filter="url(#' + uid + 'ds)">' +
      '<line x1="8" y1="51.5" x2="56" y2="51.5" stroke="#c9952a" stroke-width="1" stroke-linecap="round" opacity="0.48"/>' +
      '<line x1="15" y1="32" x2="15" y2="49" stroke="#f7e8b2" stroke-width="1.6" stroke-linecap="round"/>' +
      '<rect x="11.4" y="38.5" width="7.2" height="7.5" rx="1.6" fill="url(#' + uid + 'g3)" stroke="#fff5cc" stroke-width="0.85"/>' +
      '<line x1="27" y1="24" x2="27" y2="48" stroke="#f7e8b2" stroke-width="1.6" stroke-linecap="round"/>' +
      '<rect x="23.4" y="30" width="7.2" height="13.5" rx="1.6" fill="url(#' + uid + 'g1)" stroke="#fff6d0" stroke-width="0.85"/>' +
      '<line x1="39" y1="20" x2="39" y2="44" stroke="#f7e8b2" stroke-width="1.6" stroke-linecap="round"/>' +
      '<rect x="35.4" y="25.5" width="7.2" height="12.5" rx="1.6" fill="url(#' + uid + 'g1)" stroke="#fff6d0" stroke-width="0.85"/>' +
      '<line x1="50.5" y1="12" x2="50.5" y2="39" stroke="#fff8dc" stroke-width="1.7" stroke-linecap="round"/>' +
      '<rect x="46.9" y="17.5" width="7.2" height="16" rx="1.6" fill="url(#' + uid + 'g2)" stroke="#fffbe6" stroke-width="0.95"/>' +
      '<path d="M9.5 34.5 L22 28 L31.5 29.5 L49.5 11.5" fill="none" stroke="url(#' + uid + 'g2)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M9.5 34.5 L22 28 L31.5 29.5 L49.5 11.5" fill="none" stroke="#fffbe8" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" opacity="0.72"/>' +
      '<polygon points="41.5,11 52,9.5 50.5,20 47.4,14.8" fill="url(#' + uid + 'g2)" stroke="#fffbe6" stroke-width="0.8" stroke-linejoin="round"/>' +
      '</g>' +
      '</svg>'
    );
  }

  function svgTvPlayGold() {
    var uid = nextUid('tv');
    return (
      '<svg class="salim-ch-tv-svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="url(#' + uid + 'g2)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ' + ENH_ATTR + '="1">' +
      goldDefs(uid) +
      '<rect x="2.5" y="6" width="19" height="14" rx="3.2" stroke="#f4d685"/>' +
      '<path d="M8 2.5 L12 6 L16 2.5" stroke="#f4d685"/>' +
      '<polygon points="10,10 15.5,13 10,16" fill="#f4d685" stroke="none"/>' +
      '</svg>'
    );
  }

  function pickPackageIconSvg(text) {
    var lower = String(text || '').toLowerCase();
    if (lower.indexOf('3000') !== -1 || lower.indexOf('٣٠٠٠') !== -1) return svgAirplane3D();
    if (lower.indexOf('5000') !== -1 || lower.indexOf('٥٠٠٠') !== -1) return svgRoyalCrown(48, 42, 'pcr');
    if (lower.indexOf('10,000') !== -1 || lower.indexOf('10000') !== -1 || lower.indexOf('مميز') !== -1) return svgDiamond3D();
    if (lower.indexOf('vip') !== -1) return svgVipShield3D();
    if (lower.indexOf('scalp') !== -1 || lower.indexOf('سكالب') !== -1) return svgRisingChart3D();
    return svgRoyalCrown(46, 40, 'pfb');
  }

  function pickPackageIconImageUrl(text) {
    var lower = String(text || '').toLowerCase();
    if (lower.indexOf('3000') !== -1 || lower.indexOf('٣٠٠٠') !== -1) return '/assets/pkg-icons/icon-3000-opt.jpg';
    if (lower.indexOf('5000') !== -1 || lower.indexOf('٥٠٠٠') !== -1) return '/assets/pkg-icons/icon-5000-opt.jpg';
    if (lower.indexOf('10,000') !== -1 || lower.indexOf('10000') !== -1 || lower.indexOf('مميز') !== -1) return '/assets/pkg-icons/icon-10000-opt.jpg';
    if (lower.indexOf('vip') !== -1) return '/assets/pkg-icons/icon-vip-shield-opt.jpg';
    if (lower.indexOf('scalp') !== -1 || lower.indexOf('سكالب') !== -1) return '/assets/pkg-icons/icon-scalping-opt.jpg';
    return '/assets/pkg-icons/icon-5000-opt.jpg';
  }

  function createGold3dImg(url, className, widthPx, heightPx) {
    var retried = false;
    var h = typeof heightPx === 'number' ? heightPx : widthPx;
    var preStatus = window.__salimPredecodedStatus && window.__salimPredecodedStatus[url];
    var preImg = window.__salimPredecodedImages && window.__salimPredecodedImages[url];
    var isAlreadyReady = preStatus === 'ready' || Boolean(preImg && preImg.complete && preImg.naturalWidth > 0);
    var img = document.createElement('img');
    img.className = className + (isAlreadyReady ? ' is-ready' : '');
    img.width = widthPx;
    img.height = h;
    img.alt = '';
    img.loading = 'eager';
    img.decoding = 'async';
    try { img.fetchPriority = 'high'; } catch (e) {}
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.setAttribute('aria-hidden', 'true');
    img.setAttribute('draggable', 'false');
    var markReady = function () {
      if (!img.classList.contains('is-ready')) {
        img.classList.add('is-ready');
      }
    };
    if (!isAlreadyReady) {
      img.addEventListener('load', function () {
        if (typeof img.decode === 'function') {
          img.decode().then(markReady)['catch'](markReady);
        } else {
          markReady();
        }
      }, { once: true });
      window.setTimeout(markReady, 1200);
    }
    img.addEventListener('error', function () {
      if (retried) {
        markReady();
        return;
      }
      retried = true;
      window.setTimeout(function () {
        img.src = url + (url.indexOf('?') === -1 ? '?retry=1' : '&retry=1');
      }, 300);
    });
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      markReady();
    }
    return img;
  }

  function createPackageIconEl(text) {
    var iconEl = document.createElement('span');
    iconEl.className = 'salim-pkg-3d-icon';
    iconEl.setAttribute(ENH_ATTR, '1');
    var imgUrl = pickPackageIconImageUrl(text);
    iconEl.appendChild(createGold3dImg(imgUrl, 'salim-pkg-3d-img', 68, 68));
    return iconEl;
  }

  function createChannelCardFiligreeSvg(variantIdx) {
    var uid = nextUid('cf');
    var flip = variantIdx % 2 === 1;
    var wrap = document.createElement('div');
    wrap.className = 'salim-ch-filigree-layer' + (flip ? ' is-mirrored' : '');
    wrap.setAttribute(ENH_ATTR, '1');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML =
      '<svg class="salim-ch-filigree-svg" viewBox="0 0 600 160" preserveAspectRatio="none" fill="none" aria-hidden="true">' +
      '<defs>' +
      '<linearGradient id="' + uid + 'a" x1="0%" y1="100%" x2="100%" y2="0%">' +
      '<stop offset="0%" stop-color="#fff9da" stop-opacity="0.92"/>' +
      '<stop offset="28%" stop-color="#f4c450" stop-opacity="0.68"/>' +
      '<stop offset="62%" stop-color="#a87216" stop-opacity="0.22"/>' +
      '<stop offset="100%" stop-color="#5c3c08" stop-opacity="0"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + uid + 'b" x1="0%" y1="0%" x2="100%" y2="100%">' +
      '<stop offset="0%" stop-color="#fff4c2" stop-opacity="0.72"/>' +
      '<stop offset="40%" stop-color="#e5ae3a" stop-opacity="0.34"/>' +
      '<stop offset="100%" stop-color="#6e480a" stop-opacity="0"/>' +
      '</linearGradient>' +
      '<radialGradient id="' + uid + 'g" cx="50%" cy="50%" r="50%">' +
      '<stop offset="0%" stop-color="#fffef2" stop-opacity="1"/>' +
      '<stop offset="32%" stop-color="#f8d264" stop-opacity="0.72"/>' +
      '<stop offset="100%" stop-color="#f8d264" stop-opacity="0"/>' +
      '</radialGradient>' +
      '</defs>' +
      /* Flowing sweeping left-to-bottom silk gold ribbons */
      '<path d="M-10,148 C64,110 132,76 232,102 C310,122 396,154 520,144" stroke="url(#' + uid + 'a)" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M-14,126 C52,88 124,62 218,86 C300,108 386,146 498,136" stroke="url(#' + uid + 'a)" stroke-width="0.95" opacity="0.65" stroke-linecap="round"/>' +
      '<path d="M-8,162 C78,128 154,104 260,128 C338,146 420,162 560,152" stroke="url(#' + uid + 'a)" stroke-width="0.7" opacity="0.48" stroke-linecap="round"/>' +
      /* Delicate top-left sweeping corner arc */
      '<path d="M-6,46 C38,18 98,6 178,4" stroke="url(#' + uid + 'b)" stroke-width="1.3" opacity="0.78" stroke-linecap="round"/>' +
      '<path d="M-8,66 C44,32 108,16 196,10" stroke="url(#' + uid + 'b)" stroke-width="0.7" opacity="0.45" stroke-linecap="round"/>' +
      /* Specular pearl flares along border corners */
      '<circle cx="16" cy="118" r="14" fill="url(#' + uid + 'g)" opacity="0.82"/>' +
      '<circle cx="16" cy="118" r="2.2" fill="#fffef8"/>' +
      '<circle cx="48" cy="14" r="10" fill="url(#' + uid + 'g)" opacity="0.65"/>' +
      '<circle cx="48" cy="14" r="1.6" fill="#fff9df"/>' +
      '<circle cx="578" cy="144" r="15" fill="url(#' + uid + 'g)" opacity="0.72"/>' +
      '<circle cx="578" cy="144" r="2.1" fill="#fffef6"/>' +
      '<circle cx="142" cy="108" r="1.3" fill="#fff1bd" opacity="0.75"/>' +
      '<circle cx="236" cy="126" r="1.1" fill="#f7d36c" opacity="0.65"/>' +
      '<circle cx="318" cy="140" r="1.2" fill="#fff4c8" opacity="0.6"/>' +
      '<circle cx="88" cy="48" r="1.0" fill="#ffe89c" opacity="0.58"/>' +
      '</svg>';
    return wrap;
  }

  function createConciergeFiligreeSvg() {
    var uid = nextUid('cm');
    var wrap = document.createElement('div');
    wrap.className = 'salim-pm-filigree-layer';
    wrap.setAttribute(ENH_ATTR, '1');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML =
      '<svg class="salim-pm-filigree-svg" viewBox="0 0 600 150" preserveAspectRatio="none" fill="none" aria-hidden="true">' +
      '<defs>' +
      '<linearGradient id="' + uid + 's" x1="0%" y1="100%" x2="100%" y2="0%">' +
      '<stop offset="0%" stop-color="#fffbe0" stop-opacity="0.92"/>' +
      '<stop offset="35%" stop-color="#f5c650" stop-opacity="0.64"/>' +
      '<stop offset="75%" stop-color="#b87e1c" stop-opacity="0.28"/>' +
      '<stop offset="100%" stop-color="#fff3be" stop-opacity="0.55"/>' +
      '</linearGradient>' +
      '<radialGradient id="' + uid + 'p" cx="50%" cy="50%" r="50%">' +
      '<stop offset="0%" stop-color="#fffff4" stop-opacity="1"/>' +
      '<stop offset="34%" stop-color="#fbd66c" stop-opacity="0.72"/>' +
      '<stop offset="100%" stop-color="#fbd66c" stop-opacity="0"/>' +
      '</radialGradient>' +
      '</defs>' +
      '<path d="M-12,134 C84,78 194,28 332,68 C438,98 518,128 612,72" stroke="url(#' + uid + 's)" stroke-width="2.1" stroke-linecap="round"/>' +
      '<path d="M-12,114 C96,58 206,12 346,52 C448,82 526,110 612,56" stroke="url(#' + uid + 's)" stroke-width="1.1" opacity="0.7" stroke-linecap="round"/>' +
      '<path d="M-12,24 C106,8 228,44 358,18 C452,0 536,12 612,42" stroke="url(#' + uid + 's)" stroke-width="1.2" opacity="0.62" stroke-linecap="round"/>' +
      '<circle cx="28" cy="112" r="18" fill="url(#' + uid + 'p)" opacity="0.78"/>' +
      '<circle cx="28" cy="112" r="2.6" fill="#fffef8"/>' +
      '<circle cx="572" cy="36" r="16" fill="url(#' + uid + 'p)" opacity="0.72"/>' +
      '<circle cx="572" cy="36" r="2.2" fill="#fffef6"/>' +
      '<circle cx="242" cy="14" r="14" fill="url(#' + uid + 'p)" opacity="0.65"/>' +
      '<circle cx="242" cy="14" r="1.9" fill="#fffbe2"/>' +
      '<circle cx="412" cy="128" r="15" fill="url(#' + uid + 'p)" opacity="0.68"/>' +
      '<circle cx="412" cy="128" r="2.0" fill="#fffbe2"/>' +
      '</svg>';
    return wrap;
  }

  function createVaultFiligreeSvg() {
    var uid = nextUid('vf');
    var wrap = document.createElement('div');
    wrap.className = 'salim-vault-filigree-layer';
    wrap.setAttribute(ENH_ATTR, '1');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML =
      '<svg class="salim-vault-filigree-svg" viewBox="0 0 600 900" preserveAspectRatio="none" fill="none" aria-hidden="true">' +
      '<defs>' +
      '<linearGradient id="' + uid + 'fg1" x1="0%" y1="0%" x2="100%" y2="100%">' +
      '<stop offset="0%" stop-color="#fff8d6" stop-opacity="0.95"/>' +
      '<stop offset="30%" stop-color="#f2c452" stop-opacity="0.82"/>' +
      '<stop offset="65%" stop-color="#b87e1c" stop-opacity="0.34"/>' +
      '<stop offset="100%" stop-color="#6e480a" stop-opacity="0.0"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + uid + 'fg2" x1="100%" y1="0%" x2="0%" y2="100%">' +
      '<stop offset="0%" stop-color="#fff3be" stop-opacity="0.9"/>' +
      '<stop offset="38%" stop-color="#e4af3e" stop-opacity="0.58"/>' +
      '<stop offset="100%" stop-color="#7a510c" stop-opacity="0.0"/>' +
      '</linearGradient>' +
      '<radialGradient id="' + uid + 'gl" cx="50%" cy="50%" r="50%">' +
      '<stop offset="0%" stop-color="#fffbe4" stop-opacity="1"/>' +
      '<stop offset="35%" stop-color="#f7cf62" stop-opacity="0.65"/>' +
      '<stop offset="100%" stop-color="#f7cf62" stop-opacity="0"/>' +
      '</radialGradient>' +
      '</defs>' +
      /* Top-left sweeping golden filigree swirl wrapping the 3D crown */
      '<path d="M-12,168 C22,126 38,68 96,42 C152,18 228,12 292,4" stroke="url(#' + uid + 'fg1)" stroke-width="2.4" stroke-linecap="round"/>' +
      '<path d="M-12,190 C32,140 52,82 114,52 C170,26 244,20 318,8" stroke="url(#' + uid + 'fg1)" stroke-width="1.2" opacity="0.72" stroke-linecap="round"/>' +
      '<path d="M4,126 C18,82 54,46 116,28 C166,14 218,16 254,4" stroke="url(#' + uid + 'fg2)" stroke-width="1.4" opacity="0.82"/>' +
      /* Top-right delicate golden corner flourishes */
      '<path d="M612,128 C578,86 556,42 496,20 C456,6 410,4 372,4" stroke="url(#' + uid + 'fg2)" stroke-width="2.0" stroke-linecap="round"/>' +
      '<path d="M612,150 C570,104 548,58 486,34 C446,18 398,16 356,10" stroke="url(#' + uid + 'fg2)" stroke-width="1.0" opacity="0.65"/>' +
      /* Bottom-left sweeping filigree ribbons */
      '<path d="M-12,732 C24,782 48,840 112,870 C166,894 236,896 296,898" stroke="url(#' + uid + 'fg1)" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M-12,756 C30,802 62,854 128,880 C184,900 248,898 320,894" stroke="url(#' + uid + 'fg1)" stroke-width="1.0" opacity="0.62"/>' +
      /* Bottom-right intense gold flow ribbons */
      '<path d="M612,718 C574,772 546,834 480,866 C424,894 352,894 282,898" stroke="url(#' + uid + 'fg2)" stroke-width="2.4" stroke-linecap="round"/>' +
      '<path d="M612,744 C568,796 534,850 468,878 C408,902 338,900 264,894" stroke="url(#' + uid + 'fg2)" stroke-width="1.15" opacity="0.72"/>' +
      /* Side vertical filigree thread hints */
      '<path d="M4,240 C16,320 -4,400 8,480 C18,550 2,610 6,670" stroke="url(#' + uid + 'fg1)" stroke-width="1.1" opacity="0.46"/>' +
      '<path d="M596,230 C584,310 604,395 592,475 C582,548 598,615 594,678" stroke="url(#' + uid + 'fg2)" stroke-width="1.1" opacity="0.46"/>' +
      /* Glowing pearl light flares along edges and corners */
      '<circle cx="28" cy="96" r="18" fill="url(#' + uid + 'gl)" opacity="0.82"/>' +
      '<circle cx="28" cy="96" r="3.2" fill="#fffef4"/>' +
      '<circle cx="96" cy="40" r="14" fill="url(#' + uid + 'gl)" opacity="0.72"/>' +
      '<circle cx="96" cy="40" r="2.2" fill="#fff9de"/>' +
      '<circle cx="514" cy="28" r="14" fill="url(#' + uid + 'gl)" opacity="0.68"/>' +
      '<circle cx="514" cy="28" r="2.2" fill="#fff9de"/>' +
      '<circle cx="566" cy="792" r="18" fill="url(#' + uid + 'gl)" opacity="0.82"/>' +
      '<circle cx="566" cy="792" r="3.0" fill="#fffef4"/>' +
      '<circle cx="116" cy="870" r="15" fill="url(#' + uid + 'gl)" opacity="0.75"/>' +
      '<circle cx="116" cy="870" r="2.4" fill="#fff9de"/>' +
      '<circle cx="468" cy="872" r="11" fill="url(#' + uid + 'gl)" opacity="0.62"/>' +
      '<circle cx="468" cy="872" r="1.8" fill="#fff9de"/>' +
      '<circle cx="592" cy="442" r="9" fill="url(#' + uid + 'gl)" opacity="0.55"/>' +
      '<circle cx="8" cy="458" r="9" fill="url(#' + uid + 'gl)" opacity="0.55"/>' +
      '</svg>';
    return wrap;
  }

  /* ---------- 4. MODERN WATCH-DIAL CIRCULAR CRESTS FOR CHANNEL CARDS ---------- */
  function buildLaurelCrest(kind, labelTop, _labelBottom, uid) {
    var centerArt = '';
    if (kind === 'general') {
      centerArt =
        '<path d="M28 32 L25 22 L32.5 27 L40 17 L47.5 27 L55 22 L52 32 Z" fill="url(#' + uid + 'g1)" stroke="#f7e8b2" stroke-width="0.7" stroke-linejoin="round"/>' +
        '<rect x="28" y="33.5" width="24" height="2.6" rx="1.3" fill="url(#' + uid + 'g2)"/>' +
        '<text x="40" y="50" text-anchor="middle" font-size="8.2" font-weight="600" font-family="IBM Plex Sans Arabic,Cairo,sans-serif" fill="#e5c267">العامة</text>';
    } else if (kind === 'vip') {
      centerArt =
        '<polygon points="40,15 47,21.5 43.5,29.5 36.5,29.5 33,21.5" fill="url(#' + uid + 'g1)" stroke="#f7e8b2" stroke-width="0.65"/>' +
        '<text x="40" y="45" text-anchor="middle" font-size="11.5" font-weight="700" font-family="Alexandria,Georgia,serif" fill="#f8f5ee">Salim</text>' +
        '<text x="40" y="57" text-anchor="middle" font-size="9" font-weight="700" font-family="JetBrains Mono,monospace" fill="#e5c267" letter-spacing="1.4">VIP</text>';
    } else if (kind === 'scalping') {
      centerArt =
        '<path d="M26 36 L33.5 28.5 L39.5 32.5 L52 20" fill="none" stroke="url(#' + uid + 'g2)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<polyline points="46.5,20 52.5,20 51.5,26" fill="none" stroke="#f7e8b2" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<rect x="27" y="36" width="5" height="5" rx="1" fill="url(#' + uid + 'g1)"/>' +
        '<rect x="35" y="32.5" width="5" height="8.5" rx="1" fill="url(#' + uid + 'g1)"/>' +
        '<rect x="43" y="28.5" width="5" height="12.5" rx="1" fill="url(#' + uid + 'g1)"/>' +
        '<text x="40" y="53.5" text-anchor="middle" font-size="7.8" font-weight="600" font-family="Alexandria,sans-serif" fill="#e5c267">Scalping</text>';
    } else if (kind === '3000') {
      centerArt =
        '<text x="40" y="29" text-anchor="middle" font-size="7.2" font-weight="500" font-family="IBM Plex Sans Arabic,sans-serif" fill="#c2b9a8">الرحلة إلى</text>' +
        '<text x="40" y="46" text-anchor="middle" font-size="13.5" font-weight="700" font-family="JetBrains Mono,monospace" fill="url(#' + uid + 'g2)">$3000</text>' +
        '<path d="M28 53 H52" stroke="url(#' + uid + 'g1)" stroke-width="0.9" opacity="0.4"/>';
    } else if (kind === 'gold') {
      centerArt =
        '<polygon points="25,33 34,25 46,25 55,33" fill="url(#' + uid + 'g1)" stroke="#f7e8b2" stroke-width="0.65"/>' +
        '<polygon points="21,40 28.5,33 39,33 43.5,40" fill="url(#' + uid + 'g2)" stroke="#f7e8b2" stroke-width="0.6"/>' +
        '<polygon points="36.5,40 42,33 51.5,33 59,40" fill="url(#' + uid + 'g2)" stroke="#f7e8b2" stroke-width="0.6"/>' +
        '<text x="40" y="53.5" text-anchor="middle" font-size="7.8" font-weight="600" font-family="Alexandria,sans-serif" fill="#e5c267">GOLD</text>';
    } else {
      centerArt =
        '<polygon points="40,17 44.5,25 35.5,25" fill="url(#' + uid + 'g1)"/>' +
        '<text x="40" y="48" text-anchor="middle" font-size="13" font-weight="700" font-family="Alexandria,Cairo,sans-serif" fill="url(#' + uid + 'g2)">' + labelTop + '</text>';
    }

    return (
      '<svg class="salim-ch-crest-svg" viewBox="0 0 80 80" aria-hidden="true" ' + ENH_ATTR + '="1">' +
      goldDefs(uid) +
      '<circle cx="40" cy="40" r="39" fill="#0d0c0a"/>' +
      '<circle cx="40" cy="40" r="36.5" fill="none" stroke="url(#' + uid + 'g1)" stroke-width="0.95" opacity="0.68"/>' +
      '<circle cx="40" cy="40" r="32.5" fill="none" stroke="#e5c267" stroke-width="0.45" opacity="0.24"/>' +
      '<line x1="40" y1="5.5" x2="40" y2="8.5" stroke="#e5c267" stroke-width="1" opacity="0.55"/>' +
      '<line x1="40" y1="71.5" x2="40" y2="74.5" stroke="#e5c267" stroke-width="1" opacity="0.55"/>' +
      '<line x1="5.5" y1="40" x2="8.5" y2="40" stroke="#e5c267" stroke-width="1" opacity="0.55"/>' +
      '<line x1="71.5" y1="40" x2="74.5" y2="40" stroke="#e5c267" stroke-width="1" opacity="0.55"/>' +
      centerArt +
      '</svg>'
    );
  }

  function pickChannelTheme(name) {
    var lower = String(name || '').toLowerCase();
    if (lower.indexOf('vip') !== -1) return 'vip';
    if (lower.indexOf('scalp') !== -1 || lower.indexOf('سكالب') !== -1) return 'scalping';
    if (lower.indexOf('3000') !== -1 || lower.indexOf('5000') !== -1 || lower.indexOf('10000') !== -1 || lower.indexOf('10,000') !== -1 || lower.indexOf('رحل') !== -1 || lower.indexOf('٣٠٠٠') !== -1) return 'journey';
    if (lower.indexOf('gold') !== -1 || lower.indexOf('ذهب') !== -1) return 'gold';
    if (lower.indexOf('عام') !== -1 || lower.indexOf('general') !== -1) return 'general';
    return 'default';
  }

  var UPLOADED_CHANNEL_IMAGES_BY_ID = {
    channel_1794796754197_tt9n7: '/assets/channel-uploads/general.jpg',
    channel_1794797942191_wzclo: '/assets/channel-uploads/vip.jpg',
    channel_1794801890515_2k4f1: '/assets/channel-uploads/scalping.jpg',
    channel_1794802311316_uz1mr: '/assets/channel-uploads/journey.jpg',
    channel_1795322422834_dpn0p: '/assets/channel-uploads/gold.jpg',
    general_trading: '/assets/channel-uploads/general.jpg',
    signals_vip: '/assets/channel-uploads/vip.jpg',
  };

  function pickChannelUploadedImageUrl(name, chId) {
    var idKey = String(chId || '').trim();
    if (idKey && UPLOADED_CHANNEL_IMAGES_BY_ID[idKey]) {
      return UPLOADED_CHANNEL_IMAGES_BY_ID[idKey];
    }
    var lower = String(name || '').toLowerCase();
    if (lower.indexOf('vip') !== -1 || lower.indexOf('أسبوعي') !== -1 || lower.indexOf('اسبوعي') !== -1) return '/assets/channel-uploads/vip.jpg';
    if (lower.indexOf('scalp') !== -1 || lower.indexOf('سكالب') !== -1) return '/assets/channel-uploads/scalping.jpg';
    if (lower.indexOf('gold') !== -1 || lower.indexOf('ذهب') !== -1) return '/assets/channel-uploads/gold.jpg';
    if (lower.indexOf('عام') !== -1 || lower.indexOf('general') !== -1 || lower.indexOf('دردشة') !== -1) return '/assets/channel-uploads/general.jpg';
    if (lower.indexOf('3000') !== -1 || lower.indexOf('٣٠٠٠') !== -1 || lower.indexOf('رحل') !== -1) return '/assets/channel-uploads/journey.jpg';
    return '';
  }

  function pickChannelMedallionUrl(name) {
    var lower = String(name || '').toLowerCase();
    if (lower.indexOf('vip') !== -1) return '/assets/ch-medallions/vip-opt.jpg';
    if (lower.indexOf('scalp') !== -1 || lower.indexOf('سكالب') !== -1) return '/assets/ch-medallions/scalping-opt.jpg';
    if (lower.indexOf('3000') !== -1 || lower.indexOf('5000') !== -1 || lower.indexOf('10000') !== -1 || lower.indexOf('10,000') !== -1 || lower.indexOf('رحل') !== -1 || lower.indexOf('٣٠٠٠') !== -1) return '/assets/ch-medallions/journey-opt.jpg';
    if (lower.indexOf('gold') !== -1 || lower.indexOf('ذهب') !== -1) return '/assets/ch-medallions/gold-opt.jpg';
    if (lower.indexOf('عام') !== -1 || lower.indexOf('دردشة') !== -1) return '/assets/ch-medallions/general-opt.jpg';
    return '';
  }

  function pickChannelCrest(name, idx) {
    var lower = String(name || '').toLowerCase();
    var uid = nextUid('chc' + idx);
    if (lower.indexOf('vip') !== -1) return buildLaurelCrest('vip', 'Salim', 'VIP', uid);
    if (lower.indexOf('scalp') !== -1 || lower.indexOf('سكالب') !== -1) return buildLaurelCrest('scalping', 'Salim', 'Scalping', uid);
    if (lower.indexOf('3000') !== -1 || lower.indexOf('٣٠٠٠') !== -1) return buildLaurelCrest('3000', '$3000', '', uid);
    if (lower.indexOf('gold') !== -1 || lower.indexOf('ذهب') !== -1) return buildLaurelCrest('gold', 'Gold', '', uid);
    if (lower.indexOf('عام') !== -1 || lower.indexOf('دردشة') !== -1) return buildLaurelCrest('general', 'عامة', '', uid);
    var firstChar = (String(name || 'S').trim().charAt(0) || 'S').replace(/[<>&]/g, '');
    return buildLaurelCrest('fallback', firstChar, '', uid);
  }

  /* ---------- 5. SECURITY & SESSION HELPERS ---------- */
  function getApiBase() {
    try {
      if (typeof window.getSamiServerBaseUrl === 'function') {
        var resolved = String(window.getSamiServerBaseUrl() || '').trim();
        if (resolved && /^https?:\/\//i.test(resolved)) {
          return resolved.replace(/\/+$/, '');
        }
      }
      var custom = localStorage.getItem('sami_push_server_url');
      if (custom && /^https?:\/\//i.test(custom.trim()) && custom.indexOf('4nurwkfrbkga5rjfha5jc2') === -1 && custom.indexOf('rpvmvaahv4u3nbrp2mr4yz') === -1) {
        return custom.trim().replace(/\/+$/, '');
      }
      var origin = String(window.location && window.location.origin || '');
      var host = String(window.location && window.location.hostname || '');
      var proto = String(window.location && window.location.protocol || '');
      if (host === 'appassets.androidplatform.net' || proto === 'file:' || proto === 'capacitor:' || proto === 'ionic:' || origin === 'null') {
        return 'https://ais-pre-oidvpecjr6xxwt5d6dhbyl-877998647748.europe-west2.run.app';
      }
    } catch (_) {}
    return '';
  }

  function getSession() {
    try {
      var raw = localStorage.getItem('sami_auth_user_session');
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function isBannerAdminUser(session) {
    if (!session || session.isGuest || !session.token) return false;
    var uid = Number(session.id || 0);
    var role = String(session.role || '').toLowerCase();
    var isRestricted = Boolean(session.isRestrictedAdmin || uid === 76 || uid === 77);
    if (uid === 1 || role === 'owner') return true;
    if (role === 'moderator' && !isRestricted) return true;
    return false;
  }

  function getAuthHeaders(includeJson) {
    var headers = {};
    if (includeJson) headers['Content-Type'] = 'application/json';
    var session = getSession();
    if (session && session.token) {
      headers['Authorization'] = 'Bearer ' + session.token;
    }
    return headers;
  }

  function sanitizeSafeUrl(raw, allowRelative) {
    var val = String(raw || '').trim();
    if (!val) return '';
    if (allowRelative && val.charAt(0) === '/' && val.charAt(1) !== '/') {
      if (/[\r\n\t\\]/.test(val)) return '';
      return val;
    }
    try {
      var parsed = new URL(val, window.location.origin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.href;
      }
    } catch (_) {}
    return '';
  }

  function sanitizeImageSrc(raw) {
    var val = String(raw || '').trim();
    if (!val) return '';
    if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(val)) return val;
    return sanitizeSafeUrl(val, true);
  }

  function prefersReducedMotion() {
    try {
      return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (_) {
      return false;
    }
  }

  /* ---------- 6. ADVERTISING BANNER CAROUSEL STATE ---------- */
  var carouselState = {
    banners: DEFAULT_BANNERS.slice(),
    index: 0,
    timer: 0,
    paused: false,
    fetchedOnce: false,
    fetching: false,
    shellEl: null,
    trackEl: null,
    dotsEl: null,
    counterEl: null,
    adminBtnEl: null,
    activeFilter: 'all',
    dragStartX: 0,
    dragDeltaX: 0,
    isDragging: false,
    suppressClick: false,
    modalEl: null,
  };

  function handleBannerClick(banner) {
    if (!banner) return;
    var stage = document.querySelector('.salim-channels-stage');
    var linkType = String(banner.linkType || 'section');
    var target = String(banner.linkTarget || '').trim();
    var targetLower = target.toLowerCase();

    if (linkType === 'url') {
      var safeHref = sanitizeSafeUrl(target, false);
      if (!safeHref) return;
      var a = document.createElement('a');
      a.href = safeHref;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    if (linkType === 'private_chat') {
      if (stage) {
        var spot = stage.querySelector('.salim-pm-spotlight');
        if (spot && typeof spot.click === 'function') {
          spot.click();
          return;
        }
        var hiddenPm = stage.querySelector('.salim-royal-pm-btn');
        if (hiddenPm && typeof hiddenPm.click === 'function') {
          hiddenPm.click();
        }
      }
      return;
    }

    if (linkType === 'package' && stage) {
      var pkgRows = stage.querySelectorAll('.salim-pkg-row');
      for (var i = 0; i < pkgRows.length; i++) {
        var txt = (pkgRows[i].textContent || '').toLowerCase();
        if (targetLower && txt.indexOf(targetLower) !== -1) {
          var ctaBtn = pkgRows[i].querySelector('.salim-pkg-cta') || pkgRows[i];
          if (typeof ctaBtn.click === 'function') {
            ctaBtn.click();
            return;
          }
        }
      }
      var panel = stage.querySelector('.salim-pkg-panel');
      if (panel) panel.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      return;
    }

    if (linkType === 'channel' && stage) {
      var cards = stage.querySelectorAll('.salim-ch-card');
      for (var c = 0; c < cards.length; c++) {
        var cardName = (cards[c].textContent || '').toLowerCase();
        var cardId = (cards[c].getAttribute('data-salim-ch-id') || '').toLowerCase();
        if (targetLower && (cardName.indexOf(targetLower) !== -1 || cardId.indexOf(targetLower) !== -1)) {
          if (typeof cards[c].click === 'function') {
            cards[c].click();
            return;
          }
        }
      }
      var listEl = stage.querySelector('.salim-channels-list, .salim-channels-grid');
      if (listEl) listEl.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      return;
    }

    if (stage) {
      if (targetLower === 'channels') {
        var chList = stage.querySelector('.salim-channels-list, .salim-channels-grid');
        if (chList) {
          chList.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
          return;
        }
      }
      var pkgPanel = stage.querySelector('.salim-pkg-panel');
      if (pkgPanel) pkgPanel.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function stopAutoPlay() {
    if (carouselState.timer) {
      window.clearInterval(carouselState.timer);
      carouselState.timer = 0;
    }
  }

  function isValidChannelsListStage(stage) {
    if (!stage || stage.nodeType !== 1) return false;
    if (!stage.classList || !stage.classList.contains('salim-channels-stage')) return false;
    if (stage.closest && stage.closest('.sami-chat-container')) return false;
    if (!document.body.contains(stage)) return false;
    if (!stage.querySelector('.salim-pkg-panel, .salim-channels-list, .salim-channels-grid')) {
      return false;
    }
    return true;
  }

  function cleanupOrphanEnhancements(activeStage) {
    var shells = document.querySelectorAll('.salim-ad-carousel-shell');
    for (var s = 0; s < shells.length; s++) {
      var sh = shells[s];
      var keep = Boolean(activeStage && sh.parentNode === activeStage);
      if (!keep) {
        if (sh.parentNode) sh.parentNode.removeChild(sh);
        if (carouselState.shellEl === sh) {
          carouselState.shellEl = null;
          carouselState.trackEl = null;
          carouselState.dotsEl = null;
          carouselState.counterEl = null;
          carouselState.adminBtnEl = null;
          stopAutoPlay();
        }
      }
    }
    if (!activeStage) {
      stopAutoPlay();
      var bars = document.querySelectorAll('.salim-ch-filter-bar, .salim-ch-filter-empty');
      for (var b = 0; b < bars.length; b++) {
        if (bars[b].parentNode) bars[b].parentNode.removeChild(bars[b]);
      }
      var orphans = document.querySelectorAll('.salim-pkg-crown-emblem, .salim-pkg-medal-emblem, .salim-vault-filigree-layer');
      for (var o = 0; o < orphans.length; o++) {
        var orphanEl = orphans[o];
        if (orphanEl.closest && orphanEl.closest('.salim-pkg-panel')) continue;
        var parentHead = orphanEl.parentElement;
        if (parentHead) {
          parentHead.removeAttribute(ENH_DONE);
          var outerHead = parentHead.closest ? parentHead.closest('.salim-pkg-panel > div:first-child') : null;
          if (outerHead) outerHead.removeAttribute(ENH_DONE);
        }
        if (orphanEl.parentNode) orphanEl.parentNode.removeChild(orphanEl);
      }
    }
  }

  function startAutoPlay() {
    stopAutoPlay();
    if (prefersReducedMotion()) return;
    if (carouselState.paused) return;
    if (!carouselState.banners || carouselState.banners.length <= 1) return;
    if (!carouselState.shellEl || !document.body.contains(carouselState.shellEl)) return;
    if (!isValidChannelsListStage(carouselState.shellEl.parentNode)) return;

    carouselState.timer = window.setInterval(function () {
      if (carouselState.paused || document.hidden) return;
      if (
        !carouselState.shellEl ||
        !document.body.contains(carouselState.shellEl) ||
        !isValidChannelsListStage(carouselState.shellEl.parentNode)
      ) {
        cleanupOrphanEnhancements(null);
        return;
      }
      goToSlide(carouselState.index + 1);
    }, AUTO_PLAY_MS);
  }

  function updateCarouselTransform(dragOffsetPx) {
    if (!carouselState.trackEl) return;
    var count = carouselState.banners.length;
    if (count === 0) return;
    var pct = -(carouselState.index * 100);
    if (dragOffsetPx) {
      carouselState.trackEl.style.transition = 'none';
      carouselState.trackEl.style.transform = 'translate3d(calc(' + pct + '% + ' + dragOffsetPx + 'px), 0, 0)';
    } else {
      carouselState.trackEl.style.transition = prefersReducedMotion()
        ? 'none'
        : 'transform 560ms cubic-bezier(0.22, 1, 0.36, 1)';
      carouselState.trackEl.style.transform = 'translate3d(' + pct + '%, 0, 0)';
    }

    if (carouselState.dotsEl) {
      var dots = carouselState.dotsEl.querySelectorAll('.salim-ad-dot');
      for (var i = 0; i < dots.length; i++) {
        if (i === carouselState.index) {
          dots[i].classList.add('is-active');
          dots[i].setAttribute('aria-selected', 'true');
        } else {
          dots[i].classList.remove('is-active');
          dots[i].setAttribute('aria-selected', 'false');
        }
      }
    }

    if (carouselState.counterEl) {
      var curNum = String(carouselState.index + 1);
      if (curNum.length < 2) curNum = '0' + curNum;
      var totNum = String(count);
      if (totNum.length < 2) totNum = '0' + totNum;
      var curSpan = carouselState.counterEl.querySelector('.is-current');
      var totSpan = carouselState.counterEl.querySelector('.is-total');
      if (curSpan) curSpan.textContent = curNum;
      if (totSpan) totSpan.textContent = '/ ' + totNum;
    }
  }

  function goToSlide(nextIndex) {
    var count = carouselState.banners.length;
    if (count === 0) return;
    var wrapped = ((nextIndex % count) + count) % count;
    carouselState.index = wrapped;
    updateCarouselTransform(0);
  }

  function createChevronSvg(direction) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.6');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', direction === 'right' ? 'm9 18 6-6-6-6' : 'm15 18-6-6 6-6');
    svg.appendChild(path);
    return svg;
  }

  function createSettingsGearSvg() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.1');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    var p1 = document.createElementNS(ns, 'path');
    p1.setAttribute('d', 'M12 20h9');
    var p2 = document.createElementNS(ns, 'path');
    p2.setAttribute('d', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z');
    svg.appendChild(p1);
    svg.appendChild(p2);
    return svg;
  }

  function renderCarouselContents() {
    if (!carouselState.shellEl) return;
    var shell = carouselState.shellEl;
    while (shell.firstChild) shell.removeChild(shell.firstChild);

    var banners = carouselState.banners || [];
    var isAdmin = isBannerAdminUser(getSession());

    if (banners.length === 0) {
      if (isAdmin) {
        var emptyBox = document.createElement('div');
        emptyBox.className = 'salim-ad-carousel';
        emptyBox.style.padding = '28px 20px';
        emptyBox.style.textAlign = 'center';
        emptyBox.style.color = '#fde68a';
        var emptyTitle = document.createElement('div');
        emptyTitle.style.fontWeight = '800';
        emptyTitle.style.marginBottom = '10px';
        emptyTitle.textContent = 'لا توجد إعلانات نشطة حالياً';
        var addNowBtn = document.createElement('button');
        addNowBtn.type = 'button';
        addNowBtn.className = 'salim-ad-admin-btn-gold';
        addNowBtn.textContent = 'إضافة إعلان جديد';
        addNowBtn.addEventListener('click', openAdminModal);
        emptyBox.appendChild(emptyTitle);
        emptyBox.appendChild(addNowBtn);
        shell.appendChild(emptyBox);
      }
      carouselState.trackEl = null;
      carouselState.dotsEl = null;
      stopAutoPlay();
      return;
    }

    if (carouselState.index >= banners.length) carouselState.index = 0;

    var card = document.createElement('div');
    card.className = 'salim-ad-carousel';
    card.setAttribute('role', 'region');
    card.setAttribute('aria-roledescription', 'carousel');
    card.setAttribute('aria-label', 'إعلانات وعروض Salim');

    var viewport = document.createElement('div');
    viewport.className = 'salim-ad-viewport';

    var track = document.createElement('div');
    track.className = 'salim-ad-track';

    for (var i = 0; i < banners.length; i++) {
      (function (banner, idx) {
        var slideBtn = document.createElement('button');
        slideBtn.type = 'button';
        slideBtn.className = 'salim-ad-slide';
        slideBtn.setAttribute('aria-label', (banner.title || 'إعلان') + (banner.ctaLabel ? ' — ' + banner.ctaLabel : ''));

        var safeImg = sanitizeImageSrc(banner.imageUrl);
        if (safeImg) {
          (function (btn, srcUrl, altText) {
            var imgRetried = false;
            var img = document.createElement('img');
            img.className = 'salim-ad-slide-img';
            img.src = srcUrl;
            img.alt = altText;
            img.loading = 'eager';
            img.decoding = 'auto';
            img.setAttribute('referrerpolicy', 'no-referrer');
            img.draggable = false;
            img.addEventListener('error', function () {
              if (!imgRetried) {
                imgRetried = true;
                window.setTimeout(function () {
                  img.src = srcUrl + (srcUrl.indexOf('?') === -1 ? '?retry=1' : '&retry=1');
                }, 450);
                return;
              }
              img.classList.add('is-error');
            });
            btn.appendChild(img);
          })(slideBtn, safeImg, banner.title || 'إعلان Salim');
        }

        var scrim = document.createElement('div');
        scrim.className = 'salim-ad-scrim';
        slideBtn.appendChild(scrim);

        var glow = document.createElement('div');
        glow.className = 'salim-ad-ambient-glow';
        slideBtn.appendChild(glow);

        var content = document.createElement('div');
        content.className = 'salim-ad-content';

        if (banner.badge) {
          var badge = document.createElement('span');
          badge.className = 'salim-ad-badge';
          badge.textContent = banner.badge;
          content.appendChild(badge);
        }

        var titleEl = document.createElement('h3');
        titleEl.className = 'salim-ad-title';
        titleEl.textContent = banner.title || '';
        content.appendChild(titleEl);

        if (banner.subtitle) {
          var subEl = document.createElement('p');
          subEl.className = 'salim-ad-subtitle';
          subEl.textContent = banner.subtitle;
          content.appendChild(subEl);
        }

        var cta = document.createElement('span');
        cta.className = 'salim-ad-cta';
        cta.textContent = banner.ctaLabel || 'التفاصيل';
        cta.appendChild(createChevronSvg('left'));
        content.appendChild(cta);

        slideBtn.appendChild(content);

        slideBtn.addEventListener('click', function () {
          if (carouselState.suppressClick) {
            carouselState.suppressClick = false;
            return;
          }
          handleBannerClick(banner);
        });

        track.appendChild(slideBtn);
      })(banners[i], i);
    }

    viewport.appendChild(track);
    card.appendChild(viewport);

    // Navigation arrows when more than 1 banner
    if (banners.length > 1) {
      var prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'salim-ad-arrow salim-ad-arrow-prev';
      prevBtn.setAttribute('aria-label', 'الإعلان السابق');
      prevBtn.appendChild(createChevronSvg('right'));
      prevBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        goToSlide(carouselState.index - 1);
        startAutoPlay();
      });
      card.appendChild(prevBtn);

      var nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'salim-ad-arrow salim-ad-arrow-next';
      nextBtn.setAttribute('aria-label', 'الإعلان التالي');
      nextBtn.appendChild(createChevronSvg('left'));
      nextBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        goToSlide(carouselState.index + 1);
        startAutoPlay();
      });
      card.appendChild(nextBtn);
    }

    // Live numeric slide counter (01 / 05)
    if (banners.length > 1) {
      var counter = document.createElement('div');
      counter.className = 'salim-ad-counter';
      counter.setAttribute('aria-hidden', 'true');
      var curS = document.createElement('span');
      curS.className = 'is-current';
      curS.textContent = '01';
      var totS = document.createElement('span');
      totS.className = 'is-total';
      totS.textContent = '/ ' + (banners.length < 10 ? '0' + banners.length : String(banners.length));
      counter.appendChild(curS);
      counter.appendChild(totS);
      card.appendChild(counter);
      carouselState.counterEl = counter;
    } else {
      carouselState.counterEl = null;
    }

    // Subtle owner/moderator admin manage button
    if (isAdmin) {
      var adminBtn = document.createElement('button');
      adminBtn.type = 'button';
      adminBtn.className = 'salim-ad-admin-btn';
      adminBtn.setAttribute('aria-label', 'إدارة الإعلانات');
      adminBtn.appendChild(createSettingsGearSvg());
      var adminLbl = document.createElement('span');
      adminLbl.textContent = 'إدارة الإعلانات';
      adminBtn.appendChild(adminLbl);
      adminBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openAdminModal();
      });
      card.appendChild(adminBtn);
      carouselState.adminBtnEl = adminBtn;
    }

    // Pause on hover/focus/touch + swipe support
    card.addEventListener('mouseenter', function () {
      carouselState.paused = true;
      if (carouselState.shellEl) carouselState.shellEl.classList.add('is-paused');
      stopAutoPlay();
    });
    card.addEventListener('mouseleave', function () {
      carouselState.paused = false;
      if (carouselState.shellEl) carouselState.shellEl.classList.remove('is-paused');
      startAutoPlay();
    });
    card.addEventListener('focusin', function () {
      carouselState.paused = true;
      if (carouselState.shellEl) carouselState.shellEl.classList.add('is-paused');
      stopAutoPlay();
    });
    card.addEventListener('focusout', function () {
      carouselState.paused = false;
      if (carouselState.shellEl) carouselState.shellEl.classList.remove('is-paused');
      startAutoPlay();
    });

    viewport.addEventListener('pointerdown', function (ev) {
      carouselState.paused = true;
      stopAutoPlay();
      if (banners.length <= 1) return;
      carouselState.isDragging = true;
      carouselState.dragStartX = ev.clientX;
      carouselState.dragDeltaX = 0;
      carouselState.suppressClick = false;
    });

    viewport.addEventListener('pointermove', function (ev) {
      if (!carouselState.isDragging) return;
      carouselState.dragDeltaX = ev.clientX - carouselState.dragStartX;
      if (Math.abs(carouselState.dragDeltaX) > 10) {
        carouselState.suppressClick = true;
      }
      updateCarouselTransform(carouselState.dragDeltaX);
    });

    function finishDrag(ev) {
      if (!carouselState.isDragging) {
        if (ev && ev.type === 'pointerleave') return;
        if (!ev || ev.pointerType !== 'mouse') {
          carouselState.paused = false;
          startAutoPlay();
        }
        return;
      }
      var delta = carouselState.dragDeltaX;
      carouselState.isDragging = false;
      carouselState.dragDeltaX = 0;
      if (Math.abs(delta) > 46) {
        // Swiping left reveals next slide; swiping right reveals previous
        goToSlide(delta < 0 ? carouselState.index + 1 : carouselState.index - 1);
      } else {
        updateCarouselTransform(0);
      }
      if (!ev || ev.pointerType !== 'mouse') {
        carouselState.paused = false;
        startAutoPlay();
      }
    }

    viewport.addEventListener('pointerup', finishDrag);
    viewport.addEventListener('pointercancel', finishDrag);
    viewport.addEventListener('pointerleave', finishDrag);

    shell.appendChild(card);

    // Pagination dots neatly below banner
    var dotsWrap = document.createElement('div');
    dotsWrap.className = 'salim-ad-pagination';
    dotsWrap.setAttribute('role', 'tablist');
    dotsWrap.setAttribute('aria-label', 'مؤشر الإعلانات');

    if (banners.length > 1) {
      for (var d = 0; d < banners.length; d++) {
        (function (dotIdx) {
          var dot = document.createElement('button');
          dot.type = 'button';
          dot.className = 'salim-ad-dot' + (dotIdx === carouselState.index ? ' is-active' : '');
          dot.setAttribute('role', 'tab');
          dot.setAttribute('aria-label', 'الانتقال إلى الإعلان ' + (dotIdx + 1) + ' من ' + banners.length);
          dot.setAttribute('aria-selected', dotIdx === carouselState.index ? 'true' : 'false');
          dot.addEventListener('click', function () {
            goToSlide(dotIdx);
            startAutoPlay();
          });
          dotsWrap.appendChild(dot);
        })(d);
      }
      shell.appendChild(dotsWrap);
    }

    carouselState.trackEl = track;
    carouselState.dotsEl = dotsWrap;
    updateCarouselTransform(0);
    startAutoPlay();
  }

  function fetchPublicBanners(force) {
    if (carouselState.fetching && !force) return;
    carouselState.fetching = true;
    var url = getApiBase() + '/api/channel-banners';
    fetch(url, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (data && Array.isArray(data.banners)) {
          carouselState.banners = data.banners;
          carouselState.fetchedOnce = true;
          renderCarouselContents();
        }
      })
      .catch(function () {
        // Keep default luxury banners if offline/unreachable
      })
      .finally(function () {
        carouselState.fetching = false;
      });
  }

  function ensureCarouselMounted(stage) {
    var existing = stage.querySelector('.salim-ad-carousel-shell');
    if (existing) {
      carouselState.shellEl = existing;
      var wantAdminBtn = isBannerAdminUser(getSession());
      var hasAdminBtn = Boolean(existing.querySelector('.salim-ad-admin-btn'));
      if (wantAdminBtn !== hasAdminBtn) {
        renderCarouselContents();
      }
      if (!carouselState.fetchedOnce && !carouselState.fetching) {
        fetchPublicBanners(false);
      }
      return;
    }

    var shell = document.createElement('section');
    shell.className = 'salim-ad-carousel-shell';
    shell.setAttribute(ENH_ATTR, '1');
    shell.setAttribute('aria-label', 'المساحة الإعلانية');

    // Insert right before the packages panel (above packages, replacing hidden profile card)
    var pkgPanel = stage.querySelector('.salim-pkg-panel');
    var header = stage.querySelector('.salim-royal-header');
    if (pkgPanel && pkgPanel.parentNode === stage) {
      stage.insertBefore(shell, pkgPanel);
    } else if (header && header.parentNode === stage) {
      stage.insertBefore(shell, header);
    } else {
      var backdrop = stage.querySelector('.salim-channels-backdrop');
      if (backdrop && backdrop.nextSibling) {
        stage.insertBefore(shell, backdrop.nextSibling);
      } else {
        stage.insertBefore(shell, stage.firstChild);
      }
    }

    carouselState.shellEl = shell;
    renderCarouselContents();
    fetchPublicBanners(false);
  }

  /* ---------- 7. OWNER/ADMIN BANNER MANAGER MODAL ---------- */
  function closeAdminModal() {
    if (carouselState.modalEl && carouselState.modalEl.parentNode) {
      carouselState.modalEl.parentNode.removeChild(carouselState.modalEl);
    }
    carouselState.modalEl = null;
    carouselState.paused = false;
    startAutoPlay();
  }

  function openAdminModal() {
    if (!isBannerAdminUser(getSession())) return;
    closeAdminModal();
    carouselState.paused = true;
    stopAutoPlay();

    var backdrop = document.createElement('div');
    backdrop.className = 'salim-ad-admin-backdrop';
    backdrop.setAttribute(ENH_ATTR, '1');
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) closeAdminModal();
    });

    var modal = document.createElement('div');
    modal.className = 'salim-ad-admin-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'إدارة بنرات الإعلانات');

    var head = document.createElement('div');
    head.className = 'salim-ad-admin-head';
    var headInfo = document.createElement('div');
    var h3 = document.createElement('h3');
    h3.textContent = 'إدارة الإعلانات';
    var hp = document.createElement('p');
    hp.textContent = 'إضافة ورفع وتعديل وحذف صور الإعلانات الظاهرة أعلى صفحة القنوات';
    headInfo.appendChild(h3);
    headInfo.appendChild(hp);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'salim-ad-admin-close';
    closeBtn.setAttribute('aria-label', 'إغلاق');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closeAdminModal);

    head.appendChild(headInfo);
    head.appendChild(closeBtn);
    modal.appendChild(head);

    var body = document.createElement('div');
    body.className = 'salim-ad-admin-body';
    modal.appendChild(body);

    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
    carouselState.modalEl = backdrop;

    var adminItems = [];
    var alertMsg = null;
    var editingItem = null; // null = list view, 'new' = create form, object = edit form
    var pendingDeleteId = '';
    var busy = false;

    function setAlert(kind, text) {
      alertMsg = text ? { kind: kind, text: text } : null;
      renderModalBody();
    }

    function loadAdminList() {
      busy = true;
      renderModalBody();
      fetch(getApiBase() + '/api/channel-banners?all=1', {
        headers: getAuthHeaders(false),
        cache: 'no-store',
      })
        .then(function (res) {
          return res.json().then(function (json) {
            if (!res.ok) throw new Error(json.error || 'تعذر تحميل الإعلانات');
            return json;
          });
        })
        .then(function (json) {
          adminItems = Array.isArray(json.banners) ? json.banners : [];
          busy = false;
          renderModalBody();
        })
        .catch(function (err) {
          busy = false;
          setAlert('error', err && err.message ? err.message : 'تعذر تحميل الإعلانات');
        });
    }

    function linkTypeLabel(type) {
      if (type === 'package') return 'باقة اشتراك';
      if (type === 'channel') return 'قناة';
      if (type === 'private_chat') return 'محادثة خاصة';
      if (type === 'url') return 'رابط خارجي';
      return 'قسم في الصفحة';
    }

    function renderForm() {
      var isNew = editingItem === 'new';
      var initial = isNew ? {} : editingItem;
      var uploadedDataUrl = '';

      var form = document.createElement('form');
      form.className = 'salim-ad-admin-form';

      var previewBox = document.createElement('div');
      previewBox.className = 'salim-ad-admin-preview-box';
      function updatePreview(src) {
        while (previewBox.firstChild) previewBox.removeChild(previewBox.firstChild);
        var clean = sanitizeImageSrc(src);
        if (clean) {
          var pImg = document.createElement('img');
          pImg.src = clean;
          pImg.alt = 'معاينة الإعلان';
          previewBox.appendChild(pImg);
        } else {
          previewBox.textContent = 'اختر صورة أو أدخل رابط صورة للمعاينة';
        }
      }
      updatePreview(initial.imageUrl || '');
      form.appendChild(previewBox);

      var grid = document.createElement('div');
      grid.className = 'salim-ad-admin-grid';

      function makeField(labelText, fullWidth, inputEl) {
        var wrap = document.createElement('div');
        wrap.className = 'salim-ad-admin-field' + (fullWidth ? ' is-full' : '');
        var lbl = document.createElement('label');
        lbl.textContent = labelText;
        wrap.appendChild(lbl);
        wrap.appendChild(inputEl);
        grid.appendChild(wrap);
        return inputEl;
      }

      var titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.required = true;
      titleInput.maxLength = 140;
      titleInput.className = 'salim-ad-admin-input';
      titleInput.placeholder = 'مثال: قناة Salim VIP';
      titleInput.value = initial.title || '';
      makeField('عنوان الإعلان *', true, titleInput);

      var subInput = document.createElement('textarea');
      subInput.maxLength = 260;
      subInput.className = 'salim-ad-admin-textarea';
      subInput.placeholder = 'وصف مختصر وجذاب يظهر أسفل العنوان';
      subInput.value = initial.subtitle || '';
      makeField('الوصف المختصر', true, subInput);

      var badgeInput = document.createElement('input');
      badgeInput.type = 'text';
      badgeInput.maxLength = 48;
      badgeInput.className = 'salim-ad-admin-input';
      badgeInput.placeholder = 'مثال: حصري / VIP';
      badgeInput.value = initial.badge || '';
      makeField('شارة صغيرة (اختياري)', false, badgeInput);

      var ctaInput = document.createElement('input');
      ctaInput.type = 'text';
      ctaInput.maxLength = 60;
      ctaInput.className = 'salim-ad-admin-input';
      ctaInput.placeholder = 'مثال: عرض التفاصيل';
      ctaInput.value = initial.ctaLabel || 'التفاصيل';
      makeField('نص الزر', false, ctaInput);

      var fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = 'image/jpeg,image/png,image/webp';
      fileInput.className = 'salim-ad-admin-input';
      fileInput.addEventListener('change', function () {
        var file = fileInput.files && fileInput.files[0];
        if (!file) return;
        if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
          setAlert('error', 'يُسمح فقط بصور JPG أو PNG أو WebP');
          fileInput.value = '';
          return;
        }
        if (file.size > 5 * 1024 * 1024) {
          setAlert('error', 'الحد الأقصى لحجم الصورة هو 5 ميجابايت');
          fileInput.value = '';
          return;
        }
        var reader = new FileReader();
        reader.onload = function () {
          uploadedDataUrl = String(reader.result || '');
          updatePreview(uploadedDataUrl);
        };
        reader.readAsDataURL(file);
      });
      makeField('رفع صورة من الجهاز (JPG/PNG/WebP حتى 5MB)', true, fileInput);

      var imgUrlInput = document.createElement('input');
      imgUrlInput.type = 'text';
      imgUrlInput.className = 'salim-ad-admin-input';
      imgUrlInput.placeholder = '/assets/banners/banner-vip.jpg أو https://...';
      imgUrlInput.value = initial.imageUrl || '';
      imgUrlInput.addEventListener('input', function () {
        if (!uploadedDataUrl) updatePreview(imgUrlInput.value);
      });
      makeField('أو رابط الصورة', true, imgUrlInput);

      var linkTypeSelect = document.createElement('select');
      linkTypeSelect.className = 'salim-ad-admin-select';
      var typeOpts = [
        ['section', 'التمرير إلى قسم في الصفحة'],
        ['package', 'فتح باقة اشتراك'],
        ['channel', 'فتح قناة'],
        ['private_chat', 'فتح المحادثة الخاصة'],
        ['url', 'فتح رابط خارجي (https://)'],
      ];
      for (var t = 0; t < typeOpts.length; t++) {
        var opt = document.createElement('option');
        opt.value = typeOpts[t][0];
        opt.textContent = typeOpts[t][1];
        if ((initial.linkType || 'section') === typeOpts[t][0]) opt.selected = true;
        linkTypeSelect.appendChild(opt);
      }
      makeField('عند الضغط على الإعلان', false, linkTypeSelect);

      var linkTargetInput = document.createElement('input');
      linkTargetInput.type = 'text';
      linkTargetInput.className = 'salim-ad-admin-input';
      linkTargetInput.value = initial.linkTarget || '';
      function syncTargetPlaceholder() {
        var lt = linkTypeSelect.value;
        if (lt === 'url') linkTargetInput.placeholder = 'https://example.com';
        else if (lt === 'package') linkTargetInput.placeholder = 'VIP أو Scalping أو 3000';
        else if (lt === 'channel') linkTargetInput.placeholder = 'العامة أو Gold أو VIP';
        else if (lt === 'private_chat') linkTargetInput.placeholder = 'لا يتطلب هدفاً';
        else linkTargetInput.placeholder = 'packages أو channels';
      }
      linkTypeSelect.addEventListener('change', syncTargetPlaceholder);
      syncTargetPlaceholder();
      makeField('الهدف / الرابط', false, linkTargetInput);

      var orderInput = document.createElement('input');
      orderInput.type = 'number';
      orderInput.min = '0';
      orderInput.max = '9999';
      orderInput.className = 'salim-ad-admin-input';
      orderInput.value = String(initial.order !== undefined ? initial.order : adminItems.length + 1);
      makeField('ترتيب العرض', false, orderInput);

      var activeWrap = document.createElement('div');
      activeWrap.className = 'salim-ad-admin-checkbox-row';
      var activeChk = document.createElement('input');
      activeChk.type = 'checkbox';
      activeChk.id = 'salim_ad_active_chk';
      activeChk.checked = initial.isActive !== false;
      var activeLbl = document.createElement('label');
      activeLbl.setAttribute('for', 'salim_ad_active_chk');
      activeLbl.textContent = 'إعلان مفعّل وظاهر للجميع';
      activeWrap.appendChild(activeChk);
      activeWrap.appendChild(activeLbl);
      makeField('الحالة', false, activeWrap);

      form.appendChild(grid);

      var actions = document.createElement('div');
      actions.className = 'salim-ad-admin-form-actions';

      var cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'salim-ad-admin-btn-ghost';
      cancelBtn.textContent = 'إلغاء';
      cancelBtn.addEventListener('click', function () {
        editingItem = null;
        alertMsg = null;
        renderModalBody();
      });

      var saveBtn = document.createElement('button');
      saveBtn.type = 'submit';
      saveBtn.className = 'salim-ad-admin-btn-gold';
      saveBtn.disabled = busy;
      saveBtn.textContent = isNew ? 'إضافة الإعلان' : 'حفظ التعديلات';

      actions.appendChild(cancelBtn);
      actions.appendChild(saveBtn);
      form.appendChild(actions);

      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var payload = {
          title: titleInput.value.trim(),
          subtitle: subInput.value.trim(),
          badge: badgeInput.value.trim(),
          ctaLabel: ctaInput.value.trim() || 'التفاصيل',
          linkType: linkTypeSelect.value,
          linkTarget: linkTargetInput.value.trim(),
          order: Number(orderInput.value || 1),
          isActive: Boolean(activeChk.checked),
        };
        if (uploadedDataUrl) {
          payload.imageDataUrl = uploadedDataUrl;
        } else {
          payload.imageUrl = imgUrlInput.value.trim();
        }
        if (!payload.title) {
          setAlert('error', 'عنوان الإعلان مطلوب');
          return;
        }
        if (!payload.imageDataUrl && !payload.imageUrl) {
          setAlert('error', 'يرجى رفع صورة أو إدخال رابط صورة صالح');
          return;
        }

        busy = true;
        saveBtn.disabled = true;
        var endpoint = isNew
          ? getApiBase() + '/api/channel-banners'
          : getApiBase() + '/api/channel-banners/' + encodeURIComponent(initial.id);
        fetch(endpoint, {
          method: isNew ? 'POST' : 'PUT',
          headers: getAuthHeaders(true),
          body: JSON.stringify(payload),
        })
          .then(function (res) {
            return res.json().then(function (json) {
              if (!res.ok) throw new Error(json.error || 'فشل حفظ الإعلان');
              return json;
            });
          })
          .then(function () {
            busy = false;
            editingItem = null;
            alertMsg = { kind: 'success', text: isNew ? 'تمت إضافة الإعلان بنجاح' : 'تم تحديث الإعلان بنجاح' };
            fetchPublicBanners(true);
            loadAdminList();
          })
          .catch(function (err) {
            busy = false;
            saveBtn.disabled = false;
            setAlert('error', err && err.message ? err.message : 'فشل حفظ الإعلان');
          });
      });

      return form;
    }

    function renderModalBody() {
      while (body.firstChild) body.removeChild(body.firstChild);

      if (alertMsg && alertMsg.text) {
        var alertEl = document.createElement('div');
        alertEl.className = 'salim-ad-admin-alert ' + (alertMsg.kind === 'error' ? 'is-error' : 'is-success');
        alertEl.textContent = alertMsg.text;
        body.appendChild(alertEl);
      }

      if (editingItem) {
        body.appendChild(renderForm());
        return;
      }

      var toolbar = document.createElement('div');
      toolbar.className = 'salim-ad-admin-toolbar';
      var countLbl = document.createElement('span');
      countLbl.style.fontSize = '0.82rem';
      countLbl.style.color = '#fde68a';
      countLbl.style.fontWeight = '700';
      countLbl.textContent = 'عدد الإعلانات: ' + adminItems.length;

      var addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'salim-ad-admin-btn-gold';
      addBtn.textContent = '+ إضافة إعلان جديد';
      addBtn.addEventListener('click', function () {
        editingItem = 'new';
        alertMsg = null;
        renderModalBody();
      });
      toolbar.appendChild(countLbl);
      toolbar.appendChild(addBtn);
      body.appendChild(toolbar);

      if (busy && adminItems.length === 0) {
        var loading = document.createElement('div');
        loading.style.padding = '22px';
        loading.style.textAlign = 'center';
        loading.style.color = 'rgba(235,220,188,0.75)';
        loading.textContent = 'جاري تحميل الإعلانات...';
        body.appendChild(loading);
        return;
      }

      if (adminItems.length === 0) {
        var empty = document.createElement('div');
        empty.style.padding = '22px';
        empty.style.textAlign = 'center';
        empty.style.color = 'rgba(235,220,188,0.75)';
        empty.textContent = 'لا توجد إعلانات مضافة بعد.';
        body.appendChild(empty);
        return;
      }

      var listEl = document.createElement('div');
      listEl.className = 'salim-ad-admin-list';

      for (var i = 0; i < adminItems.length; i++) {
        (function (item) {
          var row = document.createElement('div');
          row.className = 'salim-ad-admin-item';

          var thumb = document.createElement('img');
          thumb.className = 'salim-ad-admin-thumb';
          thumb.src = sanitizeImageSrc(item.imageUrl) || '';
          thumb.alt = item.title || '';
          thumb.setAttribute('referrerpolicy', 'no-referrer');
          row.appendChild(thumb);

          var info = document.createElement('div');
          info.className = 'salim-ad-admin-item-info';
          var t = document.createElement('div');
          t.className = 'salim-ad-admin-item-title';
          t.textContent = item.title || '';
          var m = document.createElement('div');
          m.className = 'salim-ad-admin-item-meta';
          m.textContent =
            'ترتيب #' +
            (item.order || 0) +
            ' · ' +
            linkTypeLabel(item.linkType) +
            ' · ' +
            (item.isActive ? 'ظاهر' : 'مخفي');
          info.appendChild(t);
          info.appendChild(m);
          row.appendChild(info);

          var acts = document.createElement('div');
          acts.className = 'salim-ad-admin-item-actions';

          var toggleBtn = document.createElement('button');
          toggleBtn.type = 'button';
          toggleBtn.className = 'salim-ad-admin-btn-ghost';
          toggleBtn.textContent = item.isActive ? 'إخفاء' : 'تفعيل';
          toggleBtn.addEventListener('click', function () {
            fetch(getApiBase() + '/api/channel-banners/' + encodeURIComponent(item.id), {
              method: 'PUT',
              headers: getAuthHeaders(true),
              body: JSON.stringify({ isActive: !item.isActive }),
            })
              .then(function (res) {
                if (!res.ok) throw new Error('تعذر تحديث الحالة');
                fetchPublicBanners(true);
                loadAdminList();
              })
              .catch(function (err) {
                setAlert('error', err && err.message ? err.message : 'تعذر تحديث الحالة');
              });
          });
          acts.appendChild(toggleBtn);

          var editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'salim-ad-admin-btn-ghost';
          editBtn.textContent = 'تعديل';
          editBtn.addEventListener('click', function () {
            editingItem = item;
            alertMsg = null;
            renderModalBody();
          });
          acts.appendChild(editBtn);

          if (pendingDeleteId === item.id) {
            var confirmDel = document.createElement('button');
            confirmDel.type = 'button';
            confirmDel.className = 'salim-ad-admin-btn-danger';
            confirmDel.textContent = 'تأكيد الحذف';
            confirmDel.addEventListener('click', function () {
              fetch(getApiBase() + '/api/channel-banners/' + encodeURIComponent(item.id), {
                method: 'DELETE',
                headers: getAuthHeaders(false),
              })
                .then(function (res) {
                  return res.json().then(function (json) {
                    if (!res.ok) throw new Error(json.error || 'فشل حذف الإعلان');
                    return json;
                  });
                })
                .then(function () {
                  pendingDeleteId = '';
                  alertMsg = { kind: 'success', text: 'تم حذف الإعلان' };
                  fetchPublicBanners(true);
                  loadAdminList();
                })
                .catch(function (err) {
                  pendingDeleteId = '';
                  setAlert('error', err && err.message ? err.message : 'فشل حذف الإعلان');
                });
            });
            acts.appendChild(confirmDel);

            var cancelDel = document.createElement('button');
            cancelDel.type = 'button';
            cancelDel.className = 'salim-ad-admin-btn-ghost';
            cancelDel.textContent = 'تراجع';
            cancelDel.addEventListener('click', function () {
              pendingDeleteId = '';
              renderModalBody();
            });
            acts.appendChild(cancelDel);
          } else {
            var delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'salim-ad-admin-btn-danger';
            delBtn.textContent = 'حذف';
            delBtn.addEventListener('click', function () {
              pendingDeleteId = item.id;
              renderModalBody();
            });
            acts.appendChild(delBtn);
          }

          row.appendChild(acts);
          listEl.appendChild(row);
        })(adminItems[i]);
      }

      body.appendChild(listEl);
    }

    loadAdminList();
  }

  /* ---------- 8. ENHANCE STAGE SAFELY ---------- */
  var wasOnChannelsStage = true;
  function enhanceStage() {
    var stage = document.querySelector('.salim-channels-stage');
    if (!isValidChannelsListStage(stage)) {
      if (wasOnChannelsStage) {
        wasOnChannelsStage = false;
        if (document.body && document.body.classList) {
          document.body.classList.remove('salim-on-channels');
        }
        cleanupOrphanEnhancements(null);
      }
      return;
    }
    wasOnChannelsStage = true;
    if (document.body && document.body.classList) {
      document.body.classList.add('salim-on-channels');
    }
    ensureChannelBackgroundsReady();
    cleanupOrphanEnhancements(stage);

    // 8.1 Mount Premium Advertising Banner Carousel (replacing hidden profile card)
    ensureCarouselMounted(stage);

    // 8.2 Packages container: ornate golden filigree frame, photorealistic 3D crown & VIP medal header, and 3D gold icons per package row
    var pkgPanel = stage.querySelector('.salim-pkg-panel');
    if (pkgPanel) {
      var pkgHead = pkgPanel.firstElementChild;
      if (pkgHead && pkgHead.classList && !pkgHead.classList.contains('salim-vault-filigree-layer')) {
        var innerFlex = pkgHead.querySelector('.flex');
        if (innerFlex && !innerFlex.querySelector('.salim-pkg-medal-emblem')) {
          var medalEl = document.createElement('span');
          medalEl.className = 'salim-pkg-medal-emblem';
          medalEl.setAttribute(ENH_ATTR, '1');
          medalEl.appendChild(createGold3dImg('/assets/pkg-icons/header-medal-clean.png', 'salim-pkg-header-img', 50, 62));
          innerFlex.insertBefore(medalEl, innerFlex.firstChild);
        }
        if (!pkgHead.querySelector('.salim-pkg-crown-emblem')) {
          var crownEl = document.createElement('span');
          crownEl.className = 'salim-pkg-crown-emblem';
          crownEl.setAttribute(ENH_ATTR, '1');
          crownEl.appendChild(createGold3dImg('/assets/pkg-icons/header-crown-clean.png', 'salim-pkg-crown-img', 72, 62));
          pkgHead.appendChild(crownEl);
        }
        if (!pkgHead.getAttribute(ENH_DONE)) {
          pkgHead.setAttribute(ENH_DONE, '1');
        }
      }

      if (!pkgPanel.querySelector('.salim-vault-filigree-layer')) {
        pkgPanel.appendChild(createVaultFiligreeSvg());
      }

      if (pkgHead && !pkgHead.getAttribute('data-salim-copy')) {
        var headTitle = pkgHead.querySelector('h3');
        var headSub = pkgHead.querySelector('p');
        if (headTitle) {
          headTitle.textContent = 'باقات واشتراكات القنوات الخاصة (Salim)';
        }
        if (headSub) {
          headSub.textContent = 'الاشتراكات المتعددة والتفاصيل الكاملة وتوفرها الآن';
        }
        pkgHead.setAttribute('data-salim-copy', '1');
      }

      var pkgRows = pkgPanel.querySelectorAll('.salim-pkg-row');
      for (var p = 0; p < pkgRows.length; p++) {
        var row = pkgRows[p];
        if (!row.querySelector('.salim-pkg-3d-icon')) {
          var rowLeft = row.querySelector('.flex.items-center');
          if (rowLeft && !rowLeft.querySelector('img.salim-pkg-thumb')) {
            var titleText = rowLeft.textContent || '';
            rowLeft.insertBefore(createPackageIconEl(titleText), rowLeft.firstChild);
          }
        }
      }
    }

    // 8.3 Channels section TV-play champagne emblem
    var secIcon = stage.querySelector('.salim-ch-section-icon');
    if (secIcon && !secIcon.querySelector('.salim-ch-tv-svg')) {
      var tvHolder = document.createElement('span');
      tvHolder.setAttribute(ENH_ATTR, '1');
      tvHolder.innerHTML = svgTvPlayGold();
      secIcon.appendChild(tvHolder.firstChild);
    }

    // 8.4 Channel cards: per-channel luminous gold circular frame preserving original images/logos + silk filigree overlay
    var cards = stage.querySelectorAll('.salim-ch-card[data-salim-ch-id]');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      if (!card.querySelector('.salim-ch-filigree-layer')) {
        card.appendChild(createChannelCardFiligreeSvg(i));
      }
      var ring = card.querySelector('.salim-ch-avatar-ring');
      var nameEl = card.querySelector('.salim-ch-name');
      var chName = nameEl ? nameEl.textContent : '';
      var chTheme = pickChannelTheme(chName);
      if (card.getAttribute('data-salim-ch-theme') !== chTheme) {
        card.setAttribute('data-salim-ch-theme', chTheme);
      }
      if (ring && ring.getAttribute('data-salim-ch-theme') !== chTheme) {
        ring.setAttribute('data-salim-ch-theme', chTheme);
      }
      // Restore the user's real uploaded channel images immediately without waiting for slow/stale remote media fetches.
      if (ring) {
        var oldMed = ring.querySelectorAll('img.salim-ch-medallion-img[' + ENH_ATTR + '="1"], .salim-ch-crest-svg[' + ENH_ATTR + '="1"]');
        for (var m = 0; m < oldMed.length; m++) {
          if (oldMed[m].parentNode) oldMed[m].parentNode.removeChild(oldMed[m]);
        }
        ring.style.position = 'relative';
        var chIdAttr = card.getAttribute('data-salim-ch-id') || '';
        var uploadedUrl = pickChannelUploadedImageUrl(chName, chIdAttr);
        var existingUploaded = ring.querySelector('img.salim-ch-uploaded-img[' + ENH_ATTR + '="1"]');
        if (uploadedUrl) {
          var isPortraitPoster = uploadedUrl.indexOf('/vip.jpg') !== -1 || uploadedUrl.indexOf('/journey.jpg') !== -1;
          if (!existingUploaded) {
            var upImg = document.createElement('img');
            upImg.className = 'salim-ch-uploaded-img' + (isPortraitPoster ? ' is-portrait-poster' : '');
            upImg.src = uploadedUrl;
            upImg.alt = chName || 'صورة القناة';
            upImg.loading = 'eager';
            upImg.decoding = 'async';
            upImg.setAttribute('fetchpriority', 'high');
            upImg.setAttribute(ENH_ATTR, '1');
            ring.appendChild(upImg);
          } else if (existingUploaded.getAttribute('src') !== uploadedUrl) {
            existingUploaded.src = uploadedUrl;
            existingUploaded.className = 'salim-ch-uploaded-img' + (isPortraitPoster ? ' is-portrait-poster' : '');
          }
        } else if (existingUploaded && existingUploaded.parentNode) {
          existingUploaded.parentNode.removeChild(existingUploaded);
        }
      }
    }

    // 8.4b Concierge ("مراسلة Salim") card golden filigree overlay
    var pmSpot = stage.querySelector('.salim-pm-spotlight');
    if (pmSpot && !pmSpot.querySelector('.salim-pm-filigree-layer')) {
      pmSpot.appendChild(createConciergeFiligreeSvg());
    }

    // 8.5 Interactive real-time Channel Filter Bar (non-destructive CSS visibility)
    syncChannelFilters(stage);

    // 8.6 Sync unread message count badges on joined channel cards
    syncUnreadBadgesInDom(stage);
  }

  function classifyChannelCard(card) {
    var cls = card.className || '';
    var txt = (card.textContent || '').toLowerCase();
    var isOpen = cls.indexOf('salim-ch-card-emerald') !== -1 || txt.indexOf('عامة') !== -1 || txt.indexOf('منضم') !== -1;
    var isFeatured =
      txt.indexOf('vip') !== -1 ||
      txt.indexOf('scalp') !== -1 ||
      txt.indexOf('سكالب') !== -1 ||
      txt.indexOf('gold') !== -1 ||
      txt.indexOf('ذهب') !== -1;
    return {
      isOpen: isOpen,
      isPrivate: !isOpen,
      isFeatured: isFeatured,
    };
  }

  function applyChannelFilter(stage, filterKey) {
    carouselState.activeFilter = filterKey;
    var listEl = stage.querySelector('.salim-channels-list, .salim-channels-grid');
    if (!listEl) return;
    var cards = listEl.querySelectorAll('.salim-ch-card[data-salim-ch-id]');
    var visibleCount = 0;
    for (var i = 0; i < cards.length; i++) {
      var info = classifyChannelCard(cards[i]);
      var show = true;
      if (filterKey === 'open') show = info.isOpen;
      else if (filterKey === 'private') show = info.isPrivate;
      else if (filterKey === 'featured') show = info.isFeatured;
      if (show) {
        if (cards[i].classList.contains('salim-ch-filter-hidden')) {
          cards[i].classList.remove('salim-ch-filter-hidden');
        }
        visibleCount++;
      } else {
        if (!cards[i].classList.contains('salim-ch-filter-hidden')) {
          cards[i].classList.add('salim-ch-filter-hidden');
        }
      }
    }

    var emptyEl = listEl.querySelector('.salim-ch-filter-empty');
    if (visibleCount === 0 && cards.length > 0 && filterKey !== 'all') {
      if (!emptyEl) {
        emptyEl = document.createElement('div');
        emptyEl.className = 'salim-ch-filter-empty';
        emptyEl.setAttribute(ENH_ATTR, '1');
        var msg = document.createElement('div');
        msg.textContent = 'لا توجد قنوات ضمن هذا التصنيف حالياً.';
        var resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'salim-ch-filter-btn is-active';
        resetBtn.textContent = 'عرض جميع القنوات';
        resetBtn.addEventListener('click', function () {
          applyChannelFilter(stage, 'all');
          syncFilterButtons(stage);
        });
        emptyEl.appendChild(msg);
        emptyEl.appendChild(resetBtn);
        listEl.appendChild(emptyEl);
      }
    } else if (emptyEl && emptyEl.parentNode) {
      emptyEl.parentNode.removeChild(emptyEl);
    }

    syncFilterButtons(stage);
  }

  function syncFilterButtons(stage) {
    var bar = stage.querySelector('.salim-ch-filter-bar');
    if (!bar) return;
    var btns = bar.querySelectorAll('.salim-ch-filter-btn');
    for (var i = 0; i < btns.length; i++) {
      var fk = btns[i].getAttribute('data-filter');
      if (fk === carouselState.activeFilter) {
        btns[i].classList.add('is-active');
        btns[i].setAttribute('aria-pressed', 'true');
      } else {
        btns[i].classList.remove('is-active');
        btns[i].setAttribute('aria-pressed', 'false');
      }
    }
  }

  function syncChannelFilters(stage) {
    var listEl = stage.querySelector('.salim-channels-list, .salim-channels-grid');
    if (!listEl) return;
    var cards = listEl.querySelectorAll('.salim-ch-card[data-salim-ch-id]');
    if (cards.length === 0) return;

    var counts = { all: cards.length, open: 0, private: 0, featured: 0 };
    for (var i = 0; i < cards.length; i++) {
      var info = classifyChannelCard(cards[i]);
      if (info.isOpen) counts.open++;
      if (info.isPrivate) counts.private++;
      if (info.isFeatured) counts.featured++;
    }

    var bar = stage.querySelector('.salim-ch-filter-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'salim-ch-filter-bar';
      bar.setAttribute(ENH_ATTR, '1');
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'تصنيف القنوات');

      var defs = [
        ['all', 'الكل'],
        ['featured', 'VIP · سكالبينج · ذهب'],
        ['open', 'مفتوحة'],
        ['private', 'خاصة'],
      ];
      for (var d = 0; d < defs.length; d++) {
        (function (key, label) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'salim-ch-filter-btn';
          btn.setAttribute('data-filter', key);
          var txt = document.createElement('span');
          txt.textContent = label;
          var cnt = document.createElement('span');
          cnt.className = 'salim-ch-filter-count';
          cnt.textContent = String(counts[key] || 0);
          btn.appendChild(txt);
          btn.appendChild(cnt);
          btn.addEventListener('click', function () {
            applyChannelFilter(stage, key);
          });
          bar.appendChild(btn);
        })(defs[d][0], defs[d][1]);
      }

      if (listEl.parentNode) {
        listEl.parentNode.insertBefore(bar, listEl);
      }
    } else {
      var cntEls = bar.querySelectorAll('.salim-ch-filter-btn');
      for (var j = 0; j < cntEls.length; j++) {
        var fk = cntEls[j].getAttribute('data-filter');
        var cSpan = cntEls[j].querySelector('.salim-ch-filter-count');
        if (cSpan && counts[fk] !== undefined && cSpan.textContent !== String(counts[fk])) {
          cSpan.textContent = String(counts[fk]);
        }
      }
    }

    applyChannelFilter(stage, carouselState.activeFilter || 'all');
  }

  /* ---------- 9. THROTTLED OBSERVER (ZERO FEEDBACK LOOPS) ---------- */
  var rafId = 0;
  function scheduleEnhance() {
    if (rafId) return;
    rafId = window.requestAnimationFrame(function () {
      rafId = 0;
      enhanceStage();
      if (unreadState.activeChannelId || document.querySelector('[data-salim-chat-ch]')) {
        renderInChatNewDivider();
      }
    });
  }

  function isOwnMutation(mut) {
    var t = mut.target;
    if (t && t.nodeType === 1) {
      if (t.closest && t.closest('.salim-nav-dock-wrap')) return true;
      if (t.getAttribute && t.getAttribute(ENH_ATTR) === '1') return true;
      if (
        t.closest &&
        (t.closest('.salim-ad-carousel-shell') ||
          t.closest('.salim-ad-admin-backdrop') ||
          t.closest('.salim-ch-filter-bar') ||
          t.closest('.salim-ch-filter-empty') ||
          t.closest('.salim-ch-unread-badge') ||
          t.closest('.salim-ch-new-divider'))
      ) {
        return true;
      }
    }
    if (mut.addedNodes && mut.addedNodes.length) {
      var allOwn = true;
      for (var k = 0; k < mut.addedNodes.length; k++) {
        var n = mut.addedNodes[k];
        if (!n || n.nodeType !== 1 || !n.getAttribute || n.getAttribute(ENH_ATTR) !== '1') {
          allOwn = false;
          break;
        }
      }
      if (allOwn) return true;
    }
    if (mut.removedNodes && mut.removedNodes.length) {
      var allOwnRem = true;
      for (var r = 0; r < mut.removedNodes.length; r++) {
        var rn = mut.removedNodes[r];
        if (!rn || rn.nodeType !== 1 || !rn.getAttribute || rn.getAttribute(ENH_ATTR) !== '1') {
          allOwnRem = false;
          break;
        }
      }
      if (allOwnRem) return true;
    }
    return false;
  }

  var chBgsStarted = false;
  var CH_BG_URLS = [
    '/assets/ch-medallions/card-gold-flow-opt.jpg',
    '/assets/ch-medallions/royal-gold-waves-opt.jpg',
    '/assets/channel-uploads/general.jpg',
    '/assets/channel-uploads/vip.jpg',
    '/assets/channel-uploads/scalping.jpg',
    '/assets/channel-uploads/journey.jpg',
    '/assets/channel-uploads/gold.jpg',
  ];

  function markChannelBgsReady() {
    if (document.body && document.body.classList && !document.body.classList.contains('salim-ch-bgs-ready')) {
      document.body.classList.add('salim-ch-bgs-ready');
    }
  }

  function ensureChannelBackgroundsReady() {
    if (!document.body || !document.body.classList) return;
    if (document.body.classList.contains('salim-ch-bgs-ready')) return;

    var statusMap = window.__salimPredecodedStatus || {};
    var refs = window.__salimPredecodedImages || {};
    var allReady = true;
    for (var i = 0; i < CH_BG_URLS.length; i++) {
      var u = CH_BG_URLS[i];
      var preImg = refs[u];
      var ready = statusMap[u] === 'ready' || Boolean(preImg && preImg.complete && preImg.naturalWidth > 0);
      if (!ready) {
        allReady = false;
        break;
      }
    }
    if (allReady) {
      markChannelBgsReady();
      return;
    }

    if (chBgsStarted) return;
    chBgsStarted = true;

    var remaining = CH_BG_URLS.length;
    var doneOne = function () {
      remaining -= 1;
      if (remaining <= 0) {
        markChannelBgsReady();
      }
    };

    window.setTimeout(markChannelBgsReady, 1200);

    for (var j = 0; j < CH_BG_URLS.length; j++) {
      (function (url) {
        var existing = refs[url];
        if (statusMap[url] === 'ready' || (existing && existing.complete && existing.naturalWidth > 0)) {
          doneOne();
          return;
        }
        var img = new Image();
        try { img.fetchPriority = 'high'; } catch (_) {}
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        var finished = false;
        var finish = function () {
          if (finished) return;
          finished = true;
          if (img.naturalWidth > 0) {
            window.__salimPredecodedStatus = window.__salimPredecodedStatus || {};
            window.__salimPredecodedStatus[url] = 'ready';
            window.__salimPredecodedImages = window.__salimPredecodedImages || {};
            window.__salimPredecodedImages[url] = img;
          }
          doneOne();
        };
        img.onload = function () {
          if (typeof img.decode === 'function') {
            img.decode().then(finish)['catch'](finish);
          } else {
            finish();
          }
        };
        img.onerror = finish;
        img.src = url;
        if (img.complete && img.naturalWidth > 0) {
          img.onload();
        }
      })(CH_BG_URLS[j]);
    }
  }

  /* ---------- 10. UNREAD MESSAGE BADGES & IN-CHAT "رسائل جديدة" DIVIDER ---------- */
  var UNREAD_POLL_MS = 60000;
  var unreadState = {
    userId: 0,
    map: {},
    localReadStates: {},
    sessionDivider: null,
    activeChannelId: null,
    activeMsgs: [],
    pendingCloseTimer: 0,
    markReadTimer: 0,
    pollTimer: 0,
    fetchInFlight: false,
    lastFetchAt: 0,
    initialized: false,
  };

  function getUnreadAuthUser() {
    var s = getSession();
    if (!s || typeof s !== 'object') return null;
    var uid = Number(s.id || 0);
    if (!Number.isFinite(uid) || uid <= 0 || uid >= 9000000) return null;
    if (s.isGuest || String(s.role || '').toLowerCase() === 'guest') return null;
    if (!s.token) return null;
    return s;
  }

  function getReadStateStorageKey(uid) {
    return 'salim_ch_read_state_v1_' + String(uid);
  }

  function loadLocalReadStates(uid) {
    var out = {};
    if (!uid) return out;
    try {
      var raw = localStorage.getItem(getReadStateStorageKey(uid));
      if (!raw) return out;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        Object.keys(parsed).forEach(function (chId) {
          var e = parsed[chId];
          if (e && typeof e === 'object' && Number(e.lastReadTimestamp || 0) > 0) {
            out[chId] = {
              lastReadTimestamp: Math.floor(Number(e.lastReadTimestamp || 0)),
              lastReadMessageId: typeof e.lastReadMessageId === 'string' ? e.lastReadMessageId : null,
              updatedAt: Math.floor(Number(e.updatedAt || 0)),
              synced: Boolean(e.synced),
            };
          }
        });
      }
    } catch (_) {}
    return out;
  }

  function saveLocalReadStates(uid, map) {
    if (!uid) return;
    try {
      localStorage.setItem(getReadStateStorageKey(uid), JSON.stringify(map || {}));
    } catch (_) {}
  }

  function ensureUnreadUserContext() {
    var u = getUnreadAuthUser();
    var uid = u ? Number(u.id) : 0;
    if (uid !== unreadState.userId) {
      unreadState.userId = uid;
      unreadState.map = {};
      unreadState.localReadStates = uid ? loadLocalReadStates(uid) : {};
      unreadState.sessionDivider = null;
      unreadState.activeChannelId = null;
      unreadState.activeMsgs = [];
      unreadState.lastFetchAt = 0;
      try {
        window.__SALIM_HOLD_AUTO_SCROLL = null;
      } catch (_) {}
    }
    return u;
  }

  function getUnreadHeaders(user) {
    var headers = { 'Content-Type': 'application/json' };
    if (user && user.token) {
      headers['Authorization'] = 'Bearer ' + user.token;
    }
    if (user && user.id) {
      try {
        headers['x-sami-session'] = encodeURIComponent(
          JSON.stringify({
            id: user.id,
            username: user.username || '',
            displayName: user.displayName || '',
            role: user.role || 'user',
            isGuest: Boolean(user.isGuest),
          })
        );
      } catch (_) {}
    }
    return headers;
  }

  function getCachedChannelMessagesLocal(channelId) {
    if (!channelId) return [];
    try {
      var raw = localStorage.getItem('sami_cached_channel_msgs_' + channelId);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function computeUnreadFromMessages(channelId, msgs, userId, explicitReadState) {
    var arr = Array.isArray(msgs) ? msgs : [];
    var uid = Number(userId || 0);
    var viewerKey = uid > 0 ? 'u_' + uid : '';
    var lastReadTs = explicitReadState ? Number(explicitReadState.lastReadTimestamp || 0) : 0;
    var lastReadMsgId = explicitReadState && explicitReadState.lastReadMessageId ? String(explicitReadState.lastReadMessageId) : null;
    var hasExplicit = lastReadTs > 0;

    var eligible = arr
      .filter(function (m) {
        return m && m.id && !m.isDeleted;
      })
      .sort(function (a, b) {
        return Number(a.timestamp || 0) - Number(b.timestamp || 0) || String(a.id).localeCompare(String(b.id));
      });

    var unread = eligible.filter(function (m) {
      if (Number(m.senderId) === uid) return false;
      var ts = Number(m.timestamp || 0);
      var id = String(m.id);
      var viewed = Array.isArray(m.viewedBy) ? m.viewedBy.map(String) : [];
      if (hasExplicit) {
        if (ts > lastReadTs) return true;
        if (ts === lastReadTs && lastReadMsgId && id !== lastReadMsgId && viewed.indexOf(viewerKey) === -1) return true;
        return false;
      }
      return viewed.indexOf(viewerKey) === -1;
    });

    var latest = eligible.length > 0 ? eligible[eligible.length - 1] : null;
    return {
      channelId: channelId,
      unreadCount: unread.length,
      firstUnreadMessageId: unread.length > 0 ? String(unread[0].id) : null,
      firstUnreadTimestamp: unread.length > 0 ? Number(unread[0].timestamp || 0) : null,
      lastReadTimestamp: lastReadTs,
      lastReadMessageId: lastReadMsgId,
      latestMessageTimestamp: latest ? Number(latest.timestamp || 0) : 0,
      latestMessageId: latest ? String(latest.id) : null,
      unreadMessageIds: unread.slice(0, 50).map(function (m) { return String(m.id); }),
    };
  }

  function applyLocalReadSuppression(chId, info) {
    if (!info) return null;
    var local = unreadState.localReadStates[chId];
    if (!local || !local.lastReadTimestamp) return info;
    var localTs = Number(local.lastReadTimestamp || 0);
    var srvLatest = Number(info.latestMessageTimestamp || 0);
    var srvLastRead = Number(info.lastReadTimestamp || 0);
    if (localTs > srvLastRead && (srvLatest === 0 || localTs >= srvLatest)) {
      return {
        channelId: chId,
        unreadCount: 0,
        firstUnreadMessageId: null,
        firstUnreadTimestamp: null,
        lastReadTimestamp: Math.max(localTs, srvLastRead),
        lastReadMessageId: local.lastReadMessageId || info.lastReadMessageId || null,
        latestMessageTimestamp: srvLatest,
        latestMessageId: info.latestMessageId || null,
        unreadMessageIds: [],
      };
    }
    return info;
  }

  function syncUnreadBadgesInDom(rootScope) {
    var scope = rootScope || document;
    var cards = scope.querySelectorAll('.salim-ch-card[data-salim-ch-id]');
    if (!cards.length) return;
    var user = ensureUnreadUserContext();

    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var chId = card.getAttribute('data-salim-ch-id') || '';
      var joinedAttr = card.getAttribute('data-salim-ch-joined');
      var isJoined = joinedAttr === '1';
      var existing = card.querySelector('.salim-ch-unread-badge');

      if (!user || !chId || !isJoined) {
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        card.classList.remove('salim-ch-has-unread');
        continue;
      }

      var rawInfo = unreadState.map[chId];
      var info = rawInfo ? applyLocalReadSuppression(chId, rawInfo) : null;
      var count = info ? Math.max(0, Math.floor(Number(info.unreadCount || 0))) : 0;

      if (count <= 0) {
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        card.classList.remove('salim-ch-has-unread');
        continue;
      }

      var label = count > 99 ? '+99' : String(count);
      var aria = count === 1 ? 'رسالة واحدة غير مقروءة' : count === 2 ? 'رسالتان غير مقروءتين' : count + ' رسائل غير مقروءة';
      card.classList.add('salim-ch-has-unread');

      if (existing) {
        if (existing.textContent !== label) existing.textContent = label;
        if (existing.getAttribute('aria-label') !== aria) existing.setAttribute('aria-label', aria);
      } else {
        var nameEl = card.querySelector('.salim-ch-name');
        if (nameEl && nameEl.parentNode) {
          var badge = document.createElement('div');
          badge.className = 'salim-ch-unread-badge';
          badge.setAttribute(ENH_ATTR, '1');
          badge.setAttribute('role', 'status');
          badge.setAttribute('aria-label', aria);
          badge.setAttribute('dir', 'ltr');
          badge.textContent = label;
          if (nameEl.nextSibling) {
            nameEl.parentNode.insertBefore(badge, nameEl.nextSibling);
          } else {
            nameEl.parentNode.appendChild(badge);
          }
        }
      }
    }
  }

  function fetchUnreadSummary(force) {
    var user = ensureUnreadUserContext();
    if (!user) {
      syncUnreadBadgesInDom();
      return;
    }
    var now = Date.now();
    if (unreadState.fetchInFlight) return;
    if (!force && now - unreadState.lastFetchAt < 2500) return;

    unreadState.fetchInFlight = true;
    unreadState.lastFetchAt = now;
    var reqUserId = Number(user.id);

    fetch(getApiBase() + '/api/channels/unread-summary', {
      method: 'GET',
      headers: getUnreadHeaders(user),
    })
      .then(function (resp) {
        return resp.ok ? resp.json() : null;
      })
      .then(function (data) {
        if (!data || !data.success || !data.summary || typeof data.summary !== 'object') return;
        if (unreadState.userId !== reqUserId) return;
        var nextMap = {};
        Object.keys(data.summary).forEach(function (chId) {
          var entry = data.summary[chId];
          if (!entry || typeof entry !== 'object') return;
          // If server has a newer authoritative lastReadTimestamp, sync it down locally
          var local = unreadState.localReadStates[chId];
          var srvReadTs = Number(entry.lastReadTimestamp || 0);
          if (srvReadTs > 0 && (!local || srvReadTs > Number(local.lastReadTimestamp || 0))) {
            unreadState.localReadStates[chId] = {
              lastReadTimestamp: srvReadTs,
              lastReadMessageId: entry.lastReadMessageId || null,
              updatedAt: Date.now(),
            };
          }
          nextMap[chId] = applyLocalReadSuppression(chId, entry);
        });
        saveLocalReadStates(reqUserId, unreadState.localReadStates);
        unreadState.map = nextMap;
        syncUnreadBadgesInDom();
        // If user just entered a channel before summary loaded, initialize its divider snapshot now
        if (unreadState.activeChannelId && !unreadState.sessionDivider) {
          initSessionDividerForChannel(unreadState.activeChannelId);
          renderInChatNewDivider();
        }
      })
      .catch(function () {})
      .finally(function () {
        unreadState.fetchInFlight = false;
      });
  }

  function markChannelRead(chId, msgs, useKeepAlive) {
    var user = ensureUnreadUserContext();
    if (!user || !chId) return;
    var list = Array.isArray(msgs) && msgs.length ? msgs : (unreadState.activeChannelId === chId ? unreadState.activeMsgs : getCachedChannelMessagesLocal(chId));
    var eligible = list.filter(function (m) {
      return m && m.id && !m.isDeleted;
    });
    eligible.sort(function (a, b) {
      return Number(a.timestamp || 0) - Number(b.timestamp || 0) || String(a.id).localeCompare(String(b.id));
    });

    var latest = eligible.length > 0 ? eligible[eligible.length - 1] : null;
    var srvInfo = unreadState.map[chId];
    var ts = latest ? Math.floor(Number(latest.timestamp || 0)) : Math.floor(Number((srvInfo && srvInfo.latestMessageTimestamp) || Date.now()));
    var msgId = latest ? String(latest.id) : (srvInfo && srvInfo.latestMessageId ? String(srvInfo.latestMessageId) : null);
    if (!Number.isFinite(ts) || ts <= 0) ts = Date.now();

    var prevLocal = unreadState.localReadStates[chId];
    var nextTs = prevLocal ? Math.max(Number(prevLocal.lastReadTimestamp || 0), ts) : ts;
    var nextMsgId = prevLocal && Number(prevLocal.lastReadTimestamp || 0) > ts
      ? (prevLocal.lastReadMessageId || null)
      : (msgId || (prevLocal && prevLocal.lastReadMessageId) || null);

    var alreadySynced = prevLocal && Number(prevLocal.lastReadTimestamp || 0) === nextTs && (prevLocal.lastReadMessageId || null) === nextMsgId && Boolean(prevLocal.synced);
    if (alreadySynced) {
      return;
    }

    unreadState.localReadStates[chId] = {
      lastReadTimestamp: nextTs,
      lastReadMessageId: nextMsgId,
      updatedAt: Date.now(),
      synced: false,
    };
    saveLocalReadStates(user.id, unreadState.localReadStates);

    unreadState.map[chId] = {
      channelId: chId,
      unreadCount: 0,
      firstUnreadMessageId: null,
      firstUnreadTimestamp: null,
      lastReadTimestamp: nextTs,
      lastReadMessageId: nextMsgId,
      latestMessageTimestamp: Math.max(nextTs, Number((srvInfo && srvInfo.latestMessageTimestamp) || 0)),
      latestMessageId: nextMsgId || (srvInfo && srvInfo.latestMessageId) || null,
      unreadMessageIds: [],
    };
    syncUnreadBadgesInDom();

    var url = getApiBase() + '/api/channels/' + encodeURIComponent(chId) + '/mark-read';
    var payload = JSON.stringify({
      lastReadTimestamp: nextTs,
      lastReadMessageId: nextMsgId,
    });

    try {
      fetch(url, {
        method: 'POST',
        headers: getUnreadHeaders(user),
        body: payload,
        keepalive: Boolean(useKeepAlive),
      })
        .then(function (resp) { return resp.ok ? resp.json() : null; })
        .then(function (data) {
          if (data && data.success && data.state && unreadState.userId === Number(user.id)) {
            var stTs = Number(data.state.lastReadTimestamp || 0);
            if (stTs > 0) {
              var cur = unreadState.localReadStates[chId];
              if (!cur || stTs >= Number(cur.lastReadTimestamp || 0)) {
                unreadState.localReadStates[chId] = {
                  lastReadTimestamp: stTs,
                  lastReadMessageId: data.state.lastReadMessageId || nextMsgId || null,
                  updatedAt: Date.now(),
                  synced: true,
                };
                saveLocalReadStates(user.id, unreadState.localReadStates);
              }
            }
          }
        })
        .catch(function () {});
    } catch (_) {}
  }

  function scheduleLiveMarkRead(chId, msgs) {
    if (!chId || document.hidden) return;
    if (unreadState.markReadTimer) window.clearTimeout(unreadState.markReadTimer);
    unreadState.markReadTimer = window.setTimeout(function () {
      unreadState.markReadTimer = 0;
      if (unreadState.activeChannelId === chId && !document.hidden) {
        markChannelRead(chId, msgs, false);
      }
    }, 900);
  }

  function initSessionDividerForChannel(chId) {
    var user = ensureUnreadUserContext();
    if (!user || !chId) return;
    if (unreadState.sessionDivider && unreadState.sessionDivider.channelId === chId) {
      return;
    }

    var info = unreadState.map[chId] ? applyLocalReadSuppression(chId, unreadState.map[chId]) : null;
    if (!info || Number(info.unreadCount || 0) <= 0) {
      var localState = unreadState.localReadStates[chId];
      var liveMsgs = (unreadState.activeChannelId === chId && unreadState.activeMsgs.length > 0)
        ? unreadState.activeMsgs
        : getCachedChannelMessagesLocal(chId);
      if (liveMsgs.length > 0 && localState && localState.lastReadTimestamp > 0) {
        var computed = computeUnreadFromMessages(chId, liveMsgs, user.id, localState);
        if (computed.unreadCount > 0) {
          info = computed;
        }
      }
    }

    if (info && Number(info.unreadCount || 0) > 0) {
      unreadState.sessionDivider = {
        channelId: chId,
        count: Math.floor(Number(info.unreadCount || 0)),
        firstUnreadMessageId: info.firstUnreadMessageId ? String(info.firstUnreadMessageId) : null,
        firstUnreadTimestamp: Number(info.firstUnreadTimestamp || 0),
        lastReadTimestamp: Number(info.lastReadTimestamp || 0),
        lastReadMessageId: info.lastReadMessageId ? String(info.lastReadMessageId) : null,
        scrolled: false,
        markedRead: false,
      };
      try {
        window.__SALIM_HOLD_AUTO_SCROLL = chId;
      } catch (_) {}
    } else {
      unreadState.sessionDivider = {
        channelId: chId,
        count: 0,
        firstUnreadMessageId: null,
        firstUnreadTimestamp: 0,
        lastReadTimestamp: Number((info && info.lastReadTimestamp) || (unreadState.localReadStates[chId] && unreadState.localReadStates[chId].lastReadTimestamp) || 0),
        lastReadMessageId: null,
        scrolled: true,
        markedRead: false,
      };
      try {
        if (window.__SALIM_HOLD_AUTO_SCROLL === chId) {
          window.__SALIM_HOLD_AUTO_SCROLL = null;
        }
      } catch (_) {}
    }
  }

  function buildNewMessagesDividerEl(count) {
    var wrap = document.createElement('div');
    wrap.className = 'salim-ch-new-divider';
    wrap.setAttribute(ENH_ATTR, '1');
    wrap.setAttribute('role', 'separator');
    wrap.setAttribute('dir', 'rtl');
    wrap.setAttribute('aria-label', count > 0 ? 'رسائل جديدة: ' + count : 'رسائل جديدة');

    var lineR = document.createElement('span');
    lineR.className = 'salim-ch-new-divider-line';

    var pill = document.createElement('span');
    pill.className = 'salim-ch-new-divider-pill';

    var dot = document.createElement('span');
    dot.className = 'salim-ch-new-divider-dot';
    dot.setAttribute('aria-hidden', 'true');

    var txt = document.createElement('span');
    txt.className = 'salim-ch-new-divider-text';
    txt.textContent = 'رسائل جديدة';

    pill.appendChild(dot);
    pill.appendChild(txt);

    if (count > 0) {
      var cnt = document.createElement('span');
      cnt.className = 'salim-ch-new-divider-count';
      cnt.setAttribute('dir', 'ltr');
      cnt.textContent = count > 99 ? '+99' : String(count);
      pill.appendChild(cnt);
    }

    var lineL = document.createElement('span');
    lineL.className = 'salim-ch-new-divider-line';

    wrap.appendChild(lineR);
    wrap.appendChild(pill);
    wrap.appendChild(lineL);
    return wrap;
  }

  function renderInChatNewDivider() {
    var container = document.querySelector('[data-salim-chat-ch]');
    if (!container) return;
    var chId = container.getAttribute('data-salim-chat-ch') || '';
    if (!chId) return;

    var user = ensureUnreadUserContext();
    if (!user) return;

    if (unreadState.activeChannelId !== chId) {
      unreadState.activeChannelId = chId;
      if (Array.isArray(window.__SALIM_ACTIVE_CHAT_MSGS) && window.__SALIM_ACTIVE_CHAT_CH === chId) {
        unreadState.activeMsgs = window.__SALIM_ACTIVE_CHAT_MSGS;
      }
      initSessionDividerForChannel(chId);
    }

    var snap = unreadState.sessionDivider;
    if (!snap || snap.channelId !== chId) return;

    var liveMsgs = (Array.isArray(window.__SALIM_ACTIVE_CHAT_MSGS) && window.__SALIM_ACTIVE_CHAT_CH === chId)
      ? window.__SALIM_ACTIVE_CHAT_MSGS
      : unreadState.activeMsgs;

    if (snap.count <= 0) {
      // No unread divider needed for this open session; keep read state synced if messages are visible
      var oldDiv = container.querySelector('.salim-ch-new-divider');
      if (oldDiv && oldDiv.parentNode) oldDiv.parentNode.removeChild(oldDiv);
      if (liveMsgs && liveMsgs.length > 0 && !snap.markedRead) {
        snap.markedRead = true;
        scheduleLiveMarkRead(chId, liveMsgs);
      }
      return;
    }

    // Locate the first unread message element in the DOM
    var targetEl = null;
    if (snap.firstUnreadMessageId) {
      targetEl = document.getElementById('chat-msg-' + snap.firstUnreadMessageId);
      if (targetEl && !container.contains(targetEl)) targetEl = null;
    }
    if (!targetEl && Array.isArray(liveMsgs) && liveMsgs.length > 0) {
      var uid = Number(user.id);
      var sorted = liveMsgs
        .filter(function (m) { return m && m.id && !m.isDeleted; })
        .sort(function (a, b) {
          return Number(a.timestamp || 0) - Number(b.timestamp || 0) || String(a.id).localeCompare(String(b.id));
        });
      for (var i = 0; i < sorted.length; i++) {
        var m = sorted[i];
        if (Number(m.senderId) === uid) continue;
        var ts = Number(m.timestamp || 0);
        var matchByTs = snap.lastReadTimestamp > 0
          ? ts > snap.lastReadTimestamp
          : snap.firstUnreadTimestamp > 0
            ? ts >= snap.firstUnreadTimestamp
            : false;
        if (matchByTs) {
          var cand = document.getElementById('chat-msg-' + m.id);
          if (cand && container.contains(cand)) {
            targetEl = cand;
            snap.firstUnreadMessageId = String(m.id);
            break;
          }
        }
      }
    }

    if (!targetEl || !targetEl.parentNode) {
      // Messages may still be loading from Firestore/API — wait for next update without marking read yet
      return;
    }

    var existingDiv = container.querySelector('.salim-ch-new-divider');
    if (!existingDiv || existingDiv.nextElementSibling !== targetEl) {
      if (existingDiv && existingDiv.parentNode) {
        existingDiv.parentNode.removeChild(existingDiv);
      }
      var dividerEl = buildNewMessagesDividerEl(snap.count);
      targetEl.parentNode.insertBefore(dividerEl, targetEl);
      existingDiv = dividerEl;
    }

    if (!snap.scrolled && existingDiv) {
      snap.scrolled = true;
      var snapToDivider = function () {
        try {
          if (!existingDiv || !existingDiv.isConnected || !container.isConnected) return;
          var cRect = container.getBoundingClientRect();
          var dRect = existingDiv.getBoundingClientRect();
          var targetTop = container.scrollTop + (dRect.top - cRect.top) - Math.max(0, (container.clientHeight - dRect.height) / 2);
          container.scrollTop = Math.max(0, targetTop);
          container.dataset.salimAtBottom = '0';
        } catch (_) {}
      };
      snapToDivider();
      window.requestAnimationFrame(snapToDivider);
      window.setTimeout(function () {
        try {
          if (window.__SALIM_HOLD_AUTO_SCROLL === chId) {
            window.__SALIM_HOLD_AUTO_SCROLL = null;
          }
        } catch (_) {}
      }, 450);
    }

    if (!snap.markedRead) {
      snap.markedRead = true;
      // Once unread messages and divider are actually displayed, persist read state immediately
      // while keeping the frozen session divider visible until the user exits this chat.
      markChannelRead(chId, liveMsgs, false);
    }
  }

  function handleActiveChannelOpen(chId) {
    if (unreadState.pendingCloseTimer) {
      window.clearTimeout(unreadState.pendingCloseTimer);
      unreadState.pendingCloseTimer = 0;
    }
    if (!chId) {
      handleActiveChannelClose(unreadState.activeChannelId);
      return;
    }
    var user = ensureUnreadUserContext();
    if (!user) return;
    if (unreadState.activeChannelId !== chId) {
      // If switching directly from one channel to another, finalize previous channel read state first
      if (unreadState.activeChannelId) {
        markChannelRead(unreadState.activeChannelId, unreadState.activeMsgs, false);
      }
      unreadState.activeChannelId = chId;
      unreadState.activeMsgs = (Array.isArray(window.__SALIM_ACTIVE_CHAT_MSGS) && window.__SALIM_ACTIVE_CHAT_CH === chId)
        ? window.__SALIM_ACTIVE_CHAT_MSGS
        : [];
      unreadState.sessionDivider = null;
      initSessionDividerForChannel(chId);
    }
    window.requestAnimationFrame(renderInChatNewDivider);
  }

  function handleActiveChannelClose(closingChId) {
    var targetCh = closingChId || unreadState.activeChannelId;
    if (unreadState.pendingCloseTimer) {
      window.clearTimeout(unreadState.pendingCloseTimer);
    }
    unreadState.pendingCloseTimer = window.setTimeout(function () {
      unreadState.pendingCloseTimer = 0;
      // Ignore if React merely refreshed the same channel object
      if (targetCh && window.__SALIM_ACTIVE_CHAT_CH === targetCh) return;
      if (targetCh) {
        markChannelRead(targetCh, unreadState.activeMsgs, true);
      }
      if (unreadState.activeChannelId === targetCh || !window.__SALIM_ACTIVE_CHAT_CH) {
        unreadState.activeChannelId = null;
        unreadState.activeMsgs = [];
        unreadState.sessionDivider = null;
        try {
          window.__SALIM_HOLD_AUTO_SCROLL = null;
        } catch (_) {}
      }
      window.setTimeout(function () {
        fetchUnreadSummary(true);
      }, 280);
    }, 120);
  }

  function initUnreadEngine() {
    if (unreadState.initialized) return;
    unreadState.initialized = true;
    ensureUnreadUserContext();

    window.addEventListener('salim_active_channel_changed', function (ev) {
      var chId = ev && ev.detail ? ev.detail.channelId : null;
      handleActiveChannelOpen(chId);
    });

    window.addEventListener('salim_channel_msgs_updated', function (ev) {
      var chId = ev && ev.detail ? ev.detail.channelId : null;
      if (!chId) return;
      if (Array.isArray(window.__SALIM_ACTIVE_CHAT_MSGS) && window.__SALIM_ACTIVE_CHAT_CH === chId) {
        unreadState.activeMsgs = window.__SALIM_ACTIVE_CHAT_MSGS;
      }
      if (unreadState.activeChannelId !== chId) {
        handleActiveChannelOpen(chId);
      } else {
        window.requestAnimationFrame(renderInChatNewDivider);
        // If new messages arrive while this channel is open & visible, mark them read smoothly
        if (!document.hidden && unreadState.sessionDivider && unreadState.sessionDivider.markedRead) {
          scheduleLiveMarkRead(chId, unreadState.activeMsgs);
        }
      }
    });

    window.addEventListener('salim_active_channel_closing', function (ev) {
      var chId = ev && ev.detail ? ev.detail.channelId : null;
      handleActiveChannelClose(chId);
    });

    window.addEventListener('pagehide', function () {
      if (unreadState.activeChannelId) {
        markChannelRead(unreadState.activeChannelId, unreadState.activeMsgs, true);
      }
    });

    window.addEventListener('focus', function () {
      fetchUnreadSummary(false);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (unreadState.activeChannelId) {
          markChannelRead(unreadState.activeChannelId, unreadState.activeMsgs, true);
        }
      } else {
        fetchUnreadSummary(true);
      }
    });

    window.addEventListener('storage', function (ev) {
      if (ev.key === 'sami_auth_user_session') {
        ensureUnreadUserContext();
        fetchUnreadSummary(true);
      }
    });

    fetchUnreadSummary(true);
    unreadState.pollTimer = window.setInterval(function () {
      if (!document.hidden) {
        fetchUnreadSummary(false);
      }
    }, UNREAD_POLL_MS);

    // Expose read-only debug/hook helper for seamless integration
    window.__SalimChannelUnread = {
      refresh: function () { fetchUnreadSummary(true); },
      getSummary: function () { return Object.assign({}, unreadState.map); },
    };
  }

  function init() {
    ensureChannelBackgroundsReady();
    var root = document.getElementById('root') || document.body;
    if (root && typeof MutationObserver === 'function') {
      var obs = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          if (!isOwnMutation(muts[i])) {
            scheduleEnhance();
            return;
          }
        }
      });
      obs.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-salim-ch-joined', 'data-salim-chat-ch'] });
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopAutoPlay();
      else if (carouselState.shellEl && isValidChannelsListStage(carouselState.shellEl.parentNode)) startAutoPlay();
    });
    window.addEventListener('storage', function (ev) {
      if (ev.key === 'sami_auth_user_session') {
        renderCarouselContents();
      }
    });
    // Passive scroll flag so CSS & electric arc engine pause decorative work while swiping
    var scrollEndTimer = 0;
    window.addEventListener(
      'scroll',
      function () {
        if (!window.__salimIsScrolling) {
          window.__salimIsScrolling = true;
          if (document.body && document.body.classList) {
            document.body.classList.add('salim-ch-scrolling');
          }
        }
        if (scrollEndTimer) window.clearTimeout(scrollEndTimer);
        scrollEndTimer = window.setTimeout(function () {
          scrollEndTimer = 0;
          window.__salimIsScrolling = false;
          if (document.body && document.body.classList) {
            document.body.classList.remove('salim-ch-scrolling');
          }
          try {
            window.dispatchEvent(new Event('salim_scroll_end'));
          } catch (_) {}
        }, 150);
      },
      { passive: true }
    );
    initUnreadEngine();
    enhanceStage();
    renderInChatNewDivider();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
