(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.THREE) return;
  var THREE = TV.THREE;

  var SHARED_WALL_T = 4.5; // Real-world 2x4 stud wall + 2x 1/2" drywall
  var MAX_ROOMS = 6;

  var ROOM_PRESETS = [
    { id: 'walkin-closet', label: 'Walk-In Closet',  w: 72,  d: 96,  floorType: 'hardwood',   wallColor: '#ece8e0' },
    { id: 'water-closet',  label: 'Water Closet',    w: 42,  d: 66,  floorType: 'large-tile', wallColor: '#f2efe9' },
    { id: 'primary-bed',   label: 'Primary Bedroom', w: 168, d: 156, floorType: 'carpet',     wallColor: '#eeeae2' },
    { id: 'hallway',       label: 'Hallway',         w: 48,  d: 108, floorType: 'hardwood',   wallColor: '#f1efe9' },
    { id: 'dining-room',   label: 'Dining Room',     w: 144, d: 132, floorType: 'wide-plank', wallColor: '#ece7de' },
    { id: 'laundry-mud',   label: 'Laundry / Mudroom', w: 84, d: 72, floorType: 'tile',       wallColor: '#e9edf0' },
    { id: 'custom',        label: 'Custom Room',     w: 96,  d: 96,  floorType: 'hardwood',   wallColor: '#e9e6df' }
  ];

  // ---- Room Normalization (100% Backward-Compatible with Single-Room Projects) ----
  function makeRootFromSpec(spec) {
    var s = spec && typeof spec === 'object' ? spec : {};
    return {
      id: 'room-1',
      name: s.rootRoomName || 'Main Room',
      x: 0, z: 0,
      w: Math.max(36, Math.min(480, Number(s.w) || 144)),
      d: Math.max(36, Math.min(480, Number(s.d) || 120)),
      h: Math.max(72, Math.min(144, Number(s.h) || 96)),
      shape: s.shape === 'l-shape' ? 'l-shape' : 'rectangle',
      cutout: s.cutout ? JSON.parse(JSON.stringify(s.cutout)) : null,
      wallMaterial: s.wallMaterial || 'paint',
      wallColor: s.wallColor || '#e9e6df',
      wallSwatch: s.wallSwatch ? JSON.parse(JSON.stringify(s.wallSwatch)) : null,
      floorType: s.floorType || 'hardwood',
      floorColor: s.floorColor || '',
      floorSwatch: s.floorSwatch ? JSON.parse(JSON.stringify(s.floorSwatch)) : null,
      trimColor: s.trimColor || '#ffffff',
      trimFinishes: s.trimFinishes ? JSON.parse(JSON.stringify(s.trimFinishes)) : null,
      accentWall: s.accentWall ? JSON.parse(JSON.stringify(s.accentWall)) : null,
      openings: Array.isArray(s.openings) ? JSON.parse(JSON.stringify(s.openings)) : [],
      partitions: Array.isArray(s.partitions) ? JSON.parse(JSON.stringify(s.partitions)) : [],
      zones: Array.isArray(s.zones) ? JSON.parse(JSON.stringify(s.zones)) : [],
      attachedTo: null
    };
  }

  function normalizeRooms(spec) {
    var s = spec && typeof spec === 'object' ? spec : {};
    if (!Array.isArray(s.rooms) || s.rooms.length === 0) {
      return [makeRootFromSpec(s)];
    }
    return s.rooms.slice(0, MAX_ROOMS).map(function(r, idx) {
      var base = (idx === 0) ? makeRootFromSpec(s) : {
        id: 'room-' + (idx + 1), name: 'Room ' + (idx + 1),
        x: 0, z: 0, w: 96, d: 96, h: Number(s.h) || 96,
        shape: 'rectangle', cutout: null,
        wallMaterial: 'paint', wallColor: '#e9e6df', wallSwatch: null,
        floorType: 'hardwood', floorColor: '', floorSwatch: null,
        trimColor: '#ffffff', trimFinishes: null, accentWall: null,
        openings: [], partitions: [], zones: [], attachedTo: null
      };
      var merged = Object.assign({}, base, r || {});
      merged.id = String(merged.id || ('room-' + (idx + 1)));
      merged.name = String(merged.name || (idx === 0 ? 'Main Room' : ('Room ' + (idx + 1)))).slice(0, 36);
      merged.x = Number(merged.x) || 0;
      merged.z = Number(merged.z) || 0;
      merged.w = Math.max(36, Math.min(480, Number(merged.w) || 96));
      merged.d = Math.max(36, Math.min(480, Number(merged.d) || 96));
      merged.h = Math.max(72, Math.min(144, Number(merged.h) || 96));
      if (!Array.isArray(merged.openings)) merged.openings = [];
      if (!Array.isArray(merged.partitions)) merged.partitions = [];
      if (!Array.isArray(merged.zones)) merged.zones = [];
      return merged;
    });
  }

  function isMultiRoom(spec) {
    return !!(spec && Array.isArray(spec.rooms) && spec.rooms.length >= 2);
  }

  function getActiveRoomId(spec) {
    var rooms = normalizeRooms(spec);
    var aid = spec && spec.activeRoomId;
    if (aid && rooms.some(function(r) { return r.id === aid; })) return aid;
    return rooms[0].id;
  }

  function getActiveRoom(spec) {
    var rooms = normalizeRooms(spec);
    var aid = getActiveRoomId(spec);
    for (var i = 0; i < rooms.length; i++) {
      if (rooms[i].id === aid) return rooms[i];
    }
    return rooms[0];
  }

  // Keep single-room top-level fields synced with rooms[0] so v27/v29/v30 stay 100% compatible
  function syncRootToSpec(spec) {
    if (!spec || !Array.isArray(spec.rooms) || !spec.rooms.length) return spec;
    var r0 = spec.rooms[0];
    spec.w = r0.w; spec.d = r0.d; spec.h = r0.h;
    spec.shape = r0.shape || 'rectangle';
    spec.cutout = r0.cutout || null;
    spec.wallMaterial = r0.wallMaterial || 'paint';
    spec.wallColor = r0.wallColor || '#e9e6df';
    spec.wallSwatch = r0.wallSwatch || null;
    spec.floorType = r0.floorType || 'hardwood';
    spec.floorColor = r0.floorColor || '';
    spec.floorSwatch = r0.floorSwatch || null;
    spec.trimColor = r0.trimColor || '#ffffff';
    spec.trimFinishes = r0.trimFinishes || null;
    spec.accentWall = r0.accentWall || null;
    spec.openings = r0.openings || [];
    spec.partitions = r0.partitions || [];
    spec.zones = r0.zones || [];
    return spec;
  }

  function getRoomRect(r) {
    return {
      xMin: r.x - r.w / 2, xMax: r.x + r.w / 2,
      zMin: r.z - r.d / 2, zMax: r.z + r.d / 2
    };
  }

  function getRoomCutoutRect(r) {
    if (!r || r.shape !== 'l-shape') return null;
    var cutW = Math.max(24, Math.min(r.w - 36, Number(r.cutout && r.cutout.w) || Math.round(r.w * 0.36)));
    var cutD = Math.max(24, Math.min(r.d - 36, Number(r.cutout && r.cutout.d) || Math.round(r.d * 0.38)));
    var corner = (r.cutout && ['back-right', 'back-left', 'front-right', 'front-left'].indexOf(r.cutout.corner) >= 0) ? r.cutout.corner : 'back-right';
    var xMin = r.x - r.w / 2, xMax = r.x + r.w / 2;
    var zMin = r.z - r.d / 2, zMax = r.z + r.d / 2;
    if (corner === 'back-right')  return { corner: corner, xMin: xMax - cutW, xMax: xMax, zMin: zMin, zMax: zMin + cutD };
    if (corner === 'back-left')   return { corner: corner, xMin: xMin, xMax: xMin + cutW, zMin: zMin, zMax: zMin + cutD };
    if (corner === 'front-right') return { corner: corner, xMin: xMax - cutW, xMax: xMax, zMin: zMax - cutD, zMax: zMax };
    return { corner: corner, xMin: xMin, xMax: xMin + cutW, zMin: zMax - cutD, zMax: zMax };
  }

  function getRoomPolyAndWalls(r) {
    var x0 = r.x - r.w / 2, x1 = r.x + r.w / 2;
    var z0 = r.z - r.d / 2, z1 = r.z + r.d / 2;
    var cut = getRoomCutoutRect(r);
    if (!cut) {
      return {
        poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]],
        walls: [
          { name: 'back',  len: r.w, rotY: 0,            pos: [r.x, 0, z0], axis: 'x', coord: z0, s0: x0, s1: x1 },
          { name: 'front', len: r.w, rotY: Math.PI,      pos: [r.x, 0, z1], axis: 'x', coord: z1, s0: x0, s1: x1 },
          { name: 'left',  len: r.d, rotY: Math.PI / 2,  pos: [x0, 0, r.z], axis: 'z', coord: x0, s0: z0, s1: z1 },
          { name: 'right', len: r.d, rotY: -Math.PI / 2, pos: [x1, 0, r.z], axis: 'z', coord: x1, s0: z0, s1: z1 }
        ]
      };
    }
    var cw = cut.xMax - cut.xMin, cd = cut.zMax - cut.zMin;
    if (cut.corner === 'back-right') {
      return {
        poly: [[x0, z0], [cut.xMin, z0], [cut.xMin, cut.zMax], [x1, cut.zMax], [x1, z1], [x0, z1]],
        walls: [
          { name: 'back',  len: r.w - cw, rotY: 0,            pos: [x0 + (r.w - cw) / 2, 0, z0], axis: 'x', coord: z0, s0: x0, s1: cut.xMin },
          { name: 'cut-z', len: cd,       rotY: -Math.PI / 2, pos: [cut.xMin, 0, z0 + cd / 2],  axis: 'z', coord: cut.xMin, s0: z0, s1: cut.zMax },
          { name: 'cut-x', len: cw,       rotY: 0,            pos: [cut.xMin + cw / 2, 0, cut.zMax], axis: 'x', coord: cut.zMax, s0: cut.xMin, s1: x1 },
          { name: 'right', len: r.d - cd, rotY: -Math.PI / 2, pos: [x1, 0, cut.zMax + (r.d - cd) / 2], axis: 'z', coord: x1, s0: cut.zMax, s1: z1 },
          { name: 'front', len: r.w,      rotY: Math.PI,      pos: [r.x, 0, z1], axis: 'x', coord: z1, s0: x0, s1: x1 },
          { name: 'left',  len: r.d,      rotY: Math.PI / 2,  pos: [x0, 0, r.z], axis: 'z', coord: x0, s0: z0, s1: z1 }
        ]
      };
    }
    if (cut.corner === 'back-left') {
      return {
        poly: [[cut.xMax, z0], [x1, z0], [x1, z1], [x0, z1], [x0, cut.zMax], [cut.xMax, cut.zMax]],
        walls: [
          { name: 'back',  len: r.w - cw, rotY: 0,            pos: [cut.xMax + (r.w - cw) / 2, 0, z0], axis: 'x', coord: z0, s0: cut.xMax, s1: x1 },
          { name: 'right', len: r.d,      rotY: -Math.PI / 2, pos: [x1, 0, r.z], axis: 'z', coord: x1, s0: z0, s1: z1 },
          { name: 'front', len: r.w,      rotY: Math.PI,      pos: [r.x, 0, z1], axis: 'x', coord: z1, s0: x0, s1: x1 },
          { name: 'left',  len: r.d - cd, rotY: Math.PI / 2,  pos: [x0, 0, cut.zMax + (r.d - cd) / 2], axis: 'z', coord: x0, s0: cut.zMax, s1: z1 },
          { name: 'cut-x', len: cw,       rotY: 0,            pos: [x0 + cw / 2, 0, cut.zMax], axis: 'x', coord: cut.zMax, s0: x0, s1: cut.xMax },
          { name: 'cut-z', len: cd,       rotY: Math.PI / 2,  pos: [cut.xMax, 0, z0 + cd / 2], axis: 'z', coord: cut.xMax, s0: z0, s1: cut.zMax }
        ]
      };
    }
    if (cut.corner === 'front-right') {
      return {
        poly: [[x0, z0], [x1, z0], [x1, cut.zMin], [cut.xMin, cut.zMin], [cut.xMin, z1], [x0, z1]],
        walls: [
          { name: 'back',  len: r.w,      rotY: 0,            pos: [r.x, 0, z0], axis: 'x', coord: z0, s0: x0, s1: x1 },
          { name: 'right', len: r.d - cd, rotY: -Math.PI / 2, pos: [x1, 0, z0 + (r.d - cd) / 2], axis: 'z', coord: x1, s0: z0, s1: cut.zMin },
          { name: 'cut-x', len: cw,       rotY: Math.PI,      pos: [cut.xMin + cw / 2, 0, cut.zMin], axis: 'x', coord: cut.zMin, s0: cut.xMin, s1: x1 },
          { name: 'cut-z', len: cd,       rotY: -Math.PI / 2, pos: [cut.xMin, 0, cut.zMin + cd / 2], axis: 'z', coord: cut.xMin, s0: cut.zMin, s1: z1 },
          { name: 'front', len: r.w - cw, rotY: Math.PI,      pos: [x0 + (r.w - cw) / 2, 0, z1], axis: 'x', coord: z1, s0: x0, s1: cut.xMin },
          { name: 'left',  len: r.d,      rotY: Math.PI / 2,  pos: [x0, 0, r.z], axis: 'z', coord: x0, s0: z0, s1: z1 }
        ]
      };
    }
    return {
      poly: [[x0, z0], [x1, z0], [x1, z1], [cut.xMax, z1], [cut.xMax, cut.zMin], [x0, cut.zMin]],
      walls: [
        { name: 'back',  len: r.w,      rotY: 0,            pos: [r.x, 0, z0], axis: 'x', coord: z0, s0: x0, s1: x1 },
        { name: 'right', len: r.d,      rotY: -Math.PI / 2, pos: [x1, 0, r.z], axis: 'z', coord: x1, s0: z0, s1: z1 },
        { name: 'front', len: r.w - cw, rotY: Math.PI,      pos: [cut.xMax + (r.w - cw) / 2, 0, z1], axis: 'x', coord: z1, s0: cut.xMax, s1: x1 },
        { name: 'cut-z', len: cd,       rotY: Math.PI / 2,  pos: [cut.xMax, 0, cut.zMin + cd / 2], axis: 'z', coord: cut.xMax, s0: cut.zMin, s1: z1 },
        { name: 'cut-x', len: cw,       rotY: Math.PI,      pos: [x0 + cw / 2, 0, cut.zMin], axis: 'x', coord: cut.zMin, s0: x0, s1: cut.xMax },
        { name: 'left',  len: r.d - cd, rotY: Math.PI / 2,  pos: [x0, 0, z0 + (r.d - cd) / 2], axis: 'z', coord: x0, s0: z0, s1: cut.zMin }
      ]
    };
  }

  function getSuiteBounds(rooms) {
    var list = Array.isArray(rooms) && rooms.length ? rooms : [{ x: 0, z: 0, w: 144, d: 120, h: 96 }];
    var xMin = 1e9, xMax = -1e9, zMin = 1e9, zMax = -1e9, maxH = 96;
    list.forEach(function(r) {
      xMin = Math.min(xMin, r.x - r.w / 2);
      xMax = Math.max(xMax, r.x + r.w / 2);
      zMin = Math.min(zMin, r.z - r.d / 2);
      zMax = Math.max(zMax, r.z + r.d / 2);
      maxH = Math.max(maxH, r.h || 96);
    });
    return { xMin: xMin, xMax: xMax, zMin: zMin, zMax: zMax, w: xMax - xMin, d: zMax - zMin, maxH: maxH };
  }

  function pointInRoom(r, x, z, pad) {
    pad = pad || 0;
    if (x < r.x - r.w / 2 - pad || x > r.x + r.w / 2 + pad || z < r.z - r.d / 2 - pad || z > r.z + r.d / 2 + pad) return false;
    var cut = getRoomCutoutRect(r);
    if (cut && x > cut.xMin + 0.5 && x < cut.xMax - 0.5 && z > cut.zMin + 0.5 && z < cut.zMax - 0.5) return false;
    return true;
  }

  function findRoomAt(rooms, x, z) {
    if (!Array.isArray(rooms) || !rooms.length) return null;
    for (var i = 0; i < rooms.length; i++) {
      if (pointInRoom(rooms[i], x, z, 0.25)) return rooms[i];
    }
    // Nearest room center fallback (e.g. while crossing a 4.5" shared doorway threshold)
    var best = rooms[0], bestD = 1e9;
    for (var j = 0; j < rooms.length; j++) {
      var r = rooms[j];
      var dx = Math.max(0, Math.abs(x - r.x) - r.w / 2);
      var dz = Math.max(0, Math.abs(z - r.z) - r.d / 2);
      var dist = Math.hypot(dx, dz);
      if (dist < bestD) { bestD = dist; best = r; }
    }
    return best;
  }

  // ---- Overlap Prevention & Attachment Math ----
  function computeAttachedOrigin(host, side, nw, nd, align, slideOffset) {
    var off = Number(slideOffset) || 0;
    var cx = host.x, cz = host.z;
    if (side === 'east') {
      cx = host.x + host.w / 2 + SHARED_WALL_T + nw / 2;
      if (align === 'start') cz = host.z - host.d / 2 + nd / 2 + off;
      else if (align === 'end') cz = host.z + host.d / 2 - nd / 2 + off;
      else cz = host.z + off;
    } else if (side === 'west') {
      cx = host.x - host.w / 2 - SHARED_WALL_T - nw / 2;
      if (align === 'start') cz = host.z - host.d / 2 + nd / 2 + off;
      else if (align === 'end') cz = host.z + host.d / 2 - nd / 2 + off;
      else cz = host.z + off;
    } else if (side === 'north') {
      cz = host.z - host.d / 2 - SHARED_WALL_T - nd / 2;
      if (align === 'start') cx = host.x - host.w / 2 + nw / 2 + off;
      else if (align === 'end') cx = host.x + host.w / 2 - nw / 2 + off;
      else cx = host.x + off;
    } else {
      // south
      cz = host.z + host.d / 2 + SHARED_WALL_T + nd / 2;
      if (align === 'start') cx = host.x - host.w / 2 + nw / 2 + off;
      else if (align === 'end') cx = host.x + host.w / 2 - nw / 2 + off;
      else cx = host.x + off;
    }
    return { x: +cx.toFixed(2), z: +cz.toFixed(2) };
  }

  function findOverlap(rooms, cand, ignoreId) {
    var c0x = cand.x - cand.w / 2, c1x = cand.x + cand.w / 2;
    var c0z = cand.z - cand.d / 2, c1z = cand.z + cand.d / 2;
    for (var i = 0; i < rooms.length; i++) {
      var r = rooms[i];
      if (r.id === ignoreId) continue;
      var r0x = r.x - r.w / 2 - 0.5, r1x = r.x + r.w / 2 + 0.5;
      var r0z = r.z - r.d / 2 - 0.5, r1z = r.z + r.d / 2 + 0.5;
      if (c0x < r1x && c1x > r0x && c0z < r1z && c1z > r0z) {
        return r;
      }
    }
    return null;
  }

  // ---- Shared-Wall Welding Detection ----
  // Returns array of welded shared walls:
  // { id, axis: 'x'|'z', roomA, wallA, coordA, roomB, wallB, coordB, s0, s1, thickness }
  function detectSharedWalls(rooms) {
    var shared = [];
    if (!Array.isArray(rooms) || rooms.length < 2) return shared;
    var roomWalls = rooms.map(function(r) { return { room: r, walls: getRoomPolyAndWalls(r).walls }; });

    for (var i = 0; i < roomWalls.length; i++) {
      for (var j = i + 1; j < roomWalls.length; j++) {
        var A = roomWalls[i], B = roomWalls[j];
        A.walls.forEach(function(wA) {
          B.walls.forEach(function(wB) {
            if (wA.axis !== wB.axis) return;
            // Must face opposite directions!
            var nAx = Math.sin(wA.rotY), nAz = Math.cos(wA.rotY);
            var nBx = Math.sin(wB.rotY), nBz = Math.cos(wB.rotY);
            if (nAx * nBx + nAz * nBz > -0.5) return;

            var gap = Math.abs(wA.coord - wB.coord);
            if (gap > SHARED_WALL_T + 1.2) return;
            // Check that the two walls are back-to-back (not facing each other across the room)
            var midPerpA = wA.axis === 'z' ? (wB.coord - wA.coord) * nAx : (wB.coord - wA.coord) * nAz;
            if (midPerpA > 0.5) return;

            var ov0 = Math.max(wA.s0, wB.s0);
            var ov1 = Math.min(wA.s1, wB.s1);
            if (ov1 - ov0 < 12) return;

            shared.push({
              id: A.room.id + ':' + wA.name + '<->' + B.room.id + ':' + wB.name,
              axis: wA.axis,
              roomA: A.room, wallA: wA, coordA: wA.coord,
              roomB: B.room, wallB: wB, coordB: wB.coord,
              s0: ov0, s1: ov1,
              thickness: Math.max(0.5, gap)
            });
          });
        });
      }
    }
    return shared;
  }

  function isOpeningPassThrough(type) {
    return type === 'door' || type === 'pocket-door' || type === 'french-door' || type === 'archway';
  }

  // ---- Multi-Room 3D Scene Builder ----
  function buildMultiRoomScene(parentGroup, roomSpec, h) {
    // helpers h: { getFloorTex, getWallTex, getSwatchTex, matHandle, addSwingArc, addZoneLabel, customEditTargets }
    var rooms = normalizeRooms(roomSpec);
    var sharedWalls = detectSharedWalls(rooms);
    var CS = TV.ConstructionStack;
    var Fin = TV.Finishes;
    var allCustomWalls = [];
    var backWallObj = null;

    // Collect every opening across all rooms and mirror any pass-through opening onto the touching shared wall!
    var openingsByRoomWall = {}; // key: roomId + ':' + wallName -> [{ op, idx, roomId, lay, isMirror, sharedRec }]
    var roomWallMeta = {};

    rooms.forEach(function(r) {
      var pw = getRoomPolyAndWalls(r);
      r._poly = pw.poly;
      r._walls = pw.walls;
      pw.walls.forEach(function(ws) {
        roomWallMeta[r.id + ':' + ws.name] = { room: r, ws: ws };
        allCustomWalls.push({
          roomId: r.id,
          name: ws.name,
          len: ws.len,
          rotY: ws.rotY,
          x: ws.pos[0],
          z: ws.pos[2]
        });
      });
    });

    function layoutOp(op, wallLen, ch) {
      var ow = Math.max(18, Math.min(wallLen - 8, Number(op.w) || (op.type === 'french-door' ? 64 : op.type === 'archway' ? 54 : op.type === 'window' ? 36 : 30)));
      var oh = Math.max(24, Math.min(ch - 6, Number(op.h) || (op.type === 'window' ? 48 : 80)));
      var sy = op.type === 'window' ? Math.max(12, Math.min(ch - oh - 4, Number(op.sillY !== undefined ? op.sillY : 32))) : 0;
      var maxOff = Math.max(0, wallLen / 2 - ow / 2 - 3);
      var ox = Math.max(-maxOff, Math.min(maxOff, Number(op.offset) || 0));
      return { ow: ow, oh: oh, sy: sy, ox: ox, maxOff: maxOff };
    }

    function wallLocalToWorldAlong(ws, ox) {
      var tx = Math.cos(ws.rotY), tz = -Math.sin(ws.rotY);
      return ws.axis === 'x' ? (ws.pos[0] + ox * tx) : (ws.pos[2] + ox * tz);
    }

    function worldAlongToWallLocal(ws, worldVal) {
      var tx = Math.cos(ws.rotY), tz = -Math.sin(ws.rotY);
      if (ws.axis === 'x') return (worldVal - ws.pos[0]) * (tx >= 0 ? 1 : -1);
      return (worldVal - ws.pos[2]) * (tz >= 0 ? 1 : -1);
    }

    // Pass 1: Register native openings, detect shared-wall mirrors & collect deduplicated shared-wall openings
    var sharedOpsByWallId = {};
    rooms.forEach(function(r) {
      (r.openings || []).forEach(function(op, idx) {
        var key = r.id + ':' + op.wall;
        var meta = roomWallMeta[key];
        if (!meta) return;
        var lay = layoutOp(op, meta.ws.len, r.h);
        var worldCtr = wallLocalToWorldAlong(meta.ws, lay.ox);

        // Check if this opening lies on a welded shared wall
        var hitShared = null;
        var otherRoom = null, otherWall = null;
        for (var si = 0; si < sharedWalls.length; si++) {
          var sw = sharedWalls[si];
          if (sw.roomA.id === r.id && sw.wallA.name === op.wall) {
            if (worldCtr - lay.ow / 2 >= sw.s0 - 1 && worldCtr + lay.ow / 2 <= sw.s1 + 1) {
              hitShared = sw; otherRoom = sw.roomB; otherWall = sw.wallB; break;
            }
          } else if (sw.roomB.id === r.id && sw.wallB.name === op.wall) {
            if (worldCtr - lay.ow / 2 >= sw.s0 - 1 && worldCtr + lay.ow / 2 <= sw.s1 + 1) {
              hitShared = sw; otherRoom = sw.roomA; otherWall = sw.wallA; break;
            }
          }
        }

        (openingsByRoomWall[key] = openingsByRoomWall[key] || []).push({
          op: op, idx: idx, roomId: r.id, lay: lay, isMirror: false, sharedRec: hitShared, otherRoom: otherRoom
        });

        // Register once for the single deduplicated welded shared-wall stud framing
        if (hitShared && isOpeningPassThrough(op.type)) {
          var midS = (hitShared.s0 + hitShared.s1) / 2;
          // Three.js rotY = PI/2 maps local +X -> world -Z, rotY = 0 maps local +X -> world +X
          var locCtr = hitShared.axis === 'z' ? -(worldCtr - midS) : (worldCtr - midS);
          var sList = (sharedOpsByWallId[hitShared.id] = sharedOpsByWallId[hitShared.id] || []);
          var dup = sList.some(function(ex) { return Math.abs((ex.x0 + ex.x1) / 2 - locCtr) < 4; });
          if (!dup) {
            sList.push({
              x0: locCtr - lay.ow / 2,
              x1: locCtr + lay.ow / 2,
              y0: lay.sy,
              y1: lay.sy + lay.oh,
              isNotch: lay.sy <= 0.01,
              type: op.type
            });
          }
        }

        // Mirror pass-through cutout onto the adjacent room's touching wall!
        if (hitShared && otherRoom && otherWall && isOpeningPassThrough(op.type)) {
          var oKey = otherRoom.id + ':' + otherWall.name;
          var otherOx = worldAlongToWallLocal(otherWall, worldCtr);
          var otherLay = { ow: lay.ow, oh: Math.min(lay.oh, otherRoom.h - 6), sy: lay.sy, ox: otherOx, maxOff: Math.max(0, otherWall.len / 2 - lay.ow / 2 - 3) };
          (openingsByRoomWall[oKey] = openingsByRoomWall[oKey] || []).push({
            op: op, idx: -1, roomId: otherRoom.id, lay: otherLay, isMirror: true, sharedRec: hitShared, otherRoom: r
          });
        }
      });
    });

    // Pass 1.5: Continuous Whole-Suite Floor Joists & Exterior Perimeter Rim Joists (strictly clamped to suite footprint)
    if (CS && CS.buildSuiteJoists) {
      CS.buildSuiteJoists(parentGroup, rooms, sharedWalls, roomSpec);
    }

    var mWinGlass = new THREE.MeshLambertMaterial({ color: 0xbfe6ff, emissive: 0x7dd3fc, emissiveIntensity: 0.2, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
    var mPick = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    var activeRoomId = getActiveRoomId(roomSpec);

    // Pass 2: Build each room's Floor, Walls, Openings, Thresholds & Partitions
    rooms.forEach(function(r, rIdx) {
      var rGrp = new THREE.Group();
      rGrp.name = 'multi-room-' + r.id;
      rGrp.userData.roomId = r.id;

      var wallCol = /^#[0-9a-fA-F]{6}$/.test(String(r.wallColor || '')) ? r.wallColor : '#e9e6df';
      var trimCol = /^#[0-9a-fA-F]{6}$/.test(String(r.trimColor || '')) ? r.trimColor : '#ffffff';
      var floorType = r.floorType || 'hardwood';
      var floorCol = /^#[0-9a-fA-F]{6}$/.test(String(r.floorColor || '')) ? r.floorColor : '';
      var wallMatType = r.wallMaterial || 'paint';
      var accent = (r.accentWall && r.accentWall.wall && /^#[0-9a-fA-F]{6}$/.test(String(r.accentWall.color || ''))) ? r.accentWall : null;

      var trimFin = Fin ? Fin.normalizeTrimFinishes(r) : {
        trimColor: trimCol, trimStyle: 'painted',
        doorColor: '#f8fafc', doorStyle: 'painted',
        windowFrameColor: trimCol, windowFrameStyle: 'painted'
      };
      var mBase = Fin ? Fin.makeTrimMat(trimFin.trimColor, trimFin.trimStyle, THREE.FrontSide) : new THREE.MeshLambertMaterial({ color: trimCol, side: THREE.FrontSide });
      var mTrim3D = Fin ? Fin.makeTrimMat(trimFin.trimColor, trimFin.trimStyle) : new THREE.MeshLambertMaterial({ color: trimCol });
      var mWinFrame = Fin ? Fin.makeTrimMat(trimFin.windowFrameColor, trimFin.windowFrameStyle) : mTrim3D;
      var mDoorSlab = Fin ? Fin.makeTrimMat(trimFin.doorColor, trimFin.doorStyle, THREE.DoubleSide) : new THREE.MeshLambertMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });

      var floorTex = (r.floorSwatch && r.floorSwatch.img) ? h.getSwatchTex(r.floorSwatch, 'inch') : h.getFloorTex(floorType, floorCol);

      // Per-Room Floor Assembly Layers: Subfloor + Per-Room Underlayment (e.g. Ditra vs None) + Finished Floor!
      var finFloorY = 0;
      if (CS && CS.buildRoomFloorLayers) {
        var rmMetrics = CS.buildRoomFloorLayers(rGrp, r, roomSpec, floorTex);
        finFloorY = rmMetrics ? rmMetrics.finishTopY : 0;
      } else {
        var rootFinY = (CS && CS.getFinishedFloorTopY) ? CS.getFinishedFloorTopY(roomSpec) : 0.75;
        finFloorY = rootFinY;
        var fShape = new THREE.Shape();
        fShape.moveTo(r._poly[0][0], r._poly[0][1]);
        for (var pi = 1; pi < r._poly.length; pi++) fShape.lineTo(r._poly[pi][0], r._poly[pi][1]);
        fShape.closePath();
        var finSlab = new THREE.Mesh(
          new THREE.ExtrudeGeometry(fShape, { depth: Math.max(0.25, finFloorY), bevelEnabled: false }),
          new THREE.MeshLambertMaterial({ map: floorTex })
        );
        finSlab.rotation.x = Math.PI / 2;
        finSlab.position.y = finFloorY;
        finSlab.receiveShadow = true;
        finSlab.userData.isRoomFloor = true;
        finSlab.userData.roomId = r.id;
        finSlab.name = 'cs-finishedFloor';
        rGrp.add(finSlab);
      }

      // Tag all floor meshes in rGrp with roomId for 3D click-to-select-room
      rGrp.traverse(function(n) {
        if (n.isMesh && n.userData && n.userData.isRoomFloor) n.userData.roomId = r.id;
      });

      function wallMatFor(wName) {
        var isAcc = !!(accent && accent.wall === wName);
        var col = isAcc ? accent.color : wallCol;
        var matType = (isAcc && accent.material) ? accent.material : wallMatType;
        var sw = isAcc ? (accent.swatch || null) : (r.wallSwatch || null);
        var wTex = (sw && sw.img) ? h.getSwatchTex(sw, 'inch') : h.getWallTex(matType, col, r.h, 'inch');
        return wTex
          ? new THREE.MeshLambertMaterial({ map: wTex, side: THREE.FrontSide })
          : new THREE.MeshLambertMaterial({ color: col, side: THREE.FrontSide });
      }

      // Build each wall of room r
      r._walls.forEach(function(ws) {
        var wg = new THREE.Group();
        wg.position.set(ws.pos[0], 0, ws.pos[2]);
        wg.rotation.y = ws.rotY;
        var hl = ws.len / 2;
        var key = r.id + ':' + ws.name;
        var recs = openingsByRoomWall[key] || [];

        var accepted = [];
        recs.forEach(function(rec) {
          var L = rec.lay;
          var topYM = rec.op.alignHeaderToLaser ? Math.min(r.h - 4, Math.max(L.sy + L.oh, 84)) : (L.sy + L.oh);
          var rect = { x0: L.ox - L.ow / 2, x1: L.ox + L.ow / 2, y0: L.sy, y1: topYM, isNotch: L.sy <= 0.01, type: rec.op.type, alignHeaderToLaser: !!rec.op.alignHeaderToLaser };
          var clash = accepted.some(function(a) {
            return rect.x0 < a.x1 + 0.5 && rect.x1 > a.x0 - 0.5 && rect.y0 < a.y1 + 0.5 && rect.y1 > a.y0 - 0.5;
          });
          if (!clash) accepted.push(rect);
        });
        var notches = accepted.filter(function(a) { return a.isNotch; }).sort(function(a, b) { return a.x0 - b.x0; });
        var holes = accepted.filter(function(a) { return !a.isNotch; });

        var wShape = new THREE.Shape();
        wShape.moveTo(-hl, 0);
        notches.forEach(function(n) {
          wShape.lineTo(n.x0, 0);
          wShape.lineTo(n.x0, n.y1);
          wShape.lineTo(n.x1, n.y1);
          wShape.lineTo(n.x1, 0);
        });
        wShape.lineTo(hl, 0);
        wShape.lineTo(hl, r.h);
        wShape.lineTo(-hl, r.h);
        holes.forEach(function(hr) {
          var hp = new THREE.Path();
          hp.moveTo(hr.x0, hr.y0);
          hp.lineTo(hr.x1, hr.y0);
          hp.lineTo(hr.x1, hr.y1);
          hp.lineTo(hr.x0, hr.y1);
          wShape.holes.push(hp);
        });

        // Layer 1 & 2 for EVERY room: interior substrate on THIS room's side + exterior-only stud framing (shared intervals framed ONCE in Pass 3!)
        if (CS && CS.addRoomWallSubstrateAndExteriorFraming) {
          var shLocals = [];
          sharedWalls.forEach(function(sw) {
            if ((sw.roomA.id === r.id && sw.wallA.name === ws.name) || (sw.roomB.id === r.id && sw.wallB.name === ws.name)) {
              var la = worldAlongToWallLocal(ws, sw.s0);
              var lb = worldAlongToWallLocal(ws, sw.s1);
              shLocals.push([Math.min(la, lb), Math.max(la, lb)]);
            }
          });
          CS.addRoomWallSubstrateAndExteriorFraming(wg, r, ws.name, ws.len, r.h, wShape, accepted, shLocals, roomSpec);
        }

        // Layer 3: Wall Finish Surface + Baseboard + Crown
        var gWallFin = new THREE.Group();
        gWallFin.name = 'cs-wallFinish';
        var wallMesh = new THREE.Mesh(new THREE.ShapeGeometry(wShape), wallMatFor(ws.name));
        wallMesh.userData.isRoomWall = ws.name;
        wallMesh.userData.roomId = r.id;
        gWallFin.add(wallMesh);

        var cursor = -hl;
        var segs = [];
        notches.forEach(function(n) { segs.push([cursor, n.x0]); cursor = n.x1; });
        segs.push([cursor, hl]);
        var mWallBase = mBase.clone();
        segs.forEach(function(sg) {
          var sl = sg[1] - sg[0];
          if (sl <= 0.3) return;
          var bb = new THREE.Mesh(new THREE.PlaneGeometry(sl, 4.5), mWallBase);
          bb.position.set((sg[0] + sg[1]) / 2, finFloorY + 2.25, 0.14);
          gWallFin.add(bb);
        });
        var cr = new THREE.Mesh(new THREE.PlaneGeometry(ws.len, 2.5), mWallBase);
        cr.position.set(0, r.h - 1.25, 0.14);
        gWallFin.add(cr);
        wg.add(gWallFin);

        // Openings (native + mirrored shared-wall casing!)
        recs.forEach(function(rec) {
          var op = rec.op;
          var L = rec.lay;
          var ow = L.ow, oh = op.alignHeaderToLaser ? Math.min(r.h - 4, Math.max(L.oh, 84)) : L.oh, sy = L.sy, ox = L.ox;
          var cy = sy + oh / 2;
          var cas = 2.6;
          var og = new THREE.Group();

          // Casing on this room's side
          var casTop = new THREE.Mesh(new THREE.BoxGeometry(ow + cas * 2, cas, 0.6), mTrim3D);
          casTop.position.set(ox, sy + oh + cas / 2, 0.3);
          var casL = new THREE.Mesh(new THREE.BoxGeometry(cas, oh, 0.6), mTrim3D);
          casL.position.set(ox - ow / 2 - cas / 2, cy, 0.3);
          var casR = new THREE.Mesh(new THREE.BoxGeometry(cas, oh, 0.6), mTrim3D);
          casR.position.set(ox + ow / 2 + cas / 2, cy, 0.3);
          og.add(casTop, casL, casR);

          if (rec.isMirror) {
            // Mirrored side only needs its casing trim (door slab, jambs & threshold are rendered by the primary side)
            wg.add(og);
            return;
          }

          // Primary opening: selectable if on the Active Room!
          if (r.id === activeRoomId && rec.idx >= 0) {
            og.userData = { roomEdit: 'opening', idx: rec.idx, wall: ws.name, ox: ox, maxOff: L.maxOff, roomId: r.id };
            var pick = new THREE.Mesh(new THREE.PlaneGeometry(ow + cas * 2, oh + cas), mPick);
            pick.position.set(ox, sy + (oh + cas) / 2, 0.5);
            og.add(pick);
            h.customEditTargets.openings[rec.idx] = og;
          }

          // If this opening cuts through a welded shared wall, add crisp jamb liners + floor transition threshold!
          var wallDepth = rec.sharedRec ? rec.sharedRec.thickness : 0;
          if (wallDepth > 0.4 && isOpeningPassThrough(op.type)) {
            var jZ = -wallDepth / 2;
            var jTop = new THREE.Mesh(new THREE.BoxGeometry(ow, 1.0, wallDepth + 0.3), mTrim3D);
            jTop.position.set(ox, sy + oh - 0.5, jZ);
            var jL = new THREE.Mesh(new THREE.BoxGeometry(1.0, oh, wallDepth + 0.3), mTrim3D);
            jL.position.set(ox - ow / 2 + 0.5, cy, jZ);
            var jR = new THREE.Mesh(new THREE.BoxGeometry(1.0, oh, wallDepth + 0.3), mTrim3D);
            jR.position.set(ox + ow / 2 - 0.5, cy, jZ);
            og.add(jTop, jL, jR);

            // Floor Transition Strip / Threshold bridging the 4.5" doorway between rooms
            var diffFloor = rec.otherRoom && (
              (rec.otherRoom.floorType !== r.floorType) ||
              (String(rec.otherRoom.floorColor || '') !== String(r.floorColor || ''))
            );
            var threshMat = diffFloor
              ? new THREE.MeshStandardMaterial({ color: 0xb68d5c, roughness: 0.45, metalness: 0.08 })
              : new THREE.MeshLambertMaterial({ map: floorTex });
            var thresh = new THREE.Mesh(new THREE.BoxGeometry(ow, Math.max(0.4, finFloorY + (diffFloor ? 0.14 : 0)), wallDepth + 0.6), threshMat);
            thresh.position.set(ox, (finFloorY + (diffFloor ? 0.14 : 0)) / 2, jZ);
            thresh.receiveShadow = true;
            og.add(thresh);
          }

          var dirZ = op.swing === 'out' ? -1 : 1;
          if (op.type === 'window') {
            var sill = new THREE.Mesh(new THREE.BoxGeometry(ow + cas * 2 + 1.5, 1.4, 1.4), mTrim3D);
            sill.position.set(ox, sy - 0.7, 0.6);
            var wfT = 1.3;
            var wfTop = new THREE.Mesh(new THREE.BoxGeometry(ow, wfT, 1.2), mWinFrame);
            wfTop.position.set(ox, sy + oh - wfT / 2, 0.12);
            var wfBot = new THREE.Mesh(new THREE.BoxGeometry(ow, wfT, 1.2), mWinFrame);
            wfBot.position.set(ox, sy + wfT / 2, 0.12);
            var wfL = new THREE.Mesh(new THREE.BoxGeometry(wfT, oh, 1.2), mWinFrame);
            wfL.position.set(ox - ow / 2 + wfT / 2, cy, 0.12);
            var wfR = new THREE.Mesh(new THREE.BoxGeometry(wfT, oh, 1.2), mWinFrame);
            wfR.position.set(ox + ow / 2 - wfT / 2, cy, 0.12);
            var gl = new THREE.Mesh(new THREE.PlaneGeometry(ow, oh), mWinGlass);
            gl.position.set(ox, cy, 0);
            og.add(sill, wfTop, wfBot, wfL, wfR, gl);
            var wStM = op.winStyle || 'grid';
            if (wStM === 'slider') {
              var mVsM = new THREE.Mesh(new THREE.BoxGeometry(1.25, oh - wfT * 2, 0.9), mWinFrame);
              mVsM.position.set(ox, cy, 0.12);
              og.add(mVsM);
            } else if (wStM === 'single-hung') {
              var mHsM = new THREE.Mesh(new THREE.BoxGeometry(ow - wfT * 2, 1.25, 0.9), mWinFrame);
              mHsM.position.set(ox, cy, 0.12);
              og.add(mHsM);
            } else {
              var mH = new THREE.Mesh(new THREE.BoxGeometry(ow, 1.1, 0.7), mWinFrame);
              mH.position.set(ox, cy, 0.1);
              var mV = new THREE.Mesh(new THREE.BoxGeometry(1.1, oh, 0.7), mWinFrame);
              mV.position.set(ox, cy, 0.1);
              og.add(mH, mV);
            }
          } else if (op.type === 'pocket-door') {
            // Partially open sliding pocket door slab tucked 55% into the wall cavity (zero floor swing arc!)
            var pdH = Math.max(20, oh - finFloorY - 0.5);
            var visW = ow * 0.46;
            var slabZ = wallDepth > 0.4 ? (-wallDepth / 2) : -0.6;
            var pSlab = new THREE.Mesh(new THREE.BoxGeometry(visW, pdH, 1.4), mDoorSlab);
            pSlab.position.set(ox - ow / 2 + visW / 2, finFloorY + pdH / 2, slabZ);
            var edgePull = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.2, 1.7), h.matHandle);
            edgePull.position.set(ox - ow / 2 + visW - 0.5, 36, slabZ);
            og.add(pSlab, edgePull);
          } else if (op.type === 'french-door') {
            var fz = wallDepth > 0.4 ? -wallDepth / 2 : 0;
            var leafWM = ow / 2;
            var fStM = 3.0, fRBM = 6.5, fRTM = 3.2;
            for (var fSM = 0; fSM < 2; fSM++) {
              var lxM = ox + (fSM === 0 ? -leafWM / 2 : leafWM / 2);
              var glWM = Math.max(6, leafWM - fStM * 2 - 0.4);
              var glHM = Math.max(12, oh - fRBM - fRTM);
              var glYM = fRBM + glHM / 2;
              var rbM = new THREE.Mesh(new THREE.BoxGeometry(leafWM - 0.4, fRBM, 1.6), mWinFrame); rbM.position.set(lxM, fRBM / 2, fz);
              var rtM = new THREE.Mesh(new THREE.BoxGeometry(leafWM - 0.4, fRTM, 1.6), mWinFrame); rtM.position.set(lxM, oh - fRTM / 2, fz);
              var slLM = new THREE.Mesh(new THREE.BoxGeometry(fStM, glHM, 1.6), mWinFrame); slLM.position.set(lxM - leafWM / 2 + fStM / 2 + 0.2, glYM, fz);
              var slRM = new THREE.Mesh(new THREE.BoxGeometry(fStM, glHM, 1.6), mWinFrame); slRM.position.set(lxM + leafWM / 2 - fStM / 2 - 0.2, glYM, fz);
              var fglM = new THREE.Mesh(new THREE.PlaneGeometry(glWM, glHM), mWinGlass); fglM.position.set(lxM, glYM, fz);
              og.add(rbM, rtM, slLM, slRM, fglM);
              for (var mvM = 1; mvM <= 2; mvM++) {
                var mvBM = new THREE.Mesh(new THREE.BoxGeometry(0.7, glHM, 0.9), mWinFrame);
                mvBM.position.set(lxM - glWM / 2 + (glWM * mvM) / 3, glYM, fz);
                og.add(mvBM);
              }
              for (var mhM = 1; mhM <= 2; mhM++) {
                var mhBM = new THREE.Mesh(new THREE.BoxGeometry(glWM, 0.7, 0.9), mWinFrame);
                mhBM.position.set(lxM, fRBM + (glHM * mhM) / 3, fz);
                og.add(mhBM);
              }
            }
            h.addSwingArc(og, ox - ow / 2, 1, dirZ, ow / 2, finFloorY);
            h.addSwingArc(og, ox + ow / 2, -1, dirZ, ow / 2, finFloorY);
          } else if (op.type === 'door') {
            var dH = Math.max(20, oh - finFloorY - 0.3);
            var hingeRight = op.hinge === 'right';
            if (rec.sharedRec) {
              var piv = new THREE.Group();
              piv.position.set(hingeRight ? (ox + ow / 2 - 0.4) : (ox - ow / 2 + 0.4), finFloorY, dirZ > 0 ? 0.2 : (-wallDepth - 0.2));
              piv.rotation.y = (hingeRight ? 1 : -1) * (dirZ > 0 ? 0.72 : -0.72);
              var sOpen = new THREE.Mesh(new THREE.BoxGeometry(ow - 0.8, dH, 1.4), mDoorSlab);
              sOpen.position.set(hingeRight ? -(ow - 0.8) / 2 : (ow - 0.8) / 2, dH / 2, 0);
              var kn = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), h.matHandle);
              kn.position.set(hingeRight ? -(ow - 4.2) : (ow - 4.2), 36 - finFloorY, 1.1);
              piv.add(sOpen, kn);
              og.add(piv);
            } else if (op.doorStyle === 'full-lite') {
              var flStM = 4.0, flBM = 8.0, flTM = 5.0;
              var flGlWM = Math.max(8, ow - flStM * 2 - 0.4);
              var flGlHM = Math.max(18, dH - flBM - flTM);
              var flGlYM = finFloorY + flBM + flGlHM / 2;
              var dBotM = new THREE.Mesh(new THREE.BoxGeometry(ow - 0.4, flBM, 1.6), mDoorSlab); dBotM.position.set(ox, finFloorY + flBM / 2, 0);
              var dTopM = new THREE.Mesh(new THREE.BoxGeometry(ow - 0.4, flTM, 1.6), mDoorSlab); dTopM.position.set(ox, finFloorY + dH - flTM / 2, 0);
              var dSLM = new THREE.Mesh(new THREE.BoxGeometry(flStM, flGlHM, 1.6), mDoorSlab); dSLM.position.set(ox - ow / 2 + flStM / 2 + 0.2, flGlYM, 0);
              var dSRM = new THREE.Mesh(new THREE.BoxGeometry(flStM, flGlHM, 1.6), mDoorSlab); dSRM.position.set(ox + ow / 2 - flStM / 2 - 0.2, flGlYM, 0);
              var dGlM = new THREE.Mesh(new THREE.PlaneGeometry(flGlWM, flGlHM), mWinGlass); dGlM.position.set(ox, flGlYM, 0);
              var knobF = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), h.matHandle);
              knobF.position.set(hingeRight ? (ox - ow / 2 + 3.5) : (ox + ow / 2 - 3.5), 36, 1.2 * dirZ);
              og.add(dBotM, dTopM, dSLM, dSRM, dGlM, knobF);
            } else {
              var slab = new THREE.Mesh(new THREE.BoxGeometry(ow - 0.4, dH, 1.4), mDoorSlab);
              slab.position.set(ox, finFloorY + dH / 2, 0);
              var knob = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), h.matHandle);
              knob.position.set(hingeRight ? (ox - ow / 2 + 3.5) : (ox + ow / 2 - 3.5), 36, 1.2 * dirZ);
              og.add(slab, knob);
            }
            h.addSwingArc(og, hingeRight ? (ox + ow / 2) : (ox - ow / 2), hingeRight ? -1 : 1, dirZ, ow, finFloorY);
          }
          wg.add(og);
        });

        rGrp.add(wg);
        if (rIdx === 0 && ws.name === 'back') backWallObj = wg;
      });

      // Top rim outline for room r (highlighted slightly brighter for Active Room!)
      var rimCol = (r.id === activeRoomId) ? 0x38bdf8 : 0x94a3b8;
      var rimPts = r._poly.map(function(pt) { return new THREE.Vector3(pt[0], r.h, pt[1]); });
      if (rimPts.length) rimPts.push(rimPts[0].clone());
      rGrp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rimPts), new THREE.LineBasicMaterial({ color: rimCol })));

      // Room Floating Label
      h.addZoneLabel(r.name, r.x, r.h + 4, r.z);

      parentGroup.add(rGrp);
    });

    // Pass 3: Single Deduplicated Welded Shared-Wall Stud Framing + Subfloor Bridge + Finish Top Cap
    var mWallCap = new THREE.MeshLambertMaterial({ color: 0x475569 });
    var suiteM = CS ? CS.getStackMetrics(roomSpec) : { subfloorT: 0.75 };
    var gBridgeSub = new THREE.Group();
    gBridgeSub.name = 'cs-subfloor';
    var gWallCapFin = new THREE.Group();
    gWallCapFin.name = 'cs-wallFinish';
    var mBridgeSub = new THREE.MeshLambertMaterial({ color: 0xc29c6a });

    sharedWalls.forEach(function(sw) {
      var capH = Math.min(sw.roomA.h, sw.roomB.h);
      var len = sw.s1 - sw.s0;
      var midS = (sw.s0 + sw.s1) / 2;
      var midPerp = (sw.coordA + sw.coordB) / 2;

      // Single deduplicated stud wall framed ONCE inside the 4.5" welded shared wall cavity!
      if (CS && CS.buildSharedWallFraming) {
        CS.buildSharedWallFraming(parentGroup, sw, sharedOpsByWallId[sw.id] || [], roomSpec);
      }

      // Seamless subfloor bridge directly under the 4.5" shared wall
      var subGeo = sw.axis === 'z'
        ? new THREE.BoxGeometry(sw.thickness + 0.2, suiteM.subfloorT, len)
        : new THREE.BoxGeometry(len, suiteM.subfloorT, sw.thickness + 0.2);
      var subBridge = new THREE.Mesh(subGeo, mBridgeSub);
      subBridge.position.set(sw.axis === 'z' ? midPerp : midS, -suiteM.subfloorT / 2, sw.axis === 'z' ? midS : midPerp);
      gBridgeSub.add(subBridge);

      // Clean finished wall top cap (hidden in Rough Framing so the double top plate shines!)
      var capGeo = sw.axis === 'z'
        ? new THREE.BoxGeometry(sw.thickness, 1.0, len)
        : new THREE.BoxGeometry(len, 1.0, sw.thickness);
      var capMesh = new THREE.Mesh(capGeo, mWallCap);
      capMesh.position.set(sw.axis === 'z' ? midPerp : midS, capH - 0.5, sw.axis === 'z' ? midS : midPerp);
      gWallCapFin.add(capMesh);
    });
    if (sharedWalls.length) {
      parentGroup.add(gBridgeSub, gWallCapFin);
    }

    // Shared 4x4 Post-Frame Corners for Room 1 (when framingStyle === 'post-frame') & Suite-Wide Adjustable Red Laser Datum Line
    if (CS && CS.buildPostFrameCorners && rooms[0] && rooms[0]._poly) {
      CS.buildPostFrameCorners(parentGroup, rooms[0]._poly, rooms[0].h || 92, roomSpec);
    }
    if (CS && CS.buildLaserDatumLine) {
      CS.buildLaserDatumLine(parentGroup, rooms.map(function(rm) { return rm._poly; }), roomSpec);
    }

    // Apply v27 Build Layers / X-Ray state cleanly across the suite
    if (CS && CS.applyLayerState) {
      CS.applyLayerState(parentGroup, roomSpec.constructionStack);
    }

    return {
      rooms: rooms,
      sharedWalls: sharedWalls,
      customWalls: allCustomWalls,
      backWallMesh: backWallObj
    };
  }

  TV.MultiRoom = {
    SHARED_WALL_T: SHARED_WALL_T,
    MAX_ROOMS: MAX_ROOMS,
    ROOM_PRESETS: ROOM_PRESETS,
    normalizeRooms: normalizeRooms,
    isMultiRoom: isMultiRoom,
    getActiveRoomId: getActiveRoomId,
    getActiveRoom: getActiveRoom,
    syncRootToSpec: syncRootToSpec,
    getRoomRect: getRoomRect,
    getRoomCutoutRect: getRoomCutoutRect,
    getRoomPolyAndWalls: getRoomPolyAndWalls,
    getSuiteBounds: getSuiteBounds,
    pointInRoom: pointInRoom,
    findRoomAt: findRoomAt,
    computeAttachedOrigin: computeAttachedOrigin,
    findOverlap: findOverlap,
    detectSharedWalls: detectSharedWalls,
    buildMultiRoomScene: buildMultiRoomScene
  };
})();
