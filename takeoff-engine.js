(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV) return;

  var TRADES = [
    'Framing & Sheet Goods',
    'Exterior Envelope & Window Install',
    'Finishes & Tile',
    'Electrical',
    'Plumbing & Radiant',
    'Fixtures & Cabinetry'
  ];

  // Realistic residential default unit prices (USD) — all user-editable & KV-persisted
  var DEFAULT_UNIT_PRICES = {
    'floor-joists': 24.00,
    'rim-joists': 26.00,
    'wall-studs': 4.85,
    'wall-plates': 5.40,
    'wall-headers': 18.00,
    'wall-sills': 6.50,
    'subfloor-sheets': 48.00,
    'wall-substrate-def': 17.50,
    'wall-substrate-wet': 42.00,
    'env-osb-sheathing': 19.50,
    'env-house-wrap': 155.00,
    'env-seam-tape': 14.50,
    'env-cap-nails': 22.00,
    'env-flashing-4': 24.00,
    'env-flashing-6': 32.00,
    'env-shims': 6.50,
    'env-quad-max': 11.50,
    'env-blue-foam': 8.50,
    'env-roofing-nails': 16.00,
    'finished-floor': 6.50,
    'wall-finish-main': 2.25,
    'wall-finish-accent': 4.75,
    'shower-tile': 9.50,
    'trim-base-casing': 3.25,
    'elec-devices': 28.00,
    'elec-lights': 65.00,
    'elec-wire': 0.85,
    'plumb-supply': 1.35,
    'plumb-dwv': 3.40,
    'plumb-stack-traps': 48.00,
    'radiant-electric': 16.50,
    'radiant-hydronic': 12.50,
    'fix-vanity-double': 1150.00,
    'fix-vanity-single': 680.00,
    'fix-walkin-shower': 1850.00,
    'fix-alcove-tub': 720.00,
    'fix-soaking-tub': 1350.00,
    'fix-toilet': 340.00,
    'fix-vanity-mirror': 220.00,
    'fix-towel-bar': 185.00,
    'fix-kitchen-island': 1450.00,
    'fix-kitchen-base-run': 1100.00,
    'fix-kitchen-sink-base': 640.00,
    'fix-refrigerator': 1890.00,
    'fix-range-oven': 1250.00,
    'fix-default': 320.00
  };

  function defaultState() {
    return {
      wastePct: 10,
      contingencyPct: 10,
      unitPrices: {},
      customLines: []
    };
  }

  var state = defaultState();
  var activeModalTab = 'takeoff';
  var activeRoomFilter = 'all';

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fmtMoney(n) {
    var v = Number(n) || 0;
    return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function polyLengthFeet(pts) {
    if (!Array.isArray(pts) || pts.length < 2) return 0;
    var sum = 0;
    for (var i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1];
      sum += Math.hypot((b[0] || 0) - (a[0] || 0), (b[1] || 0) - (a[1] || 0), (b[2] || 0) - (a[2] || 0));
    }
    return sum / 12;
  }

  function getUnitPrice(key, fallback) {
    if (state.unitPrices && state.unitPrices[key] !== undefined && state.unitPrices[key] !== '') {
      var v = Number(state.unitPrices[key]);
      if (!isNaN(v) && v >= 0) return v;
    }
    if (DEFAULT_UNIT_PRICES[key] !== undefined) return DEFAULT_UNIT_PRICES[key];
    return Number(fallback) || 0;
  }

  function notifyChanged() {
    if (TV.Projects && TV.Projects.scheduleAutoSave) TV.Projects.scheduleAutoSave();
  }

  // ---- Live Quantity Calculation Engine (Single-Room & Whole-Suite Multi-Room, Zero Shared-Wall Double Counting) ----
  function computeTakeoff() {
    var room = TV.room;
    var spec = (TV.getRoomSpec && TV.getRoomSpec()) || {};
    var CS = TV.ConstructionStack;
    var Fin = TV.Finishes;
    var MR = TV.MultiRoom;
    var wastePct = [0, 10, 15].indexOf(Number(state.wastePct)) >= 0 ? Number(state.wastePct) : 10;
    var wasteMult = 1 + wastePct / 100;

    var isMulti = !!(MR && MR.isMultiRoom(spec));
    var roomsList = isMulti
      ? MR.normalizeRooms(spec)
      : [{
          id: 'room-1',
          name: spec.rootRoomName || 'Main Room',
          x: 0, z: 0,
          w: Number(room.W) || Number(spec.w) || 144,
          d: Number(room.D) || Number(spec.d) || 120,
          h: Number(room.WALL_TOP_Y) || Number(spec.h) || 96,
          shape: spec.shape || 'rectangle',
          cutout: spec.cutout || null,
          wallMaterial: spec.wallMaterial || 'paint',
          wallColor: spec.wallColor || '#e9e6df',
          wallSwatch: spec.wallSwatch || null,
          floorType: spec.floorType || 'hardwood',
          floorColor: spec.floorColor || '',
          floorSwatch: spec.floorSwatch || null,
          trimColor: spec.trimColor || '#ffffff',
          trimFinishes: spec.trimFinishes || null,
          accentWall: spec.accentWall || null,
          openings: Array.isArray(spec.openings) ? spec.openings : [],
          partitions: Array.isArray(spec.partitions) ? spec.partitions : [],
          underlayment: spec.constructionStack && spec.constructionStack.underlayment,
          wallSubstrate: spec.constructionStack && spec.constructionStack.wallSubstrate,
          wallSubstrateOverrides: spec.constructionStack && spec.constructionStack.wallSubstrateOverrides
        }];

    var sharedWalls = (isMulti && MR) ? MR.detectSharedWalls(roomsList) : [];
    var items = (TV.Planner && TV.Planner.getItems) ? TV.Planner.getItems() : [];

    var suiteMetrics = CS ? CS.getStackMetrics(spec) : {
      stack: { joistSize: '2x10', joistSpacing: 16, joistDir: 'ew', subfloor: 'advantech', underlayment: 'none', studSize: '2x4', studSpacing: 16, wallSubstrate: 'drywall-12', wallSubstrateOverrides: {} }
    };
    var st = suiteMetrics.stack;

    // Map each item to its host room cleanly
    var roomById = {};
    roomsList.forEach(function(r) { roomById[r.id] = r; });
    var itemsByRoom = {};
    roomsList.forEach(function(r) { itemsByRoom[r.id] = []; });
    items.forEach(function(it) {
      var hr = (isMulti && MR) ? (MR.findRoomAt(roomsList, Number(it.x) || 0, Number(it.z) || 0) || roomsList[0]) : roomsList[0];
      itemsByRoom[hr.id].push(it);
    });

    // Helper: detect if an opening on (r, op) sits on a shared wall so its mirror cutout is deducted from the adjacent room's surface area
    var mirrorCutoutAreaByRoomWall = {};
    var sharedOpeningsDedupe = {};
    if (isMulti && MR) {
      roomsList.forEach(function(r) {
        var pw = MR.getRoomPolyAndWalls(r);
        var wMap = {};
        pw.walls.forEach(function(ws) { wMap[ws.name] = ws; });
        (r.openings || []).forEach(function(op) {
          var ws = wMap[op.wall];
          if (!ws) return;
          var ow = Math.max(18, Math.min(ws.len - 8, Number(op.w) || (op.type === 'french-door' ? 64 : op.type === 'archway' ? 54 : op.type === 'window' ? 36 : 30)));
          var oh = Math.max(24, Math.min((r.h || 96) - 6, Number(op.h) || (op.type === 'window' ? 48 : 80)));
          var maxOff = Math.max(0, ws.len / 2 - ow / 2 - 3);
          var ox = Math.max(-maxOff, Math.min(maxOff, Number(op.offset) || 0));
          var tx = Math.cos(ws.rotY), tz = -Math.sin(ws.rotY);
          var worldCtr = ws.axis === 'x' ? (ws.pos[0] + ox * tx) : (ws.pos[2] + ox * tz);

          for (var si = 0; si < sharedWalls.length; si++) {
            var sw = sharedWalls[si];
            var otherRoom = null, otherWall = null;
            if (sw.roomA.id === r.id && sw.wallA.name === op.wall && worldCtr - ow / 2 >= sw.s0 - 1 && worldCtr + ow / 2 <= sw.s1 + 1) {
              otherRoom = sw.roomB; otherWall = sw.wallB;
            } else if (sw.roomB.id === r.id && sw.wallB.name === op.wall && worldCtr - ow / 2 >= sw.s0 - 1 && worldCtr + ow / 2 <= sw.s1 + 1) {
              otherRoom = sw.roomA; otherWall = sw.wallA;
            }
            if (otherRoom && otherWall && ['door', 'pocket-door', 'french-door', 'archway'].indexOf(op.type) >= 0) {
              var mKey = otherRoom.id + ':' + otherWall.name;
              mirrorCutoutAreaByRoomWall[mKey] = (mirrorCutoutAreaByRoomWall[mKey] || 0) + (ow * oh) / 144;
              var dKey = sw.id + ':' + Math.round(worldCtr / 4);
              sharedOpeningsDedupe[dKey] = { op: op, ow: ow, oh: oh, sw: sw };
              break;
            }
          }
        });
      });
    }

    // ---- 1. Suite-Wide & Per-Room Geometry + Deduplicated Framing ----
    var totalNetFloorSqFt = 0;
    var totalNetWallSqFt = 0;
    var exteriorPerimIn = 0;
    var sharedWallLenIn = 0;
    var totalPartLenIn = 0;
    var totalDoorCutIn = 0;
    var totalCasingIn = 0;
    var totalWallCornerCount = 0;
    var totalPartCount = 0;
    var headerCount = 0;
    var pocketHeaderCount = 0;
    var headerTotalIn = 0;
    var openingStudsExtra = 0;

    sharedWalls.forEach(function(sw) {
      sharedWallLenIn += Math.max(0, sw.s1 - sw.s0);
    });

    var perRoomData = [];
    var underlayGroups = {}; // key -> { label, sqFt, roomNames[] }
    var defSubSqFtTotal = 0;
    var wetSubSqFtTotal = 0;
    var wetSubLabels = [];
    var countedSharedOpKeys = {};

    roomsList.forEach(function(r) {
      var rw = Number(r.w) || 120;
      var rd = Number(r.d) || 96;
      var rh = Number(r.h) || 96;
      var cut = MR ? MR.getRoomCutoutRect(r) : (room.getCutoutRect ? room.getCutoutRect() : null);
      var pw = MR ? MR.getRoomPolyAndWalls(r) : { walls: (room.getCustomWalls && room.getCustomWalls()) || [] };
      var rmM = (CS && CS.getRoomStackMetrics) ? CS.getRoomStackMetrics(r, spec) : suiteMetrics;

      var grossFl = (rw * rd) / 144;
      var cutFl = cut ? ((cut.xMax - cut.xMin) * (cut.zMax - cut.zMin)) / 144 : 0;
      var netFl = Math.max(1, +(grossFl - cutFl).toFixed(1));
      totalNetFloorSqFt += netFl;

      // Underlayment allocation per room (only rooms with an active underlayment!)
      var ulKey = rmM.underlaymentKey || 'none';
      if (ulKey !== 'none') {
        var ulLbl = (CS && CS.UNDERLAY_SPECS[ulKey]) ? CS.UNDERLAY_SPECS[ulKey].label : ulKey;
        if (!underlayGroups[ulKey]) underlayGroups[ulKey] = { key: ulKey, label: ulLbl, sqFt: 0, rooms: [], roomId: r.id };
        underlayGroups[ulKey].sqFt = +(underlayGroups[ulKey].sqFt + netFl).toFixed(1);
        if (underlayGroups[ulKey].rooms.indexOf(r.name) < 0) underlayGroups[ulKey].rooms.push(r.name);
      }

      // Per-wall surface areas (counting THIS room's interior drywall/finish side — both sides of shared walls get drywall!)
      // Exterior framing length deducts shared wall overlap so shared walls are framed ONLY ONCE!
      var rmPerimIn = 0;
      var rmExtIn = 0;
      var wallAreasByName = {};
      pw.walls.forEach(function(ws) {
        rmPerimIn += ws.len;
        totalWallCornerCount += 1;
        var shOverlap = 0;
        sharedWalls.forEach(function(sw) {
          if ((sw.roomA.id === r.id && sw.wallA.name === ws.name) || (sw.roomB.id === r.id && sw.wallB.name === ws.name)) {
            shOverlap += Math.max(0, sw.s1 - sw.s0);
          }
        });
        rmExtIn += Math.max(0, ws.len - shOverlap);
        var mirrorDeduct = mirrorCutoutAreaByRoomWall[r.id + ':' + ws.name] || 0;
        wallAreasByName[ws.name] = Math.max(0, (ws.len * rh) / 144 - mirrorDeduct);
      });
      exteriorPerimIn += rmExtIn;

      // Openings in room r
      var rmDoorCutIn = 0;
      var rmCasingIn = 0;
      (r.openings || []).forEach(function(op) {
        var ow = Number(op.w) || (op.type === 'french-door' ? 64 : op.type === 'door' || op.type === 'pocket-door' ? 30 : 36);
        var oh = Number(op.h) || (op.type === 'window' ? 48 : 80);
        var area = (ow * oh) / 144;
        if (wallAreasByName[op.wall] !== undefined) {
          wallAreasByName[op.wall] = Math.max(0, wallAreasByName[op.wall] - area);
        }
        var isPocket = op.type === 'pocket-door';
        if (op.type !== 'window') {
          rmDoorCutIn += isPocket ? (ow * 2) : ow;
        }
        rmCasingIn += (op.type === 'window' ? (ow * 2 + oh * 2) : (ow + oh * 2));

        // Deduplicate headers/framing for openings sitting on a welded shared wall
        var shKey = null;
        if (isMulti && MR) {
          var wsMatch = pw.walls.filter(function(w) { return w.name === op.wall; })[0];
          if (wsMatch) {
            var tx = Math.cos(wsMatch.rotY), tz = -Math.sin(wsMatch.rotY);
            var wCtr = wsMatch.axis === 'x' ? (wsMatch.pos[0] + (Number(op.offset) || 0) * tx) : (wsMatch.pos[2] + (Number(op.offset) || 0) * tz);
            for (var si = 0; si < sharedWalls.length; si++) {
              var sw = sharedWalls[si];
              if (((sw.roomA.id === r.id && sw.wallA.name === op.wall) || (sw.roomB.id === r.id && sw.wallB.name === op.wall)) && wCtr >= sw.s0 - 1 && wCtr <= sw.s1 + 1) {
                shKey = sw.id + ':' + Math.round(wCtr / 4);
                break;
              }
            }
          }
        }
        if (!shKey || !countedSharedOpKeys[shKey]) {
          if (shKey) countedSharedOpKeys[shKey] = true;
          headerCount += 1;
          if (isPocket) {
            pocketHeaderCount += 1;
            headerTotalIn += (ow * 2 + 3);
            openingStudsExtra += 6 + Math.max(1, Math.floor((ow * 2) / (st.studSpacing || 16)));
          } else {
            headerTotalIn += (ow + 3);
            openingStudsExtra += 4 + Math.max(1, Math.floor(ow / (st.studSpacing || 16)));
          }
          if (shKey && op.type !== 'window') rmCasingIn += (ow + oh * 2); // Both sides of shared wall cased
        }
      });

      // Partitions in room r
      var rmPartLenIn = 0;
      var rmPartSqFtTwoSides = 0;
      var rmPartWetSqFt = 0;
      var rOvs = (r.wallSubstrateOverrides && typeof r.wallSubstrateOverrides === 'object')
        ? r.wallSubstrateOverrides
        : (r.id === 'room-1' ? (st.wallSubstrateOverrides || {}) : {});
      var rDefSub = rmM.wallSubstrateKey || st.wallSubstrate;

      (r.partitions || []).forEach(function(pt, idx) {
        var pLen = Math.abs((Number(pt.end) || 0) - (Number(pt.start) || 0));
        var ph = Number(pt.h) || rh;
        var pid = pt.id || ('pt-' + idx);
        rmPartLenIn += pLen;
        totalPartCount += 1;
        var pOpArea = 0;
        if (pt.opening && pt.opening.type && pt.opening.type !== 'none') {
          var pow = Number(pt.opening.w) || 30;
          var poh = Number(pt.opening.h) || 80;
          pOpArea = (pow * poh) / 144;
          if (pt.opening.type !== 'pass-through') rmDoorCutIn += pow;
          rmCasingIn += (pow + poh * 2) * 2;
          headerCount += 1;
          headerTotalIn += (pow + 3);
          openingStudsExtra += 4;
        }
        var twoSideArea = Math.max(0, ((pLen * ph) / 144 - pOpArea) * 2);
        rmPartSqFtTwoSides += twoSideArea;
        var ovSub = rOvs[pid];
        if (ovSub && ovSub !== rDefSub) rmPartWetSqFt += twoSideArea;
      });
      totalPartLenIn += rmPartLenIn;
      totalDoorCutIn += rmDoorCutIn;
      totalCasingIn += rmCasingIn;

      // Room net wall surface areas (substrate + finish + accent split)
      var rmOuterWallNet = 0;
      var rmWetSqFt = rmPartWetSqFt;
      Object.keys(wallAreasByName).forEach(function(wn) {
        rmOuterWallNet += wallAreasByName[wn];
        var ov = rOvs[wn];
        if (ov && ov !== rDefSub) {
          rmWetSqFt += wallAreasByName[wn];
          var lbl = CS && CS.SUBSTRATE_SPECS[ov] ? CS.SUBSTRATE_SPECS[ov].short : ov;
          if (wetSubLabels.indexOf(lbl) < 0) wetSubLabels.push(lbl);
        }
      });
      var rmTotalWallSqFt = +(rmOuterWallNet + rmPartSqFtTwoSides).toFixed(1);
      totalNetWallSqFt += rmTotalWallSqFt;
      defSubSqFtTotal += Math.max(0, rmTotalWallSqFt - rmWetSqFt);
      wetSubSqFtTotal += rmWetSqFt;

      var accWallName = (r.accentWall && r.accentWall.wall) ? r.accentWall.wall : null;
      var rmAccentSqFt = (accWallName && wallAreasByName[accWallName]) ? +wallAreasByName[accWallName].toFixed(1) : 0;
      var rmMainWallSqFt = Math.max(0, +(rmTotalWallSqFt - rmAccentSqFt).toFixed(1));
      var rmTrimLfNet = +(((rmPerimIn + rmPartLenIn * 2 - rmDoorCutIn) + rmCasingIn) / 12).toFixed(1);

      // Shower surround tile inside room r
      var rmShowerSqFt = 0;
      var rmShowerTiles = [];
      (itemsByRoom[r.id] || []).forEach(function(it) {
        if (it.catalogId === 'walkin-shower') {
          rmShowerSqFt += (((Number(it.w) || 48) + (Number(it.d) || 36)) * Math.max(60, (Number(it.h) || 82) - 3)) / 144;
          var f = Fin ? Fin.normalizeItemFinishes(it) : null;
          if (f && Fin.SHOWER_TILES[f.showerTile]) {
            var tn = Fin.SHOWER_TILES[f.showerTile].label;
            if (rmShowerTiles.indexOf(tn) < 0) rmShowerTiles.push(tn);
          }
        }
      });
      rmShowerSqFt = +rmShowerSqFt.toFixed(1);

      perRoomData.push({
        room: r,
        metrics: rmM,
        netFloorSqFt: netFl,
        totalWallSqFt: rmTotalWallSqFt,
        mainWallSqFt: rmMainWallSqFt,
        accentWallSqFt: rmAccentSqFt,
        wetWallSqFt: +rmWetSqFt.toFixed(1),
        trimLfNet: rmTrimLfNet,
        showerTileSqFt: rmShowerSqFt,
        showerTiles: rmShowerTiles,
        items: itemsByRoom[r.id] || []
      });
    });

    totalNetFloorSqFt = +totalNetFloorSqFt.toFixed(1);
    totalNetWallSqFt = +totalNetWallSqFt.toFixed(1);

    // ---- Deduplicated Whole-Suite Framing Lumber Counts ----
    var jLines = (isMulti && CS && CS.computeSuiteJoistLines)
      ? CS.computeSuiteJoistLines(roomsList, st)
      : (CS ? CS.computeJoistLines(roomsList[0].w, roomsList[0].d, MR ? MR.getRoomCutoutRect(roomsList[0]) : (room.getCutoutRect ? room.getCutoutRect() : null), st) : []);
    var joistCountNet = jLines.length;
    var joistCountOrd = Math.ceil(joistCountNet * wasteMult);
    var avgJoistSpanFt = joistCountNet
      ? +(jLines.reduce(function(a, j) { return a + j.len; }, 0) / joistCountNet / 12).toFixed(1)
      : +(Math.min(roomsList[0].w, roomsList[0].d) / 12).toFixed(1);

    // Exterior perimeter rim joists ONLY (no double rims on shared walls!)
    var rimLfNet = +(exteriorPerimIn / 12).toFixed(1);
    var rimBoardsOrd = Math.max(2, Math.ceil((rimLfNet * wasteMult) / 12));

    // Wall studs & plates: Exterior walls + ONE copy of each welded shared wall + partitions (ZERO double counting!)
    var studSp = st.studSpacing || 16;
    var totalFramedWallIn = exteriorPerimIn + sharedWallLenIn + totalPartLenIn;
    var fieldStuds = Math.ceil(totalFramedWallIn / studSp) + Math.max(4, totalWallCornerCount - sharedWalls.length * 2) * 2 + totalPartCount * 2;
    var totalStudsNet = fieldStuds + openingStudsExtra;
    var totalStudsOrd = Math.ceil(totalStudsNet * wasteMult);

    var plateLfNet = +((totalFramedWallIn * 3 - totalDoorCutIn) / 12).toFixed(1);
    var plateSticksOrd = Math.max(2, Math.ceil((plateLfNet * wasteMult) / 8));
    var headerLfNet = +((headerTotalIn * 2) / 12).toFixed(1);

    // Build Lines
    var lines = [];
    function addLine(key, trade, itemLabel, specText, netQty, orderQty, unit, fallbackPrice, roomId, roomLabel) {
      var up = getUnitPrice(key, fallbackPrice);
      lines.push({
        key: key,
        roomId: roomId || 'suite',
        roomLabel: roomLabel || (isMulti ? 'Whole Suite' : roomsList[0].name),
        trade: trade,
        item: itemLabel,
        spec: specText,
        netQty: netQty,
        orderQty: orderQty,
        unit: unit,
        unitPrice: up,
        lineTotal: +(orderQty * up).toFixed(2)
      });
    }

    // ---- Trade 1: Framing & Sheet Goods ----
    var jLbl = CS && CS.JOIST_SPECS[st.joistSize] ? CS.JOIST_SPECS[st.joistSize].label : st.joistSize;
    addLine('floor-joists', 'Framing & Sheet Goods', 'Floor Joists (' + jLbl + ')',
      st.joistSpacing + '" OC (' + (st.joistDir === 'ns' ? 'N–S' : 'E–W') + '), avg span ' + avgJoistSpanFt + "'" + (isMulti ? ' • continuous suite' : ''),
      joistCountNet, joistCountOrd, 'pcs', 24, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);
    addLine('rim-joists', 'Framing & Sheet Goods', 'Perimeter Rim Joists (12\' boards)',
      jLbl + ' exterior perimeter (' + rimLfNet + ' LF net)',
      Math.ceil(rimLfNet / 12), rimBoardsOrd, 'boards', 26, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);

    var sLbl = CS && CS.STUD_SPECS[st.studSize] ? CS.STUD_SPECS[st.studSize].label : st.studSize;
    var swNote = sharedWalls.length ? (' • ' + sharedWalls.length + ' shared wall' + (sharedWalls.length === 1 ? '' : 's') + ' deduplicated') : '';
    addLine('wall-studs', 'Framing & Sheet Goods', 'Wall Studs (' + sLbl + ')',
      st.studSpacing + '" OC incl. corners, kings, jacks & cripples' + swNote,
      totalStudsNet, totalStudsOrd, 'studs', 4.85, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);
    addLine('wall-plates', 'Framing & Sheet Goods', 'Bottom & Double Top Plates (8\' sticks)',
      sLbl + ' (' + plateLfNet + ' LF net' + swNote + ')',
      Math.ceil(plateLfNet / 8), plateSticksOrd, 'sticks', 5.40, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);
    var isPostFrame = st.framingStyle === 'post-frame';
    if (headerCount > 0) {
      var pckNote = pocketHeaderCount > 0 ? (' incl. ' + pocketHeaderCount + ' × 2W pocket-door header' + (pocketHeaderCount === 1 ? '' : 's')) : '';
      addLine('wall-headers', 'Framing & Sheet Goods',
        isPostFrame ? 'Window & Door Headers (Double Flat 2×4)' : 'Door & Window Headers (Double 2×6)',
        headerCount + ' openings (' + headerLfNet + ' LF net' + pckNote + ')',
        headerCount, Math.ceil(headerCount * wasteMult), 'headers', isPostFrame ? 11.50 : 18, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);
    }

    // ---- Trade 1B: Framing Cut List (Exact Board Lengths & Counts per Opening & Wall) ----
    function fmtCutFrac(val) {
      var r = Math.round(Number(val || 0) * 8) / 8;
      var whole = Math.floor(r);
      var frac = Math.round((r - whole) * 8);
      if (frac === 8) { whole += 1; frac = 0; }
      var map = { 1: '1/8', 2: '1/4', 3: '3/8', 4: '1/2', 5: '5/8', 6: '3/4', 7: '7/8' };
      return frac ? (whole + '-' + map[frac] + '"') : (whole + '"');
    }
    var cutList = [];
    var extWindowCount = 0;
    var extDoorCount = 0;
    var extWindowPerimIn = 0;
    var extWallSqFt = 0;
    var sillBoardsCount = 0;
    var wallTitleMap = { back: 'Back / House Wall (-Z)', front: 'Front / Main Wall (+Z)', left: 'Left / Smaller Wall (-X)', right: 'Right / Door Wall (+X)' };

    roomsList.forEach(function(r) {
      var rh = Number(r.h) || 96;
      var topPlateH = isPostFrame ? 5.5 : 3.0;
      var studBotY = isPostFrame ? 1.75 : 1.5;
      var fullStudH = Math.max(24, rh - topPlateH - studBotY);
      var pwC = MR ? MR.getRoomPolyAndWalls(r) : { walls: (room.getCustomWalls && room.getCustomWalls()) || [] };

      pwC.walls.forEach(function(ws) {
        if (isPostFrame && ws.name !== 'back') {
          extWallSqFt += (ws.len * rh) / 144;
        }
        var wOps = (r.openings || []).filter(function(o) { return o && o.wall === ws.name; });
        var wDoorCut = 0;
        wOps.forEach(function(o) {
          if (o.type !== 'window') wDoorCut += Number(o.w) || 32;
        });
        var plateLen = Math.max(12, ws.len - wDoorCut);
        cutList.push({
          roomId: r.id, roomName: r.name,
          wall: wallTitleMap[ws.name] || ws.name,
          member: (isPostFrame && ws.name !== 'back') ? 'PT Bottom Plate (2×4)' : 'Bottom + Double Top Plates',
          qty: (isPostFrame && ws.name !== 'back') ? 1 : 3,
          cutLen: fmtCutFrac(plateLen),
          notes: (isPostFrame && ws.name !== 'back') ? 'Over blue sill seal between 4×4 posts' : 'Net wall length less door cutouts'
        });

        wOps.forEach(function(op) {
          var ow = Number(op.w) || (op.type === 'french-door' ? 64 : op.type === 'window' ? 36 : 32);
          var oh = Number(op.h) || (op.type === 'window' ? 48 : 80);
          var sy = op.type === 'window' ? (Number(op.sillY !== undefined ? op.sillY : 32)) : 0;
          var hdrY = sy + oh;
          var hdrLen = ow + 3.0;
          var jackH = Math.max(12, hdrY - studBotY);
          var lbl = op.label || (op.type === 'window' ? ('Window ' + fmtCutFrac(ow) + '×' + fmtCutFrac(oh)) : (op.type + ' ' + fmtCutFrac(ow) + '×' + fmtCutFrac(oh)));

          if (op.type === 'window') {
            extWindowCount += 1;
            extWindowPerimIn += (ow * 2 + oh * 2);
            sillBoardsCount += 1;
          } else if (ws.name !== 'back' || op.type === 'french-door') {
            extDoorCount += 1;
            extWindowPerimIn += (ow + oh * 2);
          }

          cutList.push({
            roomId: r.id, roomName: r.name,
            wall: wallTitleMap[ws.name] || ws.name,
            member: (isPostFrame && ws.name !== 'back') ? ('Double Flat 2×4 Header — ' + lbl) : ('Header — ' + lbl),
            qty: 2,
            cutLen: fmtCutFrac(hdrLen),
            notes: 'Bottom flush @ ' + fmtCutFrac(hdrY) + ' AFF'
          });
          cutList.push({
            roomId: r.id, roomName: r.name,
            wall: wallTitleMap[ws.name] || ws.name,
            member: 'King & Jack Studs — ' + lbl,
            qty: 4,
            cutLen: '2× ' + fmtCutFrac(fullStudH) + ' / 2× ' + fmtCutFrac(jackH),
            notes: '2 full kings + 2 trimmers under header'
          });
          if (op.type === 'window' && sy > 6) {
            var sillBot = Math.max(studBotY, sy - 1.5);
            var cripH = Math.max(2, sillBot - studBotY);
            var nCrip = isPostFrame
              ? Math.max(1, Math.floor((ow - 4) / (st.studSpacing || 16)))
              : Math.max(1, Math.floor(ow / (st.studSpacing || 16)));
            cutList.push({
              roomId: r.id, roomName: r.name,
              wall: wallTitleMap[ws.name] || ws.name,
              member: 'Single Flat 2×4 Rough Sill — ' + lbl,
              qty: 1,
              cutLen: fmtCutFrac(ow),
              notes: 'Sill top @ ' + fmtCutFrac(sy) + ' AFF' + (st.laserDatum && st.laserDatum.enabled ? (' (' + fmtCutFrac(st.laserDatum.heightY - sy) + ' ↓ from ' + st.laserDatum.heightY + '" laser)') : '')
            });
            cutList.push({
              roomId: r.id, roomName: r.name,
              wall: wallTitleMap[ws.name] || ws.name,
              member: 'Lower Cripples (' + (st.studSpacing || 16) + '" OC) — ' + lbl,
              qty: nCrip,
              cutLen: fmtCutFrac(cripH),
              notes: nCrip + ' cleanly spaced interior cripple' + (nCrip === 1 ? '' : 's') + ' under sill'
            });
          }
        });
      });
    });

    if (isPostFrame && sillBoardsCount > 0) {
      addLine('wall-sills', 'Framing & Sheet Goods', 'Single Flat 2×4 Window Rough Sills',
        sillBoardsCount + ' window bays (single flat 2×4 sill)',
        sillBoardsCount, Math.ceil(sillBoardsCount * wasteMult), 'pcs', 6.50, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);
    }

    // ---- Trade 1C: Exterior Envelope & Window Install (Auto-included when exterior window framing / post-frame is present) ----
    var totalExtOpenings = extWindowCount + extDoorCount;
    if (isPostFrame || extWindowCount > 0) {
      var envNetSqFt = isPostFrame
        ? Math.max(32, +(extWallSqFt - (extWindowCount * 12)).toFixed(1))
        : Math.max(32, +(totalNetWallSqFt * 0.5).toFixed(1));
      var osbSheetsNet = +(envNetSqFt / 32).toFixed(1);
      var osbSheetsOrd = Math.max(2, Math.ceil((envNetSqFt * wasteMult) / 32));
      var wrapRolls = Math.max(1, Math.ceil((envNetSqFt * 1.15) / 900));
      var flash4Rolls = Math.max(1, Math.ceil((extWindowPerimIn / 12) / 75));
      var flash6Rolls = Math.max(1, Math.ceil(((extWindowCount * 4 + extDoorCount * 3) * 1.2) / 75));
      var shimBundles = Math.max(1, Math.ceil(totalExtOpenings / 3));
      var quadTubes = Math.max(2, Math.ceil(totalExtOpenings * 0.75));
      var foamCans = Math.max(2, Math.ceil(totalExtOpenings * 0.5));
      var envRoomLbl = isMulti ? 'Whole Suite' : roomsList[0].name;

      addLine('env-osb-sheathing', 'Exterior Envelope & Window Install', 'Exterior Wall Sheathing (4×8 × 7/16" OSB)',
        envNetSqFt + ' sq ft net exterior wall area',
        osbSheetsNet, osbSheetsOrd, 'sheets', 19.50, 'suite', envRoomLbl);
      addLine('env-house-wrap', 'Exterior Envelope & Window Install', 'Non-Woven House Wrap (9\'×100\' Roll)',
        'Weather-resistive barrier w/ 6" overlap allowance',
        wrapRolls, wrapRolls, 'rolls', 155.00, 'suite', envRoomLbl);
      addLine('env-seam-tape', 'Exterior Envelope & Window Install', 'House Wrap Seam Tape',
        'Acrylic contractor sheathing & wrap tape',
        Math.max(1, wrapRolls * 2), Math.max(1, wrapRolls * 2), 'rolls', 14.50, 'suite', envRoomLbl);
      addLine('env-cap-nails', 'Exterior Envelope & Window Install', '1" Plastic Cap Nails (House Wrap)',
        '1,000-count box for securing non-woven wrap',
        1, 1, 'box', 22.00, 'suite', envRoomLbl);
      addLine('env-flashing-4', 'Exterior Envelope & Window Install', '4" Butyl / Acrylic Window Flashing Tape',
        'Jambs & head flanges for ' + totalExtOpenings + ' openings (' + Math.round(extWindowPerimIn / 12) + ' LF)',
        flash4Rolls, flash4Rolls, 'rolls', 24.00, 'suite', envRoomLbl);
      addLine('env-flashing-6', 'Exterior Envelope & Window Install', '6" Sill Pan Flashing Tape',
        'Flexible sill pan wrap under ' + extWindowCount + ' window' + (extWindowCount === 1 ? '' : 's'),
        flash6Rolls, flash6Rolls, 'rolls', 32.00, 'suite', envRoomLbl);
      addLine('env-shims', 'Exterior Envelope & Window Install', 'Composite Shims (Waterproof)',
        'Leveling & plumbing ' + totalExtOpenings + ' window/door frames',
        shimBundles, shimBundles, 'bundles', 6.50, 'suite', envRoomLbl);
      addLine('env-quad-max', 'Exterior Envelope & Window Install', 'OSI QUAD Max Exterior Sealant Caulk',
        '10 oz tubes for exterior flanges, trim & sill beads',
        quadTubes, quadTubes, 'tubes', 11.50, 'suite', envRoomLbl);
      addLine('env-blue-foam', 'Exterior Envelope & Window Install', 'Minimal-Expanding Blue Window & Door Spray Foam',
        '12 oz cans for insulating rough opening perimeter gaps',
        foamCans, foamCans, 'cans', 8.50, 'suite', envRoomLbl);
      addLine('env-roofing-nails', 'Exterior Envelope & Window Install', '1-1/2" Galvanized Roofing Nails (Window Flanges)',
        '5 lb box hot-dipped galvanized flange fasteners',
        1, 1, 'box', 16.00, 'suite', envRoomLbl);
    }

    var sfLbl = CS && CS.SUBFLOOR_SPECS[st.subfloor] ? CS.SUBFLOOR_SPECS[st.subfloor].label : st.subfloor;
    addLine('subfloor-sheets', 'Framing & Sheet Goods', 'Subfloor Sheathing (4×8 Sheets)',
      sfLbl + ' (' + totalNetFloorSqFt + ' sq ft net)',
      +(totalNetFloorSqFt / 32).toFixed(1), Math.max(1, Math.ceil((totalNetFloorSqFt * wasteMult) / 32)), 'sheets', 48, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);

    // Underlayment lines (respecting per-room selections!)
    if (isMulti) {
      perRoomData.forEach(function(rd) {
        var uk = rd.metrics.underlaymentKey || 'none';
        if (uk === 'none') return;
        var ulLbl = (CS && CS.UNDERLAY_SPECS[uk]) ? CS.UNDERLAY_SPECS[uk].label : uk;
        var ulSqFtOrd = Math.ceil(rd.netFloorSqFt * wasteMult);
        var isBoard = (uk === 'cement-14' || uk === 'cement-12');
        addLine('underlay-' + uk, 'Framing & Sheet Goods', 'Floor Underlayment — ' + rd.room.name,
          ulLbl + ' (' + rd.netFloorSqFt + ' sq ft net)',
          isBoard ? +(rd.netFloorSqFt / 15).toFixed(1) : rd.netFloorSqFt,
          isBoard ? Math.max(1, Math.ceil(ulSqFtOrd / 15)) : ulSqFtOrd,
          isBoard ? '3×5 bds' : 'sq ft', isBoard ? 16 : 2.8, rd.room.id, rd.room.name);
      });
    } else if (st.underlayment && st.underlayment !== 'none') {
      var ulLbl0 = CS && CS.UNDERLAY_SPECS[st.underlayment] ? CS.UNDERLAY_SPECS[st.underlayment].label : st.underlayment;
      var ulSqFtOrd0 = Math.ceil(totalNetFloorSqFt * wasteMult);
      var isBoard0 = (st.underlayment === 'cement-14' || st.underlayment === 'cement-12');
      addLine('underlayment', 'Framing & Sheet Goods', 'Floor Underlayment',
        ulLbl0 + ' (' + totalNetFloorSqFt + ' sq ft net)',
        isBoard0 ? +(totalNetFloorSqFt / 15).toFixed(1) : totalNetFloorSqFt,
        isBoard0 ? Math.max(1, Math.ceil(ulSqFtOrd0 / 15)) : ulSqFtOrd0,
        isBoard0 ? '3×5 bds' : 'sq ft', isBoard0 ? 16 : 2.8, 'room-1', roomsList[0].name);
    }

    var defSubLbl = CS && CS.SUBSTRATE_SPECS[st.wallSubstrate] ? CS.SUBSTRATE_SPECS[st.wallSubstrate].label : st.wallSubstrate;
    if (defSubSqFtTotal > 0.5) {
      addLine('wall-substrate-def', 'Framing & Sheet Goods', 'Wall Substrate (4×8 Sheets)',
        defSubLbl + ' (' + defSubSqFtTotal.toFixed(1) + ' sq ft net • both sides of shared walls)',
        +(defSubSqFtTotal / 32).toFixed(1), Math.max(1, Math.ceil((defSubSqFtTotal * wasteMult) / 32)), 'sheets', 17.5, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);
    }
    if (wetSubSqFtTotal > 0.5) {
      addLine('wall-substrate-wet', 'Framing & Sheet Goods', 'Wet-Zone Backing Override (4×8 Sheets)',
        (wetSubLabels.join(', ') || 'Waterproof Backing') + ' (' + wetSubSqFtTotal.toFixed(1) + ' sq ft net)',
        +(wetSubSqFtTotal / 32).toFixed(1), Math.max(1, Math.ceil((wetSubSqFtTotal * wasteMult) / 32)), 'sheets', 42, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);
    }

    // ---- Trade 2: Finishes & Tile (Per-Room in Multi-Room!) ----
    perRoomData.forEach(function(rd) {
      var r = rd.room;
      var suffix = isMulti ? (' — ' + r.name) : '';
      var flName = (r.floorSwatch && r.floorSwatch.img) ? 'Custom Photo Flooring' : (r.floorType || 'hardwood');
      addLine(isMulti ? ('finished-floor-' + r.id) : 'finished-floor', 'Finishes & Tile', 'Finished Flooring' + suffix,
        flName + (r.floorColor ? (' (' + r.floorColor + ')') : ''),
        rd.netFloorSqFt, Math.ceil(rd.netFloorSqFt * wasteMult), 'sq ft', 6.50, r.id, r.name);

      var wlName = (r.wallSwatch && r.wallSwatch.img) ? 'Custom Swatch Wallpaper' : (r.wallMaterial || 'paint');
      addLine(isMulti ? ('wall-finish-' + r.id) : 'wall-finish-main', 'Finishes & Tile', 'Wall Finish Surface' + suffix,
        wlName + ' (' + (r.wallColor || '#e9e6df') + ')',
        rd.mainWallSqFt, Math.ceil(rd.mainWallSqFt * wasteMult), 'sq ft', 2.25, r.id, r.name);

      if (rd.accentWallSqFt > 0.5 && r.accentWall) {
        addLine(isMulti ? ('wall-accent-' + r.id) : 'wall-finish-accent', 'Finishes & Tile', 'Accent Wall (' + r.accentWall.wall + ')' + suffix,
          (r.accentWall.material || 'paint') + ' (' + r.accentWall.color + ')',
          rd.accentWallSqFt, Math.ceil(rd.accentWallSqFt * wasteMult), 'sq ft', 4.75, r.id, r.name);
      }

      if (rd.showerTileSqFt > 0.5) {
        addLine('shower-tile', 'Finishes & Tile', 'Shower Surround Wall Tile' + suffix,
          (rd.showerTiles.join(', ') || 'Subway Tile') + ' (incl. waste)',
          rd.showerTileSqFt, Math.ceil(rd.showerTileSqFt * wasteMult), 'sq ft', 9.50, r.id, r.name);
      }

      var tf = Fin ? Fin.normalizeTrimFinishes(r) : { trimColor: r.trimColor || '#ffffff', trimStyle: 'painted' };
      addLine(isMulti ? ('trim-' + r.id) : 'trim-base-casing', 'Finishes & Tile', 'Baseboards & Casing' + suffix,
        (tf.trimStyle === 'wood' ? 'Stained Wood' : 'Painted') + ' (' + tf.trimColor + ')',
        rd.trimLfNet, Math.ceil(rd.trimLfNet * wasteMult), 'LF', 3.25, r.id, r.name);
    });

    // ---- Trade 3: Electrical (Per-Room Device Counts in Multi-Room + Suite Wire LF) ----
    var elec = (TV.Electrical && TV.Electrical.exportState) ? TV.Electrical.exportState() : { devices: [], runs: [] };
    var eDevs = Array.isArray(elec.devices) ? elec.devices : [];
    var eRuns = Array.isArray(elec.runs) ? elec.runs : [];
    var devCoords = {};
    var elecByRoom = {};
    roomsList.forEach(function(r) { elecByRoom[r.id] = { outlets: 0, lights: 0, room: r }; });

    eDevs.forEach(function(d) {
      devCoords[d.id] = [Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0];
      var rid = (d.roomId && elecByRoom[d.roomId]) ? d.roomId
        : ((isMulti && MR) ? (MR.findRoomAt(roomsList, Number(d.x) || 0, Number(d.z) || 0) || roomsList[0]).id : roomsList[0].id);
      var bucket = elecByRoom[rid] || elecByRoom[roomsList[0].id];
      var t = String(d.type || '');
      if (t.indexOf('recessed') >= 0 || t.indexOf('fan') >= 0 || t.indexOf('pendant') >= 0 || t.indexOf('sconce') >= 0 || t.indexOf('lantern') >= 0) bucket.lights++;
      else bucket.outlets++;
    });

    var wireLf = 0;
    eRuns.forEach(function(r) {
      var a = devCoords[r.fromId], b = devCoords[r.toId];
      if (a && b) wireLf += (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 12;
    });

    if (isMulti) {
      roomsList.forEach(function(r) {
        var eb = elecByRoom[r.id];
        if (!eb) return;
        if (eb.outlets > 0) {
          addLine('elec-devices', 'Electrical', 'Outlets, GFCI & Switches — ' + r.name,
            eb.outlets + ' rough-in boxes & devices',
            eb.outlets, eb.outlets, 'ea', 28, r.id, r.name);
        }
        if (eb.lights > 0) {
          addLine('elec-lights', 'Electrical', 'Lights, Sconces & Exhaust Fans — ' + r.name,
            eb.lights + ' ceiling/wall fixtures',
            eb.lights, eb.lights, 'ea', 65, r.id, r.name);
        }
      });
    } else {
      var eb0 = elecByRoom[roomsList[0].id];
      if (eb0 && eb0.outlets > 0) {
        addLine('elec-devices', 'Electrical', 'Outlets, GFCI & Switches',
          eb0.outlets + ' rough-in boxes & devices',
          eb0.outlets, eb0.outlets, 'ea', 28, roomsList[0].id, roomsList[0].name);
      }
      if (eb0 && eb0.lights > 0) {
        addLine('elec-lights', 'Electrical', 'Recessed Lights, Sconces & Fans',
          eb0.lights + ' ceiling/wall fixtures',
          eb0.lights, eb0.lights, 'ea', 65, roomsList[0].id, roomsList[0].name);
      }
    }
    if (wireLf > 0.5 || eDevs.length > 0) {
      var wireNet = Math.max(25, Math.round(wireLf * 1.15));
      addLine('elec-wire', 'Electrical', 'Romex NM-B Wire (12/2 & 14/2)',
        eRuns.length + ' circuits/runs (incl. 15% slack)',
        wireNet, Math.ceil(wireNet * wasteMult), 'LF', 0.85, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);
    }

    // ---- Trade 4: Plumbing & Multi-Zone Radiant ----
    var pData = (TV.Plumbing && TV.Plumbing.getBlueprintData) ? TV.Plumbing.getBlueprintData() : null;
    var maxH = roomsList.reduce(function(a, r) { return Math.max(a, Number(r.h) || 96); }, 96);
    if (pData && pData.plumbing && (pData.plumbing.stubs.length || pData.plumbing.customRuns.length)) {
      var supLf = 0;
      (pData.paths.hot || []).forEach(function(pl) { supLf += polyLengthFeet(pl); });
      (pData.paths.cold || []).forEach(function(pl) { supLf += polyLengthFeet(pl); });
      var dwvLf = 0;
      (pData.paths.dwv || []).forEach(function(pl) { dwvLf += polyLengthFeet(pl); });
      dwvLf += (maxH + 16) / 12;

      var supNet = Math.max(10, Math.round(supLf));
      var dwvNet = Math.max(10, Math.round(dwvLf));
      var supMatLbl = pData.plumbing.supplyMaterial === 'copper' ? 'Type L Copper' : 'PEX-A/B';
      var dwvMatLbl = (pData.plumbing.dwvMaterial || 'pvc').toUpperCase();
      addLine('plumb-supply', 'Plumbing & Radiant', 'Hot & Cold Supply Pipe (' + pData.plumbing.supplySize + '")',
        supMatLbl + ' (' + pData.plumbing.stubs.length + ' fixture stubs)',
        supNet, Math.ceil(supNet * wasteMult), 'LF', 1.35, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);
      addLine('plumb-dwv', 'Plumbing & Radiant', 'DWV Drain & Vent Pipe (' + dwvMatLbl + ')',
        '1-1/2"–' + pData.plumbing.stack.size + '" branches + shared main stack',
        dwvNet, Math.ceil(dwvNet * wasteMult), 'LF', 3.40, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);
      var trapCnt = (pData.paths.drains || []).length + 1;
      addLine('plumb-stack-traps', 'Plumbing & Radiant', 'P-Traps, Closet Flange & Fittings Kit',
        (pData.paths.drains || []).length + ' drains + 1 × ' + pData.plumbing.stack.size + '" stack cleanout',
        trapCnt, trapCnt, 'kits', 48, 'suite', isMulti ? 'Whole Suite' : roomsList[0].name);
    }
    if (pData && pData.radiant && pData.radiant.enabled && pData.radiantCalc && pData.radiantCalc.netSqFt > 0) {
      var rc = pData.radiantCalc;
      if (isMulti && Array.isArray(rc.zones) && rc.zones.length) {
        rc.zones.forEach(function(z) {
          if (z.netSqFt <= 0) return;
          if (pData.radiant.system === 'electric') {
            addLine('radiant-electric', 'Plumbing & Radiant', 'Electric Radiant Heat — ' + z.roomName,
              z.netSqFt + ' sq ft (~' + z.linearFt + ' LF cable, ' + z.watts + 'W ' + pData.radiant.voltage + 'V GFCI Thermostat)',
              z.netSqFt, Math.ceil(z.netSqFt), 'sq ft', 16.50, z.roomId, z.roomName);
          } else {
            addLine('radiant-hydronic', 'Plumbing & Radiant', 'Hydronic Radiant PEX — ' + z.roomName,
              z.netSqFt + ' sq ft (~' + z.linearFt + ' LF 1/2" PEX-A, ' + z.loops + ' loop(s), ~' + z.btuHr + ' BTU/hr)',
              z.netSqFt, Math.ceil(z.netSqFt), 'sq ft', 12.50, z.roomId, z.roomName);
          }
        });
      } else {
        if (pData.radiant.system === 'electric') {
          addLine('radiant-electric', 'Plumbing & Radiant', 'Electric Radiant Floor Heat Kit',
            rc.netSqFt + ' sq ft (~' + rc.linearFt + ' LF cable, ' + rc.watts + 'W ' + pData.radiant.voltage + 'V GFCI Thermostat)',
            rc.netSqFt, Math.ceil(rc.netSqFt), 'sq ft', 16.50, 'room-1', roomsList[0].name);
        } else {
          addLine('radiant-hydronic', 'Plumbing & Radiant', 'Hydronic Radiant PEX & Manifold System',
            rc.netSqFt + ' sq ft (~' + rc.linearFt + ' LF 1/2" PEX-A, ' + rc.loops + ' loop(s), ~' + rc.btuHr + ' BTU/hr, ' + (pData.radiant.hydronicPlacement === 'under-subfloor' ? 'Alum. Plates' : 'Over-Subfloor') + ')',
            rc.netSqFt, Math.ceil(rc.netSqFt), 'sq ft', 12.50, 'room-1', roomsList[0].name);
        }
      }
    }

    // ---- Trade 5: Fixtures & Cabinetry (Per-Room Grouped) ----
    perRoomData.forEach(function(rd) {
      var fixGroups = {};
      rd.items.forEach(function(it) {
        var cid = String(it.catalogId || 'custom');
        var finDesc = (Fin && Fin.describeItemForRender) ? Fin.describeItemForRender(it) : '';
        var dims = Math.round(it.w) + '"×' + Math.round(it.d) + '"×' + Math.round(it.h) + '"';
        var gKey = cid + '|' + dims + '|' + finDesc;
        if (!fixGroups[gKey]) {
          fixGroups[gKey] = { cid: cid, name: it.name || cid, dims: dims, finDesc: finDesc, count: 0 };
        }
        fixGroups[gKey].count++;
      });
      Object.keys(fixGroups).forEach(function(gk) {
        var fg = fixGroups[gk];
        var priceKey = 'fix-' + fg.cid;
        var defP = DEFAULT_UNIT_PRICES[priceKey] !== undefined ? DEFAULT_UNIT_PRICES[priceKey] : DEFAULT_UNIT_PRICES['fix-default'];
        addLine(priceKey, 'Fixtures & Cabinetry', fg.name + ' (' + fg.dims + ')',
          fg.finDesc || 'Standard finish',
          fg.count, fg.count, 'ea', defP, rd.room.id, rd.room.name);
      });
    });

    // ---- Custom Budget Line Items ----
    (state.customLines || []).forEach(function(cl) {
      var qty = Math.max(0, Number(cl.qty) || 1);
      var up = Math.max(0, Number(cl.unitPrice) || 0);
      lines.push({
        key: 'custom:' + cl.id,
        roomId: 'suite',
        roomLabel: isMulti ? 'Whole Suite' : roomsList[0].name,
        customId: cl.id,
        isCustom: true,
        trade: cl.trade || 'Finishes & Tile',
        item: cl.item || 'Custom Line Item',
        spec: cl.spec || 'User-added allowance / labor',
        netQty: qty,
        orderQty: qty,
        unit: cl.unit || 'ls',
        unitPrice: up,
        lineTotal: +(qty * up).toFixed(2)
      });
    });

    // Trade subtotals & Grand Total
    var tradeTotals = {};
    TRADES.forEach(function(t) { tradeTotals[t] = 0; });
    var subtotal = 0;
    lines.forEach(function(ln) {
      tradeTotals[ln.trade] = +((tradeTotals[ln.trade] || 0) + ln.lineTotal).toFixed(2);
      subtotal += ln.lineTotal;
    });
    subtotal = +subtotal.toFixed(2);
    var contPct = Math.max(0, Math.min(20, Number(state.contingencyPct) || 0));
    var contingencyAmt = +(subtotal * (contPct / 100)).toFixed(2);
    var grandTotal = +(subtotal + contingencyAmt).toFixed(2);

    // ---- Contractor Finish Schedule Rows (Per Room!) ----
    var finishSchedule = [];
    perRoomData.forEach(function(rd) {
      var r = rd.room;
      var flName = (r.floorSwatch && r.floorSwatch.img) ? 'Custom Photo Flooring' : (r.floorType || 'hardwood');
      var wlName = (r.wallSwatch && r.wallSwatch.img) ? 'Custom Swatch Wallpaper' : (r.wallMaterial || 'paint');
      var ulLbl = (rd.metrics.underlaymentKey && rd.metrics.underlaymentKey !== 'none' && CS && CS.UNDERLAY_SPECS[rd.metrics.underlaymentKey])
        ? (' • Underlay: ' + CS.UNDERLAY_SPECS[rd.metrics.underlaymentKey].short) : '';
      finishSchedule.push({ roomId: r.id, roomName: r.name, category: 'Flooring', element: (isMulti ? (r.name + ' Floor') : 'Main Room Floor'), finish: flName + (r.floorColor ? (' • ' + r.floorColor) : '') + ulLbl });
      finishSchedule.push({ roomId: r.id, roomName: r.name, category: 'Walls', element: (isMulti ? (r.name + ' Walls') : 'Main Wall Covering'), finish: wlName + ' • ' + (r.wallColor || '#e9e6df') });
      if (r.accentWall && r.accentWall.wall) {
        finishSchedule.push({ roomId: r.id, roomName: r.name, category: 'Walls', element: 'Accent Wall (' + r.accentWall.wall + ')', finish: (r.accentWall.material || 'paint') + ' • ' + r.accentWall.color });
      }
      var trimDesc = (Fin && Fin.describeTrimForRender) ? Fin.describeTrimForRender(r) : ('Trim ' + (r.trimColor || '#ffffff'));
      trimDesc.split('; ').forEach(function(seg, i) {
        finishSchedule.push({ roomId: r.id, roomName: r.name, category: 'Millwork & Openings', element: i === 0 ? 'Baseboards & Casing' : i === 1 ? 'Door Slabs' : 'Window Frames & Mullions', finish: seg });
      });
      rd.items.forEach(function(it) {
        var desc = (Fin && Fin.describeItemForRender) ? Fin.describeItemForRender(it) : '';
        if (desc) {
          finishSchedule.push({
            roomId: r.id,
            roomName: r.name,
            category: 'Fixtures & Cabinetry',
            element: (it.name || it.catalogId) + ' (' + Math.round(it.w) + '"×' + Math.round(it.d) + '")',
            finish: desc
          });
        }
      });
    });

    var dimsLabel = isMulti
      ? (roomsList.length + ' Connected Rooms (' + roomsList.map(function(r) { return r.name; }).join(' + ') + ')')
      : (Math.round(roomsList[0].w) + '" W × ' + Math.round(roomsList[0].d) + '" D × ' + Math.round(roomsList[0].h) + '" H');

    return {
      isMulti: isMulti,
      rooms: roomsList.map(function(r) { return { id: r.id, name: r.name, w: r.w, d: r.d }; }),
      sharedWallsCount: sharedWalls.length,
      roomDims: dimsLabel,
      netFloorSqFt: totalNetFloorSqFt,
      totalNetWallSqFt: totalNetWallSqFt,
      wastePct: wastePct,
      contingencyPct: contPct,
      lines: lines,
      tradeTotals: tradeTotals,
      subtotal: subtotal,
      contingencyAmt: contingencyAmt,
      grandTotal: grandTotal,
      finishSchedule: finishSchedule,
      cutList: cutList
    };
  }

  function isBudgetAllowed() {
    if (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly()) {
      return !!(TV.Share.includeBudget && TV.Share.includeBudget());
    }
    return true;
  }

  // ---- CSV Export (Includes Room Column for Multi-Room Suites!) ----
  function exportCSV(data) {
    function csvCell(v) {
      var s = String(v === undefined || v === null ? '' : v);
      if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    }
    var incBudget = isBudgetAllowed();
    var rows = incBudget
      ? [['Room', 'Trade', 'Item', 'Spec / Finish', 'Net Qty', 'Order Qty', 'Unit', 'Waste %', 'Unit Price', 'Line Total']]
      : [['Room', 'Trade', 'Item', 'Spec / Finish', 'Net Qty', 'Order Qty', 'Unit', 'Waste %']];
    data.lines.forEach(function(ln) {
      if (incBudget) {
        rows.push([
          ln.roomLabel || 'Whole Suite',
          ln.trade, ln.item, ln.spec, ln.netQty, ln.orderQty, ln.unit,
          ln.isCustom ? 0 : data.wastePct,
          ln.unitPrice.toFixed(2),
          ln.lineTotal.toFixed(2)
        ]);
      } else {
        rows.push([
          ln.roomLabel || 'Whole Suite',
          ln.trade, ln.item, ln.spec, ln.netQty, ln.orderQty, ln.unit,
          ln.isCustom ? 0 : data.wastePct
        ]);
      }
    });
    if (incBudget) {
      rows.push(['', '', 'Subtotal', '', '', '', '', '', '', data.subtotal.toFixed(2)]);
      rows.push(['', '', 'Contingency (' + data.contingencyPct + '%)', '', '', '', '', '', '', data.contingencyAmt.toFixed(2)]);
      rows.push(['', '', 'ESTIMATED GRAND TOTAL', '', '', '', '', '', '', data.grandTotal.toFixed(2)]);
    }

    var csv = '\uFEFF' + rows.map(function(r) { return r.map(csvCell).join(','); }).join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var proj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
    var safe = (proj ? proj.name : 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    var a = document.createElement('a');
    a.href = url;
    a.download = 'timms-vision-' + safe + '-takeoff.csv';
    a.click();
    setTimeout(function() { URL.revokeObjectURL(url); }, 1500);
    if (TV.showToast) TV.showToast('Exported Material Takeoff & Budget CSV!');
    return csv;
  }

  // ---- Print / Save Spec Packet (PDF) with Room-Grouped Finish Schedule ----
  function openPrintPacket(data) {
    var proj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
    var prof = TV.Projects && TV.Projects.getActiveProfile ? TV.Projects.getActiveProfile() : null;
    var title = (proj ? proj.name : 'Custom Remodel') + ' — Contractor Takeoff & Finish Schedule';

    var finSectionsHtml = '';
    if (data.isMulti) {
      finSectionsHtml = data.rooms.map(function(rm) {
        var rRows = data.finishSchedule.filter(function(f) { return f.roomId === rm.id; });
        return '<h3 style="margin:10px 0 4px;font-size:12px;color:#0f172a;">' + escHtml(rm.name) + ' (' + Math.round(rm.w) + '"×' + Math.round(rm.d) + '")</h3>' +
          '<table><thead><tr><th style="width:18%;">Category</th><th style="width:28%;">Element</th><th>Specified Finish &amp; Materials</th></tr></thead><tbody>' +
          rRows.map(function(f) {
            return '<tr><td><strong>' + escHtml(f.category) + '</strong></td><td>' + escHtml(f.element) + '</td><td>' + escHtml(f.finish) + '</td></tr>';
          }).join('') + '</tbody></table>';
      }).join('');
    } else {
      finSectionsHtml = '<table><thead><tr><th style="width:18%;">Category</th><th style="width:28%;">Element</th><th>Specified Finish &amp; Materials</th></tr></thead><tbody>' +
        data.finishSchedule.map(function(f) {
          return '<tr><td><strong>' + escHtml(f.category) + '</strong></td><td>' + escHtml(f.element) + '</td><td>' + escHtml(f.finish) + '</td></tr>';
        }).join('') + '</tbody></table>';
    }

    var incBudget = isBudgetAllowed();
    var lineRows = data.lines.map(function(ln) {
      return '<tr><td>' + escHtml(ln.roomLabel) + '</td><td>' + escHtml(ln.trade) + '</td><td><strong>' + escHtml(ln.item) + '</strong><div style="font-size:10px;color:#475569;">' + escHtml(ln.spec) + '</div></td><td style="text-align:right;">' + ln.orderQty + ' ' + escHtml(ln.unit) + '</td>' +
        (incBudget ? ('<td style="text-align:right;">' + fmtMoney(ln.unitPrice) + '</td><td style="text-align:right;"><strong>' + fmtMoney(ln.lineTotal) + '</strong></td>') : '') + '</tr>';
    }).join('');

    var html = '<!DOCTYPE html><html><head><title>' + escHtml(title) + '</title>' +
      '<style>@page{size:letter;margin:0.45in;}body{font-family:"Segoe UI",Arial,sans-serif;color:#0f172a;margin:0;padding:18px;background:#fff;font-size:11.5px;}' +
      'h1{margin:0 0 4px;font-size:19px;}h2{margin:16px 0 6px;font-size:13.5px;border-bottom:2px solid #0284c7;padding-bottom:3px;color:#0369a1;}' +
      '.meta{font-size:11px;color:#475569;margin-bottom:12px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;}' +
      'table{width:100%;border-collapse:collapse;margin-bottom:10px;}th,td{border:1px solid #cbd5e1;padding:5px 7px;text-align:left;vertical-align:top;}' +
      'th{background:#f1f5f9;font-size:10.5px;text-transform:uppercase;letter-spacing:0.3px;}' +
      '.totals{margin-left:auto;width:280px;border:1.5px solid #0f172a;padding:8px 10px;border-radius:6px;}' +
      '.trow{display:flex;justify-content:space-between;padding:2px 0;}.trow.grand{border-top:1.5px solid #0f172a;margin-top:4px;padding-top:5px;font-size:14px;font-weight:700;}</style></head><body>' +
      '<h1>TIMMS VISION — ' + escHtml(proj ? proj.name : 'Custom Project') + '</h1>' +
      '<div class="meta"><span><strong>Scope:</strong> ' + escHtml(data.roomDims) + ' • <strong>Floor:</strong> ' + data.netFloorSqFt + ' sq ft • <strong>Net Walls:</strong> ' + data.totalNetWallSqFt + ' sq ft</span>' +
      '<span>' + (prof ? ('Prepared for ' + escHtml(prof.name) + ' • ') : '') + new Date().toLocaleDateString() + ' • Waste: ' + data.wastePct + '%</span></div>' +
      '<h2>1. Contractor Finish Schedule</h2>' + finSectionsHtml +
      '<h2>2. Material Takeoff' + (incBudget ? ' &amp; Budget Estimate' : '') + '</h2>' +
      '<table><thead><tr><th style="width:14%;">Room</th><th style="width:16%;">Trade</th><th>Item &amp; Spec</th><th style="width:14%;text-align:right;">Order Qty</th>' +
        (incBudget ? '<th style="width:11%;text-align:right;">Unit Price</th><th style="width:13%;text-align:right;">Total</th>' : '') +
      '</tr></thead><tbody>' + lineRows + '</tbody></table>' +
      (incBudget ? (
        '<div class="totals">' +
          '<div class="trow"><span>Materials &amp; Allowances Subtotal</span><span>' + fmtMoney(data.subtotal) + '</span></div>' +
          '<div class="trow"><span>Contingency (' + data.contingencyPct + '%)</span><span>' + fmtMoney(data.contingencyAmt) + '</span></div>' +
          '<div class="trow grand"><span>Grand Total</span><span>' + fmtMoney(data.grandTotal) + '</span></div>' +
        '</div>'
      ) : '') +
      '</body></html>';

    var w = window.open('', '_blank', 'width=980,height=780');
    if (!w) {
      if (TV.showToast) TV.showToast('Allow popups to open Print / Save PDF Spec Packet');
      return html;
    }
    w.document.write(html);
    w.document.close();
    setTimeout(function() { try { w.print(); } catch (e) {} }, 250);
    return html;
  }

  // ---- Interactive Modal (#profile-modal) ----
  function openModal() {
    var modal = document.getElementById('profile-modal');
    if (!modal) return;
    if (!TV.room || !TV.room.isCustomRoom) {
      if (TV.showToast) TV.showToast('My Porch uses the dedicated Cut List tab. Open a Custom Room for Takeoff & Spec.');
      return;
    }

    function renderModal() {
      var data = computeTakeoff();
      if (!data.isMulti || (activeRoomFilter !== 'all' && !data.rooms.some(function(r) { return r.id === activeRoomFilter; }))) {
        activeRoomFilter = 'all';
      }

      var filteredLines = activeRoomFilter === 'all'
        ? data.lines
        : data.lines.filter(function(l) { return l.roomId === activeRoomFilter; });
      var filteredSchedule = activeRoomFilter === 'all'
        ? data.finishSchedule
        : data.finishSchedule.filter(function(f) { return f.roomId === activeRoomFilter; });

      var roomFilterHtml = (data.isMulti && activeModalTab !== 'budget') ? (
        '<div class="mr-pills" id="tk-room-filter" style="margin-bottom:8px;">' +
          '<button class="mr-pill' + (activeRoomFilter === 'all' ? ' active' : '') + '" data-tk-room="all">All Rooms (Whole Suite)</button>' +
          data.rooms.map(function(rm) {
            return '<button class="mr-pill' + (activeRoomFilter === rm.id ? ' active' : '') + '" data-tk-room="' + escHtml(rm.id) + '">' + escHtml(rm.name) + '</button>';
          }).join('') +
        '</div>'
      ) : '';

      var bodyHtml = '';

      if (activeModalTab === 'takeoff') {
        var showPrices = isBudgetAllowed();
        bodyHtml = roomFilterHtml + TRADES.map(function(tr) {
          var trLines = filteredLines.filter(function(l) { return l.trade === tr; });
          if (!trLines.length) return '';
          var trSum = trLines.reduce(function(a, l) { return a + l.lineTotal; }, 0);
          return (
            '<div style="margin-bottom:10px;">' +
              '<div style="font-size:11px;font-weight:700;color:var(--accent);text-transform:uppercase;margin-bottom:4px;display:flex;justify-content:space-between;">' +
                '<span>' + escHtml(tr) + '</span>' + (showPrices ? ('<span>' + fmtMoney(trSum) + '</span>') : '') +
              '</div>' +
              '<table style="width:100%;border-collapse:collapse;font-size:11px;">' +
                '<thead><tr style="border-bottom:1px solid var(--panel-border);color:var(--muted);text-align:left;">' +
                  (data.isMulti ? '<th style="padding:4px 5px;width:18%;">Room</th>' : '') +
                  '<th style="padding:4px 5px;">Item &amp; Spec</th><th style="padding:4px 5px;text-align:right;">Net</th><th style="padding:4px 5px;text-align:right;">Order (+' + data.wastePct + '%)</th>' +
                '</tr></thead><tbody>' +
                trLines.map(function(ln) {
                  return '<tr style="border-bottom:1px solid rgba(148,163,184,0.12);">' +
                    (data.isMulti ? '<td style="padding:5px;color:#7dd3fc;font-weight:600;white-space:nowrap;">' + escHtml(ln.roomLabel) + '</td>' : '') +
                    '<td style="padding:5px;"><strong>' + escHtml(ln.item) + '</strong><div style="font-size:10px;color:var(--muted);">' + escHtml(ln.spec) + '</div></td>' +
                    '<td style="padding:5px;text-align:right;color:var(--muted);white-space:nowrap;">' + ln.netQty + ' ' + escHtml(ln.unit) + '</td>' +
                    '<td style="padding:5px;text-align:right;font-weight:700;color:#86efac;white-space:nowrap;">' + ln.orderQty + ' ' + escHtml(ln.unit) + '</td>' +
                  '</tr>';
                }).join('') +
              '</tbody></table>' +
            '</div>'
          );
        }).join('');
      } else if (activeModalTab === 'cutlist') {
        var filteredCuts = activeRoomFilter === 'all'
          ? (data.cutList || [])
          : (data.cutList || []).filter(function(c) { return c.roomId === activeRoomFilter; });
        bodyHtml = roomFilterHtml +
          '<table style="width:100%;border-collapse:collapse;font-size:11px;">' +
            '<thead><tr style="border-bottom:1px solid var(--panel-border);color:var(--muted);text-align:left;">' +
              (data.isMulti ? '<th style="padding:5px;">Room</th>' : '') +
              '<th style="padding:5px;">Wall</th><th style="padding:5px;">Framing Member</th><th style="padding:5px;text-align:right;">Qty</th><th style="padding:5px;text-align:right;">Cut Length</th><th style="padding:5px;">Notes</th>' +
            '</tr></thead><tbody>' +
            filteredCuts.map(function(c) {
              return '<tr style="border-bottom:1px solid rgba(148,163,184,0.12);">' +
                (data.isMulti ? '<td style="padding:5px;color:#7dd3fc;font-weight:600;white-space:nowrap;">' + escHtml(c.roomName) + '</td>' : '') +
                '<td style="padding:5px;color:var(--accent);font-weight:600;white-space:nowrap;">' + escHtml(c.wall) + '</td>' +
                '<td style="padding:5px;font-weight:600;">' + escHtml(c.member) + '</td>' +
                '<td style="padding:5px;text-align:right;font-weight:700;color:#86efac;white-space:nowrap;">' + c.qty + '</td>' +
                '<td style="padding:5px;text-align:right;font-weight:700;color:#fde68a;white-space:nowrap;">' + escHtml(c.cutLen) + '</td>' +
                '<td style="padding:5px;color:var(--muted);font-size:10px;">' + escHtml(c.notes) + '</td>' +
              '</tr>';
            }).join('') +
          '</tbody></table>';
      } else if (activeModalTab === 'schedule') {
        bodyHtml = roomFilterHtml +
          '<table style="width:100%;border-collapse:collapse;font-size:11.5px;">' +
            '<thead><tr style="border-bottom:1px solid var(--panel-border);color:var(--muted);text-align:left;">' +
              (data.isMulti ? '<th style="padding:5px;">Room</th>' : '') +
              '<th style="padding:5px;">Category</th><th style="padding:5px;">Element</th><th style="padding:5px;">Specified Finish</th>' +
            '</tr></thead><tbody>' +
            filteredSchedule.map(function(f) {
              return '<tr style="border-bottom:1px solid rgba(148,163,184,0.14);">' +
                (data.isMulti ? '<td style="padding:6px 5px;color:#7dd3fc;font-weight:700;white-space:nowrap;">' + escHtml(f.roomName) + '</td>' : '') +
                '<td style="padding:6px 5px;color:var(--accent);font-weight:700;white-space:nowrap;">' + escHtml(f.category) + '</td>' +
                '<td style="padding:6px 5px;font-weight:600;">' + escHtml(f.element) + '</td>' +
                '<td style="padding:6px 5px;color:#e2e8f0;">' + escHtml(f.finish) + '</td>' +
              '</tr>';
            }).join('') +
          '</tbody></table>';
      } else {
        // Budget & Cost Sheet Tab (Whole Suite Consolidated)
        bodyHtml =
          TRADES.map(function(tr) {
            var trLines = data.lines.filter(function(l) { return l.trade === tr; });
            if (!trLines.length) return '';
            return (
              '<div style="margin-bottom:10px;">' +
                '<div style="font-size:11px;font-weight:700;color:var(--accent);text-transform:uppercase;margin-bottom:4px;display:flex;justify-content:space-between;">' +
                  '<span>' + escHtml(tr) + '</span><span>' + fmtMoney(data.tradeTotals[tr] || 0) + '</span>' +
                '</div>' +
                '<table style="width:100%;border-collapse:collapse;font-size:11px;">' +
                  '<thead><tr style="border-bottom:1px solid var(--panel-border);color:var(--muted);text-align:left;">' +
                    (data.isMulti ? '<th style="padding:4px 5px;">Room</th>' : '') +
                    '<th style="padding:4px 5px;">Line Item</th><th style="padding:4px 5px;text-align:right;">Qty</th><th style="padding:4px 5px;text-align:right;">Unit $</th><th style="padding:4px 5px;text-align:right;">Total</th><th></th>' +
                  '</tr></thead><tbody>' +
                  trLines.map(function(ln) {
                    return '<tr style="border-bottom:1px solid rgba(148,163,184,0.12);">' +
                      (data.isMulti ? '<td style="padding:4px 5px;color:#7dd3fc;font-weight:600;white-space:nowrap;">' + escHtml(ln.roomLabel) + '</td>' : '') +
                      '<td style="padding:4px 5px;"><strong>' + escHtml(ln.item) + '</strong><div style="font-size:9.5px;color:var(--muted);">' + escHtml(ln.spec) + '</div></td>' +
                      '<td style="padding:4px 5px;text-align:right;white-space:nowrap;">' + ln.orderQty + ' ' + escHtml(ln.unit) + '</td>' +
                      '<td style="padding:4px 5px;text-align:right;"><input type="number" class="text-input tk-price-inp" data-pkey="' + escHtml(ln.key) + '"' + (ln.isCustom ? (' data-cid="' + escHtml(ln.customId) + '"') : '') + ' value="' + ln.unitPrice.toFixed(2) + '" min="0" step="0.5" style="width:74px;padding:2px 5px;font-size:11px;text-align:right;" /></td>' +
                      '<td style="padding:4px 5px;text-align:right;font-weight:700;white-space:nowrap;">' + fmtMoney(ln.lineTotal) + '</td>' +
                      '<td style="padding:4px 2px;text-align:right;">' + (ln.isCustom ? '<button class="mini-btn danger tk-del-custom" data-cid="' + escHtml(ln.customId) + '" style="padding:1px 5px;font-size:10px;">×</button>' : '') + '</td>' +
                    '</tr>';
                  }).join('') +
                '</tbody></table>' +
              '</div>'
            );
          }).join('') +
          '<div style="padding:8px;border-radius:7px;background:rgba(15,23,42,0.55);border:1px solid var(--panel-border);margin:8px 0;">' +
            '<div style="font-size:10.5px;font-weight:700;color:var(--accent);text-transform:uppercase;margin-bottom:5px;">+ Add Custom Line Item (Labor, Permits, Dumpster)</div>' +
            '<div style="display:grid;grid-template-columns:1.2fr 1.6fr 0.6fr 0.7fr 0.9fr auto;gap:4px;align-items:center;">' +
              '<select class="select-input" id="tk-add-trade" style="padding:4px;font-size:10.5px;">' + TRADES.map(function(t) { return '<option value="' + escHtml(t) + '">' + escHtml(t) + '</option>'; }).join('') + '</select>' +
              '<input type="text" class="text-input" id="tk-add-name" placeholder="e.g. Tile Labor" style="padding:4px 6px;font-size:11px;" />' +
              '<input type="number" class="text-input" id="tk-add-qty" value="1" min="1" step="1" style="padding:4px;font-size:11px;" />' +
              '<input type="text" class="text-input" id="tk-add-unit" value="ls" placeholder="unit" style="padding:4px;font-size:11px;" />' +
              '<input type="number" class="text-input" id="tk-add-price" value="1500" min="0" step="25" placeholder="$" style="padding:4px;font-size:11px;" />' +
              '<button class="mini-btn primary" id="tk-add-btn" style="padding:4px 9px;font-size:11px;">+ Add</button>' +
            '</div>' +
          '</div>' +
          '<div style="padding:9px 11px;border-radius:8px;background:rgba(14,165,233,0.12);border:1px solid rgba(56,189,248,0.35);">' +
            '<div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:4px;"><span>Subtotal</span><strong>' + fmtMoney(data.subtotal) + '</strong></div>' +
            '<div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;margin-bottom:5px;">' +
              '<label style="display:flex;align-items:center;gap:6px;">Contingency: <select class="select-input" id="tk-cont-pct" style="width:68px;padding:2px 4px;font-size:11px;">' +
                [0, 5, 10, 15, 20].map(function(p) { return '<option value="' + p + '"' + (data.contingencyPct === p ? ' selected' : '') + '>' + p + '%</option>'; }).join('') +
              '</select></label>' +
              '<strong>' + fmtMoney(data.contingencyAmt) + '</strong>' +
            '</div>' +
            '<div style="display:flex;justify-content:space-between;font-size:15px;font-weight:700;padding-top:5px;border-top:1px solid rgba(56,189,248,0.35);color:#f0f9ff;">' +
              '<span>Estimated Grand Total</span><span id="tk-grand-total">' + fmtMoney(data.grandTotal) + '</span>' +
            '</div>' +
          '</div>';
      }

      var incBudget = isBudgetAllowed();
      var isROShare = !!(TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly());
      if (!incBudget && activeModalTab === 'budget') activeModalTab = 'takeoff';

      modal.innerHTML =
        '<div class="modal-card" style="width:min(880px,96vw);max-height:92vh;overflow:auto;">' +
          '<div class="modal-head">' +
            '<h3>📋 Material Takeoff' + (incBudget ? ', Finish Schedule &amp; Budget' : ' &amp; Contractor Finish Schedule') + '</h3>' +
            '<button class="icon-btn" id="tk-close" title="Close">✕</button>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;font-size:11px;color:var(--muted);">' +
            '<span>' + escHtml(data.roomDims) + ' • Floor: <strong style="color:var(--text);">' + data.netFloorSqFt + ' sq ft</strong> • Walls: <strong style="color:var(--text);">' + data.totalNetWallSqFt + ' sq ft</strong></span>' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '<label style="display:flex;align-items:center;gap:4px;">Waste:' +
                '<select class="select-input" id="tk-waste-pct" style="width:64px;padding:2px 4px;font-size:11px;">' +
                  '<option value="0"' + (data.wastePct === 0 ? ' selected' : '') + '>0%</option>' +
                  '<option value="10"' + (data.wastePct === 10 ? ' selected' : '') + '>10%</option>' +
                  '<option value="15"' + (data.wastePct === 15 ? ' selected' : '') + '>15%</option>' +
                '</select>' +
              '</label>' +
              '<button class="mini-btn primary" id="tk-bid-packet" style="flex:0 0 auto;padding:4px 9px;">📑 Full Bid Packet (PDF)</button>' +
              '<button class="mini-btn" id="tk-export-csv" style="flex:0 0 auto;padding:4px 9px;">⬇ Export CSV</button>' +
              '<button class="mini-btn" id="tk-print-pdf" style="flex:0 0 auto;padding:4px 9px;">🖨️ Quick Print</button>' +
            '</div>' +
          '</div>' +
          '<div class="floor-mode-row" style="margin-bottom:10px;">' +
            '<button id="tk-tab-takeoff"' + (activeModalTab === 'takeoff' ? ' class="active"' : '') + '>📦 Material Takeoff (' + data.lines.length + ')</button>' +
            '<button id="tk-tab-cutlist"' + (activeModalTab === 'cutlist' ? ' class="active"' : '') + '>🪚 Framing Cut List (' + (data.cutList ? data.cutList.length : 0) + ')</button>' +
            '<button id="tk-tab-schedule"' + (activeModalTab === 'schedule' ? ' class="active"' : '') + '>🎨 Finish Schedule (' + data.finishSchedule.length + ')</button>' +
            (incBudget ? '<button id="tk-tab-budget"' + (activeModalTab === 'budget' ? ' class="active"' : '') + '>💵 Budget (' + fmtMoney(data.grandTotal) + ')</button>' : '') +
          '</div>' +
          '<div id="tk-body">' + bodyHtml + '</div>' +
        '</div>';

      modal.classList.add('show');
      document.getElementById('tk-close').onclick = function() { modal.classList.remove('show'); };
      document.getElementById('tk-tab-takeoff').onclick = function() { activeModalTab = 'takeoff'; renderModal(); };
      document.getElementById('tk-tab-cutlist').onclick = function() { activeModalTab = 'cutlist'; renderModal(); };
      document.getElementById('tk-tab-schedule').onclick = function() { activeModalTab = 'schedule'; renderModal(); };
      var budTabBtn = document.getElementById('tk-tab-budget');
      if (budTabBtn) budTabBtn.onclick = function() { if (isBudgetAllowed()) { activeModalTab = 'budget'; renderModal(); } };
      modal.querySelectorAll('[data-tk-room]').forEach(function(btn) {
        btn.onclick = function() { activeRoomFilter = btn.getAttribute('data-tk-room') || 'all'; renderModal(); };
      });
      document.getElementById('tk-waste-pct').onchange = function() {
        state.wastePct = Number(this.value) || 0;
        if (!isROShare) notifyChanged();
        renderModal();
      };
      var bidBtn = document.getElementById('tk-bid-packet');
      if (bidBtn) bidBtn.onclick = function() {
        modal.classList.remove('show');
        if (TV.BidPacket && TV.BidPacket.openModal) TV.BidPacket.openModal();
      };
      document.getElementById('tk-export-csv').onclick = function() { exportCSV(computeTakeoff()); };
      document.getElementById('tk-print-pdf').onclick = function() { openPrintPacket(computeTakeoff()); };

      var contEl = document.getElementById('tk-cont-pct');
      if (contEl) {
        if (isROShare) contEl.disabled = true;
        contEl.onchange = function() {
          if (isROShare) return;
          state.contingencyPct = Number(this.value) || 0;
          notifyChanged();
          renderModal();
        };
      }
      modal.querySelectorAll('.tk-price-inp').forEach(function(inp) {
        if (isROShare) inp.disabled = true;
        inp.onchange = function() {
          if (isROShare) return;
          var v = Math.max(0, Number(this.value) || 0);
          var cid = this.getAttribute('data-cid');
          if (cid) {
            (state.customLines || []).forEach(function(cl) { if (cl.id === cid) cl.unitPrice = v; });
          } else {
            state.unitPrices[this.getAttribute('data-pkey')] = v;
          }
          notifyChanged();
          renderModal();
        };
      });
      modal.querySelectorAll('.tk-del-custom').forEach(function(btn) {
        if (isROShare) { btn.style.display = 'none'; return; }
        btn.onclick = function() {
          var cid = btn.getAttribute('data-cid');
          state.customLines = (state.customLines || []).filter(function(cl) { return cl.id !== cid; });
          notifyChanged();
          renderModal();
        };
      });
      var addBtn = document.getElementById('tk-add-btn');
      if (addBtn) {
        if (isROShare) addBtn.disabled = true;
        addBtn.onclick = function() {
          if (isROShare) return;
          var name = (document.getElementById('tk-add-name').value || '').trim();
          if (!name) { if (TV.showToast) TV.showToast('Enter a line item name first'); return; }
          state.customLines.push({
            id: 'cl-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            trade: document.getElementById('tk-add-trade').value || 'Finishes & Tile',
            item: name.slice(0, 60),
            qty: Math.max(1, Number(document.getElementById('tk-add-qty').value) || 1),
            unit: (document.getElementById('tk-add-unit').value || 'ls').trim().slice(0, 12) || 'ls',
            unitPrice: Math.max(0, Number(document.getElementById('tk-add-price').value) || 0),
            spec: 'Custom allowance / labor'
          });
          notifyChanged();
          renderModal();
        };
      }
    }

    renderModal();
  }

  function exportState() {
    return JSON.parse(JSON.stringify(state));
  }

  function loadState(raw) {
    state = defaultState();
    if (raw && typeof raw === 'object') {
      if ([0, 10, 15].indexOf(Number(raw.wastePct)) >= 0) state.wastePct = Number(raw.wastePct);
      if (!isNaN(Number(raw.contingencyPct))) state.contingencyPct = Math.max(0, Math.min(20, Number(raw.contingencyPct)));
      if (raw.unitPrices && typeof raw.unitPrices === 'object') state.unitPrices = JSON.parse(JSON.stringify(raw.unitPrices));
      if (Array.isArray(raw.customLines)) state.customLines = JSON.parse(JSON.stringify(raw.customLines));
    }
  }

  var topBtn = document.getElementById('btn-takeoff-spec');
  if (topBtn) topBtn.addEventListener('click', openModal);

  TV.Takeoff = {
    openModal: openModal,
    compute: computeTakeoff,
    exportCSV: function() { return exportCSV(computeTakeoff()); },
    exportState: exportState,
    loadState: loadState
  };
})();
