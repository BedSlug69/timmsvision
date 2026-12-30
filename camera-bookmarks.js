(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV) return;

  var MAX_BOOKMARKS = 6;
  var bookmarks = [];
  var isOpen = false;
  var includeEnv = true;

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function notifyChanged() {
    if (TV.Projects && TV.Projects.scheduleAutoSave) TV.Projects.scheduleAutoSave();
  }

  function captureCurrentView(name) {
    var cam = TV.getCameraState ? TV.getCameraState() : null;
    if (!cam) return null;
    var mood = (includeEnv && TV.Moods && TV.Moods.getMood) ? TV.Moods.getMood() : null;
    var stage = null;
    if (includeEnv && TV.room && TV.room.isCustomRoom && TV.getRoomSpec && TV.ConstructionStack) {
      var rs = TV.getRoomSpec();
      stage = TV.ConstructionStack.normalizeStack(rs && rs.constructionStack).stage;
    }
    return {
      id: 'cb-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      name: String(name || ('View ' + (bookmarks.length + 1))).trim().slice(0, 32) || ('View ' + (bookmarks.length + 1)),
      cam: cam,
      mood: mood,
      stage: stage,
      savedAt: new Date().toISOString()
    };
  }

  function jumpToBookmark(bm) {
    if (!bm || !bm.cam) return;
    if (TV.setCameraState) TV.setCameraState(bm.cam, true);
    if (bm.mood && TV.Moods && TV.Moods.setMood) {
      TV.Moods.setMood(bm.mood, false);
    }
    if (bm.stage && TV.room && TV.room.isCustomRoom && TV.getRoomSpec && TV.ConstructionStack && TV.applyConstructionLayers) {
      var s = TV.getRoomSpec();
      if (s) {
        s.constructionStack = TV.ConstructionStack.applyStagePreset(s.constructionStack, bm.stage);
        TV.applyConstructionLayers(s.constructionStack);
        if (TV.RoomEditor && TV.RoomEditor.render) TV.RoomEditor.render();
      }
    }
    if (TV.showToast) TV.showToast('Jumped to "' + bm.name + '"');
  }

  function updateToggleButton() {
    var btn = document.getElementById('btn-cam-views');
    if (!btn) return;
    btn.innerHTML = '📷<span class="cam-lbl"> Views' + (bookmarks.length ? (' (' + bookmarks.length + ')') : '') + '</span>';
    btn.classList.toggle('highlight', isOpen);
  }

  // ---- Quick Camera Angles (moved from #bottom-bar into this popover in v38) ----
  function quickAngles() {
    var isCustom = !!(TV.room && TV.room.isCustomRoom);
    return isCustom
      ? [['hero', '3/4 Hero'], ['toward', 'Toward Back'], ['inside', 'Inside Out'], ['main', 'Front Wall'], ['door', 'Right Wall'], ['small', 'Left Wall'], ['top', 'Top-Down Plan']]
      : [['hero', '3/4 Hero'], ['toward', 'Toward House'], ['inside', 'Inside Out'], ['main', 'Main Wall'], ['door', 'Door Wall'], ['small', 'Smaller Wall'], ['top', 'Top-Down Plan']];
  }

  function renderPopover() {
    updateToggleButton();
    var pop = document.getElementById('cam-views-popover');
    if (!pop) return;
    if (!isOpen) {
      pop.classList.remove('show');
      return;
    }

    var isRO = !!(TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly());
    var listHtml = bookmarks.length
      ? bookmarks.map(function(bm, idx) {
          var tags = [];
          if (bm.mood && bm.mood !== 'studio') tags.push(bm.mood);
          if (bm.stage && bm.stage !== 'finished') tags.push(bm.stage);
          return (
            '<div class="cb-row" data-cb-idx="' + idx + '">' +
              '<button class="cb-jump" title="Jump to saved view">' +
                '<strong>' + escHtml(bm.name) + '</strong>' +
                (tags.length ? ' <span class="cb-tag">' + escHtml(tags.join(' • ')) + '</span>' : '') +
              '</button>' +
              (isRO ? '' : '<button class="mini-btn cb-overwrite" style="flex:0 0 auto;padding:2px 6px;font-size:10px;" title="Overwrite with current camera">↻</button>') +
              (isRO ? '' : '<button class="mini-btn danger cb-del" style="flex:0 0 auto;padding:2px 6px;font-size:10px;" title="Delete view">×</button>') +
            '</div>'
          );
        }).join('')
      : '<div style="font-size:11px;color:var(--muted);padding:4px 2px;">' + (isRO ? 'No saved camera views on this project.' : 'Save up to 6 angles for consistent Before/After renders &amp; walkthroughs.') + '</div>';

    var atCap = bookmarks.length >= MAX_BOOKMARKS;
    var qa = quickAngles();
    pop.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
        '<strong style="font-size:11.5px;color:var(--accent);">📷 Camera Views</strong>' +
        '<button class="icon-btn" id="cb-close" style="padding:1px 6px;font-size:12px;">✕</button>' +
      '</div>' +
      '<div class="cb-section-title">Quick Angles</div>' +
      '<div class="qa-grid" id="cb-qa-grid">' +
        qa.map(function(a, i) {
          return '<button class="qa-btn' + (i === qa.length - 1 ? ' wide' : '') + '" data-qa="' + a[0] + '">' + escHtml(a[1]) + '</button>';
        }).join('') +
      '</div>' +
      '<div class="cb-section-title">Saved Views (' + bookmarks.length + '/' + MAX_BOOKMARKS + ')</div>' +
      (isRO ? '' : (
        '<div style="display:flex;gap:4px;margin-bottom:5px;">' +
          '<input type="text" class="text-input" id="cb-name-inp" placeholder="e.g. Vanity Elevation..." style="flex:1;padding:4px 6px;font-size:11px;"' + (atCap ? ' disabled' : '') + ' />' +
          '<button class="mini-btn primary" id="cb-save-btn" style="flex:0 0 auto;padding:4px 8px;font-size:11px;"' + (atCap ? ' disabled' : '') + '>+ Save</button>' +
        '</div>' +
        '<label class="toggle-row" style="font-size:10px;padding:0 0 6px;">' +
          '<input type="checkbox" id="cb-inc-env"' + (includeEnv ? ' checked' : '') + ' /> Include lighting mood &amp; build stage' +
        '</label>'
      )) +
      '<div id="cb-list">' + listHtml + '</div>';

    pop.classList.add('show');

    document.getElementById('cb-close').onclick = function() {
      isOpen = false;
      renderPopover();
    };
    var qaGrid = document.getElementById('cb-qa-grid');
    if (qaGrid) {
      qaGrid.onclick = function(e) {
        var b = e.target.closest('[data-qa]');
        if (!b || !TV.setPreset) return;
        TV.setPreset(b.getAttribute('data-qa'));
        // On phones, close after jumping so the 3D view is unobstructed
        if (window.innerWidth <= 640) { isOpen = false; renderPopover(); }
      };
    }
    var incEnvCb = document.getElementById('cb-inc-env');
    if (incEnvCb) {
      incEnvCb.onchange = function() {
        includeEnv = this.checked;
      };
    }
    var saveBtn = document.getElementById('cb-save-btn');
    var nameInp = document.getElementById('cb-name-inp');
    if (saveBtn) {
      saveBtn.onclick = function() {
        if (bookmarks.length >= MAX_BOOKMARKS) return;
        var label = (nameInp && nameInp.value.trim()) || ('View ' + (bookmarks.length + 1));
        var bm = captureCurrentView(label);
        if (!bm) return;
        bookmarks.push(bm);
        notifyChanged();
        renderPopover();
        if (TV.showToast) TV.showToast('Saved camera view "' + bm.name + '"');
      };
    }
    if (nameInp) {
      nameInp.onkeydown = function(e) {
        if (e.key === 'Enter' && saveBtn && !saveBtn.disabled) saveBtn.click();
      };
    }

    var listEl = document.getElementById('cb-list');
    if (listEl) {
      listEl.onclick = function(e) {
        var row = e.target.closest('[data-cb-idx]');
        if (!row) return;
        var idx = Number(row.getAttribute('data-cb-idx'));
        var bm = bookmarks[idx];
        if (!bm) return;
        if (e.target.closest('.cb-del')) {
          bookmarks.splice(idx, 1);
          notifyChanged();
          renderPopover();
          return;
        }
        if (e.target.closest('.cb-overwrite')) {
          var next = captureCurrentView(bm.name);
          if (next) {
            next.id = bm.id;
            bookmarks[idx] = next;
            notifyChanged();
            renderPopover();
            if (TV.showToast) TV.showToast('Updated "' + bm.name + '" to current camera');
          }
          return;
        }
        if (e.target.closest('.cb-jump')) {
          jumpToBookmark(bm);
        }
      };
    }
  }

  function bindButton() {
    var btn = document.getElementById('btn-cam-views');
    if (!btn || btn.dataset.cbBound) return;
    btn.dataset.cbBound = '1';
    btn.addEventListener('click', function() {
      isOpen = !isOpen;
      if (isOpen) {
        var lk = document.getElementById('lock-popover');
        if (lk) lk.classList.remove('show');
      }
      renderPopover();
    });
  }

  function exportState() {
    return JSON.parse(JSON.stringify(bookmarks));
  }

  function loadState(list) {
    bookmarks = Array.isArray(list) ? JSON.parse(JSON.stringify(list)).slice(0, MAX_BOOKMARKS) : [];
    renderPopover();
  }

  bindButton();
  renderPopover();
  if (TV.onRoomChange) {
    TV.onRoomChange(function() { if (isOpen) renderPopover(); });
  }

  TV.CameraBookmarks = {
    exportState: exportState,
    loadState: loadState,
    getBookmarks: exportState,
    jumpTo: function(idx) { if (bookmarks[idx]) jumpToBookmark(bookmarks[idx]); },
    saveCurrent: function(name) {
      if (bookmarks.length >= MAX_BOOKMARKS) return null;
      var bm = captureCurrentView(name);
      if (!bm) return null;
      bookmarks.push(bm);
      notifyChanged();
      renderPopover();
      return bm;
    }
  };
})();
