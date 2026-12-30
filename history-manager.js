(function() {
  'use strict';

  var TV = window.TimmsVision = window.TimmsVision || {};
  var MAX_STEPS = 40;

  var undoStack = []; // [{ label, snap, key }]
  var redoStack = []; // [{ label, snap, key }]
  var currentSnap = null;
  var currentKey = '';
  var activeProjId = null;
  var isRestoring = false;
  var lockToastTs = 0;

  // Global project lock toggles (synced into active project JSON & roomSpec.locks)
  var lockState = {
    allOpenings: false,
    allFurniture: false
  };

  function deepClone(obj) {
    try { return JSON.parse(JSON.stringify(obj)); } catch (e) { return null; }
  }

  function getActiveCustomProj() {
    if (!TV.Projects || !TV.Projects.getActiveProject) return null;
    var p = TV.Projects.getActiveProject();
    return (p && p.type === 'custom') ? p : null;
  }

  function isCustomActive() {
    return !!(TV.room && TV.room.isCustomRoom);
  }

  function captureSnapshot() {
    if (!isCustomActive()) return null;
    var spec = TV.getRoomSpec ? deepClone(TV.getRoomSpec()) : null;
    var items = (TV.Planner && TV.Planner.getItems) ? deepClone(TV.Planner.getItems()) : [];
    var doorSwings = (TV.Planner && TV.Planner.getDoorSwings) ? deepClone(TV.Planner.getDoorSwings()) : null;
    var electrical = (TV.Electrical && TV.Electrical.exportState) ? deepClone(TV.Electrical.exportState()) : null;
    var plumbSnap = (TV.Plumbing && TV.Plumbing.exportState) ? deepClone(TV.Plumbing.exportState()) : null;
    var mood = (TV.Moods && TV.Moods.getMood) ? TV.Moods.getMood() : 'studio';
    return {
      roomSpec: spec,
      items: items,
      doorSwings: doorSwings,
      electrical: electrical,
      plumbing: plumbSnap ? plumbSnap.plumbing : null,
      radiantHeat: plumbSnap ? plumbSnap.radiantHeat : null,
      lightingMood: mood,
      locks: { allOpenings: !!lockState.allOpenings, allFurniture: !!lockState.allFurniture }
    };
  }

  function stableKey(snap) {
    try { return JSON.stringify(snap); } catch (e) { return ''; }
  }

  function resetForProject(proj) {
    undoStack = [];
    redoStack = [];
    activeProjId = proj ? proj.id : null;
    var savedLocks = (proj && proj.locks) || (proj && proj.roomSpec && proj.roomSpec.locks) || null;
    lockState = {
      allOpenings: !!(savedLocks && savedLocks.allOpenings),
      allFurniture: !!(savedLocks && savedLocks.allFurniture)
    };
    if (proj && proj.type === 'custom') {
      currentSnap = captureSnapshot();
      currentKey = stableKey(currentSnap);
    } else {
      currentSnap = null;
      currentKey = '';
    }
    syncUI();
  }

  function commit(label, explicitPrevSnap) {
    if (isRestoring || !isCustomActive()) return false;
    var nextSnap = captureSnapshot();
    if (!nextSnap) return false;
    var nextKey = stableKey(nextSnap);

    var prevSnap = explicitPrevSnap || currentSnap;
    var prevKey = explicitPrevSnap ? stableKey(explicitPrevSnap) : currentKey;

    if (!prevSnap) {
      currentSnap = nextSnap;
      currentKey = nextKey;
      syncUI();
      return false;
    }
    if (nextKey === prevKey) return false;

    undoStack.push({
      label: String(label || 'Edit').slice(0, 48),
      snap: prevSnap,
      key: prevKey
    });
    if (undoStack.length > MAX_STEPS) undoStack.shift();
    redoStack = [];
    currentSnap = nextSnap;
    currentKey = nextKey;
    syncUI();
    return true;
  }

  function applySnapshot(snap) {
    if (!snap || !isCustomActive()) return;
    isRestoring = true;
    try {
      if (snap.locks) {
        lockState = {
          allOpenings: !!snap.locks.allOpenings,
          allFurniture: !!snap.locks.allFurniture
        };
      }
      if (snap.roomSpec && TV.updateCustomRoomSpec) {
        var rsCopy = deepClone(snap.roomSpec);
        rsCopy.locks = deepClone(lockState);
        TV.updateCustomRoomSpec(rsCopy);
      }
      if (TV.Planner && TV.Planner.loadProjectState) {
        TV.Planner.loadProjectState(snap.items || [], snap.doorSwings || { french: 'inswing', masonite: 'inswing' });
      }
      if (TV.Electrical && TV.Electrical.loadState && snap.electrical) {
        TV.Electrical.loadState(snap.electrical);
      }
      if (TV.Plumbing && TV.Plumbing.loadState) {
        TV.Plumbing.loadState(snap.plumbing || null, snap.radiantHeat || null);
      }
      if (TV.Moods && TV.Moods.setMood && snap.lightingMood) {
        TV.Moods.setMood(snap.lightingMood, true);
      }
      if (TV.RoomEditor && TV.RoomEditor.render) TV.RoomEditor.render();
      if (TV.RoomEditor && TV.RoomEditor.clearSelection) TV.RoomEditor.clearSelection();
      if (TV.Projects && TV.Projects.scheduleAutoSave) TV.Projects.scheduleAutoSave();
    } finally {
      isRestoring = false;
    }
    syncUI();
  }

  function undo() {
    if (!isCustomActive() || !undoStack.length) return false;
    var entry = undoStack.pop();
    if (currentSnap) {
      redoStack.push({ label: entry.label, snap: currentSnap, key: currentKey });
      if (redoStack.length > MAX_STEPS) redoStack.shift();
    }
    currentSnap = entry.snap;
    currentKey = entry.key || stableKey(entry.snap);
    applySnapshot(entry.snap);
    if (TV.showToast) TV.showToast('↶ Undid: ' + entry.label);
    return true;
  }

  function redo() {
    if (!isCustomActive() || !redoStack.length) return false;
    var entry = redoStack.pop();
    if (currentSnap) {
      undoStack.push({ label: entry.label, snap: currentSnap, key: currentKey });
      if (undoStack.length > MAX_STEPS) undoStack.shift();
    }
    currentSnap = entry.snap;
    currentKey = entry.key || stableKey(entry.snap);
    applySnapshot(entry.snap);
    if (TV.showToast) TV.showToast('↷ Redid: ' + entry.label);
    return true;
  }

  // ---- Locking Helpers ----
  function notifyLockedToast(customMsg) {
    var now = Date.now();
    if (now - lockToastTs < 1400) return;
    lockToastTs = now;
    if (TV.showToast) TV.showToast(customMsg || '🔒 Locked — click Unlock to move or edit');
  }

  function countActiveLocks() {
    var count = 0;
    if (lockState.allOpenings) count++;
    if (lockState.allFurniture) count++;
    var items = (TV.Planner && TV.Planner.getItems) ? TV.Planner.getItems() : [];
    items.forEach(function(it) { if (it && it.locked) count++; });
    var spec = TV.getRoomSpec ? TV.getRoomSpec() : null;
    if (spec) {
      var rooms = (TV.MultiRoom && TV.MultiRoom.isMultiRoom(spec)) ? TV.MultiRoom.normalizeRooms(spec) : [spec];
      rooms.forEach(function(r) {
        (r.openings || []).forEach(function(op) { if (op && op.locked) count++; });
        (r.partitions || []).forEach(function(pt) { if (pt && pt.locked) count++; });
      });
    }
    var elec = (TV.Electrical && TV.Electrical.exportState) ? TV.Electrical.exportState() : null;
    if (elec && Array.isArray(elec.devices)) {
      elec.devices.forEach(function(d) { if (d && d.locked) count++; });
    }
    return count;
  }

  function isReadOnlyShare() {
    return !!(TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly());
  }

  function setGlobalLocks(partial, label) {
    if (!isCustomActive() || isReadOnlyShare()) return;
    var prev = captureSnapshot();
    if (partial.allOpenings !== undefined) lockState.allOpenings = !!partial.allOpenings;
    if (partial.allFurniture !== undefined) lockState.allFurniture = !!partial.allFurniture;
    var proj = getActiveCustomProj();
    if (proj) proj.locks = deepClone(lockState);
    if (TV.RoomEditor && TV.RoomEditor.render) TV.RoomEditor.render();
    if (TV.RoomEditor && TV.RoomEditor.syncSelection) TV.RoomEditor.syncSelection();
    if (TV.Planner && TV.Planner.refreshInspector) TV.Planner.refreshInspector();
    if (TV.Electrical && TV.Electrical.refreshInspector) TV.Electrical.refreshInspector();
    commit(label || 'Update Locks', prev);
    if (TV.Projects && TV.Projects.scheduleAutoSave) TV.Projects.scheduleAutoSave();
    syncUI();
  }

  function unlockEverything() {
    if (!isCustomActive() || isReadOnlyShare()) return;
    var prev = captureSnapshot();
    lockState.allOpenings = false;
    lockState.allFurniture = false;
    var proj = getActiveCustomProj();
    if (proj) proj.locks = deepClone(lockState);

    if (TV.Planner && TV.Planner.unlockAllItems) TV.Planner.unlockAllItems();
    if (TV.RoomEditor && TV.RoomEditor.unlockAllOpeningsAndPartitions) TV.RoomEditor.unlockAllOpeningsAndPartitions();
    if (TV.Electrical && TV.Electrical.unlockAllDevices) TV.Electrical.unlockAllDevices();

    commit('Unlock Everything', prev);
    if (TV.Projects && TV.Projects.scheduleAutoSave) TV.Projects.scheduleAutoSave();
    if (TV.showToast) TV.showToast('🔓 Unlocked all openings, furniture & electrical devices');
    syncUI();
  }

  // ---- Toolbar UI & Lock Popover ----
  function syncUI() {
    var show = isCustomActive() && !isReadOnlyShare();
    var grp = document.getElementById('hist-lock-group');
    if (grp) grp.style.display = show ? 'inline-flex' : 'none';

    var uBtn = document.getElementById('btn-hist-undo');
    var rBtn = document.getElementById('btn-hist-redo');
    var lkBtn = document.getElementById('btn-lock-menu');
    var lkBadge = document.getElementById('lock-count-badge');

    if (uBtn) {
      uBtn.disabled = !show || undoStack.length === 0;
      uBtn.title = undoStack.length
        ? ('Undo: ' + undoStack[undoStack.length - 1].label + ' (Ctrl+Z)')
        : 'Nothing to undo (Ctrl+Z)';
    }
    if (rBtn) {
      rBtn.disabled = !show || redoStack.length === 0;
      rBtn.title = redoStack.length
        ? ('Redo: ' + redoStack[redoStack.length - 1].label + ' (Ctrl+Y)')
        : 'Nothing to redo (Ctrl+Y)';
    }
    if (lkBtn && lkBadge) {
      var cnt = show ? countActiveLocks() : 0;
      lkBtn.classList.toggle('active', cnt > 0);
      if (cnt > 0) {
        lkBadge.textContent = String(cnt);
        lkBadge.style.display = 'inline-flex';
      } else {
        lkBadge.style.display = 'none';
      }
    }
    var pop = document.getElementById('lock-popover');
    if (pop && pop.classList.contains('show')) {
      renderLockPopover();
    }
  }

  function renderLockPopover() {
    var pop = document.getElementById('lock-popover');
    if (!pop) return;
    var cnt = countActiveLocks();
    pop.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:7px;">' +
        '<strong style="font-size:11.5px;color:var(--accent);">🔒 Quick Lock Controls</strong>' +
        '<button class="icon-btn" id="lk-pop-close" style="width:22px;height:22px;font-size:11px;">✕</button>' +
      '</div>' +
      '<label class="toggle-row" style="font-size:11.5px;padding:4px 0;cursor:pointer;">' +
        '<input type="checkbox" id="lk-all-openings"' + (lockState.allOpenings ? ' checked' : '') + ' />' +
        '<span>Lock All Openings (Windows &amp; Doors)</span>' +
      '</label>' +
      '<label class="toggle-row" style="font-size:11.5px;padding:4px 0;cursor:pointer;">' +
        '<input type="checkbox" id="lk-all-furniture"' + (lockState.allFurniture ? ' checked' : '') + ' />' +
        '<span>Lock All Furniture &amp; Fixtures</span>' +
      '</label>' +
      '<div style="font-size:10px;color:var(--muted);margin:4px 0 7px;line-height:1.35;">' +
        'Tip: Select any furniture piece, window, door, or outlet to lock it individually.' +
      '</div>' +
      '<button class="mini-btn" id="lk-unlock-all" style="width:100%;"' + (cnt === 0 ? ' disabled' : '') + '>🔓 Unlock Everything' + (cnt > 0 ? (' (' + cnt + ')') : '') + '</button>';

    document.getElementById('lk-pop-close').onclick = function() { pop.classList.remove('show'); };
    document.getElementById('lk-all-openings').onchange = function() {
      setGlobalLocks({ allOpenings: this.checked }, this.checked ? 'Lock All Openings' : 'Unlock All Openings');
      if (TV.showToast) TV.showToast(this.checked ? '🔒 All windows & doors locked' : '🔓 Openings unlocked');
    };
    document.getElementById('lk-all-furniture').onchange = function() {
      setGlobalLocks({ allFurniture: this.checked }, this.checked ? 'Lock All Furniture' : 'Unlock All Furniture');
      if (TV.showToast) TV.showToast(this.checked ? '🔒 All furniture & fixtures locked' : '🔓 Furniture unlocked');
    };
    document.getElementById('lk-unlock-all').onclick = function() {
      unlockEverything();
    };
  }

  function wireControls() {
    var uBtn = document.getElementById('btn-hist-undo');
    var rBtn = document.getElementById('btn-hist-redo');
    var lkBtn = document.getElementById('btn-lock-menu');
    var pop = document.getElementById('lock-popover');

    if (uBtn && !uBtn._wired) { uBtn._wired = true; uBtn.addEventListener('click', undo); }
    if (rBtn && !rBtn._wired) { rBtn._wired = true; rBtn.addEventListener('click', redo); }
    if (lkBtn && pop && !lkBtn._wired) {
      lkBtn._wired = true;
      lkBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        var viewsPop = document.getElementById('cam-views-popover');
        if (viewsPop) viewsPop.classList.remove('show');
        var opening = !pop.classList.contains('show');
        pop.classList.toggle('show', opening);
        if (opening) renderLockPopover();
      });
      document.addEventListener('click', function(e) {
        if (!pop.classList.contains('show')) return;
        if (!pop.contains(e.target) && e.target !== lkBtn && !lkBtn.contains(e.target)) {
          pop.classList.remove('show');
        }
      });
    }

    // Keyboard shortcuts: Ctrl+Z / Cmd+Z (Undo), Ctrl+Y / Cmd+Shift+Z (Redo), Delete/Backspace (Delete unlocked selection)
    if (!window._tvHistoryKeyWired) {
      window._tvHistoryKeyWired = true;
      document.addEventListener('keydown', function(e) {
        var tag = document.activeElement && document.activeElement.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (document.activeElement && document.activeElement.isContentEditable)) {
          return;
        }
        if (!isCustomActive() || isReadOnlyShare()) return;
        var mod = e.ctrlKey || e.metaKey;
        var key = String(e.key || '').toLowerCase();
        if (mod && key === 'z' && !e.shiftKey) {
          if (undoStack.length) { e.preventDefault(); undo(); }
          return;
        }
        if ((mod && key === 'y') || (mod && key === 'z' && e.shiftKey)) {
          if (redoStack.length) { e.preventDefault(); redo(); }
          return;
        }
        if (key === 'delete' || key === 'backspace') {
          if (TV.Planner && TV.Planner.deleteSelectedIfUnlocked && TV.Planner.deleteSelectedIfUnlocked()) {
            e.preventDefault();
          } else if (TV.RoomEditor && TV.RoomEditor.deleteSelectedIfUnlocked && TV.RoomEditor.deleteSelectedIfUnlocked()) {
            e.preventDefault();
          } else if (TV.Electrical && TV.Electrical.deleteSelectedIfUnlocked && TV.Electrical.deleteSelectedIfUnlocked()) {
            e.preventDefault();
          }
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireControls);
  else wireControls();

  if (TV.onRoomChange) {
    TV.onRoomChange(function() { setTimeout(syncUI, 0); });
  }

  TV.History = {
    resetForProject: resetForProject,
    captureSnapshot: captureSnapshot,
    commit: commit,
    undo: undo,
    redo: redo,
    isRestoring: function() { return isRestoring; },
    canUndo: function() { return undoStack.length > 0; },
    canRedo: function() { return redoStack.length > 0; },
    getUndoStack: function() { return undoStack.slice(); },
    getRedoStack: function() { return redoStack.slice(); },
    isAllOpeningsLocked: function() { return isReadOnlyShare() || !!lockState.allOpenings; },
    isAllFurnitureLocked: function() { return isReadOnlyShare() || !!lockState.allFurniture; },
    getLocks: function() { return { allOpenings: !!lockState.allOpenings, allFurniture: !!lockState.allFurniture }; },
    setGlobalLocks: setGlobalLocks,
    unlockEverything: unlockEverything,
    notifyLockedToast: notifyLockedToast,
    syncUI: syncUI
  };
})();
