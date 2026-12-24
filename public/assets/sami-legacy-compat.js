(function() {
  try {
    var docEl = document.documentElement;
    var ua = navigator.userAgent || '';

    // 0. Lightweight ES5 Polyfills for Older Android WebViews / Note 4 Chrome (Chromium < 95)
    try {
      if (typeof window.globalThis === 'undefined') {
        window.globalThis = window;
      }
      if (typeof Object.hasOwn !== 'function') {
        Object.hasOwn = function(obj, prop) {
          return obj != null && Object.prototype.hasOwnProperty.call(obj, prop);
        };
      }
      if (typeof Object.fromEntries !== 'function') {
        Object.fromEntries = function(entries) {
          var res = {};
          if (!entries) return res;
          if (Array.isArray(entries)) {
            for (var i = 0; i < entries.length; i++) {
              if (entries[i]) res[entries[i][0]] = entries[i][1];
            }
          } else if (typeof Symbol === 'function' && entries[Symbol.iterator]) {
            var it = entries[Symbol.iterator]();
            var step = it.next();
            while (!step.done) {
              if (step.value) res[step.value[0]] = step.value[1];
              step = it.next();
            }
          }
          return res;
        };
      }
      if (typeof Array.prototype.at !== 'function') {
        Object.defineProperty(Array.prototype, 'at', {
          value: function(n) {
            var idx = Math.trunc(Number(n)) || 0;
            if (idx < 0) idx += this.length;
            if (idx < 0 || idx >= this.length) return undefined;
            return this[idx];
          },
          writable: true,
          configurable: true
        });
      }
      if (typeof String.prototype.at !== 'function') {
        Object.defineProperty(String.prototype, 'at', {
          value: function(n) {
            var idx = Math.trunc(Number(n)) || 0;
            if (idx < 0) idx += this.length;
            if (idx < 0 || idx >= this.length) return undefined;
            return this.charAt(idx);
          },
          writable: true,
          configurable: true
        });
      }
      if (typeof String.prototype.replaceAll !== 'function') {
        Object.defineProperty(String.prototype, 'replaceAll', {
          value: function(search, replacement) {
            if (search instanceof RegExp) {
              if (!search.global) {
                throw new TypeError('replaceAll must be called with a global RegExp');
              }
              return this.replace(search, replacement);
            }
            var str = String(this);
            var s = String(search);
            if (s === '') {
              return typeof replacement === 'function'
                ? str
                : replacement + str.split('').join(replacement) + replacement;
            }
            if (typeof replacement === 'function') {
              var out = '';
              var pos = 0;
              var idx;
              while ((idx = str.indexOf(s, pos)) !== -1) {
                out += str.slice(pos, idx) + replacement(s, idx, str);
                pos = idx + s.length;
              }
              return out + str.slice(pos);
            }
            return str.split(s).join(String(replacement));
          },
          writable: true,
          configurable: true
        });
      }
      if (typeof Array.prototype.flat !== 'function') {
        Object.defineProperty(Array.prototype, 'flat', {
          value: function(depth) {
            var d = depth === undefined ? 1 : Number(depth);
            var flatten = function(arr, lvl) {
              var res = [];
              for (var i = 0; i < arr.length; i++) {
                if (Array.isArray(arr[i]) && lvl > 0) {
                  var sub = flatten(arr[i], lvl - 1);
                  for (var j = 0; j < sub.length; j++) res.push(sub[j]);
                } else {
                  res.push(arr[i]);
                }
              }
              return res;
            };
            return flatten(this, isNaN(d) ? 1 : d);
          },
          writable: true,
          configurable: true
        });
      }
      if (typeof Array.prototype.flatMap !== 'function') {
        Object.defineProperty(Array.prototype, 'flatMap', {
          value: function(cb, thisArg) {
            return this.map(cb, thisArg).flat(1);
          },
          writable: true,
          configurable: true
        });
      }
      if (typeof Promise !== 'undefined' && typeof Promise.allSettled !== 'function') {
        Promise.allSettled = function(promises) {
          return Promise.all(
            Array.prototype.map.call(promises, function(p) {
              return Promise.resolve(p).then(
                function(val) { return { status: 'fulfilled', value: val }; },
                function(err) { return { status: 'rejected', reason: err }; }
              );
            })
          );
        };
      }
      if (typeof Element !== 'undefined') {
        if (!Element.prototype.matches) {
          Element.prototype.matches =
            Element.prototype.webkitMatchesSelector ||
            Element.prototype.msMatchesSelector ||
            function(s) {
              var matches = (this.document || this.ownerDocument).querySelectorAll(s);
              var i = matches.length;
              while (--i >= 0 && matches.item(i) !== this) {}
              return i > -1;
            };
        }
        if (!Element.prototype.closest) {
          Element.prototype.closest = function(s) {
            var el = this;
            do {
              if (el && el.nodeType === 1 && el.matches(s)) return el;
              el = el.parentElement || el.parentNode;
            } while (el !== null && el.nodeType === 1);
            return null;
          };
        }
      }
      if (typeof NodeList !== 'undefined' && NodeList.prototype && !NodeList.prototype.forEach) {
        NodeList.prototype.forEach = Array.prototype.forEach;
      }
      if (typeof window.crypto === 'object' && typeof window.crypto.randomUUID !== 'function') {
        window.crypto.randomUUID = function() {
          var bytes = new Uint8Array(16);
          if (typeof window.crypto.getRandomValues === 'function') {
            window.crypto.getRandomValues(bytes);
          } else {
            for (var i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
          }
          bytes[6] = (bytes[6] & 0x0f) | 0x40;
          bytes[8] = (bytes[8] & 0x3f) | 0x80;
          var hex = [];
          for (var j = 0; j < 16; j++) {
            var h = bytes[j].toString(16);
            hex.push(h.length === 1 ? '0' + h : h);
          }
          return (
            hex.slice(0, 4).join('') + '-' +
            hex.slice(4, 6).join('') + '-' +
            hex.slice(6, 8).join('') + '-' +
            hex.slice(8, 10).join('') + '-' +
            hex.slice(10, 16).join('')
          );
        };
      }
    } catch (polyErr) {}

    function safeCssSupports(prop, val) {
      if (!window.CSS || typeof CSS.supports !== 'function') return false;
      try {
        return val !== undefined ? CSS.supports(prop, val) : CSS.supports(prop);
      } catch (e) {
        return false;
      }
    }

    // 1. Read native Android bridge hardware metrics if running in Salim APK
    var nativeCaps = null;
    try {
      var bridge = window.SalimBridge || window.SamiBridge;
      if (bridge && typeof bridge.getDeviceCapabilities === 'function') {
        var rawCaps = bridge.getDeviceCapabilities();
        if (rawCaps) nativeCaps = JSON.parse(rawCaps);
      }
    } catch (e) {}

    // 2. Detect Android version, Galaxy Note 4 models, & Chromium WebView major version
    var isAndroid = /Android/i.test(ua) || Boolean(nativeCaps && nativeCaps.sdkInt);
    var androidVer = 0;
    var androidMatch = ua.match(/Android\s+([0-9\.]+)/i);
    if (androidMatch && androidMatch[1]) {
      androidVer = parseFloat(androidMatch[1]) || 0;
    } else if (nativeCaps && nativeCaps.androidRelease) {
      androidVer = parseFloat(nativeCaps.androidRelease) || 0;
    }

    var chromeVer = 0;
    var wvVerSource = (nativeCaps && nativeCaps.webViewVersion) ? String(nativeCaps.webViewVersion) : '';
    if (wvVerSource) {
      chromeVer = parseInt(wvVerSource.split('.')[0], 10) || 0;
    }
    if (!chromeVer) {
      var chromeMatch = ua.match(/(?:Chrome|CriOS|Version)\/([0-9]+)/i);
      if (chromeMatch && chromeMatch[1]) {
        chromeVer = parseInt(chromeMatch[1], 10) || 0;
      }
    }

    var modelStr = (nativeCaps && nativeCaps.model) ? String(nativeCaps.model) : '';
    var hwStr = (nativeCaps && nativeCaps.hardware) ? String(nativeCaps.hardware) : '';
    var mfgStr = (nativeCaps && nativeCaps.manufacturer) ? String(nativeCaps.manufacturer) : '';
    var combinedDeviceStr = ua + ' ' + modelStr + ' ' + hwStr + ' ' + mfgStr;
    var isNote4Device =
      Boolean(nativeCaps && nativeCaps.isNote4Device) ||
      /SM-N91[06]|SAMSUNG-SM-N91[06]|Galaxy\s*Note\s*4|\btrelte|\btrlte/i.test(combinedDeviceStr) ||
      (/samsung/i.test(combinedDeviceStr) && /Note\s*4/i.test(combinedDeviceStr));

    // 3. Detect GPU via WebGL (without retaining WebGL context)
    var gpuVendor = '';
    var gpuRenderer = '';
    var isSoftwareGpu = false;
    try {
      var probeCanvas = document.createElement('canvas');
      probeCanvas.width = 1;
      probeCanvas.height = 1;
      var gl = probeCanvas.getContext('webgl') || probeCanvas.getContext('experimental-webgl');
      if (gl) {
        var dbg = gl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) {
          gpuVendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '');
          gpuRenderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
        } else {
          gpuRenderer = String(gl.getParameter(gl.RENDERER) || '');
        }
        var loseExt = gl.getExtension('WEBGL_lose_context');
        if (loseExt && typeof loseExt.loseContext === 'function') {
          loseExt.loseContext();
        }
      }
    } catch (e) {}

    var gpuLower = gpuRenderer.toLowerCase();
    isSoftwareGpu = !gpuRenderer || gpuLower.indexOf('swiftshader') !== -1 || gpuLower.indexOf('llvmpipe') !== -1 || gpuLower.indexOf('software') !== -1;
    var isLegacyMaliOrLowGpu =
      gpuLower.indexOf('mali-t') !== -1 ||
      gpuLower.indexOf('mali-4') !== -1 ||
      gpuLower.indexOf('mali-g52') !== -1 ||
      gpuLower.indexOf('mali-g51') !== -1 ||
      gpuLower.indexOf('adreno (tm) 3') !== -1 ||
      gpuLower.indexOf('adreno (tm) 4') !== -1 ||
      gpuLower.indexOf('powervr') !== -1;

    // 4. Memory, CPU cores, and refresh rate
    var totalRamMb = nativeCaps && nativeCaps.totalRamMb ? Number(nativeCaps.totalRamMb) : 0;
    var deviceMemoryGb = Number(navigator.deviceMemory) || (totalRamMb ? Math.round((totalRamMb / 1024) * 10) / 10 : 0);
    var cpuCores = (nativeCaps && nativeCaps.cpuCores) ? Number(nativeCaps.cpuCores) : (Number(navigator.hardwareConcurrency) || 4);
    var refreshRateHz = (nativeCaps && nativeCaps.refreshRateHz) ? Number(nativeCaps.refreshRateHz) : 60;
    var isLowRam = Boolean(nativeCaps && nativeCaps.isLowRamDevice) ||
      (totalRamMb > 0 && totalRamMb <= 2500) ||
      (deviceMemoryGb > 0 && deviceMemoryGb <= 2);

    // 5. CSS capability detection
    var supportsBackdrop = safeCssSupports('backdrop-filter', 'blur(10px)') || safeCssSupports('-webkit-backdrop-filter', 'blur(10px)');
    var supportsOklch = safeCssSupports('color', 'oklch(50% 0.1 100)');
    var supportsTranslate = safeCssSupports('translate', '0px 0px');
    var supportsScale = safeCssSupports('scale', '1');
    var supportsRotate = safeCssSupports('rotate', '1deg');
    var supportsInset = safeCssSupports('inset', '0px');
    var supportsWhere = safeCssSupports('selector(:where(*))');
    var supportsMask = safeCssSupports('mask-image', 'linear-gradient(#000, #000)') || safeCssSupports('-webkit-mask-image', 'linear-gradient(#000, #000)');
    var supportsAtLayer = typeof window.CSSLayerBlockRule === 'function';
    var supportsConic = safeCssSupports('background-image', 'conic-gradient(from 0deg, #000, #fff)');

    var isLegacyAndroid = isAndroid && (
      (chromeVer > 0 ? chromeVer < 111 : androidVer < 12) ||
      !supportsBackdrop ||
      !supportsOklch ||
      !supportsAtLayer
    );

    var needsGpuSafeBlurReduction = isLowRam || isLegacyMaliOrLowGpu || !supportsBackdrop || (isAndroid && androidVer > 0 && androidVer < 10);

    // STRICTLY Samsung Galaxy Note 4 ONLY: Graphics-Off Lite Mode; all other devices remain untouched
    var manualLitePref = '';
    if (isNote4Device) {
      try {
        manualLitePref = localStorage.getItem('sami_lite_mode') || '';
      } catch (e) {}
    }

    var autoLiteGraphics = isNote4Device;
    var isLiteGraphics = isNote4Device
      ? (manualLitePref === '0' ? false : true)
      : false;

    var profile = {
      isAndroid: isAndroid,
      androidVer: androidVer,
      chromeVer: chromeVer,
      totalRamMb: totalRamMb,
      deviceMemoryGb: deviceMemoryGb,
      cpuCores: cpuCores,
      refreshRateHz: refreshRateHz,
      isLowRam: isLowRam,
      isNote4Device: isNote4Device,
      isLiteGraphics: isLiteGraphics,
      autoLiteGraphics: autoLiteGraphics,
      gpuVendor: gpuVendor,
      gpuRenderer: gpuRenderer,
      isSoftwareGpu: isSoftwareGpu,
      isLegacyMaliOrLowGpu: isLegacyMaliOrLowGpu,
      needsGpuSafeBlurReduction: needsGpuSafeBlurReduction,
      isLegacyAndroid: isLegacyAndroid,
      css: {
        atLayer: supportsAtLayer,
        backdropFilter: supportsBackdrop,
        oklch: supportsOklch,
        translateProp: supportsTranslate,
        scaleProp: supportsScale,
        rotateProp: supportsRotate,
        insetProp: supportsInset,
        whereSelector: supportsWhere,
        maskImage: supportsMask,
        conicGradient: supportsConic
      }
    };

    window.__samiDeviceProfile = profile;
    window.__samiIsLegacyAndroid = isLegacyAndroid;
    window.__samiLiteMode = Boolean(isLiteGraphics);
    window.__samiDisableHeavyGraphics = Boolean(isLiteGraphics);

    window.SalimLiteMode = {
      isEnabled: function() { return Boolean(window.__samiLiteMode); },
      isAutoDetected: function() { return Boolean(autoLiteGraphics); },
      setEnabled: function(enabled) {
        try {
          localStorage.setItem('sami_lite_mode', enabled ? '1' : '0');
        } catch (e) {}
        window.location.reload();
      },
      resetAuto: function() {
        try {
          localStorage.removeItem('sami_lite_mode');
        } catch (e) {}
        window.location.reload();
      },
      toggle: function() {
        this.setEnabled(!this.isEnabled());
      }
    };

    if (!supportsBackdrop) docEl.classList.add('sami-no-backdrop');
    if (!supportsOklch) docEl.classList.add('sami-no-oklch');
    if (!supportsTranslate || !supportsScale || !supportsRotate) docEl.classList.add('sami-no-css-translate');
    if (!supportsMask) docEl.classList.add('sami-no-css-mask');
    if (!supportsAtLayer) docEl.classList.add('sami-no-css-layer');
    if (!supportsConic) docEl.classList.add('sami-no-conic');
    if (needsGpuSafeBlurReduction) docEl.classList.add('sami-gpu-safe');

    if (isLegacyAndroid) {
      docEl.classList.add('sami-legacy-android');
    }
    if (isAndroid) {
      docEl.classList.add('sami-android-webview');
    }
    if (isLiteGraphics) {
      docEl.classList.add('sami-lite-graphics');
      docEl.classList.add('sami-note4-compat');
    }

    var applyBodyClasses = function() {
      if (!document.body) return;
      if (isLegacyAndroid) document.body.classList.add('sami-legacy-android');
      if (isAndroid) document.body.classList.add('sami-android-webview');
      if (isLiteGraphics) {
        document.body.classList.add('sami-lite-graphics');
        document.body.classList.add('sami-note4-compat');
      }
    };
    if (document.body) {
      applyBodyClasses();
    } else {
      document.addEventListener('DOMContentLoaded', applyBodyClasses);
    }

    // 6. Tailwind v4 @layer / :where() / :is() Unwrapper for Android 5.0-11 WebViews (Chromium < 99)
    function findMatchingDelim(str, openIdx, openCh, closeCh) {
      var depth = 0;
      var inStr = '';
      for (var k = openIdx; k < str.length; k++) {
        var ch = str.charAt(k);
        if (ch === '\\') {
          k++;
          continue;
        }
        if (inStr) {
          if (ch === inStr) inStr = '';
          continue;
        }
        if (ch === '/' && str.charAt(k + 1) === '*') {
          var commentEnd = str.indexOf('*/', k + 2);
          if (commentEnd === -1) return -1;
          k = commentEnd + 1;
          continue;
        }
        if (ch === '"' || ch === "'") { inStr = ch; continue; }
        if (ch === openCh) depth++;
        else if (ch === closeCh) {
          depth--;
          if (depth === 0) return k;
        }
      }
      return -1;
    }

    function stripBalancedPseudo(str, token) {
      var res = str;
      var pos = 0;
      while (true) {
        var idx = res.indexOf(token, pos);
        if (idx === -1) break;
        var openIdx = idx + token.length - 1;
        var closeIdx = findMatchingDelim(res, openIdx, '(', ')');
        if (closeIdx === -1) {
          pos = idx + token.length;
          continue;
        }
        var inner = res.slice(openIdx + 1, closeIdx);
        res = res.slice(0, idx) + inner + res.slice(closeIdx + 1);
        pos = idx;
      }
      return res;
    }

    function unwrapLegacyCss(cssText) {
      if (!cssText) return '';
      var out = [];
      var i = 0;
      var n = cssText.length;

      while (i < n) {
        if (cssText.charAt(i) === '/' && cssText.charAt(i + 1) === '*') {
          var cEnd = cssText.indexOf('*/', i + 2);
          if (cEnd === -1) break;
          i = cEnd + 2;
          continue;
        }
        if (cssText.substr(i, 6) === '@layer') {
          var braceIdx = cssText.indexOf('{', i);
          var semiIdx = cssText.indexOf(';', i);
          if (semiIdx !== -1 && (braceIdx === -1 || semiIdx < braceIdx)) {
            i = semiIdx + 1;
            continue;
          }
          if (braceIdx !== -1) {
            var header = cssText.slice(i, braceIdx);
            var endIdx = findMatchingDelim(cssText, braceIdx, '{', '}');
            if (endIdx !== -1) {
              if (header.indexOf('properties') === -1) {
                out.push(unwrapLegacyCss(cssText.slice(braceIdx + 1, endIdx)));
              }
              i = endIdx + 1;
              continue;
            }
          }
        }
        if (cssText.substr(i, 9) === '@property') {
          var pBrace = cssText.indexOf('{', i);
          if (pBrace !== -1) {
            var pEnd = findMatchingDelim(cssText, pBrace, '{', '}');
            if (pEnd !== -1) {
              i = pEnd + 1;
              continue;
            }
          }
        }
        var nextAt = cssText.indexOf('@', i + 1);
        if (nextAt === -1) {
          out.push(cssText.slice(i));
          break;
        }
        out.push(cssText.slice(i, nextAt));
        i = nextAt;
      }

      var result = out.join('');
      if (!supportsWhere) {
        result = result.replace(/(\.[^{},]+):is\(:where\(([^)]+)\):hover \*\)/g, '$2:hover $1');
        result = result.replace(/(\.[^{},]+):is\(:where\(([^)]+)\):checked ~ \*\)/g, '$2:checked ~ $1');
        result = stripBalancedPseudo(result, ':where(');
      }
      if (!supportsInset) {
        result = result.replace(/\binset\s*:\s*0(?:px)?\s*([;}])/g, 'top:0;right:0;bottom:0;left:0$1');
        result = result.replace(/\binset-y\s*:\s*0(?:px)?\s*([;}])/g, 'top:0;bottom:0$1');
        result = result.replace(/\binset-x\s*:\s*0(?:px)?\s*([;}])/g, 'left:0;right:0$1');
      }
      return result;
    }

    window.__samiUnwrapLegacyCss = unwrapLegacyCss;

    if (!supportsAtLayer || !supportsWhere || !supportsInset) {
      var injectUnlayered = function(rawCss) {
        if (!rawCss || document.getElementById('sami-legacy-unlayered-css')) return;
        var converted = unwrapLegacyCss(rawCss);
        var styleEl = document.createElement('style');
        styleEl.id = 'sami-legacy-unlayered-css';
        styleEl.textContent = converted;
        var head = document.head || docEl;
        var compatLink = document.querySelector('link[href*="sami-visual-compat.css"]');
        if (compatLink && compatLink.parentNode === head) {
          head.insertBefore(styleEl, compatLink);
        } else {
          head.appendChild(styleEl);
        }
      };

      try {
        if (typeof window.fetch === 'function') {
          window.fetch('/assets/index-D5y8_Xmj.css')
            .then(function(r) { return r.ok ? r.text() : ''; })
            .then(injectUnlayered)
            ['catch'](function() {});
        } else {
          var xhr = new XMLHttpRequest();
          xhr.open('GET', '/assets/index-D5y8_Xmj.css', true);
          xhr.onreadystatechange = function() {
            if (xhr.readyState === 4 && (xhr.status === 200 || xhr.status === 0)) {
              injectUnlayered(xhr.responseText);
            }
          };
          xhr.send();
        }
      } catch (e) {}
    }

    // 7. PWA Service Worker & Browser Install Prompt (for Note 4 / Mobile Chrome / iOS Safari)
    var isNativeApk = Boolean(nativeCaps) ||
      window.location.hostname === 'appassets.androidplatform.net' ||
      window.location.protocol === 'file:';
    var deferredInstallPrompt = null;
    var isStandaloneMode = false;
    try {
      isStandaloneMode = Boolean(
        window.navigator.standalone === true ||
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      );
    } catch (e) {}

    window.SalimPwaInstall = {
      isNativeApk: function() { return isNativeApk; },
      isInstalled: function() { return isNativeApk || isStandaloneMode; },
      canPrompt: function() { return Boolean(deferredInstallPrompt); },
      isIOS: function() { return /iPad|iPhone|iPod/i.test(ua) && !window.MSStream; },
      promptInstall: function() {
        if (!deferredInstallPrompt) return Promise.resolve(false);
        return deferredInstallPrompt.prompt().then(function() {
          return deferredInstallPrompt.userChoice;
        }).then(function(choice) {
          var accepted = Boolean(choice && choice.outcome === 'accepted');
          if (accepted) {
            isStandaloneMode = true;
            deferredInstallPrompt = null;
            var banner = document.getElementById('salim-pwa-install-banner');
            if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
          }
          return accepted;
        })['catch'](function() { return false; });
      }
    };

    if (isNote4Device && !isNativeApk && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      window.addEventListener('load', function() {
        try {
          navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' })['catch'](function() {});
        } catch (e) {}
      });

      window.addEventListener('beforeinstallprompt', function(ev) {
        try {
          ev.preventDefault();
          deferredInstallPrompt = ev;
          if (!isStandaloneMode && sessionStorage.getItem('salim_pwa_prompt_dismissed') !== '1') {
            showPwaInstallBanner();
          }
          renderLiteAndInstallCardInSettings();
        } catch (e) {}
      });

      window.addEventListener('appinstalled', function() {
        isStandaloneMode = true;
        deferredInstallPrompt = null;
        var banner = document.getElementById('salim-pwa-install-banner');
        if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
        renderLiteAndInstallCardInSettings();
      });
    }

    function showPwaInstallBanner() {
      if (isNativeApk || isStandaloneMode || !document.body) return;
      if (document.getElementById('salim-pwa-install-banner')) return;
      if (!deferredInstallPrompt) return;

      var bar = document.createElement('div');
      bar.id = 'salim-pwa-install-banner';
      bar.dir = 'rtl';
      bar.className = 'salim-pwa-install-banner';

      var txt = document.createElement('div');
      txt.className = 'salim-pwa-install-text';
      txt.textContent = 'تثبيت تطبيق Salim على الهاتف لفتح أسرع بدون المتصفح';

      var actions = document.createElement('div');
      actions.className = 'salim-pwa-install-actions';

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'salim-pwa-install-btn';
      btn.textContent = 'تثبيت الآن';
      btn.onclick = function() {
        window.SalimPwaInstall.promptInstall();
      };

      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'salim-pwa-install-close';
      closeBtn.textContent = '✕';
      closeBtn.onclick = function() {
        try { sessionStorage.setItem('salim_pwa_prompt_dismissed', '1'); } catch (e) {}
        if (bar.parentNode) bar.parentNode.removeChild(bar);
      };

      actions.appendChild(btn);
      actions.appendChild(closeBtn);
      bar.appendChild(txt);
      bar.appendChild(actions);
      document.body.appendChild(bar);
    }

    // 8. Note-4-Only Compatibility & Install Card inside Settings Screen
    function renderLiteAndInstallCardInSettings() {
      if (!isNote4Device) return;
      try {
        var settingsRoot = document.querySelector('.sset-screen');
        if (!settingsRoot) return;
        var existing = document.getElementById('salim-compat-settings-card');
        if (existing) return;

        var card = document.createElement('div');
        card.id = 'salim-compat-settings-card';
        card.className = 'sset-section-wrap salim-compat-settings-wrap';

        var label = document.createElement('h3');
        label.className = 'sset-section-label';
        label.textContent = 'توافق سامسونج نوت 4 والتثبيت';
        card.appendChild(label);

        var box = document.createElement('div');
        box.className = 'sset-card salim-compat-box';

        var row = document.createElement('div');
        row.className = 'salim-compat-row';

        var info = document.createElement('div');
        info.className = 'salim-compat-info';

        var title = document.createElement('h4');
        title.className = 'sset-action-title';
        title.textContent = 'الوضع الخفيف (بدون رسومات ثقيلة)';

        var desc = document.createElement('p');
        desc.className = 'sset-action-desc';
        desc.textContent = window.__samiLiteMode
          ? 'مفعّل حالياً: تم إيقاف الرسومات المتحركة لتشغيل سريع ومستقر على سامسونج نوت 4.'
          : 'أوقف المؤثرات والرسومات الثقيلة لتسريع التطبيق على سامسونج نوت 4.';

        info.appendChild(title);
        info.appendChild(desc);

        var toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'salim-compat-toggle-btn' + (window.__samiLiteMode ? ' is-on' : '');
        toggleBtn.textContent = window.__samiLiteMode ? 'مفعّل ✓ (إيقاف)' : 'تفعيل الوضع الخفيف';
        toggleBtn.onclick = function() {
          window.SalimLiteMode.toggle();
        };

        row.appendChild(info);
        row.appendChild(toggleBtn);
        box.appendChild(row);

        if (!isNativeApk && !isStandaloneMode) {
          var installRow = document.createElement('div');
          installRow.className = 'salim-compat-install-row';

          var installTitle = document.createElement('div');
          installTitle.className = 'sset-action-desc';
          installTitle.style.marginBottom = '8px';

          var installBtn = document.createElement('button');
          installBtn.type = 'button';
          installBtn.className = 'sset-save-btn';

          if (deferredInstallPrompt) {
            installTitle.textContent = 'يمكنك تثبيت التطبيق مباشرة على شاشة هاتفك ليعمل كتطبيق مستقل.';
            installBtn.textContent = 'تثبيت التطبيق على الهاتف';
            installBtn.onclick = function() {
              window.SalimPwaInstall.promptInstall();
            };
            installRow.appendChild(installTitle);
            installRow.appendChild(installBtn);
            box.appendChild(installRow);
          } else if (isAndroid) {
            installTitle.textContent = 'للتثبيت من المتصفح: افتح قائمة المتصفح (⋮) بالأعلى واختر «تثبيت التطبيق» أو «الإضافة إلى الشاشة الرئيسية».';
            installRow.appendChild(installTitle);
            box.appendChild(installRow);
          }
        }

        card.appendChild(box);
        settingsRoot.appendChild(card);
      } catch (e) {}
    }

    if (isNote4Device && typeof MutationObserver === 'function') {
      var compatTimer = 0;
      var observer = new MutationObserver(function() {
        if (compatTimer) return;
        compatTimer = setTimeout(function() {
          compatTimer = 0;
          renderLiteAndInstallCardInSettings();
        }, 120);
      });
      var startCompatObserver = function() {
        var root = document.getElementById('root') || document.body;
        if (root) {
          observer.observe(root, { childList: true, subtree: true });
          renderLiteAndInstallCardInSettings();
        }
      };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startCompatObserver);
      } else {
        startCompatObserver();
      }
    }

    // 9. Runtime FPS Measurement Utility (uses native requestAnimationFrame)
    window.__samiMeasureFps = function(durationMs, callback) {
      var ms = Number(durationMs) || 600;
      var startTs = 0;
      var frames = 0;
      var rafFn = window.requestAnimationFrame || window.webkitRequestAnimationFrame;
      if (typeof rafFn !== 'function') {
        if (typeof callback === 'function') callback({ fps: 0, frames: 0, supported: false });
        return;
      }
      function step(ts) {
        if (!startTs) startTs = ts;
        frames++;
        var elapsed = ts - startTs;
        if (elapsed < ms) {
          rafFn(step);
        } else {
          var fps = elapsed > 0 ? Math.round((frames * 1000) / elapsed) : 0;
          if (typeof callback === 'function') {
            callback({ fps: fps, frames: frames, elapsedMs: Math.round(elapsed), supported: true });
          }
        }
      }
      rafFn(step);
    };
  } catch (err) {}
})();
