(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.Catalog) return;
  var THREE = TV.THREE;
  var Catalog = TV.Catalog;
  var room = TV.room;

  var LAYOUTS_KEY = 'timms_vision_layouts_v1';
  var PREFS_KEY = 'timms_vision_planner_prefs_v1';

  // ---- State ----
  var items = [];            // Array of placed item records
  var meshMap = {};          // id -> { wrapper: Group, inner: Group }
  var selectedId = null;
  var selectionHelper = null;
  var undoStack = [];
  var redoStack = [];
  var nextUid = 1;

  var activeCat = 'all';
  var searchTerm = '';
  var aspectLocked = true;

  var prefs = {
    snapWall: true,
    snapGrid: false,
    angleSnap: 15,         // 0, 15, 45
    showDoorSwings: true,
    showSillWarnings: true,
    frenchSwing: 'inswing',    // 'inswing' (default into house) | 'outswing-left' | 'outswing-both'
    masoniteSwing: 'inswing'   // 'inswing' (default onto porch) | 'outswing'
  };

  try {
    var savedPrefs = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (savedPrefs && typeof savedPrefs === 'object') {
      Object.assign(prefs, savedPrefs);
    }
  } catch (e) {}

  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {}
  }

  function cloneItemsState() {
    return JSON.parse(JSON.stringify(items));
  }

  function pushUndo() {
    undoStack.push(cloneItemsState());
    if (undoStack.length > 40) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    var u1 = document.getElementById('btn-undo');
    var r1 = document.getElementById('btn-redo');
    var u2 = document.getElementById('insp-undo');
    var r2 = document.getElementById('insp-redo');
    if (u1) u1.disabled = undoStack.length === 0;
    if (r1) r1.disabled = redoStack.length === 0;
    if (u2) u2.disabled = undoStack.length === 0;
    if (r2) r2.disabled = redoStack.length === 0;
  }

  function getItemById(id) {
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) return items[i];
    }
    return null;
  }

  function getDefForItem(item) {
    if (item.customDef) return item.customDef;
    return Catalog.getDef(item.catalogId);
  }

  // ---- Geometry / Rotation / Clearance Math ----
  function getRotatedHalfExtents(w, d, rotDeg) {
    var rad = (rotDeg || 0) * Math.PI / 180;
    var c = Math.abs(Math.cos(rad));
    var s = Math.abs(Math.sin(rad));
    return {
      hx: (w * c + d * s) / 2,
      hz: (w * s + d * c) / 2
    };
  }

  function getItemAABB(item) {
    var ext = getRotatedHalfExtents(item.w, item.d, item.rotY);
    var baseY = item.mount === 'wall' ? (item.wallY || 54) :
                item.mount === 'ceiling' ? (room.WALL_TOP_Y - item.h) :
                room.floorY(item.x);
    return {
      xMin: item.x - ext.hx,
      xMax: item.x + ext.hx,
      zMin: item.z - ext.hz,
      zMax: item.z + ext.hz,
      yMin: baseY,
      yMax: baseY + item.h
    };
  }

  function rectOverlap(a, b) {
    return a.xMin < b.xMax && a.xMax > b.xMin && a.zMin < b.zMax && a.zMax > b.zMin;
  }

  function circleIntersectsRect(cx, cz, r, rect) {
    var closestX = Math.max(rect.xMin, Math.min(cx, rect.xMax));
    var closestZ = Math.max(rect.zMin, Math.min(cz, rect.zMax));
    var dx = cx - closestX;
    var dz = cz - closestZ;
    return (dx * dx + dz * dz) < (r * r - 0.5);
  }

  function getActiveDoorZones() {
    var b = room.getBounds();
    var zones = [];
    var f = room.doors.french;
    if (prefs.frenchSwing === 'inswing') {
      // Swings into house: porch side only needs a subtle walk-through zone (24" deep in front of active left leaf)
      zones.push({
        id: 'french-walk',
        label: 'French door entry path',
        kind: 'walk',
        rect: { xMin: f.xLeft + 2, xMax: f.xLeft + f.leafW + 6, zMin: b.zHouse, zMax: b.zHouse + 26 }
      });
    } else if (prefs.frenchSwing === 'outswing-left') {
      zones.push({
        id: 'french-left',
        label: 'French door swing (left leaf)',
        kind: 'arc',
        cx: f.xLeft + 1, cz: b.zHouse, r: f.leafW - 1,
        rect: { xMin: f.xLeft, xMax: f.xLeft + f.leafW, zMin: b.zHouse, zMax: b.zHouse + f.leafW }
      });
    } else {
      zones.push({
        id: 'french-left',
        label: 'French door swing (left leaf)',
        kind: 'arc',
        cx: f.xLeft + 1, cz: b.zHouse, r: f.leafW - 1,
        rect: { xMin: f.xLeft, xMax: f.xLeft + f.leafW, zMin: b.zHouse, zMax: b.zHouse + f.leafW }
      });
      zones.push({
        id: 'french-right',
        label: 'French door swing (right leaf)',
        kind: 'arc',
        cx: f.xRight - 1, cz: b.zHouse, r: f.leafW - 1,
        rect: { xMin: f.xRight - f.leafW, xMax: f.xRight, zMin: b.zHouse, zMax: b.zHouse + f.leafW }
      });
    }

    var m = room.doors.masonite;
    if (prefs.masoniteSwing === 'inswing') {
      // Right-hand inswing onto porch (hinged on -Z side of door opening, swings inward -X)
      zones.push({
        id: 'masonite-in',
        label: 'Masonite exterior door swing',
        kind: 'arc',
        cx: b.xRight, cz: m.zMin + 1, r: m.leafW,
        rect: { xMin: b.xRight - m.leafW, xMax: b.xRight, zMin: m.zMin, zMax: m.zMin + m.leafW }
      });
    } else {
      zones.push({
        id: 'masonite-walk',
        label: 'Masonite exterior door entry path',
        kind: 'walk',
        rect: { xMin: b.xRight - 28, xMax: b.xRight, zMin: m.zMin + 1, zMax: m.zMax - 1 }
      });
    }
    return zones;
  }

  function evaluateItemWarnings(item, zones) {
    var warnings = [];
    if (room.isCustomRoom) return warnings;
    if (item.isRug || item.mount === 'ceiling') return warnings;
    var box = getItemAABB(item);
    var b = room.getBounds();

    // 1. Door-swing / walk-through conflicts
    if (prefs.showDoorSwings && item.mount !== 'wall') {
      for (var i = 0; i < zones.length; i++) {
        var z = zones[i];
        var hit = z.kind === 'arc'
          ? (rectOverlap(box, z.rect) && circleIntersectsRect(z.cx, z.cz, z.r, box))
          : rectOverlap(box, z.rect);
        if (hit) {
          warnings.push({
            type: 'door',
            severe: z.kind === 'arc',
            zoneId: z.id,
            text: (z.kind === 'arc' ? 'Blocks ' : 'In ') + z.label
          });
        }
      }
    }

    // 2. Window-sill height conflicts
    if (prefs.showSillWarnings && item.mount !== 'wall') {
      var topY = box.yMax;
      var tol = 6.0;
      // Main Wall (+Z): sill top = 36.5"
      if (Math.abs(box.zMax - b.zFront) < tol && topY > room.sills.main + 0.25) {
        warnings.push({
          type: 'sill', severe: false,
          text: 'Above Main Wall window sill (' + room.sills.main + '" — item top ' + topY.toFixed(1) + '")'
        });
      }
      // Smaller Wall (-X): sill top = 36.25"
      if (Math.abs(box.xMin - b.xLeft) < tol && topY > room.sills.smaller + 0.25) {
        warnings.push({
          type: 'sill', severe: false,
          text: 'Above Smaller Wall window sill (' + room.sills.smaller + '" — item top ' + topY.toFixed(1) + '")'
        });
      }
      // Door Wall (+X): left/right window bays only (exclude solid 24-3/4" jut-out & door opening)
      var lb = room.landmarks.doorLeftBay;
      var rb = room.landmarks.doorRightBay;
      var overlapsDoorWin = (box.zMax > lb.zMin + 1 && box.zMin < lb.zMax - 1) ||
                            (box.zMax > rb.zMin + 1 && box.zMin < rb.zMax - 1);
      if (Math.abs(box.xMax - b.xRight) < tol && overlapsDoorWin && topY > room.sills.door + 0.25) {
        warnings.push({
          type: 'sill', severe: false,
          text: 'Above Door Wall window sill (' + room.sills.door + '" — item top ' + topY.toFixed(1) + '")'
        });
      }
    }

    return warnings;
  }

  // ---- Build Door Swing Overlay (groups.doorSwings) ----
  function makeSectorShape(r, startAng, endAng) {
    var s = new THREE.Shape();
    s.moveTo(0, 0);
    s.absarc(0, 0, r, startAng, endAng, false);
    s.lineTo(0, 0);
    return new THREE.ShapeGeometry(s, 28);
  }

  function makeArcLine(r, startAng, endAng, color) {
    var pts = [];
    var segs = 28;
    for (var i = 0; i <= segs; i++) {
      var a = startAng + (endAng - startAng) * (i / segs);
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
    }
    pts.push(new THREE.Vector3(0, 0, 0));
    pts.push(pts[0].clone());
    var geo = new THREE.BufferGeometry().setFromPoints(pts);
    return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: color }));
  }

  function rebuildDoorSwings() {
    var grp = TV.groups.doorSwings;
    while (grp.children.length > 0) {
      var child = grp.children.pop();
      Catalog.disposeGroup(child);
    }
    if (!prefs.showDoorSwings || room.isCustomRoom) return;

    var zones = getActiveDoorZones();
    var blockedMap = {};
    items.forEach(function(it) {
      evaluateItemWarnings(it, zones).forEach(function(w) {
        if (w.zoneId) blockedMap[w.zoneId] = true;
      });
    });

    var b = room.getBounds();
    var f = room.doors.french;
    var m = room.doors.masonite;

    function addFloorSector(cx, cz, r, startA, endA, colorHex, opacity, isDashed) {
      var mat = new THREE.MeshBasicMaterial({
        color: colorHex, transparent: true, opacity: opacity, side: THREE.DoubleSide, depthWrite: false
      });
      var mesh = new THREE.Mesh(makeSectorShape(r, startA, endA), mat);
      // Orient shape onto floor plane (rotateX(-PI/2) maps local +Y -> world -Z)
      mesh.rotation.x = -Math.PI / 2;
      var line = makeArcLine(r, startA, endA, colorHex);
      line.rotation.x = -Math.PI / 2;
      var holder = new THREE.Group();
      holder.add(mesh);
      holder.add(line);
      holder.rotation.z = room.slopeAngle;
      holder.position.set(cx, room.floorY(cx) + 0.55, cz);
      if (isDashed) {
        mesh.material.opacity = opacity * 0.7;
      }
      grp.add(holder);
    }

    function addFloorRect(xMin, xMax, zMin, zMax, colorHex, opacity) {
      var w = xMax - xMin, d = zMax - zMin;
      var cx = (xMin + xMax) / 2, cz = (zMin + zMax) / 2;
      var mat = new THREE.MeshBasicMaterial({
        color: colorHex, transparent: true, opacity: opacity, side: THREE.DoubleSide, depthWrite: false
      });
      var planeGeo = new THREE.PlaneGeometry(w, d);
      var mesh = new THREE.Mesh(planeGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      var edges = new THREE.EdgesGeometry(planeGeo);
      var line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: colorHex }));
      line.rotation.x = -Math.PI / 2;
      var holder = new THREE.Group();
      holder.add(mesh);
      holder.add(line);
      holder.rotation.z = room.slopeAngle;
      holder.position.set(cx, room.floorY(cx) + 0.52, cz);
      grp.add(holder);
    }

    // French Doors (-Z)
    if (prefs.frenchSwing === 'inswing') {
      // House-side subtle swing arc behind wall + porch-side walk-through strip
      addFloorSector(f.xLeft + 1, room.HALF_D * -1 - 2.5, f.leafW - 1, 0, Math.PI / 2, 0x38bdf8, 0.18, true);
      var fWalkHit = !!blockedMap['french-walk'];
      addFloorRect(f.xLeft + 2, f.xLeft + f.leafW + 6, b.zHouse, b.zHouse + 26, fWalkHit ? 0xf59e0b : 0x38bdf8, fWalkHit ? 0.28 : 0.10);
    } else {
      // Outswing onto porch
      var lHit = !!blockedMap['french-left'];
      addFloorSector(f.xLeft + 1, b.zHouse, f.leafW - 1, -Math.PI / 2, 0, lHit ? 0xef4444 : 0x38bdf8, lHit ? 0.34 : 0.20);
      if (prefs.frenchSwing === 'outswing-both') {
        var rHit = !!blockedMap['french-right'];
        addFloorSector(f.xRight - 1, b.zHouse, f.leafW - 1, Math.PI, Math.PI * 1.5, rHit ? 0xef4444 : 0x38bdf8, rHit ? 0.34 : 0.20);
      }
    }

    // Masonite Door (+X)
    if (prefs.masoniteSwing === 'inswing') {
      // Right-hand inswing onto porch (hinged on -Z side, sweeps -X and +Z -> shape angles PI to 3*PI/2)
      var mHit = !!blockedMap['masonite-in'];
      addFloorSector(b.xRight, m.zMin + 1, m.leafW, Math.PI, Math.PI * 1.5, mHit ? 0xef4444 : 0x22c55e, mHit ? 0.34 : 0.20);
    } else {
      // Outswing outside porch
      addFloorSector(room.HALF_W + 2.5, m.zMin + 1, m.leafW, -Math.PI / 2, 0, 0x22c55e, 0.18, true);
      var mWalkHit = !!blockedMap['masonite-walk'];
      addFloorRect(b.xRight - 28, b.xRight, m.zMin + 1, m.zMax - 1, mWalkHit ? 0xf59e0b : 0x22c55e, mWalkHit ? 0.28 : 0.10);
    }
  }

  // ---- Build / Sync Placed 3D Item Meshes ----
  function syncItemTransform(item) {
    var rec = meshMap[item.id];
    if (!rec) return;
    var w = rec.wrapper;
    var y = 0;
    if (item.mount === 'wall') {
      y = Number(item.wallY) || 54;
      w.rotation.set(0, (item.rotY || 0) * Math.PI / 180, 0);
    } else if (item.mount === 'ceiling') {
      y = room.WALL_TOP_Y - item.h;
      w.rotation.set(0, (item.rotY || 0) * Math.PI / 180, 0);
    } else {
      y = room.floorY(item.x, item.z);
      if (item.isRug) {
        w.rotation.set(0, (item.rotY || 0) * Math.PI / 180, 0);
        // Wrap rug tilt in world Z using quaternion so rotated rugs still match deck slope
        var qSlope = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), room.slopeAngle);
        var qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (item.rotY || 0) * Math.PI / 180);
        w.quaternion.multiplyQuaternions(qSlope, qYaw);
      } else {
        w.rotation.set(0, (item.rotY || 0) * Math.PI / 180, 0);
      }
    }
    w.position.set(item.x, y, item.z);
  }

  var contactShadowTex = null;
  function getContactShadowTex() {
    if (contactShadowTex) return contactShadowTex;
    var c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
    g.addColorStop(0.0, 'rgba(10,15,28,0.44)');
    g.addColorStop(0.62, 'rgba(10,15,28,0.22)');
    g.addColorStop(1.0, 'rgba(10,15,28,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    contactShadowTex = new THREE.CanvasTexture(c);
    return contactShadowTex;
  }

  function rebuildItemMesh(item) {
    var existing = meshMap[item.id];
    if (existing) {
      TV.groups.furniture.remove(existing.wrapper);
      Catalog.disposeGroup(existing.wrapper);
      delete meshMap[item.id];
    }
    var def = getDefForItem(item);
    if (!def) return;
    var inner = Catalog.buildMesh(def, item.w, item.d, item.h, item.colors, item.finishes, item);
    inner.traverse(function(obj) {
      if (obj.isMesh) {
        obj.userData.furnId = item.id;
        obj.userData.isRug = !!item.isRug;
        if (!item.isRug) obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    var wrapper = new THREE.Group();
    wrapper.userData.furnId = item.id;
    wrapper.add(inner);

    // Subtle grounded contact shadow beneath floor-mounted non-rug items (vanities, tubs, toilets, sofas, islands)
    if (item.mount === 'floor' && !item.isRug) {
      var csGeo = new THREE.PlaneGeometry((Number(item.w) || 24) * 1.15, (Number(item.d) || 24) * 1.15);
      var csMat = new THREE.MeshBasicMaterial({
        map: getContactShadowTex(),
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1
      });
      var csMesh = new THREE.Mesh(csGeo, csMat);
      csMesh.rotation.x = -Math.PI / 2;
      csMesh.position.y = 0.06;
      csMesh.userData.isContactShadow = true;
      wrapper.add(csMesh);
    }

    TV.groups.furniture.add(wrapper);
    meshMap[item.id] = { wrapper: wrapper, inner: inner };
    syncItemTransform(item);
  }

  function syncAllTransforms() {
    items.forEach(syncItemTransform);
    updateSelectionHelper();
    rebuildDoorSwings();
    if (selectedId) renderInspector();
  }

  function rebuildAllMeshes() {
    // Clear existing
    for (var id in meshMap) {
      if (meshMap.hasOwnProperty(id)) {
        TV.groups.furniture.remove(meshMap[id].wrapper);
        Catalog.disposeGroup(meshMap[id].wrapper);
      }
    }
    meshMap = {};
    items.forEach(rebuildItemMesh);
    updateSelectionHelper();
    rebuildDoorSwings();
    renderInspector();
    updateHistoryButtons();
  }

  function updateSelectionHelper() {
    if (selectionHelper) {
      TV.scene.remove(selectionHelper);
      if (selectionHelper.geometry) selectionHelper.geometry.dispose();
      if (selectionHelper.material) selectionHelper.material.dispose();
      selectionHelper = null;
    }
    if (!selectedId || !meshMap[selectedId]) return;
    var item = getItemById(selectedId);
    if (!item) return;
    var warnings = evaluateItemWarnings(item, getActiveDoorZones());
    var hasSevere = warnings.some(function(w) { return w.severe; });
    var col = hasSevere ? 0xef4444 : (warnings.length > 0 ? 0xf59e0b : 0x38bdf8);
    selectionHelper = new THREE.BoxHelper(meshMap[selectedId].inner, col);
    TV.scene.add(selectionHelper);
  }

  // ---- Snapping & Clamping ----
  function snapValue(v, step) {
    return step > 0 ? Math.round(v / step) * step : v;
  }

  function clampAndSnapItem(item, tx, tz) {
    var b = room.getBounds();
    var ext = getRotatedHalfExtents(item.w, item.d, item.rotY);
    var cut = room.getCutoutRect ? room.getCutoutRect() : null;
    var parts = room.getPartitions ? room.getPartitions() : [];

    // Multi-Room Aware Clamping & Cross-Room Dragging (host room switches seamlessly across shared doorways)
    var MR = TV.MultiRoom;
    var curSpec = (room.isCustomRoom && TV.getRoomSpec) ? TV.getRoomSpec() : null;
    if (MR && curSpec && MR.isMultiRoom(curSpec)) {
      var allRooms = MR.normalizeRooms(curSpec);
      var host = MR.findRoomAt(allRooms, tx, tz) || allRooms[0];
      item.roomId = host.id;
      b = {
        xLeft: host.x - host.w / 2 + 0.6,
        xRight: host.x + host.w / 2 - 0.6,
        zHouse: host.z - host.d / 2 + 0.6,
        zFront: host.z + host.d / 2 - 0.6
      };
      cut = MR.getRoomCutoutRect(host);
    }

    if (item.mount === 'wall') {
      // Snap strictly to nearest interior wall plane (outer walls, L-notch walls, and interior partition faces)
      var hw = item.w / 2, hd = item.d / 2;
      var candidates = [
        { axis: 'x', pos: b.zHouse, minA: b.xLeft, maxA: b.xRight, dir: 1, rotY: 0 },
        { axis: 'x', pos: b.zFront, minA: b.xLeft, maxA: b.xRight, dir: -1, rotY: 180 },
        { axis: 'z', pos: b.xLeft,  minA: b.zHouse, maxA: b.zFront, dir: 1, rotY: 90 },
        { axis: 'z', pos: b.xRight, minA: b.zHouse, maxA: b.zFront, dir: -1, rotY: -90 }
      ];
      if (cut) {
        // Add inner L-notch faces as mountable walls
        if (cut.corner === 'back-right') {
          candidates.push({ axis: 'z', pos: cut.xMin, minA: cut.zMin, maxA: cut.zMax, dir: -1, rotY: -90 });
          candidates.push({ axis: 'x', pos: cut.zMax, minA: cut.xMin, maxA: cut.xMax, dir: 1, rotY: 0 });
        } else if (cut.corner === 'back-left') {
          candidates.push({ axis: 'z', pos: cut.xMax, minA: cut.zMin, maxA: cut.zMax, dir: 1, rotY: 90 });
          candidates.push({ axis: 'x', pos: cut.zMax, minA: cut.xMin, maxA: cut.xMax, dir: 1, rotY: 0 });
        } else if (cut.corner === 'front-right') {
          candidates.push({ axis: 'z', pos: cut.xMin, minA: cut.zMin, maxA: cut.zMax, dir: -1, rotY: -90 });
          candidates.push({ axis: 'x', pos: cut.zMin, minA: cut.xMin, maxA: cut.xMax, dir: -1, rotY: 180 });
        } else {
          candidates.push({ axis: 'z', pos: cut.xMax, minA: cut.zMin, maxA: cut.zMax, dir: 1, rotY: 90 });
          candidates.push({ axis: 'x', pos: cut.zMin, minA: cut.xMin, maxA: cut.xMax, dir: -1, rotY: 180 });
        }
      }
      parts.forEach(function(pt) {
        if (pt.axis === 'x') {
          candidates.push({ axis: 'x', pos: pt.pos + pt.halfT, minA: pt.start, maxA: pt.end, dir: 1, rotY: 0 });
          candidates.push({ axis: 'x', pos: pt.pos - pt.halfT, minA: pt.start, maxA: pt.end, dir: -1, rotY: 180 });
        } else {
          candidates.push({ axis: 'z', pos: pt.pos + pt.halfT, minA: pt.start, maxA: pt.end, dir: 1, rotY: 90 });
          candidates.push({ axis: 'z', pos: pt.pos - pt.halfT, minA: pt.start, maxA: pt.end, dir: -1, rotY: -90 });
        }
      });

      var best = candidates[0], bestDist = Infinity;
      for (var ci = 0; ci < candidates.length; ci++) {
        var c = candidates[ci];
        var along = c.axis === 'x' ? tx : tz;
        var perp = c.axis === 'x' ? tz : tx;
        var clampedAlong = Math.max(c.minA, Math.min(c.maxA, along));
        var dPerp = Math.abs(perp - c.pos);
        var dAlong = Math.abs(along - clampedAlong);
        var dist = Math.sqrt(dPerp * dPerp + dAlong * dAlong);
        if (dist < bestDist) { bestDist = dist; best = c; }
      }

      item.rotY = best.rotY;
      if (best.axis === 'x') {
        item.z = best.pos + best.dir * (hd + 0.12);
        var minX = Math.min(best.maxA, best.minA + hw);
        var maxX = Math.max(best.minA, best.maxA - hw);
        item.x = Math.max(minX, Math.min(maxX, prefs.snapGrid ? snapValue(tx, 1) : tx));
      } else {
        item.x = best.pos + best.dir * (hd + 0.12);
        var minZ = Math.min(best.maxA, best.minA + hw);
        var maxZ = Math.max(best.minA, best.maxA - hw);
        item.z = Math.max(minZ, Math.min(maxZ, prefs.snapGrid ? snapValue(tz, 1) : tz));
      }
      return;
    }

    var nx = prefs.snapGrid ? snapValue(tx, 1) : tx;
    var nz = prefs.snapGrid ? snapValue(tz, 1) : tz;

    // Wall snap within 6" (outer walls, L-notch walls, and both faces of interior partitions)
    if (prefs.snapWall && !item.isRug) {
      var snapTol = 6.0;
      if (Math.abs((nx - ext.hx) - b.xLeft) < snapTol) nx = b.xLeft + ext.hx + 0.15;
      if (Math.abs((nx + ext.hx) - b.xRight) < snapTol) nx = b.xRight - ext.hx - 0.15;
      if (Math.abs((nz - ext.hz) - b.zHouse) < snapTol) nz = b.zHouse + ext.hz + 0.15;
      if (Math.abs((nz + ext.hz) - b.zFront) < snapTol) nz = b.zFront - ext.hz - 0.15;

      // Snap to L-notch inner walls
      if (cut) {
        if ((cut.corner === 'back-right' || cut.corner === 'front-right') && nz + ext.hz > cut.zMin && nz - ext.hz < cut.zMax) {
          if (Math.abs((nx + ext.hx) - cut.xMin) < snapTol) nx = cut.xMin - ext.hx - 0.15;
        }
        if ((cut.corner === 'back-left' || cut.corner === 'front-left') && nz + ext.hz > cut.zMin && nz - ext.hz < cut.zMax) {
          if (Math.abs((nx - ext.hx) - cut.xMax) < snapTol) nx = cut.xMax + ext.hx + 0.15;
        }
        if ((cut.corner === 'back-right' || cut.corner === 'back-left') && nx + ext.hx > cut.xMin && nx - ext.hx < cut.xMax) {
          if (Math.abs((nz - ext.hz) - cut.zMax) < snapTol) nz = cut.zMax + ext.hz + 0.15;
        }
        if ((cut.corner === 'front-right' || cut.corner === 'front-left') && nx + ext.hx > cut.xMin && nx - ext.hx < cut.xMax) {
          if (Math.abs((nz + ext.hz) - cut.zMin) < snapTol) nz = cut.zMin - ext.hz - 0.15;
        }
      }

      // Snap to interior partition faces (closets, half-walls, open-concept dividers)
      for (var pi = 0; pi < parts.length; pi++) {
        var pt = parts[pi];
        if (pt.axis === 'x') {
          if (nx + ext.hx > pt.start + 1 && nx - ext.hx < pt.end - 1) {
            var facePos = pt.pos + pt.halfT;
            var faceNeg = pt.pos - pt.halfT;
            if (Math.abs((nz - ext.hz) - facePos) < snapTol) nz = facePos + ext.hz + 0.15;
            else if (Math.abs((nz + ext.hz) - faceNeg) < snapTol) nz = faceNeg - ext.hz - 0.15;
          }
        } else {
          if (nz + ext.hz > pt.start + 1 && nz - ext.hz < pt.end - 1) {
            var xFacePos = pt.pos + pt.halfT;
            var xFaceNeg = pt.pos - pt.halfT;
            if (Math.abs((nx - ext.hx) - xFacePos) < snapTol) nx = xFacePos + ext.hx + 0.15;
            else if (Math.abs((nx + ext.hx) - xFaceNeg) < snapTol) nx = xFaceNeg - ext.hx - 0.15;
          }
        }
      }
    }

    // Clamp cleanly inside outer room bounds
    nx = Math.max(b.xLeft + ext.hx, Math.min(b.xRight - ext.hx, nx));
    nz = Math.max(b.zHouse + ext.hz, Math.min(b.zFront - ext.hz, nz));

    // Push out of empty L-cutout corner along the nearest notch edge so items never float outside the L-footprint
    if (cut) {
      var overlapsX = (nx + ext.hx > cut.xMin + 0.2) && (nx - ext.hx < cut.xMax - 0.2);
      var overlapsZ = (nz + ext.hz > cut.zMin + 0.2) && (nz - ext.hz < cut.zMax - 0.2);
      if (overlapsX && overlapsZ) {
        var pushX = (cut.corner === 'back-right' || cut.corner === 'front-right')
          ? (cut.xMin - ext.hx - 0.2)
          : (cut.xMax + ext.hx + 0.2);
        var pushZ = (cut.corner === 'back-right' || cut.corner === 'back-left')
          ? (cut.zMax + ext.hz + 0.2)
          : (cut.zMin - ext.hz - 0.2);
        var dxPush = Math.abs(nx - pushX);
        var dzPush = Math.abs(nz - pushZ);
        if (dxPush <= dzPush) nx = Math.max(b.xLeft + ext.hx, Math.min(b.xRight - ext.hx, pushX));
        else nz = Math.max(b.zHouse + ext.hz, Math.min(b.zFront - ext.hz, pushZ));
      }
    }

    item.x = nx;
    item.z = nz;
  }

  // ---- Selection & Drag Hook ----
  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();
  var dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  var dragOffset = new THREE.Vector3();
  var dragHit = new THREE.Vector3();
  var dragItem = null;
  var dragMoved = false;
  var dragStartSnapshot = null;

  function pickFurniture(cx, cy) {
    var rect = TV.dom.getBoundingClientRect();
    ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, TV.camera);
    var hits = raycaster.intersectObjects(TV.groups.furniture.children, true);
    if (!hits.length) return null;
    // Prefer non-rug items over flat rugs along the same ray!
    var fallbackRug = null;
    for (var i = 0; i < hits.length; i++) {
      var obj = hits[i].object;
      if (obj.userData && obj.userData.furnId) {
        if (!obj.userData.isRug) return obj.userData.furnId;
        if (!fallbackRug) fallbackRug = obj.userData.furnId;
      }
    }
    return fallbackRug;
  }

  function isItemLocked(item) {
    if (!item) return false;
    if (item.locked) return true;
    return !!(TV.History && TV.History.isAllFurnitureLocked && TV.History.isAllFurnitureLocked());
  }

  TV.pointerHooks.push({
    onDown: function(cx, cy) {
      var hitId = pickFurniture(cx, cy);
      if (!hitId) {
        // Clicking empty room deselects furniture
        if (selectedId) selectItem(null);
        return false;
      }
      var item = getItemById(hitId);
      if (!item) return false;
      selectItem(hitId);
      dragItem = item;
      dragMoved = false;
      dragStartSnapshot = isItemLocked(item) ? null : cloneItemsState();
      var planeY = item.mount === 'wall' ? (item.wallY || 54) :
                   item.mount === 'ceiling' ? (room.WALL_TOP_Y - item.h / 2) :
                   room.floorY(item.x);
      dragPlane.set(new THREE.Vector3(0, 1, 0), -planeY);
      if (raycaster.ray.intersectPlane(dragPlane, dragHit)) {
        dragOffset.set(item.x - dragHit.x, 0, item.z - dragHit.z);
      } else {
        dragOffset.set(0, 0, 0);
      }
      return true;
    },
    onMove: function(cx, cy) {
      if (!dragItem) return;
      if (isItemLocked(dragItem)) {
        if (TV.History && TV.History.notifyLockedToast) TV.History.notifyLockedToast();
        return;
      }
      var rect = TV.dom.getBoundingClientRect();
      ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, TV.camera);
      if (raycaster.ray.intersectPlane(dragPlane, dragHit)) {
        dragMoved = true;
        clampAndSnapItem(dragItem, dragHit.x + dragOffset.x, dragHit.z + dragOffset.z);
        syncItemTransform(dragItem);
        updateSelectionHelper();
        rebuildDoorSwings();
        renderInspector();
      }
    },
    onUp: function() {
      if (dragItem && dragMoved && dragStartSnapshot) {
        var movedName = dragItem.name || 'Item';
        undoStack.push(dragStartSnapshot);
        if (undoStack.length > 40) undoStack.shift();
        redoStack = [];
        updateHistoryButtons();
        notifyChanged('Move ' + movedName);
      }
      dragItem = null;
      dragStartSnapshot = null;
    },
    onCancel: function() {
      dragItem = null;
      dragStartSnapshot = null;
    }
  });

  if (TV.setOnFramingSelect) {
    TV.setOnFramingSelect(function() {
      if (selectedId) selectItem(null);
    });
  }

  TV.onVisibilityChange.push(function() {
    syncAllTransforms();
  });

  function selectItem(id) {
    selectedId = id;
    if (id) {
      if (TV.hideFramingInspector) TV.hideFramingInspector();
      if (TV.RoomEditor && TV.RoomEditor.clearSelection) TV.RoomEditor.clearSelection();
    }
    updateSelectionHelper();
    renderInspector();
  }

  // ---- Add / Move / Remove / Clear / Undo / Redo ----
  function addItem(opts) {
    opts = opts || {};
    var def = opts.customDef || Catalog.getDef(opts.catalogId);
    if (!def) return null;

    if (!opts.skipUndo) pushUndo();

    var id = 'f-' + (nextUid++);
    var colors = Object.assign({}, def.colors || {}, opts.colors || {});
    var w = Math.max(2, Number(opts.w) || def.w);
    var d = Math.max(0.25, Number(opts.d) || def.d);
    var h = Math.max(0.25, Number(opts.h) || def.h);
    var mount = opts.mount || def.mount || 'floor';

    // Smart non-stacking default placement offset (spawns cleanly inside the Active Room in multi-room mode!)
    var countOffset = (items.length % 5) * 6 - 12;
    var spawnCx = 0, spawnCz = 0, spawnZBack = -room.HALF_D;
    var MRadd = TV.MultiRoom;
    var specAdd = (room.isCustomRoom && TV.getRoomSpec) ? TV.getRoomSpec() : null;
    if (MRadd && specAdd && MRadd.isMultiRoom(specAdd)) {
      var actR = MRadd.getActiveRoom(specAdd);
      spawnCx = actR.x; spawnCz = actR.z;
      spawnZBack = actR.z - actR.d / 2;
    }
    var tx = (opts.x !== undefined) ? Number(opts.x) : (def.isRug ? spawnCx : spawnCx + countOffset);
    var tz = (opts.z !== undefined) ? Number(opts.z) : (mount === 'wall' ? spawnZBack + d / 2 : (def.isRug ? spawnCz : spawnCz + countOffset * 0.7));

    var item = {
      id: id,
      catalogId: def.id,
      name: opts.name || def.name,
      customDef: opts.customDef || null,
      w: w, d: d, h: h,
      baseW: def.w, baseD: def.d, baseH: def.h,
      mount: mount,
      isRug: !!(opts.isRug !== undefined ? opts.isRug : def.isRug),
      wallY: Number(opts.wallY !== undefined ? opts.wallY : (def.defaultY || 54)),
      x: tx, z: tz,
      rotY: Number(opts.rotY) || 0,
      colors: colors,
      finishes: opts.finishes ? JSON.parse(JSON.stringify(opts.finishes)) : undefined,
      aiAnalysis: opts.aiAnalysis ? JSON.parse(JSON.stringify(opts.aiAnalysis)) : (def.aiAnalysis ? JSON.parse(JSON.stringify(def.aiAnalysis)) : undefined),
      referencePhoto: opts.referencePhoto || def.referencePhoto || (def.blueprint && def.blueprint.photoDataUrl) || undefined
    };

    if (opts.noClamp) {
      item.x = tx; item.z = tz;
    } else {
      clampAndSnapItem(item, tx, tz);
    }

    items.push(item);
    rebuildItemMesh(item);
    rebuildDoorSwings();
    if (opts.select !== false) selectItem(item.id);
    else updateSelectionHelper();
    notifyChanged();
    return item;
  }

  function findItemByMatch(idOrMatch) {
    if (!idOrMatch) return null;
    var byId = getItemById(idOrMatch);
    if (byId) return byId;
    var q = String(idOrMatch).toLowerCase();
    for (var i = items.length - 1; i >= 0; i--) {
      if (items[i].name.toLowerCase().indexOf(q) !== -1 ||
          String(items[i].catalogId).toLowerCase().indexOf(q) !== -1) {
        return items[i];
      }
    }
    return null;
  }

  function moveItem(idOrMatch, opts) {
    var item = findItemByMatch(idOrMatch);
    if (!item) return null;
    if (!opts.skipUndo) pushUndo();
    if (opts.rotY !== undefined) item.rotY = ((Number(opts.rotY) % 360) + 360) % 360;
    if (opts.wallY !== undefined) item.wallY = Number(opts.wallY);
    if (opts.colors) item.colors = Object.assign({}, item.colors, opts.colors);
    if (opts.w || opts.d || opts.h) {
      if (opts.w) item.w = Math.max(2, Number(opts.w));
      if (opts.d) item.d = Math.max(0.25, Number(opts.d));
      if (opts.h) item.h = Math.max(0.25, Number(opts.h));
      rebuildItemMesh(item);
    }
    clampAndSnapItem(item, opts.x !== undefined ? Number(opts.x) : item.x, opts.z !== undefined ? Number(opts.z) : item.z);
    syncItemTransform(item);
    rebuildDoorSwings();
    if (opts.select !== false) selectItem(item.id);
    return item;
  }

  function removeItem(idOrMatch, skipUndo) {
    var item = findItemByMatch(idOrMatch);
    if (!item) return false;
    if (!skipUndo) pushUndo();
    items = items.filter(function(it) { return it.id !== item.id; });
    if (meshMap[item.id]) {
      TV.groups.furniture.remove(meshMap[item.id].wrapper);
      Catalog.disposeGroup(meshMap[item.id].wrapper);
      delete meshMap[item.id];
    }
    if (selectedId === item.id) selectItem(null);
    rebuildDoorSwings();
    notifyChanged();
    return true;
  }

  function duplicateItem(id) {
    var src = getItemById(id);
    if (!src) return null;
    var copy = JSON.parse(JSON.stringify(src));
    delete copy.id;
    copy.x = src.x + 8;
    copy.z = src.z + 8;
    return addItem(copy);
  }

  function clearAll(skipUndo) {
    if (items.length === 0) return;
    if (!skipUndo) pushUndo();
    items = [];
    selectedId = null;
    rebuildAllMeshes();
    notifyChanged();
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(cloneItemsState());
    items = undoStack.pop();
    if (selectedId && !getItemById(selectedId)) selectedId = null;
    rebuildAllMeshes();
    notifyChanged();
    if (TV.showToast) TV.showToast('Undid last change');
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push(cloneItemsState());
    items = redoStack.pop();
    if (selectedId && !getItemById(selectedId)) selectedId = null;
    rebuildAllMeshes();
    notifyChanged();
    if (TV.showToast) TV.showToast('Redid change');
  }

  // ---- Save / Load Layouts (localStorage + JSON Export/Import) ----
  function loadLayoutsDict() {
    try {
      var d = JSON.parse(localStorage.getItem(LAYOUTS_KEY) || '{}');
      return (d && typeof d === 'object') ? d : {};
    } catch (e) {
      return {};
    }
  }

  function saveLayoutsDict(d) {
    try {
      localStorage.setItem(LAYOUTS_KEY, JSON.stringify(d));
      return true;
    } catch (e) {
      if (TV.showToast) TV.showToast('Storage full — export layout JSON instead.');
      return false;
    }
  }

  function saveNamedLayout(name) {
    var n = (name || '').trim();
    if (!n) {
      if (TV.showToast) TV.showToast('Enter a layout name first.');
      return;
    }
    var dict = loadLayoutsDict();
    dict[n] = {
      name: n,
      savedAt: new Date().toISOString(),
      prefs: { frenchSwing: prefs.frenchSwing, masoniteSwing: prefs.masoniteSwing },
      items: cloneItemsState()
    };
    if (saveLayoutsDict(dict)) {
      renderLayoutList();
      if (TV.showToast) TV.showToast('Saved layout "' + n + '"');
    }
  }

  function loadLayoutObj(obj) {
    if (!obj || !Array.isArray(obj.items)) return false;
    pushUndo();
    items = JSON.parse(JSON.stringify(obj.items));
    // Bump nextUid past any loaded IDs
    items.forEach(function(it) {
      var m = String(it.id || '').match(/(\d+)$/);
      if (m) nextUid = Math.max(nextUid, parseInt(m[1], 10) + 1);
    });
    if (obj.prefs) {
      if (obj.prefs.frenchSwing) prefs.frenchSwing = obj.prefs.frenchSwing;
      if (obj.prefs.masoniteSwing) prefs.masoniteSwing = obj.prefs.masoniteSwing;
      savePrefs();
      syncPrefControls();
    }
    selectedId = null;
    rebuildAllMeshes();
    return true;
  }

  // ---- Floating Furniture Inspector (#furn-inspector) ----
  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderInspector() {
    var el = document.getElementById('furn-inspector');
    if (!el) return;
    if (!selectedId) {
      el.classList.remove('show');
      return;
    }
    var item = getItemById(selectedId);
    if (!item) {
      el.classList.remove('show');
      return;
    }
    el.classList.add('show');
    var warnings = evaluateItemWarnings(item, getActiveDoorZones());
    var warnHtml = warnings.map(function(w) {
      return '<div class="warn-pill' + (w.severe ? ' severe' : '') + '">⚠ ' + escHtml(w.text) + '</div>';
    }).join('');

    var wallRow = item.mount === 'wall' ? (
      '<div class="slider-row" style="margin:6px 0;">Wall Height (bottom Y): <span id="insp-wy-val">' + Math.round(item.wallY || 54) + '"</span>' +
      '<input type="range" id="insp-wy" min="18" max="82" value="' + Math.round(item.wallY || 54) + '" /></div>'
    ) : '';

    var rugSwatch = item.isRug && item.colors && item.colors.swatch && item.colors.swatch.img ? item.colors.swatch : null;
    var rugFit = (rugSwatch && rugSwatch.fit === 'tile') ? 'tile' : 'stretch';
    var rugScale = Math.round(Number(rugSwatch && rugSwatch.scale) || 24);
    var rugRow = item.isRug ? (
      '<div class="door-cfg-row"><label>Rug Pattern</label><select class="select-input" id="insp-pattern">' +
      ['geometric', 'border', 'striped', 'jute', 'solid'].map(function(p) {
        return '<option value="' + p + '"' + ((item.colors.pattern || 'geometric') === p ? ' selected' : '') + '>' + p.charAt(0).toUpperCase() + p.slice(1) + '</option>';
      }).join('') + '</select></div>' +
      '<div style="margin:5px 0;padding:6px;border-radius:6px;background:rgba(15,23,42,0.5);border:1px solid var(--panel-border);">' +
        '<div style="display:flex;align-items:center;gap:5px;justify-content:space-between;">' +
          '<span style="font-size:10px;color:var(--muted);display:flex;align-items:center;gap:4px;">' +
            (rugSwatch ? '<span class="swatch-chip" style="background-image:url(\'' + rugSwatch.img + '\');"></span>' : '') +
            'Rug Photo' + (rugSwatch ? ' <strong style="color:#86efac;">Custom</strong>' : '') +
          '</span>' +
          '<div style="display:flex;gap:4px;">' +
            '<button class="mini-btn" id="insp-rug-up" style="flex:0 0 auto;padding:2px 6px;font-size:10px;">📷 ' + (rugSwatch ? 'Replace' : 'Upload') + '</button>' +
            (rugSwatch ? '<button class="mini-btn danger" id="insp-rug-clr" style="flex:0 0 auto;padding:2px 6px;font-size:10px;">Reset</button>' : '') +
          '</div>' +
          '<input type="file" id="insp-rug-file" accept="image/*" style="display:none;" />' +
        '</div>' +
        (rugSwatch
          ? '<div class="seg-row" style="margin-top:5px;">' +
              '<button id="insp-rug-stretch" class="' + (rugFit === 'stretch' ? 'active' : '') + '">Stretch to Fit</button>' +
              '<button id="insp-rug-tile" class="' + (rugFit === 'tile' ? 'active' : '') + '">Tile Repeat</button>' +
            '</div>' +
            (rugFit === 'tile'
              ? '<div class="slider-row" style="margin-top:4px;">Tile Scale: <span id="insp-rug-scv">' + rugScale + '"</span>' +
                  '<input type="range" id="insp-rug-sc" min="6" max="96" step="2" value="' + rugScale + '" />' +
                '</div>'
              : '')
          : '') +
      '</div>'
    ) : '';

    var Fin = TV.Finishes || null;
    var finSlots = Fin ? Fin.getSlotsForItem(item) : [];
    var finState = Fin ? Fin.normalizeItemFinishes(item) : null;
    var hasSpecializedSlots = finSlots.some(function(s) { return s !== 'primaryFeel' && s !== 'frameFinish'; });

    function buildPerPartFinishesHtml() {
      if (!Fin || !finState || !finSlots.length) return '';
      var out = '<div class="fin-section"><div class="fin-section-title">Per-Part Finishes</div>';

      if (finSlots.indexOf('cabinet') >= 0) {
        out +=
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:3px;">' +
            '<span style="font-size:10.5px;color:var(--muted);">Cabinet Box &amp; Doors</span>' +
            '<div style="display:flex;align-items:center;gap:4px;">' +
              '<input type="color" id="insp-fin-cabcol" value="' + escHtml(finState.cabinetColor || '#f1f5f9') + '" style="width:26px;height:20px;border:none;background:none;cursor:pointer;" />' +
              '<select class="select-input" id="insp-fin-cabst" style="width:74px;padding:2px 4px;font-size:10px;">' +
                '<option value="painted"' + (finState.cabinetStyle !== 'wood' ? ' selected' : '') + '>Painted</option>' +
                '<option value="wood"' + (finState.cabinetStyle === 'wood' ? ' selected' : '') + '>Wood</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="fin-sw-row">' +
            Fin.CABINET_PRESETS.map(function(p) {
              var act = String(finState.cabinetColor || '').toLowerCase() === p.hex.toLowerCase();
              return '<button class="fin-sw-dot' + (act ? ' active' : '') + '" data-cab-preset="' + p.id + '" title="' + escHtml(p.label) + '" style="background:' + p.hex + ';"></button>';
            }).join('') +
          '</div>';
      }

      if (finSlots.indexOf('countertop') >= 0) {
        var hasCtSw = !!finState.countertopSwatch;
        out +=
          '<div class="door-cfg-row" style="margin-bottom:4px;"><label>Countertop</label>' +
            '<select class="select-input" id="insp-fin-ct">' +
              Object.keys(Fin.COUNTERTOPS).map(function(k) {
                return '<option value="' + k + '"' + (finState.countertop === k ? ' selected' : '') + '>' + escHtml(Fin.COUNTERTOPS[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;margin-bottom:5px;">' +
            '<span style="font-size:10px;color:var(--muted);">' + (hasCtSw ? '<strong style="color:#86efac;">Custom Swatch</strong>' : 'Counter Photo') + '</span>' +
            '<div style="display:flex;gap:3px;">' +
              '<button class="mini-btn" id="insp-ct-up" style="flex:0 0 auto;padding:2px 6px;font-size:10px;">📷 ' + (hasCtSw ? 'Replace' : 'Swatch') + '</button>' +
              (hasCtSw ? '<button class="mini-btn danger" id="insp-ct-clr" style="flex:0 0 auto;padding:2px 5px;font-size:10px;">×</button>' : '') +
            '</div>' +
            '<input type="file" id="insp-ct-file" accept="image/*" style="display:none;" />' +
          '</div>';
      }

      if (finSlots.indexOf('sink') >= 0) {
        out +=
          '<div class="door-cfg-row" style="margin-bottom:4px;"><label>Sink Basin</label>' +
            '<select class="select-input" id="insp-fin-sink">' +
              Object.keys(Fin.SINKS).map(function(k) {
                return '<option value="' + k + '"' + (finState.sink === k ? ' selected' : '') + '>' + escHtml(Fin.SINKS[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>';
      }

      if (finSlots.indexOf('showerTile') >= 0) {
        var hasShSw = !!finState.showerTileSwatch;
        out +=
          '<div class="door-cfg-row" style="margin-bottom:4px;"><label>Shower Tile</label>' +
            '<select class="select-input" id="insp-fin-shtile">' +
              Object.keys(Fin.SHOWER_TILES).map(function(k) {
                return '<option value="' + k + '"' + (finState.showerTile === k ? ' selected' : '') + '>' + escHtml(Fin.SHOWER_TILES[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;margin-bottom:5px;">' +
            '<label style="font-size:10px;color:var(--muted);display:flex;align-items:center;gap:4px;">Tint<input type="color" id="insp-fin-shtint" value="' + escHtml(finState.showerTileTint || (Fin.SHOWER_TILES[finState.showerTile] && Fin.SHOWER_TILES[finState.showerTile].defaultHex) || '#f8fafc') + '" style="width:24px;height:18px;border:none;background:none;cursor:pointer;" /></label>' +
            '<div style="display:flex;gap:3px;">' +
              '<button class="mini-btn" id="insp-sh-up" style="flex:0 0 auto;padding:2px 6px;font-size:10px;">📷 ' + (hasShSw ? 'Replace' : 'Tile Photo') + '</button>' +
              (hasShSw ? '<button class="mini-btn danger" id="insp-sh-clr" style="flex:0 0 auto;padding:2px 5px;font-size:10px;">×</button>' : '') +
            '</div>' +
            '<input type="file" id="insp-sh-file" accept="image/*" style="display:none;" />' +
          '</div>';
      }

      if (finSlots.indexOf('showerPan') >= 0) {
        out +=
          '<div class="color-row" style="margin-bottom:4px;"><span>Shower Pan / Floor</span>' +
            '<input type="color" id="insp-fin-shpan" value="' + escHtml(finState.showerPan || '#f1f5f9') + '" />' +
          '</div>';
      }

      if (finSlots.indexOf('showerGlass') >= 0) {
        out +=
          '<div class="door-cfg-row" style="margin-bottom:4px;"><label>Glass Style</label>' +
            '<select class="select-input" id="insp-fin-shglass">' +
              Object.keys(Fin.SHOWER_GLASS).map(function(k) {
                return '<option value="' + k + '"' + (finState.showerGlass === k ? ' selected' : '') + '>' + escHtml(Fin.SHOWER_GLASS[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>';
      }

      if (finSlots.indexOf('porcelain') >= 0) {
        var allowTwoTone = (item.catalogId === 'soaking-tub' || item.catalogId === 'alcove-tub');
        out +=
          '<div class="door-cfg-row" style="margin-bottom:4px;"><label>Porcelain / Shell</label>' +
            '<select class="select-input" id="insp-fin-porc">' +
              Object.keys(Fin.PORCELAIN).filter(function(k) { return allowTwoTone || k !== 'cast-iron-slate'; }).map(function(k) {
                return '<option value="' + k + '"' + (finState.porcelain === k ? ' selected' : '') + '>' + escHtml(Fin.PORCELAIN[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>';
      }

      if (finSlots.indexOf('appliance') >= 0) {
        out +=
          '<div class="door-cfg-row" style="margin-bottom:4px;"><label>Appliance Finish</label>' +
            '<select class="select-input" id="insp-fin-app">' +
              Object.keys(Fin.APPLIANCES).map(function(k) {
                return '<option value="' + k + '"' + (finState.appliance === k ? ' selected' : '') + '>' + escHtml(Fin.APPLIANCES[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>';
      }

      if (finSlots.indexOf('hardware') >= 0) {
        out +=
          '<div class="door-cfg-row" style="margin-bottom:3px;"><label>Hardware Metal</label>' +
            '<select class="select-input" id="insp-fin-hw">' +
              Object.keys(Fin.METALS).map(function(k) {
                return '<option value="' + k + '"' + (finState.hardware === k ? ' selected' : '') + '>' + escHtml(Fin.METALS[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<button class="mini-btn" id="insp-match-hw" style="width:100%;margin-bottom:4px;font-size:10px;padding:3px 6px;">✨ Match All Room Hardware</button>';
      }

      if (finSlots.indexOf('primaryFeel') >= 0) {
        out +=
          '<div class="dim-grid" style="grid-template-columns:1fr 1fr;gap:4px;margin-bottom:4px;">' +
            '<label style="font-size:10px;">Primary Feel' +
              '<select class="select-input" id="insp-fin-feel" style="margin-top:2px;font-size:10.5px;padding:2px 4px;">' +
                Object.keys(Fin.PRIMARY_FEELS).map(function(k) {
                  return '<option value="' + k + '"' + (finState.primaryFeel === k ? ' selected' : '') + '>' + escHtml(Fin.PRIMARY_FEELS[k].label) + '</option>';
                }).join('') +
              '</select>' +
            '</label>' +
            '<label style="font-size:10px;">Frame / Legs' +
              '<select class="select-input" id="insp-fin-frame" style="margin-top:2px;font-size:10.5px;padding:2px 4px;">' +
                Object.keys(Fin.FRAME_PRESETS).map(function(k) {
                  return '<option value="' + k + '"' + (finState.frameFinish === k ? ' selected' : '') + '>' + escHtml(Fin.FRAME_PRESETS[k].label) + '</option>';
                }).join('') +
              '</select>' +
            '</label>' +
          '</div>';
      }

      out += '</div>';
      return out;
    }

    var perPartHtml = buildPerPartFinishesHtml();
    var itemRefPhoto = item.referencePhoto || (item.customDef && (item.customDef.referencePhoto || (item.customDef.blueprint && item.customDef.blueprint.photoDataUrl))) || '';
    var itemAn = item.aiAnalysis || (item.customDef && item.customDef.aiAnalysis) || null;
    var isLegacyBox = !itemAn && !!(item.customDef && (item.customDef.isCustom || item.customDef.blueprint));

    var custom3DCardHtml = '';
    if (itemRefPhoto || itemAn || isLegacyBox) {
      var optSel = function(id, label, val, pairs) {
        return '<label style="font-size:10px;">' + label +
          '<select class="select-input" id="' + id + '" style="margin-top:2px;font-size:10px;padding:2px 4px;">' +
            pairs.map(function(pr) {
              return '<option value="' + escHtml(pr[0]) + '"' + (String(val) === String(pr[0]) ? ' selected' : '') + '>' + escHtml(pr[1]) + '</option>';
            }).join('') +
          '</select>' +
        '</label>';
      };
      var styleControlsHtml = '';
      if (isLegacyBox) {
        styleControlsHtml =
          '<div style="font-size:10px;color:#fde68a;margin-bottom:5px;">Legacy photo-box item — upgrade to a true sculpted 3D mesh:</div>' +
          '<button class="mini-btn primary" id="insp-convert-3d" style="width:100%;font-size:11px;padding:5px 8px;">✨ Convert Box to 3D Mesh</button>';
      } else if (itemAn && Catalog.PARAMETRIC_CATEGORIES) {
        var anNorm = Catalog.normalizeAnalysis(itemAn, item, item.name);
        var catPairs = Catalog.PARAMETRIC_CATEGORIES.map(function(c) { return [c.id, c.label]; });
        var isSeating = ['sofa', 'sectional_left', 'sectional_right', 'loveseat', 'armchair'].indexOf(anNorm.category) >= 0;
        var hasSeats = ['sofa', 'sectional_left', 'sectional_right', 'loveseat'].indexOf(anNorm.category) >= 0;
        styleControlsHtml =
          (anNorm.shortDescription ? '<div style="font-size:10px;color:#cbd5e1;margin-bottom:5px;line-height:1.3;">' + escHtml(anNorm.shortDescription) + '</div>' : '') +
          '<div class="door-cfg-row" style="margin-bottom:4px;"><label>Silhouette</label>' +
            '<select class="select-input" id="insp-p3d-cat" style="font-size:10.5px;padding:2px 4px;">' +
              catPairs.map(function(pr) {
                return '<option value="' + escHtml(pr[0]) + '"' + (anNorm.category === pr[0] ? ' selected' : '') + '>' + escHtml(pr[1]) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="dim-grid" style="grid-template-columns:1fr 1fr;gap:4px;margin-bottom:4px;">' +
            (hasSeats ? optSel('insp-p3d-seats', 'Seats', anNorm.style.seatCount, Catalog.PARAMETRIC_OPTIONS.seatCount) : '') +
            (isSeating ? optSel('insp-p3d-arm', 'Arm Style', anNorm.style.armStyle, Catalog.PARAMETRIC_OPTIONS.armStyle) : '') +
            optSel('insp-p3d-leg', 'Legs / Base', anNorm.style.legStyle, Catalog.PARAMETRIC_OPTIONS.legStyle) +
            optSel('insp-p3d-mat', 'Material', anNorm.material, Catalog.PARAMETRIC_OPTIONS.material) +
          '</div>';
      }
      custom3DCardHtml =
        '<div class="fin-section" id="insp-custom-3d-sec" style="margin:6px 0;">' +
          '<div class="fin-section-title">📷 Photo Reference &amp; 3D Mesh</div>' +
          (itemRefPhoto
            ? '<div style="display:flex;gap:7px;align-items:center;margin-bottom:5px;">' +
                '<img id="insp-ref-thumb" src="' + itemRefPhoto + '" alt="Reference photo" style="width:48px;height:48px;object-fit:cover;border-radius:6px;border:1px solid var(--panel-border);flex-shrink:0;" />' +
                '<div style="font-size:10px;color:#86efac;line-height:1.3;">Reference photo attached — auto-injected into ✨ Concept Render</div>' +
              '</div>'
            : '') +
          styleControlsHtml +
        '</div>';
    }

    var genericColorRow = !hasSpecializedSlots ? (
      '<div class="insp-colors">' +
        '<label>Main<input type="color" id="insp-c1" value="' + (item.colors.primary || '#d6cfc2') + '" /></label>' +
        '<label>Accent<input type="color" id="insp-c2" value="' + (item.colors.accent || '#64748b') + '" /></label>' +
        '<label>Wood<input type="color" id="insp-c3" value="' + (item.colors.wood || '#8c6239') + '" /></label>' +
      '</div>'
    ) : ((item.catalogId === 'floor-lamp' || item.catalogId === 'table-lamp' || item.catalogId === 'ceiling-fan' || (item.catalogId === 'refrigerator' || item.catalogId === 'range-oven') && finState && finState.appliance === 'panel-ready') ? (
      '<div class="color-row" style="margin:4px 0;"><span>' + (item.catalogId === 'ceiling-fan' ? 'Blade Wood Color' : item.catalogId.indexOf('lamp') >= 0 ? 'Shade Color' : 'Panel Color') + '</span>' +
        '<input type="color" id="insp-c1" value="' + (item.colors.primary || '#f6eedc') + '" />' +
      '</div>'
    ) : '');

    var lockedNow = isItemLocked(item);
    var globalLocked = !!(TV.History && TV.History.isAllFurnitureLocked && TV.History.isAllFurnitureLocked());
    var disAttr = lockedNow ? ' disabled' : '';

    el.innerHTML =
      '<button class="close-ins" id="insp-close" title="Deselect">×</button>' +
      '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-right:20px;">' +
        '<h4 style="margin:0;">' + escHtml(item.name) + '</h4>' +
        (lockedNow ? '<span class="locked-pill">🔒 Locked</span>' : '') +
      '</div>' +
      '<div style="font-size:10px;color:var(--muted);margin-bottom:5px;">' +
        (lockedNow
          ? (globalLocked ? 'All furniture locked in toolbar — click Unlock to edit' : 'Locked — click Unlock to move or edit')
          : ('Drag on floor to move • ' + (item.mount === 'wall' ? 'Wall-mounted' : item.mount === 'ceiling' ? 'Ceiling-mounted' : (item.isRug ? 'Floor rug' : 'Floor item')))) +
      '</div>' +
      '<div class="mini-row" style="margin-bottom:5px;">' +
        '<button class="mini-btn' + (lockedNow ? ' primary' : '') + '" id="insp-lock-btn">' + (lockedNow ? '🔓 Unlock Item' : '🔒 Lock Item') + '</button>' +
      '</div>' +
      warnHtml +
      '<div class="mini-row">' +
        '<button class="mini-btn" id="insp-rot-l"' + disAttr + '>⟲ -90°</button>' +
        '<button class="mini-btn" id="insp-rot-r"' + disAttr + '>⟳ +90°</button>' +
      '</div>' +
      '<div class="slider-row" style="margin:5px 0;">Rotate: <span id="insp-rot-val">' + Math.round(item.rotY || 0) + '°</span>' +
        '<input type="range" id="insp-rot" min="0" max="359" value="' + Math.round(item.rotY || 0) + '"' + disAttr + ' />' +
      '</div>' +
      wallRow +
      '<div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;color:var(--muted);margin-top:4px;">' +
        '<span>Size (inches)</span>' +
        '<label style="display:flex;align-items:center;gap:3px;cursor:pointer;"><input type="checkbox" id="insp-lock"' + (aspectLocked ? ' checked' : '') + disAttr + ' />Aspect</label>' +
      '</div>' +
      '<div class="dim-grid">' +
        '<div class="dim-field">W"<input type="number" id="insp-w" min="2" max="160" step="0.5" value="' + Number(item.w).toFixed(1).replace(/\.0$/, '') + '"' + disAttr + ' /></div>' +
        '<div class="dim-field">D"<input type="number" id="insp-d" min="0.25" max="140" step="0.5" value="' + Number(item.d).toFixed(1).replace(/\.0$/, '') + '"' + disAttr + ' /></div>' +
        '<div class="dim-field">H"<input type="number" id="insp-h" min="0.25" max="90" step="0.5" value="' + Number(item.h).toFixed(1).replace(/\.0$/, '') + '"' + disAttr + ' /></div>' +
      '</div>' +
      '<div' + (lockedNow ? ' style="opacity:0.48;pointer-events:none;"' : '') + '>' +
        rugRow +
        custom3DCardHtml +
        perPartHtml +
        genericColorRow +
      '</div>' +
      '<div class="mini-row">' +
        '<button class="mini-btn" id="insp-dup">Duplicate</button>' +
        '<button class="mini-btn danger" id="insp-del"' + disAttr + '>Delete</button>' +
      '</div>' +
      '<div class="mini-row">' +
        '<button class="mini-btn" id="insp-undo"' + ((TV.room && TV.room.isCustomRoom && TV.History ? TV.History.canUndo() : undoStack.length > 0) ? '' : ' disabled') + '>Undo</button>' +
        '<button class="mini-btn" id="insp-redo"' + ((TV.room && TV.room.isCustomRoom && TV.History ? TV.History.canRedo() : redoStack.length > 0) ? '' : ' disabled') + '>Redo</button>' +
      '</div>';

    document.getElementById('insp-close').onclick = function() { selectItem(null); };
    var lockBtn = document.getElementById('insp-lock-btn');
    if (lockBtn) {
      lockBtn.onclick = function() {
        if (lockedNow && globalLocked && !item.locked) {
          if (TV.History && TV.History.setGlobalLocks) TV.History.setGlobalLocks({ allFurniture: false }, 'Unlock All Furniture');
          if (TV.showToast) TV.showToast('🔓 Unlocked furniture');
          return;
        }
        item.locked = !item.locked;
        if (TV.History && TV.History.syncUI) TV.History.syncUI();
        renderInspector();
        notifyChanged((item.locked ? 'Lock ' : 'Unlock ') + item.name);
        if (TV.showToast) TV.showToast(item.locked ? ('🔒 Locked ' + item.name) : ('🔓 Unlocked ' + item.name));
      };
    }
    document.getElementById('insp-rot-l').onclick = function() { if (isItemLocked(item)) { TV.History && TV.History.notifyLockedToast(); return; } rotateSelected(-90); };
    document.getElementById('insp-rot-r').onclick = function() { if (isItemLocked(item)) { TV.History && TV.History.notifyLockedToast(); return; } rotateSelected(90); };
    document.getElementById('insp-rot').oninput = function() {
      if (isItemLocked(item)) return;
      var v = parseInt(this.value, 10) || 0;
      if (prefs.angleSnap > 0) v = snapValue(v, prefs.angleSnap);
      item.rotY = ((v % 360) + 360) % 360;
      document.getElementById('insp-rot-val').textContent = Math.round(item.rotY) + '°';
      clampAndSnapItem(item, item.x, item.z);
      syncItemTransform(item);
      updateSelectionHelper();
      rebuildDoorSwings();
    };
    document.getElementById('insp-rot').onchange = function() {
      if (!isItemLocked(item)) notifyChanged('Rotate ' + item.name);
    };

    var wy = document.getElementById('insp-wy');
    if (wy) {
      wy.oninput = function() {
        item.wallY = parseInt(this.value, 10) || 54;
        document.getElementById('insp-wy-val').textContent = item.wallY + '"';
        syncItemTransform(item);
        updateSelectionHelper();
      };
    }

    document.getElementById('insp-lock').onchange = function() { aspectLocked = this.checked; };

    function applyDim(axis, newVal) {
      var v = parseFloat(newVal);
      if (!v || v <= 0) return;
      pushUndo();
      var oldVal = item[axis];
      if (aspectLocked && oldVal > 0) {
        var ratio = v / oldVal;
        item.w = Math.max(2, Math.min(160, +(item.w * ratio).toFixed(2)));
        item.d = Math.max(0.25, Math.min(140, +(item.d * ratio).toFixed(2)));
        item.h = Math.max(0.25, Math.min(90, +(item.h * ratio).toFixed(2)));
      } else {
        item[axis] = v;
      }
      clampAndSnapItem(item, item.x, item.z);
      rebuildItemMesh(item);
      updateSelectionHelper();
      rebuildDoorSwings();
      renderInspector();
      notifyChanged();
    }
    document.getElementById('insp-w').onchange = function() { applyDim('w', this.value); };
    document.getElementById('insp-d').onchange = function() { applyDim('d', this.value); };
    document.getElementById('insp-h').onchange = function() { applyDim('h', this.value); };

    var pat = document.getElementById('insp-pattern');
    if (pat) {
      pat.onchange = function() {
        pushUndo();
        item.colors.pattern = this.value;
        rebuildItemMesh(item);
        notifyChanged();
      };
    }

    var rugUp = document.getElementById('insp-rug-up');
    var rugFile = document.getElementById('insp-rug-file');
    var rugClr = document.getElementById('insp-rug-clr');
    var rugStretch = document.getElementById('insp-rug-stretch');
    var rugTile = document.getElementById('insp-rug-tile');
    var rugSc = document.getElementById('insp-rug-sc');
    if (rugUp && rugFile) {
      rugUp.onclick = function() { rugFile.click(); };
      rugFile.onchange = function() {
        var f = this.files && this.files[0];
        this.value = '';
        if (!f || !TV.compressImageFile) return;
        TV.compressImageFile(f, 512, 0.78).then(function(dataUrl) {
          pushUndo();
          item.colors.swatch = { img: dataUrl, fit: (item.colors.swatch && item.colors.swatch.fit) || 'stretch', scale: (item.colors.swatch && item.colors.swatch.scale) || 24 };
          rebuildItemMesh(item);
          renderInspector();
          notifyChanged();
          if (TV.showToast) TV.showToast('Applied custom photo to rug!');
        }).catch(function(err) {
          if (TV.showToast) TV.showToast(err && err.message ? err.message : 'Could not load rug photo');
        });
      };
    }
    if (rugClr) {
      rugClr.onclick = function() {
        pushUndo();
        delete item.colors.swatch;
        rebuildItemMesh(item);
        renderInspector();
        notifyChanged();
      };
    }
    if (rugStretch) {
      rugStretch.onclick = function() {
        if (!item.colors.swatch) return;
        pushUndo();
        item.colors.swatch.fit = 'stretch';
        rebuildItemMesh(item);
        renderInspector();
        notifyChanged();
      };
    }
    if (rugTile) {
      rugTile.onclick = function() {
        if (!item.colors.swatch) return;
        pushUndo();
        item.colors.swatch.fit = 'tile';
        rebuildItemMesh(item);
        renderInspector();
        notifyChanged();
      };
    }
    if (rugSc) {
      rugSc.oninput = function() {
        if (!item.colors.swatch) return;
        var v = Number(this.value) || 24;
        var scv = document.getElementById('insp-rug-scv');
        if (scv) scv.textContent = v + '"';
        item.colors.swatch.scale = v;
        rebuildItemMesh(item);
      };
      rugSc.onchange = function() { notifyChanged(); };
    }

    function setItemFinish(patch, rerenderInsp, skipUndoPush) {
      if (!Fin) return;
      if (!skipUndoPush) pushUndo();
      item.finishes = Object.assign(Fin.normalizeItemFinishes(item), item.finishes || {}, patch);
      if (patch.cabinetColor) item.colors.primary = patch.cabinetColor;
      if (patch.hardware && Fin.METALS[patch.hardware]) item.colors.accent = Fin.METALS[patch.hardware].hex;
      if (patch.porcelain && Fin.PORCELAIN[patch.porcelain]) item.colors.primary = Fin.PORCELAIN[patch.porcelain].hex;
      if (patch.showerPan) item.colors.primary = patch.showerPan;
      rebuildItemMesh(item);
      updateSelectionHelper();
      if (rerenderInsp) renderInspector();
      notifyChanged();
    }

    var cabCol = document.getElementById('insp-fin-cabcol');
    if (cabCol) {
      cabCol.oninput = function() { setItemFinish({ cabinetColor: this.value }, false, true); };
      cabCol.onchange = function() { setItemFinish({ cabinetColor: this.value }, true, false); };
    }
    var cabSt = document.getElementById('insp-fin-cabst');
    if (cabSt) cabSt.onchange = function() { setItemFinish({ cabinetStyle: this.value }, false, false); };
    el.querySelectorAll('[data-cab-preset]').forEach(function(btn) {
      btn.onclick = function() {
        var pid = btn.getAttribute('data-cab-preset');
        var pr = Fin.CABINET_PRESETS.filter(function(p) { return p.id === pid; })[0];
        if (pr) setItemFinish({ cabinetColor: pr.hex, cabinetStyle: pr.style }, true, false);
      };
    });
    var ctSel = document.getElementById('insp-fin-ct');
    if (ctSel) ctSel.onchange = function() { setItemFinish({ countertop: this.value, countertopSwatch: '' }, true, false); };
    var ctUp = document.getElementById('insp-ct-up');
    var ctFile = document.getElementById('insp-ct-file');
    var ctClr = document.getElementById('insp-ct-clr');
    if (ctUp && ctFile) {
      ctUp.onclick = function() { ctFile.click(); };
      ctFile.onchange = function() {
        var f = this.files && this.files[0]; this.value = '';
        if (!f || !TV.compressImageFile) return;
        TV.compressImageFile(f, 512, 0.78).then(function(dataUrl) {
          setItemFinish({ countertopSwatch: dataUrl }, true, false);
          if (TV.showToast) TV.showToast('Applied custom countertop swatch!');
        }).catch(function(err) { if (TV.showToast) TV.showToast(err && err.message || 'Could not load image'); });
      };
    }
    if (ctClr) ctClr.onclick = function() { setItemFinish({ countertopSwatch: '' }, true, false); };

    var sinkSel = document.getElementById('insp-fin-sink');
    if (sinkSel) sinkSel.onchange = function() { setItemFinish({ sink: this.value }, false, false); };
    var shTile = document.getElementById('insp-fin-shtile');
    if (shTile) shTile.onchange = function() { setItemFinish({ showerTile: this.value, showerTileTint: '', showerTileSwatch: '' }, true, false); };
    var shTint = document.getElementById('insp-fin-shtint');
    if (shTint) {
      shTint.oninput = function() { setItemFinish({ showerTileTint: this.value, showerTileSwatch: '' }, false, true); };
      shTint.onchange = function() { setItemFinish({ showerTileTint: this.value, showerTileSwatch: '' }, false, false); };
    }
    var shUp = document.getElementById('insp-sh-up');
    var shFile = document.getElementById('insp-sh-file');
    var shClr = document.getElementById('insp-sh-clr');
    if (shUp && shFile) {
      shUp.onclick = function() { shFile.click(); };
      shFile.onchange = function() {
        var f = this.files && this.files[0]; this.value = '';
        if (!f || !TV.compressImageFile) return;
        TV.compressImageFile(f, 512, 0.78).then(function(dataUrl) {
          setItemFinish({ showerTileSwatch: dataUrl }, true, false);
          if (TV.showToast) TV.showToast('Applied custom shower tile swatch!');
        }).catch(function(err) { if (TV.showToast) TV.showToast(err && err.message || 'Could not load image'); });
      };
    }
    if (shClr) shClr.onclick = function() { setItemFinish({ showerTileSwatch: '' }, true, false); };

    var shPan = document.getElementById('insp-fin-shpan');
    if (shPan) {
      shPan.oninput = function() { setItemFinish({ showerPan: this.value }, false, true); };
      shPan.onchange = function() { setItemFinish({ showerPan: this.value }, false, false); };
    }
    var shGlass = document.getElementById('insp-fin-shglass');
    if (shGlass) shGlass.onchange = function() { setItemFinish({ showerGlass: this.value }, false, false); };
    var porcSel = document.getElementById('insp-fin-porc');
    if (porcSel) porcSel.onchange = function() { setItemFinish({ porcelain: this.value }, false, false); };
    var appSel = document.getElementById('insp-fin-app');
    if (appSel) appSel.onchange = function() { setItemFinish({ appliance: this.value }, true, false); };
    var hwSel = document.getElementById('insp-fin-hw');
    if (hwSel) hwSel.onchange = function() { setItemFinish({ hardware: this.value }, false, false); };
    var matchHwBtn = document.getElementById('insp-match-hw');
    if (matchHwBtn && hwSel) {
      matchHwBtn.onclick = function() { matchAllHardware(hwSel.value); };
    }
    var feelSel = document.getElementById('insp-fin-feel');
    if (feelSel) feelSel.onchange = function() { setItemFinish({ primaryFeel: this.value }, false, false); };
    var frameSel = document.getElementById('insp-fin-frame');
    if (frameSel) frameSel.onchange = function() { setItemFinish({ frameFinish: this.value }, false, false); };

    // ---- Bind v35 Custom Photo 3D Parametric Tweaker & Legacy Box Upgrade ----
    var conv3dBtn = document.getElementById('insp-convert-3d');
    if (conv3dBtn && Catalog.inferLocalAnalysis) {
      conv3dBtn.onclick = function() {
        pushUndo();
        var inferred = Catalog.inferLocalAnalysis(item.name, { w: item.w, d: item.d, h: item.h }, item.colors && item.colors.primary);
        item.aiAnalysis = inferred;
        if (item.customDef) item.customDef.aiAnalysis = inferred;
        if (!item.referencePhoto && item.customDef && item.customDef.blueprint && item.customDef.blueprint.photoDataUrl) {
          item.referencePhoto = item.customDef.blueprint.photoDataUrl;
        }
        item.colors = Object.assign({}, item.colors || {}, {
          primary: inferred.colors.primaryHex,
          accent: inferred.colors.accentHex,
          wood: inferred.colors.legHex
        });
        rebuildItemMesh(item);
        updateSelectionHelper();
        renderInspector();
        notifyChanged();
        if (TV.showToast) TV.showToast('Upgraded "' + item.name + '" to sculpted 3D mesh!');
      };
    }

    function updateParametricAnalysis(patchFn) {
      if (!Catalog.normalizeAnalysis) return;
      pushUndo();
      var base = Catalog.normalizeAnalysis(item.aiAnalysis || (item.customDef && item.customDef.aiAnalysis) || {}, item, item.name);
      patchFn(base);
      if (base.category === 'sectional_left') base.style.chaiseSide = 'left';
      else if (base.category === 'sectional_right') base.style.chaiseSide = 'right';
      else base.style.chaiseSide = 'none';
      item.aiAnalysis = base;
      if (item.customDef) item.customDef.aiAnalysis = base;
      rebuildItemMesh(item);
      updateSelectionHelper();
      renderInspector();
      notifyChanged();
    }
    var p3Cat = document.getElementById('insp-p3d-cat');
    if (p3Cat) p3Cat.onchange = function() { var v = this.value; updateParametricAnalysis(function(a) { a.category = v; }); };
    var p3Seats = document.getElementById('insp-p3d-seats');
    if (p3Seats) p3Seats.onchange = function() { var v = Number(this.value) || 3; updateParametricAnalysis(function(a) { a.style.seatCount = v; }); };
    var p3Arm = document.getElementById('insp-p3d-arm');
    if (p3Arm) p3Arm.onchange = function() { var v = this.value; updateParametricAnalysis(function(a) { a.style.armStyle = v; }); };
    var p3Leg = document.getElementById('insp-p3d-leg');
    if (p3Leg) p3Leg.onchange = function() { var v = this.value; updateParametricAnalysis(function(a) { a.style.legStyle = v; }); };
    var p3Mat = document.getElementById('insp-p3d-mat');
    if (p3Mat) p3Mat.onchange = function() { var v = this.value; updateParametricAnalysis(function(a) { a.material = v; }); };

    ['insp-c1', 'insp-c2', 'insp-c3'].forEach(function(cid, idx) {
      var inp = document.getElementById(cid);
      if (!inp) return;
      var key = idx === 0 ? 'primary' : idx === 1 ? 'accent' : 'wood';
      inp.oninput = function() {
        item.colors[key] = this.value;
        rebuildItemMesh(item);
        updateSelectionHelper();
      };
      inp.onchange = function() { notifyChanged(); };
    });

    document.getElementById('insp-dup').onclick = function() { duplicateItem(item.id); };
    document.getElementById('insp-del').onclick = function() {
      if (isItemLocked(item)) { TV.History && TV.History.notifyLockedToast(); return; }
      removeItem(item.id);
    };
    document.getElementById('insp-undo').onclick = function() {
      if (TV.room && TV.room.isCustomRoom && TV.History) TV.History.undo(); else undo();
    };
    document.getElementById('insp-redo').onclick = function() {
      if (TV.room && TV.room.isCustomRoom && TV.History) TV.History.redo(); else redo();
    };
  }

  function matchAllHardware(metalKey) {
    var Fin = TV.Finishes;
    if (!Fin || !Fin.METALS[metalKey]) return 0;
    var count = 0;
    pushUndo();
    items.forEach(function(it) {
      if (!Fin.hasHardwareSlot(it)) return;
      it.finishes = Object.assign(Fin.normalizeItemFinishes(it), it.finishes || {}, { hardware: metalKey });
      it.colors = it.colors || {};
      it.colors.accent = Fin.METALS[metalKey].hex;
      rebuildItemMesh(it);
      count++;
    });
    if (selectedId) {
      updateSelectionHelper();
      renderInspector();
    }
    if (count > 0) notifyChanged();
    if (TV.showToast) {
      TV.showToast(count > 0
        ? ('Matched hardware on ' + count + ' fixture' + (count === 1 ? '' : 's') + ' to ' + Fin.METALS[metalKey].label)
        : ('No hardware fixtures placed yet — add a vanity, shower, or cabinet first'));
    }
    return count;
  }

  function rotateSelected(deltaDeg) {
    var item = getItemById(selectedId);
    if (!item) return;
    pushUndo();
    item.rotY = (((item.rotY || 0) + deltaDeg) % 360 + 360) % 360;
    clampAndSnapItem(item, item.x, item.z);
    syncItemTransform(item);
    updateSelectionHelper();
    rebuildDoorSwings();
    renderInspector();
    notifyChanged();
  }

  // ---- Build Furnish Sidebar UI (#tab-furnish) ----
  function renderCatalogGrid() {
    var grid = document.getElementById('furnish-grid');
    if (!grid) return;
    var q = searchTerm.trim().toLowerCase();
    var all = Catalog.getAllItems();
    var filtered = all.filter(function(it) {
      if (activeCat !== 'all' && it.cat !== activeCat) return false;
      if (q && it.name.toLowerCase().indexOf(q) === -1 && it.cat.indexOf(q) === -1) return false;
      return true;
    });

    if (!filtered.length) {
      grid.innerHTML = '<div style="grid-column:1/-1;font-size:11px;color:var(--muted);padding:10px 4px;text-align:center;">' +
        (activeCat === 'custom' ? 'No custom items saved yet. Import a link or photo in AI Studio!' : 'No items match your search.') +
      '</div>';
      return;
    }

    grid.innerHTML = '';
    filtered.forEach(function(it) {
      var btn = document.createElement('button');
      btn.className = 'catalog-card';
      var tag = it.mount === 'wall' ? 'Wall' : it.mount === 'ceiling' ? 'Ceiling' : (it.isCustom ? 'Custom' : '');
      btn.innerHTML =
        (tag ? '<span class="cc-tag">' + escHtml(tag) + '</span>' : '') +
        '<span class="cc-name">' + escHtml(it.name) + '</span>' +
        '<span class="cc-dims">' + Math.round(it.w) + '"×' + Math.round(it.d) + '"×' + Math.round(it.h) + '"</span>';
      btn.onclick = function() {
        var added = addItem({ catalogId: it.id });
        if (added && TV.showToast) TV.showToast('Placed ' + added.name + ' — drag to move');
      };
      grid.appendChild(btn);
    });
  }

  function renderLayoutList() {
    var wrap = document.getElementById('layout-list');
    if (!wrap) return;
    var dict = loadLayoutsDict();
    var names = Object.keys(dict);
    if (!names.length) {
      wrap.innerHTML = '<div style="font-size:10.5px;color:var(--muted);padding:4px 0;">No saved layouts yet.</div>';
      return;
    }
    wrap.innerHTML = '';
    names.forEach(function(name) {
      var row = document.createElement('div');
      row.className = 'layout-item';
      row.innerHTML = '<span class="li-name" title="' + escHtml(name) + '">' + escHtml(name) + '</span>';
      var loadBtn = document.createElement('button');
      loadBtn.textContent = 'Load';
      loadBtn.onclick = function() {
        if (loadLayoutObj(dict[name]) && TV.showToast) TV.showToast('Loaded "' + name + '"');
      };
      var delBtn = document.createElement('button');
      delBtn.className = 'li-del';
      delBtn.textContent = '×';
      delBtn.onclick = function() {
        delete dict[name];
        saveLayoutsDict(dict);
        renderLayoutList();
      };
      row.appendChild(loadBtn);
      row.appendChild(delBtn);
      wrap.appendChild(row);
    });
  }

  function syncLegacyCopyButton() {
    var wrap = document.getElementById('furnish-legacy-copy-wrap');
    var btn = document.getElementById('btn-copy-legacy-furn');
    if (!wrap || !btn) return;
    var proj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
    var isPorch2 = !!(proj && (proj.id === 'my-porch-v2' || proj.isPorchV2));
    var cnt = (TV.Projects && TV.Projects.getLegacyPorchItemCount) ? TV.Projects.getLegacyPorchItemCount() : 0;
    if (isPorch2 && cnt > 0) {
      wrap.style.display = 'block';
      btn.textContent = '📥 Copy Furniture From Legacy Porch (' + cnt + ')';
    } else if (isPorch2) {
      wrap.style.display = 'block';
      btn.textContent = '📥 Copy Furniture From Legacy Porch';
    } else {
      wrap.style.display = 'none';
    }
  }

  function syncPrefControls() {
    syncLegacyCopyButton();
    var s;
    if ((s = document.getElementById('tg-snap-wall'))) s.checked = prefs.snapWall;
    if ((s = document.getElementById('tg-snap-grid'))) s.checked = prefs.snapGrid;
    if ((s = document.getElementById('tg-door-swings'))) s.checked = prefs.showDoorSwings;
    if ((s = document.getElementById('tg-sill-warn'))) s.checked = prefs.showSillWarnings;
    if ((s = document.getElementById('sel-angle-snap'))) s.value = String(prefs.angleSnap);
    if ((s = document.getElementById('swing-french'))) s.value = prefs.frenchSwing;
    if ((s = document.getElementById('swing-masonite'))) s.value = prefs.masoniteSwing;
  }

  function mountFurnishTab() {
    var root = document.getElementById('tab-furnish');
    if (!root) return;

    var pillsHtml = Catalog.CATEGORIES.map(function(c) {
      return '<button class="cat-pill' + (c.id === activeCat ? ' active' : '') + '" data-cat="' + c.id + '">' + escHtml(c.label) + '</button>';
    }).join('');

    root.innerHTML =
      '<div class="section">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;">' +
          '<div class="section-title" style="margin:0;">3D Catalog (Exact Inches)</div>' +
          '<button class="mini-btn primary" id="furnish-photo-btn" style="flex:0 0 auto;padding:3px 7px;font-size:10px;">📷 Photo → 3D</button>' +
        '</div>' +
        '<div id="furnish-legacy-copy-wrap" style="display:none;margin-bottom:7px;">' +
          '<button class="mini-btn" id="btn-copy-legacy-furn" style="width:100%;font-size:10.5px;">📥 Copy Furniture From Legacy Porch</button>' +
        '</div>' +
        '<input type="text" class="search-input" id="furnish-search" placeholder="Search sofa, kitchen, cabinet, rug..." />' +
        '<div class="cat-pills" id="furnish-cats">' + pillsHtml + '</div>' +
        '<div class="catalog-grid" id="furnish-grid"></div>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">Snap &amp; Clearance Helpers</div>' +
        '<label class="toggle-row"><input type="checkbox" id="tg-snap-wall" />Snap to Walls (6" pull)</label>' +
        '<label class="toggle-row"><input type="checkbox" id="tg-snap-grid" />1" Grid Snap</label>' +
        '<label class="toggle-row"><input type="checkbox" id="tg-door-swings" />Door Swing Arcs</label>' +
        '<label class="toggle-row"><input type="checkbox" id="tg-sill-warn" />Window-Sill Warnings</label>' +
        '<div class="door-cfg-row"><label>Rotation Snap</label>' +
          '<select class="select-input" id="sel-angle-snap"><option value="0">Free (Off)</option><option value="15">15° Steps</option><option value="45">45° Steps</option></select>' +
        '</div>' +
        '<div class="door-cfg-row"><label>French Doors (-Z) Swing</label>' +
          '<select class="select-input" id="swing-french">' +
            '<option value="inswing">Inswing into House (Default)</option>' +
            '<option value="outswing-left">Outswing onto Porch (Left Leaf)</option>' +
            '<option value="outswing-both">Outswing onto Porch (Both Leaves)</option>' +
          '</select>' +
        '</div>' +
        '<div class="door-cfg-row"><label>Masonite Door (+X) Swing</label>' +
          '<select class="select-input" id="swing-masonite">' +
            '<option value="inswing">Inswing onto Porch (Right-Hand Default)</option>' +
            '<option value="outswing">Outswing Outside</option>' +
          '</select>' +
        '</div>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">Layouts &amp; History</div>' +
        '<div class="mini-row">' +
          '<button class="mini-btn" id="btn-undo" disabled>Undo</button>' +
          '<button class="mini-btn" id="btn-redo" disabled>Redo</button>' +
          '<button class="mini-btn danger" id="btn-clear-room">Clear</button>' +
        '</div>' +
        '<div class="mini-row" style="margin-top:8px;">' +
          '<input type="text" class="text-input" id="layout-name" placeholder="Layout name..." />' +
          '<button class="mini-btn primary" id="btn-save-layout" style="flex:0 0 auto;">Save</button>' +
        '</div>' +
        '<div class="layout-list" id="layout-list"></div>' +
        '<div class="mini-row" style="margin-top:6px;">' +
          '<button class="mini-btn" id="btn-export-json">Export JSON</button>' +
          '<button class="mini-btn" id="btn-import-json">Import JSON</button>' +
          '<input type="file" id="import-json-file" accept=".json,application/json" style="display:none;" />' +
        '</div>' +
      '</div>';

    var phBtn = document.getElementById('furnish-photo-btn');
    if (phBtn) {
      phBtn.addEventListener('click', function() {
        if (TV.switchTab) TV.switchTab('ai');
        var fi = document.getElementById('ai-file-input');
        if (fi) fi.click();
      });
    }
    var legCopyBtn = document.getElementById('btn-copy-legacy-furn');
    if (legCopyBtn) {
      legCopyBtn.addEventListener('click', function() {
        if (TV.Projects && TV.Projects.copyFurnitureFromLegacyPorch) {
          TV.Projects.copyFurnitureFromLegacyPorch();
          syncLegacyCopyButton();
        }
      });
    }
    document.getElementById('furnish-search').addEventListener('input', function() {
      searchTerm = this.value;
      renderCatalogGrid();
    });
    document.getElementById('furnish-cats').addEventListener('click', function(e) {
      var pill = e.target.closest('.cat-pill');
      if (!pill) return;
      activeCat = pill.getAttribute('data-cat');
      var all = this.querySelectorAll('.cat-pill');
      for (var i = 0; i < all.length; i++) all[i].classList.toggle('active', all[i] === pill);
      renderCatalogGrid();
    });

    syncPrefControls();
    document.getElementById('tg-snap-wall').addEventListener('change', function() { prefs.snapWall = this.checked; savePrefs(); });
    document.getElementById('tg-snap-grid').addEventListener('change', function() { prefs.snapGrid = this.checked; savePrefs(); });
    document.getElementById('tg-door-swings').addEventListener('change', function() {
      prefs.showDoorSwings = this.checked; savePrefs(); rebuildDoorSwings(); updateSelectionHelper(); renderInspector();
    });
    document.getElementById('tg-sill-warn').addEventListener('change', function() {
      prefs.showSillWarnings = this.checked; savePrefs(); updateSelectionHelper(); renderInspector();
    });
    document.getElementById('sel-angle-snap').addEventListener('change', function() {
      prefs.angleSnap = parseInt(this.value, 10) || 0; savePrefs();
    });
    document.getElementById('swing-french').addEventListener('change', function() {
      prefs.frenchSwing = this.value; savePrefs(); rebuildDoorSwings(); updateSelectionHelper(); renderInspector();
    });
    document.getElementById('swing-masonite').addEventListener('change', function() {
      prefs.masoniteSwing = this.value; savePrefs(); rebuildDoorSwings(); updateSelectionHelper(); renderInspector();
    });

    document.getElementById('btn-undo').addEventListener('click', undo);
    document.getElementById('btn-redo').addEventListener('click', redo);
    document.getElementById('btn-clear-room').addEventListener('click', function() {
      if (!items.length) return;
      clearAll();
      if (TV.showToast) TV.showToast('Cleared room (Undo available)');
    });
    document.getElementById('btn-save-layout').addEventListener('click', function() {
      var inp = document.getElementById('layout-name');
      saveNamedLayout(inp.value);
      inp.value = '';
    });
    document.getElementById('btn-export-json').addEventListener('click', function() {
      var data = JSON.stringify({
        app: 'Timms Vision',
        exportedAt: new Date().toISOString(),
        prefs: { frenchSwing: prefs.frenchSwing, masoniteSwing: prefs.masoniteSwing },
        items: cloneItemsState()
      }, null, 2);
      var blob = new Blob([data], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'timms-vision-layout.json';
      a.click();
      setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
    });
    document.getElementById('btn-import-json').addEventListener('click', function() {
      document.getElementById('import-json-file').click();
    });
    document.getElementById('import-json-file').addEventListener('change', function() {
      var f = this.files && this.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function() {
        try {
          var obj = JSON.parse(String(reader.result));
          if (loadLayoutObj(obj) && TV.showToast) TV.showToast('Imported layout JSON');
        } catch (err) {
          if (TV.showToast) TV.showToast('Invalid layout JSON file');
        }
      };
      reader.readAsText(f);
      this.value = '';
    });

    renderCatalogGrid();
    renderLayoutList();
  }

  var changeListeners = [];
  function notifyChanged(historyLabel) {
    if (TV.History && TV.History.commit && !(TV.History.isRestoring && TV.History.isRestoring())) {
      TV.History.commit(historyLabel || 'Edit Furniture');
    }
    for (var i = 0; i < changeListeners.length; i++) {
      try { changeListeners[i](); } catch (e) {}
    }
  }

  function loadProjectState(newItems, doorPrefs) {
    undoStack = [];
    redoStack = [];
    items = Array.isArray(newItems) ? JSON.parse(JSON.stringify(newItems)) : [];
    items.forEach(function(it) {
      var m = String(it.id || '').match(/(\d+)$/);
      if (m) nextUid = Math.max(nextUid, parseInt(m[1], 10) + 1);
    });
    if (doorPrefs) {
      if (doorPrefs.french) prefs.frenchSwing = doorPrefs.french;
      if (doorPrefs.masonite) prefs.masoniteSwing = doorPrefs.masonite;
      savePrefs();
      syncPrefControls();
    } else {
      syncLegacyCopyButton();
    }
    selectedId = null;
    rebuildAllMeshes();
  }

  mountFurnishTab();
  rebuildDoorSwings();
  if (TV.onFramingChange) TV.onFramingChange(rebuildDoorSwings);

  function unlockAllItems() {
    items.forEach(function(it) { if (it) it.locked = false; });
    renderInspector();
  }

  function deleteSelectedIfUnlocked() {
    if (!selectedId) return false;
    var item = getItemById(selectedId);
    if (!item) return false;
    if (isItemLocked(item)) {
      if (TV.History && TV.History.notifyLockedToast) TV.History.notifyLockedToast();
      return true;
    }
    removeItem(item.id);
    return true;
  }

  TV.Planner = {
    addItem: addItem,
    moveItem: function(idOrMatch, opts) { var res = moveItem(idOrMatch, opts); if (res) notifyChanged('Move Item'); return res; },
    removeItem: function(id) {
      var it = getItemById(id);
      if (it && isItemLocked(it)) {
        if (TV.History && TV.History.notifyLockedToast) TV.History.notifyLockedToast();
        return;
      }
      removeItem(id);
    },
    duplicateItem: duplicateItem,
    matchAllHardware: matchAllHardware,
    unlockAllItems: unlockAllItems,
    refreshInspector: renderInspector,
    deleteSelectedIfUnlocked: deleteSelectedIfUnlocked,
    clearAll: clearAll,
    selectItem: selectItem,
    reclampAll: function() {
      items.forEach(function(it) {
        clampAndSnapItem(it, it.x, it.z);
        syncItemTransform(it);
      });
      updateSelectionHelper();
      rebuildDoorSwings();
    },
    getItems: cloneItemsState,
    getSelectedId: function() { return selectedId; },
    pushUndo: pushUndo,
    undo: undo,
    redo: redo,
    refreshCatalog: renderCatalogGrid,
    onChange: function(fn) { if (typeof fn === 'function') changeListeners.push(fn); },
    loadProjectState: loadProjectState,
    getDoorSwings: function() { return { french: prefs.frenchSwing, masonite: prefs.masoniteSwing }; },
    setDoorSwings: function(opts) {
      if (opts && opts.french) prefs.frenchSwing = opts.french;
      if (opts && opts.masonite) prefs.masoniteSwing = opts.masonite;
      savePrefs();
      syncPrefControls();
      rebuildDoorSwings();
      updateSelectionHelper();
      renderInspector();
      notifyChanged();
    }
  };
})();
