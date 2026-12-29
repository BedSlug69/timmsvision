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
    { id: 'duplex-15a', name: '15A Tamper-Resistant Outlet', cat: 'outlets', mount: 'wall', defaultY: 18, circuit: 'C1: 20A Outlets (12/2)', gauge: '12/2', amps: 15, gfci: false, wr: false, color: '#f8fafc', tag: 'TR' },
    { id: 'usb-outlet', name: '20A GFCI + USB-C Outlet', cat: 'outlets', mount: 'wall', defaultY: 18, circuit: 'C1: 20A Outlets (12/2)', gauge: '12/2', amps: 20, gfci: true, wr: false, color: '#f8fafc', tag: 'USB-C' },
    { id: 'tv-recessed', name: 'Recessed TV / Media Outlet', cat: 'outlets', mount: 'wall', defaultY: 60, circuit: 'C1: 20A Outlets (12/2)', gauge: '12/2', amps: 15, gfci: false, wr: false, color: '#e2e8f0', tag: '60" H' },
    { id: 'floor-outlet', name: 'Brass Floor Outlet Box', cat: 'outlets', mount: 'floor', defaultY: 0, circuit: 'C1: 20A Outlets (12/2)', gauge: '12/2', amps: 20, gfci: true, wr: false, color: '#d4a34a', tag: 'Floor' },
    // Switches
    { id: 'switch-3way', name: '3-Way Rocker Switch', cat: 'switches', mount: 'wall', defaultY: 48, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/3', amps: 15, gfci: false, wr: false, color: '#f8fafc', tag: '3-Way' },
    { id: 'switch-1g', name: 'Single-Pole Rocker Switch', cat: 'switches', mount: 'wall', defaultY: 48, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/2', amps: 15, gfci: false, wr: false, color: '#f8fafc', tag: 'Switch' },
    { id: 'dimmer-fan', name: 'Dimmer + Fan Speed Control', cat: 'switches', mount: 'wall', defaultY: 48, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/3', amps: 15, gfci: false, wr: false, color: '#f8fafc', tag: 'Dimmer' },
    // Lights & Ceiling
    { id: 'recessed-6in', name: '6" LED Recessed Wafer Light', cat: 'lights', mount: 'ceiling', defaultY: 91, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/2', amps: 15, gfci: false, wr: true, color: '#fef9c3', tag: 'LED' },
    { id: 'ceiling-fan-box', name: 'Fan-Rated Ceiling Box + Fan', cat: 'lights', mount: 'ceiling', defaultY: 91, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/3', amps: 15, gfci: false, wr: true, color: '#cbd5e1', tag: 'Fan' },
    { id: 'pendant-light', name: 'Hanging Pendant Light', cat: 'lights', mount: 'ceiling', defaultY: 91, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/2', amps: 15, gfci: false, wr: false, color: '#fde68a', tag: 'Ceil' },
    { id: 'wall-sconce', name: 'Damp-Rated Wall Sconce', cat: 'lights', mount: 'wall', defaultY: 68, circuit: 'C2: 15A Lighting (14/2)', gauge: '14/2', amps: 15, gfci: false, wr: true, color: '#fef08a', tag: 'Sconce' },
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
  elecRoot.add(devicesGroup);
  elecRoot.add(runsGroup);

  // ---- State ----
  var devices = [];       // [{ id, type, label, mount, wall, x, y, z, circuit, gauge, gfci, wr }]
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
    if (TV.Projects && TV.Projects.scheduleAutoSave) {
      TV.Projects.scheduleAutoSave();
    }
  }

  // ---- Clamp & Wall Geometry Math ----
  function snapDeviceToRoom(dev) {
    var b = room.getBounds();
    var ceilY = getRoomHeight();
    var pad = 3.5;

    if (dev.mount === 'ceiling') {
      dev.wall = 'ceiling';
      dev.x = Math.max(b.xLeft + 8, Math.min(b.xRight - 8, Number(dev.x) || 0));
      dev.z = Math.max(b.zHouse + 8, Math.min(b.zFront - 8, Number(dev.z) || 0));
      dev.y = ceilY - 0.6;
      return;
    }

    if (dev.mount === 'floor') {
      dev.wall = 'floor';
      dev.x = Math.max(b.xLeft + 8, Math.min(b.xRight - 8, Number(dev.x) || 0));
      dev.z = Math.max(b.zHouse + 8, Math.min(b.zFront - 8, Number(dev.z) || 0));
      dev.y = room.floorY(dev.x) + 0.15;
      return;
    }

    // Wall-mounted device: snap cleanly to interior face of chosen wall
    var w = dev.wall || 'house';
    var flY = room.floorY(Number(dev.x) || 0);
    var minY = flY + 8;
    var maxY = ceilY - 4;
    dev.y = Math.max(minY, Math.min(maxY, Number(dev.y) || 18));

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
    } else {
      dev.wall = 'house';
      dev.x = Math.max(b.xLeft + pad, Math.min(b.xRight - pad, Number(dev.x) || 0));
      dev.z = b.zHouse + 0.45;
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

    if (dev.type === 'gfci-20a' || dev.type === 'duplex-15a' || dev.type === 'usb-outlet' || dev.type === 'tv-recessed') {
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
      if (dev.gfci || dev.type === 'gfci-20a' || dev.type === 'usb-outlet') {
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

  function updateSelectionRing() {
    if (selectionRing) {
      elecRoot.remove(selectionRing);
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
    while (runsGroup.children.length) runsGroup.remove(runsGroup.children[0]);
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

  function rebuildAll() {
    while (devicesGroup.children.length) devicesGroup.remove(devicesGroup.children[0]);
    meshMap = {};
    devicesGroup.visible = showOverlay;

    devices.forEach(function(dev) {
      snapDeviceToRoom(dev);
      var mesh = buildDeviceMesh(dev);
      meshMap[dev.id] = mesh;
      devicesGroup.add(mesh);
      syncDeviceTransform(dev);
    });
    rebuildRuns();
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
      return d.type === 'gfci-20a' || d.type === 'duplex-15a' || d.type === 'usb-outlet' || d.type === 'floor-outlet' || d.type === 'tv-recessed';
    });
    var gfciCount = outlets.filter(function(d) { return d.gfci || d.type === 'gfci-20a' || d.type === 'usb-outlet'; }).length;
    var switches = devices.filter(function(d) { return d.type.indexOf('switch') === 0 || d.type === 'dimmer-fan'; });
    var lights = devices.filter(function(d) { return d.type === 'recessed-6in' || d.type === 'ceiling-fan-box' || d.type === 'pendant-light' || d.type === 'wall-sconce' || d.type === 'exterior-lantern'; });
    var hasEntryLight = devices.some(function(d) { return d.type === 'exterior-lantern'; });
    var hasFan = devices.some(function(d) { return d.type === 'ceiling-fan-box'; });

    var zip = TV.Projects && TV.Projects.getZipCode ? TV.Projects.getZipCode() : '';
    var isChicago = /^606/.test(zip);
    var isCA = /^9[0-6]/.test(zip);

    var checks = [];
    if (devices.length === 0) {
      checks.push({ ok: false, sev: 'info', text: 'No electrical devices placed yet. Place manually below or click AI Suggest!' });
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
    var def = getDef(opts.type || 'gfci-20a');
    if (!opts.skipUndo) pushUndo();

    var b = room.getBounds();
    var id = 'e-' + (nextDevId++);
    var wall = opts.wall || (def.mount === 'ceiling' ? 'ceiling' : def.mount === 'floor' ? 'floor' : 'house');
    var defaultX = 0;
    var defaultZ = 0;
    if (wall === 'house') { defaultX = -52 + (devices.length % 4) * 14; defaultZ = b.zHouse + 0.45; }
    else if (wall === 'main') { defaultX = -45 + (devices.length % 4) * 24; defaultZ = b.zFront - 0.45; }
    else if (wall === 'smaller') { defaultX = b.xLeft + 0.45; defaultZ = -35 + (devices.length % 4) * 22; }
    else if (wall === 'door') { defaultX = b.xRight - 0.45; defaultZ = -20 + (devices.length % 4) * 22; }

    var dev = {
      id: id,
      type: def.id,
      label: opts.label || def.name,
      mount: def.mount,
      wall: wall,
      x: opts.x !== undefined ? Number(opts.x) : defaultX,
      y: opts.y !== undefined ? Number(opts.y) : def.defaultY,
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
      var rect = TV.dom.getBoundingClientRect();
      ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, TV.camera);
      if (!raycaster.ray.intersectPlane(dragPlane, dragHit)) return;

      dragMoved = true;
      if (dragDev.mount === 'ceiling' || dragDev.mount === 'floor') {
        dragDev.x = Math.round(dragHit.x);
        dragDev.z = Math.round(dragHit.z);
      } else {
        // Snap to nearest wall automatically so user can drag outlets around corners effortlessly!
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

    var wallOpts = dev.mount === 'wall'
      ? '<div class="door-cfg-row"><label>Wall</label><select class="select-input" id="e-insp-wall">' +
          [
            { v: 'house', l: 'House Wall (-Z)' },
            { v: 'main', l: 'Main Wall (+Z)' },
            { v: 'smaller', l: 'Smaller Wall (-X)' },
            { v: 'door', l: 'Door Wall (+X)' }
          ].map(function(o) {
            return '<option value="' + o.v + '"' + (dev.wall === o.v ? ' selected' : '') + '>' + o.l + '</option>';
          }).join('') +
        '</select></div>' +
        '<div class="slider-row" style="margin:6px 0;">Mount Height: <span id="e-insp-yval">' + Math.round(dev.y) + '"</span>' +
          '<input type="range" id="e-insp-y" min="10" max="' + Math.round(getRoomHeight() - 4) + '" value="' + Math.round(dev.y) + '" />' +
        '</div>' +
        '<div class="mini-row">' +
          '<button class="mini-btn" data-ey="18">18" Outlet</button>' +
          '<button class="mini-btn" data-ey="48">48" Switch</button>' +
          '<button class="mini-btn" data-ey="66">66" High</button>' +
        '</div>'
      : '';

    var circOpts = CIRCUITS.map(function(c) {
      return '<option value="' + escHtml(c) + '"' + (dev.circuit === c ? ' selected' : '') + '>' + escHtml(c) + '</option>';
    }).join('');

    var gaugeOpts = ['12/2', '14/2', '14/3', '12/3', 'EMT'].map(function(g) {
      return '<option value="' + g + '"' + (dev.gauge === g ? ' selected' : '') + '>' + g + (g === 'EMT' ? ' Conduit' : ' Romex') + '</option>';
    }).join('');

    var isConnecting = connectFromId === dev.id;

    el.innerHTML =
      '<button class="close-ins" id="e-insp-close" title="Deselect">×</button>' +
      '<h4>⚡ ' + escHtml(dev.label) + '</h4>' +
      '<div style="font-size:10px;color:var(--muted);margin-bottom:5px;">' +
        'Drag in 3D to move • Pos: X ' + Math.round(dev.x) + '" / Z ' + Math.round(dev.z) + '"' +
      '</div>' +
      '<div class="door-cfg-row"><label>Label</label><input type="text" class="text-input" id="e-insp-label" value="' + escHtml(dev.label) + '" /></div>' +
      wallOpts +
      '<div class="door-cfg-row"><label>Circuit</label><select class="select-input" id="e-insp-circ">' + circOpts + '</select></div>' +
      '<div class="door-cfg-row"><label>Cable / Wire Type</label><select class="select-input" id="e-insp-gauge">' + gaugeOpts + '</select></div>' +
      '<label class="toggle-row" style="font-size:11px;padding:3px 0;"><input type="checkbox" id="e-insp-gfci"' + (dev.gfci ? ' checked' : '') + ' />GFCI / Damp-Rated Protection</label>' +
      '<div class="mini-row" style="margin-top:6px;">' +
        '<button class="mini-btn' + (isConnecting ? ' primary' : '') + '" id="e-insp-conn">' + (isConnecting ? 'Click target device...' : '🔌 Wire To...') + '</button>' +
        '<button class="mini-btn danger" id="e-insp-del" style="flex:0 0 auto;">Delete</button>' +
      '</div>';

    document.getElementById('e-insp-close').onclick = function() { connectFromId = null; selectDevice(null); };
    document.getElementById('e-insp-label').onchange = function() {
      dev.label = this.value.trim() || dev.label;
      notifyChanged();
    };
    var wSel = document.getElementById('e-insp-wall');
    if (wSel) {
      wSel.onchange = function() {
        pushUndo();
        dev.wall = this.value;
        syncDeviceTransform(dev);
        rebuildRuns();
        updateSelectionRing();
        notifyChanged();
      };
    }
    var yRng = document.getElementById('e-insp-y');
    if (yRng) {
      yRng.oninput = function() {
        dev.y = Number(this.value);
        document.getElementById('e-insp-yval').textContent = Math.round(dev.y) + '"';
        syncDeviceTransform(dev);
        rebuildRuns();
        updateSelectionRing();
      };
      yRng.onchange = function() { notifyChanged(); };
    }
    el.querySelectorAll('button[data-ey]').forEach(function(btn) {
      btn.onclick = function() {
        pushUndo();
        dev.y = Number(btn.getAttribute('data-ey'));
        syncDeviceTransform(dev);
        rebuildRuns();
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

  function applyElectricalPlan(plan, sourceLabel) {
    if (!plan || !Array.isArray(plan.devices) || !plan.devices.length) return;
    pushUndo();
    devices = [];
    runs = [];
    selectedId = null;
    connectFromId = null;

    plan.devices.forEach(function(d) {
      var def = getDef(d.type || 'gfci-20a');
      var dev = {
        id: 'e-' + (nextDevId++),
        type: def.id,
        label: String(d.label || def.name).slice(0, 48),
        mount: def.mount,
        wall: d.wall || (def.mount === 'ceiling' ? 'ceiling' : def.mount === 'floor' ? 'floor' : 'house'),
        x: Number(d.x) || 0,
        y: d.y !== undefined ? Number(d.y) : def.defaultY,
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

    sumEl.innerHTML =
      reportHtml +
      '<div class="cut-card" style="margin-bottom:8px;">' +
        '<h3>Materials &amp; Wire Estimate</h3>' +
        '<div style="font-size:11px;color:#e2e8f0;margin-bottom:4px;">' +
          '<strong>' + devices.length + '</strong> devices (' + st.outlets + ' outlets, ' + st.switches + ' switches, ' + st.lights + ' lights) • <strong>' + runs.length + '</strong> runs' +
        '</div>' +
        '<div class="legend-row">' + (wireBadges || '<span class="legend-tag">Click Auto-Route Runs to estimate wire footage</span>') + '</div>' +
      '</div>' +
      '<div class="cut-card" style="margin-bottom:0;">' +
        '<h3>NEC &amp; Local Code Check</h3>' +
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
        '<div class="mini-row" style="margin-top:6px;">' +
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

  // Re-sync positions when plywood/room visibility changes
  if (Array.isArray(TV.onVisibilityChange)) {
    TV.onVisibilityChange.push(function() {
      devices.forEach(syncDeviceTransform);
      rebuildRuns();
      updateSelectionRing();
    });
  }

  mountElectricTab();

  TV.Electrical = {
    addDevice: addDevice,
    removeDevice: removeDevice,
    selectDevice: selectDevice,
    autoRouteRuns: autoRouteRuns,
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
