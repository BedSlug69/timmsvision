(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.Planner || !TV.Catalog) return;
  var Planner = TV.Planner;
  var Catalog = TV.Catalog;

  var ACTIVE_PROFILE_KEY = 'timms_vision_active_profile_v1';
  var LOCAL_PROFILES_KEY = 'timms_vision_profiles_store_v1';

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
    if (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly()) return;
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
    if (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly()) return Promise.resolve();
    if (!activeProfile) return Promise.resolve();
    snapshotCurrentProjectIntoProfile();
    // v38: Offload any remaining inline data:image swatches / reference photos to dedicated KV asset keys before saving
    var profRef = activeProfile;
    var preSave = (cloudMode !== 'local' && TV.Assets && TV.Assets.migrateDeep) ? TV.Assets.migrateDeep(profRef) : Promise.resolve(0);
    return preSave.catch(function() { return 0; }).then(function() {
      if (activeProfile !== profRef) return { ok: false, status: 0, data: null, skipped: true };
      return callCloud({
        action: 'save_profile',
        profileId: activeProfile.id,
        profile: activeProfile
      });
    }).then(function(res) {
      if (res && res.skipped) return;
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
    if (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly()) return;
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

    // v38 Zero-Data-Loss KV Migration: legacy inline base64 swatches / v35 reference photos render as-is,
    // then get offloaded to dedicated asset:<userId>:<id> keys in the background and re-saved as tiny refs.
    if (cloudMode === 'cloud' && TV.Assets && TV.Assets.migrateDeep) {
      TV.Assets.migrateDeep(prof).then(function(changed) {
        if (!changed || activeProfile !== prof) return;
        var liveProj = getActiveProject();
        if (liveProj && !isApplyingProject) applyProjectToScene(liveProj, true);
        syncProfileToCloud(false);
      }).catch(function() {});
    }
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

  // Legacy pre-v20 profile / invite modals were removed in v38 — account & admin tools live in auth-ui.js
  function openAccountUI() {
    if (TV.Auth && TV.Auth.openAccountModal) TV.Auth.openAccountModal();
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
            (proj.type === 'custom' ? '<button class="mini-btn" data-act="share" title="Share Read-Only Contractor Link">🔗 Share</button>' : '') +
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
          '<button class="mini-btn primary" id="btn-export-bp-proj">📐 2D Blueprint</button>' +
          (curProj && curProj.type === 'custom' ? '<button class="mini-btn primary" id="btn-export-bid-proj">📑 Bid Packet PDF</button>' : '') +
        '</div>' +
        '<div class="mini-row">' +
          '<button class="mini-btn" id="btn-exp-prof">Export Profile</button>' +
          '<button class="mini-btn" id="btn-imp-prof">Import Profile</button>' +
          '<input type="file" id="imp-prof-file" accept=".json,application/json" style="display:none;" />' +
        '</div>' +
      '</div>';

    document.getElementById('proj-switch-prof').onclick = openAccountUI;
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
      } else if (act === 'share') {
        if (TV.Share && TV.Share.openShareModal) TV.Share.openShareModal(target.id);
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
    var projBidBtn = document.getElementById('btn-export-bid-proj');
    if (projBidBtn) projBidBtn.onclick = function() {
      if (TV.BidPacket && TV.BidPacket.openModal) TV.BidPacket.openModal();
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
      else openAccountUI();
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

  // Boot: if ?share=<token> is present, skip local profile load and boot Read-Only Share Mode directly
  if (TV.Share && TV.Share.isShareUrl && TV.Share.isShareUrl()) {
    cloudMode = 'locked';
    userRole = 'guest';
    if (TV.Auth && TV.Auth.boot) TV.Auth.boot();
  } else {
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
  }

  function loadSharedProject(data) {
    if (!data || !data.project) return;
    cloudMode = 'locked';
    userRole = 'guest';
    var proj = data.project;
    if (Catalog && Catalog.setSharedCustomItems) {
      Catalog.setSharedCustomItems(Array.isArray(data.customItems) ? data.customItems : []);
    }
    activeProfile = {
      id: 'shared-guest',
      name: data.ownerName || 'Homeowner',
      color: '#38bdf8',
      zipCode: '',
      jurisdiction: '',
      activeProjectId: proj.id,
      projects: [proj],
      customItems: Array.isArray(data.customItems) ? data.customItems : []
    };
    profileIndex = [{ id: 'shared-guest', name: activeProfile.name, color: '#38bdf8' }];
    updateProfilePill();
    applyProjectToScene(proj, true);
    if (TV.Share && TV.Share.syncButton) TV.Share.syncButton();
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
    openProfileModal: openAccountUI,
    switchProfile: switchProfile,
    buildPorch2Project: buildPorch2Project,
    copyFurnitureFromLegacyPorch: copyFurnitureFromLegacyPorch,
    getLegacyPorchItemCount: getLegacyPorchItemCount,
    createGeneratedRoomProject: createGeneratedRoomProject,
    createProjectFromObject: createProjectFromObject,
    loadSharedProject: loadSharedProject,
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
