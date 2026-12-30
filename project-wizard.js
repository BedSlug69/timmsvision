(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV) return;

  var WS_MODE_KEY = 'timms_vision_ws_mode_v1';
  var currentMode = 'design'; // 'design' | 'build'

  try {
    var saved = localStorage.getItem(WS_MODE_KEY);
    if (saved === 'build' || saved === 'design') currentMode = saved;
  } catch (e) {}

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // =========================================================================
  // 1. Top-Level Workspace Mode Switch: Design vs. Build / MEP
  //    (Strictly active only on Custom / Remodel projects — My Porch untouched)
  // =========================================================================
  function applyWorkspaceModeUI() {
    var isCustom = !!(TV.room && TV.room.isCustomRoom);
    var wsBar = document.getElementById('workspace-mode-bar');
    if (wsBar) wsBar.style.display = isCustom ? 'flex' : 'none';

    if (!isCustom) {
      // Never touch My Porch's tabs or bottom-bar controls
      var elTabP = document.querySelector('.tab[data-tab="electric"]');
      if (elTabP) elTabP.style.display = '';
      var measP = document.getElementById('btn-measure-mode');
      if (measP) measP.style.display = '';
      return;
    }

    var isBuild = (currentMode === 'build');
    if (wsBar) {
      wsBar.querySelectorAll('[data-ws-mode]').forEach(function(btn) {
        btn.classList.toggle('active', btn.getAttribute('data-ws-mode') === currentMode);
      });
    }

    // Curate Sidebar Tabs
    var layersTab = document.querySelector('.tab[data-tab="layers"]');
    var elecTab = document.querySelector('.tab[data-tab="electric"]');
    var plumbTab = document.getElementById('tab-btn-plumbing');

    if (layersTab) layersTab.textContent = isBuild ? 'Structure' : 'Room';
    if (elecTab) elecTab.style.display = isBuild ? '' : 'none';
    if (plumbTab) plumbTab.style.display = isBuild ? '' : 'none';

    // If user switched to Design while on Electric or Plumbing tab, gently return to Room tab
    if (!isBuild) {
      var activeTab = document.querySelector('.tab.active');
      var activeName = activeTab ? activeTab.getAttribute('data-tab') : '';
      if (activeName === 'electric' || activeName === 'plumbing') {
        if (TV.switchTab) TV.switchTab('layers');
      }
    }

    // Curate Custom Room Editor Build-Stack Section
    var buildSec = document.getElementById('re-build-layers-sec');
    var buildHint = document.getElementById('re-design-build-hint');
    if (buildSec) buildSec.style.display = isBuild ? 'block' : 'none';
    if (buildHint) buildHint.style.display = isBuild ? 'none' : 'flex';

    // Curate Bottom Viewport Bar
    var csBar = document.getElementById('custom-stage-bar');
    var measBtn = document.getElementById('btn-measure-mode');
    var tkBtn = document.getElementById('btn-takeoff-spec');
    if (csBar) csBar.style.display = isBuild ? 'inline-flex' : 'none';
    if (measBtn) measBtn.style.display = isBuild ? '' : 'none';
    if (tkBtn) tkBtn.style.display = isBuild ? '' : 'none';
  }

  function setMode(mode, silent) {
    currentMode = (mode === 'build') ? 'build' : 'design';
    try { localStorage.setItem(WS_MODE_KEY, currentMode); } catch (e) {}
    applyWorkspaceModeUI();
    if (!silent && TV.showToast) {
      TV.showToast(currentMode === 'build'
        ? '🏗️ Build / MEP Mode — Joists, X-Ray, Plumbing, Electrical & Takeoff unlocked'
        : '🎨 Design Mode — Finishes, Furnishings, Lighting & AI Renders');
    }
  }

  function bindWorkspaceBar() {
    var wsBar = document.getElementById('workspace-mode-bar');
    if (!wsBar || wsBar.dataset.wsBound) return;
    wsBar.dataset.wsBound = '1';
    wsBar.addEventListener('click', function(e) {
      var btn = e.target.closest('[data-ws-mode]');
      if (!btn) return;
      setMode(btn.getAttribute('data-ws-mode'), false);
    });
  }

  // =========================================================================
  // 2. Guided "New Project" Starter Wizard (3-Card Modal + 4 Templates)
  // =========================================================================
  var TEMPLATES = [
    {
      id: 'porch-enclosure-v2',
      icon: '🏡',
      name: 'Porch Enclosure (My Porch 2.0 Spec)',
      subtitle: '161-1/2"×141-3/4" • 4040/3040/2844 AC50 ROs, 9-Pane French Doors, Post-Frame Infill & 84" Laser',
      buildProject: function(now) {
        if (TV.Projects && TV.Projects.buildPorch2Project) {
          return TV.Projects.buildPorch2Project(now, 'proj-' + Date.now());
        }
        return null;
      }
    },
    {
      id: 'primary-suite',
      icon: '🏛️',
      name: 'Primary Suite (Bath + Closet)',
      subtitle: 'Multi-Room • 10\'×8\' Primary Bath welded to 6\'×8\' Walk-In Closet w/ pass-through door',
      buildProject: function(now) {
        return {
          id: 'proj-' + Date.now(),
          name: 'Primary Suite (Bath + Closet)',
          type: 'custom',
          roomDims: { w: 120, d: 96, h: 96 },
          roomSpec: {
            w: 120, d: 96, h: 96,
            shape: 'rectangle', cutout: null,
            activeRoomId: 'room-1',
            wallMaterial: 'paint', wallColor: '#f2efe9', trimColor: '#ffffff',
            trimFinishes: {
              trimColor: '#ffffff', trimStyle: 'painted',
              doorColor: '#f8fafc', doorStyle: 'painted',
              windowFrameColor: '#1e2024', windowFrameStyle: 'painted', windowFramePreset: 'matte-black'
            },
            floorType: 'large-tile', floorColor: '#dce0e4',
            openings: [
              { wall: 'back', type: 'window', offset: 0, w: 36, h: 42, sillY: 38 },
              { wall: 'front', type: 'door', offset: -28, w: 30, h: 80, sillY: 0, swing: 'in', hinge: 'left' },
              { wall: 'right', type: 'door', offset: 16, w: 30, h: 80, sillY: 0, swing: 'in', hinge: 'left' }
            ],
            partitions: [], zones: [],
            constructionStack: {
              joistSize: '2x10', joistSpacing: 16, joistDir: 'ew',
              subfloor: 'advantech', underlayment: 'ditra',
              studSize: '2x4', studSpacing: 16, wallSubstrate: 'greenboard',
              wallSubstrateOverrides: { left: 'waterproof' },
              stage: 'finished', xrayOpacity: 0.28
            },
            rooms: [
              {
                id: 'room-1', name: 'Primary Bath',
                x: 0, z: 0, w: 120, d: 96, h: 96,
                shape: 'rectangle', cutout: null,
                wallMaterial: 'paint', wallColor: '#f2efe9',
                floorType: 'large-tile', floorColor: '#dce0e4',
                underlayment: 'ditra',
                wallSubstrate: 'greenboard',
                wallSubstrateOverrides: { right: 'waterproof', back: 'waterproof' },
                trimColor: '#ffffff',
                trimFinishes: {
                  trimColor: '#ffffff', trimStyle: 'painted',
                  doorColor: '#f8fafc', doorStyle: 'painted',
                  windowFrameColor: '#1e2024', windowFrameStyle: 'painted', windowFramePreset: 'matte-black'
                },
                openings: [
                  { wall: 'back', type: 'window', offset: 0, w: 36, h: 42, sillY: 38 },
                  { wall: 'front', type: 'door', offset: -28, w: 30, h: 80, sillY: 0, swing: 'in', hinge: 'left' },
                  { wall: 'right', type: 'door', offset: 16, w: 30, h: 80, sillY: 0, swing: 'in', hinge: 'left' }
                ],
                partitions: [], zones: [], attachedTo: null
              },
              {
                id: 'room-2', name: 'Walk-In Closet',
                x: 100.5, z: 0, w: 72, d: 96, h: 96,
                shape: 'rectangle', cutout: null,
                wallMaterial: 'paint', wallColor: '#ece8e0',
                floorType: 'hardwood', floorColor: '#9a683a',
                underlayment: 'none',
                wallSubstrate: 'drywall-12',
                wallSubstrateOverrides: {},
                trimColor: '#ffffff',
                trimFinishes: {
                  trimColor: '#ffffff', trimStyle: 'painted',
                  doorColor: '#f8fafc', doorStyle: 'painted',
                  windowFrameColor: '#ffffff', windowFrameStyle: 'painted', windowFramePreset: 'white'
                },
                openings: [],
                partitions: [], zones: [],
                attachedTo: { roomId: 'room-1', side: 'east', align: 'center', slideOffset: 0 }
              }
            ]
          },
          stage: 'finished',
          lightingMood: 'daylight',
          doorSwings: { french: 'inswing', masonite: 'inswing' },
          items: [
            {
              id: 'f-1', roomId: 'room-1', catalogId: 'vanity-double', name: 'Double Vanity w/ Sinks',
              w: 60, d: 21, h: 34, baseW: 60, baseD: 21, baseH: 34,
              mount: 'floor', isRug: false, wallY: 0,
              x: -48.5, z: -8, rotY: 90,
              colors: { primary: '#7f9682', accent: '#d4a94e', wood: '#8c6239' },
              finishes: { cabinetColor: '#7f9682', cabinetStyle: 'painted', countertop: 'carrara-marble', sink: 'white-porcelain', hardware: 'brushed-brass' }
            },
            {
              id: 'f-2', roomId: 'room-1', catalogId: 'walkin-shower', name: 'Walk-In Glass Shower',
              w: 44, d: 34, h: 82, baseW: 48, baseD: 36, baseH: 82,
              mount: 'floor', isRug: false, wallY: 0,
              x: 36, z: -29, rotY: 0,
              colors: { primary: '#f1f5f9', accent: '#d4a94e', wood: '#94a3b8' },
              finishes: { showerTile: 'subway', showerPan: '#f8fafc', showerGlass: 'black-grid', hardware: 'brushed-brass' }
            },
            {
              id: 'f-3', roomId: 'room-1', catalogId: 'toilet', name: 'Toilet',
              w: 18, d: 28, h: 30, baseW: 18, baseD: 28, baseH: 30,
              mount: 'floor', isRug: false, wallY: 0,
              x: -8, z: -33, rotY: 0,
              colors: { primary: '#f8fafc', accent: '#d4a94e', wood: '#94a3b8' },
              finishes: { porcelain: 'white', hardware: 'brushed-brass' }
            },
            {
              id: 'f-4', roomId: 'room-2', catalogId: 'tall-pantry', name: 'Tall Wardrobe / Closet',
              w: 36, d: 22, h: 78, baseW: 30, baseD: 22, baseH: 78,
              mount: 'floor', isRug: false, wallY: 0,
              x: 100.5, z: -36, rotY: 0,
              colors: { primary: '#f8fafc', accent: '#d4a94e', wood: '#a67c52' },
              finishes: { cabinetColor: '#f8fafc', cabinetStyle: 'painted', hardware: 'brushed-brass' }
            },
            {
              id: 'f-5', roomId: 'room-2', catalogId: 'credenza', name: 'Closet Dresser',
              w: 48, d: 18, h: 32, baseW: 58, baseD: 17, baseH: 30,
              mount: 'floor', isRug: false, wallY: 0,
              x: 126, z: 12, rotY: -90,
              colors: { primary: '#c8a87e', accent: '#d4a94e', wood: '#8f673c' },
              finishes: { cabinetColor: '#c8a87e', cabinetStyle: 'wood', hardware: 'brushed-brass' }
            }
          ],
          electrical: { devices: [], runs: [], showOverlay: true },
          createdAt: now, updatedAt: now
        };
      }
    },
    {
      id: 'primary-bath',
      icon: '🛁',
      name: 'Primary Bathroom',
      subtitle: '10\'×8\' L-Shape • Sage & Carrara Double Vanity, Glass Shower, Ditra',
      buildProject: function(now) {
        return {
          id: 'proj-' + Date.now(),
          name: 'Primary Bathroom (10\'×8\')',
          type: 'custom',
          roomDims: { w: 120, d: 96, h: 96 },
          roomSpec: {
            w: 120, d: 96, h: 96,
            shape: 'l-shape',
            cutout: { corner: 'back-right', w: 36, d: 36 },
            wallMaterial: 'paint',
            wallColor: '#f2efe9',
            trimColor: '#ffffff',
            trimFinishes: {
              trimColor: '#ffffff', trimStyle: 'painted',
              doorColor: '#f8fafc', doorStyle: 'painted',
              windowFrameColor: '#1e2024', windowFrameStyle: 'painted', windowFramePreset: 'matte-black'
            },
            floorType: 'large-tile',
            floorColor: '#dce0e4',
            accentWall: null,
            openings: [
              { wall: 'back', type: 'window', offset: 0, w: 36, h: 42, sillY: 38 },
              { wall: 'front', type: 'door', offset: -26, w: 30, h: 80, sillY: 0, swing: 'in', hinge: 'left' }
            ],
            partitions: [],
            zones: [],
            constructionStack: {
              joistSize: '2x10', joistSpacing: 16, joistDir: 'ew',
              subfloor: 'advantech', underlayment: 'ditra',
              studSize: '2x4', studSpacing: 16, wallSubstrate: 'greenboard',
              wallSubstrateOverrides: { right: 'waterproof' },
              stage: 'finished', xrayOpacity: 0.28
            }
          },
          stage: 'finished',
          lightingMood: 'daylight',
          doorSwings: { french: 'inswing', masonite: 'inswing' },
          items: [
            {
              id: 'f-1', catalogId: 'vanity-double', name: 'Double Vanity w/ Sinks',
              w: 60, d: 21, h: 34, baseW: 60, baseD: 21, baseH: 34,
              mount: 'floor', isRug: false, wallY: 0,
              x: -48.5, z: -4, rotY: 90,
              colors: { primary: '#7f9682', accent: '#d4a94e', wood: '#8c6239' },
              finishes: { cabinetColor: '#7f9682', cabinetStyle: 'painted', countertop: 'carrara-marble', sink: 'white-porcelain', hardware: 'brushed-brass' }
            },
            {
              id: 'f-2', catalogId: 'vanity-mirror', name: 'Vanity Mirror / Med. Cab.',
              w: 54, d: 4, h: 32, baseW: 30, baseD: 5, baseH: 32,
              mount: 'wall', isRug: false, wallY: 42,
              x: -57.5, z: -4, rotY: 90,
              colors: { primary: '#d4a94e', accent: '#d4a94e', wood: '#8c6239' },
              finishes: { hardware: 'brushed-brass' }
            },
            {
              id: 'f-3', catalogId: 'walkin-shower', name: 'Walk-In Glass Shower',
              w: 48, d: 36, h: 82, baseW: 48, baseD: 36, baseH: 82,
              mount: 'floor', isRug: false, wallY: 0,
              x: 35, z: 29, rotY: 180,
              colors: { primary: '#f1f5f9', accent: '#d4a94e', wood: '#94a3b8' },
              finishes: { showerTile: 'subway', showerPan: '#f8fafc', showerGlass: 'black-grid', hardware: 'brushed-brass' }
            },
            {
              id: 'f-4', catalogId: 'toilet', name: 'Toilet',
              w: 18, d: 28, h: 30, baseW: 18, baseD: 28, baseH: 30,
              mount: 'floor', isRug: false, wallY: 0,
              x: 4, z: -33, rotY: 0,
              colors: { primary: '#f8fafc', accent: '#d4a94e', wood: '#94a3b8' },
              finishes: { porcelain: 'white', hardware: 'brushed-brass' }
            }
          ],
          electrical: { devices: [], runs: [], showOverlay: true },
          createdAt: now, updatedAt: now
        };
      }
    },
    {
      id: 'guest-bath',
      icon: '🚿',
      name: 'Guest / Hall Bathroom',
      subtitle: '8\'×5\' Classic • 60" Alcove Tub, 36" Navy Vanity, Toilet & Mirror',
      buildProject: function(now) {
        return {
          id: 'proj-' + Date.now(),
          name: 'Guest Bathroom (8\'×5\')',
          type: 'custom',
          roomDims: { w: 96, d: 60, h: 96 },
          roomSpec: {
            w: 96, d: 60, h: 96,
            shape: 'rectangle', cutout: null,
            wallMaterial: 'beadboard',
            wallColor: '#f4f2ec',
            trimColor: '#ffffff',
            floorType: 'tile',
            floorColor: '#e2e8f0',
            accentWall: null,
            openings: [
              { wall: 'front', type: 'door', offset: -22, w: 28, h: 80, sillY: 0, swing: 'in', hinge: 'left' }
            ],
            partitions: [],
            zones: [],
            constructionStack: {
              joistSize: '2x10', joistSpacing: 16, joistDir: 'ew',
              subfloor: 'advantech', underlayment: 'cement-14',
              studSize: '2x4', studSpacing: 16, wallSubstrate: 'greenboard',
              wallSubstrateOverrides: { right: 'waterproof' },
              stage: 'finished', xrayOpacity: 0.28
            }
          },
          stage: 'finished',
          lightingMood: 'studio',
          doorSwings: { french: 'inswing', masonite: 'inswing' },
          items: [
            {
              id: 'f-1', catalogId: 'alcove-tub', name: 'Alcove Bathtub',
              w: 60, d: 30, h: 20, baseW: 60, baseD: 30, baseH: 20,
              mount: 'floor', isRug: false, wallY: 0,
              x: 32, z: 0, rotY: -90,
              colors: { primary: '#f8fafc', accent: '#b5bac2', wood: '#94a3b8' },
              finishes: { porcelain: 'white', hardware: 'brushed-nickel' }
            },
            {
              id: 'f-2', catalogId: 'vanity-single', name: 'Single Vanity w/ Sink',
              w: 36, d: 21, h: 34, baseW: 36, baseD: 21, baseH: 34,
              mount: 'floor', isRug: false, wallY: 0,
              x: -28, z: -18.5, rotY: 0,
              colors: { primary: '#1e3a5f', accent: '#b5bac2', wood: '#8c6239' },
              finishes: { cabinetColor: '#1e3a5f', cabinetStyle: 'painted', countertop: 'white-quartz', sink: 'white-porcelain', hardware: 'brushed-nickel' }
            },
            {
              id: 'f-3', catalogId: 'vanity-mirror', name: 'Vanity Mirror / Med. Cab.',
              w: 30, d: 5, h: 32, baseW: 30, baseD: 5, baseH: 32,
              mount: 'wall', isRug: false, wallY: 42,
              x: -28, z: -27, rotY: 0,
              colors: { primary: '#b5bac2', accent: '#b5bac2', wood: '#8c6239' },
              finishes: { hardware: 'brushed-nickel' }
            },
            {
              id: 'f-4', catalogId: 'toilet', name: 'Toilet',
              w: 18, d: 28, h: 30, baseW: 18, baseD: 28, baseH: 30,
              mount: 'floor', isRug: false, wallY: 0,
              x: 4, z: -15, rotY: 0,
              colors: { primary: '#f8fafc', accent: '#b5bac2', wood: '#94a3b8' },
              finishes: { porcelain: 'white', hardware: 'brushed-nickel' }
            }
          ],
          electrical: { devices: [], runs: [], showOverlay: true },
          createdAt: now, updatedAt: now
        };
      }
    },
    {
      id: 'kitchen-remodel',
      icon: '🍳',
      name: 'Kitchen Remodel',
      subtitle: '14\'×12\' • Perimeter Run, Sink Base, Range, Fridge & Navy Island',
      buildProject: function(now) {
        return {
          id: 'proj-' + Date.now(),
          name: 'Kitchen Remodel (14\'×12\')',
          type: 'custom',
          roomDims: { w: 168, d: 144, h: 96 },
          roomSpec: {
            w: 168, d: 144, h: 96,
            shape: 'rectangle', cutout: null,
            wallMaterial: 'paint',
            wallColor: '#f5f3ee',
            trimColor: '#ffffff',
            floorType: 'wide-plank',
            floorColor: '#9c734b',
            accentWall: null,
            openings: [
              { wall: 'back', type: 'window', offset: 0, w: 48, h: 42, sillY: 42 },
              { wall: 'right', type: 'archway', offset: 24, w: 54, h: 82, sillY: 0 }
            ],
            partitions: [],
            zones: [],
            constructionStack: {
              joistSize: '2x10', joistSpacing: 16, joistDir: 'ew',
              subfloor: 'advantech', underlayment: 'none',
              studSize: '2x4', studSpacing: 16, wallSubstrate: 'drywall-12',
              wallSubstrateOverrides: {},
              stage: 'finished', xrayOpacity: 0.28
            }
          },
          stage: 'finished',
          lightingMood: 'daylight',
          doorSwings: { french: 'inswing', masonite: 'inswing' },
          items: [
            {
              id: 'f-1', catalogId: 'kitchen-sink-base', name: 'Kitchen Sink Base',
              w: 36, d: 25, h: 36, baseW: 36, baseD: 25, baseH: 36,
              mount: 'floor', isRug: false, wallY: 0,
              x: 0, z: -58.5, rotY: 0,
              colors: { primary: '#f8fafc', accent: '#d4a94e', wood: '#8c6239' },
              finishes: { cabinetColor: '#f8fafc', cabinetStyle: 'painted', countertop: 'carrara-marble', sink: 'brushed-stainless', hardware: 'brushed-brass' }
            },
            {
              id: 'f-2', catalogId: 'kitchen-base-run', name: 'Kitchen Base Counter Run',
              w: 60, d: 25, h: 36, baseW: 72, baseD: 25, baseH: 36,
              mount: 'floor', isRug: false, wallY: 0,
              x: 48, z: -58.5, rotY: 0,
              colors: { primary: '#f8fafc', accent: '#d4a94e', wood: '#8c6239' },
              finishes: { cabinetColor: '#f8fafc', cabinetStyle: 'painted', countertop: 'carrara-marble', hardware: 'brushed-brass' }
            },
            {
              id: 'f-3', catalogId: 'range-oven', name: 'Range / Oven',
              w: 30, d: 28, h: 36, baseW: 30, baseD: 28, baseH: 36,
              mount: 'floor', isRug: false, wallY: 0,
              x: -69, z: -12, rotY: 90,
              colors: { primary: '#cbd5e1', accent: '#1e293b', wood: '#475569' },
              finishes: { appliance: 'stainless', hardware: 'brushed-brass' }
            },
            {
              id: 'f-4', catalogId: 'refrigerator', name: 'Refrigerator',
              w: 36, d: 31, h: 70, baseW: 36, baseD: 31, baseH: 70,
              mount: 'floor', isRug: false, wallY: 0,
              x: -67.5, z: -52, rotY: 90,
              colors: { primary: '#cbd5e1', accent: '#64748b', wood: '#334155' },
              finishes: { appliance: 'stainless', hardware: 'brushed-brass' }
            },
            {
              id: 'f-5', catalogId: 'kitchen-island', name: 'Kitchen Island',
              w: 72, d: 36, h: 36, baseW: 72, baseD: 36, baseH: 36,
              mount: 'floor', isRug: false, wallY: 0,
              x: 6, z: 8, rotY: 0,
              colors: { primary: '#1e3a5f', accent: '#d4a94e', wood: '#8c6239' },
              finishes: { cabinetColor: '#1e3a5f', cabinetStyle: 'painted', countertop: 'carrara-marble', hardware: 'brushed-brass' }
            }
          ],
          electrical: { devices: [], runs: [], showOverlay: true },
          createdAt: now, updatedAt: now
        };
      }
    },
    {
      id: 'living-bonus',
      icon: '🛋️',
      name: 'Living / Bonus Room',
      subtitle: '16\'×14\' • Accent Wall, Windows, Sofa Seating, 8×10 Rug & Lamp',
      buildProject: function(now) {
        return {
          id: 'proj-' + Date.now(),
          name: 'Living Room (16\'×14\')',
          type: 'custom',
          roomDims: { w: 192, d: 168, h: 96 },
          roomSpec: {
            w: 192, d: 168, h: 96,
            shape: 'rectangle', cutout: null,
            wallMaterial: 'paint',
            wallColor: '#eeeae2',
            trimColor: '#ffffff',
            floorType: 'hardwood',
            floorColor: '#9a683a',
            accentWall: { wall: 'back', color: '#334155', material: 'board-batten' },
            openings: [
              { wall: 'right', type: 'window', offset: -36, w: 42, h: 52, sillY: 30 },
              { wall: 'right', type: 'window', offset: 36, w: 42, h: 52, sillY: 30 },
              { wall: 'left', type: 'door', offset: 48, w: 34, h: 80, sillY: 0, swing: 'in', hinge: 'left' }
            ],
            partitions: [],
            zones: [],
            constructionStack: {
              joistSize: '2x10', joistSpacing: 16, joistDir: 'ew',
              subfloor: 'advantech', underlayment: 'none',
              studSize: '2x4', studSpacing: 16, wallSubstrate: 'drywall-12',
              wallSubstrateOverrides: {},
              stage: 'finished', xrayOpacity: 0.28
            }
          },
          stage: 'finished',
          lightingMood: 'golden',
          doorSwings: { french: 'inswing', masonite: 'inswing' },
          items: [
            {
              id: 'f-1', catalogId: 'rug-8x10', name: 'Area Rug (8\'×10\')',
              w: 120, d: 96, h: 0.5, baseW: 120, baseD: 96, baseH: 0.5,
              mount: 'floor', isRug: true, wallY: 0,
              x: 4, z: 8, rotY: 0,
              colors: { primary: '#e9e2d4', accent: '#475569', wood: '#8c6239', pattern: 'geometric' }
            },
            {
              id: 'f-2', catalogId: 'sofa-3seat', name: '3-Seat Sofa',
              w: 84, d: 36, h: 33, baseW: 80, baseD: 35, baseH: 33,
              mount: 'floor', isRug: false, wallY: 0,
              x: 4, z: 42, rotY: 180,
              colors: { primary: '#ded8cc', accent: '#334155', wood: '#6b4428' }
            },
            {
              id: 'f-3', catalogId: 'coffee-table', name: 'Coffee Table',
              w: 48, d: 26, h: 18, baseW: 48, baseD: 26, baseH: 18,
              mount: 'floor', isRug: false, wallY: 0,
              x: 4, z: 4, rotY: 0,
              colors: { primary: '#8c6239', accent: '#1e2024', wood: '#6b4428' }
            },
            {
              id: 'f-4', catalogId: 'credenza', name: 'Low Credenza / Sideboard',
              w: 64, d: 18, h: 30, baseW: 58, baseD: 17, baseH: 30,
              mount: 'floor', isRug: false, wallY: 0,
              x: 4, z: -72, rotY: 0,
              colors: { primary: '#b98d5c', accent: '#d4a94e', wood: '#8f673c' },
              finishes: { cabinetColor: '#b98d5c', cabinetStyle: 'wood', hardware: 'brushed-brass' }
            },
            {
              id: 'f-5', catalogId: 'floor-lamp', name: 'Floor Lamp',
              w: 16, d: 16, h: 62, baseW: 16, baseD: 16, baseH: 62,
              mount: 'floor', isRug: false, wallY: 0,
              x: 58, z: 44, rotY: 0,
              colors: { primary: '#f6eedc', accent: '#d4a94e', wood: '#334155' },
              finishes: { hardware: 'brushed-brass' }
            }
          ],
          electrical: { devices: [], runs: [], showOverlay: true },
          createdAt: now, updatedAt: now
        };
      }
    }
  ];

  function openNewProjectWizard() {
    var modal = document.getElementById('profile-modal');
    if (!modal) return;
    var step = 'choose'; // 'choose' | 'templates' | 'blank' | 'ai'
    var blankShape = 'rectangle';
    var wizFiles = [];

    function renderWizard() {
      var bodyHtml = '';
      if (step === 'choose') {
        bodyHtml =
          '<div style="font-size:12px;color:var(--muted);margin-bottom:10px;line-height:1.45;">Choose how you\'d like to start your new 3D room or remodel project:</div>' +
          '<div class="wiz-grid">' +
            '<button class="wiz-card" id="wiz-go-ai">' +
              '<div class="wiz-icon">📄</div>' +
              '<div class="wiz-title">Import Plans / Photos (AI)</div>' +
              '<div class="wiz-desc">Upload a multi-page PDF remodel packet or room photos — AI extracts dimensions, openings &amp; fixtures for review.</div>' +
            '</button>' +
            '<button class="wiz-card featured" id="wiz-go-tpl">' +
              '<div class="wiz-icon">✨</div>' +
              '<div class="wiz-title">Start From Remodel Template</div>' +
              '<div class="wiz-desc">1-click Primary Bath, Guest Bath, Kitchen, or Living Room pre-loaded with joists, fixtures &amp; designer finishes.</div>' +
            '</button>' +
            '<button class="wiz-card" id="wiz-go-blank">' +
              '<div class="wiz-icon">📐</div>' +
              '<div class="wiz-title">Custom Blank Room</div>' +
              '<div class="wiz-desc">Enter your exact Width × Depth × Ceiling height and Rectangle or L-Shape shell to build from scratch.</div>' +
            '</button>' +
          '</div>';
      } else if (step === 'templates') {
        bodyHtml =
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
            '<button class="mini-btn" id="wiz-back" style="flex:0 0 auto;padding:3px 8px;">← Back</button>' +
            '<span style="font-size:11px;color:var(--muted);">Click any template to launch in 3D</span>' +
          '</div>' +
          '<div class="wiz-tpl-grid">' +
            TEMPLATES.map(function(t) {
              return (
                '<button class="wiz-tpl-card" data-tpl-id="' + escHtml(t.id) + '">' +
                  '<div style="font-size:22px;line-height:1;">' + t.icon + '</div>' +
                  '<div style="text-align:left;">' +
                    '<div style="font-weight:700;font-size:12.5px;color:var(--text);">' + escHtml(t.name) + '</div>' +
                    '<div style="font-size:10.5px;color:var(--muted);line-height:1.35;margin-top:2px;">' + escHtml(t.subtitle) + '</div>' +
                  '</div>' +
                '</button>'
              );
            }).join('') +
          '</div>';
      } else if (step === 'blank') {
        bodyHtml =
          '<div style="margin-bottom:8px;"><button class="mini-btn" id="wiz-back" style="flex:0 0 auto;padding:3px 8px;">← Back</button></div>' +
          '<div class="door-cfg-row"><label>Project Name</label>' +
            '<input type="text" class="text-input" id="wiz-blank-name" placeholder="e.g. Master Bath, Kids Bedroom..." />' +
          '</div>' +
          '<div class="floor-mode-row" style="margin:8px 0;">' +
            '<button id="wiz-sh-rect"' + (blankShape === 'rectangle' ? ' class="active"' : '') + '>Rectangle</button>' +
            '<button id="wiz-sh-l"' + (blankShape === 'l-shape' ? ' class="active"' : '') + '>L-Shape Floorplan</button>' +
          '</div>' +
          '<div class="dim-grid">' +
            '<div class="dim-field">Width (in)<input type="number" id="wiz-w" value="144" min="48" max="480" step="6" /></div>' +
            '<div class="dim-field">Depth (in)<input type="number" id="wiz-d" value="120" min="48" max="480" step="6" /></div>' +
            '<div class="dim-field">Ceiling (in)<input type="number" id="wiz-h" value="96" min="72" max="144" step="6" /></div>' +
          '</div>' +
          '<div class="mini-row" style="margin-top:10px;">' +
            '<button class="mini-btn primary" id="wiz-blank-create">Create Blank Room</button>' +
          '</div>';
      } else if (step === 'ai') {
        bodyHtml =
          '<div style="margin-bottom:8px;"><button class="mini-btn" id="wiz-back" style="flex:0 0 auto;padding:3px 8px;">← Back</button></div>' +
          '<div style="font-size:11.5px;color:var(--muted);margin-bottom:7px;line-height:1.4;">Upload a multi-page PDF remodel packet (our PDF.js picker lets you choose the exact floorplan &amp; spec pages) or 1–4 room photos.</div>' +
          '<div class="door-cfg-row"><label>Project Name</label>' +
            '<input type="text" class="text-input" id="wiz-ai-name" placeholder="Optional (e.g. Main Bath Remodel)..." />' +
          '</div>' +
          '<div class="ai-dropzone" id="wiz-ai-drop" style="margin:6px 0;padding:12px;">📄 Click or drop PDF floorplan / room photos (JPG, PNG, HEIC, WebP)</div>' +
          '<input type="file" id="wiz-ai-files" accept="image/*,.heic,.heif,.webp,.jpg,.jpeg,.png,.pdf,application/pdf" multiple style="display:none;" />' +
          '<div class="ai-thumbs" id="wiz-ai-thumbs"></div>' +
          '<textarea class="ai-textarea" id="wiz-ai-notes" style="min-height:54px;margin-top:6px;" placeholder="Optional notes: e.g. 10x8 bathroom, alcove tub on left, double vanity on back wall..."></textarea>' +
          '<div class="mini-row" style="margin-top:8px;">' +
            '<button class="mini-btn primary" id="wiz-ai-run">✨ Extract &amp; Review 3D Room Plan</button>' +
          '</div>';
      }

      modal.innerHTML =
        '<div class="modal-card" style="width:min(680px,95vw);max-height:92vh;overflow:auto;">' +
          '<div class="modal-head">' +
            '<h3>✨ New Project Wizard</h3>' +
            '<button class="icon-btn" id="wiz-close" title="Close">✕</button>' +
          '</div>' +
          bodyHtml +
        '</div>';

      modal.classList.add('show');
      document.getElementById('wiz-close').onclick = function() { modal.classList.remove('show'); };

      var backBtn = document.getElementById('wiz-back');
      if (backBtn) backBtn.onclick = function() { step = 'choose'; renderWizard(); };

      if (step === 'choose') {
        document.getElementById('wiz-go-ai').onclick = function() { step = 'ai'; renderWizard(); };
        document.getElementById('wiz-go-tpl').onclick = function() { step = 'templates'; renderWizard(); };
        document.getElementById('wiz-go-blank').onclick = function() { step = 'blank'; renderWizard(); };
      } else if (step === 'templates') {
        modal.querySelectorAll('[data-tpl-id]').forEach(function(btn) {
          btn.onclick = function() {
            var tid = btn.getAttribute('data-tpl-id');
            var tpl = TEMPLATES.filter(function(t) { return t.id === tid; })[0];
            if (!tpl || !TV.Projects || !TV.Projects.createProjectFromObject) return;
            var proj = tpl.buildProject(new Date().toISOString());
            modal.classList.remove('show');
            TV.Projects.createProjectFromObject(proj);
            setMode('design', true);
            if (TV.setPreset) TV.setPreset('hero');
            if (TV.switchTab) TV.switchTab('layers');
            if (TV.showToast) TV.showToast('Created "' + proj.name + '" from template!');
          };
        });
      } else if (step === 'blank') {
        document.getElementById('wiz-sh-rect').onclick = function() { blankShape = 'rectangle'; renderWizard(); };
        document.getElementById('wiz-sh-l').onclick = function() { blankShape = 'l-shape'; renderWizard(); };
        document.getElementById('wiz-blank-create').onclick = function() {
          if (!TV.Projects || !TV.Projects.createProjectFromObject) return;
          var name = (document.getElementById('wiz-blank-name').value || '').trim();
          var rw = Math.max(48, Math.min(480, Number(document.getElementById('wiz-w').value) || 144));
          var rd = Math.max(48, Math.min(480, Number(document.getElementById('wiz-d').value) || 120));
          var rh = Math.max(72, Math.min(144, Number(document.getElementById('wiz-h').value) || 96));
          var now = new Date().toISOString();
          var proj = {
            id: 'proj-' + Date.now(),
            name: name || ('Custom Room (' + Math.round(rw / 12) + "'×" + Math.round(rd / 12) + "')"),
            type: 'custom',
            roomDims: { w: rw, d: rd, h: rh },
            roomSpec: {
              w: rw, d: rd, h: rh,
              shape: blankShape,
              cutout: blankShape === 'l-shape' ? { corner: 'back-right', w: Math.round(rw * 0.36), d: Math.round(rd * 0.38) } : null,
              wallMaterial: 'paint', wallColor: '#e9e6df', trimColor: '#ffffff', floorType: 'hardwood',
              openings: [], partitions: [], zones: []
            },
            stage: 'finished',
            doorSwings: { french: 'inswing', masonite: 'inswing' },
            items: [],
            electrical: { devices: [], runs: [], showOverlay: true },
            createdAt: now, updatedAt: now
          };
          modal.classList.remove('show');
          TV.Projects.createProjectFromObject(proj);
          setMode('design', true);
          if (TV.switchTab) TV.switchTab('layers');
        };
      } else if (step === 'ai') {
        function renderWizThumbs() {
          var tw = document.getElementById('wiz-ai-thumbs');
          if (!tw) return;
          tw.innerHTML = '';
          wizFiles.forEach(function(a) {
            var d = document.createElement('div');
            d.className = 'ai-thumb';
            d.innerHTML = '<img src="' + a.dataUrl + '" alt="" /><button title="Remove">×</button>';
            d.querySelector('button').onclick = function() {
              wizFiles = wizFiles.filter(function(x) { return x.id !== a.id; });
              renderWizThumbs();
            };
            tw.appendChild(d);
          });
        }
        function addFiles(list) {
          if (!list || !list.length || !TV.AIStudio || !TV.AIStudio.readAttachmentFile) return;
          Array.prototype.slice.call(list, 0, 6).forEach(function(f) {
            var isPdf = String(f.type || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(String(f.name || ''));
            if (isPdf && TV.Intake && TV.Intake.openPdfPicker) {
              modal.classList.remove('show');
              TV.Intake.openPdfPicker(f, function(selectedPages) {
                (selectedPages || []).forEach(function(pg) { wizFiles.push(pg); });
                renderWizard();
                renderWizThumbs();
              });
              return;
            }
            TV.AIStudio.readAttachmentFile(f, function(att) {
              att.tag = att.tag || 'Inspo Photo';
              wizFiles.push(att);
              renderWizThumbs();
            });
          });
        }
        var drop = document.getElementById('wiz-ai-drop');
        var finp = document.getElementById('wiz-ai-files');
        if (drop && finp) {
          drop.onclick = function() { finp.click(); };
          finp.onchange = function() { addFiles(this.files); this.value = ''; };
          drop.ondragover = function(e) { e.preventDefault(); drop.classList.add('over'); };
          drop.ondragleave = function() { drop.classList.remove('over'); };
          drop.ondrop = function(e) { e.preventDefault(); drop.classList.remove('over'); addFiles(e.dataTransfer && e.dataTransfer.files); };
        }
        renderWizThumbs();
        document.getElementById('wiz-ai-run').onclick = function() {
          var notes = (document.getElementById('wiz-ai-notes').value || '').trim();
          var pName = (document.getElementById('wiz-ai-name').value || '').trim();
          if (!wizFiles.length && !notes) {
            if (TV.showToast) TV.showToast('Upload a PDF/photo or describe the room first.');
            return;
          }
          modal.classList.remove('show');
          if (TV.AIStudio && TV.AIStudio.generateRoomFromFiles) {
            TV.AIStudio.generateRoomFromFiles({
              projectName: pName,
              dims: {},
              prompt: notes,
              pages: wizFiles.map(function(a) {
                return { name: a.name, tag: a.tag || 'Inspo Photo', pageNum: a.pageNum || null, imageDataUrl: a.dataUrl, extractedText: a.extractedText || '' };
              }),
              files: wizFiles.map(function(a) { return a.dataUrl; })
            });
          }
        };
      }
    }

    renderWizard();
  }

  bindWorkspaceBar();
  setTimeout(applyWorkspaceModeUI, 0);
  if (TV.onRoomChange) {
    TV.onRoomChange(function() {
      setTimeout(applyWorkspaceModeUI, 0);
    });
  }

  TV.WorkspaceMode = {
    getMode: function() { return currentMode; },
    setMode: setMode,
    sync: applyWorkspaceModeUI
  };

  TV.ProjectWizard = {
    open: openNewProjectWizard,
    TEMPLATES: TEMPLATES
  };
})();
