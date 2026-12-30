(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV) return;

  var MAX_RENDERS = 6;
  var renders = [];           // Lightweight metadata + tiny thumbDataUrl for active project
  var compareMode = false;
  var compareSelected = [];   // Up to 2 render IDs
  var lastContextKey = '';
  var sharedToken = '';

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function getContext() {
    var prof = TV.Projects && TV.Projects.getActiveProfile ? TV.Projects.getActiveProfile() : null;
    var proj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
    return {
      userId: (prof && prof.id) ? String(prof.id) : 'my-space',
      projectId: (proj && proj.id) ? String(proj.id) : 'porch-default'
    };
  }

  function localIdxKey(ctx) {
    return 'timms_vision_render_idx_v1:' + ctx.userId + ':' + ctx.projectId;
  }
  function localBlobKey(ctx, rid) {
    return 'timms_vision_render_blob_v1:' + ctx.userId + ':' + ctx.projectId + ':' + rid;
  }

  function loadLocalList(ctx) {
    try {
      var arr = JSON.parse(localStorage.getItem(localIdxKey(ctx)) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function saveLocalList(ctx, list) {
    try { localStorage.setItem(localIdxKey(ctx), JSON.stringify(list)); } catch (e) {}
  }

  function compressDataUrl(dataUrl, maxDim, quality) {
    return new Promise(function(resolve) {
      if (!dataUrl || String(dataUrl).indexOf('data:image/') !== 0) { resolve(''); return; }
      var img = new Image();
      img.onerror = function() { resolve(dataUrl); };
      img.onload = function() {
        var nw = img.naturalWidth || 1, nh = img.naturalHeight || 1;
        var sc = Math.min(1, (maxDim || 1280) / Math.max(nw, nh));
        var cw = Math.max(8, Math.round(nw * sc));
        var ch = Math.max(8, Math.round(nh * sc));
        var cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        var ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, cw, ch);
        var out = cv.toDataURL('image/webp', quality || 0.80);
        if (out.indexOf('data:image/webp') !== 0) out = cv.toDataURL('image/jpeg', quality || 0.82);
        resolve(out);
      };
      img.src = dataUrl;
    });
  }

  function apiBase(ctx) {
    return '/api/projects/' + encodeURIComponent(ctx.projectId) + '/renders';
  }

  function apiQuery(ctx) {
    return '?profileId=' + encodeURIComponent(ctx.userId);
  }

  function formatShortTime(iso) {
    try {
      var d = new Date(iso);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' +
             d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  // ---- Fetch List ----
  function refreshHistory() {
    if (sharedToken || (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly())) {
      renderGalleryUI();
      return Promise.resolve(renders);
    }
    var ctx = getContext();
    var ckey = ctx.userId + '|' + ctx.projectId;
    if (ckey !== lastContextKey) {
      lastContextKey = ckey;
      compareMode = false;
      compareSelected = [];
    }
    return fetch(apiBase(ctx) + apiQuery(ctx), { method: 'GET', credentials: 'same-origin' })
      .then(function(r) {
        if (!r.ok) throw new Error('local');
        return r.json();
      })
      .then(function(d) {
        if (d && d.ok && Array.isArray(d.renders)) {
          renders = d.renders;
        } else {
          renders = loadLocalList(ctx);
        }
        renderGalleryUI();
        return renders;
      })
      .catch(function() {
        renders = loadLocalList(ctx);
        renderGalleryUI();
        return renders;
      });
  }

  // ---- Fetch Single Full Render Pair ----
  function fetchFullRender(renderId) {
    if (sharedToken) {
      return fetch('/api/share/' + encodeURIComponent(sharedToken) + '/renders/' + encodeURIComponent(renderId), {
        method: 'GET',
        cache: 'no-store'
      }).then(function(r) {
        if (!r.ok) throw new Error('missing');
        return r.json();
      }).then(function(d) {
        return (d && d.ok && d.render) ? d.render : null;
      }).catch(function() { return null; });
    }
    var ctx = getContext();
    return fetch(apiBase(ctx) + '/' + encodeURIComponent(renderId) + apiQuery(ctx), {
      method: 'GET',
      credentials: 'same-origin'
    }).then(function(r) {
      if (!r.ok) throw new Error('local');
      return r.json();
    }).then(function(d) {
      if (d && d.ok && d.render) return d.render;
      throw new Error('missing');
    }).catch(function() {
      try {
        var raw = localStorage.getItem(localBlobKey(ctx, renderId));
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      return null;
    });
  }

  // ---- Save Render (Dedicated KV Key / Separate Local Blob Key — Never Main Project JSON) ----
  function saveRender(opts) {
    if (sharedToken || (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly())) return Promise.resolve(null);
    opts = opts || {};
    var ctx = getContext();
    return Promise.all([
      compressDataUrl(opts.beforeUrl, 1280, 0.80),
      compressDataUrl(opts.afterUrl, 1280, 0.82),
      compressDataUrl(opts.afterUrl, 240, 0.68)
    ]).then(function(arr) {
      var beforeComp = arr[0];
      var afterComp = arr[1];
      var thumb = arr[2];
      if (!beforeComp || !afterComp) return null;

      var payload = {
        beforeUrl: beforeComp,
        afterUrl: afterComp,
        thumbDataUrl: thumb,
        fidelityMode: opts.fidelityMode === 'styled' ? 'styled' : 'strict',
        mood: String(opts.mood || 'studio'),
        moodLabel: String(opts.moodLabel || opts.mood || 'Studio'),
        modelUsed: String(opts.modelUsed || ''),
        prompt: String(opts.prompt || '').slice(0, 240)
      };

      return fetch(apiBase(ctx) + apiQuery(ctx), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function(r) {
        if (!r.ok) throw new Error('local');
        return r.json();
      }).then(function(d) {
        if (d && d.ok && Array.isArray(d.renders)) {
          renders = d.renders;
          renderGalleryUI();
          return d.render;
        }
        throw new Error('local');
      }).catch(function() {
        // Local separate-key fallback (keeps main project JSON completely free of raw image strings!)
        var rid = 'r-' + Date.now() + '-' + Math.floor(Math.random() * 9000 + 1000);
        var meta = {
          id: rid,
          createdAt: new Date().toISOString(),
          fidelityMode: payload.fidelityMode,
          mood: payload.mood,
          moodLabel: payload.moodLabel,
          modelUsed: payload.modelUsed,
          prompt: payload.prompt,
          thumbDataUrl: thumb
        };
        var blob = Object.assign({}, meta, { beforeUrl: beforeComp, afterUrl: afterComp });
        try { localStorage.setItem(localBlobKey(ctx, rid), JSON.stringify(blob)); } catch (e) {}
        var prev = loadLocalList(ctx);
        var next = [meta].concat(prev);
        var kept = next.slice(0, MAX_RENDERS);
        var evicted = next.slice(MAX_RENDERS);
        evicted.forEach(function(oldR) {
          if (oldR && oldR.id) { try { localStorage.removeItem(localBlobKey(ctx, oldR.id)); } catch (e) {} }
        });
        saveLocalList(ctx, kept);
        renders = kept;
        renderGalleryUI();
        return meta;
      });
    });
  }

  // ---- Delete Single Render ----
  function deleteRender(renderId) {
    if (sharedToken || (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly())) return Promise.resolve(false);
    var ctx = getContext();
    compareSelected = compareSelected.filter(function(id) { return id !== renderId; });
    return fetch(apiBase(ctx) + '/' + encodeURIComponent(renderId) + apiQuery(ctx), {
      method: 'DELETE',
      credentials: 'same-origin'
    }).then(function(r) {
      if (!r.ok) throw new Error('local');
      return r.json();
    }).then(function(d) {
      if (d && d.ok && Array.isArray(d.renders)) {
        renders = d.renders;
      } else {
        renders = renders.filter(function(r) { return r.id !== renderId; });
      }
      renderGalleryUI();
    }).catch(function() {
      try { localStorage.removeItem(localBlobKey(ctx, renderId)); } catch (e) {}
      var kept = loadLocalList(ctx).filter(function(r) { return r && r.id !== renderId; });
      saveLocalList(ctx, kept);
      renders = kept;
      renderGalleryUI();
    });
  }

  function cleanupLocalProjectRenders(userId, projectId) {
    var ctx = { userId: userId || 'my-space', projectId: projectId || '' };
    var list = loadLocalList(ctx);
    list.forEach(function(r) {
      if (r && r.id) { try { localStorage.removeItem(localBlobKey(ctx, r.id)); } catch (e) {} }
    });
    try { localStorage.removeItem(localIdxKey(ctx)); } catch (e) {}
  }

  // ---- Side-by-Side Comparison Modal (2 Saved Renders) ----
  function openSideBySideModal(rA, rB) {
    var modal = document.getElementById('render-modal');
    if (!modal || !rA || !rB) return;

    function cardHtml(r, tag) {
      var fid = r.fidelityMode === 'styled' ? '✨ Styled Polish' : '🔒 Strict Lock';
      return (
        '<div style="display:flex;flex-direction:column;gap:5px;background:rgba(15,23,42,0.55);border:1px solid var(--panel-border);border-radius:8px;padding:7px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:700;color:#7dd3fc;">' +
            '<span>' + tag + ' • ' + escHtml(r.moodLabel || r.mood || 'Studio') + '</span>' +
            '<span style="font-size:10px;color:var(--muted);font-weight:500;">' + escHtml(formatShortTime(r.createdAt)) + '</span>' +
          '</div>' +
          '<img src="' + r.afterUrl + '" alt="' + tag + '" style="width:100%;border-radius:6px;display:block;border:1px solid var(--panel-border);" />' +
          '<div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;color:var(--muted);">' +
            '<span>' + escHtml(fid) + (r.modelUsed ? (' • ' + escHtml(r.modelUsed)) : '') + '</span>' +
            '<a class="mini-btn" style="flex:0 0 auto;padding:2px 7px;text-decoration:none;" href="' + r.afterUrl + '" download="timms-vision-' + r.id + '.png">⬇ PNG</a>' +
          '</div>' +
        '</div>'
      );
    }

    modal.innerHTML =
      '<div class="modal-card wide" style="width:min(960px,96vw);max-height:93vh;overflow:auto;">' +
        '<div class="modal-head">' +
          '<h3>⚖️ Side-by-Side Render Comparison</h3>' +
          '<button class="icon-btn" id="rh-cmp-close">✕</button>' +
        '</div>' +
        '<div id="rh-sbs-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:10px;">' +
          cardHtml(rA, 'Render #1') +
          cardHtml(rB, 'Render #2') +
        '</div>' +
      '</div>';
    modal.classList.add('show');
    document.getElementById('rh-cmp-close').onclick = function() { modal.classList.remove('show'); };
  }

  // ---- Render Gallery Strip Inside #ai-render-history-host ----
  function renderGalleryUI() {
    var host = document.getElementById('ai-render-history-host');
    if (!host) return;

    var isRO = !!(sharedToken || (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly()));
    var cardsHtml = renders.length
      ? renders.map(function(r) {
          var selIdx = compareSelected.indexOf(r.id);
          var isSel = compareMode && selIdx >= 0;
          var fidIcon = r.fidelityMode === 'styled' ? '✨' : '🔒';
          return (
            '<div class="rh-card' + (isSel ? ' active' : '') + '" data-rid="' + escHtml(r.id) + '" style="position:relative;border:1px solid ' + (isSel ? 'var(--accent)' : 'var(--panel-border)') + ';border-radius:7px;overflow:hidden;background:rgba(15,23,42,0.65);cursor:pointer;">' +
              '<img src="' + (r.thumbDataUrl || '') + '" alt="Saved render" style="width:100%;height:74px;object-fit:cover;display:block;background:#0b1222;" />' +
              (isSel ? '<span style="position:absolute;top:4px;left:4px;background:var(--accent);color:#0f172a;font-size:9.5px;font-weight:800;padding:1px 5px;border-radius:999px;">#' + (selIdx + 1) + '</span>' : '') +
              (isRO ? '' : '<button class="rh-del" title="Delete render" style="position:absolute;top:3px;right:3px;width:18px;height:18px;border-radius:999px;border:none;background:rgba(15,23,42,0.82);color:#fca5a5;font-size:11px;cursor:pointer;line-height:1;">×</button>') +
              '<div style="padding:4px 5px;font-size:9.5px;color:var(--text);display:flex;justify-content:space-between;align-items:center;gap:3px;">' +
                '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + fidIcon + ' ' + escHtml((r.moodLabel || r.mood || 'Studio').split(' ')[0]) + '</span>' +
                '<span style="color:var(--muted);flex:0 0 auto;font-size:8.5px;">' + escHtml(formatShortTime(r.createdAt)) + '</span>' +
              '</div>' +
            '</div>'
          );
        }).join('')
      : '<div style="font-size:10.5px;color:var(--muted);padding:4px 0;">No saved renders for this project yet. Click <strong>✨ Concept Render</strong> above to save up to 6 renders.</div>';

    host.innerHTML =
      '<div class="section" style="margin-top:8px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;">' +
          '<div class="section-title" style="margin:0;">Render History (' + renders.length + ' / ' + MAX_RENDERS + ')</div>' +
          (renders.length >= 2
            ? '<button class="mini-btn' + (compareMode ? ' primary' : '') + '" id="rh-compare-toggle" style="flex:0 0 auto;padding:2px 7px;font-size:10px;">' +
                (compareMode ? ('Pick 2 (' + compareSelected.length + '/2)') : '⚖️ Compare 2 Renders') +
              '</button>'
            : '') +
        '</div>' +
        (compareMode ? '<div style="font-size:10px;color:#7dd3fc;margin-bottom:5px;">Tap any 2 renders below to compare side-by-side.</div>' : '') +
        '<div id="rh-grid" style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;">' + cardsHtml + '</div>' +
      '</div>';

    var cmpBtn = document.getElementById('rh-compare-toggle');
    if (cmpBtn) {
      cmpBtn.onclick = function() {
        compareMode = !compareMode;
        compareSelected = [];
        renderGalleryUI();
      };
    }

    var grid = document.getElementById('rh-grid');
    if (!grid) return;
    grid.onclick = function(e) {
      var del = e.target.closest('.rh-del');
      if (del) {
        e.stopPropagation();
        var ridD = del.closest('.rh-card').getAttribute('data-rid');
        deleteRender(ridD);
        return;
      }
      var card = e.target.closest('.rh-card');
      if (!card) return;
      var rid = card.getAttribute('data-rid');
      if (!rid) return;

      if (compareMode) {
        var idx = compareSelected.indexOf(rid);
        if (idx >= 0) compareSelected.splice(idx, 1);
        else compareSelected.push(rid);
        renderGalleryUI();
        if (compareSelected.length === 2) {
          var idA = compareSelected[0], idB = compareSelected[1];
          Promise.all([fetchFullRender(idA), fetchFullRender(idB)]).then(function(pair) {
            if (pair[0] && pair[1]) {
              openSideBySideModal(pair[0], pair[1]);
              compareMode = false;
              compareSelected = [];
              renderGalleryUI();
            } else if (TV.showToast) {
              TV.showToast('Could not load one of the saved renders.');
            }
          });
        }
        return;
      }

      fetchFullRender(rid).then(function(full) {
        if (!full || !full.afterUrl) {
          if (TV.showToast) TV.showToast('Could not load saved render.');
          return;
        }
        if (TV.AIStudio && TV.AIStudio.showRenderModal) {
          TV.AIStudio.showRenderModal(full.beforeUrl || full.afterUrl, full.afterUrl, '', {
            fidelityMode: full.fidelityMode,
            moodLabel: full.moodLabel || full.mood,
            modelUsed: full.modelUsed,
            createdAt: full.createdAt
          });
        }
      });
    };
  }

  if (TV.onRoomChange) {
    TV.onRoomChange(function() { setTimeout(refreshHistory, 40); });
  }

  TV.RenderHistory = {
    refresh: refreshHistory,
    saveRender: saveRender,
    deleteRender: deleteRender,
    fetchFullRender: fetchFullRender,
    cleanupLocalProject: cleanupLocalProjectRenders,
    setSharedRenders: function(list, token) {
      sharedToken = token || '';
      renders = Array.isArray(list) ? list.slice() : [];
      compareMode = false;
      compareSelected = [];
      renderGalleryUI();
    },
    getList: function() { return renders.slice(); }
  };
})();
