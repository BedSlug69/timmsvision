(function() {
  'use strict';

  // =========================================================================
  // Timms Vision v39 — Revocable Read-Only Shareable Contractor Links
  // - Owner Share Modal (GET / POST / DELETE /api/projects/:id/share)
  // - Public Read-Only Guest Mode (?share=<token> -> GET /api/share/:token)
  // - Scoped v38 KV Asset URL rewriting (/api/assets/<id> -> /api/share/<t>/assets/<id>)
  // =========================================================================

  var TV = window.TimmsVision;
  if (!TV) return;

  var ASSET_RE = /^\/api\/assets\/([a-f0-9]{16,64})$/i;
  var urlParams = new URLSearchParams(window.location.search || '');
  var urlShareToken = (urlParams.get('share') || '').trim();

  var readOnly = false;
  var shareMeta = {
    token: urlShareToken,
    ownerName: '',
    projectName: '',
    expiresAt: null,
    includeBudget: false,
    createdAt: ''
  };
  var lastGuardToast = 0;

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function isShareUrl() {
    return !!urlShareToken;
  }

  function isReadOnly() {
    return readOnly || !!urlShareToken;
  }

  function rewriteAssetUrl(src) {
    if (!urlShareToken || typeof src !== 'string') return src;
    var m = ASSET_RE.exec(src.trim());
    if (!m) return src;
    return '/api/share/' + encodeURIComponent(urlShareToken) + '/assets/' + m[1].toLowerCase();
  }

  function rewriteDeep(node, depth) {
    if (!urlShareToken || !node || (depth || 0) > 16) return node;
    var d = depth || 0;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) {
        if (typeof node[i] === 'string' && ASSET_RE.test(node[i])) node[i] = rewriteAssetUrl(node[i]);
        else if (node[i] && typeof node[i] === 'object') rewriteDeep(node[i], d + 1);
      }
      return node;
    }
    if (typeof node === 'object') {
      var keys = Object.keys(node);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        var v = node[key];
        if (typeof v === 'string' && ASSET_RE.test(v)) node[key] = rewriteAssetUrl(v);
        else if (v && typeof v === 'object') rewriteDeep(v, d + 1);
      }
    }
    return node;
  }

  function guardEdit(actionLabel) {
    if (!isReadOnly()) return false;
    var now = Date.now();
    if (now - lastGuardToast > 1400) {
      lastGuardToast = now;
      if (TV.showToast) {
        TV.showToast('👁️ Read-Only Contractor View — ' + (actionLabel ? (actionLabel + ' is disabled') : 'sign in to edit'));
      }
    }
    return true;
  }

  function exitToSignIn() {
    var cleanUrl = window.location.origin + window.location.pathname;
    window.location.href = cleanUrl;
  }

  function formatExpiryLabel(iso) {
    if (!iso) return 'Never expires';
    try {
      var d = new Date(iso);
      return 'Expires ' + d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch (e) {
      return 'Expires ' + String(iso).slice(0, 10);
    }
  }

  function showInvalidShareScreen(status, message) {
    var overlay = document.getElementById('auth-overlay');
    if (!overlay) return;
    var isExpired = status === 410;
    var title = isExpired ? 'Share Link Expired' : 'Link Expired or Revoked';
    var desc = message || (isExpired
      ? 'This contractor share link has expired. Ask the homeowner to generate a fresh link.'
      : 'This contractor share link is no longer active or has been revoked by the owner.');
    overlay.innerHTML =
      '<div class="modal-card" id="share-invalid-card" style="width:min(440px,94vw);text-align:center;padding:24px 22px;">' +
        '<div style="font-size:34px;margin-bottom:8px;">' + (isExpired ? '⏳' : '🚫') + '</div>' +
        '<h3 style="margin:0 0 8px;color:#f8fafc;font-size:18px;">' + escHtml(title) + '</h3>' +
        '<p style="margin:0 0 18px;font-size:12.5px;color:var(--muted);line-height:1.5;">' + escHtml(desc) + '</p>' +
        '<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">' +
          '<button class="mini-btn primary" id="share-invalid-signin" style="flex:0 0 auto;padding:8px 16px;font-size:12.5px;">Sign In to Timms Vision</button>' +
        '</div>' +
      '</div>';
    overlay.classList.add('show');
    var btn = document.getElementById('share-invalid-signin');
    if (btn) btn.onclick = exitToSignIn;
  }

  function mountReadOnlyBanner() {
    var existing = document.getElementById('share-banner');
    if (!existing) {
      existing = document.createElement('div');
      existing.id = 'share-banner';
      var app = document.getElementById('app') || document.body;
      app.appendChild(existing);
    }
    var expTxt = shareMeta.expiresAt ? (' • ' + formatExpiryLabel(shareMeta.expiresAt)) : '';
    var budgetBadge = shareMeta.includeBudget ? ' • Pricing Included' : '';
    existing.innerHTML =
      '<div class="sb-left">' +
        '<span class="sb-badge">👁️ Read-Only Contractor View</span>' +
        '<strong class="sb-title" title="' + escHtml(shareMeta.projectName) + '">' + escHtml(shareMeta.projectName || 'Shared Project') + '</strong>' +
        '<span class="sb-meta">' + escHtml((shareMeta.ownerName ? ('by ' + shareMeta.ownerName) : '') + expTxt + budgetBadge) + '</span>' +
      '</div>' +
      '<div class="sb-actions">' +
        '<button class="sb-btn" id="sb-blueprint" title="2D Architectural Blueprint &amp; Wall Elevations">📐<span class="sb-lbl"> Blueprint &amp; Elevations</span></button>' +
        '<button class="sb-btn" id="sb-takeoff" title="Material Takeoff &amp; Contractor Finish Schedule">📋<span class="sb-lbl"> Spec &amp; Takeoff</span></button>' +
        '<button class="sb-btn primary" id="sb-bid-packet" title="Export Multi-Page Contractor Bid Packet (PDF)">📑<span class="sb-lbl"> Bid Packet PDF</span></button>' +
        '<button class="sb-btn subtle" id="sb-signin" title="Sign in to your Timms Vision account">Sign In</button>' +
      '</div>';
    existing.style.display = 'flex';

    var bpBtn = document.getElementById('sb-blueprint');
    if (bpBtn) bpBtn.onclick = function() {
      if (TV.Blueprint && TV.Blueprint.openModal) TV.Blueprint.openModal('floorplan');
    };
    var tkBtn = document.getElementById('sb-takeoff');
    if (tkBtn) tkBtn.onclick = function() {
      if (TV.Takeoff && TV.Takeoff.openModal) TV.Takeoff.openModal();
    };
    var bidBtn = document.getElementById('sb-bid-packet');
    if (bidBtn) bidBtn.onclick = function() {
      if (TV.BidPacket && TV.BidPacket.openModal) TV.BidPacket.openModal();
    };
    var siBtn = document.getElementById('sb-signin');
    if (siBtn) siBtn.onclick = exitToSignIn;
  }

  function bootGuest() {
    if (!urlShareToken) return Promise.resolve(false);
    readOnly = true;
    document.body.classList.add('tv-share-readonly');

    var overlay = document.getElementById('auth-overlay');
    if (overlay) {
      overlay.innerHTML =
        '<div class="modal-card" style="width:min(360px,92vw);text-align:center;padding:22px;">' +
          '<div style="font-size:26px;margin-bottom:6px;">📐</div>' +
          '<div style="font-size:13.5px;font-weight:700;color:#f8fafc;margin-bottom:4px;">Loading Shared Project…</div>' +
          '<div style="font-size:11.5px;color:var(--muted);">Opening read-only contractor view</div>' +
        '</div>';
      overlay.classList.add('show');
    }

    return fetch('/api/share/' + encodeURIComponent(urlShareToken), {
      method: 'GET',
      cache: 'no-store'
    }).then(function(r) {
      return r.json().catch(function() { return null; }).then(function(data) {
        return { ok: r.ok, status: r.status, data: data };
      });
    }).then(function(res) {
      if (!res.ok || !res.data || !res.data.ok || !res.data.project) {
        showInvalidShareScreen(res.status, res.data && res.data.error);
        return false;
      }
      var d = res.data;
      shareMeta = {
        token: urlShareToken,
        ownerName: d.ownerName || 'Homeowner',
        projectName: (d.project && d.project.name) || 'Shared Project',
        expiresAt: (d.share && d.share.expiresAt) || null,
        includeBudget: !!(d.share && d.share.includeBudget),
        createdAt: (d.share && d.share.createdAt) || ''
      };

      // Rewrite all v38 /api/assets/<id> references inside the shared project to the scoped public proxy
      rewriteDeep(d.project, 0);
      if (Array.isArray(d.customItems)) rewriteDeep(d.customItems, 0);

      if (overlay) {
        overlay.classList.remove('show');
        overlay.innerHTML = '';
      }

      if (TV.Projects && TV.Projects.loadSharedProject) {
        TV.Projects.loadSharedProject(d);
      }
      if (TV.RenderHistory && TV.RenderHistory.setSharedRenders) {
        TV.RenderHistory.setSharedRenders(Array.isArray(d.renders) ? d.renders : [], urlShareToken);
      }
      if (TV.History && TV.History.syncUI) {
        TV.History.syncUI();
      }
      mountReadOnlyBanner();
      syncShareButtonVisibility();
      if (TV.showToast) TV.showToast('Opened read-only view: "' + shareMeta.projectName + '"');
      return true;
    }).catch(function() {
      showInvalidShareScreen(503, 'Could not reach server to load this shared project. Please check your connection and try again.');
      return false;
    });
  }

  // ---- Owner Share Modal (GET / POST / DELETE /api/projects/:id/share) ----
  function openShareModal(targetProjId) {
    if (isReadOnly()) return;
    var modal = document.getElementById('share-modal');
    if (!modal) return;
    var prof = TV.Projects && TV.Projects.getActiveProfile ? TV.Projects.getActiveProfile() : null;
    var activeProj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
    var proj = activeProj;
    if (targetProjId && prof && Array.isArray(prof.projects)) {
      for (var i = 0; i < prof.projects.length; i++) {
        if (prof.projects[i].id === targetProjId) { proj = prof.projects[i]; break; }
      }
    }
    if (!proj) return;
    if (proj.type !== 'custom') {
      if (TV.showToast) TV.showToast('Legacy My Porch Ref is locked — share My Porch 2.0 or any custom project instead.');
      return;
    }

    var profId = prof ? prof.id : '';
    var apiUrl = '/api/projects/' + encodeURIComponent(proj.id) + '/share' + (profId ? ('?profileId=' + encodeURIComponent(profId)) : '');
    var currentShare = null;
    var busy = true;
    var statusErr = '';
    var selExpires = '30d';
    var selBudget = false;

    function renderModal() {
      var active = currentShare && currentShare.token;
      var bodyHtml = '';
      if (busy) {
        bodyHtml = '<div style="padding:18px 8px;text-align:center;font-size:12px;color:var(--muted);">Checking share link status…</div>';
      } else {
        bodyHtml =
          '<div style="font-size:11.5px;color:var(--muted);line-height:1.45;margin-bottom:10px;">' +
            'Create a revocable, <strong style="color:var(--text);">read-only</strong> link for contractors, trades, or family. ' +
            'Guests can orbit 3D, toggle X-Ray / MEP / Framing, measure, inspect 2D Blueprints &amp; Wall Elevations, and export a Bid Packet PDF — with zero edit or AI spend access.' +
          '</div>' +
          (statusErr ? '<div style="padding:7px 9px;border-radius:7px;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.35);color:#fca5a5;font-size:11px;margin-bottom:9px;">' + escHtml(statusErr) + '</div>' : '') +
          '<div style="background:rgba(15,23,42,0.55);border:1px solid var(--panel-border);border-radius:8px;padding:10px;margin-bottom:10px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">' +
              '<span style="font-size:11.5px;font-weight:700;color:var(--text);">Link Expiration</span>' +
              '<select class="select-input" id="sh-exp-sel" style="width:140px;padding:4px 6px;font-size:11.5px;">' +
                '<option value="7d"' + (selExpires === '7d' ? ' selected' : '') + '>7 Days</option>' +
                '<option value="30d"' + (selExpires === '30d' ? ' selected' : '') + '>30 Days (Default)</option>' +
                '<option value="never"' + (selExpires === 'never' ? ' selected' : '') + '>Never</option>' +
              '</select>' +
            '</div>' +
            '<label class="toggle-row" style="font-size:11.5px;padding:2px 0 0;">' +
              '<input type="checkbox" id="sh-inc-budget"' + (selBudget ? ' checked' : '') + ' />' +
              '<span>Include Budget &amp; Pricing <span style="color:var(--muted);font-size:10.5px;">(OFF by default for clean contractor bids)</span></span>' +
            '</label>' +
          '</div>';

        if (active) {
          bodyHtml +=
            '<div style="background:rgba(16,185,129,0.09);border:1px solid rgba(16,185,129,0.32);border-radius:8px;padding:10px;margin-bottom:10px;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;margin-bottom:6px;flex-wrap:wrap;gap:4px;">' +
                '<strong style="color:#6ee7b7;">● Active Read-Only Share Link</strong>' +
                '<span style="color:var(--muted);">' + escHtml(formatExpiryLabel(currentShare.expiresAt)) + ' • ' + (currentShare.includeBudget ? 'Pricing ON' : 'Pricing Hidden') + '</span>' +
              '</div>' +
              '<input type="text" class="text-input" id="sh-url-inp" readonly value="' + escHtml(currentShare.shareUrl) + '" style="font-family:monospace;font-size:11px;margin-bottom:8px;background:rgba(15,23,42,0.85);" />' +
              '<div class="mini-row" style="flex-wrap:wrap;gap:6px;">' +
                '<button class="mini-btn primary" id="sh-copy-btn">📋 Copy Share Link</button>' +
                '<a class="mini-btn" id="sh-preview-btn" href="' + escHtml(currentShare.shareUrl) + '" target="_blank" rel="noopener" style="text-align:center;text-decoration:none;">↗ Preview</a>' +
                '<button class="mini-btn" id="sh-update-btn">💾 Save Options</button>' +
                '<button class="mini-btn danger" id="sh-revoke-btn">🚫 Revoke Link</button>' +
              '</div>' +
            '</div>';
        } else {
          bodyHtml +=
            '<button class="mini-btn primary" id="sh-create-btn" style="width:100%;padding:9px 12px;font-size:12.5px;">🔗 Generate Read-Only Contractor Link</button>';
        }
      }

      modal.innerHTML =
        '<div class="modal-card" style="width:min(500px,95vw);max-height:90vh;overflow:auto;">' +
          '<div class="modal-head">' +
            '<h3>🔗 Share "' + escHtml(proj.name) + '"</h3>' +
            '<button class="icon-btn" id="sh-close" title="Close">✕</button>' +
          '</div>' +
          bodyHtml +
        '</div>';
      modal.classList.add('show');

      var closeBtn = document.getElementById('sh-close');
      if (closeBtn) closeBtn.onclick = function() { modal.classList.remove('show'); };
      var expSel = document.getElementById('sh-exp-sel');
      if (expSel) expSel.onchange = function() { selExpires = this.value; };
      var budCb = document.getElementById('sh-inc-budget');
      if (budCb) budCb.onchange = function() { selBudget = this.checked; };

      var createBtn = document.getElementById('sh-create-btn');
      if (createBtn) createBtn.onclick = function() { saveShare(false); };
      var updBtn = document.getElementById('sh-update-btn');
      if (updBtn) updBtn.onclick = function() { saveShare(false); };
      var copyBtn = document.getElementById('sh-copy-btn');
      if (copyBtn) {
        copyBtn.onclick = function() {
          var inp = document.getElementById('sh-url-inp');
          var val = inp ? inp.value : (currentShare ? currentShare.shareUrl : '');
          if (!val) return;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(val).then(function() {
              if (TV.showToast) TV.showToast('Copied read-only contractor link!');
            }).catch(function() {
              if (inp) { inp.select(); document.execCommand('copy'); }
              if (TV.showToast) TV.showToast('Copied read-only contractor link!');
            });
          } else {
            if (inp) { inp.select(); document.execCommand('copy'); }
            if (TV.showToast) TV.showToast('Copied read-only contractor link!');
          }
        };
      }
      var revBtn = document.getElementById('sh-revoke-btn');
      if (revBtn) {
        revBtn.onclick = function() {
          busy = true; statusErr = ''; renderModal();
          fetch(apiUrl, { method: 'DELETE', credentials: 'same-origin' })
            .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { return { ok: r.ok, d: d }; }); })
            .then(function(res) {
              busy = false;
              if (res.ok && res.d && res.d.ok) {
                currentShare = null;
                if (TV.showToast) TV.showToast('Share link revoked immediately');
              } else {
                statusErr = (res.d && res.d.error) || 'Could not revoke share link.';
              }
              renderModal();
            }).catch(function() {
              busy = false;
              statusErr = 'Network error revoking share link.';
              renderModal();
            });
        };
      }
    }

    function saveShare(regenerate) {
      busy = true; statusErr = ''; renderModal();
      // Sync latest project state to KV before generating/updating share so guests see the current layout
      var syncP = (TV.Projects && TV.Projects.syncNow) ? TV.Projects.syncNow() : Promise.resolve();
      Promise.resolve(syncP).catch(function() {}).then(function() {
        return fetch(apiUrl, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ expiresIn: selExpires, includeBudget: selBudget, regenerate: !!regenerate })
        });
      }).then(function(r) {
        return r.json().catch(function() { return {}; }).then(function(d) { return { ok: r.ok, status: r.status, d: d }; });
      }).then(function(res) {
        busy = false;
        if (res.ok && res.d && res.d.ok && res.d.share) {
          currentShare = res.d.share;
          selExpires = currentShare.expiresIn || (currentShare.expiresAt ? '30d' : 'never');
          selBudget = !!currentShare.includeBudget;
          if (TV.showToast) TV.showToast('Read-only share link ready!');
        } else if (res.status === 401) {
          statusErr = 'Sign in to your cloud account to generate share links.';
        } else {
          statusErr = (res.d && res.d.error) || 'Could not create share link (requires Cloudflare Worker backend).';
        }
        renderModal();
      }).catch(function() {
        busy = false;
        statusErr = 'Network error creating share link.';
        renderModal();
      });
    }

    renderModal();
    fetch(apiUrl, { method: 'GET', credentials: 'same-origin' })
      .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { return { ok: r.ok, status: r.status, d: d }; }); })
      .then(function(res) {
        busy = false;
        if (res.ok && res.d && res.d.ok) {
          currentShare = res.d.share || null;
          if (currentShare) {
            selExpires = currentShare.expiresIn || (currentShare.expiresAt ? '30d' : 'never');
            selBudget = !!currentShare.includeBudget;
          }
        } else if (res.status === 401) {
          statusErr = 'Sign in to your cloud account to manage contractor share links.';
        }
        renderModal();
      }).catch(function() {
        busy = false;
        renderModal();
      });
  }

  function syncShareButtonVisibility() {
    var btn = document.getElementById('btn-share-proj');
    if (!btn) return;
    var isCustom = !!(TV.room && TV.room.isCustomRoom);
    btn.style.display = (isCustom && !isReadOnly()) ? '' : 'none';
  }

  function wireShareUI() {
    var btn = document.getElementById('btn-share-proj');
    if (btn && !btn._shWired) {
      btn._shWired = true;
      btn.addEventListener('click', function() { openShareModal(); });
    }
    var modal = document.getElementById('share-modal');
    if (modal && !modal._shWired) {
      modal._shWired = true;
      modal.addEventListener('click', function(e) {
        if (e.target === modal) modal.classList.remove('show');
      });
    }
    syncShareButtonVisibility();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireShareUI);
  else wireShareUI();

  if (TV.onRoomChange) {
    TV.onRoomChange(function() { setTimeout(syncShareButtonVisibility, 0); });
  }

  TV.Share = {
    isShareUrl: isShareUrl,
    isReadOnly: isReadOnly,
    getToken: function() { return urlShareToken; },
    includeBudget: function() { return !isReadOnly() || !!shareMeta.includeBudget; },
    getMeta: function() { return Object.assign({}, shareMeta); },
    rewriteAssetUrl: rewriteAssetUrl,
    rewriteDeep: rewriteDeep,
    guardEdit: guardEdit,
    bootGuest: bootGuest,
    openShareModal: openShareModal,
    exitToSignIn: exitToSignIn,
    syncButton: syncShareButtonVisibility
  };
})();
