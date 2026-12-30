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

  // Auth & ?setup= / ?join= / ?code= handling is now owned by auth-ui.js (HttpOnly session cookies)

  // Unauthenticated / offline fallback starts with a single private local space (never exposes other people's names)
  var profileIndex = [
    { id: 'my-space', name: 'My Space', color: '#38bdf8' }
  ];
  var activeProfile = null;
  var activeProjectId = null;
  var userRole = 'local'; // 'admin' | 'member' | 'local'
  var memberProfileId = null;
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

  function getSavedAuth() {
    try {
      var s = JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || 'null');
      return {
        passcode: (s && s.passcode) ? String(s.passcode).trim() : '',
        inviteToken: (s && s.inviteToken) ? String(s.inviteToken).trim() : ''
      };
    } catch (e) {
      return { passcode: '', inviteToken: '' };
    }
  }

  function defaultPorchProject() {
    var now = new Date().toISOString();
    return {
      id: 'porch-default',
      name: 'My Porch (Legacy Ref)',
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
      electrical: { devices: [], runs: [], showOverlay: true },
      createdAt: now,
      updatedAt: now
    };
  }

  // Native Unified-Engine My Porch 2.0 Project (exact American Craftsman 50 Series ROs + Post-Frame Infill + 84" Laser Datum)
  function buildPorch2Project(nowOverride, customId) {
    var now = nowOverride || new Date().toISOString();
    return {
      id: customId || 'my-porch-v2',
      name: 'My Porch 2.0',
      type: 'custom',
      isPorchV2: true,
      roomDims: { w: 161.5, d: 141.75, h: 92 },
      roomSpec: {
        w: 161.5, d: 141.75, h: 92,
        rootRoomName: 'My Porch 2.0',
        shape: 'rectangle',
        cutout: null,
        wallMaterial: 'beadboard',
        wallColor: '#f4f1ea',
        trimColor: '#ffffff',
        trimFinishes: {
          trimColor: '#ffffff', trimStyle: 'painted',
          doorColor: '#f8fafc', doorStyle: 'painted',
          windowFrameColor: '#ffffff', windowFrameStyle: 'painted', windowFramePreset: 'white'
        },
        floorType: 'plywood',
        floorColor: '#9a683a',
        accentWall: null,
        openings: [
          // House Wall (-Z): 48-3/8" solid + 65-1/2" 9-pane French Double Doors + 47-5/8" solid
          { wall: 'back',  type: 'french-door', style: '9-pane', w: 65.5,   h: 81,    sillY: 0,     offset: 0.375,   swing: 'in',  hinge: 'left',  label: '9-Pane French Doors' },
          // Main Wall (+Z): 3x American Craftsman 50 Series 4040 Sliders (48-1/2" x 47-1/2" RO, sill 47-1/2" down from 84" laser)
          { wall: 'front', type: 'window', winStyle: 'slider',      w: 48.5,   h: 47.5,  sillY: 36.5,  offset: -53.5,   label: '4040 Slider (Left)' },
          { wall: 'front', type: 'window', winStyle: 'slider',      w: 48.5,   h: 47.5,  sillY: 36.5,  offset: 0,       label: '4040 Slider (Center)' },
          { wall: 'front', type: 'window', winStyle: 'slider',      w: 48.5,   h: 47.5,  sillY: 36.5,  offset: 53.5,    label: '4040 Slider (Right)' },
          // Smaller / Side Wall (-X): 3x American Craftsman 50 Series 3040 Single-Hungs (35-7/8" x 47-3/4" RO, sill 47-3/4" down from 84" laser)
          { wall: 'left',  type: 'window', winStyle: 'single-hung', w: 35.875, h: 47.75, sillY: 36.25, offset: 45.375,  label: '3040 Single-Hung (Back)' },
          { wall: 'left',  type: 'window', winStyle: 'single-hung', w: 35.875, h: 47.75, sillY: 36.25, offset: -1.875,  label: '3040 Single-Hung (Center)' },
          { wall: 'left',  type: 'window', winStyle: 'single-hung', w: 35.875, h: 47.75, sillY: 36.25, offset: -48.75,  label: '3040 Single-Hung (Front)' },
          // Door Wall (+X): 24-3/4" solid jut-out + 2x 2844 SH (31-7/8" x 51-3/4" RO, sill 51-3/4" down from 84" laser) + Masonite #27600 Full-Lite Door
          { wall: 'right', type: 'window', winStyle: 'single-hung', w: 31.875, h: 51.75, sillY: 32.25, offset: -25.4375, label: '2844 Single-Hung (Back)' },
          { wall: 'right', type: 'door',   doorStyle: 'full-lite',  w: 34,     h: 82,    sillY: 0,     offset: 13.4375,  swing: 'in', hinge: 'right', alignHeaderToLaser: true, label: 'Masonite #27600 Full-Lite Door' },
          { wall: 'right', type: 'window', winStyle: 'single-hung', w: 31.875, h: 51.75, sillY: 32.25, offset: 53.0,     label: '2844 Single-Hung (Front)' }
        ],
        partitions: [],
        zones: [],
        constructionStack: {
          framingStyle: 'post-frame',
          joistSize: '2x8',
          joistSpacing: 16,
          joistDir: 'ew',
          subfloor: 'deck-plywood',
          underlayment: 'none',
          studSize: '2x4',
          studSpacing: 16,
          wallSubstrate: 'drywall-12',
          wallSubstrateOverrides: {},
          laserDatum: { enabled: true, heightY: 84 },
          extSidingColor: '#d5dce3',
          extTrimColor: '#f8fafc',
          stage: 'finished',
          xrayOpacity: 0.28
        }
      },
      stage: 'finished',
      lightingMood: 'daylight',
      doorSwings: { french: 'inswing', masonite: 'inswing' },
      items: [],
      electrical: {
        showOverlay: true,
        devices: [
          { id: 'p2-sw-1',  roomId: 'room-1', type: 'switch-1g',       wall: 'house',   mount: 'wall',    x: -44,    z: -70.875, y: 48, affHeight: 48, label: 'Porch Entry Switch',       circuit: 'C2: 15A Lighting (14/2)',              gauge: '14/2', gfci: false, wr: false },
          { id: 'p2-gf-1',  roomId: 'room-1', type: 'gfci-20a',        wall: 'house',   mount: 'wall',    x: 56,     z: -70.875, y: 18, affHeight: 18, label: 'House Wall GFCI (20A)',    circuit: 'C4: Exterior / Porch 20A GFCI (12/2)', gauge: '12/2', gfci: true,  wr: true  },
          { id: 'p2-gf-2',  roomId: 'room-1', type: 'gfci-20a',        wall: 'main',    mount: 'wall',    x: 0,      z: 70.875,  y: 18, affHeight: 18, label: 'Main Wall Knee GFCI',      circuit: 'C4: Exterior / Porch 20A GFCI (12/2)', gauge: '12/2', gfci: true,  wr: true  },
          { id: 'p2-gf-3',  roomId: 'room-1', type: 'gfci-20a',        wall: 'smaller', mount: 'wall',    x: -80.75, z: 0,       y: 18, affHeight: 18, label: 'Smaller Wall Knee GFCI',   circuit: 'C4: Exterior / Porch 20A GFCI (12/2)', gauge: '12/2', gfci: true,  wr: true  },
          { id: 'p2-gf-4',  roomId: 'room-1', type: 'gfci-20a',        wall: 'door',    mount: 'wall',    x: 80.75,  z: -56,     y: 18, affHeight: 18, label: 'Door Wall Jut-Out GFCI',   circuit: 'C4: Exterior / Porch 20A GFCI (12/2)', gauge: '12/2', gfci: true,  wr: true  },
          { id: 'p2-sc-1',  roomId: 'room-1', type: 'wall-sconce',     wall: 'door',    mount: 'wall',    x: 80.75,  z: -6,      y: 68, affHeight: 68, label: 'Door Entry Sconce',        circuit: 'C2: 15A Lighting (14/2)',              gauge: '14/2', gfci: false, wr: true  },
          { id: 'p2-fan-1', roomId: 'room-1', type: 'ceiling-fan-box', wall: 'ceiling', mount: 'ceiling', x: 0,      z: 0,       y: 91, affHeight: 91, label: 'Porch Ceiling Fan / Light', circuit: 'C2: 15A Lighting (14/2)',              gauge: '14/3', gfci: false, wr: true  }
        ],
        runs: [
          { id: 'p2-r1', fromId: 'p2-gf-1', toId: 'p2-gf-4', gauge: '12/2', circuit: 'C4: Exterior / Porch 20A GFCI (12/2)' },
          { id: 'p2-r2', fromId: 'p2-gf-4', toId: 'p2-gf-2', gauge: '12/2', circuit: 'C4: Exterior / Porch 20A GFCI (12/2)' },
          { id: 'p2-r3', fromId: 'p2-gf-2', toId: 'p2-gf-3', gauge: '12/2', circuit: 'C4: Exterior / Porch 20A GFCI (12/2)' },
          { id: 'p2-r4', fromId: 'p2-sw-1', toId: 'p2-fan-1', gauge: '14/3', circuit: 'C2: 15A Lighting (14/2)' },
          { id: 'p2-r5', fromId: 'p2-fan-1', toId: 'p2-sc-1', gauge: '14/2', circuit: 'C2: 15A Lighting (14/2)' }
        ]
      },
      createdAt: now,
      updatedAt: now
    };
  }

  function makeInitialProfile(meta) {
    var legacy = defaultPorchProject();
    var p2 = buildPorch2Project();
    return {
      id: meta.id,
      name: meta.name,
      color: meta.color || '#38bdf8',
      zipCode: String(meta.zipCode || '').replace(/\D/g, '').slice(0, 5),
      jurisdiction: String(meta.jurisdiction || '').trim().slice(0, 80),
      activeProjectId: legacy.id,
      projects: [p2, legacy],
      customItems: [],
      updatedAt: new Date().toISOString()
    };
  }

  // ---- Local Fallback Store ----
  function loadLocalStore() {
    try {
      var raw = JSON.parse(localStorage.getItem(LOCAL_PROFILES_KEY) || 'null');
      if (raw && typeof raw === 'object' && Array.isArray(raw.index) && raw.profiles && raw.index.length) {
        return raw;
      }
    } catch (e) {}
    var idx = [{ id: 'my-space', name: 'My Space', color: '#38bdf8' }];
    return { index: idx, profiles: { 'my-space': makeInitialProfile(idx[0]) } };
  }

  function saveLocalStore(storeObj) {
    try { localStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(storeObj)); } catch (e) {}
  }

  function persistActiveToLocal() {
    if (!activeProfile) return;
    var st = loadLocalStore();
    if (userRole === 'admin') {
      st.index = profileIndex.slice();
    } else {
      // Non-admin devices only persist their own profile locally — never cache other people's profiles
      st.index = [{ id: activeProfile.id, name: activeProfile.name, color: activeProfile.color || '#38bdf8' }];
      st.profiles = {};
    }
    st.profiles[activeProfile.id] = JSON.parse(JSON.stringify(activeProfile));
    saveLocalStore(st);
    try { localStorage.setItem(ACTIVE_PROFILE_KEY, activeProfile.id); } catch (e) {}
  }

  // ---- Cloud Sync (Cloudflare KV via HttpOnly Session Cookie) ----
  function callCloud(payload) {
    return fetch('/api/projects', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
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
    if (TV.Electrical && TV.Electrical.exportState) {
      proj.electrical = TV.Electrical.exportState();
    }
    if (proj.type === 'custom' && TV.Plumbing && TV.Plumbing.exportState) {
      var plSnap = TV.Plumbing.exportState();
      proj.plumbing = plSnap.plumbing;
      proj.radiantHeat = plSnap.radiantHeat;
    }
    if (proj.type !== 'custom' && TV.getFramingConfig) {
      proj.framingConfig = TV.getFramingConfig();
    }
    if (proj.type === 'custom' && TV.getRoomSpec) {
      var curSpec = TV.getRoomSpec();
      if (curSpec) proj.roomSpec = curSpec;
    }
    if (TV.Moods && TV.Moods.getMood) {
      proj.lightingMood = TV.Moods.getMood();
    }
    if (TV.Measure && TV.Measure.exportState) {
      proj.measurements = TV.Measure.exportState();
    }
    if (proj.type === 'custom' && TV.Takeoff && TV.Takeoff.exportState) {
      proj.takeoff = TV.Takeoff.exportState();
    }
    if (TV.CameraBookmarks && TV.CameraBookmarks.exportState) {
      proj.cameraBookmarks = TV.CameraBookmarks.exportState();
    }
    if (proj.type === 'custom' && TV.History && TV.History.getLocks) {
      proj.locks = TV.History.getLocks();
      if (proj.roomSpec) proj.roomSpec.locks = proj.locks;
    }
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
        userRole = res.data.role || userRole;
        memberProfileId = res.data.memberProfileId || memberProfileId;
        if (Array.isArray(res.data.profiles)) profileIndex = res.data.profiles;
        persistActiveToLocal();
        updateProfilePill();
        renderProjectsTab();
        if (showNotify && TV.showToast) TV.showToast('Saved "' + activeProfile.name + '" to cloud');
      } else if (res.status === 401 || (res.data && res.data.unauthorized)) {
        cloudMode = 'locked';
        renderProjectsTab();
        if (showNotify && TV.showToast) TV.showToast('Saved locally (open your invite link for cloud sync)');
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

      if (TV.setRoomMode) {
        if (proj.type === 'custom') {
          var rd = proj.roomDims || { w: 144, d: 120, h: 96 };
          TV.setRoomMode({ type: 'custom', w: rd.w, d: rd.d, h: rd.h, roomSpec: proj.roomSpec || null });
        } else {
          TV.setRoomMode({ type: 'porch' });
        }
      }

      if (proj.type !== 'custom' && TV.applyFinishState) {
        TV.applyFinishState({ stage: proj.stage || 'framing', colors: proj.colors });
      }
      if (proj.type !== 'custom' && TV.setFramingConfig) {
        TV.setFramingConfig(proj.framingConfig || null);
      }

      Planner.loadProjectState(proj.items || [], proj.doorSwings || { french: 'inswing', masonite: 'inswing' });
      if (TV.Electrical && TV.Electrical.loadState) {
        TV.Electrical.loadState(proj.electrical || { devices: [], runs: [], showOverlay: true });
      }
      if (TV.Plumbing && TV.Plumbing.loadState) {
        if (proj.type === 'custom') {
          TV.Plumbing.loadState(proj.plumbing || null, proj.radiantHeat || null);
        } else {
          TV.Plumbing.loadState(null, null);
        }
      }
      if (TV.Moods && TV.Moods.setMood) {
        TV.Moods.setMood(proj.lightingMood || 'studio', true);
      }
      if (TV.Measure && TV.Measure.loadState) {
        TV.Measure.loadState(proj.measurements || { show: true, lines: [] });
      }
      if (TV.Takeoff && TV.Takeoff.loadState) {
        TV.Takeoff.loadState(proj.type === 'custom' ? (proj.takeoff || null) : null);
      }
      if (TV.CameraBookmarks && TV.CameraBookmarks.loadState) {
        TV.CameraBookmarks.loadState(proj.cameraBookmarks || []);
      }
      if (TV.RenderHistory && TV.RenderHistory.refresh) {
        setTimeout(TV.RenderHistory.refresh, 30);
      }
      persistActiveToLocal();
    } finally {
      isApplyingProject = false;
    }
    if (TV.History && TV.History.resetForProject) {
      TV.History.resetForProject(proj);
    }
    renderProjectsTab();
    if (!silent && TV.showToast) TV.showToast('Opened "' + proj.name + '"');
  }

  function updateProfilePill() {
    var nameEl = document.getElementById('profile-pill-name');
    var dotEl = document.getElementById('profile-pill-dot');
    if (nameEl && activeProfile) {
      nameEl.textContent = (userRole === 'admin' ? '👑 ' : '') + activeProfile.name;
    }
    if (dotEl && activeProfile) dotEl.style.background = activeProfile.color || '#38bdf8';
  }

  function activateProfileObject(prof, silent) {
    if (!prof || typeof prof !== 'object') return;
    if (!Array.isArray(prof.projects) || !prof.projects.length) {
      prof.projects = [buildPorch2Project(), defaultPorchProject()];
    }
    // Preserve legacy porch-default 100% untouched, just upgrade its display label to "My Porch (Legacy Ref)"
    prof.projects.forEach(function(p) {
      if (p && p.id === 'porch-default' && (!p.name || p.name === 'My Porch (Default)' || p.name === 'My Porch')) {
        p.name = 'My Porch (Legacy Ref)';
      }
    });
    // Auto-provision native "My Porch 2.0" (distinct KV ID 'my-porch-v2') once if missing (never overwrites porch-default)
    var hasPorch2 = prof.projects.some(function(p) { return p && (p.id === 'my-porch-v2' || p.isPorchV2); });
    if (!hasPorch2) {
      prof.projects.unshift(buildPorch2Project());
    }
    activeProfile = prof;
    if (userRole === 'admin') {
      if (!profileIndex.some(function(p) { return p.id === prof.id; })) {
        profileIndex.push({ id: prof.id, name: prof.name, color: prof.color || '#38bdf8' });
      }
    } else {
      profileIndex = [{ id: prof.id, name: prof.name, color: prof.color || '#38bdf8' }];
    }
    Catalog.setCustomItems(Array.isArray(prof.customItems) ? prof.customItems : []);
    Planner.refreshCatalog();
    updateProfilePill();

    if (TV.Electrical && TV.Electrical.syncProfileZipUI) {
      TV.Electrical.syncProfileZipUI();
    }
    var targetProj = null;
    for (var i = 0; i < prof.projects.length; i++) {
      if (prof.projects[i].id === prof.activeProjectId) { targetProj = prof.projects[i]; break; }
    }
    applyProjectToScene(targetProj || prof.projects[0], silent);
  }

  function switchProfile(profileId, metaHint) {
    // Only Admin can switch to another user's profile
    if (userRole === 'member' && memberProfileId && profileId !== memberProfileId) {
      if (TV.showToast) TV.showToast('Private profile — only your own projects are visible.');
      return Promise.resolve();
    }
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
        userRole = res.data.role || userRole;
        memberProfileId = res.data.memberProfileId || null;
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

  function copyShareableSignupLink() {
    callCloud({ action: 'mint_join' }).then(function(res) {
      if (!res.ok || !res.data || !res.data.joinToken) {
        if (TV.showToast) TV.showToast((res.data && res.data.error) || 'Could not generate signup link');
        return;
      }
      var url = window.location.origin + window.location.pathname + '?join=' + encodeURIComponent(res.data.joinToken);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function() {
          if (TV.showToast) TV.showToast('Copied shareable signup link!');
        }).catch(function() {
          window.prompt('Send this link to anyone to create their own private profile:', url);
        });
      } else {
        window.prompt('Send this link to anyone to create their own private profile:', url);
      }
    }).catch(function() {
      if (TV.showToast) TV.showToast('Signup links require live cloud deployment.');
    });
  }

  function triggerPWAInstall() {
    if (TV.Install && TV.Install.promptOrGuide) {
      TV.Install.promptOrGuide();
      return true;
    }
    return false;
  }

  function openJoinWelcomeModal(joinToken) {
    var modal = document.getElementById('profile-modal');
    if (!modal) return;
    var alreadyInstalled = TV.Install && TV.Install.isInstalled && TV.Install.isInstalled();

    modal.innerHTML =
      '<div class="modal-card">' +
        '<div class="modal-head">' +
          '<h3>Welcome to Timms Vision</h3>' +
          '<button class="icon-btn" id="join-close" title="Close">✕</button>' +
        '</div>' +
        '<div style="font-size:12px;color:var(--muted);line-height:1.45;margin-bottom:10px;">' +
          'Create your own private profile to design the porch (included as your starter project) or build custom 3D rooms. Your projects stay private to you.' +
        '</div>' +
        '<div class="door-cfg-row"><label>Your Name</label>' +
          '<input type="text" class="text-input" id="join-name" placeholder="e.g. Sarah, Jake..." autocomplete="given-name" />' +
        '</div>' +
        '<div class="door-cfg-row"><label>ZIP Code <span style="opacity:0.7;">(optional — for local electrical codes)</span></label>' +
          '<input type="text" class="text-input" id="join-zip" placeholder="e.g. 43215" maxlength="5" inputmode="numeric" />' +
        '</div>' +
        '<div class="color-row" style="margin:6px 0 10px;"><span>Profile Color</span>' +
          '<input type="color" id="join-color" value="#34d399" />' +
        '</div>' +
        '<div id="join-err" class="warn-pill severe" style="display:none;margin-bottom:8px;"></div>' +
        '<div class="mini-row">' +
          '<button class="mini-btn primary" id="join-submit">Create My Profile &amp; Start</button>' +
        '</div>' +
        (!alreadyInstalled
          ? '<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--panel-border);">' +
              '<div class="mini-row"><button class="mini-btn" id="join-install-btn">📲 Download as App (iPhone / Android / PC / Mac)</button></div>' +
            '</div>'
          : '') +
      '</div>';

    modal.classList.add('show');
    var nameInp = document.getElementById('join-name');
    setTimeout(function() { if (nameInp) nameInp.focus(); }, 60);
    document.getElementById('join-close').onclick = function() {
      try { sessionStorage.removeItem(PENDING_JOIN_KEY); } catch (e) {}
      modal.classList.remove('show');
    };
    var instBtn = document.getElementById('join-install-btn');
    if (instBtn) instBtn.onclick = function() { triggerPWAInstall(); };

    function doJoin() {
      var name = nameInp.value.trim();
      var color = document.getElementById('join-color').value || '#34d399';
      var zipInp = document.getElementById('join-zip');
      var zipCode = zipInp ? zipInp.value.replace(/\D/g, '').slice(0, 5) : '';
      var errEl = document.getElementById('join-err');
      if (!name) {
        errEl.textContent = 'Please enter your name to create your profile.';
        errEl.style.display = 'block';
        return;
      }
      var btn = document.getElementById('join-submit');
      btn.disabled = true;
      btn.textContent = 'Creating profile...';
      errEl.style.display = 'none';

      fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join_profile', joinToken: joinToken, name: name, color: color, zipCode: zipCode })
      }).then(function(r) {
        return r.json().catch(function() { return null; }).then(function(d) { return { ok: r.ok, data: d }; });
      }).then(function(res) {
        if (!res.ok || !res.data || !res.data.ok || !res.data.inviteToken) {
          throw new Error((res.data && res.data.error) || 'Could not create profile. Please check your invite link.');
        }
        // Save personal member invite token (and clear any admin passcode)
        var aiSet = {};
        try { aiSet = JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || '{}') || {}; } catch (e) {}
        aiSet.inviteToken = res.data.inviteToken;
        aiSet.passcode = '';
        localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(aiSet));

        cloudMode = 'cloud';
        userRole = 'member';
        memberProfileId = res.data.memberProfileId;
        profileIndex = res.data.profiles || [{ id: memberProfileId, name: name, color: color }];
        activateProfileObject(res.data.profile, true);
        try { sessionStorage.removeItem(PENDING_JOIN_KEY); } catch (e) {}
        modal.classList.remove('show');
        if (TV.showToast) TV.showToast('Welcome, ' + name + '! Your private profile is ready.');
      }).catch(function(err) {
        errEl.textContent = err && err.message ? err.message : 'Signup failed.';
        errEl.style.display = 'block';
        btn.disabled = false;
        btn.textContent = 'Create My Profile & Start';
      });
    }

    document.getElementById('join-submit').onclick = doJoin;
    nameInp.onkeydown = function(e) { if (e.key === 'Enter') { e.preventDefault(); doJoin(); } };
  }

  function copyPrivateInviteLink(pid, name, color) {
    callCloud({ action: 'mint_invite', profileId: pid, name: name, color: color }).then(function(res) {
      if (!res.ok || !res.data || !res.data.inviteToken) {
        if (TV.showToast) TV.showToast((res.data && res.data.error) || 'Could not generate invite link');
        return;
      }
      if (Array.isArray(res.data.profiles)) profileIndex = res.data.profiles;
      var url = window.location.origin + window.location.pathname + '?invite=' + encodeURIComponent(res.data.inviteToken);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function() {
          if (TV.showToast) TV.showToast('Copied private invite link for "' + (name || pid) + '"!');
        }).catch(function() {
          window.prompt('Send this private invite link to ' + (name || pid) + ':', url);
        });
      } else {
        window.prompt('Send this private invite link to ' + (name || pid) + ':', url);
      }
    }).catch(function() {
      if (TV.showToast) TV.showToast('Private invite links require live cloud deployment.');
    });
  }

  // ---- Profile Modal (#profile-modal) — Strict Admin vs Private Member View ----
  function openProfileModal() {
    var modal = document.getElementById('profile-modal');
    if (!modal || !activeProfile) return;

    var syncLabel = cloudMode === 'cloud'
      ? '<span style="color:#4ade80;">☁ Cloud Synced</span>'
      : cloudMode === 'locked'
        ? '<span style="color:#fbbf24;">🔒 Local Only (Open your invite link for cloud sync)</span>'
        : '<span style="color:#38bdf8;">💾 Saved Locally</span>';

    // Non-Admin (Member or Unauthenticated Local): NEVER show other profiles!
    if (userRole !== 'admin') {
      var myAuth = getSavedAuth();
      var hasPersonalLink = userRole === 'member' && !!myAuth.inviteToken;
      var isInstalled = TV.Install && TV.Install.isInstalled && TV.Install.isInstalled();

      modal.innerHTML =
        '<div class="modal-card">' +
          '<div class="modal-head">' +
            '<h3>My Profile</h3>' +
            '<button class="icon-btn" id="prof-close">✕</button>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:10px;padding:10px;background:rgba(30,41,59,0.75);border:1px solid var(--panel-border);border-radius:8px;margin-bottom:10px;">' +
            '<span class="profile-dot" style="background:' + escHtml(activeProfile.color || '#38bdf8') + ';width:14px;height:14px;"></span>' +
            '<div>' +
              '<div style="font-weight:700;font-size:14px;">' + escHtml(activeProfile.name) + '</div>' +
              '<div style="font-size:11px;color:var(--muted);">Private workspace • ' + syncLabel + '</div>' +
            '</div>' +
          '</div>' +
          '<div style="font-size:11px;color:var(--muted);line-height:1.4;margin-bottom:10px;">' +
            'Your projects, furniture layouts, electrical plans, and custom items are private to your profile.' +
          '</div>' +
          '<div class="door-cfg-row" style="margin-bottom:10px;"><label>ZIP Code (for local electrical &amp; NEC codes)</label>' +
            '<div class="mini-row" style="margin-top:2px;">' +
              '<input type="text" class="text-input" id="prof-zip-inp" value="' + escHtml(activeProfile.zipCode || '') + '" placeholder="5-digit US ZIP (e.g. 43215)" maxlength="5" inputmode="numeric" />' +
              '<button class="mini-btn" id="btn-save-zip" style="flex:0 0 auto;">Save ZIP</button>' +
            '</div>' +
            (activeProfile.jurisdiction ? '<div style="font-size:10px;color:var(--accent);margin-top:3px;">⚡ ' + escHtml(activeProfile.jurisdiction) + '</div>' : '') +
          '</div>' +
          '<div class="mini-row">' +
            '<button class="mini-btn primary" id="btn-rename-prof">Rename My Profile</button>' +
            '<button class="mini-btn" id="btn-sync-prof">↻ Sync Now</button>' +
          '</div>' +
          (hasPersonalLink
            ? '<div class="mini-row" style="margin-top:6px;"><button class="mini-btn" id="btn-copy-my-link">🔗 Copy My Personal Sign-In Link (Other Devices)</button></div>'
            : '') +
          (!isInstalled
            ? '<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--panel-border);">' +
                '<div class="mini-row"><button class="mini-btn primary" id="btn-install-pwa">📲 Download App (Phone / PC / Mac)</button></div>' +
              '</div>'
            : '') +
        '</div>';

      modal.classList.add('show');
      document.getElementById('prof-close').onclick = function() { modal.classList.remove('show'); };
      document.getElementById('btn-rename-prof').onclick = function() {
        var next = window.prompt('Your display name:', activeProfile.name);
        if (!next || !next.trim()) return;
        activeProfile.name = next.trim().slice(0, 40);
        profileIndex = [{ id: activeProfile.id, name: activeProfile.name, color: activeProfile.color }];
        updateProfilePill();
        syncProfileToCloud(true);
        modal.classList.remove('show');
      };
      document.getElementById('btn-sync-prof').onclick = function() {
        syncProfileToCloud(true);
      };
      var saveZipBtn = document.getElementById('btn-save-zip');
      if (saveZipBtn) {
        saveZipBtn.onclick = function() {
          var z = (document.getElementById('prof-zip-inp').value || '').replace(/\D/g, '').slice(0, 5);
          activeProfile.zipCode = z;
          if (!z) activeProfile.jurisdiction = '';
          syncProfileToCloud(true);
          if (TV.Electrical && TV.Electrical.syncProfileZipUI) TV.Electrical.syncProfileZipUI();
          if (TV.showToast) TV.showToast(z ? ('Saved ZIP ' + z + ' to your profile') : 'Cleared ZIP code');
        };
      }
      var myLinkBtn = document.getElementById('btn-copy-my-link');
      if (myLinkBtn && myAuth.inviteToken) {
        myLinkBtn.onclick = function() {
          var myUrl = window.location.origin + window.location.pathname + '?invite=' + encodeURIComponent(myAuth.inviteToken);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(myUrl).then(function() {
              if (TV.showToast) TV.showToast('Copied your personal sign-in link!');
            }).catch(function() {
              window.prompt('Bookmark or open on another device to access your profile:', myUrl);
            });
          } else {
            window.prompt('Bookmark or open on another device to access your profile:', myUrl);
          }
        };
      }
      var pwaBtn = document.getElementById('btn-install-pwa');
      if (pwaBtn) pwaBtn.onclick = function() { triggerPWAInstall(); };
      return;
    }

    // Admin View (Montgomery): See & manage ALL profiles + mint private per-person invite links!
    var rows = profileIndex.map(function(p) {
      var isCur = activeProfile && activeProfile.id === p.id;
      var isOwner = p.id === 'montgomery';
      return (
        '<div class="proj-card' + (isCur ? ' active' : '') + '" style="margin-bottom:6px;">' +
          '<div class="proj-card-head">' +
            '<div style="display:flex;align-items:center;gap:7px;min-width:0;">' +
              '<span class="profile-dot" style="background:' + escHtml(p.color || '#38bdf8') + ';width:10px;height:10px;"></span>' +
              '<span class="proj-card-title">' + escHtml(p.name) + (isOwner ? ' 👑' : '') + '</span>' +
            '</div>' +
            (isCur ? '<span class="proj-badge porch">Viewing</span>' : '') +
          '</div>' +
          '<div class="mini-row" style="margin-top:6px;">' +
            (isCur ? '<button class="mini-btn" disabled>Active</button>' : '<button class="mini-btn primary" data-pact="switch" data-pid="' + escHtml(p.id) + '">Open</button>') +
            (!isOwner ? '<button class="mini-btn" data-pact="invite" data-pid="' + escHtml(p.id) + '" data-pname="' + escHtml(p.name) + '" data-pcol="' + escHtml(p.color || '#38bdf8') + '">🔗 Private Invite</button>' : '') +
            (!isOwner ? '<button class="mini-btn danger" data-pact="delete" data-pid="' + escHtml(p.id) + '" data-pname="' + escHtml(p.name) + '" style="flex:0 0 auto;">×</button>' : '') +
          '</div>' +
        '</div>'
      );
    }).join('');

    modal.innerHTML =
      '<div class="modal-card">' +
        '<div class="modal-head">' +
          '<h3>👑 Admin — User Profiles</h3>' +
          '<button class="icon-btn" id="prof-close">✕</button>' +
        '</div>' +
        '<div style="font-size:11px;color:var(--muted);margin-bottom:8px;line-height:1.4;">' +
          'As Admin you can view all profiles and share either a <strong>Reusable Signup Link</strong> (lets anyone make their own private profile) or a per-person link.<br />' + syncLabel +
        '</div>' +
        '<div class="mini-row" style="margin-bottom:8px;">' +
          '<button class="mini-btn primary" id="btn-copy-signup-link">📨 Copy Shareable Signup Link</button>' +
        '</div>' +
        '<div id="admin-prof-list" style="max-height:220px;overflow-y:auto;">' + rows + '</div>' +
        '<div class="section-title" style="margin-top:10px;">Add Person &amp; Create Private Profile</div>' +
        '<div class="mini-row">' +
          '<input type="text" class="text-input" id="new-prof-name" placeholder="Name (e.g. Brother-in-Law)..." />' +
          '<input type="color" id="new-prof-color" value="' + PROFILE_COLORS[profileIndex.length % PROFILE_COLORS.length] + '" style="width:34px;height:30px;border:1px solid var(--btn-border);border-radius:5px;background:none;cursor:pointer;" />' +
          '<button class="mini-btn primary" id="btn-add-prof" style="flex:0 0 auto;">Add</button>' +
        '</div>' +
        '<div class="door-cfg-row" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--panel-border);"><label>ZIP Code for "' + escHtml(activeProfile.name) + '" (Local Electrical Codes)</label>' +
          '<div class="mini-row" style="margin-top:2px;">' +
            '<input type="text" class="text-input" id="admin-zip-inp" value="' + escHtml(activeProfile.zipCode || '') + '" placeholder="5-digit US ZIP (e.g. 43215)" maxlength="5" inputmode="numeric" />' +
            '<button class="mini-btn" id="btn-admin-save-zip" style="flex:0 0 auto;">Save ZIP</button>' +
          '</div>' +
          (activeProfile.jurisdiction ? '<div style="font-size:10px;color:var(--accent);margin-top:3px;">⚡ ' + escHtml(activeProfile.jurisdiction) + '</div>' : '') +
        '</div>' +
        '<div class="mini-row" style="margin-top:8px;">' +
          '<button class="mini-btn" id="btn-rename-prof">Rename "' + escHtml(activeProfile.name) + '"</button>' +
          (!(TV.Install && TV.Install.isInstalled && TV.Install.isInstalled()) ? '<button class="mini-btn" id="btn-admin-install">📲 Download App</button>' : '') +
        '</div>' +
      '</div>';

    modal.classList.add('show');
    document.getElementById('prof-close').onclick = function() { modal.classList.remove('show'); };
    var signupBtn = document.getElementById('btn-copy-signup-link');
    if (signupBtn) signupBtn.onclick = copyShareableSignupLink;
    var admZipBtn = document.getElementById('btn-admin-save-zip');
    if (admZipBtn) admZipBtn.onclick = function() {
      var z = (document.getElementById('admin-zip-inp').value || '').replace(/\D/g, '').slice(0, 5);
      activeProfile.zipCode = z;
      if (!z) activeProfile.jurisdiction = '';
      syncProfileToCloud(true);
      if (TV.Electrical && TV.Electrical.syncProfileZipUI) TV.Electrical.syncProfileZipUI();
      if (TV.showToast) TV.showToast(z ? ('Saved ZIP ' + z + ' for ' + activeProfile.name) : 'Cleared ZIP code');
    };
    var admInstBtn = document.getElementById('btn-admin-install');
    if (admInstBtn) admInstBtn.onclick = function() {
      modal.classList.remove('show');
      triggerPWAInstall();
    };

    document.getElementById('admin-prof-list').onclick = function(e) {
      var btn = e.target.closest('button[data-pact]');
      if (!btn) return;
      var pact = btn.getAttribute('data-pact');
      var pid = btn.getAttribute('data-pid');
      var pname = btn.getAttribute('data-pname');
      var pcol = btn.getAttribute('data-pcol');
      if (pact === 'switch') {
        modal.classList.remove('show');
        switchProfile(pid).then(function() {
          if (TV.showToast && activeProfile) TV.showToast('Viewing ' + activeProfile.name + '\'s profile');
        });
      } else if (pact === 'invite') {
        copyPrivateInviteLink(pid, pname, pcol);
      } else if (pact === 'delete') {
        if (!window.confirm('Delete "' + pname + '" and revoke their private invite link?')) return;
        profileIndex = profileIndex.filter(function(p) { return p.id !== pid; });
        var st = loadLocalStore();
        delete st.profiles[pid];
        st.index = profileIndex.slice();
        saveLocalStore(st);
        callCloud({ action: 'delete_profile', profileId: pid }).then(function() {
          if (TV.showToast) TV.showToast('Deleted "' + pname + '" and revoked invite');
        }).catch(function() {});
        if (activeProfile.id === pid) {
          modal.classList.remove('show');
          switchProfile('montgomery');
        } else {
          openProfileModal();
        }
      }
    };

    document.getElementById('btn-add-prof').onclick = function() {
      var name = document.getElementById('new-prof-name').value.trim();
      var color = document.getElementById('new-prof-color').value || '#34d399';
      if (!name) {
        if (TV.showToast) TV.showToast('Enter a name first');
        return;
      }
      var id = slugifyId(name);
      if (profileIndex.some(function(p) { return p.id === id; })) {
        id = id + '-' + Math.floor(Math.random() * 90 + 10);
      }
      var meta = { id: id, name: name, color: color };
      profileIndex.push(meta);
      var fresh = makeInitialProfile(meta);
      callCloud({ action: 'save_profile', profileId: id, profile: fresh }).then(function() {
        openProfileModal();
        if (TV.showToast) TV.showToast('Added "' + name + '" — click Private Invite to share!');
      }).catch(function() {
        openProfileModal();
      });
    };

    document.getElementById('btn-rename-prof').onclick = function() {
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
          (userRole === 'admin' ? '👑 ' : '') + escHtml(activeProfile.name) +
          ' <span style="font-weight:400;color:var(--muted);font-size:10px;">(' +
            '<span style="color:' + syncDotColor + ';">●</span> ' + syncText +
          ')</span>' +
        '</span>' +
        '<button class="mini-btn" id="proj-switch-prof" style="flex:0 0 auto;padding:3px 8px;">' + (userRole === 'admin' ? 'Profiles / Invite' : 'Profile') + '</button>' +
      '</div>' +

      '<div class="section">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;">' +
          '<div class="section-title" style="margin:0;">New Project</div>' +
          '<button class="mini-btn" id="btn-sync-cloud" style="flex:0 0 auto;padding:3px 8px;">↻ Sync</button>' +
        '</div>' +
        '<button class="mini-btn primary" id="btn-open-wizard" style="width:100%;padding:8px 10px;font-size:12px;margin-bottom:8px;">✨ + New Project Wizard (Templates / AI / Blank)</button>' +
        '<details style="font-size:11px;color:var(--muted);"><summary style="cursor:pointer;color:var(--accent);font-weight:600;margin-bottom:5px;">Quick Inline Form</summary>' +
        '<input type="text" class="text-input" id="new-proj-name" placeholder="Project name (e.g. Playroom, Bedroom)..." />' +
        '<div class="door-cfg-row" style="margin-top:6px;"><label>Starting Room</label>' +
          '<select class="select-input" id="new-proj-type">' +
            '<option value="porch">My Porch (161-1/2" × 141-3/4")</option>' +
            '<option value="custom">Custom Room (W" × D" × H")</option>' +
            '<option value="ai-room">✨ Generate From Room Photos / PDF (AI)</option>' +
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
        '<div id="ai-room-box" style="display:none;margin-top:6px;">' +
          '<div style="font-size:10.5px;color:var(--muted);line-height:1.35;margin-bottom:5px;">Upload 1+ photos of the room and/or a PDF floorplan. Dimensions above are optional — leave blank to let AI estimate them!</div>' +
          '<div class="ai-dropzone" id="proj-ai-drop" style="margin-top:0;padding:8px;">📷 Drop or click to upload any room photos (JPG/PNG/HEIC/WebP) or PDF</div>' +
          '<input type="file" id="proj-ai-files" accept="image/*,.heic,.heif,.webp,.jpg,.jpeg,.png,.gif,.bmp,.avif,.pdf,application/pdf" multiple style="display:none;" />' +
          '<div class="ai-thumbs" id="proj-ai-thumbs"></div>' +
          '<textarea class="ai-textarea" id="proj-ai-notes" style="min-height:46px;margin-top:6px;" placeholder="Optional notes: e.g. hardwood floors, 2 windows on right wall, add sectional & rug..."></textarea>' +
        '</div>' +
        '<div class="mini-row" style="margin-top:7px;">' +
          '<button class="mini-btn primary" id="btn-create-proj">+ Create Project</button>' +
        '</div>' +
        '</details>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">' + escHtml(activeProfile.name) + '\'s Projects (' + activeProfile.projects.length + ')</div>' +
        '<div class="proj-list" id="proj-list">' + cardsHtml + '</div>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">Export &amp; Backup</div>' +
        '<div class="mini-row" style="margin-bottom:6px;">' +
          '<button class="mini-btn primary" id="btn-export-bp-proj">📐 Export 2D Blueprint (PNG / PDF)</button>' +
        '</div>' +
        '<div class="mini-row">' +
          '<button class="mini-btn" id="btn-exp-prof">Export Profile</button>' +
          '<button class="mini-btn" id="btn-imp-prof">Import Profile</button>' +
          '<input type="file" id="imp-prof-file" accept=".json,application/json" style="display:none;" />' +
        '</div>' +
      '</div>';

    document.getElementById('proj-switch-prof').onclick = openProfileModal;
    var wizBtn = document.getElementById('btn-open-wizard');
    if (wizBtn) wizBtn.onclick = function() { if (TV.ProjectWizard && TV.ProjectWizard.open) TV.ProjectWizard.open(); };

    var typeSel = document.getElementById('new-proj-type');
    var dimsWrap = document.getElementById('custom-room-dims');
    var aiBox = document.getElementById('ai-room-box');
    var createBtn = document.getElementById('btn-create-proj');
    var projFiles = [];

    function renderProjThumbs() {
      var tw = document.getElementById('proj-ai-thumbs');
      if (!tw) return;
      tw.innerHTML = '';
      projFiles.forEach(function(a) {
        var d = document.createElement('div');
        d.className = 'ai-thumb';
        if (a.isPdf) {
          d.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;padding:4px;font-size:9px;color:#e0f2fe;background:rgba(14,165,233,0.18);border-color:var(--accent);text-align:center;';
          d.innerHTML = '<div style="font-size:16px;line-height:1;">📄</div><div style="max-width:48px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;">PDF</div><button title="Remove">×</button>';
        } else {
          d.innerHTML = '<img src="' + a.dataUrl + '" alt="" /><button title="Remove">×</button>';
        }
        d.querySelector('button').onclick = function() {
          projFiles = projFiles.filter(function(x) { return x.id !== a.id; });
          renderProjThumbs();
        };
        tw.appendChild(d);
      });
    }

    function addProjFileList(list) {
      if (!list || !list.length || !TV.AIStudio || !TV.AIStudio.readAttachmentFile) return;
      Array.prototype.slice.call(list, 0, 6).forEach(function(f) {
        var isPdf = String(f.type || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(String(f.name || ''));
        if (isPdf && TV.Intake && TV.Intake.openPdfPicker) {
          TV.Intake.openPdfPicker(f, function(selectedPages) {
            (selectedPages || []).forEach(function(pg) {
              projFiles.push(pg);
              if (projFiles.length > 6) projFiles.shift();
            });
            renderProjThumbs();
            if (TV.showToast) TV.showToast('Selected ' + selectedPages.length + ' high-res PDF page(s)');
          });
          return;
        }
        TV.AIStudio.readAttachmentFile(f, function(att) {
          att.tag = att.tag || 'Inspo Photo';
          projFiles.push(att);
          if (projFiles.length > 6) projFiles.shift();
          renderProjThumbs();
        });
      });
    }

    var pDrop = document.getElementById('proj-ai-drop');
    var pFinp = document.getElementById('proj-ai-files');
    if (pDrop && pFinp) {
      pDrop.onclick = function() { pFinp.click(); };
      pFinp.onchange = function() { addProjFileList(this.files); this.value = ''; };
      pDrop.ondragover = function(e) { e.preventDefault(); pDrop.classList.add('over'); };
      pDrop.ondragleave = function() { pDrop.classList.remove('over'); };
      pDrop.ondrop = function(e) { e.preventDefault(); pDrop.classList.remove('over'); addProjFileList(e.dataTransfer && e.dataTransfer.files); };
    }

    typeSel.onchange = function() {
      var v = this.value;
      dimsWrap.style.display = (v === 'custom' || v === 'ai-room') ? 'block' : 'none';
      if (aiBox) aiBox.style.display = (v === 'ai-room') ? 'block' : 'none';
      if (v === 'ai-room') {
        // Clear dims to placeholder so user can either leave blank (AI estimates) or type exact measurements
        document.getElementById('new-rm-w').value = '';
        document.getElementById('new-rm-d').value = '';
        document.getElementById('new-rm-h').value = '';
        document.getElementById('new-rm-w').placeholder = 'Auto';
        document.getElementById('new-rm-d').placeholder = 'Auto';
        document.getElementById('new-rm-h').placeholder = 'Auto';
        createBtn.textContent = '✨ Create & Generate 3D Room';
      } else {
        if (!document.getElementById('new-rm-w').value) document.getElementById('new-rm-w').value = '144';
        if (!document.getElementById('new-rm-d').value) document.getElementById('new-rm-d').value = '120';
        if (!document.getElementById('new-rm-h').value) document.getElementById('new-rm-h').value = '96';
        createBtn.textContent = '+ Create Project';
      }
    };

    dimsWrap.querySelectorAll('.ai-chip').forEach(function(chip) {
      chip.onclick = function() {
        var pts = this.getAttribute('data-rpreset').split(',');
        document.getElementById('new-rm-w').value = pts[0];
        document.getElementById('new-rm-d').value = pts[1];
        document.getElementById('new-rm-h').value = pts[2];
      };
    });

    createBtn.onclick = function() {
      snapshotCurrentProjectIntoProfile();
      var pType = typeSel.value;
      var rawName = document.getElementById('new-proj-name').value.trim();

      if (pType === 'ai-room') {
        var rwVal = Number(document.getElementById('new-rm-w').value) || 0;
        var rdVal = Number(document.getElementById('new-rm-d').value) || 0;
        var rhVal = Number(document.getElementById('new-rm-h').value) || 0;
        var notes = (document.getElementById('proj-ai-notes').value || '').trim();
        if (!projFiles.length && !notes && !rwVal && !rdVal) {
          if (TV.showToast) TV.showToast('Upload photo(s)/PDF, add notes, or enter dimensions first.');
          return;
        }
        createBtn.disabled = true;
        createBtn.textContent = '✨ Generating 3D Room...';
        if (TV.AIStudio && TV.AIStudio.generateRoomFromFiles) {
          TV.AIStudio.generateRoomFromFiles({
            projectName: rawName,
            dims: { w: rwVal || undefined, d: rdVal || undefined, h: rhVal || undefined },
            prompt: notes,
            pages: projFiles.map(function(a) {
              return { name: a.name, tag: a.tag || 'Inspo Photo', pageNum: a.pageNum || null, imageDataUrl: a.dataUrl, extractedText: a.extractedText || '' };
            }),
            files: projFiles.map(function(a) { return a.dataUrl; })
          }).finally(function() {
            createBtn.disabled = false;
            createBtn.textContent = '✨ Create & Generate 3D Room';
          });
        }
        return;
      }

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
          roomSpec: { w: rw, d: rd, h: rh, shape: 'rectangle', cutout: null, wallColor: '#e9e6df', trimColor: '#ffffff', floorType: 'hardwood', openings: [], partitions: [], zones: [] },
          stage: 'finished',
          colors: null,
          doorSwings: { french: 'inswing', masonite: 'inswing' },
          items: [],
          electrical: { devices: [], runs: [], showOverlay: true },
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
        if (TV.RenderHistory && TV.RenderHistory.cleanupLocalProject) {
          TV.RenderHistory.cleanupLocalProject(activeProfile.id, pid);
        }
        activeProfile.projects = activeProfile.projects.filter(function(p) { return p.id !== pid; });
        if (activeProjectId === pid) {
          applyProjectToScene(activeProfile.projects[0], true);
        } else {
          renderProjectsTab();
        }
        syncProfileToCloud(false);
      }
    };

    var projBpBtn = document.getElementById('btn-export-bp-proj');
    if (projBpBtn) projBpBtn.onclick = function() {
      if (TV.Blueprint && TV.Blueprint.openModal) TV.Blueprint.openModal();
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
  if (pillBtn) {
    pillBtn.addEventListener('click', function() {
      if (TV.Auth && TV.Auth.openAccountModal) TV.Auth.openAccountModal();
      else openProfileModal();
    });
  }

  var profModal = document.getElementById('profile-modal');
  if (profModal) {
    profModal.addEventListener('click', function(e) {
      if (e.target === profModal) profModal.classList.remove('show');
    });
  }

  if (Planner.onChange) {
    Planner.onChange(scheduleAutoSave);
  }

  // Boot: load safe local space first, then hydrate strictly from HttpOnly session auth (auth-ui.js)
  var initStore = loadLocalStore();
  profileIndex = initStore.index;
  var savedPid = '';
  try { savedPid = localStorage.getItem(ACTIVE_PROFILE_KEY) || ''; } catch (e) {}
  if (!savedPid || !profileIndex.some(function(p) { return p.id === savedPid; })) {
    savedPid = profileIndex[0].id;
  }
  var initialProf = initStore.profiles[savedPid] || makeInitialProfile(profileIndex[0]);
  activateProfileObject(initialProf, true);

  if (TV.Auth && TV.Auth.onAuthChange) {
    TV.Auth.onAuthChange(function(ev) {
      if (ev && ev.authenticated && ev.data && ev.data.profile) {
        cloudMode = 'cloud';
        userRole = ev.data.role || (ev.user && ev.user.role) || 'member';
        memberProfileId = ev.user ? ev.user.id : ev.data.profile.id;
        if (Array.isArray(ev.data.profiles)) profileIndex = ev.data.profiles;
        activateProfileObject(ev.data.profile, true);
        if (TV.AIStudio && TV.AIStudio.refreshAuth) TV.AIStudio.refreshAuth();
      } else if (ev && ev.localStatic) {
        cloudMode = 'local';
        userRole = 'local';
        renderProjectsTab();
      } else {
        // Signed out: reset to neutral empty space so previous user's projects aren't left on screen
        cloudMode = 'locked';
        userRole = 'local';
        memberProfileId = null;
        profileIndex = [{ id: 'my-space', name: 'Sign In', color: '#64748b' }];
        activateProfileObject(makeInitialProfile(profileIndex[0]), true);
      }
    });
    TV.Auth.boot();
  }

  function createGeneratedRoomProject(opts) {
    if (!activeProfile || !opts || !opts.roomSpec) return null;
    snapshotCurrentProjectIntoProfile();
    var rs = opts.roomSpec;
    var rw = Math.max(48, Math.min(480, Number(rs.w) || 144));
    var rd = Math.max(48, Math.min(480, Number(rs.d) || 120));
    var rh = Math.max(72, Math.min(144, Number(rs.h) || 96));
    var now = new Date().toISOString();
    var newProj = {
      id: 'proj-' + Date.now(),
      name: String(opts.name || 'AI Generated Room').trim().slice(0, 60),
      type: 'custom',
      roomDims: { w: rw, d: rd, h: rh },
      roomSpec: Object.assign({}, rs, { w: rw, d: rd, h: rh }),
      stage: 'finished',
      colors: null,
      doorSwings: { french: 'inswing', masonite: 'inswing' },
      items: [],
      electrical: { devices: [], runs: [], showOverlay: true },
      createdAt: now,
      updatedAt: now
    };
    activeProfile.projects.unshift(newProj);
    applyProjectToScene(newProj, true);
    if (Array.isArray(opts.actions) && opts.actions.length && TV.AIStudio && TV.AIStudio.applyActions) {
      TV.AIStudio.applyActions(opts.actions, opts.summary || '');
    }
    snapshotCurrentProjectIntoProfile();
    syncProfileToCloud(false);
    if (TV.showToast) TV.showToast('Generated 3D room "' + newProj.name + '"!');
    return newProj;
  }

  function createProjectFromObject(proj) {
    if (!activeProfile || !proj) return null;
    snapshotCurrentProjectIntoProfile();
    activeProfile.projects.unshift(proj);
    applyProjectToScene(proj, true);
    snapshotCurrentProjectIntoProfile();
    syncProfileToCloud(false);
    return proj;
  }

  function copyFurnitureFromLegacyPorch() {
    if (!activeProfile || !Array.isArray(activeProfile.projects)) return 0;
    var cur = getActiveProject();
    if (!cur || cur.id === 'porch-default') return 0;
    var legacy = activeProfile.projects.filter(function(p) { return p && p.id === 'porch-default'; })[0];
    if (!legacy || !Array.isArray(legacy.items) || !legacy.items.length) {
      if (TV.showToast) TV.showToast('No placed furniture found in My Porch (Legacy Ref) to copy.');
      return 0;
    }
    var added = 0;
    legacy.items.forEach(function(src) {
      if (!src) return;
      var clone = JSON.parse(JSON.stringify(src));
      delete clone.id;
      clone.roomId = 'room-1';
      if (Planner && Planner.addItem) {
        Planner.addItem(clone);
        added++;
      }
    });
    if (added > 0) {
      scheduleAutoSave();
      if (TV.showToast) TV.showToast('Copied ' + added + ' item' + (added === 1 ? '' : 's') + ' from My Porch (Legacy Ref)!');
    }
    return added;
  }

  function getLegacyPorchItemCount() {
    if (!activeProfile || !Array.isArray(activeProfile.projects)) return 0;
    var legacy = activeProfile.projects.filter(function(p) { return p && p.id === 'porch-default'; })[0];
    return (legacy && Array.isArray(legacy.items)) ? legacy.items.length : 0;
  }

  TV.Projects = {
    openProfileModal: openProfileModal,
    switchProfile: switchProfile,
    buildPorch2Project: buildPorch2Project,
    copyFurnitureFromLegacyPorch: copyFurnitureFromLegacyPorch,
    getLegacyPorchItemCount: getLegacyPorchItemCount,
    createGeneratedRoomProject: createGeneratedRoomProject,
    createProjectFromObject: createProjectFromObject,
    syncNow: function() { return syncProfileToCloud(true); },
    scheduleAutoSave: scheduleAutoSave,
    getActiveProfile: function() { return activeProfile; },
    getActiveProject: getActiveProject,
    getRole: function() { return userRole; },
    getZipCode: function() { return (activeProfile && activeProfile.zipCode) ? String(activeProfile.zipCode) : ''; },
    getJurisdiction: function() { return (activeProfile && activeProfile.jurisdiction) ? String(activeProfile.jurisdiction) : ''; },
    setZipCode: function(zip, jurisdiction) {
      if (!activeProfile) return;
      var clean = String(zip || '').replace(/\D/g, '').slice(0, 5);
      activeProfile.zipCode = clean;
      if (jurisdiction !== undefined) activeProfile.jurisdiction = String(jurisdiction || '').trim().slice(0, 80);
      else if (!clean) activeProfile.jurisdiction = '';
      scheduleAutoSave();
    }
  };
})();
