(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV) return;

  function fmtFtIn(inches) {
    var v = Math.round(Number(inches || 0) * 4) / 4;
    var ft = Math.floor(v / 12);
    var rem = Math.round((v - ft * 12) * 4) / 4;
    if (rem === 12) { ft += 1; rem = 0; }
    var remStr = (rem % 1 === 0) ? String(rem) : String(rem);
    return ft + "'-" + remStr + '" (' + (v % 1 === 0 ? v : v.toFixed(1)) + '")';
  }

  function renderBlueprintCanvas(theme, opts) {
    opts = opts || {};
    var showTape = opts.showMeasurements !== false;
    var showJoists = !!opts.showJoists;
    var showPlumb = !!opts.showPlumbing;
    var showRadiant = !!opts.showRadiant;
    var showElec = opts.showElectrical !== false;
    var dark = theme === 'blueprint';
    var CW = 1600, CH = 1200;
    var c = document.createElement('canvas');
    c.width = CW; c.height = CH;
    var ctx = c.getContext('2d');

    // Theme palette
    var pal = dark ? {
      bg: '#0b1d3a', grid: 'rgba(148,197,255,0.10)', gridMajor: 'rgba(148,197,255,0.22)',
      floorFill: 'rgba(56,189,248,0.08)', wall: '#e2f1ff', partWall: '#bae6fd',
      dim: '#7dd3fc', furnFill: 'rgba(56,189,248,0.18)', furnStroke: '#38bdf8',
      rugFill: 'rgba(167,139,250,0.14)', rugStroke: '#a78bfa',
      text: '#f0f9ff', muted: '#93c5fd', border: '#38bdf8',
      door: '#34d399', win: '#fbbf24', elec: '#f472b6', zone: '#38bdf8'
    } : {
      bg: '#ffffff', grid: 'rgba(15,23,42,0.06)', gridMajor: 'rgba(15,23,42,0.13)',
      floorFill: '#f8fafc', wall: '#0f172a', partWall: '#334155',
      dim: '#0369a1', furnFill: 'rgba(14,165,233,0.12)', furnStroke: '#0284c7',
      rugFill: 'rgba(139,92,246,0.08)', rugStroke: '#7c3aed',
      text: '#0f172a', muted: '#475569', border: '#0f172a',
      door: '#059669', win: '#d97706', elec: '#db2777', zone: '#0369a1'
    };

    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, CW, CH);

    // Outer architectural border
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, CW - 48, CH - 48);
    ctx.lineWidth = 1;
    ctx.strokeRect(32, 32, CW - 64, CH - 64);

    var room = TV.room;
    var isCustom = !!room.isCustomRoom;
    var spec = (isCustom && TV.getRoomSpec) ? TV.getRoomSpec() : null;
    var MR = TV.MultiRoom;
    var isMulti = !!(isCustom && MR && spec && MR.isMultiRoom(spec));
    var mrRooms = isMulti ? MR.normalizeRooms(spec) : null;
    var suiteB = isMulti ? MR.getSuiteBounds(mrRooms) : null;

    var rw = isMulti ? suiteB.w : (room.W || 161.5);
    var rd = isMulti ? suiteB.d : (room.D || 141.75);
    var rh = isMulti ? suiteB.maxH : (room.WALL_TOP_Y || 92);
    var hw = rw / 2, hd = rd / 2;
    var boxCxIn = isMulti ? (suiteB.xMin + suiteB.xMax) / 2 : 0;
    var boxCzIn = isMulti ? (suiteB.zMin + suiteB.zMax) / 2 : 0;

    // Drawing viewport box (leaves room for dimensions and bottom-right title block)
    var drawL = 160, drawT = 130, drawW = CW - 320, drawH = CH - 320;
    var scale = Math.min(drawW / (rw + 36), drawH / (rd + 36));
    var cx = drawL + drawW / 2;
    var cy = drawT + drawH / 2 - 15;

    function toX(xIn) { return cx + (xIn - boxCxIn) * scale; }
    function toY(zIn) { return cy + (zIn - boxCzIn) * scale; }

    // 1-foot architectural grid inside drawing area
    var step12 = 12 * scale;
    if (step12 >= 10) {
      for (var gx = cx % step12; gx < CW - 40; gx += step12) {
        if (gx < 40) continue;
        ctx.strokeStyle = pal.grid; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(gx, 40); ctx.lineTo(gx, CH - 40); ctx.stroke();
      }
      for (var gy = cy % step12; gy < CH - 40; gy += step12) {
        if (gy < 40) continue;
        ctx.strokeStyle = pal.grid; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(40, gy); ctx.lineTo(CW - 40, gy); ctx.stroke();
      }
    }

    // Room polygon points (in inches)
    var cut = room.getCutoutRect ? room.getCutoutRect() : null;
    var polyPts;
    if (cut) {
      if (cut.corner === 'back-right') {
        polyPts = [[-hw, -hd], [cut.xMin, -hd], [cut.xMin, cut.zMax], [hw, cut.zMax], [hw, hd], [-hw, hd]];
      } else if (cut.corner === 'back-left') {
        polyPts = [[cut.xMax, -hd], [hw, -hd], [hw, hd], [-hw, hd], [-hw, cut.zMax], [cut.xMax, cut.zMax]];
      } else if (cut.corner === 'front-right') {
        polyPts = [[-hw, -hd], [hw, -hd], [hw, cut.zMin], [cut.xMin, cut.zMin], [cut.xMin, hd], [-hw, hd]];
      } else {
        polyPts = [[-hw, -hd], [hw, -hd], [hw, hd], [cut.xMax, hd], [cut.xMax, cut.zMin], [-hw, cut.zMin]];
      }
    } else {
      polyPts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    }

    // Fill floor footprint (single room or multi-room suite!)
    if (isMulti) {
      mrRooms.forEach(function(rm) {
        var pw = MR.getRoomPolyAndWalls(rm);
        ctx.beginPath();
        pw.poly.forEach(function(pt, i) {
          if (i === 0) ctx.moveTo(toX(pt[0]), toY(pt[1]));
          else ctx.lineTo(toX(pt[0]), toY(pt[1]));
        });
        ctx.closePath();
        ctx.fillStyle = pal.floorFill;
        ctx.fill();
      });
    } else {
      ctx.beginPath();
      polyPts.forEach(function(pt, i) {
        if (i === 0) ctx.moveTo(toX(pt[0]), toY(pt[1]));
        else ctx.lineTo(toX(pt[0]), toY(pt[1]));
      });
      ctx.closePath();
      ctx.fillStyle = pal.floorFill;
      ctx.fill();
    }

    // Optional Structural Floor Joist Layout Overlay (Single-Room OR Continuous Multi-Room Suite!)
    var joistSpecNote = '';
    if (showJoists && isCustom && TV.ConstructionStack && TV.ConstructionStack.computeJoistLines) {
      var csStack = TV.ConstructionStack.normalizeStack(spec && spec.constructionStack);
      var jLines = (isMulti && TV.ConstructionStack.computeSuiteJoistLines)
        ? TV.ConstructionStack.computeSuiteJoistLines(mrRooms, csStack)
        : TV.ConstructionStack.computeJoistLines(rw, rd, cut, csStack);
      joistSpecNote = TV.ConstructionStack.formatBlueprintSpec(spec);
      ctx.save();
      ctx.strokeStyle = dark ? 'rgba(251,191,36,0.55)' : 'rgba(180,83,9,0.50)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([8, 6]);
      jLines.forEach(function(jl) {
        ctx.beginPath();
        ctx.moveTo(toX(jl.x1), toY(jl.z1));
        ctx.lineTo(toX(jl.x2), toY(jl.z2));
        ctx.stroke();
      });
      ctx.setLineDash([]);
      // Joist span direction double-arrow across center of valid floor region (Room #1 in multi-room)
      var ax0, ay0, ax1, ay1;
      var safeCx = isMulti ? mrRooms[0].x : 0;
      var safeCz = isMulti ? mrRooms[0].z : 0;
      if (!isMulti && cut) {
        safeCx = (cut.corner === 'back-right' || cut.corner === 'front-right') ? -hw * 0.4 : hw * 0.4;
        safeCz = (cut.corner === 'back-right' || cut.corner === 'back-left') ? hd * 0.4 : -hd * 0.4;
      }
      var refSpan = isMulti ? Math.min(mrRooms[0].w, mrRooms[0].d) : Math.min(rw, rd);
      var halfSpanPx = Math.min(110, refSpan * scale * 0.28);
      if (csStack.joistDir === 'ns') {
        ax0 = toX(safeCx); ay0 = toY(safeCz) - halfSpanPx;
        ax1 = toX(safeCx); ay1 = toY(safeCz) + halfSpanPx;
      } else {
        ax0 = toX(safeCx) - halfSpanPx; ay0 = toY(safeCz);
        ax1 = toX(safeCx) + halfSpanPx; ay1 = toY(safeCz);
      }
      var jCol = dark ? '#fbbf24' : '#b45309';
      ctx.strokeStyle = jCol;
      ctx.fillStyle = jCol;
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(ax0, ay0); ctx.lineTo(ax1, ay1); ctx.stroke();
      // Arrowheads
      var aAng = Math.atan2(ay1 - ay0, ax1 - ax0);
      function drawHead(px, py, ang) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - Math.cos(ang - 0.42) * 11, py - Math.sin(ang - 0.42) * 11);
        ctx.lineTo(px - Math.cos(ang + 0.42) * 11, py - Math.sin(ang + 0.42) * 11);
        ctx.closePath();
        ctx.fill();
      }
      drawHead(ax1, ay1, aAng);
      drawHead(ax0, ay0, aAng + Math.PI);
      // Center badge on arrow
      var dirLbl = (csStack.joistSize === 'ijoist' ? 'I-JOIST' : csStack.joistSize.toUpperCase().replace('X', '×')) + ' @ ' + csStack.joistSpacing + '" OC';
      ctx.font = '700 11px "Segoe UI", sans-serif';
      var bW = ctx.measureText(dirLbl).width + 12;
      var mxA = (ax0 + ax1) / 2, myA = (ay0 + ay1) / 2;
      ctx.fillStyle = dark ? '#0b1d3a' : '#ffffff';
      ctx.fillRect(mxA - bW / 2, myA - 9, bW, 18);
      ctx.strokeStyle = jCol;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(mxA - bW / 2, myA - 9, bW, 18);
      ctx.fillStyle = jCol;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(dirLbl, mxA, myA);
      ctx.restore();
    }

    // Optional Radiant Floor Heating Loops Overlay (drawn on floor plane beneath furniture)
    var plumbData = (isCustom && TV.Plumbing && TV.Plumbing.getBlueprintData) ? TV.Plumbing.getBlueprintData() : null;
    if (showRadiant && plumbData && plumbData.radiant && plumbData.radiant.enabled && plumbData.radiantCalc && plumbData.radiantCalc.segments.length) {
      ctx.save();
      var radCol = plumbData.radiant.system === 'electric' ? (dark ? '#fb923c' : '#ea580c') : (dark ? '#fb7185' : '#e11d48');
      ctx.strokeStyle = radCol;
      ctx.lineWidth = plumbData.radiant.system === 'electric' ? 1.8 : 2.4;
      plumbData.radiantCalc.segments.forEach(function(sg) {
        ctx.beginPath();
        ctx.moveTo(toX(sg.x1), toY(sg.z1));
        ctx.lineTo(toX(sg.x2), toY(sg.z2));
        ctx.stroke();
      });
      var ctrlList = (plumbData.radiantCalc.controlPositions && plumbData.radiantCalc.controlPositions.length)
        ? plumbData.radiantCalc.controlPositions
        : (plumbData.radiantCalc.controlPos ? [plumbData.radiantCalc.controlPos] : []);
      ctrlList.forEach(function(cp) {
        var cpx = toX(cp.x), cpy = toY(cp.z);
        ctx.fillStyle = radCol;
        ctx.fillRect(cpx - 9, cpy - 7, 18, 14);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 8px "Segoe UI", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(plumbData.radiant.system === 'electric' ? 'TH' : 'MF', cpx, cpy);
      });
      ctx.restore();
    }

    // Draw Furniture (rugs first, then floor/wall items)
    var furn = (TV.Planner && TV.Planner.getItems) ? TV.Planner.getItems() : [];
    var rugs = furn.filter(function(f) { return f.isRug; });
    var solids = furn.filter(function(f) { return !f.isRug; });

    function drawFurnItem(it) {
      ctx.save();
      ctx.translate(toX(it.x), toY(it.z));
      ctx.rotate(-(it.rotY || 0) * Math.PI / 180);
      var fw = (it.w || 24) * scale;
      var fd = (it.d || 24) * scale;
      ctx.fillStyle = it.isRug ? pal.rugFill : pal.furnFill;
      ctx.strokeStyle = it.isRug ? pal.rugStroke : pal.furnStroke;
      ctx.lineWidth = it.isRug ? 1.5 : 2;
      if (it.isRug) ctx.setLineDash([6, 4]);
      ctx.fillRect(-fw / 2, -fd / 2, fw, fd);
      ctx.strokeRect(-fw / 2, -fd / 2, fw, fd);
      ctx.setLineDash([]);
      var cid = String(it.catalogId || '');
      // Proper architectural 2D CAD symbols for Bathroom & Kitchen fixtures
      if (cid === 'alcove-tub' || cid === 'soaking-tub') {
        ctx.beginPath();
        ctx.ellipse(0, 0, fw * 0.40, fd * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(cid === 'alcove-tub' ? -fw * 0.32 : 0, 0, 3.5, 0, Math.PI * 2); ctx.stroke();
      } else if (cid === 'walkin-shower') {
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-fw / 2, -fd / 2); ctx.lineTo(fw / 2, fd / 2);
        ctx.moveTo(fw / 2, -fd / 2); ctx.lineTo(-fw / 2, fd / 2);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 4.0, 0, Math.PI * 2); ctx.stroke();
      } else if (cid === 'toilet') {
        ctx.strokeRect(-fw * 0.44, -fd * 0.46, fw * 0.88, fd * 0.28);
        ctx.beginPath(); ctx.ellipse(0, fd * 0.14, fw * 0.36, fd * 0.32, 0, 0, Math.PI * 2); ctx.stroke();
      } else if (cid === 'vanity-single' || cid === 'kitchen-sink-base') {
        ctx.beginPath(); ctx.ellipse(0, fd * 0.05, Math.min(fw * 0.30, 14), Math.min(fd * 0.30, 10), 0, 0, Math.PI * 2); ctx.stroke();
      } else if (cid === 'vanity-double') {
        ctx.beginPath(); ctx.ellipse(-fw * 0.26, fd * 0.05, Math.min(fw * 0.16, 12), Math.min(fd * 0.30, 10), 0, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(fw * 0.26, fd * 0.05, Math.min(fw * 0.16, 12), Math.min(fd * 0.30, 10), 0, 0, Math.PI * 2); ctx.stroke();
      } else if (cid === 'range-oven') {
        var rB = Math.max(3, Math.min(fw, fd) * 0.13);
        [[-0.24, -0.22], [0.24, -0.22], [-0.24, 0.22], [0.24, 0.22]].forEach(function(p) {
          ctx.beginPath(); ctx.arc(fw * p[0], fd * p[1], rB, 0, Math.PI * 2); ctx.stroke();
        });
      } else if (cid === 'refrigerator') {
        ctx.beginPath(); ctx.moveTo(0, fd * 0.36); ctx.lineTo(0, fd / 2); ctx.stroke();
      } else if (!it.isRug) {
        // Front-edge indicator tick
        ctx.beginPath();
        ctx.moveTo(-Math.min(12, fw * 0.2), fd / 2 - 4);
        ctx.lineTo(Math.min(12, fw * 0.2), fd / 2 - 4);
        ctx.stroke();
      }
      ctx.fillStyle = pal.text;
      ctx.font = '600 12px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var lbl = String(it.name || it.catalogId || 'Item').slice(0, 18);
      ctx.fillText(lbl, 0, -6);
      ctx.fillStyle = pal.muted;
      ctx.font = '10px "Segoe UI", sans-serif';
      ctx.fillText(Math.round(it.w) + '"×' + Math.round(it.d) + '"', 0, 8);
      ctx.restore();
    }
    rugs.forEach(drawFurnItem);
    solids.forEach(drawFurnItem);

    // Draw Perimeter Walls (single room OR multi-room welded walls!)
    if (isMulti) {
      mrRooms.forEach(function(rm) {
        var pw = MR.getRoomPolyAndWalls(rm);
        ctx.beginPath();
        pw.poly.forEach(function(pt, i) {
          if (i === 0) ctx.moveTo(toX(pt[0]), toY(pt[1]));
          else ctx.lineTo(toX(pt[0]), toY(pt[1]));
        });
        ctx.closePath();
        ctx.strokeStyle = pal.wall;
        ctx.lineWidth = Math.max(4, 3.6 * scale);
        ctx.lineJoin = 'miter';
        ctx.stroke();
      });
      // Highlight welded 4.5" shared interior wall cavities cleanly
      MR.detectSharedWalls(mrRooms).forEach(function(sw) {
        ctx.save();
        ctx.fillStyle = dark ? 'rgba(226,241,255,0.22)' : 'rgba(15,23,42,0.16)';
        if (sw.axis === 'z') {
          var wx0 = Math.min(toX(sw.coordA), toX(sw.coordB));
          var wx1 = Math.max(toX(sw.coordA), toX(sw.coordB));
          ctx.fillRect(wx0, toY(sw.s0), wx1 - wx0, toY(sw.s1) - toY(sw.s0));
        } else {
          var wy0 = Math.min(toY(sw.coordA), toY(sw.coordB));
          var wy1 = Math.max(toY(sw.coordA), toY(sw.coordB));
          ctx.fillRect(toX(sw.s0), wy0, toX(sw.s1) - toX(sw.s0), wy1 - wy0);
        }
        ctx.restore();
      });
    } else {
      ctx.beginPath();
      polyPts.forEach(function(pt, i) {
        if (i === 0) ctx.moveTo(toX(pt[0]), toY(pt[1]));
        else ctx.lineTo(toX(pt[0]), toY(pt[1]));
      });
      ctx.closePath();
      ctx.strokeStyle = pal.wall;
      ctx.lineWidth = Math.max(5, 4.5 * scale);
      ctx.lineJoin = 'miter';
      ctx.stroke();
    }

    // Draw Openings (Custom Room or Porch)
    function drawOpeningSymbol(x1, z1, x2, z2, type, swingDirX, swingDirZ) {
      var px1 = toX(x1), py1 = toY(z1), px2 = toX(x2), py2 = toY(z2);
      // Clear wall segment
      ctx.strokeStyle = pal.bg;
      ctx.lineWidth = Math.max(7, 5.5 * scale);
      ctx.beginPath(); ctx.moveTo(px1, py1); ctx.lineTo(px2, py2); ctx.stroke();

      if (type === 'window') {
        ctx.strokeStyle = pal.win;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(px1, py1); ctx.lineTo(px2, py2); ctx.stroke();
        ctx.lineWidth = 1;
        ctx.strokeStyle = pal.wall;
        var dx = px2 - px1, dy = py2 - py1, len = Math.hypot(dx, dy) || 1;
        var nx = -dy / len * 3, ny = dx / len * 3;
        ctx.beginPath(); ctx.moveTo(px1 + nx, py1 + ny); ctx.lineTo(px2 + nx, py2 + ny); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(px1 - nx, py1 - ny); ctx.lineTo(px2 - nx, py2 - ny); ctx.stroke();
      } else if (type === 'pocket-door') {
        // Classic CAD Pocket Door: open doorway + dashed wall-pocket recess + sliding leaf
        var pdx = px2 - px1, pdy = py2 - py1;
        ctx.strokeStyle = pal.door;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(px1, py1);
        ctx.lineTo(px1 + pdx * 0.45, py1 + pdy * 0.45);
        ctx.stroke();
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px1, py1);
        ctx.lineTo(px1 - pdx * 0.85, py1 - pdy * 0.85);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (type === 'archway') {
        ctx.strokeStyle = pal.muted;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.moveTo(px1, py1); ctx.lineTo(px2, py2); ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // Door / French door with swing arc
        var dLen = Math.hypot(px2 - px1, py2 - py1);
        ctx.strokeStyle = pal.door;
        ctx.lineWidth = 2;
        if (type === 'french-door') {
          var r = dLen / 2;
          var ang = Math.atan2(py2 - py1, px2 - px1);
          var perp = ang + Math.PI / 2;
          if (Math.cos(perp) * swingDirX + Math.sin(perp) * swingDirZ < 0) perp = ang - Math.PI / 2;
          ctx.beginPath(); ctx.moveTo(px1, py1); ctx.lineTo(px1 + Math.cos(perp) * r, py1 + Math.sin(perp) * r); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(px2, py2); ctx.lineTo(px2 + Math.cos(perp) * r, py2 + Math.sin(perp) * r); ctx.stroke();
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.arc(px1, py1, r, Math.min(ang, perp), Math.max(ang, perp)); ctx.stroke();
          ctx.setLineDash([]);
        } else {
          var ang2 = Math.atan2(py2 - py1, px2 - px1);
          var perp2 = ang2 + Math.PI / 2;
          if (Math.cos(perp2) * swingDirX + Math.sin(perp2) * swingDirZ < 0) perp2 = ang2 - Math.PI / 2;
          ctx.beginPath(); ctx.moveTo(px1, py1); ctx.lineTo(px1 + Math.cos(perp2) * dLen, py1 + Math.sin(perp2) * dLen); ctx.stroke();
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          var a0 = Math.min(ang2, perp2), a1 = Math.max(ang2, perp2);
          if (a1 - a0 > Math.PI) ctx.arc(px1, py1, dLen, a1, a0 + Math.PI * 2);
          else ctx.arc(px1, py1, dLen, a0, a1);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    if (isMulti) {
      mrRooms.forEach(function(rm) {
        var pw = MR.getRoomPolyAndWalls(rm);
        var wMap = {};
        pw.walls.forEach(function(wm) { wMap[wm.name] = wm; });
        (rm.openings || []).forEach(function(op) {
          var wm = wMap[op.wall];
          if (!wm) return;
          var ow = Math.max(18, Math.min(wm.len - 8, Number(op.w) || (op.type === 'french-door' ? 64 : op.type === 'archway' ? 48 : op.type === 'window' ? 36 : 30)));
          var maxOff = Math.max(0, wm.len / 2 - ow / 2 - 3);
          var off = Math.max(-maxOff, Math.min(maxOff, Number(op.offset) || 0));
          var tx = Math.cos(wm.rotY), tz = -Math.sin(wm.rotY);
          var nx = Math.sin(wm.rotY), nz = Math.cos(wm.rotY);
          var swMult = op.swing === 'out' ? -1 : 1;
          var x1 = wm.pos[0] + (off - ow / 2) * tx, z1 = wm.pos[2] + (off - ow / 2) * tz;
          var x2 = wm.pos[0] + (off + ow / 2) * tx, z2 = wm.pos[2] + (off + ow / 2) * tz;
          if (op.type === 'door' && op.hinge === 'right') {
            drawOpeningSymbol(x2, z2, x1, z1, op.type, nx * swMult, nz * swMult);
          } else {
            drawOpeningSymbol(x1, z1, x2, z2, op.type, nx * swMult, nz * swMult);
          }
        });
      });
    } else if (isCustom && spec && Array.isArray(spec.openings)) {
      var customWalls = (room.getCustomWalls && room.getCustomWalls()) || [];
      var wallMap = {};
      customWalls.forEach(function(wm) { wallMap[wm.name] = wm; });
      spec.openings.forEach(function(op) {
        var wm = wallMap[op.wall];
        if (!wm) return;
        var ow = Math.max(18, Math.min(wm.len - 10, Number(op.w) || (op.type === 'french-door' ? 64 : op.type === 'door' ? 32 : 36)));
        var maxOff = Math.max(0, wm.len / 2 - ow / 2 - 4);
        var off = Math.max(-maxOff, Math.min(maxOff, Number(op.offset) || 0));
        var tx = Math.cos(wm.rotY), tz = -Math.sin(wm.rotY);
        var nx = Math.sin(wm.rotY), nz = Math.cos(wm.rotY);
        var swMult = op.swing === 'out' ? -1 : 1;
        var x1 = wm.x + (off - ow / 2) * tx, z1 = wm.z + (off - ow / 2) * tz;
        var x2 = wm.x + (off + ow / 2) * tx, z2 = wm.z + (off + ow / 2) * tz;
        if (op.type === 'door' && op.hinge === 'right') {
          drawOpeningSymbol(x2, z2, x1, z1, op.type, nx * swMult, nz * swMult);
        } else {
          drawOpeningSymbol(x1, z1, x2, z2, op.type, nx * swMult, nz * swMult);
        }
      });
    } else if (!isCustom && room.doors) {
      // Porch French doors & Masonite door + window bays
      drawOpeningSymbol(room.doors.french.xLeft, -hd, room.doors.french.xRight, -hd, 'french-door', 0, -1);
      drawOpeningSymbol(hw, room.doors.masonite.zMin, hw, room.doors.masonite.zMax, 'door', -1, 0);
      // Porch 3 main wall windows, 3 smaller wall windows, 2 door wall windows
      drawOpeningSymbol(-74, hd, -26, hd, 'window', 0, -1);
      drawOpeningSymbol(-24, hd, 24, hd, 'window', 0, -1);
      drawOpeningSymbol(26, hd, 74, hd, 'window', 0, -1);
      drawOpeningSymbol(-hw, -63, -hw, -27, 'window', 1, 0);
      drawOpeningSymbol(-hw, -18, -hw, 18, 'window', 1, 0);
      drawOpeningSymbol(-hw, 27, -hw, 63, 'window', 1, 0);
      drawOpeningSymbol(hw, -40, hw, -9, 'window', -1, 0);
      drawOpeningSymbol(hw, 35, hw, 67, 'window', -1, 0);
    }

    // Draw Interior Partitions (Single-Room or Across All Connected Rooms!)
    var allPartitionsToDraw = [];
    if (isMulti) {
      mrRooms.forEach(function(rm) {
        (rm.partitions || []).forEach(function(pt) {
          allPartitionsToDraw.push({ pt: pt, ox: rm.x || 0, oz: rm.z || 0, h: rm.h || rh });
        });
      });
    } else if (isCustom && spec && Array.isArray(spec.partitions)) {
      spec.partitions.forEach(function(pt) {
        allPartitionsToDraw.push({ pt: pt, ox: 0, oz: 0, h: rh });
      });
    }
    allPartitionsToDraw.forEach(function(rec) {
      var pt = rec.pt;
      var axis = pt.axis === 'z' ? 'z' : 'x';
      var s0 = (Number(pt.start) || 0) + (axis === 'x' ? rec.ox : rec.oz);
      var s1 = (Number(pt.end) || 0) + (axis === 'x' ? rec.ox : rec.oz);
      var pos = (Number(pt.pos) || 0) + (axis === 'x' ? rec.oz : rec.ox);
      if (s1 < s0) { var t = s0; s0 = s1; s1 = t; }
      var isHalf = (Number(pt.h) || rec.h) < rec.h - 2;
      ctx.strokeStyle = pal.partWall;
      ctx.lineWidth = Math.max(4, (Number(pt.thick) || 4.5) * scale);
      if (isHalf) ctx.setLineDash([8, 4]);
      ctx.beginPath();
      if (axis === 'x') { ctx.moveTo(toX(s0), toY(pos)); ctx.lineTo(toX(s1), toY(pos)); }
      else { ctx.moveTo(toX(pos), toY(s0)); ctx.lineTo(toX(pos), toY(s1)); }
      ctx.stroke();
      ctx.setLineDash([]);

      if (pt.opening && pt.opening.type && pt.opening.type !== 'none') {
        var mid = (s0 + s1) / 2 + (Number(pt.opening.offset) || 0);
        var ow = Number(pt.opening.w) || 30;
        var oType = pt.opening.type === 'pass-through' ? 'window' : pt.opening.type;
        if (axis === 'x') drawOpeningSymbol(mid - ow / 2, pos, mid + ow / 2, pos, oType, 0, 1);
        else drawOpeningSymbol(pos, mid - ow / 2, pos, mid + ow / 2, oType, 1, 0);
      }
    });

    // Optional Plumbing Rough-In Overlay (Hot Red Dashed, Cold Blue Dashed, DWV Dark Gray Solid + Clashes)
    if (showPlumb && plumbData && plumbData.paths) {
      ctx.save();
      function drawPipePaths(arr, stroke, width, dash) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.setLineDash(dash || []);
        (arr || []).forEach(function(poly) {
          if (!poly || poly.length < 2) return;
          ctx.beginPath();
          poly.forEach(function(pt, i) {
            if (i === 0) ctx.moveTo(toX(pt[0]), toY(pt[2]));
            else ctx.lineTo(toX(pt[0]), toY(pt[2]));
          });
          ctx.stroke();
        });
        ctx.setLineDash([]);
      }
      if (plumbData.plumbing.showDwv) {
        drawPipePaths(plumbData.paths.dwv, dark ? '#94a3b8' : '#334155', 3.2, []);
      }
      if (plumbData.plumbing.showHot) {
        drawPipePaths(plumbData.paths.hot, '#ef4444', 2.0, [7, 4]);
      }
      if (plumbData.plumbing.showCold) {
        drawPipePaths(plumbData.paths.cold, '#3b82f6', 2.0, [7, 4]);
      }
      // Drain symbols
      (plumbData.paths.drains || []).forEach(function(dr) {
        var dx = toX(dr.x), dy = toY(dr.z);
        ctx.fillStyle = pal.bg;
        ctx.strokeStyle = dark ? '#cbd5e1' : '#334155';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(dx, dy, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(dx, dy, 2, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill();
      });
      // Main Soil Stack symbol
      if (plumbData.paths.stackPos && (plumbData.paths.dwv.length || plumbData.paths.hot.length || plumbData.paths.cold.length)) {
        var sx = toX(plumbData.paths.stackPos[0]), sy = toY(plumbData.paths.stackPos[1]);
        ctx.fillStyle = dark ? '#475569' : '#1e293b';
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(sx, sy, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 8px "Segoe UI", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(plumbData.plumbing.stack.size + '"S', sx, sy);
      }
      // Joist Clash warning markers
      (plumbData.clashes || []).forEach(function(cl) {
        var cx2 = toX(cl.x), cy2 = toY(cl.z);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(cx2, cy2, 11, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx2 - 5, cy2 - 5); ctx.lineTo(cx2 + 5, cy2 + 5);
        ctx.moveTo(cx2 + 5, cy2 - 5); ctx.lineTo(cx2 - 5, cy2 + 5);
        ctx.stroke();
      });
      ctx.restore();
    }

    // Draw Electrical Devices & Runs (using exact orthogonal routed paths from TV.Electrical.getBlueprintData!)
    var elecState = (showElec && TV.Electrical)
      ? (TV.Electrical.getBlueprintData ? TV.Electrical.getBlueprintData() : (TV.Electrical.exportState ? TV.Electrical.exportState() : null))
      : null;
    if (elecState && Array.isArray(elecState.devices) && elecState.devices.length) {
      if (Array.isArray(elecState.runs)) {
        ctx.strokeStyle = pal.elec;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        elecState.runs.forEach(function(run) {
          if (!Array.isArray(run.pts) || run.pts.length < 2) return;
          ctx.beginPath();
          run.pts.forEach(function(p, idx) {
            if (idx === 0) ctx.moveTo(toX(p[0]), toY(p[2]));
            else ctx.lineTo(toX(p[0]), toY(p[2]));
          });
          ctx.stroke();
        });
        ctx.setLineDash([]);
      }
      elecState.devices.forEach(function(d) {
        var ex = toX(d.x || 0), ey = toY(d.z || 0);
        ctx.fillStyle = pal.bg;
        ctx.strokeStyle = pal.elec;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(ex, ey, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = pal.elec;
        ctx.font = '700 8px "Segoe UI", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var sym = d.type === 'vanity-gfci' || d.type === 'gfci-20a' ? 'GF'
          : d.type === 'radiant-thermostat' ? 'TH'
          : d.type && d.type.indexOf('switch') >= 0 ? 'S'
          : d.type && d.type.indexOf('fan') >= 0 ? 'F'
          : d.type === 'wall-sconce' ? 'SC'
          : d.type && d.type.indexOf('recessed') >= 0 ? 'L' : '⚡';
        ctx.fillText(sym, ex, ey + 0.5);
      });
      // Highlight any shared-wall back-to-back box clashes in red
      (elecState.clashes || []).forEach(function(cl) {
        var cx3 = toX(cl.x), cy3 = toY(cl.z);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(cx3, cy3, 12, 0, Math.PI * 2); ctx.stroke();
      });
    }

    // Multi-Room Labels (Room Name + Dimensions + Net Sq Ft centered in each room!)
    if (isMulti) {
      mrRooms.forEach(function(rm) {
        var rCut = MR.getRoomCutoutRect(rm);
        var rArea = (rm.w * rm.d - (rCut ? (rCut.xMax - rCut.xMin) * (rCut.zMax - rCut.zMin) : 0)) / 144;
        var lx = toX(rm.x), ly = toY(rm.z);
        ctx.save();
        ctx.font = '700 14px "Segoe UI", sans-serif';
        var t1 = String(rm.name || 'Room').toUpperCase();
        var t2 = Math.round(rm.w) + '"×' + Math.round(rm.d) + '" (' + rArea.toFixed(1) + ' sq ft)';
        var bw = Math.max(ctx.measureText(t1).width, ctx.measureText(t2).width) + 18;
        ctx.fillStyle = dark ? 'rgba(11,29,58,0.82)' : 'rgba(255,255,255,0.86)';
        ctx.fillRect(lx - bw / 2, ly - 18, bw, 34);
        ctx.strokeStyle = pal.zone;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(lx - bw / 2, ly - 18, bw, 34);
        ctx.fillStyle = pal.zone;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(t1, lx, ly - 7);
        ctx.fillStyle = pal.muted;
        ctx.font = '600 11px "Segoe UI", sans-serif';
        ctx.fillText(t2, lx, ly + 8);
        ctx.restore();
      });
    }

    // Zone Labels
    if (isCustom && spec && Array.isArray(spec.zones)) {
      spec.zones.forEach(function(z) {
        if (!z || !z.label) return;
        ctx.fillStyle = pal.zone;
        ctx.font = '700 15px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(z.label).toUpperCase(), toX(z.x || 0), toY(z.z || 0));
      });
    }

    // Dimension Callout Lines (Top Width & Left Depth + L-Cutout dims)
    function drawDimLine(x1, y1, x2, y2, label, vertical) {
      ctx.strokeStyle = pal.dim;
      ctx.fillStyle = pal.dim;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      // End ticks
      if (vertical) {
        ctx.beginPath(); ctx.moveTo(x1 - 6, y1); ctx.lineTo(x1 + 6, y1); ctx.moveTo(x2 - 6, y2); ctx.lineTo(x2 + 6, y2); ctx.stroke();
        ctx.save();
        ctx.translate(x1 - 16, (y1 + y2) / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.font = '700 14px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, 0, 0);
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.moveTo(x1, y1 - 6); ctx.lineTo(x1, y1 + 6); ctx.moveTo(x2, y2 - 6); ctx.lineTo(x2, y2 + 6); ctx.stroke();
        ctx.font = '700 14px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, (x1 + x2) / 2, y1 - 10);
      }
    }
    var dimX0 = isMulti ? suiteB.xMin : -hw, dimX1 = isMulti ? suiteB.xMax : hw;
    var dimZ0 = isMulti ? suiteB.zMin : -hd, dimZ1 = isMulti ? suiteB.zMax : hd;
    drawDimLine(toX(dimX0), toY(dimZ0) - 40, toX(dimX1), toY(dimZ0) - 40, fmtFtIn(rw), false);
    drawDimLine(toX(dimX0) - 42, toY(dimZ0), toX(dimX0) - 42, toY(dimZ1), fmtFtIn(rd), true);
    if (!isMulti && cut) {
      drawDimLine(toX(cut.xMin), toY(cut.zMin) - 18, toX(cut.xMax), toY(cut.zMin) - 18, 'Cut ' + Math.round(cut.xMax - cut.xMin) + '"×' + Math.round(cut.zMax - cut.zMin) + '"', false);
    }

    // Draw Saved 3D Tape-Measure Lines (if enabled)
    var measList = (showTape && TV.Measure && TV.Measure.getMeasurements) ? TV.Measure.getMeasurements() : [];
    if (measList.length) {
      measList.forEach(function(m) {
        var mx1 = toX(m.a[0]), my1 = toY(m.a[2]);
        var mx2 = toX(m.b[0]), my2 = toY(m.b[2]);
        var mCol = m.clearance ? m.clearance.color : (dark ? '#22d3ee' : '#0891b2');
        ctx.save();
        ctx.strokeStyle = mCol;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 4]);
        ctx.beginPath(); ctx.moveTo(mx1, my1); ctx.lineTo(mx2, my2); ctx.stroke();
        ctx.setLineDash([]);
        // End ticks
        var mdx = mx2 - mx1, mdy = my2 - my1, mlen = Math.hypot(mdx, mdy) || 1;
        var pnx = (-mdy / mlen) * 7, pny = (mdx / mlen) * 7;
        ctx.beginPath();
        ctx.moveTo(mx1 - pnx, my1 - pny); ctx.lineTo(mx1 + pnx, my1 + pny);
        ctx.moveTo(mx2 - pnx, my2 - pny); ctx.lineTo(mx2 + pnx, my2 + pny);
        ctx.stroke();
        // Pill label at midpoint
        var lbl = (TV.Measure && TV.Measure.formatFeetInches) ? TV.Measure.formatFeetInches(m.distIn) : (m.distIn + '"');
        var mmx = (mx1 + mx2) / 2, mmy = (my1 + my2) / 2;
        ctx.font = '700 12px "Segoe UI", sans-serif';
        var tw = ctx.measureText(lbl).width + 12;
        ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
        ctx.fillRect(mmx - tw / 2, mmy - 10, tw, 20);
        ctx.strokeStyle = mCol;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(mmx - tw / 2, mmy - 10, tw, 20);
        ctx.fillStyle = mCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, mmx, mmy);
        ctx.restore();
      });
    }

    // Compute exact net square footage (single room OR total multi-room suite!)
    var netSqFt = 0;
    if (isMulti) {
      mrRooms.forEach(function(rm) {
        var rCut = MR.getRoomCutoutRect(rm);
        netSqFt += Math.max(1, (rm.w * rm.d - (rCut ? (rCut.xMax - rCut.xMin) * (rCut.zMax - rCut.zMin) : 0)) / 144);
      });
    } else {
      var grossArea = (rw * rd) / 144;
      var cutArea = cut ? ((cut.xMax - cut.xMin) * (cut.zMax - cut.zMin)) / 144 : 0;
      netSqFt = Math.max(1, grossArea - cutArea);
    }

    // Architectural Title Block (Bottom-Right)
    var proj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
    var prof = TV.Projects && TV.Projects.getActiveProfile ? TV.Projects.getActiveProfile() : null;
    var tbW = 470, tbH = 124, tbX = CW - 36 - tbW, tbY = CH - 36 - tbH;
    ctx.fillStyle = dark ? 'rgba(11,29,58,0.92)' : '#ffffff';
    ctx.fillRect(tbX, tbY, tbW, tbH);
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(tbX, tbY, tbW, tbH);

    ctx.fillStyle = pal.text;
    ctx.font = '700 20px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('TIMMS VISION — 2D FLOORPLAN', tbX + 16, tbY + 30);
    ctx.font = '600 15px "Segoe UI", sans-serif';
    ctx.fillStyle = pal.dim;
    ctx.fillText((proj ? proj.name : 'My Porch') + (prof ? ('  •  ' + prof.name) : ''), tbX + 16, tbY + 56);
    ctx.fillStyle = pal.muted;
    ctx.font = '13px "Segoe UI", sans-serif';
    ctx.fillText('Size: ' + fmtFtIn(rw) + ' × ' + fmtFtIn(rd) + '  |  Ceiling: ' + Math.round(rh) + '"', tbX + 16, tbY + 80);
    ctx.fillText((isMulti ? ('Suite Total: ' + mrRooms.length + ' Rooms • ') : 'Area: ') + netSqFt.toFixed(1) + ' sq ft  |  Items: ' + furn.length + '  |  ' + new Date().toLocaleDateString(), tbX + 16, tbY + 102);

    // Assembly & Mechanical Spec Notes (above Legend when enabled)
    var mechSpecNote = (plumbData && (showPlumb || showRadiant)) ? plumbData.specNote : '';
    var specY = CH - 70;
    if (mechSpecNote) {
      ctx.fillStyle = dark ? '#fca5a5' : '#b91c1c';
      ctx.font = '700 12.5px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(mechSpecNote, 48, specY);
      specY -= 18;
    }
    if (joistSpecNote) {
      ctx.fillStyle = dark ? '#fbbf24' : '#b45309';
      ctx.font = '700 13px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('STRUCTURAL ASSEMBLY:  ' + joistSpecNote, 48, specY);
    }

    // Legend (Bottom-Left)
    ctx.fillStyle = pal.muted;
    ctx.font = '600 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      'LEGEND:  ■ Wall   ━ Window (Yellow)   ◠ Door Swing (Green)   □ Furniture (Blue)   ⚡ Electrical (Pink)' +
      (joistSpecNote ? '   ╌ Joists (Amber)' : '') +
      (showPlumb ? '   ╌ Hot (Red) / Cold (Blue)   ━ DWV (Gray)' : '') +
      (showRadiant ? '   ∿ Radiant Heat (Orange)' : ''),
      48, CH - 48
    );

    return c;
  }

  function openBlueprintModal(initialView) {
    var modal = document.getElementById('profile-modal');
    if (!modal) return;
    var currentTheme = 'light';
    var showMeas = true;
    var isCustom = !!(TV.room && TV.room.isCustomRoom);
    var activeView = (isCustom && initialView === 'elevations' && TV.Elevations) ? 'elevations' : 'floorplan';
    var initSpec = (isCustom && TV.getRoomSpec) ? TV.getRoomSpec() : null;
    var initStack = (isCustom && TV.ConstructionStack) ? TV.ConstructionStack.normalizeStack(initSpec && initSpec.constructionStack) : null;
    var showJoists = !!(initStack && initStack.stage !== 'finished');
    var initPlumb = (isCustom && TV.Plumbing && TV.Plumbing.getBlueprintData) ? TV.Plumbing.getBlueprintData() : null;
    var showPlumbing = !!(initPlumb && initPlumb.plumbing && (initPlumb.plumbing.stubs.length || initPlumb.plumbing.customRuns.length));
    var showRadiant = !!(initPlumb && initPlumb.radiant && initPlumb.radiant.enabled);
    var initElec = (TV.Electrical && TV.Electrical.exportState) ? TV.Electrical.exportState() : null;
    var showElectrical = !!(initElec && Array.isArray(initElec.devices) && initElec.devices.length > 0);

    // Wall Elevation state (Custom rooms only)
    var elevRooms = (isCustom && TV.Elevations) ? TV.Elevations.getRoomsList() : [];
    var elevRoomId = (initSpec && initSpec.activeRoomId) || (elevRooms[0] ? elevRooms[0].id : 'room-1');
    var elevWall = 'all'; // 'north' | 'south' | 'east' | 'west' | 'all'
    var elevShowMep = !!(TV.WorkspaceMode && TV.WorkspaceMode.getMode && TV.WorkspaceMode.getMode() === 'build') || showPlumbing || showElectrical;

    function escH(s) {
      return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function drawIntoModal() {
      var canvas;
      if (activeView === 'elevations' && isCustom && TV.Elevations) {
        canvas = TV.Elevations.renderElevationCanvas({
          roomId: elevRoomId,
          wall: elevWall,
          theme: currentTheme,
          showMep: elevShowMep
        });
      } else {
        canvas = renderBlueprintCanvas(currentTheme, {
          showMeasurements: showMeas,
          showJoists: showJoists,
          showPlumbing: showPlumbing,
          showRadiant: showRadiant,
          showElectrical: showElectrical
        });
      }
      var dataUrl = canvas.toDataURL('image/png');
      var proj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
      var safeName = (proj ? proj.name : 'floorplan').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      var measCnt = (TV.Measure && TV.Measure.getMeasurements) ? TV.Measure.getMeasurements().length : 0;

      var modeTabsHtml = (isCustom && TV.Elevations) ? (
        '<div class="floor-mode-row" style="margin-bottom:8px;">' +
          '<button id="bp-view-plan"' + (activeView === 'floorplan' ? ' class="active"' : '') + '>🗺️ 2D Floorplan</button>' +
          '<button id="bp-view-elev"' + (activeView === 'elevations' ? ' class="active"' : '') + '>📐 Wall Elevations</button>' +
        '</div>'
      ) : '';

      var subControlsHtml = '';
      if (activeView === 'elevations' && isCustom && TV.Elevations) {
        var roomSelHtml = elevRooms.length >= 2
          ? '<label style="font-size:11px;display:inline-flex;align-items:center;gap:5px;color:var(--muted);">Room:' +
              '<select class="select-input" id="el-room-sel" style="width:auto;min-width:130px;padding:3px 6px;font-size:11px;">' +
                elevRooms.map(function(rm) {
                  return '<option value="' + escH(rm.id) + '"' + (rm.id === elevRoomId ? ' selected' : '') + '>' + escH(rm.name) + '</option>';
                }).join('') +
              '</select>' +
            '</label>'
          : '';
        subControlsHtml =
          '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:3px 0 7px;">' +
            roomSelHtml +
            '<div class="mr-pills" style="margin:0;">' +
              [
                ['north', 'North'], ['south', 'South'], ['east', 'East'], ['west', 'West'], ['all', 'All 4 Walls (Sheet)']
              ].map(function(w) {
                return '<button class="mr-pill' + (elevWall === w[0] ? ' active' : '') + '" data-el-wall="' + w[0] + '">' + w[1] + '</button>';
              }).join('') +
            '</div>' +
            '<label class="toggle-row" style="font-size:11px;padding:0;margin-left:auto;">' +
              '<input type="checkbox" id="el-show-mep"' + (elevShowMep ? ' checked' : '') + ' />' +
              'Show MEP Rough-In AFF' +
            '</label>' +
          '</div>';
      } else {
        subControlsHtml =
          '<div style="display:flex;gap:12px;flex-wrap:wrap;padding:2px 0 6px;">' +
            '<label class="toggle-row" style="font-size:11px;padding:0;">' +
              '<input type="checkbox" id="bp-show-meas"' + (showMeas ? ' checked' : '') + ' />' +
              'Show Tape Measurements (' + measCnt + ')' +
            '</label>' +
            '<label class="toggle-row" style="font-size:11px;padding:0;">' +
              '<input type="checkbox" id="bp-show-elec"' + (showElectrical ? ' checked' : '') + ' />' +
              'Show Electrical' +
            '</label>' +
            (isCustom
              ? '<label class="toggle-row" style="font-size:11px;padding:0;">' +
                  '<input type="checkbox" id="bp-show-joists"' + (showJoists ? ' checked' : '') + ' />' +
                  'Show Joist Layout' +
                '</label>' +
                '<label class="toggle-row" style="font-size:11px;padding:0;">' +
                  '<input type="checkbox" id="bp-show-plumb"' + (showPlumbing ? ' checked' : '') + ' />' +
                  'Show Plumbing' +
                '</label>' +
                '<label class="toggle-row" style="font-size:11px;padding:0;">' +
                  '<input type="checkbox" id="bp-show-radiant"' + (showRadiant ? ' checked' : '') + ' />' +
                  'Show Radiant Heat' +
                '</label>'
              : '') +
          '</div>';
      }

      modal.innerHTML =
        '<div class="modal-card" style="width:min(820px,96vw);max-height:92vh;overflow:auto;">' +
          '<div class="modal-head">' +
            '<h3>' + (activeView === 'elevations' ? '📐 2D Interior Wall Elevations' : '📐 2D Architectural Blueprint') + '</h3>' +
            '<button class="icon-btn" id="bp-close" title="Close">✕</button>' +
          '</div>' +
          modeTabsHtml +
          '<div class="mini-row" style="margin-bottom:6px;flex-wrap:wrap;">' +
            '<button class="mini-btn' + (currentTheme === 'light' ? ' primary' : '') + '" id="bp-light">Print White CAD</button>' +
            '<button class="mini-btn' + (currentTheme === 'blueprint' ? ' primary' : '') + '" id="bp-dark">Classic Blueprint Navy</button>' +
            '<button class="mini-btn primary" id="bp-dl">⬇ Download PNG</button>' +
            '<button class="mini-btn" id="bp-print">🖨 ' + (activeView === 'elevations' ? 'Print / Save Elevation PDF' : 'Print / Save PDF') + '</button>' +
            (isCustom ? '<button class="mini-btn primary" id="bp-bid-packet">📑 Full Bid Packet (PDF)</button>' : '') +
          '</div>' +
          subControlsHtml +
          '<div style="border:1px solid var(--panel-border);border-radius:8px;overflow:hidden;background:#0f172a;">' +
            '<img src="' + dataUrl + '" alt="' + (activeView === 'elevations' ? '2D Interior Wall Elevations' : '2D Blueprint') + '" style="width:100%;display:block;" />' +
          '</div>' +
        '</div>';

      modal.classList.add('show');
      document.getElementById('bp-close').onclick = function() { modal.classList.remove('show'); };
      var vpBtn = document.getElementById('bp-view-plan');
      if (vpBtn) vpBtn.onclick = function() { activeView = 'floorplan'; drawIntoModal(); };
      var veBtn = document.getElementById('bp-view-elev');
      if (veBtn) veBtn.onclick = function() { activeView = 'elevations'; drawIntoModal(); };
      document.getElementById('bp-light').onclick = function() { currentTheme = 'light'; drawIntoModal(); };
      document.getElementById('bp-dark').onclick = function() { currentTheme = 'blueprint'; drawIntoModal(); };

      if (activeView === 'elevations') {
        var rSel = document.getElementById('el-room-sel');
        if (rSel) rSel.onchange = function() { elevRoomId = this.value; drawIntoModal(); };
        modal.querySelectorAll('[data-el-wall]').forEach(function(btn) {
          btn.onclick = function() { elevWall = btn.getAttribute('data-el-wall'); drawIntoModal(); };
        });
        var mCb = document.getElementById('el-show-mep');
        if (mCb) mCb.onchange = function() { elevShowMep = this.checked; drawIntoModal(); };
      } else {
        document.getElementById('bp-show-meas').onchange = function() { showMeas = this.checked; drawIntoModal(); };
        var eCb = document.getElementById('bp-show-elec');
        if (eCb) eCb.onchange = function() { showElectrical = this.checked; drawIntoModal(); };
        var jCb = document.getElementById('bp-show-joists');
        if (jCb) jCb.onchange = function() { showJoists = this.checked; drawIntoModal(); };
        var pCb = document.getElementById('bp-show-plumb');
        if (pCb) pCb.onchange = function() { showPlumbing = this.checked; drawIntoModal(); };
        var rCb = document.getElementById('bp-show-radiant');
        if (rCb) rCb.onchange = function() { showRadiant = this.checked; drawIntoModal(); };
      }

      document.getElementById('bp-dl').onclick = function() {
        var a = document.createElement('a');
        a.href = dataUrl;
        a.download = activeView === 'elevations'
          ? ('timms-vision-' + safeName + '-elevations-' + elevWall + '.png')
          : ('timms-vision-' + safeName + '-blueprint.png');
        a.click();
        if (TV.showToast) TV.showToast(activeView === 'elevations' ? 'Downloaded 2D Wall Elevations PNG' : 'Downloaded 2D Blueprint PNG');
      };
      var bidBtn = document.getElementById('bp-bid-packet');
      if (bidBtn) bidBtn.onclick = function() {
        modal.classList.remove('show');
        if (TV.BidPacket && TV.BidPacket.openModal) TV.BidPacket.openModal();
      };
      document.getElementById('bp-print').onclick = function() {
        var w = window.open('', '_blank', 'width=1024,height=780');
        if (!w) { if (TV.showToast) TV.showToast('Allow popups to print/save PDF'); return; }
        var pTitle = activeView === 'elevations' ? 'Timms Vision Wall Elevations' : 'Timms Vision Blueprint';
        w.document.write('<!DOCTYPE html><html><head><title>' + pTitle + '</title><style>@page{size:landscape;margin:0.3in;}body{margin:0;display:flex;align-items:center;justify-content:center;background:#fff;}img{max-width:100%;max-height:100vh;}</style></head><body><img src="' + dataUrl + '" onload="setTimeout(function(){window.print();},150);" /></body></html>');
        w.document.close();
      };
    }

    drawIntoModal();
  }

  TV.Blueprint = {
    openModal: openBlueprintModal,
    renderCanvas: renderBlueprintCanvas
  };
})();
