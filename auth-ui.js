(function() {
  'use strict';

  var TV = window.TimmsVision = window.TimmsVision || {};

  var PENDING_SETUP_KEY = 'timms_vision_pending_setup_v1';
  var PENDING_JOIN_KEY = 'timms_vision_pending_join_v1';
  var PENDING_CODE_KEY = 'timms_vision_pending_code_v1';
  var PROFILE_COLORS = ['#38bdf8', '#f472b6', '#34d399', '#f59e0b', '#a78bfa', '#fb7185'];

  var currentUser = null;   // { id, name, email, role, color, status, hasPassword }
  var isLocalStatic = false;
  var authListeners = [];

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function copyToClipboard(text, okMsg, promptLabel) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function() {
        if (TV.showToast) TV.showToast(okMsg || 'Copied!');
      }).catch(function() {
        window.prompt(promptLabel || 'Copy this link:', text);
      });
    } else {
      window.prompt(promptLabel || 'Copy this link:', text);
    }
  }

  function notifyAuthChange(payload) {
    for (var i = 0; i < authListeners.length; i++) {
      try { authListeners[i](payload); } catch (e) {}
    }
  }

  // Capture ?setup=, ?join=, ?code= cleanly across any SW update reload and strip from URL bar
  var pendingSetupToken = '';
  var pendingJoinCode = '';
  var pendingBootstrapCode = '';
  try {
    var sp = new URLSearchParams(window.location.search);
    var st = sp.get('setup');
    var jt = sp.get('join');
    var ct = sp.get('code');
    var changed = false;
    if (st && st.trim()) {
      pendingSetupToken = st.trim();
      sessionStorage.setItem(PENDING_SETUP_KEY, pendingSetupToken);
      sp.delete('setup');
      changed = true;
    } else {
      pendingSetupToken = sessionStorage.getItem(PENDING_SETUP_KEY) || '';
    }
    if (jt && jt.trim()) {
      pendingJoinCode = jt.trim();
      sessionStorage.setItem(PENDING_JOIN_KEY, pendingJoinCode);
      sp.delete('join');
      changed = true;
    } else {
      pendingJoinCode = sessionStorage.getItem(PENDING_JOIN_KEY) || '';
    }
    if (ct && ct.trim()) {
      pendingBootstrapCode = ct.trim();
      sessionStorage.setItem(PENDING_CODE_KEY, pendingBootstrapCode);
      sp.delete('code');
      changed = true;
    } else {
      pendingBootstrapCode = sessionStorage.getItem(PENDING_CODE_KEY) || '';
    }
    if (changed) {
      var qs = sp.toString();
      var clean = window.location.pathname + (qs ? '?' + qs : '') + (window.location.hash || '');
      window.history.replaceState({}, document.title, clean);
    }
  } catch (e) {}

  function clearPendingTokens() {
    pendingSetupToken = '';
    pendingJoinCode = '';
    pendingBootstrapCode = '';
    try {
      sessionStorage.removeItem(PENDING_SETUP_KEY);
      sessionStorage.removeItem(PENDING_JOIN_KEY);
      sessionStorage.removeItem(PENDING_CODE_KEY);
    } catch (e) {}
  }

  function apiFetch(path, opts) {
    opts = opts || {};
    var method = opts.method || (opts.body ? 'POST' : 'GET');
    var headers = {};
    if (opts.body) headers['Content-Type'] = 'application/json';
    return fetch(path, {
      method: method,
      credentials: 'same-origin',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function(r) {
      return r.json().catch(function() { return null; }).then(function(data) {
        return { ok: r.ok, status: r.status, data: data };
      });
    });
  }

  function hideAuthModal() {
    var ov = document.getElementById('auth-overlay');
    if (ov) ov.classList.remove('show');
  }

  function completeLoginState(data) {
    currentUser = data.user || null;
    clearPendingTokens();
    hideAuthModal();
    notifyAuthChange({ authenticated: true, user: currentUser, data: data });
    if (TV.showToast && currentUser) {
      TV.showToast('Signed in as ' + currentUser.name);
    }
  }

  // ---- Auth Modal (Sign In / Create Account / Set-Reset Password / Admin Bootstrap) ----
  function showAuthScreen(opts) {
    opts = opts || {};
    var ov = document.getElementById('auth-overlay');
    if (!ov) return;
    var mode = opts.mode || (pendingSetupToken ? 'setup' : pendingJoinCode ? 'signup' : 'login');
    var setupInfo = opts.setupInfo || null;
    var infoBanner = opts.info || '';

    function render() {
      var alreadyInstalled = TV.Install && TV.Install.isInstalled && TV.Install.isInstalled();
      var installBtnHtml = !alreadyInstalled
        ? '<div class="mini-row" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--panel-border);"><button class="mini-btn" id="auth-install-btn" type="button">📲 Download Timms Vision App</button></div>'
        : '';

      if (mode === 'setup' && pendingSetupToken) {
        var isReset = setupInfo && setupInfo.purpose === 'reset';
        var title = isReset ? 'Reset Your Password' : 'Finish Account Setup';
        var greeting = setupInfo && setupInfo.name
          ? ('Hi <strong>' + escHtml(setupInfo.name) + '</strong>! ' + (isReset ? 'Choose a new password to sign back in.' : 'Confirm your email and pick a password to claim your private Timms Vision profile.'))
          : 'Enter your email and choose a password (8+ characters) to activate your private account.';

        ov.innerHTML =
          '<div class="modal-card auth-card">' +
            '<div class="modal-head">' +
              '<h3>🔑 ' + title + '</h3>' +
            '</div>' +
            '<div style="font-size:12px;color:var(--muted);line-height:1.45;margin-bottom:10px;">' + greeting + '</div>' +
            '<form id="auth-setup-form">' +
              '<div class="door-cfg-row"><label>Email Address</label>' +
                '<input type="email" class="text-input" id="as-email" value="' + escHtml((setupInfo && setupInfo.email) || '') + '" placeholder="you@example.com" required autocomplete="email" />' +
              '</div>' +
              '<div class="door-cfg-row"><label>New Password (8+ characters)</label>' +
                '<input type="password" class="text-input" id="as-pass" placeholder="Create a strong password" required minlength="8" autocomplete="new-password" />' +
              '</div>' +
              '<div class="door-cfg-row"><label>Confirm Password</label>' +
                '<input type="password" class="text-input" id="as-pass2" placeholder="Re-enter password" required minlength="8" autocomplete="new-password" />' +
              '</div>' +
              '<div id="auth-err" class="warn-pill severe" style="display:none;margin:8px 0;"></div>' +
              '<div class="mini-row" style="margin-top:10px;">' +
                '<button class="mini-btn primary" type="submit" id="as-submit" style="padding:9px 12px;font-size:12.5px;">' + (isReset ? 'Save New Password & Sign In' : 'Activate Account & Sign In') + '</button>' +
              '</div>' +
            '</form>' +
            '<div style="text-align:center;margin-top:10px;">' +
              '<button class="link-btn" id="as-back-login" type="button">Already have a password? Sign In</button>' +
            '</div>' +
            installBtnHtml +
          '</div>';

        ov.classList.add('show');
        document.getElementById('as-back-login').onclick = function() {
          pendingSetupToken = '';
          try { sessionStorage.removeItem(PENDING_SETUP_KEY); } catch (e) {}
          mode = 'login';
          render();
        };
        document.getElementById('auth-setup-form').onsubmit = function(e) {
          e.preventDefault();
          var errEl = document.getElementById('auth-err');
          var email = document.getElementById('as-email').value.trim();
          var p1 = document.getElementById('as-pass').value;
          var p2 = document.getElementById('as-pass2').value;
          if (p1.length < 8) { errEl.textContent = 'Password must be at least 8 characters.'; errEl.style.display = 'block'; return; }
          if (p1 !== p2) { errEl.textContent = 'Passwords do not match.'; errEl.style.display = 'block'; return; }
          var btn = document.getElementById('as-submit');
          btn.disabled = true; btn.textContent = 'Saving...'; errEl.style.display = 'none';
          apiFetch('/api/auth/claim-setup', {
            body: { token: pendingSetupToken, email: email, password: p1 }
          }).then(function(res) {
            if (!res.ok || !res.data || !res.data.ok) {
              throw new Error((res.data && res.data.error) || 'Could not activate account.');
            }
            completeLoginState(res.data);
          }).catch(function(err) {
            errEl.textContent = err.message || 'Setup failed.';
            errEl.style.display = 'block';
            btn.disabled = false; btn.textContent = isReset ? 'Save New Password & Sign In' : 'Activate Account & Sign In';
          });
        };
        wireInstallBtn();
        return;
      }

      if (mode === 'bootstrap' && pendingBootstrapCode) {
        ov.innerHTML =
          '<div class="modal-card auth-card">' +
            '<div class="modal-head">' +
              '<h3>👑 Claim Admin Account</h3>' +
            '</div>' +
            '<div style="font-size:12px;color:var(--muted);line-height:1.45;margin-bottom:10px;">' +
              'Set your admin email and password for <strong>Montgomery</strong>. After this one-time setup, sign in normally with your email and password.' +
            '</div>' +
            '<form id="auth-boot-form">' +
              '<div class="door-cfg-row"><label>Admin Email</label>' +
                '<input type="email" class="text-input" id="ab-email" value="' + escHtml((setupInfo && setupInfo.email) || 'montgomery.r.timms@gmail.com') + '" required autocomplete="email" />' +
              '</div>' +
              '<div class="door-cfg-row"><label>Choose Admin Password (8+ chars)</label>' +
                '<input type="password" class="text-input" id="ab-pass" required minlength="8" autocomplete="new-password" />' +
              '</div>' +
              '<div class="door-cfg-row"><label>Confirm Password</label>' +
                '<input type="password" class="text-input" id="ab-pass2" required minlength="8" autocomplete="new-password" />' +
              '</div>' +
              '<div id="auth-err" class="warn-pill severe" style="display:none;margin:8px 0;"></div>' +
              '<div class="mini-row" style="margin-top:10px;">' +
                '<button class="mini-btn primary" type="submit" id="ab-submit" style="padding:9px 12px;">Claim Admin Account &amp; Sign In</button>' +
              '</div>' +
            '</form>' +
            installBtnHtml +
          '</div>';
        ov.classList.add('show');
        document.getElementById('auth-boot-form').onsubmit = function(e) {
          e.preventDefault();
          var errEl = document.getElementById('auth-err');
          var email = document.getElementById('ab-email').value.trim();
          var p1 = document.getElementById('ab-pass').value;
          var p2 = document.getElementById('ab-pass2').value;
          if (p1.length < 8) { errEl.textContent = 'Password must be at least 8 characters.'; errEl.style.display = 'block'; return; }
          if (p1 !== p2) { errEl.textContent = 'Passwords do not match.'; errEl.style.display = 'block'; return; }
          var btn = document.getElementById('ab-submit');
          btn.disabled = true; btn.textContent = 'Activating...'; errEl.style.display = 'none';
          apiFetch('/api/auth/bootstrap-admin', {
            body: { passcode: pendingBootstrapCode, email: email, password: p1 }
          }).then(function(res) {
            if (!res.ok || !res.data || !res.data.ok) {
              throw new Error((res.data && res.data.error) || 'Could not claim admin account.');
            }
            completeLoginState(res.data);
          }).catch(function(err) {
            errEl.textContent = err.message || 'Bootstrap failed.';
            errEl.style.display = 'block';
            btn.disabled = false; btn.textContent = 'Claim Admin Account & Sign In';
          });
        };
        wireInstallBtn();
        return;
      }

      // Standard Sign In / Create Account tabs
      var tabHtml =
        '<div class="auth-tabs">' +
          '<button type="button" class="auth-tab' + (mode === 'login' ? ' active' : '') + '" data-am="login">Sign In</button>' +
          '<button type="button" class="auth-tab' + (mode === 'signup' ? ' active' : '') + '" data-am="signup">Create Account</button>' +
        '</div>';

      var bannerHtml = infoBanner
        ? '<div class="inst-tip" style="margin-bottom:9px;">' + escHtml(infoBanner) + '</div>'
        : '';

      var bodyHtml = '';
      if (mode === 'login') {
        bodyHtml =
          '<form id="auth-login-form">' +
            '<div class="door-cfg-row"><label>Email Address</label>' +
              '<input type="email" class="text-input" id="al-email" placeholder="you@example.com" required autocomplete="email" />' +
            '</div>' +
            '<div class="door-cfg-row"><label>Password</label>' +
              '<input type="password" class="text-input" id="al-pass" placeholder="Your password" required autocomplete="current-password" />' +
            '</div>' +
            '<div id="auth-err" class="warn-pill severe" style="display:none;margin:8px 0;"></div>' +
            '<div class="mini-row" style="margin-top:10px;">' +
              '<button class="mini-btn primary" type="submit" id="al-submit" style="padding:9px 12px;font-size:12.5px;">Sign In</button>' +
            '</div>' +
            '<div style="font-size:11px;color:var(--muted);text-align:center;margin-top:9px;line-height:1.4;">' +
              'Forgot your password? Ask Montgomery for a one-time reset link.' +
            '</div>' +
          '</form>';
      } else {
        bodyHtml =
          '<form id="auth-signup-form">' +
            '<div class="door-cfg-row"><label>Your Name</label>' +
              '<input type="text" class="text-input" id="su-name" placeholder="e.g. Sarah, Ryan..." required autocomplete="name" />' +
            '</div>' +
            '<div class="door-cfg-row"><label>Email Address</label>' +
              '<input type="email" class="text-input" id="su-email" placeholder="you@example.com" required autocomplete="email" />' +
            '</div>' +
            '<div class="door-cfg-row"><label>Password (8+ characters)</label>' +
              '<input type="password" class="text-input" id="su-pass" placeholder="Create a password" required minlength="8" autocomplete="new-password" />' +
            '</div>' +
            '<div class="mini-row" style="margin-top:4px;">' +
              '<div class="door-cfg-row" style="flex:1;margin:0;"><label>Invite Code</label>' +
                '<input type="text" class="text-input" id="su-invite" value="' + escHtml(pendingJoinCode) + '" placeholder="Required invite code" required />' +
              '</div>' +
              '<div class="door-cfg-row" style="width:92px;margin:0;"><label>ZIP (optional)</label>' +
                '<input type="text" class="text-input" id="su-zip" placeholder="43215" maxlength="5" inputmode="numeric" />' +
              '</div>' +
            '</div>' +
            '<div id="auth-err" class="warn-pill severe" style="display:none;margin:8px 0;"></div>' +
            '<div class="mini-row" style="margin-top:10px;">' +
              '<button class="mini-btn primary" type="submit" id="su-submit" style="padding:9px 12px;font-size:12.5px;">Create Private Account</button>' +
            '</div>' +
          '</form>';
      }

      ov.innerHTML =
        '<div class="modal-card auth-card">' +
          '<div class="modal-head" style="margin-bottom:8px;">' +
            '<div>' +
              '<h3 style="font-size:16px;">Timms Vision</h3>' +
              '<div style="font-size:11px;color:var(--muted);">3D Porch, Room &amp; Electrical Planner</div>' +
            '</div>' +
            (isLocalStatic ? '<button class="icon-btn" id="auth-local-skip" title="Continue Locally">✕</button>' : '') +
          '</div>' +
          tabHtml +
          bannerHtml +
          bodyHtml +
          installBtnHtml +
        '</div>';

      ov.classList.add('show');

      var skipBtn = document.getElementById('auth-local-skip');
      if (skipBtn) skipBtn.onclick = hideAuthModal;

      ov.querySelectorAll('.auth-tab').forEach(function(tb) {
        tb.onclick = function() {
          mode = tb.getAttribute('data-am');
          infoBanner = '';
          render();
        };
      });

      var loginForm = document.getElementById('auth-login-form');
      if (loginForm) {
        loginForm.onsubmit = function(e) {
          e.preventDefault();
          var errEl = document.getElementById('auth-err');
          var email = document.getElementById('al-email').value.trim();
          var pass = document.getElementById('al-pass').value;
          var btn = document.getElementById('al-submit');
          btn.disabled = true; btn.textContent = 'Signing in...'; errEl.style.display = 'none';
          apiFetch('/api/auth/login', { body: { email: email, password: pass } }).then(function(res) {
            if (!res.ok || !res.data || !res.data.ok) {
              throw new Error((res.data && res.data.error) || 'Sign in failed.');
            }
            completeLoginState(res.data);
          }).catch(function(err) {
            errEl.textContent = err.message || 'Invalid email or password.';
            errEl.style.display = 'block';
            btn.disabled = false; btn.textContent = 'Sign In';
          });
        };
      }

      var signupForm = document.getElementById('auth-signup-form');
      if (signupForm) {
        signupForm.onsubmit = function(e) {
          e.preventDefault();
          var errEl = document.getElementById('auth-err');
          var name = document.getElementById('su-name').value.trim();
          var email = document.getElementById('su-email').value.trim();
          var pass = document.getElementById('su-pass').value;
          var inviteCode = document.getElementById('su-invite').value.trim();
          var zipCode = (document.getElementById('su-zip').value || '').replace(/\D/g, '').slice(0, 5);
          if (pass.length < 8) { errEl.textContent = 'Password must be at least 8 characters.'; errEl.style.display = 'block'; return; }
          var btn = document.getElementById('su-submit');
          btn.disabled = true; btn.textContent = 'Creating account...'; errEl.style.display = 'none';
          apiFetch('/api/auth/signup', {
            body: { name: name, email: email, password: pass, inviteCode: inviteCode, zipCode: zipCode }
          }).then(function(res) {
            if (!res.ok || !res.data || !res.data.ok) {
              throw new Error((res.data && res.data.error) || 'Could not create account.');
            }
            completeLoginState(res.data);
          }).catch(function(err) {
            errEl.textContent = err.message || 'Sign up failed.';
            errEl.style.display = 'block';
            btn.disabled = false; btn.textContent = 'Create Private Account';
          });
        };
      }

      wireInstallBtn();
    }

    function wireInstallBtn() {
      var ib = document.getElementById('auth-install-btn');
      if (ib && TV.Install && TV.Install.promptOrGuide) {
        ib.onclick = function() { TV.Install.promptOrGuide(); };
      }
    }

    render();
  }

  // ---- Account & Admin Manager Modal (#profile-modal) ----
  function openAccountModal() {
    var modal = document.getElementById('profile-modal');
    if (!modal) return;

    if (!currentUser && !isLocalStatic) {
      showAuthScreen({ mode: 'login' });
      return;
    }

    var activeProf = TV.Projects && TV.Projects.getActiveProfile ? TV.Projects.getActiveProfile() : null;
    var zipVal = (activeProf && activeProf.zipCode) || '';
    var jurisVal = (activeProf && activeProf.jurisdiction) || '';
    var isInstalled = TV.Install && TV.Install.isInstalled && TV.Install.isInstalled();
    var isAdmin = (currentUser && currentUser.role === 'admin') || (isLocalStatic && Boolean(window.__TV_LOCAL_ADMIN_PREVIEW__));
    var activeAdminTab = 'users';

    function renderAccountUI(adminUsers, joinUrl, unreadFb) {
      var userName = (currentUser && currentUser.name) || (activeProf && activeProf.name) || 'My Space';
      var userEmail = (currentUser && currentUser.email) || (isLocalStatic ? 'Local preview mode' : '');
      var userColor = (activeProf && activeProf.color) || (currentUser && currentUser.color) || '#38bdf8';
      var fbUnread = typeof unreadFb === 'number'
        ? unreadFb
        : (TV.Feedback && TV.Feedback.getUnreadCount ? TV.Feedback.getUnreadCount() : 0);

      var adminSection = '';
      if (isAdmin) {
        var list = Array.isArray(adminUsers) ? adminUsers : [];
        var userRows = list.map(function(u) {
          var isOwner = u.id === 'montgomery';
          var isViewing = activeProf && activeProf.id === u.id;
          var stBadge = u.status === 'disabled'
            ? '<span class="acct-badge disabled">Disabled</span>'
            : (u.hasPassword ? '<span class="acct-badge active">Active</span>' : '<span class="acct-badge pending">Pending Setup</span>');
          return (
            '<div class="proj-card' + (isViewing ? ' active' : '') + '" style="margin-bottom:6px;">' +
              '<div class="proj-card-head">' +
                '<div style="display:flex;align-items:center;gap:6px;min-width:0;">' +
                  '<span class="profile-dot" style="background:' + escHtml(u.color || '#38bdf8') + ';width:10px;height:10px;"></span>' +
                  '<span class="proj-card-title">' + escHtml(u.name) + (isOwner ? ' 👑' : '') + '</span>' +
                '</div>' +
                stBadge +
              '</div>' +
              '<div class="proj-card-meta">' +
                '<span>' + escHtml(u.email || 'No email set yet') + '</span>' +
                '<span>' + (u.role === 'admin' ? 'Admin' : 'Member') + '</span>' +
              '</div>' +
              '<div class="mini-row" style="margin-top:6px;flex-wrap:wrap;">' +
                (isViewing
                  ? '<button class="mini-btn" disabled>Viewing</button>'
                  : '<button class="mini-btn primary" data-aact="switch" data-uid="' + escHtml(u.id) + '">Open</button>') +
                '<button class="mini-btn" data-aact="reset" data-uid="' + escHtml(u.id) + '" data-uname="' + escHtml(u.name) + '">' + (u.hasPassword ? '🔑 Reset Link' : '🔑 Setup Link') + '</button>' +
                (!isOwner
                  ? '<button class="mini-btn" data-aact="toggle" data-uid="' + escHtml(u.id) + '" data-st="' + escHtml(u.status) + '">' + (u.status === 'disabled' ? 'Enable' : 'Disable') + '</button>'
                  : '') +
                (!isOwner
                  ? '<button class="mini-btn danger" data-aact="delete" data-uid="' + escHtml(u.id) + '" data-uname="' + escHtml(u.name) + '" style="flex:0 0 auto;">×</button>'
                  : '') +
              '</div>' +
            '</div>'
          );
        }).join('');

        adminSection =
          '<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--panel-border);">' +
            '<div class="auth-tabs" id="adm-section-tabs" style="margin-bottom:10px;">' +
              '<button type="button" class="auth-tab' + (activeAdminTab === 'users' ? ' active' : '') + '" data-admtab="users">👑 Users (' + list.length + ')</button>' +
              '<button type="button" class="auth-tab' + (activeAdminTab === 'feedback' ? ' active' : '') + '" data-admtab="feedback" style="display:inline-flex;align-items:center;justify-content:center;gap:5px;">' +
                '📬 Feedback Inbox' +
                '<span class="fb-unread-badge" id="adm-fb-tab-badge" style="' + (fbUnread > 0 ? 'display:inline-flex;' : 'display:none;') + '">' + fbUnread + '</span>' +
              '</button>' +
            '</div>' +
            '<div id="adm-pane-users" style="display:' + (activeAdminTab === 'users' ? 'block' : 'none') + ';">' +
              '<div class="mini-row" style="margin-bottom:8px;">' +
                '<button class="mini-btn primary" id="adm-copy-join">📨 Copy Reusable Join Link</button>' +
              '</div>' +
              '<div id="adm-last-link" style="display:none;margin-bottom:8px;" class="inst-tip"></div>' +
              '<div id="adm-users-list" style="max-height:220px;overflow-y:auto;">' + (userRows || '<div style="font-size:11px;color:var(--muted);">Loading users...</div>') + '</div>' +
              '<div class="section-title" style="margin-top:10px;">+ Add Person (Generates One-Time Setup Link)</div>' +
              '<div class="mini-row">' +
                '<input type="text" class="text-input" id="adm-new-name" placeholder="Name (e.g. Ryan)..." />' +
                '<input type="color" id="adm-new-color" value="' + PROFILE_COLORS[list.length % PROFILE_COLORS.length] + '" style="width:34px;height:30px;border:1px solid var(--btn-border);border-radius:5px;background:none;cursor:pointer;" />' +
              '</div>' +
              '<div class="mini-row" style="margin-top:5px;">' +
                '<input type="email" class="text-input" id="adm-new-email" placeholder="Optional email (they can enter it themselves)" />' +
                '<button class="mini-btn primary" id="adm-add-btn" style="flex:0 0 auto;">+ Add</button>' +
              '</div>' +
            '</div>' +
            '<div id="adm-pane-feedback" style="display:' + (activeAdminTab === 'feedback' ? 'block' : 'none') + ';"></div>' +
          '</div>';
      }

      modal.innerHTML =
        '<div class="modal-card">' +
          '<div class="modal-head">' +
            '<h3>' + (isAdmin ? '👑 Account &amp; Admin' : 'My Account') + '</h3>' +
            '<button class="icon-btn" id="acct-close">✕</button>' +
          '</div>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px;background:rgba(30,41,59,0.75);border:1px solid var(--panel-border);border-radius:8px;margin-bottom:10px;">' +
            '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
              '<span class="profile-dot" style="background:' + escHtml(userColor) + ';width:14px;height:14px;"></span>' +
              '<div style="min-width:0;">' +
                '<div style="font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml(userName) + (isAdmin ? ' 👑' : '') + '</div>' +
                '<div style="font-size:11px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml(userEmail) + '</div>' +
              '</div>' +
            '</div>' +
            (currentUser ? '<button class="mini-btn danger" id="btn-sign-out" style="flex:0 0 auto;">Sign Out</button>' : '') +
          '</div>' +
          '<div class="door-cfg-row" style="margin-bottom:8px;"><label>ZIP Code (for local electrical &amp; NEC codes)</label>' +
            '<div class="mini-row" style="margin-top:2px;">' +
              '<input type="text" class="text-input" id="prof-zip-inp" value="' + escHtml(zipVal) + '" placeholder="5-digit US ZIP (e.g. 43215)" maxlength="5" inputmode="numeric" />' +
              '<button class="mini-btn" id="btn-save-zip" style="flex:0 0 auto;">Save ZIP</button>' +
            '</div>' +
            (jurisVal ? '<div style="font-size:10px;color:var(--accent);margin-top:3px;">⚡ ' + escHtml(jurisVal) + '</div>' : '') +
          '</div>' +
          (currentUser
            ? '<details style="margin:8px 0;background:rgba(30,41,59,0.5);border:1px solid var(--panel-border);border-radius:7px;padding:7px 9px;">' +
                '<summary style="font-size:11.5px;font-weight:600;cursor:pointer;color:var(--text);">Change My Password</summary>' +
                '<div class="door-cfg-row" style="margin-top:7px;"><label>Current Password</label><input type="password" class="text-input" id="cp-cur" autocomplete="current-password" /></div>' +
                '<div class="door-cfg-row"><label>New Password (8+ chars)</label><input type="password" class="text-input" id="cp-new" autocomplete="new-password" /></div>' +
                '<div id="cp-msg" style="font-size:10.5px;margin:4px 0;"></div>' +
                '<div class="mini-row"><button class="mini-btn primary" id="btn-cp-save">Update Password</button></div>' +
              '</details>'
            : '') +
          '<div class="mini-row">' +
            '<button class="mini-btn" id="btn-acct-sync">↻ Sync Now</button>' +
            '<button class="mini-btn" id="btn-acct-feedback">💬 Send Feedback</button>' +
            (!isInstalled ? '<button class="mini-btn" id="btn-acct-install">📲 Download App</button>' : '') +
          '</div>' +
          adminSection +
        '</div>';

      modal.classList.add('show');
      document.getElementById('acct-close').onclick = function() { modal.classList.remove('show'); };

      var fbAcctBtn = document.getElementById('btn-acct-feedback');
      if (fbAcctBtn && TV.Feedback && TV.Feedback.openModal) {
        fbAcctBtn.onclick = function() {
          modal.classList.remove('show');
          TV.Feedback.openModal('suggestion');
        };
      }

      var zipBtn = document.getElementById('btn-save-zip');
      if (zipBtn) {
        zipBtn.onclick = function() {
          var z = (document.getElementById('prof-zip-inp').value || '').replace(/\D/g, '').slice(0, 5);
          if (TV.Projects && TV.Projects.setZipCode) TV.Projects.setZipCode(z);
          if (TV.Projects && TV.Projects.syncNow) TV.Projects.syncNow();
          if (TV.Electrical && TV.Electrical.syncProfileZipUI) TV.Electrical.syncProfileZipUI();
          if (TV.showToast) TV.showToast(z ? ('Saved ZIP ' + z) : 'Cleared ZIP code');
        };
      }

      var syncBtn = document.getElementById('btn-acct-sync');
      if (syncBtn && TV.Projects && TV.Projects.syncNow) {
        syncBtn.onclick = function() { TV.Projects.syncNow(); };
      }

      var instBtn = document.getElementById('btn-acct-install');
      if (instBtn && TV.Install && TV.Install.promptOrGuide) {
        instBtn.onclick = function() { modal.classList.remove('show'); TV.Install.promptOrGuide(); };
      }

      var outBtn = document.getElementById('btn-sign-out');
      if (outBtn) {
        outBtn.onclick = function() {
          apiFetch('/api/auth/logout', { method: 'POST' }).finally(function() {
            currentUser = null;
            modal.classList.remove('show');
            notifyAuthChange({ authenticated: false, user: null });
            showAuthScreen({ mode: 'login', info: 'You have been signed out.' });
          });
        };
      }

      var cpBtn = document.getElementById('btn-cp-save');
      if (cpBtn) {
        cpBtn.onclick = function() {
          var cur = document.getElementById('cp-cur').value;
          var nxt = document.getElementById('cp-new').value;
          var msg = document.getElementById('cp-msg');
          if (nxt.length < 8) { msg.style.color = '#fca5a5'; msg.textContent = 'New password must be 8+ characters.'; return; }
          cpBtn.disabled = true;
          apiFetch('/api/auth/change-password', { body: { currentPassword: cur, newPassword: nxt } }).then(function(res) {
            if (!res.ok || !res.data || !res.data.ok) throw new Error((res.data && res.data.error) || 'Failed');
            msg.style.color = '#86efac'; msg.textContent = '✓ Password updated!';
            document.getElementById('cp-cur').value = '';
            document.getElementById('cp-new').value = '';
          }).catch(function(err) {
            msg.style.color = '#fca5a5'; msg.textContent = err.message;
          }).finally(function() { cpBtn.disabled = false; });
        };
      }

      if (isAdmin) {
        var admTabs = document.getElementById('adm-section-tabs');
        var paneUsers = document.getElementById('adm-pane-users');
        var paneFb = document.getElementById('adm-pane-feedback');
        if (admTabs) {
          admTabs.onclick = function(e) {
            var b = e.target.closest('button[data-admtab]');
            if (!b) return;
            activeAdminTab = b.getAttribute('data-admtab');
            admTabs.querySelectorAll('.auth-tab').forEach(function(t) {
              t.classList.toggle('active', t === b);
            });
            if (paneUsers) paneUsers.style.display = activeAdminTab === 'users' ? 'block' : 'none';
            if (paneFb) paneFb.style.display = activeAdminTab === 'feedback' ? 'block' : 'none';
            if (activeAdminTab === 'feedback' && paneFb && TV.Feedback && TV.Feedback.renderAdminInbox) {
              TV.Feedback.renderAdminInbox(paneFb);
            }
          };
        }
        if (activeAdminTab === 'feedback' && paneFb && TV.Feedback && TV.Feedback.renderAdminInbox) {
          TV.Feedback.renderAdminInbox(paneFb);
        }

        var lastLinkEl = document.getElementById('adm-last-link');
        function showGeneratedLink(label, url) {
          copyToClipboard(url, 'Copied ' + label + '!', label + ':');
          if (lastLinkEl) {
            lastLinkEl.style.display = 'block';
            lastLinkEl.innerHTML = '<strong>' + escHtml(label) + ':</strong><br /><span style="word-break:break-all;user-select:all;">' + escHtml(url) + '</span>';
          }
        }

        var joinBtn = document.getElementById('adm-copy-join');
        if (joinBtn) {
          joinBtn.onclick = function() {
            if (joinUrl) showGeneratedLink('Reusable Join Link', joinUrl);
          };
        }

        var addBtn = document.getElementById('adm-add-btn');
        if (addBtn) {
          addBtn.onclick = function() {
            var nm = document.getElementById('adm-new-name').value.trim();
            var em = document.getElementById('adm-new-email').value.trim();
            var col = document.getElementById('adm-new-color').value || '#34d399';
            if (!nm) { if (TV.showToast) TV.showToast('Enter a name first.'); return; }
            addBtn.disabled = true;
            apiFetch('/api/admin/users', { body: { action: 'create', name: nm, email: em, color: col } }).then(function(res) {
              if (!res.ok || !res.data || !res.data.ok) throw new Error((res.data && res.data.error) || 'Could not add user');
              renderAccountUI(res.data.users, joinUrl);
              showGeneratedLink('One-time Setup Link for ' + nm, res.data.setupUrl);
            }).catch(function(err) {
              if (TV.showToast) TV.showToast(err.message);
              addBtn.disabled = false;
            });
          };
        }

        var uList = document.getElementById('adm-users-list');
        if (uList) {
          uList.onclick = function(e) {
            var btn = e.target.closest('button[data-aact]');
            if (!btn) return;
            var act = btn.getAttribute('data-aact');
            var uid = btn.getAttribute('data-uid');
            var uname = btn.getAttribute('data-uname');
            if (act === 'switch') {
              modal.classList.remove('show');
              if (TV.Projects && TV.Projects.switchProfile) TV.Projects.switchProfile(uid);
            } else if (act === 'reset') {
              apiFetch('/api/admin/users', { body: { action: 'reset_link', userId: uid } }).then(function(res) {
                if (!res.ok || !res.data || !res.data.ok) throw new Error((res.data && res.data.error) || 'Failed');
                var lbl = (res.data.purpose === 'reset' ? 'One-time Reset Link for ' : 'One-time Setup Link for ') + uname;
                showGeneratedLink(lbl, res.data.setupUrl);
              }).catch(function(err) { if (TV.showToast) TV.showToast(err.message); });
            } else if (act === 'toggle') {
              var curSt = btn.getAttribute('data-st');
              var nextSt = curSt === 'disabled' ? 'active' : 'disabled';
              apiFetch('/api/admin/users', { body: { action: 'set_status', userId: uid, status: nextSt } }).then(function(res) {
                if (!res.ok || !res.data || !res.data.ok) throw new Error((res.data && res.data.error) || 'Failed');
                renderAccountUI(res.data.users, joinUrl);
                if (TV.showToast) TV.showToast(nextSt === 'disabled' ? 'Account disabled & sessions revoked' : 'Account re-enabled');
              }).catch(function(err) { if (TV.showToast) TV.showToast(err.message); });
            } else if (act === 'delete') {
              if (!window.confirm('Permanently delete "' + uname + '" and all their projects?')) return;
              apiFetch('/api/admin/users', { body: { action: 'delete', userId: uid } }).then(function(res) {
                if (!res.ok || !res.data || !res.data.ok) throw new Error((res.data && res.data.error) || 'Failed');
                renderAccountUI(res.data.users, joinUrl);
                if (TV.showToast) TV.showToast('Deleted ' + uname);
              }).catch(function(err) { if (TV.showToast) TV.showToast(err.message); });
            }
          };
        }
      }
    }

    if (isAdmin) {
      renderAccountUI(null, '');
      apiFetch('/api/admin/users', { method: 'GET' }).then(function(res) {
        if (res.ok && res.data && res.data.ok) {
          if (TV.Feedback && TV.Feedback.setUnreadCount && typeof res.data.unreadFeedbackCount === 'number') {
            TV.Feedback.setUnreadCount(res.data.unreadFeedbackCount);
          }
          renderAccountUI(res.data.users, res.data.joinUrl, res.data.unreadFeedbackCount);
        }
      }).catch(function() {});
    } else {
      renderAccountUI(null, '');
    }
  }

  // ---- Boot Auth Flow ----
  function bootAuth() {
    // 0. Public Read-Only Share Link (?share=<token>) bypasses login overlay completely
    if (TV.Share && TV.Share.isShareUrl && TV.Share.isShareUrl()) {
      TV.Share.bootGuest();
      return;
    }

    // 1. One-time Setup / Password Reset link takes immediate priority
    if (pendingSetupToken) {
      apiFetch('/api/auth/claim-setup', { body: { mode: 'inspect', token: pendingSetupToken } }).then(function(res) {
        if (res.ok && res.data && res.data.ok) {
          showAuthScreen({ mode: 'setup', setupInfo: res.data });
        } else if (res.status === 404 || res.status === 501) {
          isLocalStatic = true;
        } else {
          pendingSetupToken = '';
          try { sessionStorage.removeItem(PENDING_SETUP_KEY); } catch (e) {}
          showAuthScreen({ mode: 'login', info: (res.data && res.data.error) || 'That setup link expired or was already used.' });
        }
      }).catch(function() { isLocalStatic = true; });
      return;
    }

    // 2. Fallback Admin Bootstrap (?code=...) ONLY until Montgomery sets his email + password
    if (pendingBootstrapCode) {
      apiFetch('/api/auth/bootstrap-admin', { body: { mode: 'check', passcode: pendingBootstrapCode } }).then(function(res) {
        if (res.ok && res.data && res.data.canBootstrap) {
          showAuthScreen({ mode: 'bootstrap', setupInfo: res.data });
        } else if (res.status === 404 || res.status === 501) {
          isLocalStatic = true;
        } else {
          pendingBootstrapCode = '';
          try { sessionStorage.removeItem(PENDING_CODE_KEY); } catch (e) {}
          checkCurrentSession(res.data && res.data.alreadyClaimed ? 'Admin account already set up — sign in with your email & password.' : '');
        }
      }).catch(function() { isLocalStatic = true; });
      return;
    }

    // 3. Reusable ?join=<code> link opens Create Account tab pre-filled (unless already signed in)
    checkCurrentSession('');
  }

  function checkCurrentSession(infoNote) {
    apiFetch('/api/auth/me', { method: 'GET' }).then(function(res) {
      if (res.ok && res.data && res.data.ok && res.data.authenticated) {
        currentUser = res.data.user;
        hideAuthModal();
        notifyAuthChange({ authenticated: true, user: currentUser, data: res.data });
        return;
      }
      if (res.status === 404 || res.status === 501) {
        // Local static Python dev server without Worker backend
        isLocalStatic = true;
        notifyAuthChange({ authenticated: false, localStatic: true, user: null });
        return;
      }
      currentUser = null;
      notifyAuthChange({ authenticated: false, user: null });
      showAuthScreen({
        mode: pendingJoinCode ? 'signup' : 'login',
        info: infoNote || (pendingJoinCode ? 'Invite code pre-filled — create your private account below!' : '')
      });
    }).catch(function() {
      isLocalStatic = true;
      notifyAuthChange({ authenticated: false, localStatic: true, user: null });
    });
  }

  TV.Auth = {
    getUser: function() { return currentUser; },
    isAuthenticated: function() { return !!currentUser; },
    isAdmin: function() { return !!(currentUser && currentUser.role === 'admin'); },
    onAuthChange: function(fn) { if (typeof fn === 'function') authListeners.push(fn); },
    openAccountModal: openAccountModal,
    showAuthScreen: showAuthScreen,
    boot: bootAuth
  };
})();
