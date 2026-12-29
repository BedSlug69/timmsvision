(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV) return;

  var TRADES = [
    'Framing & Sheet Goods',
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
    'subfloor-sheets': 48.00,
    'underlayment': 28.00,
    'wall-substrate-def': 17.50,
    'wall-substrate-wet': 42.00,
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

  // ---- Live Quantity Calculation Engine (Custom / L-Shape / Remodel Projects) ----
  function computeTakeoff() {
    var room = TV.room;
    var spec = (TV.getRoomSpec && TV.getRoomSpec()) || {};
    var CS = TV.ConstructionStack;
    var Fin = TV.Finishes;
    var wastePct = [0, 10, 15].indexOf(Number(state.wastePct)) >= 0 ? Number(state.wastePct) : 10;
    var wasteMult = 1 + wastePct / 100;

    var rw = Number(room.W) || Number(spec.w) || 144;
    var rd = Number(room.D) || Number(spec.d) || 120;
    var rh = Number(room.WALL_TOP_Y) || Number(spec.h) || 96;
    var cut = room.getCutoutRect ? room.getCutoutRect() : null;
    var walls = (room.getCustomWalls && room.getCustomWalls()) || [];
    var partitions = Array.isArray(spec.partitions) ? spec.partitions : [];
    var openings = Array.isArray(spec.openings) ? spec.openings : [];
    var items = (TV.Planner && TV.Planner.getItems) ? TV.Planner.getItems() : [];

    var metrics = CS ? CS.getStackMetrics(spec) : {
      stack: { joistSize: '2x10', joistSpacing: 16, joistDir: 'ew', subfloor: 'advantech', underlayment: 'none', studSize: '2x4', studSpacing: 16, wallSubstrate: 'drywall-12', wallSubstrateOverrides: {} }
    };
    var st = metrics.stack;

    // 1. Geometry Areas
    var grossFloorSqFt = (rw * rd) / 144;
    var cutSqFt = cut ? ((cut.xMax - cut.xMin) * (cut.zMax - cut.zMin)) / 144 : 0;
    var netFloorSqFt = Math.max(1, +(grossFloorSqFt - cutSqFt).toFixed(1));

    var perimIn = 0;
    var wallAreasByName = {};
    walls.forEach(function(w) {
      perimIn += w.len;
      wallAreasByName[w.name] = (w.len * rh) / 144;
    });

    var openingAreaSqFt = 0;
    var doorCutIn = 0;
    var casingIn = 0;
    var headerCount = 0;
    var headerTotalIn = 0;
    var openingStudsExtra = 0;

    openings.forEach(function(op) {
      var ow = Number(op.w) || (op.type === 'french-door' ? 64 : op.type === 'door' ? 32 : 36);
      var oh = Number(op.h) || (op.type === 'window' ? 48 : 80);
      var area = (ow * oh) / 144;
      openingAreaSqFt += area;
      if (wallAreasByName[op.wall] !== undefined) {
        wallAreasByName[op.wall] = Math.max(0, wallAreasByName[op.wall] - area);
      }
      if (op.type !== 'window') doorCutIn += ow;
      casingIn += (op.type === 'window' ? (ow * 2 + oh * 2) : (ow + oh * 2));
      headerCount += 1;
      headerTotalIn += (ow + 3);
      // 2 kings + 2 jacks + ~2 cripples per opening
      openingStudsExtra += 4 + Math.max(1, Math.floor(ow / (st.studSpacing || 16)));
    });

    var partLenIn = 0;
    var partWallSqFtTwoSides = 0;
    var partWetSqFt = 0;
    partitions.forEach(function(pt, idx) {
      var pLen = Math.abs((Number(pt.end) || 0) - (Number(pt.start) || 0));
      var ph = Number(pt.h) || rh;
      var pid = pt.id || ('pt-' + idx);
      partLenIn += pLen;
      var pOpArea = 0;
      if (pt.opening && pt.opening.type && pt.opening.type !== 'none') {
        var pow = Number(pt.opening.w) || 30;
        var poh = Number(pt.opening.h) || 80;
        pOpArea = (pow * poh) / 144;
        if (pt.opening.type !== 'pass-through') doorCutIn += pow;
        casingIn += (pow + poh * 2) * 2;
        headerCount += 1;
        headerTotalIn += (pow + 3);
        openingStudsExtra += 4;
      }
      var twoSideArea = Math.max(0, ((pLen * ph) / 144 - pOpArea) * 2);
      partWallSqFtTwoSides += twoSideArea;
      var ovSub = st.wallSubstrateOverrides && st.wallSubstrateOverrides[pid];
      if (ovSub && ovSub !== st.wallSubstrate) partWetSqFt += twoSideArea;
    });

    var grossOuterWallSqFt = (perimIn * rh) / 144;
    var netOuterWallSqFt = Math.max(0, grossOuterWallSqFt - openingAreaSqFt);
    var totalNetWallSqFt = +(netOuterWallSqFt + partWallSqFtTwoSides).toFixed(1);

    // Split wall substrate by default vs overridden wet walls
    var wetOverrideSqFt = partWetSqFt;
    var wetLabels = [];
    Object.keys(wallAreasByName).forEach(function(wn) {
      var ov = st.wallSubstrateOverrides && st.wallSubstrateOverrides[wn];
      if (ov && ov !== st.wallSubstrate) {
        wetOverrideSqFt += wallAreasByName[wn];
        var lbl = CS && CS.SUBSTRATE_SPECS[ov] ? CS.SUBSTRATE_SPECS[ov].short : ov;
        if (wetLabels.indexOf(lbl) < 0) wetLabels.push(lbl);
      }
    });
    var defSubSqFt = Math.max(0, totalNetWallSqFt - wetOverrideSqFt);

    // Accent wall area split
    var accentWallName = (spec.accentWall && spec.accentWall.wall) ? spec.accentWall.wall : null;
    var accentWallSqFt = (accentWallName && wallAreasByName[accentWallName]) ? +wallAreasByName[accentWallName].toFixed(1) : 0;
    var mainWallFinishSqFt = Math.max(0, +(totalNetWallSqFt - accentWallSqFt).toFixed(1));

    // Framing lumber counts
    var jLines = CS ? CS.computeJoistLines(rw, rd, cut, st) : [];
    var joistCountNet = jLines.length;
    var joistCountOrd = Math.ceil(joistCountNet * wasteMult);
    var avgJoistSpanFt = joistCountNet
      ? +(jLines.reduce(function(a, j) { return a + j.len; }, 0) / joistCountNet / 12).toFixed(1)
      : +(Math.min(rw, rd) / 12).toFixed(1);
    var rimLfNet = +(perimIn / 12).toFixed(1);
    var rimBoardsOrd = Math.max(2, Math.ceil((rimLfNet * wasteMult) / 12));

    var studSp = st.studSpacing || 16;
    var fieldStuds = Math.ceil(perimIn / studSp) + walls.length * 2 + Math.ceil(partLenIn / studSp) + partitions.length * 2;
    var totalStudsNet = fieldStuds + openingStudsExtra;
    var totalStudsOrd = Math.ceil(totalStudsNet * wasteMult);

    var plateLfNet = +(((perimIn + partLenIn) * 3 - doorCutIn) / 12).toFixed(1);
    var plateSticksOrd = Math.max(2, Math.ceil((plateLfNet * wasteMult) / 8));
    var headerLfNet = +((headerTotalIn * 2) / 12).toFixed(1); // double 2x6 header

    // Shower surround tile sq ft
    var showerTileSqFt = 0;
    var showerTileNames = [];
    items.forEach(function(it) {
      if (it.catalogId === 'walkin-shower') {
        showerTileSqFt += (((Number(it.w) || 48) + (Number(it.d) || 36)) * Math.max(60, (Number(it.h) || 82) - 3)) / 144;
        var f = Fin ? Fin.normalizeItemFinishes(it) : null;
        if (f && Fin.SHOWER_TILES[f.showerTile]) {
          var tn = Fin.SHOWER_TILES[f.showerTile].label;
          if (showerTileNames.indexOf(tn) < 0) showerTileNames.push(tn);
        }
      }
    });
    showerTileSqFt = +showerTileSqFt.toFixed(1);

    // Baseboard & Casing Trim (LF)
    var trimLfNet = +(((perimIn + partLenIn * 2 - doorCutIn) + casingIn) / 12).toFixed(1);
    var trimLfOrd = Math.ceil(trimLfNet * wasteMult);

    // Build Lines
    var lines = [];
    function addLine(key, trade, itemLabel, specText, netQty, orderQty, unit, fallbackPrice) {
      var up = getUnitPrice(key, fallbackPrice);
      lines.push({
        key: key,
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
      st.joistSpacing + '" OC (' + (st.joistDir === 'ns' ? 'N–S' : 'E–W') + '), avg span ' + avgJoistSpanFt + "'",
      joistCountNet, joistCountOrd, 'pcs', 24);
    addLine('rim-joists', 'Framing & Sheet Goods', 'Perimeter Rim Joists (12\' boards)',
      jLbl + ' perimeter (' + rimLfNet + ' LF net)',
      Math.ceil(rimLfNet / 12), rimBoardsOrd, 'boards', 26);

    var sLbl = CS && CS.STUD_SPECS[st.studSize] ? CS.STUD_SPECS[st.studSize].label : st.studSize;
    addLine('wall-studs', 'Framing & Sheet Goods', 'Wall Studs (' + sLbl + ')',
      st.studSpacing + '" OC incl. corners, kings, jacks & cripples',
      totalStudsNet, totalStudsOrd, 'studs', 4.85);
    addLine('wall-plates', 'Framing & Sheet Goods', 'Bottom & Double Top Plates (8\' sticks)',
      sLbl + ' (' + plateLfNet + ' LF net)',
      Math.ceil(plateLfNet / 8), plateSticksOrd, 'sticks', 5.40);
    if (headerCount > 0) {
      addLine('wall-headers', 'Framing & Sheet Goods', 'Door & Window Headers (Double 2×6)',
        headerCount + ' openings (' + headerLfNet + ' LF net)',
        headerCount, Math.ceil(headerCount * wasteMult), 'headers', 18);
    }

    var sfLbl = CS && CS.SUBFLOOR_SPECS[st.subfloor] ? CS.SUBFLOOR_SPECS[st.subfloor].label : st.subfloor;
    addLine('subfloor-sheets', 'Framing & Sheet Goods', 'Subfloor Sheathing (4×8 Sheets)',
      sfLbl + ' (' + netFloorSqFt + ' sq ft net)',
      +(netFloorSqFt / 32).toFixed(1), Math.max(1, Math.ceil((netFloorSqFt * wasteMult) / 32)), 'sheets', 48);

    if (st.underlayment && st.underlayment !== 'none') {
      var ulLbl = CS && CS.UNDERLAY_SPECS[st.underlayment] ? CS.UNDERLAY_SPECS[st.underlayment].label : st.underlayment;
      var ulSqFtOrd = Math.ceil(netFloorSqFt * wasteMult);
      var isBoard = (st.underlayment === 'cement-14' || st.underlayment === 'cement-12');
      addLine('underlayment', 'Framing & Sheet Goods', 'Floor Underlayment',
        ulLbl + ' (' + netFloorSqFt + ' sq ft net)',
        isBoard ? +(netFloorSqFt / 15).toFixed(1) : netFloorSqFt,
        isBoard ? Math.max(1, Math.ceil(ulSqFtOrd / 15)) : ulSqFtOrd,
        isBoard ? '3×5 bds' : 'sq ft', isBoard ? 16 : 2.8);
    }

    var defSubLbl = CS && CS.SUBSTRATE_SPECS[st.wallSubstrate] ? CS.SUBSTRATE_SPECS[st.wallSubstrate].label : st.wallSubstrate;
    if (defSubSqFt > 0.5) {
      addLine('wall-substrate-def', 'Framing & Sheet Goods', 'Wall Substrate (4×8 Sheets)',
        defSubLbl + ' (' + defSubSqFt.toFixed(1) + ' sq ft net)',
        +(defSubSqFt / 32).toFixed(1), Math.max(1, Math.ceil((defSubSqFt * wasteMult) / 32)), 'sheets', 17.5);
    }
    if (wetOverrideSqFt > 0.5) {
      addLine('wall-substrate-wet', 'Framing & Sheet Goods', 'Wet-Zone Backing Override (4×8 Sheets)',
        (wetLabels.join(', ') || 'Waterproof Backing') + ' (' + wetOverrideSqFt.toFixed(1) + ' sq ft net)',
        +(wetOverrideSqFt / 32).toFixed(1), Math.max(1, Math.ceil((wetOverrideSqFt * wasteMult) / 32)), 'sheets', 42);
    }

    // ---- Trade 2: Finishes & Tile ----
    var flName = (spec.floorSwatch && spec.floorSwatch.img) ? 'Custom Photo Flooring' : (spec.floorType || 'hardwood');
    addLine('finished-floor', 'Finishes & Tile', 'Finished Flooring',
      flName + (spec.floorColor ? (' (' + spec.floorColor + ')') : ''),
      netFloorSqFt, Math.ceil(netFloorSqFt * wasteMult), 'sq ft', 6.50);

    var wlName = (spec.wallSwatch && spec.wallSwatch.img) ? 'Custom Swatch Wallpaper' : (spec.wallMaterial || 'paint');
    addLine('wall-finish-main', 'Finishes & Tile', 'Main Wall Finish Surface',
      wlName + ' (' + (spec.wallColor || '#e9e6df') + ')',
      mainWallFinishSqFt, Math.ceil(mainWallFinishSqFt * wasteMult), 'sq ft', 2.25);

    if (accentWallSqFt > 0.5 && spec.accentWall) {
      addLine('wall-finish-accent', 'Finishes & Tile', 'Accent Wall Finish (' + spec.accentWall.wall + ')',
        (spec.accentWall.material || 'paint') + ' (' + spec.accentWall.color + ')',
        accentWallSqFt, Math.ceil(accentWallSqFt * wasteMult), 'sq ft', 4.75);
    }

    if (showerTileSqFt > 0.5) {
      addLine('shower-tile', 'Finishes & Tile', 'Shower Surround Wall Tile',
        (showerTileNames.join(', ') || 'Subway Tile') + ' (incl. waste)',
        showerTileSqFt, Math.ceil(showerTileSqFt * wasteMult), 'sq ft', 9.50);
    }

    var tf = Fin ? Fin.normalizeTrimFinishes(spec) : { trimColor: spec.trimColor || '#ffffff', trimStyle: 'painted' };
    addLine('trim-base-casing', 'Finishes & Tile', 'Baseboards & Door/Window Casing',
      (tf.trimStyle === 'wood' ? 'Stained Wood' : 'Painted') + ' (' + tf.trimColor + ')',
      trimLfNet, trimLfOrd, 'LF', 3.25);

    // ---- Trade 3: Electrical ----
    var elec = (TV.Electrical && TV.Electrical.exportState) ? TV.Electrical.exportState() : { devices: [], runs: [] };
    var eDevs = Array.isArray(elec.devices) ? elec.devices : [];
    var eRuns = Array.isArray(elec.runs) ? elec.runs : [];
    var outletSwitchCnt = 0, lightFanCnt = 0;
    var devCoords = {};
    eDevs.forEach(function(d) {
      devCoords[d.id] = [Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0];
      var t = String(d.type || '');
      if (t.indexOf('recessed') >= 0 || t.indexOf('fan') >= 0 || t.indexOf('pendant') >= 0 || t.indexOf('sconce') >= 0 || t.indexOf('lantern') >= 0) lightFanCnt++;
      else outletSwitchCnt++;
    });
    var wireLf = 0;
    eRuns.forEach(function(r) {
      var a = devCoords[r.fromId], b = devCoords[r.toId];
      if (a && b) wireLf += (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 12;
    });
    if (outletSwitchCnt > 0) {
      addLine('elec-devices', 'Electrical', 'Outlets, GFCI & Switches',
        outletSwitchCnt + ' rough-in boxes & devices',
        outletSwitchCnt, outletSwitchCnt, 'ea', 28);
    }
    if (lightFanCnt > 0) {
      addLine('elec-lights', 'Electrical', 'Recessed Lights, Sconces & Fans',
        lightFanCnt + ' ceiling/wall fixtures',
        lightFanCnt, lightFanCnt, 'ea', 65);
    }
    if (wireLf > 0.5 || eDevs.length > 0) {
      var wireNet = Math.max(25, Math.round(wireLf * 1.15));
      addLine('elec-wire', 'Electrical', 'Romex NM-B Wire (12/2 & 14/2)',
        eRuns.length + ' circuits/runs (incl. 15% slack)',
        wireNet, Math.ceil(wireNet * wasteMult), 'LF', 0.85);
    }

    // ---- Trade 4: Plumbing & Radiant ----
    var pData = (TV.Plumbing && TV.Plumbing.getBlueprintData) ? TV.Plumbing.getBlueprintData() : null;
    if (pData && pData.plumbing && (pData.plumbing.stubs.length || pData.plumbing.customRuns.length)) {
      var supLf = 0;
      (pData.paths.hot || []).forEach(function(pl) { supLf += polyLengthFeet(pl); });
      (pData.paths.cold || []).forEach(function(pl) { supLf += polyLengthFeet(pl); });
      var dwvLf = 0;
      (pData.paths.dwv || []).forEach(function(pl) { dwvLf += polyLengthFeet(pl); });
      dwvLf += (rh + 16) / 12; // Main soil & vent stack height

      var supNet = Math.max(10, Math.round(supLf));
      var dwvNet = Math.max(10, Math.round(dwvLf));
      var supMatLbl = pData.plumbing.supplyMaterial === 'copper' ? 'Type L Copper' : 'PEX-A/B';
      var dwvMatLbl = (pData.plumbing.dwvMaterial || 'pvc').toUpperCase();
      addLine('plumb-supply', 'Plumbing & Radiant', 'Hot & Cold Supply Pipe (' + pData.plumbing.supplySize + '")',
        supMatLbl + ' (' + pData.plumbing.stubs.length + ' fixture stubs)',
        supNet, Math.ceil(supNet * wasteMult), 'LF', 1.35);
      addLine('plumb-dwv', 'Plumbing & Radiant', 'DWV Drain & Vent Pipe (' + dwvMatLbl + ')',
        '1-1/2"–' + pData.plumbing.stack.size + '" branches + main stack',
        dwvNet, Math.ceil(dwvNet * wasteMult), 'LF', 3.40);
      var trapCnt = (pData.paths.drains || []).length + 1;
      addLine('plumb-stack-traps', 'Plumbing & Radiant', 'P-Traps, Closet Flange & Fittings Kit',
        (pData.paths.drains || []).length + ' drains + 1 × ' + pData.plumbing.stack.size + '" stack cleanout',
        trapCnt, trapCnt, 'kits', 48);
    }
    if (pData && pData.radiant && pData.radiant.enabled && pData.radiantCalc && pData.radiantCalc.netSqFt > 0) {
      var rc = pData.radiantCalc;
      if (pData.radiant.system === 'electric') {
        addLine('radiant-electric', 'Plumbing & Radiant', 'Electric Radiant Floor Heat Kit',
          rc.netSqFt + ' sq ft (~' + rc.linearFt + ' LF cable, ' + rc.watts + 'W ' + pData.radiant.voltage + 'V GFCI Thermostat)',
          rc.netSqFt, Math.ceil(rc.netSqFt), 'sq ft', 16.50);
      } else {
        addLine('radiant-hydronic', 'Plumbing & Radiant', 'Hydronic Radiant PEX & Manifold System',
          rc.netSqFt + ' sq ft (~' + rc.linearFt + ' LF 1/2" PEX-A, ' + rc.loops + ' loop(s), ~' + rc.btuHr + ' BTU/hr, ' + (pData.radiant.hydronicPlacement === 'under-subfloor' ? 'Alum. Plates' : 'Over-Subfloor') + ')',
          rc.netSqFt, Math.ceil(rc.netSqFt), 'sq ft', 12.50);
      }
    }

    // ---- Trade 5: Fixtures & Cabinetry ----
    var fixGroups = {};
    items.forEach(function(it) {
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
        fg.count, fg.count, 'ea', defP);
    });

    // ---- Custom Budget Line Items ----
    (state.customLines || []).forEach(function(cl) {
      var qty = Math.max(0, Number(cl.qty) || 1);
      var up = Math.max(0, Number(cl.unitPrice) || 0);
      lines.push({
        key: 'custom:' + cl.id,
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

    // ---- Contractor Finish Schedule Rows ----
    var finishSchedule = [];
    finishSchedule.push({ category: 'Flooring', element: 'Main Room Floor', finish: flName + (spec.floorColor ? (' • ' + spec.floorColor) : '') });
    finishSchedule.push({ category: 'Walls', element: 'Main Wall Covering', finish: wlName + ' • ' + (spec.wallColor || '#e9e6df') });
    if (spec.accentWall && spec.accentWall.wall) {
      finishSchedule.push({ category: 'Walls', element: 'Accent Wall (' + spec.accentWall.wall + ')', finish: (spec.accentWall.material || 'paint') + ' • ' + spec.accentWall.color });
    }
    var trimDesc = (Fin && Fin.describeTrimForRender) ? Fin.describeTrimForRender(spec) : ('Trim ' + (spec.trimColor || '#ffffff'));
    trimDesc.split('; ').forEach(function(seg, i) {
      finishSchedule.push({ category: 'Millwork & Openings', element: i === 0 ? 'Baseboards & Casing' : i === 1 ? 'Door Slabs' : 'Window Frames & Mullions', finish: seg });
    });
    items.forEach(function(it) {
      var desc = (Fin && Fin.describeItemForRender) ? Fin.describeItemForRender(it) : '';
      if (desc) {
        finishSchedule.push({
          category: 'Fixtures & Cabinetry',
          element: (it.name || it.catalogId) + ' (' + Math.round(it.w) + '"×' + Math.round(it.d) + '")',
          finish: desc
        });
      }
    });

    return {
      roomDims: Math.round(rw) + '" W × ' + Math.round(rd) + '" D × ' + Math.round(rh) + '" H',
      netFloorSqFt: netFloorSqFt,
      totalNetWallSqFt: totalNetWallSqFt,
      wastePct: wastePct,
      contingencyPct: contPct,
      lines: lines,
      tradeTotals: tradeTotals,
      subtotal: subtotal,
      contingencyAmt: contingencyAmt,
      grandTotal: grandTotal,
      finishSchedule: finishSchedule
    };
  }

  // ---- CSV Export ----
  function exportCSV(data) {
    function csvCell(v) {
      var s = String(v === undefined || v === null ? '' : v);
      if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    }
    var rows = [['Trade', 'Item', 'Spec / Finish', 'Net Qty', 'Order Qty', 'Unit', 'Waste %', 'Unit Price', 'Line Total']];
    data.lines.forEach(function(ln) {
      rows.push([
        ln.trade, ln.item, ln.spec, ln.netQty, ln.orderQty, ln.unit,
        ln.isCustom ? 0 : data.wastePct,
        ln.unitPrice.toFixed(2),
        ln.lineTotal.toFixed(2)
      ]);
    });
    rows.push(['', 'Subtotal', '', '', '', '', '', '', data.subtotal.toFixed(2)]);
    rows.push(['', 'Contingency (' + data.contingencyPct + '%)', '', '', '', '', '', '', data.contingencyAmt.toFixed(2)]);
    rows.push(['', 'ESTIMATED GRAND TOTAL', '', '', '', '', '', '', data.grandTotal.toFixed(2)]);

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

  // ---- Print / Save Spec Packet (PDF) ----
  function openPrintPacket(data) {
    var proj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
    var prof = TV.Projects && TV.Projects.getActiveProfile ? TV.Projects.getActiveProfile() : null;
    var title = (proj ? proj.name : 'Custom Remodel') + ' — Contractor Takeoff & Finish Schedule';
    var finRows = data.finishSchedule.map(function(f) {
      return '<tr><td><strong>' + escHtml(f.category) + '</strong></td><td>' + escHtml(f.element) + '</td><td>' + escHtml(f.finish) + '</td></tr>';
    }).join('');
    var lineRows = data.lines.map(function(ln) {
      return '<tr><td>' + escHtml(ln.trade) + '</td><td><strong>' + escHtml(ln.item) + '</strong><div style="font-size:10px;color:#475569;">' + escHtml(ln.spec) + '</div></td><td style="text-align:right;">' + ln.orderQty + ' ' + escHtml(ln.unit) + '</td><td style="text-align:right;">' + fmtMoney(ln.unitPrice) + '</td><td style="text-align:right;"><strong>' + fmtMoney(ln.lineTotal) + '</strong></td></tr>';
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
      '<div class="meta"><span><strong>Dimensions:</strong> ' + escHtml(data.roomDims) + ' • <strong>Floor:</strong> ' + data.netFloorSqFt + ' sq ft • <strong>Net Walls:</strong> ' + data.totalNetWallSqFt + ' sq ft</span>' +
      '<span>' + (prof ? ('Prepared for ' + escHtml(prof.name) + ' • ') : '') + new Date().toLocaleDateString() + ' • Waste: ' + data.wastePct + '%</span></div>' +
      '<h2>1. Contractor Finish Schedule</h2>' +
      '<table><thead><tr><th style="width:18%;">Category</th><th style="width:28%;">Element</th><th>Specified Finish &amp; Materials</th></tr></thead><tbody>' + finRows + '</tbody></table>' +
      '<h2>2. Material Takeoff &amp; Budget Estimate</h2>' +
      '<table><thead><tr><th style="width:18%;">Trade</th><th>Item &amp; Spec</th><th style="width:13%;text-align:right;">Order Qty</th><th style="width:12%;text-align:right;">Unit Price</th><th style="width:14%;text-align:right;">Total</th></tr></thead><tbody>' + lineRows + '</tbody></table>' +
      '<div class="totals">' +
        '<div class="trow"><span>Materials &amp; Allowances Subtotal</span><span>' + fmtMoney(data.subtotal) + '</span></div>' +
        '<div class="trow"><span>Contingency (' + data.contingencyPct + '%)</span><span>' + fmtMoney(data.contingencyAmt) + '</span></div>' +
        '<div class="trow grand"><span>Grand Total</span><span>' + fmtMoney(data.grandTotal) + '</span></div>' +
      '</div></body></html>';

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
      var bodyHtml = '';

      if (activeModalTab === 'takeoff') {
        bodyHtml = TRADES.map(function(tr) {
          var trLines = data.lines.filter(function(l) { return l.trade === tr; });
          if (!trLines.length) return '';
          return (
            '<div style="margin-bottom:10px;">' +
              '<div style="font-size:11px;font-weight:700;color:var(--accent);text-transform:uppercase;margin-bottom:4px;display:flex;justify-content:space-between;">' +
                '<span>' + escHtml(tr) + '</span><span>' + fmtMoney(data.tradeTotals[tr] || 0) + '</span>' +
              '</div>' +
              '<table style="width:100%;border-collapse:collapse;font-size:11px;">' +
                '<thead><tr style="border-bottom:1px solid var(--panel-border);color:var(--muted);text-align:left;">' +
                  '<th style="padding:4px 5px;">Item &amp; Spec</th><th style="padding:4px 5px;text-align:right;">Net</th><th style="padding:4px 5px;text-align:right;">Order (+' + data.wastePct + '%)</th>' +
                '</tr></thead><tbody>' +
                trLines.map(function(ln) {
                  return '<tr style="border-bottom:1px solid rgba(148,163,184,0.12);">' +
                    '<td style="padding:5px;"><strong>' + escHtml(ln.item) + '</strong><div style="font-size:10px;color:var(--muted);">' + escHtml(ln.spec) + '</div></td>' +
                    '<td style="padding:5px;text-align:right;color:var(--muted);white-space:nowrap;">' + ln.netQty + ' ' + escHtml(ln.unit) + '</td>' +
                    '<td style="padding:5px;text-align:right;font-weight:700;color:#86efac;white-space:nowrap;">' + ln.orderQty + ' ' + escHtml(ln.unit) + '</td>' +
                  '</tr>';
                }).join('') +
              '</tbody></table>' +
            '</div>'
          );
        }).join('');
      } else if (activeModalTab === 'schedule') {
        bodyHtml =
          '<table style="width:100%;border-collapse:collapse;font-size:11.5px;">' +
            '<thead><tr style="border-bottom:1px solid var(--panel-border);color:var(--muted);text-align:left;">' +
              '<th style="padding:5px;">Category</th><th style="padding:5px;">Element</th><th style="padding:5px;">Specified Finish</th>' +
            '</tr></thead><tbody>' +
            data.finishSchedule.map(function(f) {
              return '<tr style="border-bottom:1px solid rgba(148,163,184,0.14);">' +
                '<td style="padding:6px 5px;color:var(--accent);font-weight:700;white-space:nowrap;">' + escHtml(f.category) + '</td>' +
                '<td style="padding:6px 5px;font-weight:600;">' + escHtml(f.element) + '</td>' +
                '<td style="padding:6px 5px;color:#e2e8f0;">' + escHtml(f.finish) + '</td>' +
              '</tr>';
            }).join('') +
          '</tbody></table>';
      } else {
        // Budget & Cost Sheet Tab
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
                    '<th style="padding:4px 5px;">Line Item</th><th style="padding:4px 5px;text-align:right;">Qty</th><th style="padding:4px 5px;text-align:right;">Unit $</th><th style="padding:4px 5px;text-align:right;">Total</th><th></th>' +
                  '</tr></thead><tbody>' +
                  trLines.map(function(ln) {
                    return '<tr style="border-bottom:1px solid rgba(148,163,184,0.12);">' +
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

      modal.innerHTML =
        '<div class="modal-card" style="width:min(840px,96vw);max-height:92vh;overflow:auto;">' +
          '<div class="modal-head">' +
            '<h3>📋 Material Takeoff, Finish Schedule &amp; Budget</h3>' +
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
              '<button class="mini-btn primary" id="tk-export-csv" style="flex:0 0 auto;padding:4px 9px;">⬇ Export CSV</button>' +
              '<button class="mini-btn" id="tk-print-pdf" style="flex:0 0 auto;padding:4px 9px;">🖨️ Print / Save PDF</button>' +
            '</div>' +
          '</div>' +
          '<div class="floor-mode-row" style="margin-bottom:10px;">' +
            '<button id="tk-tab-takeoff"' + (activeModalTab === 'takeoff' ? ' class="active"' : '') + '>📦 Material Takeoff (' + data.lines.length + ')</button>' +
            '<button id="tk-tab-schedule"' + (activeModalTab === 'schedule' ? ' class="active"' : '') + '>🎨 Finish Schedule (' + data.finishSchedule.length + ')</button>' +
            '<button id="tk-tab-budget"' + (activeModalTab === 'budget' ? ' class="active"' : '') + '>💵 Budget (' + fmtMoney(data.grandTotal) + ')</button>' +
          '</div>' +
          '<div id="tk-body">' + bodyHtml + '</div>' +
        '</div>';

      modal.classList.add('show');
      document.getElementById('tk-close').onclick = function() { modal.classList.remove('show'); };
      document.getElementById('tk-tab-takeoff').onclick = function() { activeModalTab = 'takeoff'; renderModal(); };
      document.getElementById('tk-tab-schedule').onclick = function() { activeModalTab = 'schedule'; renderModal(); };
      document.getElementById('tk-tab-budget').onclick = function() { activeModalTab = 'budget'; renderModal(); };
      document.getElementById('tk-waste-pct').onchange = function() {
        state.wastePct = Number(this.value) || 0;
        notifyChanged();
        renderModal();
      };
      document.getElementById('tk-export-csv').onclick = function() { exportCSV(computeTakeoff()); };
      document.getElementById('tk-print-pdf').onclick = function() { openPrintPacket(computeTakeoff()); };

      var contEl = document.getElementById('tk-cont-pct');
      if (contEl) {
        contEl.onchange = function() {
          state.contingencyPct = Number(this.value) || 0;
          notifyChanged();
          renderModal();
        };
      }
      modal.querySelectorAll('.tk-price-inp').forEach(function(inp) {
        inp.onchange = function() {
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
        btn.onclick = function() {
          var cid = btn.getAttribute('data-cid');
          state.customLines = (state.customLines || []).filter(function(cl) { return cl.id !== cid; });
          notifyChanged();
          renderModal();
        };
      });
      var addBtn = document.getElementById('tk-add-btn');
      if (addBtn) {
        addBtn.onclick = function() {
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
