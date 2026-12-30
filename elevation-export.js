(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV) return;

  var WALL_META = {
    north: { mrName: 'back',  elecName: 'house',   label: 'NORTH WALL (-Z)', short: 'North (-Z)' },
    south: { mrName: 'front', elecName: 'main',    label: 'SOUTH WALL (+Z)', short: 'South (+Z)' },
    east:  { mrName: 'right', elecName: 'door',    label: 'EAST WALL (+X)',  short: 'East (+X)'  },
    west:  { mrName: 'left',  elecName: 'smaller', label: 'WEST WALL (-X)',  short: 'West (-X)'  }
  };

  function fmtFtIn(inches) {
    var v = Math.round(Number(inches || 0) * 8) / 8;
    var ft = Math.floor(v / 12);
    var rem = Math.round((v - ft * 12) * 8) / 8;
    if (rem === 12) { ft += 1; rem = 0; }
    return ft + "'-" + fmtFracIn(rem) + ' (' + fmtFracIn(v) + ')';
  }

  function fmtFracIn(inches) {
    var r = Math.round(Number(inches || 0) * 8) / 8;
    var whole = Math.floor(r);
    var frac = Math.round((r - whole) * 8);
    if (frac === 8) { whole += 1; frac = 0; }
    var map = { 1: '1/8', 2: '1/4', 3: '3/8', 4: '1/2', 5: '5/8', 6: '3/4', 7: '7/8' };
    return frac ? (whole + '-' + map[frac] + '"') : (whole + '"');
  }

  function getRoomsList() {
    var room = TV.room;
    var spec = (TV.getRoomSpec && TV.getRoomSpec()) || {};
    var MR = TV.MultiRoom;
    if (MR && MR.isMultiRoom(spec)) return MR.normalizeRooms(spec);
    return [{
      id: 'room-1',
      name: spec.rootRoomName || 'Main Room',
      x: 0, z: 0,
      w: Number(room && room.W) || Number(spec.w) || 144,
      d: Number(room && room.D) || Number(spec.d) || 120,
      h: Number(room && room.WALL_TOP_Y) || Number(spec.h) || 96,
      shape: spec.shape || 'rectangle',
      cutout: spec.cutout || null,
      wallMaterial: spec.wallMaterial || 'paint',
      wallColor: spec.wallColor || '#e9e6df',
      floorType: spec.floorType || 'hardwood',
      trimColor: spec.trimColor || '#ffffff',
      trimFinishes: spec.trimFinishes || null,
      accentWall: spec.accentWall || null,
      openings: Array.isArray(spec.openings) ? spec.openings : [],
      partitions: Array.isArray(spec.partitions) ? spec.partitions : []
    }];
  }

  // Project a world (wx, wz) point into viewer-facing coordinates along wallKey of room r:
  // u in [0, wallLen] left-to-right as seen standing INSIDE room facing wall;
  // depth = perpendicular distance inward from wall interior face (>= 0 inside room).
  function projectToWall(r, wallKey, wx, wz) {
    var x0 = r.x - r.w / 2, x1 = r.x + r.w / 2;
    var z0 = r.z - r.d / 2, z1 = r.z + r.d / 2;
    if (wallKey === 'north') return { u: wx - x0, depth: wz - z0, wallLen: r.w };
    if (wallKey === 'south') return { u: x1 - wx, depth: z1 - wz, wallLen: r.w };
    if (wallKey === 'east')  return { u: wz - z0, depth: x1 - wx, wallLen: r.d };
    return { u: z1 - wz, depth: wx - x0, wallLen: r.d }; // west
  }

  // Collect all openings on (r, wallKey) — BOTH native openings AND mirrored shared-wall pass-throughs!
  function getWallOpenings(allRooms, r, wallKey) {
    var meta = WALL_META[wallKey];
    var mrName = meta.mrName;
    var wallLen = (wallKey === 'north' || wallKey === 'south') ? r.w : r.d;
    var ch = r.h || 96;
    var out = [];

    function pushOp(op, uCtr, ow, oh, sy) {
      var clampedU = Math.max(ow / 2 + 1, Math.min(wallLen - ow / 2 - 1, uCtr));
      if (out.some(function(ex) { return Math.abs(ex.uCtr - clampedU) < 4; })) return;
      out.push({
        type: op.type || 'window',
        winStyle: op.winStyle || 'grid',
        doorStyle: op.doorStyle || 'slab',
        label: op.label || '',
        u0: clampedU - ow / 2,
        u1: clampedU + ow / 2,
        uCtr: clampedU,
        w: ow,
        h: oh,
        sillY: sy,
        headerY: op.alignHeaderToLaser ? Math.max(sy + oh, 84) : (sy + oh)
      });
    }

    var MR = TV.MultiRoom;
    var pw = MR ? MR.getRoomPolyAndWalls(r) : null;
    var wsMatch = pw ? pw.walls.filter(function(w) { return w.name === mrName; })[0] : null;

    // 1. Native openings on this room's wall
    (r.openings || []).forEach(function(op) {
      if (op.wall !== mrName) return;
      var ow = Math.max(18, Math.min(wallLen - 6, Number(op.w) || (op.type === 'french-door' ? 64 : op.type === 'archway' ? 54 : op.type === 'window' ? 36 : 30)));
      var oh = Math.max(24, Math.min(ch - 4, Number(op.h) || (op.type === 'window' ? 48 : 80)));
      var sy = op.type === 'window' ? Math.max(12, Math.min(ch - oh - 4, Number(op.sillY !== undefined ? op.sillY : 32))) : 0;
      var off = Number(op.offset) || 0;
      var uCtr;
      if (wsMatch) {
        var tx = Math.cos(wsMatch.rotY), tz = -Math.sin(wsMatch.rotY);
        var wx = wsMatch.pos[0] + off * tx;
        var wz = wsMatch.pos[2] + off * tz;
        uCtr = projectToWall(r, wallKey, wx, wz).u;
      } else {
        // Fallback mapping matching Three.js rotY
        uCtr = (wallKey === 'north' || wallKey === 'west') ? (wallLen / 2 + off) : (wallLen / 2 - off);
      }
      pushOp(op, uCtr, ow, oh, sy);
    });

    // 2. Mirrored pass-through openings from any adjacent room touching this welded shared wall!
    if (MR && allRooms.length >= 2) {
      var sharedWalls = MR.detectSharedWalls(allRooms);
      sharedWalls.forEach(function(sw) {
        var otherRoom = null, otherWall = null;
        if (sw.roomA.id === r.id && sw.wallA.name === mrName) { otherRoom = sw.roomB; otherWall = sw.wallB; }
        else if (sw.roomB.id === r.id && sw.wallB.name === mrName) { otherRoom = sw.roomA; otherWall = sw.wallA; }
        if (!otherRoom || !otherWall) return;
        (otherRoom.openings || []).forEach(function(op) {
          if (op.wall !== otherWall.name) return;
          if (['door', 'pocket-door', 'french-door', 'archway'].indexOf(op.type) < 0) return;
          var ow = Math.max(18, Math.min(otherWall.len - 6, Number(op.w) || (op.type === 'french-door' ? 64 : op.type === 'archway' ? 54 : 30)));
          var oh = Math.max(24, Math.min(ch - 4, Number(op.h) || 80));
          var off = Number(op.offset) || 0;
          var tx = Math.cos(otherWall.rotY), tz = -Math.sin(otherWall.rotY);
          var wx = otherWall.pos[0] + off * tx;
          var wz = otherWall.pos[2] + off * tz;
          var worldAlong = sw.axis === 'x' ? wx : wz;
          if (worldAlong < sw.s0 - 1 || worldAlong > sw.s1 + 1) return;
          var proj = projectToWall(r, wallKey, wx, wz);
          pushOp(op, proj.u, ow, oh, 0);
        });
      });
    }

    return out;
  }

  // Render ONE orthographic wall elevation inside a target viewport rectangle (vpX, vpY, vpW, vpH)
  function drawWallElevationPanel(ctx, allRooms, r, wallKey, vp, pal, opts) {
    var dark = !!opts.dark;
    var showMep = opts.showMep !== false;
    var compact = !!opts.compact;
    var wallLen = (wallKey === 'north' || wallKey === 'south') ? r.w : r.d;
    var wallH = r.h || 96;
    var meta = WALL_META[wallKey];
    var Fin = TV.Finishes;

    // Panel border & subtitle header (especially helpful in 2x2 All-4-Walls sheet)
    ctx.save();
    ctx.strokeStyle = pal.panelBorder;
    ctx.lineWidth = compact ? 1.5 : 1;
    ctx.strokeRect(vp.x, vp.y, vp.w, vp.h);

    var headerH = compact ? 26 : 30;
    ctx.fillStyle = dark ? 'rgba(56,189,248,0.12)' : '#f1f5f9';
    ctx.fillRect(vp.x, vp.y, vp.w, headerH);
    ctx.fillStyle = pal.text;
    ctx.font = (compact ? '700 12px' : '700 14px') + ' "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(r.name || 'Room').toUpperCase() + '  —  ' + meta.label + '  (' + fmtFtIn(wallLen) + ' W × ' + Math.round(wallH) + '" H)', vp.x + 12, vp.y + headerH / 2);

    // Compute drawing scale inside panel leaving generous margins for dim chains & MEP callouts
    var padL = compact ? 68 : 96;
    var padR = compact ? 74 : 110;
    var padT = headerH + (compact ? 44 : 62);
    var padB = compact ? 46 : 64;
    var availW = Math.max(120, vp.w - padL - padR);
    var availH = Math.max(100, vp.h - padT - padB);
    var scale = Math.min(availW / wallLen, availH / wallH);

    var drawW = wallLen * scale;
    var drawH = wallH * scale;
    var ox = vp.x + padL + (availW - drawW) / 2;
    var floorPy = vp.y + padT + (availH - drawH) / 2 + drawH; // y = 0" AFF
    var ceilPy = floorPy - drawH;

    function toU(uIn) { return ox + uIn * scale; }
    function toY(affIn) { return floorPy - affIn * scale; }

    // Wall background fill (subtle accent tint if accent wall matches)
    var isAccent = !!(r.accentWall && r.accentWall.wall === meta.mrName);
    ctx.fillStyle = isAccent
      ? (dark ? 'rgba(56,189,248,0.14)' : 'rgba(224,242,254,0.45)')
      : pal.wallFill;
    ctx.fillRect(ox, ceilPy, drawW, drawH);

    // Subtle 12" vertical/horizontal drafting grid inside wall
    var step12 = 12 * scale;
    if (step12 >= 14) {
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 0.8;
      for (var gx = ox + step12; gx < ox + drawW - 2; gx += step12) {
        ctx.beginPath(); ctx.moveTo(gx, ceilPy); ctx.lineTo(gx, floorPy); ctx.stroke();
      }
      for (var gy = floorPy - step12; gy > ceilPy + 2; gy -= step12) {
        ctx.beginPath(); ctx.moveTo(ox, gy); ctx.lineTo(ox + drawW, gy); ctx.stroke();
      }
    }

    // Crown & Baseboard profiles
    ctx.fillStyle = dark ? 'rgba(226,241,255,0.10)' : 'rgba(15,23,42,0.06)';
    ctx.fillRect(ox, ceilPy, drawW, 2.5 * scale);
    ctx.fillRect(ox, floorPy - 4.5 * scale, drawW, 4.5 * scale);
    ctx.strokeStyle = pal.muted;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(ox, ceilPy + 2.5 * scale); ctx.lineTo(ox + drawW, ceilPy + 2.5 * scale);
    ctx.moveTo(ox, floorPy - 4.5 * scale); ctx.lineTo(ox + drawW, floorPy - 4.5 * scale);
    ctx.stroke();

    // ---- 1. Openings (Windows, Doors, French Doors, Archways, Pocket Doors w/ Hidden Cavity!) ----
    var openings = getWallOpenings(allRooms, r, wallKey);
    openings.forEach(function(op) {
      var x0 = toU(op.u0), x1 = toU(op.u1);
      var yTop = toY(op.headerY), yBot = toY(op.sillY);
      var wPx = x1 - x0, hPx = yBot - yTop;
      var casPx = Math.max(3, 2.6 * scale);

      if (op.type === 'pocket-door') {
        // Dashed hidden pocket cavity extending 1x width into wall + 2W header bar!
        var slideLeft = (op.u0 - op.w) >= 2;
        var pkX0 = slideLeft ? toU(Math.max(1, op.u0 - op.w)) : x1;
        var pkX1 = slideLeft ? x0 : toU(Math.min(wallLen - 1, op.u1 + op.w));
        ctx.save();
        ctx.strokeStyle = pal.door;
        ctx.fillStyle = dark ? 'rgba(52,211,153,0.08)' : 'rgba(5,150,105,0.07)';
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 1.6;
        ctx.fillRect(pkX0, yTop, pkX1 - pkX0, hPx);
        ctx.strokeRect(pkX0, yTop, pkX1 - pkX0, hPx);
        ctx.setLineDash([]);
        // Extended 2W structural header indicator above opening + pocket
        var hdrX0 = Math.min(pkX0, x0), hdrX1 = Math.max(pkX1, x1);
        ctx.strokeStyle = dark ? '#fbbf24' : '#b45309';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(hdrX0, yTop - Math.max(5, 5.5 * scale), hdrX1 - hdrX0, Math.max(5, 5.5 * scale));
        ctx.fillStyle = pal.door;
        ctx.font = (compact ? '600 8.5px' : '600 10px') + ' "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('POCKET CAVITY', (pkX0 + pkX1) / 2, (yTop + yBot) / 2);
        ctx.restore();
      }

      // Opening interior fill
      ctx.fillStyle = op.type === 'window'
        ? (dark ? 'rgba(56,189,248,0.16)' : 'rgba(186,230,253,0.38)')
        : (dark ? 'rgba(15,23,42,0.55)' : '#f8fafc');
      ctx.fillRect(x0, yTop, wPx, hPx);

      // Outer casing frame
      ctx.strokeStyle = op.type === 'window' ? pal.win : pal.door;
      ctx.lineWidth = 2;
      ctx.strokeRect(x0 - casPx, yTop - casPx, wPx + casPx * 2, hPx + (op.sillY > 0 ? casPx * 2 : casPx));
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x0, yTop, wPx, hPx);

      if (op.type === 'window') {
        // Window mullions matching actual style (4040 slider vertical divider, 3040/2844 single-hung horizontal rail, or 4-pane grid)
        ctx.beginPath();
        if (op.winStyle === 'slider') {
          ctx.moveTo((x0 + x1) / 2, yTop); ctx.lineTo((x0 + x1) / 2, yBot);
        } else if (op.winStyle === 'single-hung') {
          ctx.moveTo(x0, (yTop + yBot) / 2); ctx.lineTo(x1, (yTop + yBot) / 2);
        } else {
          ctx.moveTo(x0, (yTop + yBot) / 2); ctx.lineTo(x1, (yTop + yBot) / 2);
          ctx.moveTo((x0 + x1) / 2, yTop); ctx.lineTo((x0 + x1) / 2, yBot);
        }
        ctx.stroke();
        ctx.strokeStyle = dark ? 'rgba(186,230,253,0.35)' : 'rgba(2,132,199,0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0 + wPx * 0.18, yTop + hPx * 0.34); ctx.lineTo(x0 + wPx * 0.36, yTop + hPx * 0.16);
        ctx.moveTo(x0 + wPx * 0.62, yBot - hPx * 0.18); ctx.lineTo(x0 + wPx * 0.80, yBot - hPx * 0.36);
        ctx.stroke();
      } else if (op.type === 'french-door') {
        // 9-Pane (3x3) French Double Doors elevation
        var midX = (x0 + x1) / 2;
        ctx.strokeStyle = pal.door;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(midX, yTop); ctx.lineTo(midX, yBot); ctx.stroke();
        ctx.strokeStyle = pal.muted;
        ctx.lineWidth = 0.9;
        for (var lf = 0; lf < 2; lf++) {
          var lx0 = lf === 0 ? x0 : midX;
          var lw = wPx / 2;
          var gTop = yTop + hPx * 0.06, gBot = yBot - hPx * 0.10, gH = gBot - gTop;
          for (var c = 1; c <= 2; c++) {
            ctx.beginPath(); ctx.moveTo(lx0 + (lw * c) / 3, gTop); ctx.lineTo(lx0 + (lw * c) / 3, gBot); ctx.stroke();
          }
          for (var rw = 1; rw <= 2; rw++) {
            ctx.beginPath(); ctx.moveTo(lx0 + 2, gTop + (gH * rw) / 3); ctx.lineTo(lx0 + lw - 2, gTop + (gH * rw) / 3); ctx.stroke();
          }
        }
        ctx.fillStyle = pal.door;
        ctx.beginPath(); ctx.arc(midX - 5, toY(37), 3, 0, Math.PI * 2); ctx.fill();
      } else if (op.type === 'door') {
        var inset = Math.max(4, wPx * 0.14);
        ctx.strokeStyle = op.doorStyle === 'full-lite' ? pal.win : pal.muted;
        ctx.lineWidth = 1;
        if (op.doorStyle === 'full-lite') {
          ctx.fillStyle = dark ? 'rgba(56,189,248,0.14)' : 'rgba(186,230,253,0.32)';
          ctx.fillRect(x0 + inset, yTop + inset, wPx - inset * 2, hPx - inset * 2.2);
          ctx.strokeRect(x0 + inset, yTop + inset, wPx - inset * 2, hPx - inset * 2.2);
        } else {
          ctx.strokeRect(x0 + inset, yTop + inset, wPx - inset * 2, hPx * 0.42);
          ctx.strokeRect(x0 + inset, yTop + hPx * 0.52, wPx - inset * 2, hPx * 0.38);
        }
        ctx.fillStyle = pal.door;
        ctx.beginPath();
        ctx.arc(x1 - Math.max(5, wPx * 0.14), toY(36), 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (op.type === 'pocket-door') {
        // Partially open pocket leaf
        var leafW = wPx * 0.44;
        ctx.fillStyle = dark ? 'rgba(226,241,255,0.14)' : 'rgba(15,23,42,0.08)';
        ctx.fillRect(x0, yTop, leafW, hPx);
        ctx.strokeStyle = pal.door;
        ctx.strokeRect(x0, yTop, leafW, hPx);
      }

      // Opening Dimension & Height Callouts (Width, Header AFF, Sill AFF + Sill-Drop from Red Laser Datum!)
      var specAll = (TV.getRoomSpec && TV.getRoomSpec()) || {};
      var lDat = specAll.constructionStack && specAll.constructionStack.laserDatum;
      var hasLaser = !!(lDat && lDat.enabled && Number(lDat.heightY) > 0);
      var laserH = hasLaser ? Number(lDat.heightY) : 84;

      ctx.fillStyle = op.type === 'window' ? pal.win : pal.door;
      ctx.font = (compact ? '700 8.5px' : '700 10.5px') + ' "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      var opTag = (op.type === 'pocket-door' ? 'POCKET ' : op.type === 'french-door' ? '9-PANE FRENCH ' : op.type.toUpperCase() + ' ') + fmtFracIn(op.w) + '×' + fmtFracIn(op.h);
      ctx.fillText(opTag + ' • HDR ' + fmtFracIn(op.headerY), (x0 + x1) / 2, yTop - casPx - 3);
      if (op.type === 'window') {
        ctx.textBaseline = 'top';
        ctx.fillText('SILL ' + fmtFracIn(op.sillY) + ' AFF', (x0 + x1) / 2, yBot + casPx + 3);
        if (hasLaser) {
          var dropFromLaser = Math.max(0, laserH - op.sillY);
          ctx.fillStyle = '#ef4444';
          ctx.font = (compact ? '700 8.5px' : '700 10.5px') + ' "Segoe UI", sans-serif';
          ctx.textBaseline = 'middle';
          ctx.fillText(fmtFracIn(dropFromLaser) + ' ↓ from ' + fmtFracIn(laserH) + ' Laser', (x0 + x1) / 2, (yTop + yBot) / 2 + (compact ? 10 : 14));
        }
      }
    });

    // ---- 2. Furniture, Cabinetry, Vanities, Showers, Tubs & Mirrors Projected Onto This Wall ----
    var allItems = (TV.Planner && TV.Planner.getItems) ? TV.Planner.getItems() : [];
    var MR = TV.MultiRoom;
    var wallItems = [];
    allItems.forEach(function(it) {
      if (!it || it.isRug || it.mount === 'ceiling') return;
      // Only items belonging to room r
      var belongs = (it.roomId === r.id) || (MR ? MR.pointInRoom(r, Number(it.x) || 0, Number(it.z) || 0, 1.5) : true);
      if (!belongs) return;
      var rad = ((Number(it.rotY) || 0) * Math.PI) / 180;
      var ac = Math.abs(Math.cos(rad)), as = Math.abs(Math.sin(rad));
      var extX = ((Number(it.w) || 24) * ac + (Number(it.d) || 24) * as) / 2;
      var extZ = ((Number(it.w) || 24) * as + (Number(it.d) || 24) * ac) / 2;
      var proj = projectToWall(r, wallKey, Number(it.x) || 0, Number(it.z) || 0);
      var alongHalf = (wallKey === 'north' || wallKey === 'south') ? extX : extZ;
      var depthHalf = (wallKey === 'north' || wallKey === 'south') ? extZ : extX;
      var gapToWall = proj.depth - depthHalf;
      // Include fixtures backed against or closely adjacent to this wall (within 14" gap)
      if (gapToWall <= 14 && proj.u + alongHalf > 2 && proj.u - alongHalf < wallLen - 2) {
        wallItems.push({
          item: it,
          u0: Math.max(0, proj.u - alongHalf),
          u1: Math.min(wallLen, proj.u + alongHalf),
          y0: it.mount === 'wall' ? (Number(it.wallY) || 48) : 0,
          y1: (it.mount === 'wall' ? (Number(it.wallY) || 48) : 0) + (Number(it.h) || 32),
          depth: proj.depth
        });
      }
    });
    // Draw deeper items first so wall-mounted mirrors/sconces stay sharp on top
    wallItems.sort(function(a, b) { return b.depth - a.depth; });

    wallItems.forEach(function(wi) {
      var it = wi.item;
      var cid = String(it.catalogId || '');
      var x0 = toU(wi.u0), x1 = toU(wi.u1);
      var yTop = toY(wi.y1), yBot = toY(wi.y0);
      var fw = x1 - x0, fh = yBot - yTop;
      if (fw < 4 || fh < 4) return;

      ctx.save();
      if (cid === 'walkin-shower') {
        // Shower surround tile grid + glass enclosure silhouette
        ctx.fillStyle = dark ? 'rgba(56,189,248,0.12)' : 'rgba(241,245,249,0.85)';
        ctx.fillRect(x0, yTop, fw, fh);
        ctx.strokeStyle = dark ? 'rgba(148,197,255,0.22)' : 'rgba(148,163,184,0.45)';
        ctx.lineWidth = 0.8;
        var tileStep = Math.max(8, 6 * scale);
        for (var ty = yBot - tileStep; ty > yTop; ty -= tileStep) {
          ctx.beginPath(); ctx.moveTo(x0, ty); ctx.lineTo(x1, ty); ctx.stroke();
        }
        for (var tx = x0 + tileStep; tx < x1; tx += tileStep) {
          ctx.beginPath(); ctx.moveTo(tx, yTop); ctx.lineTo(tx, yBot); ctx.stroke();
        }
        ctx.strokeStyle = pal.furnStroke;
        ctx.lineWidth = 2;
        ctx.strokeRect(x0, yTop, fw, fh);
        // Tile height label
        var fSh = Fin ? Fin.normalizeItemFinishes(it) : null;
        var tileNm = (fSh && Fin.SHOWER_TILES[fSh.showerTile]) ? Fin.SHOWER_TILES[fSh.showerTile].label : 'Tile Surround';
        ctx.fillStyle = pal.text;
        ctx.font = (compact ? '700 9px' : '700 11px') + ' "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('SHOWER • ' + tileNm.toUpperCase(), (x0 + x1) / 2, yTop + 6);
        ctx.fillStyle = pal.muted;
        ctx.font = (compact ? '600 8px' : '600 10px') + ' "Segoe UI", sans-serif';
        ctx.fillText(Math.round(wi.u1 - wi.u0) + '" W × ' + Math.round(it.h) + '" H', (x0 + x1) / 2, yTop + (compact ? 17 : 20));
      } else if (cid === 'vanity-double' || cid === 'vanity-single' || cid === 'kitchen-sink-base' || cid === 'kitchen-base-run' || cid.indexOf('base-cab') === 0 || cid === 'credenza') {
        // Cabinetry with countertop slab, toe-kick, shaker doors & sink/faucet silhouette
        var ctH = Math.max(3, 1.5 * scale);
        var tkH = Math.max(4, 4.0 * scale);
        ctx.fillStyle = pal.furnFill;
        ctx.fillRect(x0, yTop, fw, fh);
        // Countertop band
        ctx.fillStyle = dark ? 'rgba(241,245,249,0.28)' : 'rgba(148,163,184,0.35)';
        ctx.fillRect(x0 - 1, yTop, fw + 2, ctH);
        // Toe kick line
        ctx.strokeStyle = pal.furnStroke;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(x0, yTop, fw, fh);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0, yTop + ctH); ctx.lineTo(x1, yTop + ctH);
        ctx.moveTo(x0, yBot - tkH); ctx.lineTo(x1, yBot - tkH);
        ctx.stroke();
        // Shaker door divisions
        var bays = Math.max(2, Math.min(4, Math.round((wi.u1 - wi.u0) / 18)));
        for (var bi = 1; bi < bays; bi++) {
          var bx = x0 + (fw * bi) / bays;
          ctx.beginPath(); ctx.moveTo(bx, yTop + ctH); ctx.lineTo(bx, yBot - tkH); ctx.stroke();
        }
        // Faucet gooseneck silhouette on top of vanity / sink base
        if (cid === 'vanity-single' || cid === 'vanity-double' || cid === 'kitchen-sink-base') {
          var fCenters = cid === 'vanity-double' ? [x0 + fw * 0.25, x0 + fw * 0.75] : [(x0 + x1) / 2];
          ctx.strokeStyle = pal.furnStroke;
          ctx.lineWidth = 2;
          fCenters.forEach(function(fcx) {
            ctx.beginPath();
            ctx.moveTo(fcx, yTop);
            ctx.lineTo(fcx, yTop - Math.max(6, 6 * scale));
            ctx.arc(fcx + 3, yTop - Math.max(6, 6 * scale), 3, Math.PI, 0);
            ctx.stroke();
          });
        }
        ctx.fillStyle = pal.text;
        ctx.font = (compact ? '700 8.5px' : '700 10.5px') + ' "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(it.name || cid).slice(0, 22), (x0 + x1) / 2, yTop + fh * 0.44);
        ctx.fillStyle = pal.muted;
        ctx.font = (compact ? '600 8px' : '600 9.5px') + ' "Segoe UI", sans-serif';
        ctx.fillText(Math.round(wi.u1 - wi.u0) + '" W × ' + Math.round(it.h) + '" H', (x0 + x1) / 2, yTop + fh * 0.66);
      } else if (cid === 'vanity-mirror') {
        ctx.fillStyle = dark ? 'rgba(186,230,253,0.16)' : 'rgba(224,242,254,0.55)';
        ctx.fillRect(x0, yTop, fw, fh);
        ctx.strokeStyle = pal.furnStroke;
        ctx.lineWidth = 2;
        ctx.strokeRect(x0, yTop, fw, fh);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0 + fw * 0.22, yTop + fh * 0.45); ctx.lineTo(x0 + fw * 0.42, yTop + fh * 0.18);
        ctx.moveTo(x0 + fw * 0.56, yBot - fh * 0.18); ctx.lineTo(x0 + fw * 0.76, yBot - fh * 0.45);
        ctx.stroke();
        ctx.fillStyle = pal.text;
        ctx.font = (compact ? '600 8px' : '600 9.5px') + ' "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('MIRROR (' + Math.round(wi.y0) + '"–' + Math.round(wi.y1) + '" AFF)', (x0 + x1) / 2, (yTop + yBot) / 2);
      } else if (cid === 'toilet') {
        // Toilet front/side silhouette (tank + seat + pedestal)
        ctx.fillStyle = pal.furnFill;
        ctx.strokeStyle = pal.furnStroke;
        ctx.lineWidth = 1.6;
        var tankH = fh * 0.48;
        ctx.fillRect(x0 + fw * 0.12, yTop, fw * 0.76, tankH);
        ctx.strokeRect(x0 + fw * 0.12, yTop, fw * 0.76, tankH);
        ctx.fillRect(x0 + fw * 0.08, yTop + tankH, fw * 0.84, fh * 0.22);
        ctx.strokeRect(x0 + fw * 0.08, yTop + tankH, fw * 0.84, fh * 0.22);
        ctx.fillRect(x0 + fw * 0.24, yTop + tankH + fh * 0.22, fw * 0.52, fh * 0.30);
        ctx.strokeRect(x0 + fw * 0.24, yTop + tankH + fh * 0.22, fw * 0.52, fh * 0.30);
        ctx.fillStyle = pal.text;
        ctx.font = (compact ? '700 8px' : '700 9.5px') + ' "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('TOILET ' + Math.round(it.h) + '"H', (x0 + x1) / 2, yTop - 3);
      } else if (cid === 'alcove-tub' || cid === 'soaking-tub') {
        ctx.fillStyle = pal.furnFill;
        ctx.strokeStyle = pal.furnStroke;
        ctx.lineWidth = 2;
        ctx.fillRect(x0, yTop, fw, fh);
        ctx.strokeRect(x0, yTop, fw, fh);
        // Dashed tub surround tile zone up to 76" AFF
        var surTop = toY(Math.min(wallH - 4, 76));
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = pal.muted;
        ctx.lineWidth = 1.1;
        ctx.strokeRect(x0, surTop, fw, yTop - surTop);
        ctx.setLineDash([]);
        ctx.fillStyle = pal.text;
        ctx.font = (compact ? '700 8.5px' : '700 10.5px') + ' "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(it.name || 'Bathtub').toUpperCase() + ' (' + Math.round(it.h) + '"H)', (x0 + x1) / 2, (yTop + yBot) / 2);
      } else {
        // Generic cabinet / wardrobe / fridge / range / furniture elevation box
        ctx.fillStyle = pal.furnFill;
        ctx.strokeStyle = pal.furnStroke;
        ctx.lineWidth = 1.6;
        ctx.fillRect(x0, yTop, fw, fh);
        ctx.strokeRect(x0, yTop, fw, fh);
        if (cid === 'tall-pantry' || cid === 'refrigerator' || cid === 'linen-tower') {
          ctx.beginPath(); ctx.moveTo((x0 + x1) / 2, yTop); ctx.lineTo((x0 + x1) / 2, yBot); ctx.stroke();
        }
        ctx.fillStyle = pal.text;
        ctx.font = (compact ? '600 8.5px' : '600 10px') + ' "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(it.name || cid).slice(0, 20), (x0 + x1) / 2, (yTop + yBot) / 2 - 5);
        ctx.fillStyle = pal.muted;
        ctx.font = (compact ? '600 7.5px' : '600 9px') + ' "Segoe UI", sans-serif';
        ctx.fillText(Math.round(wi.u1 - wi.u0) + '"×' + Math.round(it.h) + '"H', (x0 + x1) / 2, (yTop + yBot) / 2 + 7);
      }
      ctx.restore();
    });

    // ---- 3. MEP Rough-In Heights Overlay (Plumbing Stubs + Electrical Devices w/ De-Collided AFF Callouts!) ----
    if (showMep) {
      var markers = []; // { px, py, color, code, label }
      var flBase = (TV.room && TV.room.floorY) ? TV.room.floorY(r.x, r.z) : 0;

      // 3A. Plumbing Stubs on or near this wall
      var pData = (TV.Plumbing && TV.Plumbing.getBlueprintData) ? TV.Plumbing.getBlueprintData() : null;
      if (pData && pData.plumbing && Array.isArray(pData.plumbing.stubs)) {
        pData.plumbing.stubs.forEach(function(st) {
          if (allRooms.length >= 2 && st.roomId && st.roomId !== r.id) return;
          function checkPlumbPt(pt, color, code, prefix) {
            if (!pt) return;
            var pr = projectToWall(r, wallKey, Number(pt.x) || 0, Number(pt.z) || 0);
            if (pr.depth >= -5 && pr.depth <= 18 && pr.u >= 1 && pr.u <= wallLen - 1) {
              var aff = Math.max(4, Math.round((Number(pt.y) || 18) - flBase));
              markers.push({ px: toU(pr.u), py: toY(aff), color: color, code: code, label: prefix + ' ' + aff + '" AFF' });
            }
          }
          (st.hotStubs || []).forEach(function(hs) { checkPlumbPt(hs, '#ef4444', 'H', 'HOT'); });
          (st.coldStubs || []).forEach(function(cs) { checkPlumbPt(cs, '#3b82f6', 'C', 'COLD'); });
          (st.wasteStubs || []).forEach(function(ws) { checkPlumbPt(ws, '#475569', 'W', 'WASTE'); });
          if (st.showerHead) {
            checkPlumbPt({ x: st.showerHead.x, y: st.showerHead.valveY, z: st.showerHead.z }, '#dc2626', 'MV', 'VALVE');
            checkPlumbPt(st.showerHead, '#ef4444', 'SH', 'HEAD');
          }
        });
      }

      // 3B. Electrical Devices on this wall of room r
      var eData = (TV.Electrical && TV.Electrical.getBlueprintData) ? TV.Electrical.getBlueprintData() : null;
      if (eData && Array.isArray(eData.devices)) {
        eData.devices.forEach(function(d) {
          if (!d || d.mount !== 'wall') return;
          if (d.wall !== meta.elecName) return;
          if (allRooms.length >= 2 && d.roomId && d.roomId !== r.id) return;
          var pr = projectToWall(r, wallKey, Number(d.x) || 0, Number(d.z) || 0);
          if (pr.u < 0 || pr.u > wallLen) return;
          var aff = (d.affHeight !== undefined) ? Math.round(Number(d.affHeight)) : Math.max(6, Math.round((Number(d.y) || 18) - flBase));
          var code = d.type === 'vanity-gfci' || d.type === 'gfci-20a' ? 'GFCI'
            : d.type === 'wall-sconce' ? 'SC'
            : d.type === 'radiant-thermostat' ? 'TH'
            : d.type.indexOf('switch') === 0 || d.type === 'dimmer-fan' ? 'S'
            : d.type === 'subpanel-feed' ? 'PNL'
            : '⚡';
          markers.push({
            px: toU(pr.u),
            py: toY(aff),
            color: pal.elec,
            code: code,
            label: code + ' ' + aff + '" AFF',
            isElec: true
          });
        });
      }

      // Group markers that share nearly identical (px, py) into compact combined callouts, then de-collide labels!
      var placedTags = [];
      var tagH = compact ? 13 : 16;
      markers.sort(function(a, b) { return a.px - b.px || a.py - b.py; });

      markers.forEach(function(mk) {
        ctx.save();
        // Marker symbol on wall
        ctx.fillStyle = pal.bg;
        ctx.strokeStyle = mk.color;
        ctx.lineWidth = 2;
        if (mk.isElec) {
          ctx.fillRect(mk.px - 6, mk.py - 6, 12, 12);
          ctx.strokeRect(mk.px - 6, mk.py - 6, 12, 12);
        } else {
          ctx.beginPath(); ctx.arc(mk.px, mk.py, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = mk.color;
        ctx.font = '700 7.5px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(mk.code.slice(0, 3), mk.px, mk.py + 0.5);

        // Non-overlapping callout pill slightly offset to right/above
        ctx.font = (compact ? '700 8px' : '700 9.5px') + ' "Segoe UI", sans-serif';
        var tw = ctx.measureText(mk.label).width + 8;
        var lx = Math.min(ox + drawW + padR - tw - 4, mk.px + 10);
        if (lx < ox + 4) lx = ox + 4;
        var ly = mk.py - tagH / 2;

        // Vertical de-collision against previously placed pills
        for (var guard = 0; guard < 12; guard++) {
          var hit = placedTags.some(function(pt) {
            return !(lx + tw + 2 < pt.x || lx > pt.x + pt.w + 2 || ly + tagH + 1 < pt.y || ly > pt.y + pt.h + 1);
          });
          if (!hit) break;
          ly -= (tagH + 2);
          if (ly < ceilPy + 4) ly = mk.py + tagH * (guard % 4 + 1);
        }
        placedTags.push({ x: lx, y: ly, w: tw, h: tagH });

        // Crisp leader line from symbol to callout pill
        ctx.strokeStyle = mk.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(mk.px + 6, mk.py);
        ctx.lineTo(lx, ly + tagH / 2);
        ctx.stroke();

        ctx.fillStyle = dark ? 'rgba(11,29,58,0.92)' : 'rgba(255,255,255,0.94)';
        ctx.fillRect(lx, ly, tw, tagH);
        ctx.strokeStyle = mk.color;
        ctx.lineWidth = 1.1;
        ctx.strokeRect(lx, ly, tw, tagH);
        ctx.fillStyle = mk.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(mk.label, lx + 4, ly + tagH / 2);
        ctx.restore();
      });
    }

    // ---- 4. Crisp Wall Perimeter Outline, 0" AFF Datum Line, Optional Red Laser Datum & Dimension Chains ----
    ctx.strokeStyle = pal.wall;
    ctx.lineWidth = 2.6;
    ctx.strokeRect(ox, ceilPy, drawW, drawH);

    // Optional Dashed Red Laser Datum Line across entire wall elevation (e.g., 84" LASER DATUM)
    var fullSpecLaser = (TV.getRoomSpec && TV.getRoomSpec()) || {};
    var laserCfg = fullSpecLaser.constructionStack && fullSpecLaser.constructionStack.laserDatum;
    if (laserCfg && laserCfg.enabled && Number(laserCfg.heightY) > 0 && Number(laserCfg.heightY) < wallH) {
      var lPy = toY(Number(laserCfg.heightY));
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = compact ? 1.8 : 2.2;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(ox - 16, lPy);
      ctx.lineTo(ox + drawW + 16, lPy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ef4444';
      ctx.font = (compact ? '700 8.5px' : '700 10.5px') + ' "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fmtFracIn(laserCfg.heightY) + ' LASER', ox + drawW + 20, lPy);
      ctx.restore();
    }

    // Bold 0" AFF Finished Floor Datum extending slightly beyond wall
    ctx.strokeStyle = pal.dim;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(ox - 18, floorPy);
    ctx.lineTo(ox + drawW + 18, floorPy);
    ctx.stroke();
    ctx.fillStyle = pal.dim;
    ctx.font = (compact ? '700 8.5px' : '700 10.5px') + ' "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('0" AFF', ox + drawW + 22, floorPy);

    // Top horizontal width dimension chain
    var dimTopY = ceilPy - (compact ? 18 : 26);
    ctx.strokeStyle = pal.dim;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(ox, dimTopY); ctx.lineTo(ox + drawW, dimTopY);
    ctx.moveTo(ox, dimTopY - 5); ctx.lineTo(ox, dimTopY + 5);
    ctx.moveTo(ox + drawW, dimTopY - 5); ctx.lineTo(ox + drawW, dimTopY + 5);
    ctx.stroke();
    ctx.fillStyle = pal.dim;
    ctx.font = (compact ? '700 10px' : '700 12.5px') + ' "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(fmtFtIn(wallLen), ox + drawW / 2, dimTopY - 4);

    // Left vertical ceiling height dimension chain
    var dimLeftX = ox - (compact ? 22 : 34);
    ctx.beginPath();
    ctx.moveTo(dimLeftX, ceilPy); ctx.lineTo(dimLeftX, floorPy);
    ctx.moveTo(dimLeftX - 5, ceilPy); ctx.lineTo(dimLeftX + 5, ceilPy);
    ctx.moveTo(dimLeftX - 5, floorPy); ctx.lineTo(dimLeftX + 5, floorPy);
    ctx.stroke();
    ctx.save();
    ctx.translate(dimLeftX - 11, (ceilPy + floorPy) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(fmtFtIn(wallH), 0, 0);
    ctx.restore();

    ctx.restore();
  }

  // ---- Main Entry: Render Full Elevation Sheet Canvas (1600×1200) ----
  function renderElevationCanvas(opts) {
    opts = opts || {};
    var dark = opts.theme === 'blueprint';
    var showMep = opts.showMep !== false;
    var wallChoice = opts.wall || 'north'; // 'north' | 'south' | 'east' | 'west' | 'all'
    var rooms = getRoomsList();
    var targetRoom = rooms[0];
    if (opts.roomId) {
      for (var i = 0; i < rooms.length; i++) {
        if (rooms[i].id === opts.roomId) { targetRoom = rooms[i]; break; }
      }
    }

    var CW = 1600, CH = 1200;
    var c = document.createElement('canvas');
    c.width = CW; c.height = CH;
    var ctx = c.getContext('2d');

    var pal = dark ? {
      bg: '#0b1d3a', wallFill: 'rgba(56,189,248,0.06)', grid: 'rgba(148,197,255,0.10)',
      wall: '#e2f1ff', dim: '#7dd3fc', furnFill: 'rgba(56,189,248,0.18)', furnStroke: '#38bdf8',
      text: '#f0f9ff', muted: '#93c5fd', border: '#38bdf8', panelBorder: 'rgba(56,189,248,0.35)',
      door: '#34d399', win: '#fbbf24', elec: '#f472b6'
    } : {
      bg: '#ffffff', wallFill: '#f8fafc', grid: 'rgba(15,23,42,0.06)',
      wall: '#0f172a', dim: '#0369a1', furnFill: 'rgba(14,165,233,0.12)', furnStroke: '#0284c7',
      text: '#0f172a', muted: '#475569', border: '#0f172a', panelBorder: '#cbd5e1',
      door: '#059669', win: '#d97706', elec: '#db2777'
    };

    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, CW, CH);

    // Outer architectural sheet border
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, CW - 48, CH - 48);
    ctx.lineWidth = 1;
    ctx.strokeRect(32, 32, CW - 64, CH - 64);

    var workL = 44, workT = 44, workW = CW - 88, workH = CH - 188;

    if (wallChoice === 'all') {
      var gap = 14;
      var pw = (workW - gap) / 2;
      var ph = (workH - gap) / 2;
      drawWallElevationPanel(ctx, rooms, targetRoom, 'north', { x: workL,            y: workT,            w: pw, h: ph }, pal, { dark: dark, showMep: showMep, compact: true });
      drawWallElevationPanel(ctx, rooms, targetRoom, 'south', { x: workL + pw + gap, y: workT,            w: pw, h: ph }, pal, { dark: dark, showMep: showMep, compact: true });
      drawWallElevationPanel(ctx, rooms, targetRoom, 'east',  { x: workL,            y: workT + ph + gap, w: pw, h: ph }, pal, { dark: dark, showMep: showMep, compact: true });
      drawWallElevationPanel(ctx, rooms, targetRoom, 'west',  { x: workL + pw + gap, y: workT + ph + gap, w: pw, h: ph }, pal, { dark: dark, showMep: showMep, compact: true });
    } else {
      var safeW = WALL_META[wallChoice] ? wallChoice : 'north';
      drawWallElevationPanel(ctx, rooms, targetRoom, safeW, { x: workL, y: workT, w: workW, h: workH }, pal, { dark: dark, showMep: showMep, compact: false });
    }

    // Bottom Architectural Title Block & Legend
    var proj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
    var prof = TV.Projects && TV.Projects.getActiveProfile ? TV.Projects.getActiveProfile() : null;
    var tbW = 540, tbH = 112, tbX = CW - 36 - tbW, tbY = CH - 36 - tbH;
    ctx.fillStyle = dark ? 'rgba(11,29,58,0.94)' : '#ffffff';
    ctx.fillRect(tbX, tbY, tbW, tbH);
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(tbX, tbY, tbW, tbH);

    ctx.fillStyle = pal.text;
    ctx.font = '700 18px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    var orientLabel = wallChoice === 'all' ? 'ALL 4 INTERIOR WALL ELEVATIONS' : (WALL_META[wallChoice].label + ' ELEVATION');
    ctx.fillText('TIMMS VISION — ' + orientLabel, tbX + 14, tbY + 28);
    ctx.fillStyle = pal.dim;
    ctx.font = '600 14px "Segoe UI", sans-serif';
    ctx.fillText((proj ? proj.name : 'Custom Remodel') + '  •  Room: ' + (targetRoom.name || 'Main Room') + (prof ? ('  •  ' + prof.name) : ''), tbX + 14, tbY + 52);
    ctx.fillStyle = pal.muted;
    ctx.font = '12.5px "Segoe UI", sans-serif';
    ctx.fillText('Room Size: ' + Math.round(targetRoom.w) + '" W × ' + Math.round(targetRoom.d) + '" D × ' + Math.round(targetRoom.h || 96) + '" H  |  Scale: Auto-Fit  |  ' + new Date().toLocaleDateString(), tbX + 14, tbY + 76);
    ctx.fillText('Finishes: ' + (targetRoom.wallMaterial || 'paint') + ' walls (' + (targetRoom.wallColor || '#e9e6df') + ') • ' + (targetRoom.floorType || 'hardwood') + ' floor • ' + (showMep ? 'MEP AFF Overlay ON' : 'Architectural Only'), tbX + 14, tbY + 98);

    // Legend (Bottom-Left)
    ctx.fillStyle = pal.muted;
    ctx.font = '600 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ELEVATION LEGEND:   ━ 0" AFF Datum   □ Fixtures / Cabinetry   ━ Window (Yellow)   ━ Door / Pocket Cavity (Green)', 44, CH - 64);
    if (showMep) {
      ctx.fillStyle = dark ? '#fca5a5' : '#b91c1c';
      ctx.fillText('MEP ROUGH-IN AFF:   ● H Hot Supply (Red)   ● C Cold Supply (Blue)   ● W Drain/Waste (Gray)   ■ Electrical Box / GFCI / Sconce / TH (Pink)', 44, CH - 44);
    }

    return c;
  }

  TV.Elevations = {
    WALL_META: WALL_META,
    getRoomsList: getRoomsList,
    renderElevationCanvas: renderElevationCanvas
  };
})();
