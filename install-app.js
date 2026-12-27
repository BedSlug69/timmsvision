(function() {
  'use strict';

  var TV = window.TimmsVision = window.TimmsVision || {};
  var AI_SETTINGS_KEY = 'timms_vision_ai_settings_v1';
  var PENDING_JOIN_KEY = 'timms_vision_pending_join_v1';

  var deferredPrompt = null;
  var installedFlag = false;

  function isStandalone() {
    if (installedFlag) return true;
    try {
      if (window.navigator && window.navigator.standalone === true) return true;
      if (window.matchMedia && (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches ||
        window.matchMedia('(display-mode: window-controls-overlay)').matches
      )) return true;
    } catch (e) {}
    return false;
  }

  function detectEnv() {
    var ua = navigator.userAgent || '';
    var platform = navigator.platform || '';
    var isIOS = /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var isAndroid = /Android/i.test(ua);
    var isMac = !isIOS && /Mac/i.test(platform || ua);
    var isWin = /Win/i.test(platform || ua);
    var isInApp = /FBAN|FBAV|Instagram|Line\/|MicroMessenger|Snapchat|Twitter|LinkedInApp|Musical_ly|BytedanceWebview|GSA\//i.test(ua);
    var isEdge = /EdgA|EdgiOS|Edg\//i.test(ua);
    var isChrome = !isEdge && /Chrome|CriOS/i.test(ua);
    var isFirefox = /Firefox|FxiOS/i.test(ua);
    var isSafari = !isChrome && !isEdge && !isFirefox && /Safari/i.test(ua);
    var isSamsung = /SamsungBrowser/i.test(ua);

    var os = isIOS ? 'ios' : isAndroid ? 'android' : isMac ? 'mac' : 'windows';
    return {
      os: os,
      isIOS: isIOS,
      isAndroid: isAndroid,
      isMac: isMac,
      isWin: isWin,
      isInApp: isInApp,
      isEdge: isEdge,
      isChrome: isChrome,
      isFirefox: isFirefox,
      isSafari: isSafari,
      isSamsung: isSamsung
    };
  }

  function getBestShareableAppUrl() {
    var base = window.location.origin + window.location.pathname;
    try {
      var s = JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || 'null');
      if (s && s.inviteToken) {
        return base + '?invite=' + encodeURIComponent(s.inviteToken);
      }
      var pj = sessionStorage.getItem(PENDING_JOIN_KEY);
      if (pj) {
        return base + '?join=' + encodeURIComponent(pj);
      }
    } catch (e) {}
    return base;
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function() {
        if (TV.showToast) TV.showToast(successMsg);
      }).catch(function() {
        window.prompt('Copy this link:', text);
      });
    } else {
      window.prompt('Copy this link:', text);
    }
  }

  function syncButtons() {
    var hidden = isStandalone();
    var topBtn = document.getElementById('install-app-btn');
    if (topBtn) {
      topBtn.style.display = hidden ? 'none' : 'inline-flex';
      if (!hidden) {
        topBtn.textContent = deferredPrompt ? '⬇ Install App' : '⬇ Download App';
      }
    }
    var modalNativeBtn = document.getElementById('inst-native-btn');
    if (modalNativeBtn) {
      modalNativeBtn.style.display = (!hidden && deferredPrompt) ? 'inline-flex' : 'none';
    }
  }

  window.addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();
    deferredPrompt = e;
    syncButtons();
  });

  window.addEventListener('appinstalled', function() {
    installedFlag = true;
    deferredPrompt = null;
    syncButtons();
    var modal = document.getElementById('install-modal');
    if (modal) modal.classList.remove('show');
    if (TV.showToast) TV.showToast('Timms Vision installed! Open it anytime from your Home Screen or Apps.');
  });

  function triggerNativePrompt() {
    if (!deferredPrompt) return Promise.resolve(false);
    var promptEvent = deferredPrompt;
    deferredPrompt = null;
    syncButtons();
    return promptEvent.prompt().then(function() {
      return promptEvent.userChoice;
    }).then(function(choice) {
      if (choice && choice.outcome === 'accepted') {
        installedFlag = true;
        syncButtons();
        return true;
      }
      return false;
    }).catch(function() {
      return false;
    });
  }

  function renderStepsForOS(os, env) {
    if (os === 'ios') {
      var browserNote = env.isIOS && !env.isSafari
        ? '<div class="inst-tip">On iPhone/iPad, tap <strong>Share (□↑)</strong> in the address bar (works in Safari &amp; Chrome) or open this link in <strong>Safari</strong>.</div>'
        : '';
      return browserNote +
        '<div class="inst-steps">' +
          '<div class="inst-step"><span class="inst-num">1</span><div>Tap the <strong>Share</strong> icon <strong>(□↑)</strong> at the bottom of Safari (or top-right in Chrome).</div></div>' +
          '<div class="inst-step"><span class="inst-num">2</span><div>Scroll down and tap <strong>Add to Home Screen</strong> <strong>(＋)</strong>.</div></div>' +
          '<div class="inst-step"><span class="inst-num">3</span><div>Tap <strong>Add</strong> in the top right — <strong>Timms Vision</strong> appears on your home screen like a real app!</div></div>' +
        '</div>';
    }
    if (os === 'android') {
      return (
        '<div class="inst-steps">' +
          '<div class="inst-step"><span class="inst-num">1</span><div>Tap the <strong>menu button (⋮)</strong> in the top-right corner of Chrome, Edge, or Samsung Internet.</div></div>' +
          '<div class="inst-step"><span class="inst-num">2</span><div>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</div></div>' +
          '<div class="inst-step"><span class="inst-num">3</span><div>Tap <strong>Install</strong> — Timms Vision installs right into your app drawer and home screen!</div></div>' +
        '</div>'
      );
    }
    if (os === 'mac') {
      return (
        '<div class="inst-steps">' +
          '<div class="inst-step"><span class="inst-num">1</span><div><strong>Safari:</strong> Click <strong>File → Add to Dock...</strong> (or Share icon <strong>□↑ → Add to Dock</strong>).</div></div>' +
          '<div class="inst-step"><span class="inst-num">2</span><div><strong>Chrome / Edge:</strong> Click the <strong>Install icon (⊕)</strong> on the right side of the address bar, or open <strong>⋮ → Cast, save, and share → Install Timms Vision</strong>.</div></div>' +
          '<div class="inst-step"><span class="inst-num">3</span><div>Click <strong>Add / Install</strong> — opens in its own standalone Mac app window!</div></div>' +
        '</div>'
      );
    }
    // Windows / Desktop Linux
    var ffNote = env.isFirefox
      ? '<div class="inst-tip">Firefox doesn\'t support 1-click desktop app installs. Copy the link below and open it in <strong>Chrome</strong> or <strong>Edge</strong> for a standalone desktop app — or press <strong>Ctrl+D</strong> to bookmark.</div>'
      : '';
    return ffNote +
      '<div class="inst-steps">' +
        '<div class="inst-step"><span class="inst-num">1</span><div><strong>Chrome / Edge:</strong> Click the <strong>Install icon (⊕ / screen with arrow)</strong> on the right edge of the address bar.</div></div>' +
        '<div class="inst-step"><span class="inst-num">2</span><div>Or open browser menu <strong>⋮ → Cast, save, and share → Install Timms Vision</strong> (Edge: <strong>⋯ → Apps → Install</strong>).</div></div>' +
        '<div class="inst-step"><span class="inst-num">3</span><div>Click <strong>Install</strong> — adds a desktop icon and Start Menu / Taskbar app shortcut!</div></div>' +
      '</div>';
  }

  function openInstallModal(forceTab) {
    var modal = document.getElementById('install-modal');
    if (!modal) return;
    var env = detectEnv();
    var activeOS = forceTab || env.os;

    var hasMemberLink = false;
    try {
      var s = JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || 'null');
      hasMemberLink = !!(s && s.inviteToken);
    } catch (e) {}

    function render() {
      var inAppWarn = env.isInApp
        ? '<div class="warn-pill" style="margin-bottom:9px;"><strong>In-App Browser Detected:</strong> Apps opened from Messages, Email, or Facebook block downloads. Tap <strong>Copy Link</strong> below and open in <strong>Safari</strong> or <strong>Chrome</strong>.</div>'
        : '';

      var nativeRow = deferredPrompt
        ? '<div class="mini-row" style="margin-bottom:10px;"><button class="mini-btn primary" id="inst-native-btn" style="padding:9px 12px;font-size:12.5px;">⬇ Install Timms Vision Now (1-Click)</button></div>'
        : '';

      var tabs = [
        { id: 'ios', label: 'iPhone / iPad' },
        { id: 'android', label: 'Android' },
        { id: 'windows', label: 'Windows' },
        { id: 'mac', label: 'Mac' }
      ].map(function(t) {
        return '<button class="cat-pill' + (activeOS === t.id ? ' active' : '') + '" data-inst-os="' + t.id + '">' + t.label + '</button>';
      }).join('');

      var copyLabel = hasMemberLink
        ? '🔗 Copy My Personal App Link (Keep My Profile)'
        : '📋 Copy App Link (Open in Safari / Chrome)';

      var iosSyncTip = (activeOS === 'ios' && hasMemberLink)
        ? '<div style="font-size:10.5px;color:var(--muted);margin-top:8px;line-height:1.35;">Tip for iPhone/iPad: If your new Home Screen icon asks to sign in, open your copied personal link once to reconnect your cloud profile.</div>'
        : '';

      modal.innerHTML =
        '<div class="modal-card">' +
          '<div class="modal-head">' +
            '<h3>📲 Download Timms Vision App</h3>' +
            '<button class="icon-btn" id="inst-close" title="Close">✕</button>' +
          '</div>' +
          '<div style="font-size:12px;color:var(--muted);line-height:1.4;margin-bottom:10px;">' +
            'Install Timms Vision directly onto your phone or computer — no app store needed, works full-screen with automatic updates.' +
          '</div>' +
          inAppWarn +
          nativeRow +
          '<div class="cat-pills" id="inst-os-tabs" style="margin:0 0 10px;">' + tabs + '</div>' +
          renderStepsForOS(activeOS, env) +
          '<div class="mini-row" style="margin-top:12px;">' +
            '<button class="mini-btn" id="inst-copy-link">' + copyLabel + '</button>' +
          '</div>' +
          iosSyncTip +
        '</div>';

      modal.classList.add('show');

      document.getElementById('inst-close').onclick = function() {
        modal.classList.remove('show');
      };
      var nBtn = document.getElementById('inst-native-btn');
      if (nBtn) {
        nBtn.onclick = function() {
          triggerNativePrompt().then(function(accepted) {
            if (accepted) modal.classList.remove('show');
          });
        };
      }
      var tabsEl = document.getElementById('inst-os-tabs');
      if (tabsEl) {
        tabsEl.onclick = function(e) {
          var b = e.target.closest('button[data-inst-os]');
          if (!b) return;
          activeOS = b.getAttribute('data-inst-os');
          render();
        };
      }
      var copyBtn = document.getElementById('inst-copy-link');
      if (copyBtn) {
        copyBtn.onclick = function() {
          copyText(getBestShareableAppUrl(), 'Copied app link!');
        };
      }
    }

    render();
  }

  function handleInstallClick() {
    if (isStandalone()) {
      if (TV.showToast) TV.showToast('Timms Vision is already installed as an app!');
      return;
    }
    if (deferredPrompt) {
      triggerNativePrompt().then(function(accepted) {
        if (!accepted) {
          // If dismissed or unavailable, show the cross-OS guide modal
          openInstallModal();
        }
      });
    } else {
      openInstallModal();
    }
  }

  // Wire button & modal backdrop
  var topBtn = document.getElementById('install-app-btn');
  if (topBtn) topBtn.addEventListener('click', handleInstallClick);

  var instModal = document.getElementById('install-modal');
  if (instModal) {
    instModal.addEventListener('click', function(e) {
      if (e.target === instModal) instModal.classList.remove('show');
    });
  }

  syncButtons();

  TV.Install = {
    isInstalled: isStandalone,
    hasNativePrompt: function() { return !!deferredPrompt; },
    promptOrGuide: handleInstallClick,
    openGuide: openInstallModal
  };
})();
