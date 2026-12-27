(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.Planner || !TV.Catalog) return;
  var Planner = TV.Planner;
  var Catalog = TV.Catalog;

  var ACTIVE_PROFILE_KEY = 'timms_vision_active_profile_v1';
  var LOCAL_PROFILES_KEY = 'timms_vision_profiles_store_v1';
  var AI_SETTINGS_KEY = 'timms_vision_ai_settings_v1';

  var PROFILE_COLORS = ['#38bdf8', '#f472b6', '#34d399', '#f59e0b', '#a78bfa', '#fb7185'];

  var profileIndex = [
    { id: 'montgomery', name: 'Montgomery', color: '#38bdf8' },
    { id: 'wife', name: 'Wife', color: '#f472b6' }
  ];
  var activeProfile = null;
  var activeProjectId = null;
  var cloudMode = 'local'; // 'cloud' | 'locked' | 'local'
  var saveTimer = null;
  var isApplyingProject = false;

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function slugifyId(raw) {
    return String(raw || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || ('user-' + Date.now());
  }

  function getSavedPasscode() {
    try {
      var s = JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || 'null');
      return (s && s.passcode) ? String(s.passcode).trim() : '';
    } catch (e) {
      return '';
    }
  }

  function defaultPorchProject() {
    var now = new Date().toISOString();
    return {
      id: 'porch-default',
      name: 'My Porch (Default)',
      type: 'porch',
      roomDims: { w: 161.5, d: 141.75, h: 92 },
      stage: 'framing',
      colors: {
        siding: '#d5dce3',
        exttrim: '#f8fafc',
        bead: '#f4f1ea',
        inttrim: '#ffffff',
        floorMode: 'stain',
        floorStain: '#9a683a',
        stainOpacity: 55,
        floorPaint: '#64748b'
      },
      doorSwings: { french: 'inswing', masonite: 'inswing' },
      items: [],
      createdAt: now,
      updatedAt: now
    };
  }

  function makeInitialProfile(meta) {
    var proj = defaultPorchProject();
    return {
      id: meta.id,
      name: meta.name,
      color: meta.color || '#38bdf8',
      activeProjectId: proj.id,
      projects: [proj],
      customItems: [],
      updatedAt: new Date().toISOString()
    };
  }

  // ---- Local Fallback Store ----
  function loadLocalStore() {
    try {
      var raw = JSON.parse(localStorage.getItem(LOCAL_PROFILES_KEY) || 'null');
      if (raw && typeof raw === 'object' && Array.isArray(raw.index) && raw.profiles) {
        return raw;
      }
    } catch (e) {}
    var idx = [
      { id: 'montgomery', name: 'Montgomery', color: '#38bdf8' },
      { id: 'wife', name: 'Wife', color: '#f472b6' }
    ];
    var map = {};
    idx.forEach(function(m) { map[m.id] = makeInitialProfile(m); });
    return { index: idx, profiles: map };
  }

  function saveLocalStore(storeObj) {
    try { localStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(storeObj)); } catch (e) {}
  }

  function persistActiveToLocal() {
    if (!activeProfile) return;
    var st = loadLocalStore();
    st.index = profileIndex.slice();
    st.profiles[activeProfile.id] = JSON.parse(JSON.stringify(activeProfile));
    saveLocalStore(st);
    try { localStorage.setItem(ACTIVE_PROFILE_KEY, activeProfile.id); } catch (e) {}
  }

  // ---- Cloud Sync (Netlify Blobs Function) ----
  function callCloud(payload) {
    var passcode = getSavedPasscode();
    var headers = { 'Content-Type': 'application/json' };
    if (passcode) headers['x-app-passcode'] = passcode;
    return fetch('/.netlify/functions/projects', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(Object.assign({}, payload, { passcode: passcode }))
    }).then(function(r) {
      return r.json().catch(function() { return null; }).then(function(data) {
        return { status: r.status, ok: r.ok, data: data };
      });
    });
  }

  function getActiveProject() {
    if (!activeProfile || !Array.isArray(activeProfile.projects)) return null;
    for (var i = 0; i < activeProfile.projects.length; i++) {
      if (activeProfile.projects[i].id === activeProjectId) return activeProfile.projects[i];
    }
    return activeProfile.projects[0] || null;
  }

  function snapshotCurrentProjectIntoProfile() {
    if (isApplyingProject || !activeProfile) return;
    var proj = getActiveProject();
    if (!proj) return;
    var finish = TV.getFinishState ? TV.getFinishState() : null;
    if (finish) {
      proj.stage = finish.stage;
      proj.colors = finish.colors;
    }
    proj.items = Planner.getItems();
    proj.doorSwings = Planner.getDoorSwings ? Planner.getDoorSwings() : proj.doorSwings;
    proj.updatedAt = new Date().toISOString();
    activeProfile.activeProjectId = proj.id;
    activeProfile.customItems = Catalog.loadCustomItems();
    activeProfile.updatedAt = proj.updatedAt;
    persistActiveToLocal();
  }

  function syncProfileToCloud(showNotify) {
    if (!activeProfile) return Promise.resolve();
    snapshotCurrentProjectIntoProfile();
    return callCloud({
      action: 'save_profile',
      profileId: activeProfile.id,
      profile: activeProfile
    }).then(function(res) {
      if (res.ok && res.data && res.data.ok) {
        cloudMode = 'cloud';
        if (Array.isArray(res.data.profiles)) profileIndex = res.data.profiles;
        persistActiveToLocal();
        renderProjectsTab();
        if (showNotify && TV.showToast) TV.showToast('Saved "' + activeProfile.name + '" to cloud');
      } else if (res.status === 401 || (res.data && res.data.unauthorized)) {
        cloudMode = 'locked';
        renderProjectsTab();
        if (showNotify && TV.showToast) TV.showToast('Saved locally (enter passcode in AI Studio for cloud sync)');
      } else {
        cloudMode = 'local';
        renderProjectsTab();
        if (showNotify && TV.showToast) TV.showToast('Saved locally');
      }
    }).catch(function() {
      cloudMode = 'local';
      renderProjectsTab();
      if (showNotify && TV.showToast) TV.showToast('Saved locally');
    });
  }

  function scheduleAutoSave() {
    if (isApplyingProject || !activeProfile) return;
    snapshotCurrentProjectIntoProfile();
    renderProjectsTab();
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function() {
      syncProfileToCloud(false);
    }, 1200);
  }

  // ---- Apply a Project to the Live 3D Scene ----
  function applyProjectToScene(proj, silent) {
    if (!proj) return;
    isApplyingProject = true;
    try {
      activeProjectId = proj.id;
      if (activeProfile) activeProfile.activeProjectId = proj.id;

      // Switch 3D room geometry (verified Porch vs Custom Room)
      if (TV.setRoomMode) {
        if (proj.type === 'custom') {
          var rd = proj.roomDims || { w: 144, d: 120, h: 96 };
          TV.setRoomMode({ type: 'custom', w: rd.w, d: rd.d, h: rd.h });
        } else {
          TV.setRoomMode({ type: 'porch' });
        }
      }

      // Restore build stage & paint/stain finishes (for Porch projects)
      if (proj.type !== 'custom' && TV.applyFinishState) {
        TV.applyFinishState({ stage: proj.stage || 'framing', colors: proj.colors });
      }

      // Restore placed furniture & door swing directions
      Planner.loadProjectState(proj.items || [], proj.doorSwings || { french: 'inswing', masonite: 'inswing' });
      persistActiveToLocal();
    } finally {
      isApplyingProject = false;
    }
    renderProjectsTab();
    if (!silent && TV.showToast) TV.showToast('Opened "' + proj.name + '"');
  }

  function updateProfilePill() {
    var nameEl = document.getElementById('profile-pill-name');
    var dotEl = document.getElementById('profile-pill-dot');
    if (nameEl && activeProfile) nameEl.textContent = activeProfile.name;
    if (dotEl && activeProfile) dotEl.style.background = activeProfile.color || '#38bdf8';
  }

  function activateProfileObject(prof, silent) {
    if (!prof || typeof prof !== 'object') return;
    if (!Array.isArray(prof.projects) || !prof.projects.length) {
      prof.projects = [defaultPorchProject()];
    }
    activeProfile = prof;
    if (!profileIndex.some(function(p) { return p.id === prof.id; })) {
      profileIndex.push({ id: prof.id, name: prof.name, color: prof.color || '#38bdf8' });
    }
    Catalog.setCustomItems(Array.isArray(prof.customItems) ? prof.customItems : []);
    Planner.refreshCatalog();
    updateProfilePill();

    var targetProj = null;
    for (var i = 0; i < prof.projects.length; i++) {
      if (prof.projects[i].id === prof.activeProjectId) { targetProj = prof.projects[i]; break; }
    }
    applyProjectToScene(targetProj || prof.projects[0], silent);
  }

  function switchProfile(profileId, metaHint) {
    // Save current profile before switching
    if (activeProfile && activeProfile.id !== profileId) {
      snapshotCurrentProjectIntoProfile();
      syncProfileToCloud(false);
    }

    var local = loadLocalStore();
    return callCloud({
      action: 'get_profile',
      profileId: profileId,
      name: metaHint && metaHint.name,
      color: metaHint && metaHint.color
    }).then(function(res) {
      if (res.ok && res.data && res.data.ok && res.data.profile) {
        cloudMode = 'cloud';
        if (Array.isArray(res.data.profiles)) profileIndex = res.data.profiles;
        activateProfileObject(res.data.profile, false);
        return;
      }
      if (res.status === 401 || (res.data && res.data.unauthorized)) {
        cloudMode = 'locked';
      } else {
        cloudMode = 'local';
      }
      var localProf = local.profiles[profileId];
      if (!localProf) {
        var meta = metaHint || profileIndex.find(function(p) { return p.id === profileId; }) || {
          id: slugifyId(profileId), name: profileId, color: '#38bdf8'
        };
        localProf = makeInitialProfile(meta);
      }
      activateProfileObject(localProf, false);
    }).catch(function() {
      cloudMode = 'local';
      var localProf = local.profiles[profileId];
      if (!localProf) {
        var meta = metaHint || profileIndex.find(function(p) { return p.id === profileId; }) || {
          id: slugifyId(profileId), name: profileId, color: '#38bdf8'
        };
        localProf = makeInitialProfile(meta);
      }
      activateProfileObject(localProf, false);
    });
  }

  // ---- Profile Switcher Modal (#profile-modal) ----
  function openProfileModal() {
    var modal = document.getElementById('profile-modal');
    if (!modal) return;
    var syncLabel = cloudMode === 'cloud'
      ? '<span style="color:#4ade80;">☁ Cloud Synced (Netlify)</span>'
      : cloudMode === 'locked'
        ? '<span style="color:#fbbf24;">🔒 Local Only (Enter invite passcode for cloud sync)</span>'
        : '<span style="color:#38bdf8;">💾 Saved Locally</span>';

    var tiles = profileIndex.map(function(p) {
      var isCur = activeProfile && activeProfile.id === p.id;
      return (
        '<div class="profile-tile' + (isCur ? ' active' : '') + '" data-pid="' + escHtml(p.id) + '">' +
          '<div style="display:flex;align-items:center;gap:7px;min-width:0;">' +
            '<span class="profile-dot" style="background:' + escHtml(p.color || '#38bdf8') + ';width:10px;height:10px;"></span>' +
            '<span style="font-weight:700;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml(p.name) + '</span>' +
          '</div>' +
          (isCur ? '<span class="proj-badge porch">Active</span>' : '') +
        '</div>'
      );
    }).join('');

    modal.innerHTML =
      '<div class="modal-card">' +
        '<div class="modal-head">' +
          '<h3>Switch User Profile</h3>' +
          '<button class="icon-btn" id="prof-close">✕</button>' +
        '</div>' +
        '<div style="font-size:11px;color:var(--muted);margin-bottom:8px;">' +
          'Each profile keeps its own projects, furniture layouts, and custom items—starting with <strong>My Porch</strong> as the default project.<br />' + syncLabel +
        '</div>' +
        '<div class="profile-grid" id="prof-grid">' + tiles + '</div>' +
        '<div class="section-title" style="margin-top:10px;">Add New Profile</div>' +
        '<div class="mini-row">' +
          '<input type="text" class="text-input" id="new-prof-name" placeholder="Name (e.g. Sarah, Kids)..." />' +
          '<input type="color" id="new-prof-color" value="' + PROFILE_COLORS[profileIndex.length % PROFILE_COLORS.length] + '" style="width:34px;height:30px;border:1px solid var(--btn-border);border-radius:5px;background:none;cursor:pointer;" />' +
          '<button class="mini-btn primary" id="btn-add-prof" style="flex:0 0 auto;">Add</button>' +
        '</div>' +
        (activeProfile ? (
          '<div class="mini-row" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--panel-border);">' +
            '<button class="mini-btn" id="btn-rename-prof">Rename "' + escHtml(activeProfile.name) + '"</button>' +
            (profileIndex.length > 1 ? '<button class="mini-btn danger" id="btn-del-prof">Delete Profile</button>' : '') +
          '</div>'
        ) : '') +
      '</div>';

    modal.classList.add('show');
    document.getElementById('prof-close').onclick = function() { modal.classList.remove('show'); };

    document.getElementById('prof-grid').onclick = function(e) {
      var tile = e.target.closest('.profile-tile');
      if (!tile) return;
      var pid = tile.getAttribute('data-pid');
      modal.classList.remove('show');
      if (!activeProfile || activeProfile.id !== pid) {
        switchProfile(pid).then(function() {
          if (TV.showToast && activeProfile) TV.showToast('Switched to ' + activeProfile.name + '\'s profile');
        });
      }
    };

    document.getElementById('btn-add-prof').onclick = function() {
      var name = document.getElementById('new-prof-name').value.trim();
      var color = document.getElementById('new-prof-color').value || '#38bdf8';
      if (!name) {
        if (TV.showToast) TV.showToast('Enter a profile name');
        return;
      }
      var id = slugifyId(name);
      if (profileIndex.some(function(p) { return p.id === id; })) {
        id = id + '-' + Math.floor(Math.random() * 90 + 10);
      }
      var meta = { id: id, name: name, color: color };
      profileIndex.push(meta);
      var fresh = makeInitialProfile(meta);
      modal.classList.remove('show');
      if (activeProfile) snapshotCurrentProjectIntoProfile();
      activateProfileObject(fresh, true);
      syncProfileToCloud(false);
      if (TV.showToast) TV.showToast('Created profile "' + name + '" with My Porch');
    };

    var renBtn = document.getElementById('btn-rename-prof');
    if (renBtn) {
      renBtn.onclick = function() {
        var next = window.prompt('Rename profile:', activeProfile.name);
        if (!next || !next.trim()) return;
        activeProfile.name = next.trim().slice(0, 40);
        for (var i = 0; i < profileIndex.length; i++) {
          if (profileIndex[i].id === activeProfile.id) profileIndex[i].name = activeProfile.name;
        }
        updateProfilePill();
        syncProfileToCloud(true);
        modal.classList.remove('show');
      };
    }

    var delBtn = document.getElementById('btn-del-prof');
    if (delBtn) {
      delBtn.onclick = function() {
        if (profileIndex.length <= 1) return;
        if (!window.confirm('Delete profile "' + activeProfile.name + '" and all its projects?')) return;
        var delId = activeProfile.id;
        profileIndex = profileIndex.filter(function(p) { return p.id !== delId; });
        var st = loadLocalStore();
        delete st.profiles[delId];
        st.index = profileIndex.slice();
        saveLocalStore(st);
        callCloud({ action: 'delete_profile', profileId: delId }).catch(function() {});
        modal.classList.remove('show');
        switchProfile(profileIndex[0].id);
      };
    }
  }

  // ---- Projects Tab UI (#tab-projects) ----
  function renderProjectsTab() {
    var root = document.getElementById('tab-projects');
    if (!root || !activeProfile) return;

    var curProj = getActiveProject();
    var syncDotColor = cloudMode === 'cloud' ? '#22c55e' : (cloudMode === 'locked' ? '#f59e0b' : '#38bdf8');
    var syncText = cloudMode === 'cloud' ? 'Cloud Synced' : (cloudMode === 'locked' ? 'Local (Locked)' : 'Local Mode');

    var cardsHtml = activeProfile.projects.map(function(proj) {
      var isAct = curProj && curProj.id === proj.id;
      var dimStr = proj.type === 'custom'
        ? (Math.round(proj.roomDims.w) + '"×' + Math.round(proj.roomDims.d) + '"×' + Math.round(proj.roomDims.h) + '"')
        : 'Porch 161.5"×141.75"';
      var count = Array.isArray(proj.items) ? proj.items.length : 0;
      return (
        '<div class="proj-card' + (isAct ? ' active' : '') + '" data-proj-id="' + escHtml(proj.id) + '">' +
          '<div class="proj-card-head">' +
            '<span class="proj-card-title" title="' + escHtml(proj.name) + '">' + escHtml(proj.name) + '</span>' +
            '<span class="proj-badge' + (proj.type !== 'custom' ? ' porch' : '') + '">' + (proj.type === 'custom' ? 'Custom' : 'Porch') + '</span>' +
          '</div>' +
          '<div class="proj-meta">' + escHtml(dimStr) + ' • ' + count + ' item' + (count === 1 ? '' : 's') + (isAct ? ' • <strong>Active</strong>' : '') + '</div>' +
          '<div class="mini-row">' +
            (isAct ? '<button class="mini-btn primary" data-act="save">Save</button>' : '<button class="mini-btn primary" data-act="open">Open</button>') +
            '<button class="mini-btn" data-act="clone">Clone</button>' +
            '<button class="mini-btn" data-act="rename">Rename</button>' +
            (activeProfile.projects.length > 1 ? '<button class="mini-btn danger" data-act="delete" style="flex:0 0 auto;">×</button>' : '') +
          '</div>' +
        '</div>'
      );
    }).join('');

    root.innerHTML =
      '<div class="ai-status">' +
        '<span class="ai-badge">' +
          '<span class="profile-dot" style="background:' + escHtml(activeProfile.color || '#38bdf8') + '"></span>' +
          escHtml(activeProfile.name) +
          ' <span style="font-weight:400;color:var(--muted);font-size:10px;">(' +
            '<span style="color:' + syncDotColor + ';">●</span> ' + syncText +
          ')</span>' +
        '</span>' +
        '<button class="mini-btn" id="proj-switch-prof" style="flex:0 0 auto;padding:3px 8px;">Switch</button>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">New Project</div>' +
        '<input type="text" class="text-input" id="new-proj-name" placeholder="Project name (e.g. Playroom, Bedroom)..." />' +
        '<div class="door-cfg-row" style="margin-top:6px;"><label>Starting Room</label>' +
          '<select class="select-input" id="new-proj-type">' +
            '<option value="porch">My Porch (161-1/2" × 141-3/4")</option>' +
            '<option value="custom">Custom Room (W" × D" × H")</option>' +
          '</select>' +
        '</div>' +
        '<div id="custom-room-dims" style="display:none;margin-top:6px;">' +
          '<div class="ai-chips" style="margin:0 0 6px;">' +
            '<button class="ai-chip" data-rpreset="144,120,96">12\'×10\' Room</button>' +
            '<button class="ai-chip" data-rpreset="168,144,96">14\'×12\' Living</button>' +
            '<button class="ai-chip" data-rpreset="192,144,96">16\'×12\' Playroom</button>' +
          '</div>' +
          '<div class="dim-grid">' +
            '<div class="dim-field">Width "<input type="number" id="new-rm-w" min="48" max="480" value="144" /></div>' +
            '<div class="dim-field">Depth "<input type="number" id="new-rm-d" min="48" max="480" value="120" /></div>' +
            '<div class="dim-field">Height "<input type="number" id="new-rm-h" min="72" max="144" value="96" /></div>' +
          '</div>' +
        '</div>' +
        '<div class="mini-row" style="margin-top:7px;">' +
          '<button class="mini-btn primary" id="btn-create-proj">+ Create Project</button>' +
          '<button class="mini-btn" id="btn-sync-cloud" style="flex:0 0 auto;">↻ Sync</button>' +
        '</div>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">' + escHtml(activeProfile.name) + '\'s Projects (' + activeProfile.projects.length + ')</div>' +
        '<div class="proj-list" id="proj-list">' + cardsHtml + '</div>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">Profile Backup</div>' +
        '<div class="mini-row">' +
          '<button class="mini-btn" id="btn-exp-prof">Export Profile</button>' +
          '<button class="mini-btn" id="btn-imp-prof">Import Profile</button>' +
          '<input type="file" id="imp-prof-file" accept=".json,application/json" style="display:none;" />' +
        '</div>' +
      '</div>';

    document.getElementById('proj-switch-prof').onclick = openProfileModal;

    var typeSel = document.getElementById('new-proj-type');
    var dimsWrap = document.getElementById('custom-room-dims');
    typeSel.onchange = function() {
      dimsWrap.style.display = this.value === 'custom' ? 'block' : 'none';
    };

    dimsWrap.querySelectorAll('.ai-chip').forEach(function(chip) {
      chip.onclick = function() {
        var pts = this.getAttribute('data-rpreset').split(',');
        document.getElementById('new-rm-w').value = pts[0];
        document.getElementById('new-rm-d').value = pts[1];
        document.getElementById('new-rm-h').value = pts[2];
      };
    });

    document.getElementById('btn-create-proj').onclick = function() {
      snapshotCurrentProjectIntoProfile();
      var pType = typeSel.value;
      var rawName = document.getElementById('new-proj-name').value.trim();
      var now = new Date().toISOString();
      var newProj;
      if (pType === 'custom') {
        var rw = Math.max(48, Math.min(480, Number(document.getElementById('new-rm-w').value) || 144));
        var rd = Math.max(48, Math.min(480, Number(document.getElementById('new-rm-d').value) || 120));
        var rh = Math.max(72, Math.min(144, Number(document.getElementById('new-rm-h').value) || 96));
        newProj = {
          id: 'proj-' + Date.now(),
          name: rawName || ('Custom Room (' + Math.round(rw / 12) + "'×" + Math.round(rd / 12) + "')"),
          type: 'custom',
          roomDims: { w: rw, d: rd, h: rh },
          stage: 'finished',
          colors: null,
          doorSwings: { french: 'inswing', masonite: 'inswing' },
          items: [],
          createdAt: now,
          updatedAt: now
        };
      } else {
        newProj = defaultPorchProject();
        newProj.id = 'proj-' + Date.now();
        newProj.name = rawName || ('Porch Design ' + (activeProfile.projects.length + 1));
      }
      activeProfile.projects.unshift(newProj);
      applyProjectToScene(newProj, false);
      syncProfileToCloud(false);
    };

    document.getElementById('btn-sync-cloud').onclick = function() {
      syncProfileToCloud(true);
    };

    document.getElementById('proj-list').onclick = function(e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var card = btn.closest('.proj-card');
      var pid = card ? card.getAttribute('data-proj-id') : '';
      var act = btn.getAttribute('data-act');
      var target = null;
      for (var i = 0; i < activeProfile.projects.length; i++) {
        if (activeProfile.projects[i].id === pid) { target = activeProfile.projects[i]; break; }
      }
      if (!target) return;

      if (act === 'save') {
        syncProfileToCloud(true);
      } else if (act === 'open') {
        snapshotCurrentProjectIntoProfile();
        applyProjectToScene(target, false);
        syncProfileToCloud(false);
      } else if (act === 'clone') {
        snapshotCurrentProjectIntoProfile();
        var copy = JSON.parse(JSON.stringify(target));
        copy.id = 'proj-' + Date.now();
        copy.name = target.name + ' (Copy)';
        copy.createdAt = new Date().toISOString();
        copy.updatedAt = copy.createdAt;
        activeProfile.projects.unshift(copy);
        applyProjectToScene(copy, false);
        syncProfileToCloud(false);
      } else if (act === 'rename') {
        var next = window.prompt('Rename project:', target.name);
        if (!next || !next.trim()) return;
        target.name = next.trim().slice(0, 60);
        target.updatedAt = new Date().toISOString();
        persistActiveToLocal();
        renderProjectsTab();
        syncProfileToCloud(false);
      } else if (act === 'delete') {
        if (activeProfile.projects.length <= 1) return;
        if (!window.confirm('Delete project "' + target.name + '"?')) return;
        activeProfile.projects = activeProfile.projects.filter(function(p) { return p.id !== pid; });
        if (activeProjectId === pid) {
          applyProjectToScene(activeProfile.projects[0], true);
        } else {
          renderProjectsTab();
        }
        syncProfileToCloud(false);
      }
    };

    document.getElementById('btn-exp-prof').onclick = function() {
      snapshotCurrentProjectIntoProfile();
      var blob = new Blob([JSON.stringify(activeProfile, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'timms-vision-profile-' + activeProfile.id + '.json';
      a.click();
      setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
    };
    document.getElementById('btn-imp-prof').onclick = function() {
      document.getElementById('imp-prof-file').click();
    };
    document.getElementById('imp-prof-file').onchange = function() {
      var f = this.files && this.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function() {
        try {
          var obj = JSON.parse(String(reader.result));
          if (!obj || !Array.isArray(obj.projects) || !obj.projects.length) throw new Error('bad');
          obj.id = activeProfile.id;
          obj.name = activeProfile.name;
          obj.color = activeProfile.color;
          activateProfileObject(obj, false);
          syncProfileToCloud(true);
        } catch (err) {
          if (TV.showToast) TV.showToast('Invalid profile JSON file');
        }
      };
      reader.readAsText(f);
      this.value = '';
    };
  }

  // ---- Wire Events & Boot ----
  var pillBtn = document.getElementById('profile-pill-btn');
  if (pillBtn) pillBtn.addEventListener('click', openProfileModal);

  var profModal = document.getElementById('profile-modal');
  if (profModal) {
    profModal.addEventListener('click', function(e) {
      if (e.target === profModal) profModal.classList.remove('show');
    });
  }

  if (Planner.onChange) {
    Planner.onChange(scheduleAutoSave);
  }

  // Boot: load last remembered profile locally immediately, then hydrate from Netlify Blobs if available
  var initStore = loadLocalStore();
  profileIndex = initStore.index;
  var savedPid = '';
  try { savedPid = localStorage.getItem(ACTIVE_PROFILE_KEY) || ''; } catch (e) {}
  if (!savedPid || !profileIndex.some(function(p) { return p.id === savedPid; })) {
    savedPid = profileIndex[0].id;
  }
  var initialProf = initStore.profiles[savedPid] || makeInitialProfile(profileIndex[0]);
  activateProfileObject(initialProf, true);

  // Background cloud sync on load
  callCloud({ action: 'get_profile', profileId: savedPid }).then(function(res) {
    if (res.ok && res.data && res.data.ok && res.data.profile) {
      cloudMode = 'cloud';
      if (Array.isArray(res.data.profiles)) profileIndex = res.data.profiles;
      // Only overwrite local if cloud profile is newer or local has no items yet
      var cloudTime = Date.parse(res.data.profile.updatedAt || 0) || 0;
      var localTime = Date.parse(activeProfile.updatedAt || 0) || 0;
      var localEmpty = activeProfile.projects.length === 1 && (!activeProfile.projects[0].items || activeProfile.projects[0].items.length === 0);
      if (cloudTime > localTime || localEmpty) {
        activateProfileObject(res.data.profile, true);
      } else {
        renderProjectsTab();
      }
    } else if (res.status === 401 || (res.data && res.data.unauthorized)) {
      cloudMode = 'locked';
      renderProjectsTab();
    }
  }).catch(function() {
    cloudMode = 'local';
    renderProjectsTab();
  });

  TV.Projects = {
    openProfileModal: openProfileModal,
    switchProfile: switchProfile,
    syncNow: function() { return syncProfileToCloud(true); },
    getActiveProfile: function() { return activeProfile; },
    getActiveProject: getActiveProject
  };
})();
