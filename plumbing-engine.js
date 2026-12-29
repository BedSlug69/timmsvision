(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.THREE || !TV.scene) return;
  var THREE = TV.THREE;
  var room = TV.room;

  // ---- Material Specs ----
  var SUPPLY_MATS = {
    pex:    { label: 'PEX-A / PEX-B', short: 'PEX' },
    copper: { label: 'Type L Copper',  short: 'COPPER' }
  };

  var DWV_MATS = {
    pvc:         { label: 'PVC Schedule 40 (Gray)', short: 'PVC DWV',   hex: 0x64748b },
    abs:         { label: 'ABS Drain Pipe (Black)', short: 'ABS DWV',   hex: 0x1e293b },
    'cast-iron': { label: 'Cast Iron Hubless',      short: 'CAST IRON', hex: 0x334155 }
  };

  var PIPE_RADIUS = {
    '1/2': 0.36, '3/4': 0.48, '1-1/2': 0.95, '2': 1.20, '3': 1.75, '4': 2.25
  };

  var PLUMB_FIXTURE_IDS = {
    'toilet': true,
    'vanity-single': true,
    'vanity-double': true,
    'kitchen-sink-base': true,
    'walkin-shower': true,
    'alcove-tub': true,
    'soaking-tub': true,
    'refrigerator': true
  };

  var RADIANT_EXCLUDE_IDS = {
    'toilet': { pad: 2.0 },
    'vanity-single': { pad: 0.5 },
    'vanity-double': { pad: 0.5 },
    'base-cab-24': { pad: 0.5 },
    'base-cab-30': { pad: 0.5 },
    'base-cab-36': { pad: 0.5 },
    'kitchen-base-run': { pad: 0.5 },
    'kitchen-island': { pad: 0.5 },
    'kitchen-sink-base': { pad: 0.5 },
    'tall-pantry': { pad: 0.5 },
    'linen-tower': { pad: 0.5 },
    'hall-tree': { pad: 0.5 },
    'alcove-tub': { pad: 0.5 },
    'soaking-tub': { pad: 0.5 },
    'refrigerator': { pad: 0.5 },
    'range-oven': { pad: 0.5 }
  };

  function defaultPlumbing() {
    return {
      supplyMaterial: 'pex',
      supplySize: '1/2',
      dwvMaterial: 'pvc',
      autoRouteToStack: true,
      showHot: true,
      showCold: true,
      showDwv: true,
      showClashes: true,
      stack: { x: -48, z: -48, size: 3, wall: 'back' },
      stubs: [],
      customRuns: []
    };
  }

  function defaultRadiant() {
    return {
      enabled: false,
      system: 'electric',                 // 'electric' | 'hydronic'
      hydronicPlacement: 'under-subfloor',// 'under-subfloor' | 'over-subfloor'
      spacing: 4,                         // 3 | 4 | 6 | 8
      setback: 4,                         // 3..6
      includeShowerFloor: false,
      voltage: 120,                       // 120 | 240
      controlWall: 'back',
      controlOffset: 0
    };
  }

  var plumbing = defaultPlumbing();
  var radiant = defaultRadiant();
  var lastClashes = [];
  var lastRadiantCalc = { segments: [], controlPos: null, netSqFt: 0, linearFt: 0, watts: 0, btuHr: 0, loops: 0, exclusions: [] };
  var lastPlumbPaths = { hot: [], cold: [], dwv: [], drains: [], stackPos: null };

  // ---- Three.js Scene Root (Hidden cleanly during v25 RenderEngine capture & in My Porch) ----
  var root = new THREE.Group();
  root.name = 'plumbing-root';
  TV.scene.add(root);

  var gHot = new THREE.Group();     gHot.name = 'plumb-hot';
  var gCold = new THREE.Group();    gCold.name = 'plumb-cold';
  var gDwv = new THREE.Group();     gDwv.name = 'plumb-dwv';
  var gClashes = new THREE.Group(); gClashes.name = 'plumb-clashes';
  var gRadiant = new THREE.Group(); gRadiant.name = 'plumb-radiant';
  root.add(gHot, gCold, gDwv, gClashes, gRadiant);

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function clearGroup(grp) {
    while (grp.children.length > 0) {
      var ch = grp.children.pop();
      ch.traverse(function(n) {
        if (n.geometry) n.geometry.dispose();
        if (n.material) {
          if (Array.isArray(n.material)) n.material.forEach(function(m) { m.dispose(); });
          else n.material.dispose();
        }
      });
    }
  }

  function getStackInfo() {
    var rs = (TV.getRoomSpec && TV.getRoomSpec()) || null;
    var CS = TV.ConstructionStack;
    var metrics = (CS && CS.getStackMetrics) ? CS.getStackMetrics(rs) : { joistH: 9.25, joistW: 1.5, subfloorT: 0.75, underTopY: 0, finishTopY: 0.75, stack: { joistDir: 'ew', joistSpacing: 16 } };
    var cut = room.getCutoutRect ? room.getCutoutRect() : null;
    var jLines = (CS && CS.computeJoistLines) ? CS.computeJoistLines(room.W, room.D, cut, metrics.stack) : [];
    return { rs: rs, metrics: metrics, cut: cut, jLines: jLines };
  }

  // Transform item-local (lx, lz) into world (x, z) matching Three.js rotation.y = rotY
  function itemLocalToWorld(item, lx, lz) {
    var rad = ((Number(item.rotY) || 0) * Math.PI) / 180;
    var c = Math.cos(rad), s = Math.sin(rad);
    return {
      x: (Number(item.x) || 0) + lx * c + lz * s,
      z: (Number(item.z) || 0) - lx * s + lz * c
    };
  }

  function clampStackToRoom() {
    var hw = (room.W || 144) / 2, hd = (room.D || 120) / 2;
    var cut = room.getCutoutRect ? room.getCutoutRect() : null;
    var st = plumbing.stack;
    if (!st) st = plumbing.stack = { x: -hw + 12, z: -hd - 2.2, size: 3, wall: 'back' };
    if (st.wall === 'back') {
      st.x = Math.max(-hw + 8, Math.min(hw - 8, Number(st.x) || 0));
      if (cut && (cut.corner === 'back-right') && st.x > cut.xMin - 6) st.x = cut.xMin - 8;
      if (cut && (cut.corner === 'back-left') && st.x < cut.xMax + 6) st.x = cut.xMax + 8;
      st.z = -hd - 2.2;
    } else if (st.wall === 'front') {
      st.x = Math.max(-hw + 8, Math.min(hw - 8, Number(st.x) || 0));
      if (cut && (cut.corner === 'front-right') && st.x > cut.xMin - 6) st.x = cut.xMin - 8;
      if (cut && (cut.corner === 'front-left') && st.x < cut.xMax + 6) st.x = cut.xMax + 8;
      st.z = hd + 2.2;
    } else if (st.wall === 'left') {
      st.z = Math.max(-hd + 8, Math.min(hd - 8, Number(st.z) || 0));
      if (cut && (cut.corner === 'back-left') && st.z < cut.zMax + 6) st.z = cut.zMax + 8;
      if (cut && (cut.corner === 'front-left') && st.z > cut.zMin - 6) st.z = cut.zMin - 8;
      st.x = -hw - 2.2;
    } else if (st.wall === 'right') {
      st.z = Math.max(-hd + 8, Math.min(hd - 8, Number(st.z) || 0));
      if (cut && (cut.corner === 'back-right') && st.z < cut.zMax + 6) st.z = cut.zMax + 8;
      if (cut && (cut.corner === 'front-right') && st.z > cut.zMin - 6) st.z = cut.zMin - 8;
      st.x = hw + 2.2;
    } else {
      st.x = Math.max(-hw + 4, Math.min(hw - 4, Number(st.x) || 0));
      st.z = Math.max(-hd + 4, Math.min(hd - 4, Number(st.z) || 0));
    }
  }

  // ---- 1. Auto-Stub Placed Fixtures (Code-Typical Rough-In Coordinates) ----
  function computeStubForFixture(item, finFloorY, prevStub) {
    var cid = String(item.catalogId || '');
    if (!PLUMB_FIXTURE_IDS[cid]) return null;
    var ox = prevStub ? (Number(prevStub.offsetX) || 0) : 0;
    var oz = prevStub ? (Number(prevStub.offsetZ) || 0) : 0;
    var w = Number(item.w) || 24;
    var d = Number(item.d) || 24;

    var rec = {
      id: (prevStub && prevStub.id) || ('stub-' + item.id),
      fixtureId: item.id,
      fixtureType: cid,
      label: item.name || cid,
      offsetX: ox,
      offsetZ: oz,
      hasFloorPenetration: false,
      drainX: 0, drainZ: 0, drainSize: '1-1/2',
      hotStubs: [],
      coldStubs: [],
      wasteStubs: [],
      riserTopY: finFloorY + 20
    };

    if (cid === 'toilet') {
      // 3" floor flange at 12" rough-in from back of tank + 1/2" Cold stub 6" left of center, 6" AFF
      var flPt = itemLocalToWorld(item, 0, -d / 2 + Math.min(12, d * 0.48));
      var cPt = itemLocalToWorld(item, -6, -d / 2 - 1.5);
      rec.hasFloorPenetration = true;
      rec.drainX = flPt.x + ox;
      rec.drainZ = flPt.z + oz;
      rec.drainSize = '3';
      rec.coldStubs.push({ x: cPt.x + ox, y: finFloorY + 6, z: cPt.z + oz });
      rec.riserTopY = finFloorY + 6;
    } else if (cid === 'vanity-single' || cid === 'kitchen-sink-base') {
      var hPt = itemLocalToWorld(item, -4, -d / 2 - 1.5);
      var cdPt = itemLocalToWorld(item, 4, -d / 2 - 1.5);
      var wPt = itemLocalToWorld(item, 0, -d / 2 - 1.5);
      rec.drainX = wPt.x + ox;
      rec.drainZ = wPt.z + oz;
      rec.drainSize = '1-1/2';
      rec.hotStubs.push({ x: hPt.x + ox, y: finFloorY + 19, z: hPt.z + oz });
      rec.coldStubs.push({ x: cdPt.x + ox, y: finFloorY + 19, z: cdPt.z + oz });
      rec.wasteStubs.push({ x: wPt.x + ox, y: finFloorY + 18, z: wPt.z + oz, size: '1-1/2' });
      rec.riserTopY = finFloorY + 20;
    } else if (cid === 'vanity-double') {
      var sx = w * 0.28;
      [-sx, sx].forEach(function(bx) {
        var hp = itemLocalToWorld(item, bx - 3.5, -d / 2 - 1.5);
        var cp = itemLocalToWorld(item, bx + 3.5, -d / 2 - 1.5);
        var wp = itemLocalToWorld(item, bx, -d / 2 - 1.5);
        rec.hotStubs.push({ x: hp.x + ox, y: finFloorY + 19, z: hp.z + oz });
        rec.coldStubs.push({ x: cp.x + ox, y: finFloorY + 19, z: cp.z + oz });
        rec.wasteStubs.push({ x: wp.x + ox, y: finFloorY + 18, z: wp.z + oz, size: '1-1/2' });
      });
      var ctrW = itemLocalToWorld(item, 0, -d / 2 - 1.5);
      rec.drainX = ctrW.x + ox;
      rec.drainZ = ctrW.z + oz;
      rec.drainSize = '2';
      rec.riserTopY = finFloorY + 20;
    } else if (cid === 'walkin-shower') {
      var drPt = itemLocalToWorld(item, 0, 0);
      var shH = itemLocalToWorld(item, -4, -d / 2 - 1.5);
      var shC = itemLocalToWorld(item, 4, -d / 2 - 1.5);
      var shHead = itemLocalToWorld(item, 0, -d / 2 - 1.5);
      rec.hasFloorPenetration = true;
      rec.drainX = drPt.x + ox;
      rec.drainZ = drPt.z + oz;
      rec.drainSize = '2';
      rec.hotStubs.push({ x: shH.x + ox, y: finFloorY + 46, z: shH.z + oz });
      rec.coldStubs.push({ x: shC.x + ox, y: finFloorY + 46, z: shC.z + oz });
      rec.showerHead = { x: shHead.x + ox, y: finFloorY + 76, z: shHead.z + oz, valveY: finFloorY + 46 };
      rec.riserTopY = finFloorY + 46;
    } else if (cid === 'alcove-tub') {
      var tdPt = itemLocalToWorld(item, -w / 2 + 9, 0);
      var tH = itemLocalToWorld(item, -w / 2 - 1.5, -4);
      var tC = itemLocalToWorld(item, -w / 2 - 1.5, 4);
      rec.hasFloorPenetration = true;
      rec.drainX = tdPt.x + ox;
      rec.drainZ = tdPt.z + oz;
      rec.drainSize = '1-1/2';
      rec.hotStubs.push({ x: tH.x + ox, y: finFloorY + 30, z: tH.z + oz });
      rec.coldStubs.push({ x: tC.x + ox, y: finFloorY + 30, z: tC.z + oz });
      rec.riserTopY = finFloorY + 30;
    } else if (cid === 'soaking-tub') {
      var stPt = itemLocalToWorld(item, 0, 0);
      var fH = itemLocalToWorld(item, -2.5, -d / 2 - 2.5);
      var fC = itemLocalToWorld(item, 2.5, -d / 2 - 2.5);
      rec.hasFloorPenetration = true;
      rec.drainX = stPt.x + ox;
      rec.drainZ = stPt.z + oz;
      rec.drainSize = '1-1/2';
      rec.hotStubs.push({ x: fH.x + ox, y: finFloorY + 26, z: fH.z + oz });
      rec.coldStubs.push({ x: fC.x + ox, y: finFloorY + 26, z: fC.z + oz });
      rec.riserTopY = finFloorY + 26;
    } else if (cid === 'refrigerator') {
      var icePt = itemLocalToWorld(item, 0, -d / 2 - 1.5);
      rec.coldStubs.push({ x: icePt.x + ox, y: finFloorY + 36, z: icePt.z + oz });
      rec.drainX = icePt.x + ox;
      rec.drainZ = icePt.z + oz;
      rec.drainSize = '0';
      rec.riserTopY = finFloorY + 36;
    }

    return rec;
  }

  function autoStubPlacedFixtures(silent) {
    if (!room.isCustomRoom) return 0;
    var info = getStackInfo();
    var finFloorY = info.metrics.finishTopY || 0;
    var items = (TV.Planner && TV.Planner.getItems) ? TV.Planner.getItems() : [];
    var prevMap = {};
    (plumbing.stubs || []).forEach(function(st) { if (st && st.fixtureId) prevMap[st.fixtureId] = st; });

    var nextStubs = [];
    items.forEach(function(it) {
      var s = computeStubForFixture(it, finFloorY, prevMap[it.id]);
      if (s) nextStubs.push(s);
    });
    plumbing.stubs = nextStubs;
    rebuildAll();
    notifyChanged();
    if (!silent && TV.showToast) {
      TV.showToast(nextStubs.length
        ? ('Generated plumbing rough-in stubs for ' + nextStubs.length + ' fixture' + (nextStubs.length === 1 ? '' : 's'))
        : 'Place a Toilet, Vanity, Shower, Tub, or Sink first to auto-stub');
    }
    return nextStubs.length;
  }

  function syncExistingStubsWithMovedFixtures() {
    if (!room.isCustomRoom || !plumbing.stubs || !plumbing.stubs.length) return;
    var info = getStackInfo();
    var finFloorY = info.metrics.finishTopY || 0;
    var items = (TV.Planner && TV.Planner.getItems) ? TV.Planner.getItems() : [];
    var itemById = {};
    items.forEach(function(it) { itemById[it.id] = it; });

    var updated = [];
    plumbing.stubs.forEach(function(st) {
      var it = itemById[st.fixtureId];
      if (!it) return; // Fixture deleted
      var recomputed = computeStubForFixture(it, finFloorY, st);
      if (recomputed) updated.push(recomputed);
    });
    plumbing.stubs = updated;
  }

  // ---- 2. Live Floor Joist Clash Detection (Synced with v27 construction-stack.js) ----
  function evaluateJoistClashes() {
    var clashes = [];
    if (!room.isCustomRoom) { lastClashes = []; return clashes; }
    var info = getStackInfo();
    var jLines = info.jLines || [];
    var joistHalfW = (info.metrics.joistW || 1.5) / 2;
    var jDir = (info.metrics.stack && info.metrics.stack.joistDir) || 'ew';

    var penetrations = [];
    (plumbing.stubs || []).forEach(function(st) {
      if (!st || !st.hasFloorPenetration) return;
      var pipeRad = PIPE_RADIUS[st.drainSize] || 1.0;
      var clearance = st.drainSize === '3' ? 0.75 : 0.50;
      penetrations.push({
        id: st.id,
        label: st.label + ' drain (' + st.drainSize + '")',
        x: st.drainX,
        z: st.drainZ,
        threshold: joistHalfW + pipeRad + clearance
      });
    });

    // Also check Main Soil Stack if placed inside the floor slab footprint
    if (plumbing.stack && plumbing.stack.wall === 'custom') {
      var sRad = plumbing.stack.size === 4 ? 2.25 : 1.75;
      penetrations.push({
        id: 'main-stack',
        label: 'Main ' + plumbing.stack.size + '" Soil Stack',
        x: plumbing.stack.x,
        z: plumbing.stack.z,
        threshold: joistHalfW + sRad + 0.5
      });
    }

    penetrations.forEach(function(pen) {
      var bestHit = null;
      for (var i = 0; i < jLines.length; i++) {
        var jl = jLines[i];
        var dist, withinSpan;
        if (jl.axis === 'z') {
          // N-S joist at X = jl.x1, spanning [z1, z2]
          dist = Math.abs(pen.x - jl.x1);
          withinSpan = pen.z >= Math.min(jl.z1, jl.z2) - 2 && pen.z <= Math.max(jl.z1, jl.z2) + 2;
        } else {
          // E-W joist at Z = jl.z1, spanning [x1, x2]
          dist = Math.abs(pen.z - jl.z1);
          withinSpan = pen.x >= Math.min(jl.x1, jl.x2) - 2 && pen.x <= Math.max(jl.x1, jl.x2) + 2;
        }
        if (withinSpan && dist < pen.threshold) {
          if (!bestHit || dist < bestHit.dist) {
            bestHit = { idx: i + 1, dist: dist, jl: jl };
          }
        }
      }
      if (bestHit) {
        var needed = Math.ceil((pen.threshold - bestHit.dist + 0.5) * 2) / 2;
        var axisWord = jDir === 'ns' ? 'left/right' : 'forward/back';
        clashes.push({
          id: pen.id,
          label: pen.label,
          joistNumber: bestHit.idx,
          x: pen.x,
          z: pen.z,
          shiftIn: needed,
          message: '⚠️ ' + pen.label + ' clashes with Joist #' + bestHit.idx + ' — shift ' + needed + '" ' + axisWord + ' or flip joist direction'
        });
      }
    });

    lastClashes = clashes;
    return clashes;
  }

  // ---- 3. 3D Pipe & Fitting Drawing Helpers ----
  function addPipeSegment(grp, p1, p2, radius, mat) {
    var v1 = new THREE.Vector3(p1[0], p1[1], p1[2]);
    var v2 = new THREE.Vector3(p2[0], p2[1], p2[2]);
    var dir = new THREE.Vector3().subVectors(v2, v1);
    var len = dir.length();
    if (len < 0.15) return;
    var geo = new THREE.CylinderGeometry(radius, radius, len, 10);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(v1).add(v2).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    grp.add(mesh);
  }

  function addPolylinePipe(grp, pts, radius, mat, recordArr) {
    if (!pts || pts.length < 2) return;
    if (recordArr) recordArr.push(pts.slice());
    for (var i = 0; i < pts.length - 1; i++) {
      addPipeSegment(grp, pts[i], pts[i + 1], radius, mat);
      if (i > 0) {
        var jnt = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.18, 10, 8), mat);
        jnt.position.set(pts[i][0], pts[i][1], pts[i][2]);
        grp.add(jnt);
      }
    }
  }

  function addPTrap(grp, x, topY, z, radius, mat) {
    // Classic compact U-bend P-trap below drain
    var drop = 3.2;
    var uPts = [
      [x, topY, z],
      [x, topY - drop, z],
      [x + 2.4, topY - drop - 1.2, z],
      [x + 4.4, topY - drop + 0.4, z]
    ];
    addPolylinePipe(grp, uPts, radius, mat);
    return uPts[uPts.length - 1];
  }

  // ---- 4. Build Plumbing Rough-In 3D Geometry ----
  function buildPlumbing3D() {
    clearGroup(gHot);
    clearGroup(gCold);
    clearGroup(gDwv);
    clearGroup(gClashes);
    lastPlumbPaths = { hot: [], cold: [], dwv: [], drains: [], stackPos: null };

    if (!room.isCustomRoom) return;
    clampStackToRoom();

    var info = getStackInfo();
    var m = info.metrics;
    var jDir = (m.stack && m.stack.joistDir) || 'ew';
    var ch = room.WALL_TOP_Y || 96;
    var subBotY = -m.subfloorT;
    var hotY = subBotY - 2.0;
    var coldY = subBotY - 3.0;
    var dwvY = subBotY - Math.min(5.2, Math.max(3.6, m.joistH * 0.55));

    var isCopper = plumbing.supplyMaterial === 'copper';
    var matHot = new THREE.MeshStandardMaterial({ color: isCopper ? 0xc86b42 : 0xef4444, metalness: isCopper ? 0.72 : 0.12, roughness: isCopper ? 0.30 : 0.42 });
    var matCold = new THREE.MeshStandardMaterial({ color: isCopper ? 0x628ec2 : 0x3b82f6, metalness: isCopper ? 0.65 : 0.12, roughness: isCopper ? 0.30 : 0.42 });
    var dwvSpec = DWV_MATS[plumbing.dwvMaterial] || DWV_MATS.pvc;
    var matDwv = new THREE.MeshStandardMaterial({ color: dwvSpec.hex, metalness: plumbing.dwvMaterial === 'cast-iron' ? 0.45 : 0.08, roughness: 0.55 });
    var matBrass = new THREE.MeshStandardMaterial({ color: 0xd4a94e, metalness: 0.78, roughness: 0.30 });

    var supR = PIPE_RADIUS[plumbing.supplySize] || 0.36;
    var mainR = plumbing.stack.size === 4 ? PIPE_RADIUS['4'] : PIPE_RADIUS['3'];
    var sx = plumbing.stack.x, sz = plumbing.stack.z;
    lastPlumbPaths.stackPos = [sx, sz];

    var hasAnyPlumb = (plumbing.stubs && plumbing.stubs.length > 0) || (plumbing.customRuns && plumbing.customRuns.length > 0);
    if (hasAnyPlumb) {
      // Main 3"/4" Soil & Vent Stack + Companion Hot/Cold Risers
      addPipeSegment(gDwv, [sx, subBotY - m.joistH - 4, sz], [sx, ch + 6, sz], mainR, matDwv);
      // Cleanout cap near bottom of stack
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(mainR * 1.25, mainR * 1.25, 1.8, 14), matDwv);
      cap.position.set(sx, m.finishTopY + 14, sz);
      gDwv.add(cap);

      var rOff = (plumbing.stack.wall === 'left' || plumbing.stack.wall === 'right') ? [0, 4.5] : [4.5, 0];
      var hotRiserX = sx + rOff[0], hotRiserZ = sz + rOff[1];
      var coldRiserX = sx + rOff[0] * 1.7, coldRiserZ = sz + rOff[1] * 1.7;
      addPipeSegment(gHot, [hotRiserX, subBotY - m.joistH - 2, hotRiserZ], [hotRiserX, hotY + 18, hotRiserZ], PIPE_RADIUS['3/4'], matHot);
      addPipeSegment(gCold, [coldRiserX, subBotY - m.joistH - 2, coldRiserZ], [coldRiserX, coldY + 18, coldRiserZ], PIPE_RADIUS['3/4'], matCold);

      // Route helper: orthogonal L-path aligned along joist bays first
      function routeUnderFloor(pStart, pEnd, runY) {
        if (jDir === 'ns') {
          // Run along Z (parallel to joists) first, then collect along X
          return [
            [pStart[0], runY, pStart[1]],
            [pStart[0], runY, pEnd[1]],
            [pEnd[0], runY, pEnd[1]]
          ];
        }
        return [
          [pStart[0], runY, pStart[1]],
          [pEnd[0], runY, pStart[1]],
          [pEnd[0], runY, pEnd[1]]
        ];
      }

      // Build each fixture's rough-in stubs, P-traps & branches
      (plumbing.stubs || []).forEach(function(st) {
        // Hot stubs + branch to hot riser
        (st.hotStubs || []).forEach(function(hs) {
          var pts = [[hs.x, hs.y, hs.z], [hs.x, hotY, hs.z]];
          if (plumbing.autoRouteToStack) {
            pts = pts.concat(routeUnderFloor([hs.x, hs.z], [hotRiserX, hotRiserZ], hotY).slice(1));
          }
          addPolylinePipe(gHot, pts, supR, matHot, lastPlumbPaths.hot);
          // Stub-out angle-stop valve cap
          var stopH = new THREE.Mesh(new THREE.SphereGeometry(supR * 1.9, 10, 8), matBrass);
          stopH.position.set(hs.x, hs.y, hs.z);
          gHot.add(stopH);
        });

        // Cold stubs + branch to cold riser
        (st.coldStubs || []).forEach(function(cs) {
          var pts = [[cs.x, cs.y, cs.z], [cs.x, coldY, cs.z]];
          if (plumbing.autoRouteToStack) {
            pts = pts.concat(routeUnderFloor([cs.x, cs.z], [coldRiserX, coldRiserZ], coldY).slice(1));
          }
          addPolylinePipe(gCold, pts, supR, matCold, lastPlumbPaths.cold);
          var stopC = new THREE.Mesh(new THREE.SphereGeometry(supR * 1.9, 10, 8), matBrass);
          stopC.position.set(cs.x, cs.y, cs.z);
          gCold.add(stopC);
        });

        // Shower mixing valve + vertical riser to showerhead
        if (st.showerHead) {
          var sh = st.showerHead;
          var valve = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.2, 2.2), matBrass);
          valve.position.set(sh.x, sh.valveY, sh.z);
          gHot.add(valve);
          addPipeSegment(gHot, [sh.x, sh.valveY, sh.z], [sh.x, sh.y, sh.z], supR, matHot);
        }

        // DWV drains, flanges, P-traps & vent risers
        if (st.drainSize && st.drainSize !== '0') {
          var drR = PIPE_RADIUS[st.drainSize] || 0.95;
          lastPlumbPaths.drains.push({ x: st.drainX, z: st.drainZ, size: st.drainSize, label: st.label });

          if (st.fixtureType === 'toilet') {
            // 3" floor closet flange + closet bend
            var flRing = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.6, 18), matDwv);
            flRing.position.set(st.drainX, m.finishTopY + 0.25, st.drainZ);
            gDwv.add(flRing);
            var tPts = [[st.drainX, m.finishTopY, st.drainZ], [st.drainX, dwvY, st.drainZ]];
            if (plumbing.autoRouteToStack) {
              tPts = tPts.concat(routeUnderFloor([st.drainX, st.drainZ], [sx, sz], dwvY).slice(1));
            }
            addPolylinePipe(gDwv, tPts, drR, matDwv, lastPlumbPaths.dwv);
          } else if (st.hasFloorPenetration) {
            // Shower / Tub floor drain + below-subfloor P-trap + branch
            var drainCollar = new THREE.Mesh(new THREE.CylinderGeometry(drR * 1.5, drR * 1.5, 0.5, 16), matBrass);
            drainCollar.position.set(st.drainX, m.finishTopY + 0.2, st.drainZ);
            gDwv.add(drainCollar);
            var trapOut = addPTrap(gDwv, st.drainX, m.finishTopY, st.drainZ, drR, matDwv);
            var fPts = [trapOut, [trapOut[0], dwvY, trapOut[2]]];
            if (plumbing.autoRouteToStack) {
              fPts = fPts.concat(routeUnderFloor([trapOut[0], trapOut[2]], [sx, sz], dwvY).slice(1));
            }
            addPolylinePipe(gDwv, fPts, drR, matDwv, lastPlumbPaths.dwv);
          } else {
            // Wall-stubbed Vanity / Kitchen Sink waste + P-trap + vertical vent tie-in
            (st.wasteStubs || []).forEach(function(ws) {
              var wR = PIPE_RADIUS[ws.size] || 0.95;
              var trapEnd = addPTrap(gDwv, ws.x, ws.y, ws.z, wR * 0.88, matDwv);
              var wPts = [trapEnd, [ws.x, ws.y - 3, ws.z], [ws.x, dwvY, ws.z]];
              if (plumbing.autoRouteToStack) {
                wPts = wPts.concat(routeUnderFloor([ws.x, ws.z], [sx, sz], dwvY).slice(1));
              }
              addPolylinePipe(gDwv, wPts, wR, matDwv, lastPlumbPaths.dwv);
              // Vent riser up to top plate
              addPipeSegment(gDwv, [ws.x, ws.y, ws.z], [ws.x, ch - 4, ws.z], PIPE_RADIUS['1-1/2'] * 0.85, matDwv);
            });
          }
        }
      });
    }

    // Manual Custom Pipe Runs
    (plumbing.customRuns || []).forEach(function(cr) {
      if (!cr || !Array.isArray(cr.a) || !Array.isArray(cr.b)) return;
      var rad = PIPE_RADIUS[cr.size] || 0.45;
      if (cr.system === 'hot') addPolylinePipe(gHot, [cr.a, cr.b], rad, matHot, lastPlumbPaths.hot);
      else if (cr.system === 'cold') addPolylinePipe(gCold, [cr.a, cr.b], rad, matCold, lastPlumbPaths.cold);
      else addPolylinePipe(gDwv, [cr.a, cr.b], rad, matDwv, lastPlumbPaths.dwv);
    });

    // Live Floor Joist Clash Rings & Danger Beacons
    var clashes = evaluateJoistClashes();
    var matClash = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
    var matClashGlow = new THREE.MeshBasicMaterial({ color: 0xfca5a5, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
    clashes.forEach(function(cl) {
      var ringTop = new THREE.Mesh(new THREE.RingGeometry(2.6, 4.6, 24), matClash);
      ringTop.rotation.x = -Math.PI / 2;
      ringTop.position.set(cl.x, m.finishTopY + 0.55, cl.z);
      var ringSub = new THREE.Mesh(new THREE.RingGeometry(2.6, 4.6, 24), matClash);
      ringSub.rotation.x = -Math.PI / 2;
      ringSub.position.set(cl.x, subBotY - 0.8, cl.z);
      var beacon = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, m.joistH + m.subfloorT + m.finishTopY + 2, 16, 1, true), matClashGlow);
      beacon.position.set(cl.x, (m.finishTopY - subBotY - m.joistH) / 2, cl.z);
      gClashes.add(ringTop, ringSub, beacon);
    });

    gHot.visible = !!plumbing.showHot;
    gCold.visible = !!plumbing.showCold;
    gDwv.visible = !!plumbing.showDwv;
    gClashes.visible = !!plumbing.showClashes;
  }

  // ---- 5. Radiant Floor Heating Generator (Electric Cable/Mat + Hydronic PEX Loops) ----
  function getRadiantExclusionRects() {
    var rects = [];
    var items = (TV.Planner && TV.Planner.getItems) ? TV.Planner.getItems() : [];
    items.forEach(function(it) {
      if (!it || it.mount === 'wall' || it.mount === 'ceiling' || it.isRug) return;
      var cid = String(it.catalogId || '');
      var cfg = RADIANT_EXCLUDE_IDS[cid];
      if (!cfg && cid === 'walkin-shower' && !radiant.includeShowerFloor) {
        cfg = { pad: 0.5 };
      }
      if (!cfg) return;
      var rad = ((Number(it.rotY) || 0) * Math.PI) / 180;
      var ac = Math.abs(Math.cos(rad)), as = Math.abs(Math.sin(rad));
      var halfX = ((Number(it.w) || 24) * ac + (Number(it.d) || 24) * as) / 2 + cfg.pad;
      var halfZ = ((Number(it.w) || 24) * as + (Number(it.d) || 24) * ac) / 2 + cfg.pad;
      rects.push({
        label: it.name || cid,
        xMin: (Number(it.x) || 0) - halfX,
        xMax: (Number(it.x) || 0) + halfX,
        zMin: (Number(it.z) || 0) - halfZ,
        zMax: (Number(it.z) || 0) + halfZ
      });
    });
    return rects;
  }

  // Subtract a list of 1D blocked intervals [b0, b1] from [start, end]
  function subtractIntervals(start, end, blocks) {
    var segs = [[start, end]];
    blocks.forEach(function(b) {
      var next = [];
      segs.forEach(function(sg) {
        if (b[1] <= sg[0] || b[0] >= sg[1]) {
          next.push(sg);
        } else {
          if (b[0] > sg[0]) next.push([sg[0], b[0]]);
          if (b[1] < sg[1]) next.push([b[1], sg[1]]);
        }
      });
      segs = next;
    });
    return segs.filter(function(s) { return (s[1] - s[0]) >= 6.0; });
  }

  function computeRadiantControlPos(finFloorY) {
    var hw = (room.W || 144) / 2, hd = (room.D || 120) / 2;
    var cut = room.getCutoutRect ? room.getCutoutRect() : null;
    var off = Number(radiant.controlOffset) || 0;
    var w = radiant.controlWall || 'back';
    var cy = radiant.system === 'electric' ? (finFloorY + 52) : (finFloorY + 20);
    var x = 0, z = -hd + 0.5, rotY = 0;
    if (w === 'back') {
      var xMax = (cut && cut.corner === 'back-right') ? cut.xMin - 8 : hw - 8;
      var xMin = (cut && cut.corner === 'back-left') ? cut.xMax + 8 : -hw + 8;
      x = Math.max(xMin, Math.min(xMax, (xMin + xMax) / 2 + off));
      z = -hd + 0.6; rotY = 0;
    } else if (w === 'front') {
      var fxMax = (cut && cut.corner === 'front-right') ? cut.xMin - 8 : hw - 8;
      var fxMin = (cut && cut.corner === 'front-left') ? cut.xMax + 8 : -hw + 8;
      x = Math.max(fxMin, Math.min(fxMax, (fxMin + fxMax) / 2 + off));
      z = hd - 0.6; rotY = Math.PI;
    } else if (w === 'left') {
      var lzMin = (cut && cut.corner === 'back-left') ? cut.zMax + 8 : -hd + 8;
      var lzMax = (cut && cut.corner === 'front-left') ? cut.zMin - 8 : hd - 8;
      z = Math.max(lzMin, Math.min(lzMax, (lzMin + lzMax) / 2 + off));
      x = -hw + 0.6; rotY = Math.PI / 2;
    } else {
      var rzMin = (cut && cut.corner === 'back-right') ? cut.zMax + 8 : -hd + 8;
      var rzMax = (cut && cut.corner === 'front-right') ? cut.zMin - 8 : hd - 8;
      z = Math.max(rzMin, Math.min(rzMax, (rzMin + rzMax) / 2 + off));
      x = hw - 0.6; rotY = -Math.PI / 2;
    }
    return { x: x, y: cy, z: z, rotY: rotY };
  }

  function buildRadiant3D() {
    clearGroup(gRadiant);
    lastRadiantCalc = { segments: [], controlPos: null, netSqFt: 0, linearFt: 0, watts: 0, btuHr: 0, loops: 0, exclusions: [] };

    if (!room.isCustomRoom || !radiant.enabled) return;

    var info = getStackInfo();
    var m = info.metrics;
    var cut = info.cut;
    var jDir = (m.stack && m.stack.joistDir) || 'ew';
    var hw = (room.W || 144) / 2, hd = (room.D || 120) / 2;
    var sp = Math.max(3, Math.min(8, Number(radiant.spacing) || 4));
    var sb = Math.max(3, Math.min(6, Number(radiant.setback) || 4));
    var isHydronicUnder = (radiant.system === 'hydronic' && radiant.hydronicPlacement === 'under-subfloor');
    var loopY = isHydronicUnder ? (-m.subfloorT - 0.55) : (m.underTopY + 0.14);
    var tubeR = radiant.system === 'electric' ? 0.16 : 0.30;

    var exclusions = getRadiantExclusionRects();
    var ctrl = computeRadiantControlPos(m.finishTopY);
    lastRadiantCalc.exclusions = exclusions;
    lastRadiantCalc.controlPos = ctrl;

    // Build scanline passes (if Hydronic Under-Subfloor, align strictly parallel to joist bays!)
    var runAlongZ = isHydronicUnder ? (jDir === 'ns') : false;
    var scanCoords = [];
    if (isHydronicUnder && info.jLines && info.jLines.length) {
      // Place 2 parallel PEX runs inside each joist bay between adjacent joists/rims
      var edges = [];
      if (runAlongZ) {
        edges.push(-hw + 1.5);
        info.jLines.forEach(function(jl) { edges.push(jl.x1); });
        edges.push(hw - 1.5);
      } else {
        edges.push(-hd + 1.5);
        info.jLines.forEach(function(jl) { edges.push(jl.z1); });
        edges.push(hd - 1.5);
      }
      edges.sort(function(a, b) { return a - b; });
      for (var ei = 0; ei < edges.length - 1; ei++) {
        var b0 = edges[ei], b1 = edges[ei + 1], bw = b1 - b0;
        if (bw < 6) continue;
        var passes = Math.max(2, Math.min(3, Math.floor((bw - 3) / sp)));
        for (var p = 0; p < passes; p++) {
          scanCoords.push(b0 + (bw * (p + 1)) / (passes + 1));
        }
      }
    } else {
      var cMin = (runAlongZ ? -hw : -hd) + sb;
      var cMax = (runAlongZ ? hw : hd) - sb;
      for (var sc = cMin; sc <= cMax + 0.01; sc += sp) scanCoords.push(sc);
    }

    var allSegs = []; // [{ x1, z1, x2, z2, len }]
    var prevRowSegs = [];
    var totalLenIn = 0;

    scanCoords.forEach(function(coord, rIdx) {
      var blocks = [];
      // L-Cutout block (expanded by setback)
      if (cut) {
        if (runAlongZ) {
          if (coord >= cut.xMin - sb && coord <= cut.xMax + sb) {
            blocks.push([cut.zMin - sb, cut.zMax + sb]);
          }
        } else {
          if (coord >= cut.zMin - sb && coord <= cut.zMax + sb) {
            blocks.push([cut.xMin - sb, cut.xMax + sb]);
          }
        }
      }
      // Fixture auto-exclusions
      exclusions.forEach(function(ex) {
        if (runAlongZ) {
          if (coord >= ex.xMin && coord <= ex.xMax) blocks.push([ex.zMin, ex.zMax]);
        } else {
          if (coord >= ex.zMin && coord <= ex.zMax) blocks.push([ex.xMin, ex.xMax]);
        }
      });

      var spanMin = (runAlongZ ? -hd : -hw) + sb;
      var spanMax = (runAlongZ ? hd : hw) - sb;
      var valid = subtractIntervals(spanMin, spanMax, blocks);
      var rowSegs = [];

      valid.forEach(function(iv) {
        var seg = runAlongZ
          ? { x1: coord, z1: iv[0], x2: coord, z2: iv[1], len: iv[1] - iv[0], coord: coord, a: iv[0], b: iv[1] }
          : { x1: iv[0], z1: coord, x2: iv[1], z2: coord, len: iv[1] - iv[0], coord: coord, a: iv[0], b: iv[1] };
        allSegs.push(seg);
        rowSegs.push(seg);
        totalLenIn += seg.len;
      });

      // Serpentine U-turn connectors linking alternating ends to previous row
      if (prevRowSegs.length && rowSegs.length) {
        var useEnd = (rIdx % 2 === 1);
        var sPrev = prevRowSegs[useEnd ? prevRowSegs.length - 1 : 0];
        var sCur = rowSegs[useEnd ? rowSegs.length - 1 : 0];
        var gap = Math.abs(sCur.coord - sPrev.coord);
        if (gap <= sp * 2.2) {
          var pA = useEnd ? [sPrev.x2, sPrev.z2] : [sPrev.x1, sPrev.z1];
          var pB = useEnd ? [sCur.x2, sCur.z2] : [sCur.x1, sCur.z1];
          if (Math.hypot(pB[0] - pA[0], pB[1] - pA[1]) <= Math.max(sp * 2.5, 18)) {
            allSegs.push({ x1: pA[0], z1: pA[1], x2: pB[0], z2: pB[1], len: Math.hypot(pB[0] - pA[0], pB[1] - pA[1]), isTurn: true });
            totalLenIn += Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);
          }
        }
      }
      prevRowSegs = rowSegs;
    });

    var matTube = new THREE.MeshStandardMaterial({
      color: radiant.system === 'electric' ? 0xf97316 : 0xe11d48,
      emissive: radiant.system === 'electric' ? 0xea580c : 0x9f1239,
      emissiveIntensity: 0.25,
      roughness: 0.35
    });
    var matAlum = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.72, roughness: 0.30 });

    // Render heated runs (plus aluminum heat-transfer plates when Hydronic Under-Subfloor!)
    allSegs.forEach(function(seg) {
      addPipeSegment(gRadiant, [seg.x1, loopY, seg.z1], [seg.x2, loopY, seg.z2], tubeR, matTube);
      if (isHydronicUnder && !seg.isTurn && seg.len > 8) {
        var plateGeo = runAlongZ
          ? new THREE.BoxGeometry(3.8, 0.08, seg.len - 2)
          : new THREE.BoxGeometry(seg.len - 2, 0.08, 3.8);
        var plate = new THREE.Mesh(plateGeo, matAlum);
        plate.position.set((seg.x1 + seg.x2) / 2, -m.subfloorT - 0.12, (seg.z1 + seg.z2) / 2);
        gRadiant.add(plate);
      }
    });

    // Lead-in feeder from nearest loop point up the wall to Thermostat / Manifold
    if (allSegs.length) {
      var nearest = allSegs[0];
      var bestD = 1e9;
      allSegs.forEach(function(sg) {
        var d1 = Math.hypot(sg.x1 - ctrl.x, sg.z1 - ctrl.z);
        if (d1 < bestD) { bestD = d1; nearest = sg; }
      });
      var leadPts = [
        [nearest.x1, loopY, nearest.z1],
        [ctrl.x, loopY, ctrl.z],
        [ctrl.x, ctrl.y, ctrl.z]
      ];
      addPolylinePipe(gRadiant, leadPts, tubeR * 1.15, matTube);
      if (radiant.system === 'hydronic') {
        var retMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.35 });
        addPolylinePipe(gRadiant, [
          [nearest.x2, loopY, nearest.z2],
          [ctrl.x + 2.5, loopY, ctrl.z],
          [ctrl.x + 2.5, ctrl.y, ctrl.z]
        ], tubeR * 1.15, retMat);
      }
    }

    // Wall-Mounted Control Unit: Digital GFCI Thermostat (Electric) or Brass Radiant Manifold (Hydronic)
    var ctrlGrp = new THREE.Group();
    ctrlGrp.position.set(ctrl.x, ctrl.y, ctrl.z);
    ctrlGrp.rotation.y = ctrl.rotY;
    if (radiant.system === 'electric') {
      var tBody = new THREE.Mesh(new THREE.BoxGeometry(3.6, 5.2, 1.0), new THREE.MeshLambertMaterial({ color: 0xf8fafc }));
      var tScr = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 0.2), new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }));
      tScr.position.set(0, 0.8, 0.5);
      ctrlGrp.add(tBody, tScr);
    } else {
      var mBack = new THREE.Mesh(new THREE.BoxGeometry(14, 12, 1.0), new THREE.MeshLambertMaterial({ color: 0x334155 }));
      var mSupply = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 11, 12), new THREE.MeshStandardMaterial({ color: 0xd4a94e, metalness: 0.8, roughness: 0.25 }));
      mSupply.rotation.z = Math.PI / 2; mSupply.position.set(0, 2.8, 1.4);
      var mReturn = mSupply.clone(); mReturn.position.set(0, -2.2, 1.4);
      ctrlGrp.add(mBack, mSupply, mReturn);
    }
    gRadiant.add(ctrlGrp);

    // Engineering Metrics (Net Heated Area, Cable/PEX Linear Ft, Watts / BTU)
    var effectiveSpacing = isHydronicUnder ? Math.max(6, sp) : sp;
    var heatedRunIn = 0;
    allSegs.forEach(function(s) { if (!s.isTurn) heatedRunIn += s.len; });
    var netSqFt = +((heatedRunIn * effectiveSpacing) / 144).toFixed(1);
    var linearFt = Math.round((totalLenIn + 48) / 12);
    var watts = Math.round(netSqFt * 12.5);
    var btuHr = Math.round(netSqFt * 28);
    var loops = Math.max(1, Math.ceil(linearFt / 250));

    lastRadiantCalc = {
      segments: allSegs,
      controlPos: ctrl,
      netSqFt: netSqFt,
      linearFt: linearFt,
      watts: watts,
      btuHr: btuHr,
      loops: loops,
      exclusions: exclusions
    };
  }

  function rebuildAll() {
    root.visible = !!room.isCustomRoom;
    buildPlumbing3D();
    buildRadiant3D();
    renderPlumbingTab();
  }

  function notifyChanged() {
    if (TV.Projects && TV.Projects.scheduleAutoSave) TV.Projects.scheduleAutoSave();
  }

  // ---- 6. Sidebar UI (#tab-plumbing) ----
  function renderPlumbingTab() {
    var host = document.getElementById('tab-plumbing');
    if (!host) return;
    if (!room.isCustomRoom) {
      host.innerHTML = '<div class="section"><div style="font-size:11.5px;color:var(--muted);">Plumbing &amp; Radiant Floor Heat tools are available on Custom / L-Shape / Remodel projects.</div></div>';
      return;
    }

    var clashHtml = lastClashes.length
      ? lastClashes.map(function(c) {
          return '<div class="warn-pill severe" style="margin-bottom:5px;font-size:10.5px;">' + escHtml(c.message) + '</div>';
        }).join('')
      : (plumbing.stubs.length
          ? '<div style="padding:5px 8px;border-radius:6px;background:rgba(34,197,94,0.14);border:1px solid rgba(34,197,94,0.35);font-size:10.5px;color:#86efac;margin-bottom:6px;">✅ Zero floor joist clashes detected!</div>'
          : '');

    var stubRowsHtml = plumbing.stubs.length
      ? plumbing.stubs.map(function(st, idx) {
          var tags = [];
          if (st.hotStubs && st.hotStubs.length) tags.push('🔴 Hot');
          if (st.coldStubs && st.coldStubs.length) tags.push('🔵 Cold');
          if (st.drainSize && st.drainSize !== '0') tags.push('⚫ ' + st.drainSize + '" DWV');
          return (
            '<div class="proj-card" data-stub-idx="' + idx + '" style="margin-bottom:5px;padding:6px;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">' +
                '<strong style="font-size:11px;">' + escHtml(st.label) + '</strong>' +
                '<span style="font-size:9.5px;color:var(--muted);">' + tags.join(' • ') + '</span>' +
              '</div>' +
              '<div class="dim-grid" style="grid-template-columns:1fr 1fr auto;gap:4px;align-items:end;">' +
                '<label style="font-size:9.5px;">Offset X"<input type="number" class="pl-st-ox" value="' + (Number(st.offsetX) || 0) + '" min="-36" max="36" step="0.5" /></label>' +
                '<label style="font-size:9.5px;">Offset Z"<input type="number" class="pl-st-oz" value="' + (Number(st.offsetZ) || 0) + '" min="-36" max="36" step="0.5" /></label>' +
                '<button class="mini-btn danger pl-st-del" style="padding:3px 6px;font-size:10px;" title="Remove stub">×</button>' +
              '</div>' +
            '</div>'
          );
        }).join('')
      : '<div style="font-size:11px;color:var(--muted);padding:3px 0;">Click <strong>Auto-Stub Placed Fixtures</strong> above to generate Hot, Cold, and DWV rough-ins.</div>';

    var customRunsHtml = (plumbing.customRuns && plumbing.customRuns.length)
      ? plumbing.customRuns.map(function(cr, idx) {
          return (
            '<div style="display:flex;justify-content:space-between;align-items:center;font-size:10.5px;padding:4px 6px;border-radius:5px;background:rgba(15,23,42,0.5);border:1px solid var(--panel-border);margin-bottom:4px;" data-cr-idx="' + idx + '">' +
              '<span>' + (cr.system === 'hot' ? '🔴' : cr.system === 'cold' ? '🔵' : '⚫') + ' ' + escHtml(cr.size + '" ' + cr.system.toUpperCase()) + '</span>' +
              '<button class="mini-btn danger pl-cr-del" style="flex:0 0 auto;padding:1px 6px;font-size:10px;">×</button>' +
            '</div>'
          );
        }).join('')
      : '';

    var radStatsHtml = radiant.enabled ? (
      '<div class="cs-stack-readout" style="margin-top:6px;">' +
        '<div>Net Heated Area: <strong>' + lastRadiantCalc.netSqFt + ' sq ft</strong> • Est. Length: <strong>~' + lastRadiantCalc.linearFt + ' LF</strong></div>' +
        (radiant.system === 'electric'
          ? '<div>Load: <strong>' + lastRadiantCalc.watts + ' W</strong> (' + (lastRadiantCalc.watts / radiant.voltage).toFixed(1) + 'A @ ' + radiant.voltage + 'V Dedicated GFCI)</div>'
          : '<div>Output: <strong>~' + lastRadiantCalc.btuHr + ' BTU/hr</strong> • <strong>' + lastRadiantCalc.loops + '</strong> × 1/2" PEX-A loop' + (lastRadiantCalc.loops === 1 ? '' : 's') + '</div>') +
        '<div style="font-size:9.5px;color:#93c5fd;margin-top:2px;">Auto-excluded ' + lastRadiantCalc.exclusions.length + ' fixture footprint' + (lastRadiantCalc.exclusions.length === 1 ? '' : 's') + '</div>' +
      '</div>'
    ) : '';

    host.innerHTML =
      '<div class="section">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
          '<div class="section-title" style="margin:0;">Plumbing Rough-In</div>' +
          '<button class="mini-btn primary" id="pl-xray-btn" style="flex:0 0 auto;padding:3px 8px;font-size:10.5px;">🩻 X-Ray Floor &amp; Walls</button>' +
        '</div>' +
        '<div class="mini-row" style="margin-bottom:6px;">' +
          '<button class="mini-btn primary" id="pl-autostub">🔧 Auto-Stub Placed Fixtures</button>' +
          '<button class="mini-btn danger" id="pl-clear" style="flex:0 0 auto;padding:4px 8px;">Clear</button>' +
        '</div>' +
        clashHtml +
        '<div class="cs-layer-grid" style="margin:4px 0 7px;">' +
          '<label><input type="checkbox" id="pl-show-hot"' + (plumbing.showHot ? ' checked' : '') + ' /> 🔴 Hot Supply</label>' +
          '<label><input type="checkbox" id="pl-show-cold"' + (plumbing.showCold ? ' checked' : '') + ' /> 🔵 Cold Supply</label>' +
          '<label><input type="checkbox" id="pl-show-dwv"' + (plumbing.showDwv ? ' checked' : '') + ' /> ⚫ DWV Drains</label>' +
          '<label><input type="checkbox" id="pl-autoroute"' + (plumbing.autoRouteToStack ? ' checked' : '') + ' /> Auto-Route Stack</label>' +
        '</div>' +
        '<div class="dim-grid" style="grid-template-columns:1fr 1fr;gap:5px;margin-bottom:5px;">' +
          '<label style="font-size:10px;">Supply Material' +
            '<select class="select-input" id="pl-sup-mat" style="margin-top:2px;">' +
              '<option value="pex"' + (plumbing.supplyMaterial === 'pex' ? ' selected' : '') + '>PEX-A / PEX-B</option>' +
              '<option value="copper"' + (plumbing.supplyMaterial === 'copper' ? ' selected' : '') + '>Type L Copper</option>' +
            '</select>' +
          '</label>' +
          '<label style="font-size:10px;">Branch Size' +
            '<select class="select-input" id="pl-sup-size" style="margin-top:2px;">' +
              '<option value="1/2"' + (plumbing.supplySize === '1/2' ? ' selected' : '') + '>1/2" Supply</option>' +
              '<option value="3/4"' + (plumbing.supplySize === '3/4' ? ' selected' : '') + '>3/4" Supply</option>' +
            '</select>' +
          '</label>' +
        '</div>' +
        '<div class="door-cfg-row"><label>DWV Pipe</label>' +
          '<select class="select-input" id="pl-dwv-mat">' +
            Object.keys(DWV_MATS).map(function(k) {
              return '<option value="' + k + '"' + (plumbing.dwvMaterial === k ? ' selected' : '') + '>' + escHtml(DWV_MATS[k].label) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div style="margin-top:6px;padding:6px;border-radius:6px;background:rgba(15,23,42,0.5);border:1px solid var(--panel-border);">' +
          '<div style="font-size:10px;font-weight:700;color:var(--accent);text-transform:uppercase;margin-bottom:4px;">Main Soil &amp; Vent Stack</div>' +
          '<div class="dim-grid" style="grid-template-columns:1fr 1fr;gap:4px;margin-bottom:4px;">' +
            '<label style="font-size:10px;">Wall' +
              '<select class="select-input" id="pl-stack-wall" style="margin-top:2px;">' +
                '<option value="back"' + (plumbing.stack.wall === 'back' ? ' selected' : '') + '>Back Wall (-Z)</option>' +
                '<option value="left"' + (plumbing.stack.wall === 'left' ? ' selected' : '') + '>Left Wall (-X)</option>' +
                '<option value="right"' + (plumbing.stack.wall === 'right' ? ' selected' : '') + '>Right Wall (+X)</option>' +
                '<option value="front"' + (plumbing.stack.wall === 'front' ? ' selected' : '') + '>Front Wall (+Z)</option>' +
                '<option value="custom"' + (plumbing.stack.wall === 'custom' ? ' selected' : '') + '>Interior Chase</option>' +
              '</select>' +
            '</label>' +
            '<label style="font-size:10px;">Stack Size' +
              '<select class="select-input" id="pl-stack-size" style="margin-top:2px;">' +
                '<option value="3"' + (plumbing.stack.size === 3 ? ' selected' : '') + '>3" Main Stack</option>' +
                '<option value="4"' + (plumbing.stack.size === 4 ? ' selected' : '') + '>4" Main Stack</option>' +
              '</select>' +
            '</label>' +
          '</div>' +
          '<div class="dim-grid" style="grid-template-columns:1fr 1fr;gap:4px;">' +
            '<label style="font-size:10px;">Stack X"<input type="number" id="pl-stack-x" value="' + Math.round(plumbing.stack.x) + '" step="4" /></label>' +
            '<label style="font-size:10px;">Stack Z"<input type="number" id="pl-stack-z" value="' + Math.round(plumbing.stack.z) + '" step="4" /></label>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">Fixture Stub-Outs (' + plumbing.stubs.length + ')</div>' +
        '<div id="pl-stubs-list">' + stubRowsHtml + '</div>' +
        '<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--panel-border);">' +
          '<div style="font-size:10px;color:var(--muted);margin-bottom:4px;">Add Custom Pipe Branch</div>' +
          '<div style="display:flex;gap:4px;">' +
            '<select class="select-input" id="pl-cr-sys" style="flex:1;padding:3px 4px;font-size:10.5px;">' +
              '<option value="hot">Hot (1/2")</option>' +
              '<option value="cold">Cold (1/2")</option>' +
              '<option value="dwv">DWV (2")</option>' +
            '</select>' +
            '<button class="mini-btn" id="pl-cr-add" style="flex:0 0 auto;padding:3px 8px;font-size:10.5px;">+ Add Run</button>' +
          '</div>' +
          (customRunsHtml ? '<div id="pl-cr-list" style="margin-top:5px;">' + customRunsHtml + '</div>' : '') +
        '</div>' +
      '</div>' +

      '<div class="section">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
          '<div class="section-title" style="margin:0;">Radiant Floor Heating</div>' +
          '<label style="display:flex;align-items:center;gap:5px;font-size:11px;font-weight:700;cursor:pointer;">' +
            '<input type="checkbox" id="rd-enable"' + (radiant.enabled ? ' checked' : '') + ' /> Enable' +
          '</label>' +
        '</div>' +
        '<div class="floor-mode-row" style="margin-bottom:6px;">' +
          '<button id="rd-sys-elec"' + (radiant.system === 'electric' ? ' class="active"' : '') + '>⚡ Electric Mat</button>' +
          '<button id="rd-sys-hydro"' + (radiant.system === 'hydronic' ? ' class="active"' : '') + '>💧 Hydronic PEX</button>' +
        '</div>' +
        (radiant.system === 'hydronic'
          ? '<div class="door-cfg-row"><label>PEX Mount</label>' +
              '<select class="select-input" id="rd-hydro-place">' +
                '<option value="under-subfloor"' + (radiant.hydronicPlacement === 'under-subfloor' ? ' selected' : '') + '>Under-Subfloor (Between Joists + Alum. Plates)</option>' +
                '<option value="over-subfloor"' + (radiant.hydronicPlacement === 'over-subfloor' ? ' selected' : '') + '>Over-Subfloor (Thin-Set / Sleeper)</option>' +
              '</select>' +
            '</div>'
          : '<div class="door-cfg-row"><label>GFCI Circuit</label>' +
              '<select class="select-input" id="rd-volt">' +
                '<option value="120"' + (radiant.voltage === 120 ? ' selected' : '') + '>120V Dedicated GFCI</option>' +
                '<option value="240"' + (radiant.voltage === 240 ? ' selected' : '') + '>240V Dedicated GFCI</option>' +
              '</select>' +
            '</div>') +
        '<div class="dim-grid" style="grid-template-columns:1fr 1fr;gap:5px;margin-bottom:5px;">' +
          '<label style="font-size:10px;">Loop Spacing' +
            '<select class="select-input" id="rd-spacing" style="margin-top:2px;">' +
              '<option value="3"' + (radiant.spacing === 3 ? ' selected' : '') + '>3" OC (High)</option>' +
              '<option value="4"' + (radiant.spacing === 4 ? ' selected' : '') + '>4" OC (Standard)</option>' +
              '<option value="6"' + (radiant.spacing === 6 ? ' selected' : '') + '>6" OC (Comfort)</option>' +
              '<option value="8"' + (radiant.spacing === 8 ? ' selected' : '') + '>8" OC (Wide)</option>' +
            '</select>' +
          '</label>' +
          '<label style="font-size:10px;">Wall Setback' +
            '<select class="select-input" id="rd-setback" style="margin-top:2px;">' +
              '<option value="3"' + (radiant.setback === 3 ? ' selected' : '') + '>3" Perimeter</option>' +
              '<option value="4"' + (radiant.setback === 4 ? ' selected' : '') + '>4" Perimeter</option>' +
              '<option value="5"' + (radiant.setback === 5 ? ' selected' : '') + '>5" Perimeter</option>' +
              '<option value="6"' + (radiant.setback === 6 ? ' selected' : '') + '>6" Perimeter</option>' +
            '</select>' +
          '</label>' +
        '</div>' +
        '<div class="door-cfg-row"><label>' + (radiant.system === 'electric' ? 'Thermostat Wall' : 'Manifold Wall') + '</label>' +
          '<select class="select-input" id="rd-ctrl-wall">' +
            '<option value="back"' + (radiant.controlWall === 'back' ? ' selected' : '') + '>Back Wall (-Z)</option>' +
            '<option value="left"' + (radiant.controlWall === 'left' ? ' selected' : '') + '>Left Wall (-X)</option>' +
            '<option value="right"' + (radiant.controlWall === 'right' ? ' selected' : '') + '>Right Wall (+X)</option>' +
            '<option value="front"' + (radiant.controlWall === 'front' ? ' selected' : '') + '>Front Wall (+Z)</option>' +
          '</select>' +
        '</div>' +
        '<label class="toggle-row" style="font-size:10.5px;padding:3px 0;"><input type="checkbox" id="rd-inc-shower"' + (radiant.includeShowerFloor ? ' checked' : '') + ' /> Include heated walk-in shower floor</label>' +
        radStatsHtml +
      '</div>';

    // Bind Plumbing controls
    document.getElementById('pl-xray-btn').onclick = function() {
      if (!TV.ConstructionStack || !TV.getRoomSpec || !TV.applyConstructionLayers) return;
      var s = TV.getRoomSpec(); if (!s) return;
      var cur = TV.ConstructionStack.normalizeStack(s.constructionStack);
      var nextStage = cur.stage === 'xray' ? 'finished' : 'xray';
      s.constructionStack = TV.ConstructionStack.applyStagePreset(cur, nextStage);
      TV.applyConstructionLayers(s.constructionStack);
      if (TV.RoomEditor && TV.RoomEditor.render) TV.RoomEditor.render();
      if (TV.Projects && TV.Projects.scheduleAutoSave) TV.Projects.scheduleAutoSave();
      if (TV.showToast) TV.showToast(nextStage === 'xray' ? 'X-Ray enabled — inspect pipes, joists & radiant loops' : 'Returned to Finished view');
    };
    document.getElementById('pl-autostub').onclick = function() { autoStubPlacedFixtures(false); };
    document.getElementById('pl-clear').onclick = function() {
      plumbing.stubs = [];
      plumbing.customRuns = [];
      rebuildAll();
      notifyChanged();
      if (TV.showToast) TV.showToast('Cleared plumbing stubs & runs');
    };
    document.getElementById('pl-show-hot').onchange = function() { plumbing.showHot = this.checked; gHot.visible = this.checked; notifyChanged(); };
    document.getElementById('pl-show-cold').onchange = function() { plumbing.showCold = this.checked; gCold.visible = this.checked; notifyChanged(); };
    document.getElementById('pl-show-dwv').onchange = function() { plumbing.showDwv = this.checked; gDwv.visible = this.checked; notifyChanged(); };
    document.getElementById('pl-autoroute').onchange = function() { plumbing.autoRouteToStack = this.checked; rebuildAll(); notifyChanged(); };
    document.getElementById('pl-sup-mat').onchange = function() { plumbing.supplyMaterial = this.value; rebuildAll(); notifyChanged(); };
    document.getElementById('pl-sup-size').onchange = function() { plumbing.supplySize = this.value; rebuildAll(); notifyChanged(); };
    document.getElementById('pl-dwv-mat').onchange = function() { plumbing.dwvMaterial = this.value; rebuildAll(); notifyChanged(); };
    document.getElementById('pl-stack-wall').onchange = function() { plumbing.stack.wall = this.value; clampStackToRoom(); rebuildAll(); notifyChanged(); };
    document.getElementById('pl-stack-size').onchange = function() { plumbing.stack.size = Number(this.value) || 3; rebuildAll(); notifyChanged(); };
    document.getElementById('pl-stack-x').onchange = function() { plumbing.stack.x = Number(this.value) || 0; rebuildAll(); notifyChanged(); };
    document.getElementById('pl-stack-z').onchange = function() { plumbing.stack.z = Number(this.value) || 0; rebuildAll(); notifyChanged(); };

    var stList = document.getElementById('pl-stubs-list');
    if (stList) {
      stList.onchange = function(e) {
        var card = e.target.closest('[data-stub-idx]');
        if (!card) return;
        var idx = Number(card.getAttribute('data-stub-idx'));
        var st = plumbing.stubs[idx];
        if (!st) return;
        st.offsetX = Number(card.querySelector('.pl-st-ox').value) || 0;
        st.offsetZ = Number(card.querySelector('.pl-st-oz').value) || 0;
        syncExistingStubsWithMovedFixtures();
        rebuildAll();
        notifyChanged();
      };
      stList.onclick = function(e) {
        var del = e.target.closest('.pl-st-del');
        if (!del) return;
        var idx = Number(del.closest('[data-stub-idx]').getAttribute('data-stub-idx'));
        plumbing.stubs.splice(idx, 1);
        rebuildAll();
        notifyChanged();
      };
    }

    document.getElementById('pl-cr-add').onclick = function() {
      var sys = document.getElementById('pl-cr-sys').value;
      var sz = sys === 'dwv' ? '2' : plumbing.supplySize;
      var info = getStackInfo();
      var y = -info.metrics.subfloorT - (sys === 'dwv' ? 4.5 : 2.5);
      plumbing.customRuns.push({
        id: 'cr-' + Date.now(),
        system: sys,
        size: sz,
        a: [plumbing.stack.x, y, plumbing.stack.z],
        b: [0, y, 0]
      });
      rebuildAll();
      notifyChanged();
    };
    var crList = document.getElementById('pl-cr-list');
    if (crList) {
      crList.onclick = function(e) {
        var del = e.target.closest('.pl-cr-del');
        if (!del) return;
        var idx = Number(del.closest('[data-cr-idx]').getAttribute('data-cr-idx'));
        plumbing.customRuns.splice(idx, 1);
        rebuildAll();
        notifyChanged();
      };
    }

    // Bind Radiant Floor Heating controls
    document.getElementById('rd-enable').onchange = function() { radiant.enabled = this.checked; rebuildAll(); notifyChanged(); };
    document.getElementById('rd-sys-elec').onclick = function() { radiant.system = 'electric'; radiant.enabled = true; rebuildAll(); notifyChanged(); };
    document.getElementById('rd-sys-hydro').onclick = function() { radiant.system = 'hydronic'; radiant.enabled = true; rebuildAll(); notifyChanged(); };
    var hpEl = document.getElementById('rd-hydro-place');
    if (hpEl) hpEl.onchange = function() { radiant.hydronicPlacement = this.value; rebuildAll(); notifyChanged(); };
    var vEl = document.getElementById('rd-volt');
    if (vEl) vEl.onchange = function() { radiant.voltage = Number(this.value) || 120; rebuildAll(); notifyChanged(); };
    document.getElementById('rd-spacing').onchange = function() { radiant.spacing = Number(this.value) || 4; rebuildAll(); notifyChanged(); };
    document.getElementById('rd-setback').onchange = function() { radiant.setback = Number(this.value) || 4; rebuildAll(); notifyChanged(); };
    document.getElementById('rd-ctrl-wall').onchange = function() { radiant.controlWall = this.value; rebuildAll(); notifyChanged(); };
    document.getElementById('rd-inc-shower').onchange = function() { radiant.includeShowerFloor = this.checked; rebuildAll(); notifyChanged(); };
  }

  // ---- 7. Export / Load State (KV Persistence) & Blueprint Data ----
  function exportState() {
    return {
      plumbing: JSON.parse(JSON.stringify(plumbing)),
      radiantHeat: JSON.parse(JSON.stringify(radiant))
    };
  }

  function loadState(pState, rState) {
    plumbing = Object.assign(defaultPlumbing(), (pState && typeof pState === 'object') ? JSON.parse(JSON.stringify(pState)) : {});
    if (!plumbing.stack || typeof plumbing.stack !== 'object') plumbing.stack = defaultPlumbing().stack;
    if (!Array.isArray(plumbing.stubs)) plumbing.stubs = [];
    if (!Array.isArray(plumbing.customRuns)) plumbing.customRuns = [];

    radiant = Object.assign(defaultRadiant(), (rState && typeof rState === 'object') ? JSON.parse(JSON.stringify(rState)) : {});
    syncExistingStubsWithMovedFixtures();
    rebuildAll();
  }

  function getBlueprintData() {
    var supShort = (SUPPLY_MATS[plumbing.supplyMaterial] && SUPPLY_MATS[plumbing.supplyMaterial].short) || 'PEX';
    var dwvShort = (DWV_MATS[plumbing.dwvMaterial] && DWV_MATS[plumbing.dwvMaterial].short) || 'PVC DWV';
    var specParts = [];
    if (plumbing.stubs.length || plumbing.customRuns.length) {
      specParts.push('PLUMBING: ' + supShort + ' + ' + dwvShort);
    }
    if (radiant.enabled) {
      specParts.push('RADIANT: ' + (radiant.system === 'electric' ? 'ELECTRIC' : 'HYDRONIC PEX') + ' ' + lastRadiantCalc.netSqFt + ' SQ FT / ~' + lastRadiantCalc.linearFt + ' LF');
    }
    return {
      plumbing: plumbing,
      radiant: radiant,
      paths: lastPlumbPaths,
      clashes: lastClashes,
      radiantCalc: lastRadiantCalc,
      specNote: specParts.join(' | ')
    };
  }

  // Live hooks: re-evaluate clashes & radiant exclusions whenever fixtures move OR room/joists change!
  if (TV.Planner && TV.Planner.onChange) {
    TV.Planner.onChange(function() {
      if (!room.isCustomRoom) return;
      if (plumbing.stubs.length || radiant.enabled) {
        syncExistingStubsWithMovedFixtures();
        rebuildAll();
      }
    });
  }
  if (TV.onRoomChange) {
    TV.onRoomChange(function() {
      if (!room.isCustomRoom) {
        root.visible = false;
        renderPlumbingTab();
      } else {
        syncExistingStubsWithMovedFixtures();
        rebuildAll();
      }
    });
  }

  renderPlumbingTab();

  TV.Plumbing = {
    autoStubPlacedFixtures: autoStubPlacedFixtures,
    evaluateJoistClashes: evaluateJoistClashes,
    getClashes: function() { return lastClashes.slice(); },
    getRadiantMetrics: function() { return Object.assign({}, lastRadiantCalc); },
    getBlueprintData: getBlueprintData,
    exportState: exportState,
    loadState: loadState,
    rebuildAll: rebuildAll,
    render: renderPlumbingTab
  };
})();
