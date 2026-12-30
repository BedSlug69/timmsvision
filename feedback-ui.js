(function() {
  'use strict';

  var TV = window.TimmsVision = window.TimmsVision || {};
  var LOCAL_FB_KEY = 'timms_vision_local_feedback_v1';
  var APP_VERSION = 'v36';
  var unreadCount = 0;

  var TYPE_META = {
    suggestion: { label: 'Suggestion', icon: '💡', color: '#38bdf8', bg: 'rgba(56,189,248,0.16)', border: 'rgba(56,189,248,0.45)' },
    bug:        { label: 'Bug / Problem', icon: '🐛', color: '#fca5a5', bg: 'rgba(239,68,68,0.16)', border: 'rgba(239,68,68,0.45)' },
    question:   { label: 'Question', icon: '❓', color: '#fde68a', bg: 'rgba(245,158,11,0.16)', border: 'rgba(245,158,11,0.45)' },
    praise:     { label: 'Love It', icon: '⭐', color: '#86efac', bg: 'rgba(34,197,94,0.16)', border: 'rgba(34,197,94,0.45)' }
  };

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatRelTime(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      var diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
      if (diffSec < 60) return 'Just now';
      if (diffSec < 3600) return Math.floor(diffSec / 60) + 'm ago';
      if (diffSec < 86400) return Math.floor(diffSec / 3600) + 'h ago';
      if (diffSec < 86400 * 7) return Math.floor(diffSec / 86400) + 'd ago';
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch (e) {
      return '';
    }
  }

  function getLocalFeedback() {
    try {
      var raw = localStorage.getItem(LOCAL_FB_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function setLocalFeedback(items) {
    try {
      localStorage.setItem(LOCAL_FB_KEY, JSON.stringify((items || []).slice(0, 100)));
    } catch (e) {}
  }

  function capturePageContext() {
    var proj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
    var activeTabEl = document.querySelector('#sidebar .tab.active');
    var tabName = activeTabEl ? (activeTabEl.getAttribute('data-tab') || activeTabEl.textContent.trim()) : '';
    var w = window.innerWidth || 0;
    var h = window.innerHeight || 0;
    return {
      projectName: proj && proj.name ? String(proj.name).slice(0, 80) : 'My Porch',
      projectType: proj && proj.type ? String(proj.type).slice(0, 32) : 'porch',
      tab: String(tabName || '').slice(0, 32),
      viewport: w + 'x' + h + (w <= 760 ? ' (mobile)' : ' (desktop)'),
      appVersion: APP_VERSION
    };
  }

  function setUnreadCount(n) {
    var isAdmin = (TV.Auth && TV.Auth.isAdmin && TV.Auth.isAdmin()) || Boolean(window.__TV_LOCAL_ADMIN_PREVIEW__);
    unreadCount = isAdmin ? Math.max(0, Number(n) || 0) : 0;
    var badge = document.getElementById('profile-pill-fb-badge');
    if (badge) {
      if (unreadCount > 0) {
        badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
        badge.style.display = 'inline-flex';
      } else {
        badge.style.display = 'none';
      }
    }
    var tabBadge = document.getElementById('adm-fb-tab-badge');
    if (tabBadge) {
      if (unreadCount > 0) {
        tabBadge.textContent = String(unreadCount);
        tabBadge.style.display = 'inline-flex';
      } else {
        tabBadge.style.display = 'none';
      }
    }
  }

  function apiJson(path, opts) {
    opts = opts || {};
    var method = opts.method || (opts.body ? 'POST' : 'GET');
    var init = { method: method, credentials: 'same-origin', headers: {} };
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    return fetch(path, init).then(function(r) {
      return r.text().then(function(txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) {}
        return { ok: r.ok, status: r.status, data: data };
      });
    });
  }

  // ---- User Feedback Submission Modal (#feedback-modal) ----
  function openModal(defaultType) {
    var modal = document.getElementById('feedback-modal');
    if (!modal) return;

    var selectedType = TYPE_META[defaultType] ? defaultType : 'suggestion';
    var ctx = capturePageContext();
    var user = TV.Auth && TV.Auth.getUser ? TV.Auth.getUser() : null;
    var prof = TV.Projects && TV.Projects.getActiveProfile ? TV.Projects.getActiveProfile() : null;
    var senderName = (user && user.name) || (prof && prof.name) || 'Guest';

    modal.innerHTML =
      '<div class="modal-card" style="width:min(440px,100%);">' +
        '<div class="modal-head">' +
          '<h3>💬 Send Feedback</h3>' +
          '<button class="icon-btn" id="fb-close" title="Close">✕</button>' +
        '</div>' +
        '<p style="font-size:11.5px;color:var(--muted);line-height:1.42;margin-bottom:10px;">' +
          'Spotted a bug, want a new feature, or have an idea to make Timms Vision better? ' +
          'Your note goes <strong>privately to Montgomery</strong>.' +
        '</p>' +
        '<div class="fb-type-grid" id="fb-type-grid">' +
          Object.keys(TYPE_META).map(function(k) {
            var m = TYPE_META[k];
            return '<button type="button" class="fb-type-btn' + (k === selectedType ? ' active' : '') + '" data-fb-type="' + k + '">' +
              '<span>' + m.icon + '</span> ' + escHtml(m.label) +
            '</button>';
          }).join('') +
        '</div>' +
        '<div style="margin-top:10px;">' +
          '<label for="fb-message" style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-bottom:4px;">' +
            '<span>Your feedback (sending as <strong style="color:var(--text);">' + escHtml(senderName) + '</strong>)</span>' +
            '<span id="fb-char-count">0 / 2000</span>' +
          '</label>' +
          '<textarea id="fb-message" class="ai-textarea" maxlength="2000" style="min-height:108px;" placeholder="Describe an idea, improvement, or issue you ran into..."></textarea>' +
        '</div>' +
        '<label class="toggle-row" style="margin-top:8px;font-size:11px;color:var(--muted);">' +
          '<input type="checkbox" id="fb-inc-ctx" checked />' +
          '<span>Include current room &amp; screen info (' + escHtml(ctx.projectName) + ' • ' + escHtml(ctx.viewport) + ')</span>' +
        '</label>' +
        '<div id="fb-err" style="font-size:11px;color:#fca5a5;margin-top:6px;min-height:15px;"></div>' +
        '<div class="mini-row" style="margin-top:6px;">' +
          '<button type="button" class="mini-btn" id="fb-cancel">Cancel</button>' +
          '<button type="button" class="mini-btn primary" id="fb-submit" style="flex:1.6;">📨 Send to Montgomery</button>' +
        '</div>' +
      '</div>';

    modal.classList.add('show');

    var closeModal = function() { modal.classList.remove('show'); };
    document.getElementById('fb-close').onclick = closeModal;
    document.getElementById('fb-cancel').onclick = closeModal;
    modal.onclick = function(e) { if (e.target === modal) closeModal(); };

    var typeGrid = document.getElementById('fb-type-grid');
    typeGrid.onclick = function(e) {
      var btn = e.target.closest('button[data-fb-type]');
      if (!btn) return;
      selectedType = btn.getAttribute('data-fb-type');
      typeGrid.querySelectorAll('.fb-type-btn').forEach(function(b) {
        b.classList.toggle('active', b === btn);
      });
    };

    var ta = document.getElementById('fb-message');
    var cc = document.getElementById('fb-char-count');
    var errEl = document.getElementById('fb-err');
    ta.oninput = function() {
      cc.textContent = ta.value.length + ' / 2000';
      if (errEl.textContent) errEl.textContent = '';
    };
    setTimeout(function() { try { ta.focus(); } catch (e) {} }, 40);

    var submitBtn = document.getElementById('fb-submit');
    submitBtn.onclick = function() {
      var msg = (ta.value || '').trim();
      if (msg.length < 4) {
        errEl.textContent = 'Please enter at least a few words before sending.';
        ta.focus();
        return;
      }
      var incCtx = document.getElementById('fb-inc-ctx').checked;
      var payload = {
        type: selectedType,
        message: msg,
        pageContext: incCtx ? ctx : null
      };

      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending...';
      errEl.textContent = '';

      apiJson('/api/feedback', { method: 'POST', body: payload }).then(function(res) {
        if (res.ok && res.data && res.data.ok) {
          closeModal();
          if (TV.showToast) TV.showToast('✓ Feedback sent privately to Montgomery — thank you!');
          if (TV.Auth && TV.Auth.isAdmin && TV.Auth.isAdmin()) {
            setUnreadCount(unreadCount + 1);
          }
          return;
        }
        if (res.status === 404 || res.status === 501) {
          // Local static dev preview fallback (never triggered on Cloudflare Workers)
          var localItems = getLocalFeedback();
          localItems.unshift({
            id: 'fb-local-' + Date.now().toString(36),
            userId: (user && user.id) || (prof && prof.id) || 'local-user',
            userName: senderName,
            userEmail: (user && user.email) || 'local@preview',
            userColor: (user && user.color) || (prof && prof.color) || '#38bdf8',
            type: selectedType,
            message: msg,
            pageContext: incCtx ? ctx : null,
            status: 'new',
            createdAt: new Date().toISOString()
          });
          setLocalFeedback(localItems);
          if (window.__TV_LOCAL_ADMIN_PREVIEW__) {
            setUnreadCount(localItems.filter(function(f) { return f.status === 'new'; }).length);
          }
          closeModal();
          if (TV.showToast) TV.showToast('✓ Feedback saved (local preview)!');
          return;
        }
        if (res.status === 401) {
          throw new Error('Please sign in to send feedback.');
        }
        throw new Error((res.data && res.data.error) || 'Could not send feedback. Please try again.');
      }).catch(function(err) {
        errEl.textContent = err && err.message ? err.message : 'Network error sending feedback.';
        submitBtn.disabled = false;
        submitBtn.textContent = '📨 Send to Montgomery';
      });
    };
  }

  // ---- Admin-Only Feedback Inbox API Wrappers ----
  function loadAdminFeedback() {
    return apiJson('/api/admin/feedback', { method: 'GET' }).then(function(res) {
      if (res.ok && res.data && res.data.ok) {
        setUnreadCount(res.data.unreadCount || 0);
        return { ok: true, items: res.data.items || [], unreadCount: res.data.unreadCount || 0 };
      }
      if (res.status === 404 || res.status === 501) {
        var items = getLocalFeedback();
        var unread = items.filter(function(f) { return f.status === 'new'; }).length;
        setUnreadCount(unread);
        return { ok: true, items: items, unreadCount: unread, local: true };
      }
      throw new Error((res.data && res.data.error) || 'Unable to load feedback inbox.');
    });
  }

  function updateAdminFeedback(payload) {
    return apiJson('/api/admin/feedback', { method: 'POST', body: payload }).then(function(res) {
      if (res.ok && res.data && res.data.ok) {
        setUnreadCount(res.data.unreadCount || 0);
        return { ok: true, items: res.data.items || [], unreadCount: res.data.unreadCount || 0 };
      }
      if (res.status === 404 || res.status === 501) {
        var items = getLocalFeedback();
        var act = payload.action;
        if (act === 'set_status') {
          items.forEach(function(f) { if (f.id === payload.id) f.status = payload.status; });
        } else if (act === 'mark_all_read') {
          items.forEach(function(f) { if (f.status === 'new') f.status = 'reviewed'; });
        } else if (act === 'delete') {
          items = items.filter(function(f) { return f.id !== payload.id; });
        } else if (act === 'clear_resolved') {
          items = items.filter(function(f) { return f.status !== 'resolved'; });
        }
        setLocalFeedback(items);
        var unread = items.filter(function(f) { return f.status === 'new'; }).length;
        setUnreadCount(unread);
        return { ok: true, items: items, unreadCount: unread, local: true };
      }
      throw new Error((res.data && res.data.error) || 'Action failed.');
    });
  }

  // ---- Admin-Only Feedback Inbox Renderer ----
  function renderAdminInbox(containerEl, onUnreadChange) {
    if (!containerEl) return;
    var activeFilter = 'all';
    var cachedItems = [];

    function draw() {
      var counts = {
        all: cachedItems.length,
        'new': cachedItems.filter(function(f) { return f.status === 'new'; }).length,
        reviewed: cachedItems.filter(function(f) { return f.status === 'reviewed'; }).length,
        resolved: cachedItems.filter(function(f) { return f.status === 'resolved'; }).length
      };
      setUnreadCount(counts['new']);
      if (typeof onUnreadChange === 'function') onUnreadChange(counts['new']);

      var filtered = activeFilter === 'all'
        ? cachedItems
        : cachedItems.filter(function(f) { return f.status === activeFilter; });

      var cardsHtml = filtered.length
        ? filtered.map(function(f) {
            var tm = TYPE_META[f.type] || TYPE_META.suggestion;
            var stClass = f.status === 'new' ? 'fb-st-new' : (f.status === 'resolved' ? 'fb-st-done' : 'fb-st-rev');
            var stLabel = f.status === 'new' ? 'NEW' : (f.status === 'resolved' ? 'RESOLVED' : 'REVIEWED');
            var ctxLine = '';
            if (f.pageContext) {
              var parts = [];
              if (f.pageContext.projectName) parts.push('🏠 ' + f.pageContext.projectName);
              if (f.pageContext.tab) parts.push('Tab: ' + f.pageContext.tab);
              if (f.pageContext.viewport) parts.push(f.pageContext.viewport);
              if (f.pageContext.appVersion) parts.push(f.pageContext.appVersion);
              if (parts.length) {
                ctxLine = '<div class="fb-ctx-line">' + escHtml(parts.join(' • ')) + '</div>';
              }
            }
            return (
              '<div class="fb-item-card' + (f.status === 'new' ? ' is-new' : '') + '" data-fb-id="' + escHtml(f.id) + '">' +
                '<div class="fb-item-head">' +
                  '<div style="display:flex;align-items:center;gap:6px;min-width:0;">' +
                    '<span class="profile-dot" style="background:' + escHtml(f.userColor || '#38bdf8') + ';width:9px;height:9px;"></span>' +
                    '<strong style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml(f.userName || 'User') + '</strong>' +
                    '<span style="font-size:10px;color:var(--muted);">' + escHtml(formatRelTime(f.createdAt)) + '</span>' +
                  '</div>' +
                  '<div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">' +
                    '<span class="fb-tag" style="color:' + tm.color + ';background:' + tm.bg + ';border-color:' + tm.border + ';">' + tm.icon + ' ' + escHtml(tm.label) + '</span>' +
                    '<span class="fb-status-pill ' + stClass + '">' + stLabel + '</span>' +
                  '</div>' +
                '</div>' +
                (f.userEmail ? '<div style="font-size:10px;color:var(--muted);margin-bottom:4px;">' + escHtml(f.userEmail) + '</div>' : '') +
                '<div class="fb-item-msg">' + escHtml(f.message) + '</div>' +
                ctxLine +
                '<div class="mini-row" style="margin-top:6px;flex-wrap:wrap;">' +
                  (f.status === 'new'
                    ? '<button class="mini-btn" data-fb-act="reviewed" data-fb-id="' + escHtml(f.id) + '">✓ Mark Reviewed</button>'
                    : '') +
                  (f.status !== 'resolved'
                    ? '<button class="mini-btn primary" data-fb-act="resolved" data-fb-id="' + escHtml(f.id) + '">✅ Resolve</button>'
                    : '<button class="mini-btn" data-fb-act="new" data-fb-id="' + escHtml(f.id) + '">↩ Reopen</button>') +
                  '<button class="mini-btn danger" data-fb-act="delete" data-fb-id="' + escHtml(f.id) + '" style="flex:0 0 auto;" title="Delete">🗑</button>' +
                '</div>' +
              '</div>'
            );
          }).join('')
        : '<div style="font-size:11.5px;color:var(--muted);text-align:center;padding:18px 8px;background:rgba(15,23,42,0.45);border-radius:8px;border:1px dashed var(--panel-border);">' +
            (cachedItems.length === 0 ? 'No feedback received yet. When users submit notes via 💬 Feedback, they will appear privately here.' : 'No items match this filter.') +
          '</div>';

      containerEl.innerHTML =
        '<div class="fb-filter-row" id="adm-fb-filters">' +
          '<button class="fb-filter-btn' + (activeFilter === 'all' ? ' active' : '') + '" data-fb-flt="all">All (' + counts.all + ')</button>' +
          '<button class="fb-filter-btn' + (activeFilter === 'new' ? ' active' : '') + '" data-fb-flt="new">New (' + counts['new'] + ')</button>' +
          '<button class="fb-filter-btn' + (activeFilter === 'reviewed' ? ' active' : '') + '" data-fb-flt="reviewed">Reviewed (' + counts.reviewed + ')</button>' +
          '<button class="fb-filter-btn' + (activeFilter === 'resolved' ? ' active' : '') + '" data-fb-flt="resolved">Resolved (' + counts.resolved + ')</button>' +
        '</div>' +
        '<div class="mini-row" style="margin-bottom:8px;">' +
          '<button class="mini-btn" id="adm-fb-refresh">↻ Refresh</button>' +
          (counts['new'] > 0 ? '<button class="mini-btn" id="adm-fb-mark-all">✓ Mark All Read</button>' : '') +
          (counts.resolved > 0 ? '<button class="mini-btn danger" id="adm-fb-clear-res">Clear Resolved</button>' : '') +
        '</div>' +
        '<div id="adm-fb-list" style="max-height:285px;overflow-y:auto;display:flex;flex-direction:column;gap:7px;">' +
          cardsHtml +
        '</div>';

      var fltBar = document.getElementById('adm-fb-filters');
      if (fltBar) {
        fltBar.onclick = function(e) {
          var b = e.target.closest('button[data-fb-flt]');
          if (!b) return;
          activeFilter = b.getAttribute('data-fb-flt');
          draw();
        };
      }

      var refBtn = document.getElementById('adm-fb-refresh');
      if (refBtn) {
        refBtn.onclick = function() { refresh(); };
      }

      var markAllBtn = document.getElementById('adm-fb-mark-all');
      if (markAllBtn) {
        markAllBtn.onclick = function() {
          markAllBtn.disabled = true;
          updateAdminFeedback({ action: 'mark_all_read' }).then(function(res) {
            cachedItems = res.items || [];
            draw();
            if (TV.showToast) TV.showToast('Marked all feedback as reviewed');
          }).catch(function(err) {
            if (TV.showToast) TV.showToast(err.message);
            markAllBtn.disabled = false;
          });
        };
      }

      var clearResBtn = document.getElementById('adm-fb-clear-res');
      if (clearResBtn) {
        clearResBtn.onclick = function() {
          if (!window.confirm('Delete all resolved feedback items?')) return;
          clearResBtn.disabled = true;
          updateAdminFeedback({ action: 'clear_resolved' }).then(function(res) {
            cachedItems = res.items || [];
            draw();
            if (TV.showToast) TV.showToast('Cleared resolved feedback');
          }).catch(function(err) {
            if (TV.showToast) TV.showToast(err.message);
            clearResBtn.disabled = false;
          });
        };
      }

      var listEl = document.getElementById('adm-fb-list');
      if (listEl) {
        listEl.onclick = function(e) {
          var btn = e.target.closest('button[data-fb-act]');
          if (!btn) return;
          var act = btn.getAttribute('data-fb-act');
          var id = btn.getAttribute('data-fb-id');
          if (act === 'delete') {
            if (!window.confirm('Delete this feedback entry permanently?')) return;
            btn.disabled = true;
            updateAdminFeedback({ action: 'delete', id: id }).then(function(res) {
              cachedItems = res.items || [];
              draw();
              if (TV.showToast) TV.showToast('Feedback deleted');
            }).catch(function(err) {
              if (TV.showToast) TV.showToast(err.message);
              btn.disabled = false;
            });
          } else {
            btn.disabled = true;
            updateAdminFeedback({ action: 'set_status', id: id, status: act }).then(function(res) {
              cachedItems = res.items || [];
              draw();
            }).catch(function(err) {
              if (TV.showToast) TV.showToast(err.message);
              btn.disabled = false;
            });
          }
        };
      }
    }

    function refresh() {
      containerEl.innerHTML = '<div style="font-size:11.5px;color:var(--muted);padding:14px 6px;text-align:center;">Loading feedback inbox...</div>';
      loadAdminFeedback().then(function(res) {
        cachedItems = res.items || [];
        draw();
      }).catch(function(err) {
        containerEl.innerHTML = '<div style="font-size:11.5px;color:#fca5a5;padding:12px 6px;">' + escHtml(err.message || 'Could not load feedback.') + '</div>';
      });
    }

    refresh();
  }

  // ---- Wire Top-Right Feedback Button & Auth Listener ----
  function init() {
    var btn = document.getElementById('feedback-btn');
    if (btn && !btn._fbWired) {
      btn._fbWired = true;
      btn.addEventListener('click', function() { openModal('suggestion'); });
    }
    if (TV.Auth && TV.Auth.onAuthChange) {
      TV.Auth.onAuthChange(function(ev) {
        if (ev && ev.authenticated && ev.user && ev.user.role === 'admin') {
          var cnt = ev.data && typeof ev.data.unreadFeedbackCount === 'number' ? ev.data.unreadFeedbackCount : 0;
          setUnreadCount(cnt);
        } else {
          setUnreadCount(0);
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  TV.Feedback = {
    openModal: openModal,
    getUnreadCount: function() { return unreadCount; },
    setUnreadCount: setUnreadCount,
    loadAdminFeedback: loadAdminFeedback,
    updateAdminFeedback: updateAdminFeedback,
    renderAdminInbox: renderAdminInbox
  };
})();
