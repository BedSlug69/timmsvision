(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.THREE) return;
  var THREE = TV.THREE;
  var room = TV.room;

  var AI_SETTINGS_KEY = 'timms_vision_ai_settings_v1';

  // ---- Device Catalog (real-world inches & NEC mounting heights) ----
  var DEVICES = [
    // Receptacles
    { id: 'gfci-20a', name: '20A GFCI / WR Outlet', cat: 'outlets', mount: 'wall', defaultY: 18, circuit: 'C1: 20A Outlets (12/2)', gauge: '12/2', amps: 20, gfci: true, wr: true, color: '#f8fafc', tag: 'GFCI' },
    { id: 'vanity-gfci', name: '20A Vanity / Counter GFCI', cat: 'outlets', mount: 'wall', defaultY: 44, circuit: 'C5: 20A Bath GFCI (12/2)', gauge: '12/2', amps: 20, gfci: true, wr: false, color: '#f8fafc', tag: '44" GFCI' },
    { id: 'duplex-15a', name: '15A Tamper-Resistant Outlet', cat: 'outlets', mount: 'wall', defaultY: 18, circuit: 'C1: 20A Outlets (12/2)', gauge: '12/2', amps: 15, gfci: false, wr: false, color: '#f8fafc', tag: 'TR' },
    { id: 'usb-outlet', name: '20A GFCI + USB-C Outlet', cat: 'outlets', mount: 'wall', defaultY: 18, circuit: 'C1: 20A Outlets (12/2)', gauge: '12/2', amps: 20, gfci: true, wr: false, color: '#f8fafc', tag: 'USB-C' },
    { id: 'tv-recessed', name: 'Recessed TV / Media Outlet', cat: 'outlets', mount: 'wall', defaultY: 60, circuit: 'C1: 20A Outlets (12/2)', gauge: '12/2', amps: 15, gfci: false, wr: false, color: '#e2e8f0', tag: '60" H' },
    { id: 'floor-outlet', name: 'Brass Floor Outlet Box', cat: 'outlets', mount: 'floor', defaultY: 0, circuit: 'C1: 20A Outlets (12/2)', gauge: '12/2', amps: 20, gfci: true, wr: false, color: '#d4a34a', tag: 'Floor' },
    // Switches & Controls
    { id: 'switch-3way', name: '3-Way Rocker Switch', cat: 'switches', mount: 'wall', defaultY: 48, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/3', amps: 15, gfci: false, wr: false, color: '#f8fafc', tag: '3-Way' },
    { id: 'switch-1g', name: 'Single-Pole Rocker Switch', cat: 'switches', mount: 'wall', defaultY: 48, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/2', amps: 15, gfci: false, wr: false, color: '#f8fafc', tag: 'Switch' },
    { id: 'dimmer-fan', name: 'Dimmer + Fan Speed Control', cat: 'switches', mount: 'wall', defaultY: 48, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/3', amps: 15, gfci: false, wr: false, color: '#f8fafc', tag: 'Dimmer' },
    { id: 'radiant-thermostat', name: 'Radiant Floor Thermostat', cat: 'switches', mount: 'wall', defaultY: 54, circuit: 'C6: Dedicated Radiant Heat (12/2)', gauge: '12/2', amps: 20, gfci: true, wr: false, color: '#38bdf8', tag: '54" TH' },
    // Lights & Ceiling
    { id: 'recessed-6in', name: '6" LED Recessed Wafer Light', cat: 'lights', mount: 'ceiling', defaultY: 91, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/2', amps: 15, gfci: false, wr: true, color: '#fef9c3', tag: 'LED' },
    { id: 'bath-exhaust-fan', name: 'Bath Exhaust Fan (80–110 CFM)', cat: 'lights', mount: 'ceiling', defaultY: 91, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/2', amps: 15, gfci: true, wr: true, color: '#e2e8f0', tag: 'Exhaust' },
    { id: 'ceiling-fan-box', name: 'Fan-Rated Ceiling Box + Fan', cat: 'lights', mount: 'ceiling', defaultY: 91, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/3', amps: 15, gfci: false, wr: true, color: '#cbd5e1', tag: 'Fan' },
    { id: 'pendant-light', name: 'Hanging Pendant Light', cat: 'lights', mount: 'ceiling', defaultY: 91, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/2', amps: 15, gfci: false, wr: false, color: '#fde68a', tag: 'Ceil' },
    { id: 'wall-sconce', name: 'Damp-Rated Vanity / Wall Sconce', cat: 'lights', mount: 'wall', defaultY: 68, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/2', amps: 15, gfci: false, wr: true, color: '#fef08a', tag: 'Sconce' },
    { id: 'exterior-lantern', name: 'Exterior Entry Coach Light', cat: 'lights', mount: 'wall', defaultY: 66, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/2', amps: 15, gfci: false, wr: true, color: '#fde047', tag: 'Entry' },
    // Supply / Junction
    { id: 'subpanel-feed', name: 'House Panel / Home-Run Feed', cat: 'power', mount: 'wall', defaultY: 78, circuit: 'Home Run Feed', gauge: '12/2', amps: 20, gfci: false, wr: false, color: '#64748b', tag: 'Feed' },
    { id: 'junction-box', name: 'Ceiling Junction Box', cat: 'power', mount: 'ceiling', defaultY: 91, circuit: 'C1: 20A Outlets (12/2)', gauge: '12/2', amps: 20, gfci: false, wr: false, color: '#94a3b8', tag: 'J-Box' }
  ];

  var CIRCUITS = [
    'C1: 20A Outlets (12/2)',
    'C2: 15A Lighting (14/2)',
    'C3: Dedicated 20A Heater/AC (12/2)',
    'C4: Exterior / Porch 20A GFCI (12/2)',
    'C5: 20A Bath GFCI (12/2)',
    'C6: Dedicated Radiant Heat (12/2)',
    'Home Run Feed'
  ];

  var GAUGE_COLORS = {
    '12/2': 0xfacc15, // Yellow NM-B (20A)
    '14/2': 0xe2e8f0, // White NM-B (15A)
    '14/3': 0xf87171, // Red 3-way / fan leg
    '12/3': 0xfb923c, // Orange 20A 3-wire
    'EMT':  0x94a3b8  // Steel conduit (Chicago etc.)
  };

  function getDef(id) {
    for (var i = 0; i < DEVICES.length; i++) {
      if (DEVICES[i].id === id) return DEVICES[i];
    }
    return DEVICES[0];
  }

  // ---- Three.js Groups ----
  var elecRoot = new THREE.Group();
  elecRoot.name = 'electrical';
  TV.scene.add(elecRoot);

  var devicesGroup = new THREE.Group();
  devicesGroup.name = 'elec-devices';
  var runsGroup = new THREE.Group();
  runsGroup.name = 'elec-runs';
  var clashGroup = new THREE.Group();
  clashGroup.name = 'elec-clashes';
  elecRoot.add(devicesGroup);
  elecRoot.add(runsGroup);
  elecRoot.add(clashGroup);

  // ---- State ----
  var devices = [];       // [{ id, type, label, mount, wall, roomId, affHeight, x, y, z, circuit, gauge, gfci, wr }]
  var runs = [];          // [{ id, fromId, toId, gauge, circuit }]
  var meshMap = {};       // id -> Group
  var selectedId = null;
  var connectFromId = null;
  var selectionRing = null;
  var showOverlay = true;
  var showRuns = true;
  var activeCat = 'all';
  var nextDevId = 1;
  var nextRunId = 1;
  var undoStack = [];
  var lastCodeReport = null; // From AI or local NEC analyzer
  var lastBoxClashes = [];   // Welded shared-wall back-to-back box warnings

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function getRoomHeight() {
    var b = room.getBounds();
    return b.ceilY || room.WALL_TOP_Y || 92;
  }

  function getDeviceById(id) {
    for (var i = 0; i < devices.length; i++) {
      if (devices[i].id === id) return devices[i];
    }
    return null;
  }

  function pushUndo() {
    undoStack.push(JSON.stringify({ devices: devices, runs: runs }));
    if (undoStack.length > 25) undoStack.shift();
  }

  function undoElectrical() {
    if (!undoStack.length) return;
    var snap = JSON.parse(undoStack.pop());
    devices = snap.devices || [];
    runs = snap.runs || [];
    selectedId = null;
    connectFromId = null;
    rebuildAll();
    notifyChanged();
    if (TV.showToast) TV.showToast('Undid electrical change');
  }

  function notifyChanged() {
    renderElectricSummary();
    if (TV.Moods && TV.Moods.refreshLamps) TV.Moods.refreshLamps();
    if (TV.History && TV.History.commit && !(TV.History.isRestoring && TV.History.isRestoring())) {
      TV.History.commit('Edit Electrical');
    }
    if (TV.Projects && TV.Projects.scheduleAutoSave) {
      TV.Projects.scheduleAutoSave();
    }
  }

  // ---- Multi-Room Helpers (Custom Suites Only — Zero Changes to My Porch!) ----
  function getSuiteRooms() {
    if (!room.isCustomRoom) return null;
    var MR = TV.MultiRoom;
    var rs = TV.getRoomSpec ? TV.getRoomSpec() : null;
    if (!MR || !rs) return null;
    return MR.normalizeRooms(rs);
  }

  function isMultiRoomSuite() {
    if (!room.isCustomRoom) return false;
    var MR = TV.MultiRoom;
    var rs = TV.getRoomSpec ? TV.getRoomSpec() : null;
    return !!(MR && rs && MR.isMultiRoom(rs));
  }

  function getDeviceHostRoom(dev, rooms) {
    if (!rooms || !rooms.length) return null;
    if (dev.roomId) {
      for (var i = 0; i < rooms.length; i++) {
        if (rooms[i].id === dev.roomId) return rooms[i];
      }
    }
    if (TV.MultiRoom && TV.MultiRoom.findRoomAt) {
      return TV.MultiRoom.findRoomAt(rooms, Number(dev.x) || 0, Number(dev.z) || 0) || rooms[0];
    }
    return rooms[0];
  }

  function getRoomBoundsForDevice(dev) {
    if (room.isCustomRoom) {
      var rooms = getSuiteRooms();
      if (rooms && rooms.length) {
        var hr = getDeviceHostRoom(dev, rooms);
        if (hr) {
          dev.roomId = hr.id;
          return {
            xLeft: hr.x - hr.w / 2,
            xRight: hr.x + hr.w / 2,
            zHouse: hr.z - hr.d / 2,
            zFront: hr.z + hr.d / 2,
            ceilY: hr.h || getRoomHeight(),
            roomObj: hr
          };
        }
      }
    }
    var b = room.getBounds();
    return { xLeft: b.xLeft, xRight: b.xRight, zHouse: b.zHouse, zFront: b.zFront, ceilY: getRoomHeight(), roomObj: null };
  }

  function wallNameToDir(w) {
    if (w === 'house' || w === 'back' || w === 'north') return 'house';
    if (w === 'main' || w === 'front' || w === 'south') return 'main';
    if (w === 'smaller' || w === 'left' || w === 'west') return 'smaller';
    if (w === 'door' || w === 'right' || w === 'east') return 'door';
    return 'house';
  }

  function wallLabelForUI(w) {
    if (!room.isCustomRoom) {
      return w === 'house' ? 'House Wall (-Z)' : w === 'main' ? 'Main Wall (+Z)' : w === 'smaller' ? 'Smaller Wall (-X)' : 'Door Wall (+X)';
    }
    return w === 'house' ? 'North Wall (-Z)' : w === 'main' ? 'South Wall (+Z)' : w === 'smaller' ? 'West Wall (-X)' : 'East Wall (+X)';
  }

  // ---- Clamp & Wall Geometry Math (Porch + Single-Room + Connected Multi-Room Suites) ----
  function snapDeviceToRoom(dev) {
    var b = getRoomBoundsForDevice(dev);
    var ceilY = b.ceilY || getRoomHeight();
    var pad = 3.5;

    if (dev.mount === 'ceiling') {
      dev.wall = 'ceiling';
      dev.x = Math.max(b.xLeft + 6, Math.min(b.xRight - 6, Number(dev.x) || (b.roomObj ? b.roomObj.x : 0)));
      dev.z = Math.max(b.zHouse + 6, Math.min(b.zFront - 6, Number(dev.z) || (b.roomObj ? b.roomObj.z : 0)));
      dev.y = ceilY - 0.6;
      dev.affHeight = Math.round(ceilY);
      return;
    }

    if (dev.mount === 'floor') {
      dev.wall = 'floor';
      dev.x = Math.max(b.xLeft + 6, Math.min(b.xRight - 6, Number(dev.x) || (b.roomObj ? b.roomObj.x : 0)));
      dev.z = Math.max(b.zHouse + 6, Math.min(b.zFront - 6, Number(dev.z) || (b.roomObj ? b.roomObj.z : 0)));
      dev.y = room.floorY(dev.x, dev.z) + 0.15;
      dev.affHeight = 0;
      return;
    }

    // Wall-mounted device: snap cleanly to interior face of chosen wall (respecting room floorY + AFF)
    var w = wallNameToDir(dev.wall || 'house');
    dev.wall = w;
    var flY = room.floorY(Number(dev.x) || 0, Number(dev.z) || 0);
    var minY = flY + 8;
    var maxY = ceilY - 4;
    var rawY = (dev.y !== undefined && !isNaN(Number(dev.y))) ? Number(dev.y) : (flY + (Number(dev.affHeight) || 18));
    dev.y = Math.max(minY, Math.min(maxY, rawY));
    dev.affHeight = Math.max(6, Math.round(dev.y - flY));

    if (w === 'house') {
      dev.x = Math.max(b.xLeft + pad, Math.min(b.xRight - pad, Number(dev.x) || 0));
      dev.z = b.zHouse + 0.45;
    } else if (w === 'main') {
      dev.x = Math.max(b.xLeft + pad, Math.min(b.xRight - pad, Number(dev.x) || 0));
      dev.z = b.zFront - 0.45;
    } else if (w === 'smaller') {
      dev.z = Math.max(b.zHouse + pad, Math.min(b.zFront - pad, Number(dev.z) || 0));
      dev.x = b.xLeft + 0.45;
    } else if (w === 'door') {
      dev.z = Math.max(b.zHouse + pad, Math.min(b.zFront - pad, Number(dev.z) || 0));
      dev.x = b.xRight - 0.45;
    }
  }

  function wallRotationY(wall) {
    if (wall === 'house') return 0;               // faces +Z (into room)
    if (wall === 'main') return Math.PI;          // faces -Z (into room)
    if (wall === 'smaller') return Math.PI / 2;   // faces +X (into room)
    if (wall === 'door') return -Math.PI / 2;     // faces -X (into room)
    return 0;
  }

  // ---- Build Realistic 3D Device Geometry ----
  function buildDeviceMesh(dev) {
    var g = new THREE.Group();
    var def = getDef(dev.type);

    var plateMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.05 });
    var darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.1 });
    var boxMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.6, metalness: 0.1 }); // Classic blue electrical box
    var brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a34a, roughness: 0.32, metalness: 0.65 });
    var glowMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3, emissive: 0xfde047, emissiveIntensity: 0.65, roughness: 0.2
    });
    var metalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.55 });

    if (dev.type === 'gfci-20a' || dev.type === 'vanity-gfci' || dev.type === 'duplex-15a' || dev.type === 'usb-outlet' || dev.type === 'tv-recessed') {
      var isTV = dev.type === 'tv-recessed';
      var pw = isTV ? 5.0 : 3.0;
      var ph = isTV ? 5.0 : 4.75;
      // Blue rough-in box tucked slightly behind plate
      var backBox = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.5, ph - 0.8, 1.8), boxMat);
      backBox.position.set(0, 0, -0.95);
      g.add(backBox);
      // Cover plate
      var plate = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.32), plateMat);
      plate.position.set(0, 0, 0.16);
      g.add(plate);
      // Receptacle face
      var face = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.7, 0.16), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 }));
      face.position.set(0, 0, 0.36);
      g.add(face);
      // Two sockets
      for (var s = -1; s <= 1; s += 2) {
        var slotL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 0.08), darkMat);
        slotL.position.set(-0.28, s * 0.72, 0.46);
        g.add(slotL);
        var slotR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.08), darkMat);
        slotR.position.set(0.28, s * 0.72, 0.46);
        g.add(slotR);
        var gnd = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.08), darkMat);
        gnd.position.set(0, s * 0.72 - 0.34, 0.46);
        g.add(gnd);
      }
      if (dev.gfci || dev.type === 'gfci-20a' || dev.type === 'vanity-gfci' || dev.type === 'usb-outlet') {
        // Test/Reset buttons + green status LED
        var btnT = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.12), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
        btnT.position.set(-0.28, 0.0, 0.47);
        g.add(btnT);
        var btnR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.12), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
        btnR.position.set(0.28, 0.0, 0.47);
        g.add(btnR);
        var led = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.1), new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.9 }));
        led.position.set(0.48, 1.1, 0.47);
        g.add(led);
      }
      if (dev.type === 'usb-outlet') {
        var usb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.1), new THREE.MeshStandardMaterial({ color: 0x0ea5e9 }));
        usb.position.set(0, -1.15, 0.47);
        g.add(usb);
      }
    } else if (dev.type === 'radiant-thermostat') {
      var thBox = new THREE.Mesh(new THREE.BoxGeometry(3.0, 4.2, 1.8), boxMat);
      thBox.position.set(0, 0, -0.95);
      var thBody = new THREE.Mesh(new THREE.BoxGeometry(3.6, 5.2, 0.9), plateMat);
      thBody.position.set(0, 0, 0.45);
      var thScr = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 0.15), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.5 }));
      thScr.position.set(0, 0.75, 0.92);
      g.add(thBox, thBody, thScr);
    } else if (dev.type === 'bath-exhaust-fan') {
      var exGrille = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.65, 10.5), plateMat);
      exGrille.position.set(0, -0.32, 0);
      var exHousing = new THREE.Mesh(new THREE.BoxGeometry(9.0, 4.0, 9.0), metalMat);
      exHousing.position.set(0, 2.0, 0);
      var exSlats = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.15, 8.2), darkMat);
      exSlats.position.set(0, -0.66, 0);
      g.add(exGrille, exHousing, exSlats);
    } else if (dev.type === 'floor-outlet') {
      var base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.7, 0.4, 24), brassMat);
      base.position.set(0, 0.2, 0);
      g.add(base);
      var cap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.16, 16), darkMat);
      cap1.position.set(-0.85, 0.42, 0);
      g.add(cap1);
      var cap2 = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.16, 16), darkMat);
      cap2.position.set(0.85, 0.42, 0);
      g.add(cap2);
    } else if (dev.type === 'switch-1g' || dev.type === 'switch-3way' || dev.type === 'dimmer-fan') {
      var swW = dev.type === 'dimmer-fan' ? 4.6 : 3.0;
      var swBox = new THREE.Mesh(new THREE.BoxGeometry(swW - 0.5, 4.0, 1.8), boxMat);
      swBox.position.set(0, 0, -0.95);
      g.add(swBox);
      var swPlate = new THREE.Mesh(new THREE.BoxGeometry(swW, 4.75, 0.32), plateMat);
      swPlate.position.set(0, 0, 0.16);
      g.add(swPlate);
      var paddle = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.6, 0.28), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25 }));
      paddle.position.set(dev.type === 'dimmer-fan' ? -0.9 : 0, 0, 0.42);
      paddle.rotation.x = -0.12;
      g.add(paddle);
      if (dev.type === 'switch-3way') {
        var dot3 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.12), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.6 }));
        dot3.position.set(0, 1.0, 0.55);
        g.add(dot3);
      }
      if (dev.type === 'dimmer-fan') {
        var slider = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 0.24), new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3 }));
        slider.position.set(0.95, 0, 0.42);
        g.add(slider);
      }
    } else if (dev.type === 'recessed-6in') {
      var trim = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 0.45, 24), plateMat);
      trim.position.set(0, -0.22, 0);
      g.add(trim);
      var lens = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.85, 0.18, 24), glowMat);
      lens.userData.isLampGlow = true;
      lens.position.set(0, -0.42, 0);
      g.add(lens);
      var can = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 2.2, 20), metalMat);
      can.position.set(0, 1.0, 0);
      g.add(can);
    } else if (dev.type === 'ceiling-fan-box') {
      // Fan-rated ceiling canopy + downrod + 5 blades + light kit
      var canopy = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 2.5, 1.5, 20), metalMat);
      canopy.position.set(0, -0.75, 0);
      g.add(canopy);
      var rod = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 6.0, 12), metalMat);
      rod.position.set(0, -4.5, 0);
      g.add(rod);
      var hub = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 2.2, 24), metalMat);
      hub.position.set(0, -8.0, 0);
      g.add(hub);
      var bladeMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 });
      for (var bi = 0; bi < 5; bi++) {
        var ang = (bi / 5) * Math.PI * 2;
        var bWrap = new THREE.Group();
        bWrap.position.set(0, -8.0, 0);
        bWrap.rotation.y = ang;
        var blade = new THREE.Mesh(new THREE.BoxGeometry(20, 0.35, 4.8), bladeMat);
        blade.position.set(13, 0, 0);
        bWrap.add(blade);
        g.add(bWrap);
      }
      var fLight = new THREE.Mesh(new THREE.SphereGeometry(3.5, 16, 12), glowMat);
      fLight.userData.isLampGlow = true;
      fLight.scale.set(1, 0.55, 1);
      fLight.position.set(0, -9.8, 0);
      g.add(fLight);
    } else if (dev.type === 'pendant-light') {
      var pCanopy = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.8, 18), darkMat);
      pCanopy.position.set(0, -0.4, 0);
      g.add(pCanopy);
      var cord = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 16, 8), darkMat);
      cord.position.set(0, -8.5, 0);
      g.add(cord);
      var shade = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 6.0, 5.5, 20, 1, false), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, side: THREE.DoubleSide }));
      shade.position.set(0, -18.0, 0);
      g.add(shade);
      var bulb = new THREE.Mesh(new THREE.SphereGeometry(2.0, 14, 12), glowMat);
      bulb.userData.isLampGlow = true;
      bulb.position.set(0, -19.5, 0);
      g.add(bulb);
    } else if (dev.type === 'wall-sconce' || dev.type === 'exterior-lantern') {
      var back = new THREE.Mesh(new THREE.BoxGeometry(4.5, 6.5, 0.8), darkMat);
      back.position.set(0, 0, 0.4);
      g.add(back);
      var arm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 3.6), darkMat);
      arm.position.set(0, 1.2, 2.2);
      g.add(arm);
      var globe = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 5.6, 16), glowMat);
      globe.userData.isLampGlow = true;
      globe.position.set(0, -0.6, 3.6);
      g.add(globe);
    } else if (dev.type === 'subpanel-feed') {
      var panel = new THREE.Mesh(new THREE.BoxGeometry(10, 14, 2.2), metalMat);
      panel.position.set(0, 0, 1.1);
      g.add(panel);
      var door = new THREE.Mesh(new THREE.BoxGeometry(8.8, 12.6, 0.3), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.4 }));
      door.position.set(0, 0, 2.3);
      g.add(door);
      var bolt = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.4, 0.2), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xfacc15, emissiveIntensity: 0.5 }));
      bolt.position.set(0, 0, 2.5);
      g.add(bolt);
    } else {
      // Junction box
      var jb = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 4.2), metalMat);
      jb.position.set(0, -1.1, 0);
      g.add(jb);
    }

    // Tag every child mesh with elecId for raycasting
    g.traverse(function(c) {
      if (c.isMesh) {
        c.userData.elecId = dev.id;
      }
    });

    // Invisible slightly larger hit target so outlets/switches are effortless to tap on phones!
    var hitSize = dev.mount === 'ceiling' ? [10, 5, 10] : [7.5, 7.5, 4.5];
    var hitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(hitSize[0], hitSize[1], hitSize[2]),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.userData.elecId = dev.id;
    g.add(hitMesh);

    return g;
  }

  function syncDeviceTransform(dev) {
    var m = meshMap[dev.id];
    if (!m) return;
    snapDeviceToRoom(dev);
    m.position.set(dev.x, dev.y, dev.z);
    if (dev.mount === 'wall') {
      m.rotation.set(0, wallRotationY(dev.wall), 0);
    } else {
      m.rotation.set(0, 0, 0);
    }
  }

  // ---- GPU Memory Hygiene: recursively dispose geometries & materials before dropping meshes ----
  function disposeTree(obj) {
    if (!obj) return;
    obj.traverse(function(n) {
      if (n.geometry) n.geometry.dispose();
      if (n.material) {
        var mats = Array.isArray(n.material) ? n.material : [n.material];
        mats.forEach(function(m) { if (m && m.dispose) m.dispose(); });
      }
    });
  }

  function clearGroup(grp) {
    while (grp.children.length) {
      var ch = grp.children[grp.children.length - 1];
      grp.remove(ch);
      disposeTree(ch);
    }
  }

  function updateSelectionRing() {
    if (selectionRing) {
      elecRoot.remove(selectionRing);
      disposeTree(selectionRing);
      selectionRing = null;
    }
    if (!selectedId) return;
    var m = meshMap[selectedId];
    if (!m) return;
    selectionRing = new THREE.BoxHelper(m, 0xfacc15);
    elecRoot.add(selectionRing);
  }

  // ---- 3D Orthogonal Romex Wire Router ----
  function computeRunPoints(devA, devB) {
    var b = room.getBounds();
    var ceilY = getRoomHeight() - 1.2;
    var pA = new THREE.Vector3(devA.x, devA.y, devA.z);
    var pB = new THREE.Vector3(devB.x, devB.y, devB.z);

    // Same wall: neat framing-cavity horizontal or top-plate jump
    if (devA.mount === 'wall' && devB.mount === 'wall' && devA.wall === devB.wall) {
      var midY = (devA.y <= 30 && devB.y <= 30) ? Math.min(devA.y, devB.y) : Math.max(devA.y, devB.y);
      // If both low outlets on same wall, run cleanly at 18" height along wall!
      if (Math.abs(devA.y - devB.y) < 4) {
        return [pA, pB];
      }
      return [
        pA,
        new THREE.Vector3(devA.x, midY, devA.z),
        new THREE.Vector3(devB.x, midY, devB.z),
        pB
      ];
    }

    // Ceiling-to-ceiling: run neatly across ceiling joists
    if (devA.mount === 'ceiling' && devB.mount === 'ceiling') {
      return [
        pA,
        new THREE.Vector3(devB.x, ceilY, devA.z),
        pB
      ];
    }

    // Wall to Ceiling (or different walls): route cleanly up stud bay -> top plate -> ceiling -> drop down stud bay
    var pts = [pA];
    if (devA.mount === 'wall') {
      pts.push(new THREE.Vector3(devA.x, ceilY, devA.z));
    }
    if (devA.mount === 'floor') {
      // Floor outlet runs under deck to nearest house/main wall then up
      pts.push(new THREE.Vector3(devA.x, devA.y - 2.5, devA.z));
      pts.push(new THREE.Vector3(devB.x, devA.y - 2.5, devB.z));
      pts.push(pB);
      return pts;
    }
    if (devB.mount === 'floor') {
      pts.push(new THREE.Vector3(devA.x, devB.y - 2.5, devA.z));
      pts.push(new THREE.Vector3(devB.x, devB.y - 2.5, devB.z));
      pts.push(pB);
      return pts;
    }

    // Corner bridge at ceiling height
    pts.push(new THREE.Vector3(devB.x, ceilY, devA.z));
    pts.push(new THREE.Vector3(devB.x, ceilY, devB.z));
    if (devB.mount === 'wall') {
      pts.push(pB);
    } else {
      pts[pts.length - 1] = pB;
    }
    return pts;
  }

  function polylineLengthInches(pts) {
    var total = 0;
    for (var i = 1; i < pts.length; i++) {
      total += pts[i - 1].distanceTo(pts[i]);
    }
    return total;
  }

  function rebuildRuns() {
    clearGroup(runsGroup);
    runsGroup.visible = showOverlay && showRuns;
    if (!showOverlay || !showRuns) return;

    runs.forEach(function(run) {
      var a = getDeviceById(run.fromId);
      var b = getDeviceById(run.toId);
      if (!a || !b) return;
      var pts = computeRunPoints(a, b);
      // Filter duplicate consecutive vertices
      var clean = [pts[0]];
      for (var i = 1; i < pts.length; i++) {
        if (pts[i].distanceTo(clean[clean.length - 1]) > 0.25) clean.push(pts[i]);
      }
      if (clean.length < 2) return;

      var col = GAUGE_COLORS[run.gauge] || 0xfacc15;
      var mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.25,
        roughness: 0.35
      });

      // Build clean cylindrical segments + corner elbows so runs are super crisp on mobile & desktop!
      for (var k = 1; k < clean.length; k++) {
        var p1 = clean[k - 1];
        var p2 = clean[k];
        var segVec = new THREE.Vector3().subVectors(p2, p1);
        var len = segVec.length();
        if (len < 0.2) continue;
        var cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, len, 8), mat);
        cyl.position.copy(p1).addScaledVector(segVec, 0.5);
        cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), segVec.clone().normalize());
        runsGroup.add(cyl);
      }
    });
  }

  // ---- Welded Shared-Wall Back-to-Back Box Clash Detector (Multi-Room Suites) ----
  function mapElecWallToMRWall(ew) {
    if (ew === 'house') return 'back';
    if (ew === 'main') return 'front';
    if (ew === 'smaller') return 'left';
    if (ew === 'door') return 'right';
    return ew;
  }

  function detectSharedWallBoxClashes() {
    var clashes = [];
    clearGroup(clashGroup);
    if (!room.isCustomRoom || !isMultiRoomSuite()) {
      lastBoxClashes = [];
      return clashes;
    }
    var MR = TV.MultiRoom;
    var rooms = getSuiteRooms();
    var sharedWalls = MR.detectSharedWalls(rooms);
    if (!sharedWalls.length) {
      lastBoxClashes = [];
      return clashes;
    }

    var wallDevs = devices.filter(function(d) { return d.mount === 'wall'; });
    sharedWalls.forEach(function(sw) {
      var onA = [], onB = [];
      wallDevs.forEach(function(d) {
        var mrW = mapElecWallToMRWall(d.wall);
        var along = sw.axis === 'z' ? Number(d.z) : Number(d.x);
        if (along < sw.s0 - 1 || along > sw.s1 + 1) return;
        if (d.roomId === sw.roomA.id && mrW === sw.wallA.name) onA.push({ dev: d, along: along });
        else if (d.roomId === sw.roomB.id && mrW === sw.wallB.name) onB.push({ dev: d, along: along });
      });

      onA.forEach(function(a) {
        onB.forEach(function(b) {
          var hDist = Math.abs(a.along - b.along);
          if (hDist < 6.0) {
            clashes.push({
              id: a.dev.id + '<->' + b.dev.id,
              devA: a.dev.id,
              devB: b.dev.id,
              roomA: sw.roomA.name,
              roomB: sw.roomB.name,
              distIn: +hDist.toFixed(1),
              x: (a.dev.x + b.dev.x) / 2,
              y: (a.dev.y + b.dev.y) / 2,
              z: (a.dev.z + b.dev.z) / 2,
              message: 'Back-to-back boxes on shared wall between ' + sw.roomA.name + ' & ' + sw.roomB.name + ' (' + a.dev.label + ' & ' + b.dev.label + ', ' + hDist.toFixed(1) + '" apart) — offset 1 stud bay (≥6") to avoid cavity/sound clash'
            });
          }
        });
      });
    });

    if (showOverlay && clashes.length) {
      var ringMat = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
      clashes.forEach(function(cl) {
        var r1 = new THREE.Mesh(new THREE.RingGeometry(3.2, 4.8, 20), ringMat);
        r1.position.set(cl.x, cl.y, cl.z);
        var r2 = r1.clone();
        r2.rotation.y = Math.PI / 2;
        clashGroup.add(r1, r2);
      });
    }
    lastBoxClashes = clashes;
    return clashes;
  }

  function rebuildAll() {
    clearGroup(devicesGroup);
    meshMap = {};
    devicesGroup.visible = showOverlay;
    clashGroup.visible = showOverlay;

    devices.forEach(function(dev) {
      snapDeviceToRoom(dev);
      var mesh = buildDeviceMesh(dev);
      meshMap[dev.id] = mesh;
      devicesGroup.add(mesh);
      syncDeviceTransform(dev);
    });
    rebuildRuns();
    detectSharedWallBoxClashes();
    updateSelectionRing();
    renderInspector();
    renderElectricSummary();
  }

  // ---- Auto-Route Wire Runs by Circuit ----
  function autoRouteRuns(preferEMT) {
    pushUndo();
    runs = [];
    if (!devices.length) {
      rebuildRuns();
      notifyChanged();
      return;
    }

    var feed = null;
    for (var i = 0; i < devices.length; i++) {
      if (devices[i].type === 'subpanel-feed') { feed = devices[i]; break; }
    }

    // Group non-feed devices by circuit
    var byCircuit = {};
    devices.forEach(function(d) {
      if (d.type === 'subpanel-feed') return;
      var c = d.circuit || 'C1: 20A Outlets (12/2)';
      if (!byCircuit[c]) byCircuit[c] = [];
      byCircuit[c].push(d);
    });

    Object.keys(byCircuit).forEach(function(circ) {
      var list = byCircuit[circ];
      if (!list.length) return;
      var isLighting = /lighting|14\/2|light/i.test(circ);
      var switches = list.filter(function(d) { return d.type.indexOf('switch') === 0 || d.type === 'dimmer-fan'; });
      var lights = list.filter(function(d) { return d.mount === 'ceiling' || d.type === 'wall-sconce' || d.type === 'exterior-lantern'; });
      var others = list.filter(function(d) { return switches.indexOf(d) === -1 && lights.indexOf(d) === -1; });

      var baseGauge = preferEMT ? 'EMT' : (isLighting ? '14/2' : '12/2');

      function addRun(a, b, g) {
        if (!a || !b || a.id === b.id) return;
        runs.push({ id: 'r-' + (nextRunId++), fromId: a.id, toId: b.id, gauge: g || baseGauge, circuit: circ });
      }

      if (switches.length) {
        // Connect feed -> first switch -> additional 3-way switches (14/3) -> lights daisy chain
        var prev = feed;
        switches.forEach(function(sw, idx) {
          if (prev) addRun(prev, sw, preferEMT ? 'EMT' : (idx > 0 ? '14/3' : baseGauge));
          prev = sw;
        });
        // Daisy-chain lights from last switch
        var remaining = lights.slice();
        var cur = prev;
        while (remaining.length) {
          var bestIdx = 0;
          var bestDist = Infinity;
          for (var j = 0; j < remaining.length; j++) {
            var dist = Math.hypot(remaining[j].x - cur.x, remaining[j].z - cur.z);
            if (dist < bestDist) { bestDist = dist; bestIdx = j; }
          }
          var nxt = remaining.splice(bestIdx, 1)[0];
          var isFan = nxt.type === 'ceiling-fan-box';
          addRun(cur, nxt, preferEMT ? 'EMT' : (isFan ? '14/3' : baseGauge));
          cur = nxt;
        }
      } else if (lights.length) {
        var remL = lights.slice();
        var curL = feed || remL.shift();
        while (remL.length) {
          var bIdx = 0, bD = Infinity;
          for (var l = 0; l < remL.length; l++) {
            var dd = Math.hypot(remL[l].x - curL.x, remL[l].z - curL.z);
            if (dd < bD) { bD = dd; bIdx = l; }
          }
          var nxtL = remL.splice(bIdx, 1)[0];
          addRun(curL, nxtL, baseGauge);
          curL = nxtL;
        }
      }

      // Outlets / other devices: nearest-neighbor daisy chain from feed
      if (others.length) {
        var remO = others.slice();
        var curO = feed || remO.shift();
        while (remO.length) {
          var oIdx = 0, oD = Infinity;
          for (var m = 0; m < remO.length; m++) {
            var od = Math.hypot(remO[m].x - curO.x, remO[m].z - curO.z);
            if (od < oD) { oD = od; oIdx = m; }
          }
          var nxtO = remO.splice(oIdx, 1)[0];
          addRun(curO, nxtO, preferEMT ? 'EMT' : (nxtO.gauge || baseGauge));
          curO = nxtO;
        }
      }
    });

    rebuildRuns();
    notifyChanged();
  }

  // ---- Live NEC Code Checker & Wire Footage Estimator ----
  function computeStatsAndChecks() {
    var footage = { '12/2': 0, '14/2': 0, '14/3': 0, '12/3': 0, 'EMT': 0 };
    runs.forEach(function(r) {
      var a = getDeviceById(r.fromId);
      var b = getDeviceById(r.toId);
      if (!a || !b) return;
      var inches = polylineLengthInches(computeRunPoints(a, b));
      // Add 18" pigtail/box slack per end + 15% routing margin
      var ft = ((inches + 36) / 12) * 1.15;
      var g = footage[r.gauge] !== undefined ? r.gauge : '12/2';
      footage[g] += ft;
    });

    var outlets = devices.filter(function(d) {
      return d.type === 'gfci-20a' || d.type === 'vanity-gfci' || d.type === 'duplex-15a' || d.type === 'usb-outlet' || d.type === 'floor-outlet' || d.type === 'tv-recessed';
    });
    var gfciCount = outlets.filter(function(d) { return d.gfci || d.type === 'gfci-20a' || d.type === 'vanity-gfci' || d.type === 'usb-outlet'; }).length;
    var switches = devices.filter(function(d) { return d.type.indexOf('switch') === 0 || d.type === 'dimmer-fan' || d.type === 'radiant-thermostat'; });
    var lights = devices.filter(function(d) { return d.type === 'recessed-6in' || d.type === 'bath-exhaust-fan' || d.type === 'ceiling-fan-box' || d.type === 'pendant-light' || d.type === 'wall-sconce' || d.type === 'exterior-lantern'; });
    var hasEntryLight = devices.some(function(d) { return d.type === 'exterior-lantern'; });
    var hasFan = devices.some(function(d) { return d.type === 'ceiling-fan-box'; });
    var boxClashes = detectSharedWallBoxClashes();

    var zip = TV.Projects && TV.Projects.getZipCode ? TV.Projects.getZipCode() : '';
    var isChicago = /^606/.test(zip);
    var isCA = /^9[0-6]/.test(zip);

    var checks = [];
    boxClashes.forEach(function(cl) {
      checks.push({ ok: false, sev: 'severe', text: cl.message });
    });
    if (devices.length === 0) {
      checks.push({ ok: false, sev: 'info', text: 'No electrical devices placed yet. Place manually below or click Auto-Layout / AI Suggest!' });
    } else {
      // NEC 210.52(A) wall spacing rule
      var b = room.getBounds();
      var perimFt = ((b.xRight - b.xLeft) * 2 + (b.zFront - b.zHouse) * 2) / 12;
      var minOutletsEst = Math.max(4, Math.ceil((perimFt - 10) / 12));
      if (outlets.length >= minOutletsEst) {
        checks.push({ ok: true, text: 'NEC 210.52(A): ' + outlets.length + ' outlets cover the ~' + Math.round(perimFt) + ' ft perimeter (max 12 ft spacing / 6 ft to any point).' });
      } else {
        checks.push({ ok: false, sev: 'warn', text: 'NEC 210.52(A): Only ' + outlets.length + ' outlet(s) placed — recommend at least ' + minOutletsEst + ' so no wall point is >6 ft from an outlet.' });
      }

      // GFCI / WR check for sunrooms & porches
      if (!room.isCustomRoom) {
        if (gfciCount > 0) {
          checks.push({ ok: true, text: 'NEC 210.8(A) / 406.9: GFCI/WR protection included (' + gfciCount + ' GFCI device' + (gfciCount > 1 ? 's' : '') + ' — protects downstream outlets on load side).' });
        } else if (outlets.length > 0) {
          checks.push({ ok: false, sev: 'severe', text: 'NEC 210.8(A): Enclosed porches/sunrooms require GFCI protection (use a 20A GFCI outlet first on the circuit or GFCI breaker).' });
        }
      }

      // Lighting & entry switches (NEC 210.70)
      if (lights.length > 0 && switches.length > 0) {
        checks.push({ ok: true, text: 'NEC 210.70(A)(1): ' + lights.length + ' light fixture(s) controlled by ' + switches.length + ' wall switch(es).' });
      } else if (lights.length > 0 && switches.length === 0) {
        checks.push({ ok: false, sev: 'warn', text: 'NEC 210.70(A)(1): Add a wall switch at the entry door(s) to control room lighting.' });
      }

      if (!room.isCustomRoom && !hasEntryLight) {
        checks.push({ ok: false, sev: 'warn', text: 'NEC 210.70(A)(2): Exterior entry doors (Masonite door) require an exterior switched entry light.' });
      }
      if (hasFan) {
        checks.push({ ok: true, text: 'NEC 314.27(C): Ceiling fan requires a listed fan-rated box (70 lb+ support) & 14/3 leg if separate light/fan switches.' });
      }
      if (outlets.length > 10) {
        checks.push({ ok: false, sev: 'warn', text: 'Load tip: Split >10 outlets across two 20A circuits (12/2 NM-B) for space heaters or playroom gear.' });
      }
      if (isChicago) {
        checks.push({ ok: false, sev: 'warn', text: 'ZIP ' + zip + ' (Chicago): Local code requires EMT metal conduit instead of NM-B Romex.' });
      }
      if (isCA) {
        checks.push({ ok: true, text: 'ZIP ' + zip + ' (CA Title 24): High-efficacy LED lighting + dimmer/vacancy switch recommended.' });
      }
    }

    return {
      footage: footage,
      outlets: outlets.length,
      gfciCount: gfciCount,
      switches: switches.length,
      lights: lights.length,
      checks: checks
    };
  }

  // ---- Add / Remove / Clear Devices ----
  function addDevice(opts) {
    opts = opts || {};
    if (!opts.skipUndo && TV.Share && TV.Share.guardEdit && TV.Share.guardEdit('Adding electrical devices')) return null;
    var def = getDef(opts.type || 'gfci-20a');
    if (!opts.skipUndo) pushUndo();

    var id = 'e-' + (nextDevId++);
    var wall = opts.wall || (def.mount === 'ceiling' ? 'ceiling' : def.mount === 'floor' ? 'floor' : 'house');
    var targetRoomId = opts.roomId || null;
    var actRoom = null;
    if (room.isCustomRoom && TV.MultiRoom && TV.getRoomSpec) {
      var rs = TV.getRoomSpec();
      var rooms = TV.MultiRoom.normalizeRooms(rs);
      if (targetRoomId) {
        actRoom = rooms.filter(function(r) { return r.id === targetRoomId; })[0] || null;
      }
      if (!actRoom) actRoom = TV.MultiRoom.getActiveRoom(rs);
      if (actRoom) targetRoomId = actRoom.id;
    }

    var b = actRoom
      ? { xLeft: actRoom.x - actRoom.w / 2, xRight: actRoom.x + actRoom.w / 2, zHouse: actRoom.z - actRoom.d / 2, zFront: actRoom.z + actRoom.d / 2 }
      : room.getBounds();
    var rCx = actRoom ? actRoom.x : 0;
    var rCz = actRoom ? actRoom.z : 0;
    var spread = ((devices.length % 4) - 1.5) * Math.min(14, (b.xRight - b.xLeft) * 0.16);
    var defaultX = rCx;
    var defaultZ = rCz;
    if (wall === 'house') { defaultX = rCx + spread; defaultZ = b.zHouse + 0.45; }
    else if (wall === 'main') { defaultX = rCx + spread; defaultZ = b.zFront - 0.45; }
    else if (wall === 'smaller') { defaultX = b.xLeft + 0.45; defaultZ = rCz + spread; }
    else if (wall === 'door') { defaultX = b.xRight - 0.45; defaultZ = rCz + spread; }

    var flY = room.floorY(opts.x !== undefined ? Number(opts.x) : defaultX, opts.z !== undefined ? Number(opts.z) : defaultZ);
    var affH = opts.affHeight !== undefined ? Number(opts.affHeight) : (opts.y !== undefined ? Math.round(Number(opts.y) - flY) : def.defaultY);
    var yVal = opts.y !== undefined ? Number(opts.y) : (def.mount === 'wall' ? (flY + affH) : def.defaultY);

    var dev = {
      id: id,
      type: def.id,
      label: opts.label || def.name,
      mount: def.mount,
      wall: wallNameToDir(wall),
      roomId: targetRoomId || undefined,
      affHeight: def.mount === 'wall' ? Math.round(affH) : def.defaultY,
      x: opts.x !== undefined ? Number(opts.x) : defaultX,
      y: yVal,
      z: opts.z !== undefined ? Number(opts.z) : defaultZ,
      circuit: opts.circuit || def.circuit,
      gauge: opts.gauge || def.gauge,
      gfci: opts.gfci !== undefined ? !!opts.gfci : !!def.gfci,
      wr: opts.wr !== undefined ? !!opts.wr : !!def.wr
    };

    snapDeviceToRoom(dev);
    devices.push(dev);
    showOverlay = true;
    var tg = document.getElementById('tg-elec-show');
    if (tg) tg.checked = true;
    rebuildAll();
    if (opts.select !== false) selectDevice(dev.id);
    notifyChanged();
    return dev;
  }

  function removeDevice(id) {
    pushUndo();
    devices = devices.filter(function(d) { return d.id !== id; });
    runs = runs.filter(function(r) { return r.fromId !== id && r.toId !== id; });
    if (selectedId === id) selectedId = null;
    if (connectFromId === id) connectFromId = null;
    rebuildAll();
    notifyChanged();
  }

  function selectDevice(id) {
    selectedId = id;
    if (id) {
      if (TV.hideFramingInspector) TV.hideFramingInspector();
      if (TV.Planner && TV.Planner.selectItem) TV.Planner.selectItem(null);
      if (TV.RoomEditor && TV.RoomEditor.clearSelection) TV.RoomEditor.clearSelection();
    }
    updateSelectionRing();
    renderInspector();
  }

  // ---- Selection & Drag Hook (registered BEFORE furniture so outlets are easy to grab!) ----
  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();
  var dragDev = null;
  var dragMoved = false;
  var dragSnapshot = null;
  var dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  var dragHit = new THREE.Vector3();

  function pickDevice(cx, cy) {
    if (!showOverlay || !devicesGroup.children.length) return null;
    var rect = TV.dom.getBoundingClientRect();
    ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, TV.camera);
    var hits = raycaster.intersectObjects(devicesGroup.children, true);
    for (var i = 0; i < hits.length; i++) {
      if (hits[i].object && hits[i].object.userData && hits[i].object.userData.elecId) {
        return hits[i].object.userData.elecId;
      }
    }
    return null;
  }

  TV.pointerHooks.unshift({
    onDown: function(cx, cy) {
      var hitId = pickDevice(cx, cy);
      if (!hitId) {
        if (selectedId) selectDevice(null);
        return false;
      }
      // If in "Connect Wire" mode, wire connectFromId -> hitId!
      if (connectFromId && connectFromId !== hitId) {
        var src = getDeviceById(connectFromId);
        var dst = getDeviceById(hitId);
        if (src && dst) {
          pushUndo();
          var g = src.gauge || dst.gauge || '12/2';
          runs.push({ id: 'r-' + (nextRunId++), fromId: src.id, toId: dst.id, gauge: g, circuit: src.circuit || dst.circuit });
          connectFromId = null;
          rebuildRuns();
          notifyChanged();
          if (TV.showToast) TV.showToast('Connected ' + g + ' wire run: ' + src.label + ' → ' + dst.label);
        }
        selectDevice(hitId);
        return true;
      }

      var dev = getDeviceById(hitId);
      if (!dev) return false;
      selectDevice(hitId);
      dragDev = dev;
      dragMoved = false;
      dragSnapshot = JSON.stringify({ devices: devices, runs: runs });

      if (dev.mount === 'ceiling' || dev.mount === 'floor') {
        dragPlane.set(new THREE.Vector3(0, 1, 0), -dev.y);
      } else {
        // Wall drag plane: horizontal plane at device Y so dragging around corners smoothly switches walls!
        dragPlane.set(new THREE.Vector3(0, 1, 0), -dev.y);
      }
      return true;
    },
    onMove: function(cx, cy) {
      if (!dragDev) return;
      if (dragDev.locked || (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly())) {
        if (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly()) TV.Share.guardEdit('Moving electrical devices');
        else if (TV.History && TV.History.notifyLockedToast) TV.History.notifyLockedToast();
        return;
      }
      var rect = TV.dom.getBoundingClientRect();
      ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, TV.camera);
      if (!raycaster.ray.intersectPlane(dragPlane, dragHit)) return;

      dragMoved = true;
      var suiteRooms = getSuiteRooms();
      if (dragDev.mount === 'ceiling' || dragDev.mount === 'floor') {
        dragDev.x = Math.round(dragHit.x);
        dragDev.z = Math.round(dragHit.z);
        if (suiteRooms && suiteRooms.length && TV.MultiRoom) {
          var hostC = TV.MultiRoom.findRoomAt(suiteRooms, dragDev.x, dragDev.z);
          if (hostC) dragDev.roomId = hostC.id;
        }
      } else if (suiteRooms && suiteRooms.length >= 2) {
        // Multi-room wall snapping: find closest wall across ALL rooms (allows placing on either side of welded shared walls!)
        var bestR = suiteRooms[0], bestW = 'house', bestDist = Infinity;
        suiteRooms.forEach(function(r) {
          var x0 = r.x - r.w / 2, x1 = r.x + r.w / 2, z0 = r.z - r.d / 2, z1 = r.z + r.d / 2;
          var inX = Math.max(x0, Math.min(x1, dragHit.x));
          var inZ = Math.max(z0, Math.min(z1, dragHit.z));
          var cands = [
            { w: 'house',   d: Math.hypot(dragHit.x - inX, dragHit.z - z0) },
            { w: 'main',    d: Math.hypot(dragHit.x - inX, dragHit.z - z1) },
            { w: 'smaller', d: Math.hypot(dragHit.x - x0,  dragHit.z - inZ) },
            { w: 'door',    d: Math.hypot(dragHit.x - x1,  dragHit.z - inZ) }
          ];
          cands.forEach(function(c) {
            if (c.d < bestDist) { bestDist = c.d; bestR = r; bestW = c.w; }
          });
        });
        dragDev.roomId = bestR.id;
        dragDev.wall = bestW;
        if (bestW === 'house' || bestW === 'main') dragDev.x = Math.round(dragHit.x);
        else dragDev.z = Math.round(dragHit.z);
      } else {
        // Single-room / Porch: snap to nearest wall automatically
        var b = room.getBounds();
        var dHouse = Math.abs(dragHit.z - b.zHouse);
        var dMain = Math.abs(dragHit.z - b.zFront);
        var dLeft = Math.abs(dragHit.x - b.xLeft);
        var dRight = Math.abs(dragHit.x - b.xRight);
        var minD = Math.min(dHouse, dMain, dLeft, dRight);
        if (minD === dHouse) { dragDev.wall = 'house'; dragDev.x = Math.round(dragHit.x); }
        else if (minD === dMain) { dragDev.wall = 'main'; dragDev.x = Math.round(dragHit.x); }
        else if (minD === dLeft) { dragDev.wall = 'smaller'; dragDev.z = Math.round(dragHit.z); }
        else { dragDev.wall = 'door'; dragDev.z = Math.round(dragHit.z); }
      }
      syncDeviceTransform(dragDev);
      rebuildRuns();
      detectSharedWallBoxClashes();
      updateSelectionRing();
      renderInspector();
    },
    onUp: function() {
      if (dragDev && dragMoved && dragSnapshot) {
        undoStack.push(dragSnapshot);
        if (undoStack.length > 25) undoStack.shift();
        notifyChanged();
      }
      dragDev = null;
      dragSnapshot = null;
    },
    onCancel: function() {
      dragDev = null;
      dragSnapshot = null;
    }
  });

  // ---- Floating Electrical Inspector (#elec-inspector) ----
  function renderInspector() {
    var el = document.getElementById('elec-inspector');
    if (!el) return;
    if (!selectedId) {
      el.classList.remove('show');
      return;
    }
    var dev = getDeviceById(selectedId);
    if (!dev) {
      el.classList.remove('show');
      return;
    }
    el.classList.add('show');

    var suiteRoomsI = getSuiteRooms();
    var hostRoomI = suiteRoomsI ? getDeviceHostRoom(dev, suiteRoomsI) : null;
    var roomSelHtml = (suiteRoomsI && suiteRoomsI.length >= 2)
      ? '<div class="door-cfg-row"><label>Room</label><select class="select-input" id="e-insp-room">' +
          suiteRoomsI.map(function(rm) {
            return '<option value="' + escHtml(rm.id) + '"' + (hostRoomI && hostRoomI.id === rm.id ? ' selected' : '') + '>' + escHtml(rm.name) + '</option>';
          }).join('') +
        '</select></div>'
      : '';

    var flYI = room.floorY(dev.x, dev.z);
    var affVal = Math.max(6, Math.round((Number(dev.y) || 18) - flYI));
    var wallOpts = dev.mount === 'wall'
      ? '<div class="door-cfg-row"><label>Wall</label><select class="select-input" id="e-insp-wall">' +
          ['house', 'main', 'smaller', 'door'].map(function(wk) {
            return '<option value="' + wk + '"' + (dev.wall === wk ? ' selected' : '') + '>' + wallLabelForUI(wk) + '</option>';
          }).join('') +
        '</select></div>' +
        '<div class="slider-row" style="margin:6px 0;">Mount Height (AFF): <span id="e-insp-yval">' + affVal + '"</span>' +
          '<input type="range" id="e-insp-y" min="10" max="' + Math.round(getRoomHeight() - 4) + '" value="' + affVal + '" />' +
        '</div>' +
        '<div class="mini-row" style="flex-wrap:wrap;gap:3px;">' +
          '<button class="mini-btn" data-ey="18" style="font-size:10px;padding:3px 5px;">18" Out</button>' +
          '<button class="mini-btn" data-ey="44" style="font-size:10px;padding:3px 5px;">44" GFCI</button>' +
          '<button class="mini-btn" data-ey="48" style="font-size:10px;padding:3px 5px;">48" Sw</button>' +
          '<button class="mini-btn" data-ey="54" style="font-size:10px;padding:3px 5px;">54" TH</button>' +
          '<button class="mini-btn" data-ey="68" style="font-size:10px;padding:3px 5px;">68" Sc</button>' +
        '</div>'
      : '';

    var circOpts = CIRCUITS.map(function(c) {
      return '<option value="' + escHtml(c) + '"' + (dev.circuit === c ? ' selected' : '') + '>' + escHtml(c) + '</option>';
    }).join('');

    var gaugeOpts = ['12/2', '14/2', '14/3', '12/3', 'EMT'].map(function(g) {
      return '<option value="' + g + '"' + (dev.gauge === g ? ' selected' : '') + '>' + g + (g === 'EMT' ? ' Conduit' : ' Romex') + '</option>';
    }).join('');

    var isConnecting = connectFromId === dev.id;
    var eLocked = !!dev.locked || !!(TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly());
    var disE = eLocked ? ' disabled' : '';

    el.innerHTML =
      '<button class="close-ins" id="e-insp-close" title="Deselect">×</button>' +
      '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-right:20px;">' +
        '<h4 style="margin:0;">⚡ ' + escHtml(dev.label) + '</h4>' +
        (eLocked ? '<span class="locked-pill">🔒 Locked</span>' : '') +
      '</div>' +
      '<div style="font-size:10px;color:var(--muted);margin-bottom:5px;">' +
        (hostRoomI && suiteRoomsI.length >= 2 ? ('<strong style="color:#7dd3fc;">' + escHtml(hostRoomI.name) + '</strong> • ') : '') +
        'Pos: X ' + Math.round(dev.x) + '" / Z ' + Math.round(dev.z) + '"' +
      '</div>' +
      '<div class="mini-row" style="margin-bottom:5px;">' +
        '<button class="mini-btn' + (eLocked ? ' primary' : '') + '" id="e-insp-lock">' + (eLocked ? '🔓 Unlock Device' : '🔒 Lock Device') + '</button>' +
      '</div>' +
      '<div' + (eLocked ? ' style="opacity:0.48;pointer-events:none;"' : '') + '>' +
        '<div class="door-cfg-row"><label>Label</label><input type="text" class="text-input" id="e-insp-label" value="' + escHtml(dev.label) + '"' + disE + ' /></div>' +
        roomSelHtml +
        wallOpts +
        '<div class="door-cfg-row"><label>Circuit</label><select class="select-input" id="e-insp-circ"' + disE + '>' + circOpts + '</select></div>' +
        '<div class="door-cfg-row"><label>Cable / Wire Type</label><select class="select-input" id="e-insp-gauge"' + disE + '>' + gaugeOpts + '</select></div>' +
        '<label class="toggle-row" style="font-size:11px;padding:3px 0;"><input type="checkbox" id="e-insp-gfci"' + (dev.gfci ? ' checked' : '') + disE + ' />GFCI / Damp-Rated Protection</label>' +
      '</div>' +
      '<div class="mini-row" style="margin-top:6px;">' +
        '<button class="mini-btn' + (isConnecting ? ' primary' : '') + '" id="e-insp-conn"' + disE + '>' + (isConnecting ? 'Click target device...' : '🔌 Wire To...') + '</button>' +
        '<button class="mini-btn danger" id="e-insp-del" style="flex:0 0 auto;"' + disE + '>Delete</button>' +
      '</div>';

    document.getElementById('e-insp-close').onclick = function() { connectFromId = null; selectDevice(null); };
    var eLockBtn = document.getElementById('e-insp-lock');
    if (eLockBtn) {
      eLockBtn.onclick = function() {
        dev.locked = !dev.locked;
        if (TV.History && TV.History.syncUI) TV.History.syncUI();
        renderInspector();
        notifyChanged();
        if (TV.showToast) TV.showToast(dev.locked ? ('🔒 Locked ' + dev.label) : ('🔓 Unlocked ' + dev.label));
      };
    }
    document.getElementById('e-insp-label').onchange = function() {
      dev.label = this.value.trim() || dev.label;
      notifyChanged();
    };
    var rmSel = document.getElementById('e-insp-room');
    if (rmSel) {
      rmSel.onchange = function() {
        pushUndo();
        dev.roomId = this.value;
        var tgtR = suiteRoomsI.filter(function(r) { return r.id === dev.roomId; })[0];
        if (tgtR) { dev.x = tgtR.x; dev.z = tgtR.z; }
        syncDeviceTransform(dev);
        rebuildRuns();
        detectSharedWallBoxClashes();
        updateSelectionRing();
        renderInspector();
        notifyChanged();
      };
    }
    var wSel = document.getElementById('e-insp-wall');
    if (wSel) {
      wSel.onchange = function() {
        pushUndo();
        dev.wall = this.value;
        syncDeviceTransform(dev);
        rebuildRuns();
        detectSharedWallBoxClashes();
        updateSelectionRing();
        notifyChanged();
      };
    }
    var yRng = document.getElementById('e-insp-y');
    if (yRng) {
      yRng.oninput = function() {
        var aff = Number(this.value) || 18;
        dev.affHeight = Math.round(aff);
        dev.y = room.floorY(dev.x, dev.z) + aff;
        document.getElementById('e-insp-yval').textContent = Math.round(aff) + '"';
        syncDeviceTransform(dev);
        rebuildRuns();
        detectSharedWallBoxClashes();
        updateSelectionRing();
      };
      yRng.onchange = function() { notifyChanged(); };
    }
    el.querySelectorAll('button[data-ey]').forEach(function(btn) {
      btn.onclick = function() {
        pushUndo();
        var aff = Number(btn.getAttribute('data-ey')) || 18;
        dev.affHeight = aff;
        dev.y = room.floorY(dev.x, dev.z) + aff;
        syncDeviceTransform(dev);
        rebuildRuns();
        detectSharedWallBoxClashes();
        updateSelectionRing();
        renderInspector();
        notifyChanged();
      };
    });
    document.getElementById('e-insp-circ').onchange = function() {
      dev.circuit = this.value;
      notifyChanged();
    };
    document.getElementById('e-insp-gauge').onchange = function() {
      dev.gauge = this.value;
      // Update runs attached to this device
      runs.forEach(function(r) { if (r.fromId === dev.id || r.toId === dev.id) r.gauge = dev.gauge; });
      rebuildRuns();
      notifyChanged();
    };
    document.getElementById('e-insp-gfci').onchange = function() {
      dev.gfci = this.checked;
      rebuildAll();
      notifyChanged();
    };
    document.getElementById('e-insp-conn').onclick = function() {
      connectFromId = (connectFromId === dev.id) ? null : dev.id;
      if (connectFromId && TV.showToast) TV.showToast('Now click another electrical device to wire a run to it');
      renderInspector();
    };
    document.getElementById('e-insp-del').onclick = function() { removeDevice(dev.id); };
  }

  // ---- Local Offline NEC 2023 Code-Compliant Plan Generator (Instant Fallback) ----
  function generateLocalNECPlan(zip, roomUse) {
    var b = room.getBounds();
    var isPorch = !room.isCustomRoom;
    var isChicago = /^606/.test(zip);
    var isCA = /^9[0-6]/.test(zip);
    var isNY = /^1[0-4]/.test(zip);
    var gaugeOutlet = isChicago ? 'EMT' : '12/2';
    var gaugeLight = isChicago ? 'EMT' : '14/2';
    var gauge3Way = isChicago ? 'EMT' : '14/3';

    var planDevices = [];
    var ceilY = getRoomHeight() - 0.6;

    // 1. House panel home-run feed on House Wall
    planDevices.push({
      type: 'subpanel-feed', label: 'House Panel Feed', wall: 'house',
      x: isPorch ? -68 : b.xLeft + 14, y: 78, z: b.zHouse + 0.45,
      circuit: 'Home Run Feed', gauge: gaugeOutlet
    });

    // 2. Switches at entry doors (3-way for porch with 2 entries, dimmer for CA Title 24)
    if (isPorch) {
      // French door left latch side (French doors span x=-32.375 to +33.125; left solid wall ends at -32.375)
      planDevices.push({
        type: isCA ? 'dimmer-fan' : 'switch-3way', label: 'Entry 3-Way / Dimmer (French Door)',
        wall: 'house', x: -38, y: 48, z: b.zHouse + 0.45,
        circuit: 'C2: 15A Lighting (14/2)', gauge: gauge3Way
      });
      // Masonite exterior door on Door Wall (+X)
      planDevices.push({
        type: 'switch-3way', label: '3-Way Switch (Exterior Door)',
        wall: 'door', x: b.xRight - 0.45, y: 48, z: -20,
        circuit: 'C2: 15A Lighting (14/2)', gauge: gauge3Way
      });
      // Exterior entry coach light beside Masonite door (NEC 210.70(A)(2))
      planDevices.push({
        type: 'exterior-lantern', label: 'Exterior Entry Coach Light',
        wall: 'door', x: b.xRight - 0.45, y: 66, z: 32,
        circuit: 'C2: 15A Lighting (14/2)', gauge: gaugeLight
      });
    } else {
      planDevices.push({
        type: isCA ? 'dimmer-fan' : 'switch-1g', label: 'Main Entry Dimmer / Switch',
        wall: 'house', x: b.xLeft + 24, y: 48, z: b.zHouse + 0.45,
        circuit: 'C2: 15A Lighting (14/2)', gauge: gaugeLight
      });
    }

    // 3. Ceiling lighting grid (4 recessed LED wafers + center fan-rated ceiling box)
    var rx = (b.xRight - b.xLeft) * 0.27;
    var rz = (b.zFront - b.zHouse) * 0.27;
    planDevices.push({ type: 'ceiling-fan-box', label: 'Center Ceiling Fan + Light (Fan-Rated)', wall: 'ceiling', x: 0, y: ceilY, z: 0, circuit: 'C2: 15A Lighting (14/2)', gauge: gauge3Way });
    [[-rx, -rz], [rx, -rz], [-rx, rz], [rx, rz]].forEach(function(pt, idx) {
      planDevices.push({
        type: 'recessed-6in', label: '6" LED Wafer #' + (idx + 1), wall: 'ceiling',
        x: Math.round(pt[0]), y: ceilY, z: Math.round(pt[1]),
        circuit: 'C2: 15A Lighting (14/2)', gauge: gaugeLight
      });
    });

    // 4. NEC 210.52(A) 6ft/12ft spacing GFCI/WR 20A outlets (respecting porch window sills & doors!)
    if (isPorch) {
      // House wall left & right of French doors
      planDevices.push({ type: 'gfci-20a', label: 'GFCI Master (House Left)', wall: 'house', x: -56, y: 18, z: b.zHouse + 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet, gfci: true, wr: true });
      planDevices.push({ type: 'usb-outlet', label: 'GFCI + USB-C (House Right)', wall: 'house', x: 56, y: 18, z: b.zHouse + 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet, gfci: true, wr: true });
      // Main wall (+Z) under left & right window bays (sills at 36.5" -> 18" AFF fits cleanly below sills!)
      planDevices.push({ type: 'gfci-20a', label: 'WR Outlet (Main Left Bay)', wall: 'main', x: -52, y: 18, z: b.zFront - 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet, gfci: true, wr: true });
      planDevices.push({ type: 'gfci-20a', label: 'WR Outlet (Main Right Bay)', wall: 'main', x: 52, y: 18, z: b.zFront - 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet, gfci: true, wr: true });
      // Smaller wall (-X) under front & back bays (sills at 36.25" -> 18" AFF fits cleanly!)
      planDevices.push({ type: 'gfci-20a', label: 'WR Outlet (Smaller Back)', wall: 'smaller', x: b.xLeft + 0.45, y: 18, z: -38, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet, gfci: true, wr: true });
      planDevices.push({ type: 'gfci-20a', label: 'WR Outlet (Smaller Front)', wall: 'smaller', x: b.xLeft + 0.45, y: 18, z: 38, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet, gfci: true, wr: true });
      // Door wall (+X) under left & right 2844 window bays (sills at 32" -> 16" AFF fits cleanly!)
      planDevices.push({ type: 'gfci-20a', label: 'WR Outlet (Door Left Bay)', wall: 'door', x: b.xRight - 0.45, y: 16, z: -26, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet, gfci: true, wr: true });
      planDevices.push({ type: 'gfci-20a', label: 'WR Outlet (Door Right Bay)', wall: 'door', x: b.xRight - 0.45, y: 16, z: 52, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet, gfci: true, wr: true });
    } else {
      // Custom room: 2 outlets per wall spaced neatly
      var wSpan = (b.xRight - b.xLeft) * 0.28;
      var dSpan = (b.zFront - b.zHouse) * 0.28;
      planDevices.push({ type: 'gfci-20a', label: 'GFCI Master (Back Left)', wall: 'house', x: -wSpan, y: 18, z: b.zHouse + 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet, gfci: true });
      planDevices.push({ type: 'usb-outlet', label: 'USB-C Outlet (Back Right)', wall: 'house', x: wSpan, y: 18, z: b.zHouse + 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet, gfci: true });
      planDevices.push({ type: 'duplex-15a', label: 'Outlet (Front Left)', wall: 'main', x: -wSpan, y: 18, z: b.zFront - 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet });
      planDevices.push({ type: 'duplex-15a', label: 'Outlet (Front Right)', wall: 'main', x: wSpan, y: 18, z: b.zFront - 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet });
      planDevices.push({ type: 'duplex-15a', label: 'Outlet (Left Wall)', wall: 'smaller', x: b.xLeft + 0.45, y: 18, z: 0, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet });
      planDevices.push({ type: 'duplex-15a', label: 'Outlet (Right Wall)', wall: 'door', x: b.xRight - 0.45, y: 18, z: 0, circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet });
    }

    if (roomUse === 'office' || roomUse === 'lounge') {
      planDevices.push({
        type: 'tv-recessed', label: 'High TV / Media Outlet', wall: 'house',
        x: isPorch ? 56 : 0, y: 60, z: b.zHouse + 0.45,
        circuit: 'C1: 20A Outlets (12/2)', gauge: gaugeOutlet
      });
    }

    var localNotes = [
      'NEC 210.52(A): Outlets spaced so no wall point is >6 ft from a receptacle, placed at 16"–18" AFF cleanly beneath window sills.',
      'NEC 210.8(A) & 406.9: 20A GFCI / Weather-Resistant (WR) tamper-resistant outlets on a 20A (12/2) branch circuit.',
      'NEC 210.70(A): 3-way switched LED lighting at entry doors + exterior entry coach light outside exterior door.',
      'NEC 314.27(C): Fan-rated ceiling box (70 lb+ listed) in center with 14/3 switch leg for independent light/fan control.'
    ];
    var juris = zip ? ('ZIP ' + zip + ' • NEC 2023 Baseline') : 'NEC 2023 Baseline (Add ZIP for local rules)';
    if (isChicago) {
      juris = 'ZIP ' + zip + ' (Chicago, IL • EMT Conduit Required)';
      localNotes.unshift('Chicago Electrical Code: Metal EMT conduit (no NM-B Romex) required for all residential branch runs.');
    } else if (isCA) {
      juris = 'ZIP ' + zip + ' (California • Title 24 + NEC)';
      localNotes.unshift('CA Title 24: High-efficacy LED fixtures (JA8) + dimmer/vacancy-sensor control required.');
    } else if (isNY) {
      juris = 'ZIP ' + zip + ' (New York • NEC + Local AHJ)';
      localNotes.unshift('NY Local Note: Confirm MC/BX vs NM-B allowance with your city/town building department before rough-in.');
    }

    return {
      jurisdiction: juris,
      codeEdition: isChicago ? 'Chicago Electrical Code (NEC-based)' : isCA ? 'CEC / Title 24' : 'NEC 2023 Baseline',
      notes: localNotes,
      preferEMT: isChicago,
      devices: planDevices
    };
  }

  // ---- One-Click Auto-Layout Suite Electrical (Custom / Multi-Room Suites) ----
  function autoLayoutSuiteElectrical() {
    if (!room.isCustomRoom) return;
    var rooms = getSuiteRooms();
    if (!rooms || !rooms.length) return;
    var zip = TV.Projects && TV.Projects.getZipCode ? TV.Projects.getZipCode() : '';
    var isChicago = /^606/.test(zip);
    var g20 = isChicago ? 'EMT' : '12/2';
    var g15 = isChicago ? 'EMT' : '14/2';
    var items = (TV.Planner && TV.Planner.getItems) ? TV.Planner.getItems() : [];
    var plumbData = (TV.Plumbing && TV.Plumbing.getBlueprintData) ? TV.Plumbing.getBlueprintData() : null;

    var planDevs = [];
    // Single Suite Home-Run Feed on Room #1 North Wall
    var r0 = rooms[0];
    planDevs.push({
      type: 'subpanel-feed', label: 'Suite Panel Feed', roomId: r0.id, wall: 'house',
      x: r0.x - r0.w / 2 + 12, affHeight: 78, z: r0.z - r0.d / 2 + 0.45,
      circuit: 'Home Run Feed', gauge: g20
    });

    rooms.forEach(function(r) {
      var x0 = r.x - r.w / 2, x1 = r.x + r.w / 2;
      var z0 = r.z - r.d / 2, z1 = r.z + r.d / 2;
      var rItems = items.filter(function(it) {
        if (it.roomId === r.id) return true;
        return TV.MultiRoom && TV.MultiRoom.pointInRoom(r, Number(it.x) || 0, Number(it.z) || 0, 1);
      });
      var nm = String(r.name || '');
      var hasVanity = rItems.some(function(it) { return it.catalogId === 'vanity-single' || it.catalogId === 'vanity-double'; });
      var isBath = /bath|water\s*closet|powder|shower/i.test(nm) || hasVanity || rItems.some(function(it) { return it.catalogId === 'toilet' || it.catalogId === 'walkin-shower' || it.catalogId === 'alcove-tub'; });
      var isCloset = /closet|pantry|hall/i.test(nm);
      var isKitchen = /kitchen/i.test(nm) || rItems.some(function(it) { return it.catalogId === 'kitchen-sink-base' || it.catalogId === 'range-oven'; });
      var flY = room.floorY(r.x, r.z);

      // Entry switch inside room near primary doorway (or South/Front wall default)
      var swWall = 'main', swX = r.x - Math.min(18, r.w * 0.22), swZ = z1 - 0.45;
      var doorOp = (r.openings || []).filter(function(o) { return o.type === 'door' || o.type === 'pocket-door' || o.type === 'french-door'; })[0];
      if (doorOp) {
        swWall = wallNameToDir(doorOp.wall);
        var off = Number(doorOp.offset) || 0;
        if (swWall === 'house' || swWall === 'main') {
          swX = Math.max(x0 + 6, Math.min(x1 - 6, r.x + off + (Number(doorOp.w) || 30) / 2 + 8));
          swZ = swWall === 'house' ? (z0 + 0.45) : (z1 - 0.45);
        } else {
          swZ = Math.max(z0 + 6, Math.min(z1 - 6, r.z + off + (Number(doorOp.w) || 30) / 2 + 8));
          swX = swWall === 'smaller' ? (x0 + 0.45) : (x1 - 0.45);
        }
      }
      planDevs.push({
        type: 'switch-1g', label: r.name + ' Entry Switch', roomId: r.id, wall: swWall,
        x: swX, y: flY + 48, affHeight: 48, z: swZ,
        circuit: 'C2: 15A Lighting (14/2)', gauge: g15
      });

      // Ceiling lighting + bath exhaust fan
      var ceilY = (r.h || 96) - 0.6;
      if (r.w >= 96 && r.d >= 84) {
        var ox = r.w * 0.25, oz = r.d * 0.25;
        [[-ox, -oz], [ox, -oz], [-ox, oz], [ox, oz]].forEach(function(pt, i) {
          planDevs.push({
            type: 'recessed-6in', label: r.name + ' LED #' + (i + 1), roomId: r.id, wall: 'ceiling',
            x: Math.round(r.x + pt[0]), y: ceilY, z: Math.round(r.z + pt[1]),
            circuit: 'C2: 15A Lighting (14/2)', gauge: g15
          });
        });
      } else {
        planDevs.push({
          type: 'recessed-6in', label: r.name + ' Overhead LED', roomId: r.id, wall: 'ceiling',
          x: Math.round(r.x), y: ceilY, z: Math.round(r.z),
          circuit: 'C2: 15A Lighting (14/2)', gauge: g15
        });
      }

      if (isBath) {
        planDevs.push({
          type: 'bath-exhaust-fan', label: r.name + ' Exhaust Fan', roomId: r.id, wall: 'ceiling',
          x: Math.round(r.x + (r.w >= 84 ? 12 : 0)), y: ceilY, z: Math.round(r.z - (r.d >= 72 ? 12 : 0)),
          circuit: 'C2: 15A Lighting (14/2)', gauge: g15, gfci: true
        });
        // Vanity GFCI (44" AFF) + Vanity Sconces (68" AFF) aligned to placed vanities!
        var vanities = rItems.filter(function(it) { return it.catalogId === 'vanity-single' || it.catalogId === 'vanity-double'; });
        vanities.forEach(function(v) {
          // Determine which wall this vanity sits against
          var dN = Math.abs(v.z - z0), dS = Math.abs(v.z - z1), dW = Math.abs(v.x - x0), dE = Math.abs(v.x - x1);
          var mn = Math.min(dN, dS, dW, dE);
          var vw = mn === dW ? 'smaller' : mn === dE ? 'door' : mn === dS ? 'main' : 'house';
          var isVertWall = (vw === 'smaller' || vw === 'door');
          var halfV = (Number(v.w) || 48) / 2;
          if (isVertWall) {
            var vx = vw === 'smaller' ? (x0 + 0.45) : (x1 - 0.45);
            planDevs.push({
              type: 'vanity-gfci', label: r.name + ' Vanity GFCI', roomId: r.id, wall: vw,
              x: vx, y: flY + 44, affHeight: 44, z: Math.max(z0 + 5, Math.min(z1 - 5, v.z + halfV - 4)),
              circuit: 'C5: 20A Bath GFCI (12/2)', gauge: g20, gfci: true
            });
            var scOffs = v.catalogId === 'vanity-double' ? [-halfV * 0.52, halfV * 0.52] : [0];
            scOffs.forEach(function(so, si) {
              planDevs.push({
                type: 'wall-sconce', label: r.name + ' Vanity Sconce' + (scOffs.length > 1 ? (' #' + (si + 1)) : ''), roomId: r.id, wall: vw,
                x: vx, y: flY + 68, affHeight: 68, z: Math.max(z0 + 5, Math.min(z1 - 5, v.z + so)),
                circuit: 'C2: 15A Lighting (14/2)', gauge: g15
              });
            });
          } else {
            var vz = vw === 'house' ? (z0 + 0.45) : (z1 - 0.45);
            planDevs.push({
              type: 'vanity-gfci', label: r.name + ' Vanity GFCI', roomId: r.id, wall: vw,
              x: Math.max(x0 + 5, Math.min(x1 - 5, v.x + halfV - 4)), y: flY + 44, affHeight: 44, z: vz,
              circuit: 'C5: 20A Bath GFCI (12/2)', gauge: g20, gfci: true
            });
            var scOffsX = v.catalogId === 'vanity-double' ? [-halfV * 0.52, halfV * 0.52] : [0];
            scOffsX.forEach(function(so, si) {
              planDevs.push({
                type: 'wall-sconce', label: r.name + ' Vanity Sconce' + (scOffsX.length > 1 ? (' #' + (si + 1)) : ''), roomId: r.id, wall: vw,
                x: Math.max(x0 + 5, Math.min(x1 - 5, v.x + so)), y: flY + 68, affHeight: 68, z: vz,
                circuit: 'C2: 15A Lighting (14/2)', gauge: g15
              });
            });
          }
        });
        if (!vanities.length) {
          // E.g. Water Closet bidet/utility 20A GFCI at 18" AFF on North wall
          planDevs.push({
            type: 'gfci-20a', label: r.name + ' Bidet / Utility GFCI', roomId: r.id, wall: 'house',
            x: Math.round(r.x - 10), y: flY + 18, affHeight: 18, z: z0 + 0.45,
            circuit: 'C5: 20A Bath GFCI (12/2)', gauge: g20, gfci: true
          });
        }
        // Dedicated Radiant Thermostat if radiant heat is enabled on this room
        if (plumbData && plumbData.radiant && plumbData.radiant.enabled) {
          var zHit = (plumbData.radiantCalc && plumbData.radiantCalc.zones || []).some(function(z) { return z.roomId === r.id; });
          if (zHit || rooms.length === 1) {
            planDevs.push({
              type: 'radiant-thermostat', label: r.name + ' Radiant Thermostat', roomId: r.id, wall: 'house',
              x: Math.round(r.x + Math.min(14, r.w * 0.25)), y: flY + 54, affHeight: 54, z: z0 + 0.45,
              circuit: 'C6: Dedicated Radiant Heat (12/2)', gauge: g20, gfci: true
            });
          }
        }
      } else if (isCloset) {
        planDevs.push({
          type: 'duplex-15a', label: r.name + ' Utility Outlet', roomId: r.id, wall: 'door',
          x: x1 - 0.45, y: flY + 18, affHeight: 18, z: Math.round(r.z),
          circuit: 'C1: 20A Outlets (12/2)', gauge: g20
        });
      } else if (isKitchen) {
        planDevs.push({ type: 'vanity-gfci', label: r.name + ' Counter GFCI #1', roomId: r.id, wall: 'house', x: Math.round(r.x - r.w * 0.24), y: flY + 44, affHeight: 44, z: z0 + 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: g20, gfci: true });
        planDevs.push({ type: 'vanity-gfci', label: r.name + ' Counter GFCI #2', roomId: r.id, wall: 'house', x: Math.round(r.x + r.w * 0.24), y: flY + 44, affHeight: 44, z: z0 + 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: g20, gfci: true });
      } else {
        planDevs.push({ type: 'duplex-15a', label: r.name + ' Outlet (North)', roomId: r.id, wall: 'house', x: Math.round(r.x), y: flY + 18, affHeight: 18, z: z0 + 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: g20 });
        planDevs.push({ type: 'duplex-15a', label: r.name + ' Outlet (South)', roomId: r.id, wall: 'main', x: Math.round(r.x), y: flY + 18, affHeight: 18, z: z1 - 0.45, circuit: 'C1: 20A Outlets (12/2)', gauge: g20 });
      }
    });

    applyElectricalPlan({
      jurisdiction: zip ? ('ZIP ' + zip + ' • Suite Electrical Auto-Layout') : 'NEC 2023 Suite Auto-Layout',
      codeEdition: isChicago ? 'Chicago Electrical Code (EMT)' : 'NEC 2023 Multi-Room Baseline',
      notes: [
        'NEC 210.11(C)(3): Bathroom vanity receptacles placed at 44" AFF on dedicated 20A Bath GFCI circuit (12/2).',
        'NEC 210.70(A): Entry switches at 48" AFF inside each room doorway + overhead LED wafers & bath exhaust fans.',
        'Shared-wall box check active: back-to-back wall boxes within 6" across any 4.5" welded shared wall are flagged automatically.'
      ],
      preferEMT: isChicago,
      devices: planDevs
    }, 'Suite Auto-Layout');
  }

  function applyElectricalPlan(plan, sourceLabel) {
    if (!plan || !Array.isArray(plan.devices) || !plan.devices.length) return;
    pushUndo();
    devices = [];
    runs = [];
    selectedId = null;
    connectFromId = null;

    plan.devices.forEach(function(d) {
      var def = getDef(d.type || 'gfci-20a');
      var flY = room.floorY(Number(d.x) || 0, Number(d.z) || 0);
      var affH = d.affHeight !== undefined ? Number(d.affHeight) : (d.y !== undefined ? Math.round(Number(d.y) - flY) : def.defaultY);
      var dev = {
        id: 'e-' + (nextDevId++),
        type: def.id,
        label: String(d.label || def.name).slice(0, 48),
        mount: def.mount,
        wall: wallNameToDir(d.wall || (def.mount === 'ceiling' ? 'ceiling' : def.mount === 'floor' ? 'floor' : 'house')),
        roomId: d.roomId || undefined,
        affHeight: def.mount === 'wall' ? Math.round(affH) : def.defaultY,
        x: Number(d.x) || 0,
        y: d.y !== undefined ? Number(d.y) : (def.mount === 'wall' ? (flY + affH) : def.defaultY),
        z: Number(d.z) || 0,
        circuit: d.circuit || def.circuit,
        gauge: d.gauge || (plan.preferEMT ? 'EMT' : def.gauge),
        gfci: d.gfci !== undefined ? !!d.gfci : !!def.gfci,
        wr: d.wr !== undefined ? !!d.wr : !!def.wr
      };
      snapDeviceToRoom(dev);
      devices.push(dev);
    });

    showOverlay = true;
    showRuns = true;
    var tg1 = document.getElementById('tg-elec-show');
    var tg2 = document.getElementById('tg-elec-runs');
    if (tg1) tg1.checked = true;
    if (tg2) tg2.checked = true;

    // Route wire runs automatically (avoiding extra undo push)
    var savedUndoLen = undoStack.length;
    autoRouteRuns(!!plan.preferEMT);
    if (undoStack.length > savedUndoLen) undoStack.pop();

    lastCodeReport = {
      jurisdiction: plan.jurisdiction || '',
      codeEdition: plan.codeEdition || '',
      notes: Array.isArray(plan.notes) ? plan.notes : [],
      source: sourceLabel || 'NEC Baseline'
    };

    var curZip = TV.Projects && TV.Projects.getZipCode ? TV.Projects.getZipCode() : '';
    if (curZip && plan.jurisdiction && TV.Projects && TV.Projects.setZipCode) {
      TV.Projects.setZipCode(curZip, plan.jurisdiction);
    }

    rebuildAll();
    notifyChanged();
    if (TV.showToast) TV.showToast('Applied ' + devices.length + ' electrical devices & wire runs (' + (plan.codeEdition || 'NEC') + ')');
  }

  // ---- Call AI Local-Code Electrical Netlify Function ----
  function runAIElectricalSuggest() {
    var zipEl = document.getElementById('elec-zip-inp');
    var useEl = document.getElementById('elec-room-use');
    var promptEl = document.getElementById('elec-ai-prompt');
    var btn = document.getElementById('btn-elec-ai');
    var statusEl = document.getElementById('elec-ai-status');

    var zip = zipEl ? zipEl.value.replace(/\D/g, '').slice(0, 5) : '';
    if (zip && TV.Projects && TV.Projects.setZipCode) {
      TV.Projects.setZipCode(zip);
    }
    var roomUse = useEl ? useEl.value : 'sunroom';
    var userNotes = promptEl ? promptEl.value.trim() : '';

    var auth = {};
    try { auth = JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || '{}') || {}; } catch (e) {}

    var b = room.getBounds();
    var payload = {
      zipCode: zip,
      roomUse: roomUse,
      prompt: userNotes,
      isCustomRoom: !!room.isCustomRoom,
      roomBounds: {
        xLeft: b.xLeft, xRight: b.xRight,
        zHouse: b.zHouse, zFront: b.zFront,
        ceilY: getRoomHeight(),
        sills: room.sills || null,
        doors: room.doors || null
      },
      furniture: TV.Planner && TV.Planner.getItems ? TV.Planner.getItems().map(function(it) {
        return { name: it.name, x: Math.round(it.x), z: Math.round(it.z), w: Math.round(it.w), d: Math.round(it.d) };
      }) : [],
      apiKey: auth.apiKey || '',
      passcode: auth.passcode || '',
      inviteToken: auth.inviteToken || ''
    };

    var headers = { 'Content-Type': 'application/json' };
    if (auth.passcode) headers['x-app-passcode'] = auth.passcode;
    if (auth.inviteToken) headers['x-invite-token'] = auth.inviteToken;

    if (btn) { btn.disabled = true; btn.textContent = '⚡ Designing local-code plan...'; }
    if (statusEl) statusEl.textContent = zip ? ('Checking NEC & local codes for ZIP ' + zip + '...') : 'Generating NEC 2023 electrical plan...';

    if (TV.Share && TV.Share.guardEdit && TV.Share.guardEdit('AI Electrical Planner')) return;
    fetch('/api/electrical-ai', {
      method: 'POST',
      credentials: 'same-origin',
      headers: headers,
      body: JSON.stringify(payload)
    }).then(function(r) {
      return r.json().catch(function() { return null; }).then(function(d) { return { ok: r.ok, status: r.status, data: d }; });
    }).then(function(res) {
      if (res.ok && res.data && res.data.ok && res.data.plan && Array.isArray(res.data.plan.devices) && res.data.plan.devices.length) {
        applyElectricalPlan(res.data.plan, 'Gemini AI • Local Code');
        if (statusEl) statusEl.textContent = '✓ AI generated plan for ' + (res.data.plan.jurisdiction || ('ZIP ' + (zip || 'NEC')));
      } else {
        // Graceful offline/local NEC fallback
        var fallback = generateLocalNECPlan(zip, roomUse);
        applyElectricalPlan(fallback, 'Built-in NEC Engine');
        var reason = (res.data && res.data.error) ? (' (' + res.data.error + ' — used built-in NEC engine)') : ' (built-in NEC engine)';
        if (statusEl) statusEl.textContent = '✓ Generated NEC plan' + reason;
      }
    }).catch(function() {
      var fallback = generateLocalNECPlan(zip, roomUse);
      applyElectricalPlan(fallback, 'Built-in NEC Engine');
      if (statusEl) statusEl.textContent = '✓ Generated built-in NEC plan (offline mode)';
    }).finally(function() {
      if (btn) { btn.disabled = false; btn.textContent = '⚡ AI Suggest Code-Compliant Plan'; }
    });
  }

  // ---- Mount Electric Tab UI (#tab-electric) ----
  function renderDeviceCatalog() {
    var grid = document.getElementById('elec-catalog-grid');
    if (!grid) return;
    grid.innerHTML = '';
    DEVICES.filter(function(d) {
      return activeCat === 'all' || d.cat === activeCat;
    }).forEach(function(d) {
      var btn = document.createElement('button');
      btn.className = 'catalog-card';
      btn.innerHTML =
        '<span class="cc-tag">' + escHtml(d.tag) + '</span>' +
        '<span class="cc-name">' + escHtml(d.name) + '</span>' +
        '<span class="cc-dims">' + (d.mount === 'wall' ? (d.defaultY + '" AFF') : d.mount) + ' • ' + d.gauge + '</span>';
      btn.onclick = function() {
        var added = addDevice({ type: d.id });
        if (added && TV.showToast) TV.showToast('Placed ' + added.label + ' — drag in 3D to position');
      };
      grid.appendChild(btn);
    });
  }

  function renderElectricSummary() {
    var sumEl = document.getElementById('elec-summary-box');
    if (!sumEl) return;
    var st = computeStatsAndChecks();

    var wireBadges = Object.keys(st.footage).filter(function(k) { return st.footage[k] > 0.5; }).map(function(k) {
      var dot = '#' + (GAUGE_COLORS[k] || 0xfacc15).toString(16).padStart(6, '0');
      return '<span class="legend-tag"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:' + dot + ';margin-right:4px;"></span>' + k + ': ~' + Math.ceil(st.footage[k]) + ' ft</span>';
    }).join('');

    var reportHtml = '';
    if (lastCodeReport && (lastCodeReport.jurisdiction || lastCodeReport.notes.length)) {
      reportHtml =
        '<div class="ai-card" style="margin-top:0;margin-bottom:8px;">' +
          '<h4>📍 ' + escHtml(lastCodeReport.jurisdiction || 'Local Code Summary') + '</h4>' +
          '<div style="font-size:10px;color:var(--muted);margin-bottom:5px;">Source: ' + escHtml(lastCodeReport.source) + (lastCodeReport.codeEdition ? ' • ' + escHtml(lastCodeReport.codeEdition) : '') + '</div>' +
          '<ul style="padding-left:15px;font-size:10.5px;line-height:1.4;color:#e2e8f0;">' +
            lastCodeReport.notes.map(function(n) { return '<li>' + escHtml(n) + '</li>'; }).join('') +
          '</ul>' +
          '<div style="font-size:9.5px;color:#fbbf24;margin-top:5px;">⚠ Planning aid only — always verify permits &amp; final rough-in with your local inspector (AHJ) or licensed electrician.</div>' +
        '</div>';
    }

    var checksHtml = st.checks.map(function(c) {
      if (c.ok) {
        return '<div style="font-size:10.5px;color:#86efac;padding:3px 0;line-height:1.35;">✓ ' + escHtml(c.text) + '</div>';
      }
      var cls = c.sev === 'severe' ? 'warn-pill severe' : c.sev === 'info' ? 'inst-tip' : 'warn-pill';
      return '<div class="' + cls + '" style="margin:4px 0;">' + (c.sev === 'info' ? '' : '⚠ ') + escHtml(c.text) + '</div>';
    }).join('');

    // Suite Circuit Schedule (grouped by circuit + room breakdown)
    var circuitGroups = {};
    var suiteRoomsS = getSuiteRooms();
    var rNameMap = {};
    if (suiteRoomsS) suiteRoomsS.forEach(function(r) { rNameMap[r.id] = r.name; });
    devices.forEach(function(d) {
      var c = d.circuit || 'C1: 20A Outlets (12/2)';
      if (!circuitGroups[c]) circuitGroups[c] = { count: 0, rooms: {} };
      circuitGroups[c].count++;
      var rn = (d.roomId && rNameMap[d.roomId]) ? rNameMap[d.roomId] : '';
      if (rn) circuitGroups[c].rooms[rn] = (circuitGroups[c].rooms[rn] || 0) + 1;
    });
    var circuitRowsHtml = Object.keys(circuitGroups).map(function(ck) {
      var cg = circuitGroups[ck];
      var rmParts = Object.keys(cg.rooms).map(function(rn) { return rn + ' (' + cg.rooms[rn] + ')'; });
      return '<div style="font-size:10.5px;padding:2px 0;display:flex;justify-content:space-between;gap:6px;border-bottom:1px solid rgba(148,163,184,0.12);">' +
        '<span><strong style="color:#e2e8f0;">' + escHtml(ck) + '</strong>' + (rmParts.length ? (' <span style="color:#7dd3fc;">• ' + escHtml(rmParts.join(', ')) + '</span>') : '') + '</span>' +
        '<span style="color:var(--muted);white-space:nowrap;">' + cg.count + ' dev</span>' +
      '</div>';
    }).join('');

    var suiteBtn = document.getElementById('btn-elec-suite-auto');
    if (suiteBtn) suiteBtn.style.display = room.isCustomRoom ? '' : 'none';

    sumEl.innerHTML =
      reportHtml +
      '<div class="cut-card" style="margin-bottom:8px;">' +
        '<h3>Materials &amp; Wire Estimate</h3>' +
        '<div style="font-size:11px;color:#e2e8f0;margin-bottom:4px;">' +
          '<strong>' + devices.length + '</strong> devices (' + st.outlets + ' outlets, ' + st.switches + ' switches, ' + st.lights + ' lights) • <strong>' + runs.length + '</strong> runs' +
        '</div>' +
        '<div class="legend-row">' + (wireBadges || '<span class="legend-tag">Click Auto-Route Runs to estimate wire footage</span>') + '</div>' +
      '</div>' +
      (devices.length
        ? '<div class="cut-card" style="margin-bottom:8px;"><h3>Circuit Schedule</h3>' + circuitRowsHtml + '</div>'
        : '') +
      '<div class="cut-card" style="margin-bottom:0;">' +
        '<h3>NEC &amp; Shared-Wall Checks</h3>' +
        checksHtml +
      '</div>';
  }

  function syncProfileZipUI() {
    var zInp = document.getElementById('elec-zip-inp');
    var jLbl = document.getElementById('elec-juris-lbl');
    var z = TV.Projects && TV.Projects.getZipCode ? TV.Projects.getZipCode() : '';
    var j = TV.Projects && TV.Projects.getJurisdiction ? TV.Projects.getJurisdiction() : '';
    if (zInp && document.activeElement !== zInp) zInp.value = z;
    if (jLbl) jLbl.textContent = j ? ('Active code profile: ' + j) : (z ? ('Saved ZIP: ' + z) : 'Enter your 5-digit ZIP for local NEC amendments');
  }

  function mountElectricTab() {
    var host = document.getElementById('tab-electric');
    if (!host) return;

    host.innerHTML =
      '<div class="section">' +
        '<div class="section-title">📍 Local Code &amp; AI Electrical Designer</div>' +
        '<div class="mini-row" style="margin-top:0;">' +
          '<input type="text" class="text-input" id="elec-zip-inp" placeholder="ZIP Code (e.g. 43215)" maxlength="5" inputmode="numeric" style="max-width:135px;" />' +
          '<select class="select-input" id="elec-room-use">' +
            '<option value="sunroom">Sunroom / Porch</option>' +
            '<option value="playroom">Kids Playroom</option>' +
            '<option value="lounge">Living / Lounge</option>' +
            '<option value="office">Home Office / TV</option>' +
            '<option value="workshop">Craft / Workshop</option>' +
          '</select>' +
        '</div>' +
        '<div id="elec-juris-lbl" style="font-size:10px;color:var(--accent);margin:4px 0 6px;">Enter your 5-digit ZIP for local NEC amendments</div>' +
        '<textarea class="ai-textarea" id="elec-ai-prompt" style="min-height:54px;" placeholder="Optional requests: e.g. 4 recessed lights, center ceiling fan, 3-way switches at both doors, TV outlet right of French doors..."></textarea>' +
        '<div class="mini-row" style="margin-top:6px;flex-wrap:wrap;gap:5px;">' +
          '<button class="mini-btn primary" id="btn-elec-suite-auto" style="display:none;">⚡ Auto-Layout Suite Electrical</button>' +
          '<button class="mini-btn primary" id="btn-elec-ai">⚡ AI Suggest Code-Compliant Plan</button>' +
        '</div>' +
        '<div id="elec-ai-status" style="font-size:10.5px;color:var(--muted);margin-top:5px;"></div>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">Manual Devices &amp; Runs</div>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:4px;">' +
          '<label class="toggle-row" style="font-size:11.5px;padding:2px 0;"><input type="checkbox" id="tg-elec-show" checked />Show Electrical 3D</label>' +
          '<label class="toggle-row" style="font-size:11.5px;padding:2px 0;"><input type="checkbox" id="tg-elec-runs" checked />Show Wire Runs</label>' +
        '</div>' +
        '<div class="cat-pills" id="elec-cats">' +
          '<button class="cat-pill active" data-ecat="all">All</button>' +
          '<button class="cat-pill" data-ecat="outlets">Outlets</button>' +
          '<button class="cat-pill" data-ecat="switches">Switches</button>' +
          '<button class="cat-pill" data-ecat="lights">Lights/Fan</button>' +
          '<button class="cat-pill" data-ecat="power">Feed/Box</button>' +
        '</div>' +
        '<div class="catalog-grid" id="elec-catalog-grid" style="max-height:205px;"></div>' +
        '<div class="mini-row">' +
          '<button class="mini-btn primary" id="btn-elec-route">🔌 Auto-Route Runs</button>' +
          '<button class="mini-btn" id="btn-elec-undo">↶ Undo</button>' +
          '<button class="mini-btn danger" id="btn-elec-clear" style="flex:0 0 auto;">Clear</button>' +
        '</div>' +
        '<div class="legend-row" style="margin-top:6px;">' +
          '<span class="legend-tag"><span style="color:#facc15;">●</span> 12/2 (20A)</span>' +
          '<span class="legend-tag"><span style="color:#e2e8f0;">●</span> 14/2 (15A)</span>' +
          '<span class="legend-tag"><span style="color:#f87171;">●</span> 14/3 (3-Way/Fan)</span>' +
          '<span class="legend-tag"><span style="color:#94a3b8;">●</span> EMT</span>' +
        '</div>' +
      '</div>' +

      '<div class="section" id="elec-summary-box"></div>';

    // Wire events
    var zInp = document.getElementById('elec-zip-inp');
    zInp.addEventListener('change', function() {
      var clean = this.value.replace(/\D/g, '').slice(0, 5);
      this.value = clean;
      if (TV.Projects && TV.Projects.setZipCode) {
        TV.Projects.setZipCode(clean);
      }
      syncProfileZipUI();
      renderElectricSummary();
    });

    document.getElementById('btn-elec-ai').onclick = runAIElectricalSuggest;
    var suiteAutoBtn = document.getElementById('btn-elec-suite-auto');
    if (suiteAutoBtn) suiteAutoBtn.onclick = autoLayoutSuiteElectrical;

    document.getElementById('tg-elec-show').onchange = function() {
      showOverlay = this.checked;
      devicesGroup.visible = showOverlay;
      runsGroup.visible = showOverlay && showRuns;
      if (!showOverlay && selectedId) selectDevice(null);
      notifyChanged();
    };
    document.getElementById('tg-elec-runs').onchange = function() {
      showRuns = this.checked;
      rebuildRuns();
      notifyChanged();
    };

    document.getElementById('elec-cats').onclick = function(e) {
      var btn = e.target.closest('button[data-ecat]');
      if (!btn) return;
      activeCat = btn.getAttribute('data-ecat');
      document.querySelectorAll('#elec-cats .cat-pill').forEach(function(p) {
        p.classList.toggle('active', p === btn);
      });
      renderDeviceCatalog();
    };

    document.getElementById('btn-elec-route').onclick = function() {
      var z = TV.Projects && TV.Projects.getZipCode ? TV.Projects.getZipCode() : '';
      autoRouteRuns(/^606/.test(z));
      if (TV.showToast) TV.showToast('Auto-routed ' + runs.length + ' wire run(s)!');
    };
    document.getElementById('btn-elec-undo').onclick = undoElectrical;
    document.getElementById('btn-elec-clear').onclick = function() {
      if (!devices.length && !runs.length) return;
      pushUndo();
      devices = [];
      runs = [];
      selectedId = null;
      connectFromId = null;
      lastCodeReport = null;
      rebuildAll();
      notifyChanged();
      if (TV.showToast) TV.showToast('Cleared electrical layout (Undo available)');
    };

    renderDeviceCatalog();
    syncProfileZipUI();
    renderElectricSummary();
  }

  // Re-sync positions when plywood/room visibility OR room mode changes
  if (Array.isArray(TV.onVisibilityChange)) {
    TV.onVisibilityChange.push(function() {
      devices.forEach(syncDeviceTransform);
      rebuildRuns();
      detectSharedWallBoxClashes();
      updateSelectionRing();
    });
  }
  if (TV.onRoomChange) {
    TV.onRoomChange(function() {
      var suiteBtn = document.getElementById('btn-elec-suite-auto');
      if (suiteBtn) suiteBtn.style.display = room.isCustomRoom ? '' : 'none';
      detectSharedWallBoxClashes();
      renderElectricSummary();
    });
  }

  mountElectricTab();

  function getBlueprintData() {
    var outRuns = [];
    runs.forEach(function(r) {
      var a = getDeviceById(r.fromId);
      var b = getDeviceById(r.toId);
      if (!a || !b) return;
      var pts = computeRunPoints(a, b).map(function(v) { return [v.x, v.y, v.z]; });
      outRuns.push({ id: r.id, fromId: r.fromId, toId: r.toId, gauge: r.gauge, circuit: r.circuit, pts: pts });
    });
    return {
      devices: JSON.parse(JSON.stringify(devices)),
      runs: outRuns,
      clashes: lastBoxClashes.slice()
    };
  }

  function unlockAllDevices() {
    devices.forEach(function(d) { if (d) d.locked = false; });
    renderInspector();
  }

  function deleteSelectedIfUnlocked() {
    if (!selectedId) return false;
    var d = getDeviceById(selectedId);
    if (!d) return false;
    if (d.locked) {
      if (TV.History && TV.History.notifyLockedToast) TV.History.notifyLockedToast();
      return true;
    }
    removeDevice(d.id);
    return true;
  }

  TV.Electrical = {
    addDevice: addDevice,
    removeDevice: function(id) {
      var d = getDeviceById(id);
      if (d && d.locked) {
        if (TV.History && TV.History.notifyLockedToast) TV.History.notifyLockedToast();
        return;
      }
      removeDevice(id);
    },
    selectDevice: selectDevice,
    unlockAllDevices: unlockAllDevices,
    refreshInspector: renderInspector,
    deleteSelectedIfUnlocked: deleteSelectedIfUnlocked,
    autoRouteRuns: autoRouteRuns,
    autoLayoutSuiteElectrical: autoLayoutSuiteElectrical,
    detectSharedWallBoxClashes: detectSharedWallBoxClashes,
    getBoxClashes: function() { return lastBoxClashes.slice(); },
    getBlueprintData: getBlueprintData,
    applyPlan: applyElectricalPlan,
    syncProfileZipUI: syncProfileZipUI,
    exportState: function() {
      return {
        devices: JSON.parse(JSON.stringify(devices)),
        runs: JSON.parse(JSON.stringify(runs)),
        showOverlay: showOverlay,
        showRuns: showRuns,
        lastCodeReport: lastCodeReport
      };
    },
    loadState: function(st) {
      st = st || {};
      undoStack = [];
      devices = Array.isArray(st.devices) ? JSON.parse(JSON.stringify(st.devices)) : [];
      runs = Array.isArray(st.runs) ? JSON.parse(JSON.stringify(st.runs)) : [];
      showOverlay = st.showOverlay !== false;
      showRuns = st.showRuns !== false;
      lastCodeReport = st.lastCodeReport || null;
      devices.forEach(function(d) {
        var m = String(d.id || '').match(/(\d+)$/);
        if (m) nextDevId = Math.max(nextDevId, parseInt(m[1], 10) + 1);
      });
      runs.forEach(function(r) {
        var m = String(r.id || '').match(/(\d+)$/);
        if (m) nextRunId = Math.max(nextRunId, parseInt(m[1], 10) + 1);
      });
      var tg1 = document.getElementById('tg-elec-show');
      var tg2 = document.getElementById('tg-elec-runs');
      if (tg1) tg1.checked = showOverlay;
      if (tg2) tg2.checked = showRuns;
      selectedId = null;
      connectFromId = null;
      rebuildAll();
      syncProfileZipUI();
    }
  };
})();
