(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.THREE) return;
  var THREE = TV.THREE;

  // ---- Specs & Real-World Inch Dimensions ----
  var JOIST_SPECS = {
    '2x8':    { label: '2×8 (7-1/4")',          h: 7.25,   w: 1.5, ijoist: false },
    '2x10':   { label: '2×10 (9-1/4")',         h: 9.25,   w: 1.5, ijoist: false },
    '2x12':   { label: '2×12 (11-1/4")',        h: 11.25,  w: 1.5, ijoist: false },
    'ijoist': { label: 'I-Joist (11-7/8")',     h: 11.875, w: 2.3125, ijoist: true }
  };

  var SUBFLOOR_SPECS = {
    'osb':          { label: '3/4" T&G OSB',                               short: '3/4" T&G OSB',        t: 0.75 },
    'advantech':    { label: '3/4" Advantech Subfloor',                    short: '3/4" ADVANTECH',      t: 0.75 },
    'cdx':          { label: '3/4" CDX Plywood',                           short: '3/4" CDX PLYWOOD',    t: 0.75 },
    'deck':         { label: '5/4 Deck Boards',                            short: '5/4 DECK BOARDS',     t: 1.00 },
    'deck-plywood': { label: '5/4 Deck Boards + 3/4" Staggered Plywood',   short: 'DECK + 3/4" PLY',     t: 1.75 }
  };

  var FRAMING_STYLES = {
    'standard':   { label: 'Standard Stick-Frame' },
    'post-frame': { label: 'Porch / Post-Frame Infill' }
  };

  var UNDERLAY_SPECS = {
    'none':       { label: 'None',                                   short: '',                  t: 0.0 },
    'cement-14':  { label: '1/4" Cement Board (HardieBacker)',       short: '1/4" CEMENT BD',    t: 0.25 },
    'cement-12':  { label: '1/2" Cement Board',                      short: '1/2" CEMENT BD',    t: 0.50 },
    'ditra':      { label: 'Uncoupling Membrane (Ditra Waffle)',     short: 'DITRA MEMBRANE',    t: 0.1875 },
    'vapor':      { label: 'Moisture / Vapor Barrier',               short: 'VAPOR BARRIER',     t: 0.08 },
    'carpet-pad': { label: 'Carpet Pad (7/16")',                     short: 'CARPET PAD',        t: 0.4375 }
  };

  var STUD_SPECS = {
    '2x4': { label: '2×4 (3-1/2")', d: 3.5, t: 1.5 },
    '2x6': { label: '2×6 (5-1/2")', d: 5.5, t: 1.5 }
  };

  var SUBSTRATE_SPECS = {
    'drywall-12': { label: '1/2" Standard Drywall',              short: '1/2" DRYWALL',     t: 0.50 },
    'drywall-58': { label: '5/8" Fire-Rated Drywall (Type X)',   short: '5/8" TYPE X',      t: 0.625 },
    'greenboard': { label: 'Moisture-Resistant Greenboard',      short: 'GREENBOARD',       t: 0.50 },
    'waterproof': { label: 'Cement Board / Waterproof (Kerdi/RedGard)', short: 'WATERPROOF MEMBRANE', t: 0.50 }
  };

  var FIN_FLOOR_THICK = {
    hardwood: 0.75, 'wide-plank': 0.625, herringbone: 0.75,
    lvp: 0.3125, laminate: 0.375, bamboo: 0.50,
    carpet: 0.625, berber: 0.50,
    tile: 0.50, 'large-tile': 0.50, checkerboard: 0.50,
    stone: 0.625, terrazzo: 0.50, concrete: 0.25, plywood: 0.0
  };

  var STAGE_PRESETS = {
    framing: {
      label: 'Rough Framing',
      xray: false,
      layers: { joists: true, subfloor: false, underlayment: false, finishedFloor: false, wallFraming: true, wallSubstrate: false, wallFinish: false, envelope: false, extFinish: false }
    },
    dryin: {
      label: 'Subfloor & Dry-In / Wrap',
      xray: false,
      layers: { joists: true, subfloor: true, underlayment: true, finishedFloor: false, wallFraming: true, wallSubstrate: true, wallFinish: false, envelope: true, extFinish: false }
    },
    xray: {
      label: 'X-Ray',
      xray: true,
      layers: { joists: true, subfloor: true, underlayment: true, finishedFloor: true, wallFraming: true, wallSubstrate: true, wallFinish: true, envelope: true, extFinish: true }
    },
    finished: {
      label: 'Finished',
      xray: false,
      layers: { joists: false, subfloor: true, underlayment: false, finishedFloor: true, wallFraming: false, wallSubstrate: false, wallFinish: true, envelope: false, extFinish: true }
    }
  };

  function defaultStack() {
    return {
      framingStyle: 'standard',
      joistSize: '2x10',
      joistSpacing: 16,
      joistDir: 'ew',
      subfloor: 'advantech',
      underlayment: 'none',
      studSize: '2x4',
      studSpacing: 16,
      wallSubstrate: 'drywall-12',
      wallSubstrateOverrides: {},
      laserDatum: { enabled: false, heightY: 84 },
      extSidingColor: '#d5dce3',
      extTrimColor: '#f8fafc',
      stage: 'finished',
      xrayOpacity: 0.28,
      layers: Object.assign({}, STAGE_PRESETS.finished.layers)
    };
  }

  function normalizeStack(raw) {
    var base = defaultStack();
    if (!raw || typeof raw !== 'object') return base;
    if (FRAMING_STYLES[raw.framingStyle]) base.framingStyle = raw.framingStyle;
    if (JOIST_SPECS[raw.joistSize]) base.joistSize = raw.joistSize;
    base.joistSpacing = Number(raw.joistSpacing) === 24 ? 24 : 16;
    base.joistDir = raw.joistDir === 'ns' ? 'ns' : 'ew';
    if (SUBFLOOR_SPECS[raw.subfloor]) base.subfloor = raw.subfloor;
    if (UNDERLAY_SPECS[raw.underlayment]) base.underlayment = raw.underlayment;
    if (STUD_SPECS[raw.studSize]) base.studSize = raw.studSize;
    base.studSpacing = Number(raw.studSpacing) === 24 ? 24 : 16;
    if (SUBSTRATE_SPECS[raw.wallSubstrate]) base.wallSubstrate = raw.wallSubstrate;
    if (raw.wallSubstrateOverrides && typeof raw.wallSubstrateOverrides === 'object') {
      var cleanOv = {};
      Object.keys(raw.wallSubstrateOverrides).forEach(function(k) {
        var v = raw.wallSubstrateOverrides[k];
        if (SUBSTRATE_SPECS[v]) cleanOv[k] = v;
      });
      base.wallSubstrateOverrides = cleanOv;
    }
    if (raw.laserDatum && typeof raw.laserDatum === 'object') {
      var ly = Number(raw.laserDatum.heightY);
      base.laserDatum = {
        enabled: !!raw.laserDatum.enabled,
        heightY: (!isNaN(ly) && ly >= 24 && ly <= 132) ? Math.round(ly * 4) / 4 : 84
      };
    }
    if (/^#[0-9a-fA-F]{6}$/.test(String(raw.extSidingColor || ''))) base.extSidingColor = String(raw.extSidingColor);
    if (/^#[0-9a-fA-F]{6}$/.test(String(raw.extTrimColor || ''))) base.extTrimColor = String(raw.extTrimColor);
    if (STAGE_PRESETS[raw.stage]) base.stage = raw.stage;
    var xo = Number(raw.xrayOpacity);
    if (!isNaN(xo)) base.xrayOpacity = Math.max(0.10, Math.min(0.65, xo));
    if (raw.layers && typeof raw.layers === 'object') {
      var presetDef = STAGE_PRESETS[base.stage].layers;
      Object.keys(presetDef).forEach(function(lk) {
        base.layers[lk] = (raw.layers[lk] !== undefined) ? !!raw.layers[lk] : presetDef[lk];
      });
    } else {
      base.layers = Object.assign({}, STAGE_PRESETS[base.stage].layers);
    }
    return base;
  }

  function applyStagePreset(stack, stageKey) {
    var s = normalizeStack(stack);
    var pr = STAGE_PRESETS[stageKey] || STAGE_PRESETS.finished;
    s.stage = STAGE_PRESETS[stageKey] ? stageKey : 'finished';
    s.layers = Object.assign({}, pr.layers);
    return s;
  }

  function getRoomStackMetrics(roomObj, suiteSpec) {
    var rs = suiteSpec && typeof suiteSpec === 'object' ? suiteSpec : (roomObj || {});
    var r = roomObj && typeof roomObj === 'object' ? roomObj : rs;
    var st = normalizeStack(rs.constructionStack);
    var js = JOIST_SPECS[st.joistSize];
    var sfKey = (r.subfloor && SUBFLOOR_SPECS[r.subfloor]) ? r.subfloor : st.subfloor;
    var ulKey = (r.underlayment !== undefined && r.underlayment !== null && UNDERLAY_SPECS[r.underlayment]) ? r.underlayment : st.underlayment;
    var sf = SUBFLOOR_SPECS[sfKey];
    var ul = UNDERLAY_SPECS[ulKey];
    var sd = STUD_SPECS[st.studSize];
    var sbKey = (r.wallSubstrate && SUBSTRATE_SPECS[r.wallSubstrate]) ? r.wallSubstrate : st.wallSubstrate;
    var sb = SUBSTRATE_SPECS[sbKey];
    var fType = r.floorType || rs.floorType || 'hardwood';
    var finT = (FIN_FLOOR_THICK[fType] !== undefined) ? FIN_FLOOR_THICK[fType] : 0.5;
    var underTopY = ul.t;
    var finishTopY = underTopY + finT;
    var totalFloorDepth = js.h + sf.t + ul.t + finT;
    return {
      stack: st,
      subfloorKey: sfKey,
      underlaymentKey: ulKey,
      wallSubstrateKey: sbKey,
      joistH: js.h,
      joistW: js.w,
      isIJoist: js.ijoist,
      subfloorT: sf.t,
      underlayT: ul.t,
      finishFloorT: finT,
      studD: sd.d,
      studT: sd.t,
      substrateT: sb.t,
      underTopY: underTopY,
      finishTopY: finishTopY,
      totalFloorDepth: totalFloorDepth
    };
  }

  function getStackMetrics(roomSpec) {
    return getRoomStackMetrics(roomSpec, roomSpec);
  }

  function getFinishedFloorTopY(roomSpec) {
    return getStackMetrics(roomSpec).finishTopY;
  }

  function formatBlueprintSpec(roomSpec) {
    var rs = roomSpec && typeof roomSpec === 'object' ? roomSpec : {};
    var st = normalizeStack(rs.constructionStack);
    var dirTxt = st.joistDir === 'ns' ? 'N–S' : 'E–W';
    var jName = st.joistSize === 'ijoist' ? '11-7/8" I-JOISTS' : (st.joistSize.toUpperCase().replace('X', '×') + ' JOISTS');
    var parts = [
      jName + ' @ ' + st.joistSpacing + '" OC (' + dirTxt + ')',
      SUBFLOOR_SPECS[st.subfloor].short
    ];
    if (UNDERLAY_SPECS[st.underlayment].short) parts.push(UNDERLAY_SPECS[st.underlayment].short);
    if (st.framingStyle === 'post-frame') {
      parts.push('POST-FRAME INFILL (4×4 POSTS • DBL FLAT 2×4 HDR • 1× 2×4 SILL)');
    } else {
      parts.push(st.studSize.toUpperCase().replace('X', '×') + ' STUDS @ ' + st.studSpacing + '" OC');
    }
    if (st.laserDatum && st.laserDatum.enabled) parts.push(st.laserDatum.heightY + '" LASER DATUM');
    return parts.join(' | ');
  }

  // ---- Cached Procedural Textures for Assembly Layers ----
  var texCache = {};

  function getCachedTex(key, drawFn, repeatX, repeatY) {
    if (texCache[key]) return texCache[key];
    var cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    var ctx = cv.getContext('2d');
    drawFn(ctx, 256, 256);
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1 / 48, repeatY || 1 / 48);
    tex.userData = { cached: true };
    texCache[key] = tex;
    return tex;
  }

  function getSubfloorTex(type) {
    return getCachedTex('subfloor_' + type, function(ctx, W, H) {
      if (type === 'osb') {
        ctx.fillStyle = '#c9a26b';
        ctx.fillRect(0, 0, W, H);
        // Wood flake strands
        var cols = ['#b5894f', '#d8b47c', '#9f753e', '#d1aa70', '#a97e48'];
        for (var i = 0; i < 420; i++) {
          ctx.fillStyle = cols[i % cols.length];
          var fx = (i * 53) % W, fy = (i * 97) % H;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(((i * 37) % 180) * Math.PI / 180);
          ctx.fillRect(-10, -2.5, 20, 5);
          ctx.restore();
        }
        // 4x8 T&G sheet seams
        ctx.strokeStyle = 'rgba(72,48,22,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, W - 2, H - 2);
        ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
      } else if (type === 'advantech') {
        ctx.fillStyle = '#d3a55d';
        ctx.fillRect(0, 0, W, H);
        var aCols = ['#be8e47', '#deb673', '#b1813c', '#e2be7f'];
        for (var j = 0; j < 340; j++) {
          ctx.fillStyle = aCols[j % aCols.length];
          var ax = (j * 61) % W, ay = (j * 89) % H;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(((j * 43) % 180) * Math.PI / 180);
          ctx.fillRect(-9, -2.2, 18, 4.4);
          ctx.restore();
        }
        // Iconic blue Advantech nail-grid lines & stamp
        ctx.strokeStyle = 'rgba(30,64,175,0.42)';
        ctx.lineWidth = 1.5;
        for (var gx = 32; gx < W; gx += 64) {
          ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(185,28,28,0.45)';
        ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
        ctx.fillStyle = 'rgba(30,58,138,0.50)';
        ctx.font = '700 18px sans-serif';
        ctx.fillText('ADVANTECH', 16, 46);
        ctx.fillText('3/4" T&G', 152, 174);
        ctx.strokeStyle = 'rgba(72,48,20,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, W - 2, H - 2);
      } else if (type === 'cdx') {
        ctx.fillStyle = '#cfa97a';
        ctx.fillRect(0, 0, W, H);
        for (var y = 0; y < H; y += 3) {
          var wave = Math.sin(y * 0.14) * 14;
          ctx.fillStyle = (y % 6 === 0) ? 'rgba(130,88,42,0.16)' : 'rgba(245,222,186,0.12)';
          ctx.fillRect(0, y, W, 2);
          if (y % 27 === 0) {
            ctx.strokeStyle = 'rgba(105,68,30,0.22)';
            ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(W / 2, y + wave, W, y); ctx.stroke();
          }
        }
        // Knots
        ctx.fillStyle = 'rgba(98,62,28,0.42)';
        ctx.beginPath(); ctx.ellipse(72, 84, 14, 7, 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(196, 188, 11, 6, -0.3, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(70,45,20,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, W - 2, H - 2);
      } else if (type === 'deck-plywood') {
        // Staggered 4x8 Plywood top layer over 5/4 deck boards
        ctx.fillStyle = '#d4b483';
        ctx.fillRect(0, 0, W, H);
        for (var gx2 = 0; gx2 < W; gx2 += 4) {
          ctx.fillStyle = (gx2 % 8 === 0) ? 'rgba(110,70,30,0.08)' : 'rgba(245,220,180,0.07)';
          ctx.fillRect(gx2, 0, 2, H);
        }
        ctx.strokeStyle = 'rgba(42,28,14,0.58)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, W - 2, H - 2);
        ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, H * 0.5); ctx.lineTo(W / 2, H * 0.5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(W / 2, H * 0.25); ctx.lineTo(W, H * 0.25); ctx.stroke();
        ctx.fillStyle = 'rgba(40,24,10,0.38)';
        for (var sy2 = 16; sy2 < H; sy2 += 36) {
          ctx.beginPath(); ctx.arc(8, sy2, 1.5, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(W / 2 - 8, sy2, 1.5, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(W / 2 + 8, sy2, 1.5, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        // 5/4 Deck Boards
        ctx.fillStyle = '#a37143';
        ctx.fillRect(0, 0, W, H);
        var plankW = 32;
        for (var px = 0; px < W; px += plankW) {
          ctx.fillStyle = ((px / plankW) % 2 === 0) ? '#ad7949' : '#9c6b3e';
          ctx.fillRect(px + 2, 0, plankW - 3, H);
          ctx.fillStyle = 'rgba(30,18,10,0.65)';
          ctx.fillRect(px, 0, 2, H);
        }
      }
    }, 1 / 48, 1 / 48);
  }

  function getHouseWrapTex() {
    return getCachedTex('house_wrap_nw', function(ctx, W, H) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, W, H);
      // Subtle non-woven fiber texture
      ctx.fillStyle = 'rgba(148,163,184,0.12)';
      for (var y = 0; y < H; y += 8) ctx.fillRect(0, y, W, 1);
      // Subtle watermark lettering + vertical red/blue seam tape strip
      ctx.fillStyle = 'rgba(30,64,175,0.22)';
      ctx.font = '700 13px sans-serif';
      ctx.fillText('NON-WOVEN HOUSE WRAP', 18, 62);
      ctx.fillText('WEATHER BARRIER • WRB', 32, 148);
      ctx.fillText('TIMMS VISION ENVELOPE', 18, 224);
      ctx.fillStyle = 'rgba(239,68,68,0.28)';
      ctx.fillRect(W - 8, 0, 8, H);
    }, 1 / 48, 1 / 48);
  }

  function getUnderlayTex(type) {
    return getCachedTex('underlay_' + type, function(ctx, W, H) {
      if (type === 'ditra') {
        // Iconic Schluter Ditra bright orange waffle membrane
        ctx.fillStyle = '#f97316';
        ctx.fillRect(0, 0, W, H);
        var cell = 16;
        for (var y = 0; y < H; y += cell) {
          for (var x = 0; x < W; x += cell) {
            ctx.fillStyle = '#ea580c';
            ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
            ctx.strokeStyle = '#fdba74';
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 2.5, y + 2.5, cell - 5, cell - 5);
          }
        }
      } else if (type === 'cement-14' || type === 'cement-12') {
        ctx.fillStyle = type === 'cement-12' ? '#7c848e' : '#9098a2';
        ctx.fillRect(0, 0, W, H);
        // HardieBacker fastener grid + speckle
        ctx.strokeStyle = 'rgba(51,65,85,0.28)';
        ctx.lineWidth = 1;
        for (var gx = 0; gx < W; gx += 32) {
          ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
        }
        for (var gy = 0; gy < H; gy += 32) {
          ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(30,41,59,0.5)';
        for (var sy = 16; sy < H; sy += 32) {
          for (var sx = 16; sx < W; sx += 32) {
            ctx.beginPath(); ctx.arc(sx, sy, 2, 0, Math.PI * 2); ctx.fill();
          }
        }
        ctx.strokeStyle = 'rgba(15,23,42,0.5)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, W - 2, H - 2);
      } else if (type === 'vapor') {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(224,242,254,0.45)';
        ctx.lineWidth = 2;
        for (var d = -H; d < W + H; d += 28) {
          ctx.beginPath(); ctx.moveTo(d, 0); ctx.lineTo(d + H, H); ctx.stroke();
        }
      } else {
        // Rebond carpet pad (multi-color foam chips)
        ctx.fillStyle = '#d6d3c8';
        ctx.fillRect(0, 0, W, H);
        var chips = ['#60a5fa', '#f472b6', '#fbbf24', '#34d399', '#a78bfa', '#f87171', '#f3f4f6'];
        for (var i = 0; i < 420; i++) {
          ctx.fillStyle = chips[i % chips.length];
          ctx.fillRect((i * 47) % W, (i * 83) % H, 6 + (i % 5), 5 + (i % 4));
        }
      }
    }, type === 'ditra' ? 1 / 16 : 1 / 36, type === 'ditra' ? 1 / 16 : 1 / 36);
  }

  function getSubstrateTex(type) {
    return getCachedTex('substrate_' + type, function(ctx, W, H) {
      if (type === 'waterproof') {
        // RedGard liquid waterproof membrane + orange Kerdi seam tape bands
        ctx.fillStyle = '#d93848';
        ctx.fillRect(0, 0, W, H);
        for (var i = 0; i < 240; i++) {
          ctx.fillStyle = (i % 2 === 0) ? 'rgba(159,18,57,0.18)' : 'rgba(251,113,133,0.14)';
          ctx.fillRect((i * 37) % W, (i * 67) % H, 18, 12);
        }
        // Waterproof orange band seam
        ctx.fillStyle = 'rgba(249,115,22,0.75)';
        ctx.fillRect(W - 22, 0, 22, H);
        ctx.fillRect(0, H - 18, W, 18);
      } else if (type === 'greenboard') {
        ctx.fillStyle = '#9ec3ab';
        ctx.fillRect(0, 0, W, H);
        // Vertical taped mud joint & screw dots
        ctx.fillStyle = 'rgba(241,245,249,0.55)';
        ctx.fillRect(W - 14, 0, 14, H);
        ctx.fillStyle = 'rgba(51,65,85,0.38)';
        for (var y = 16; y < H; y += 36) {
          ctx.beginPath(); ctx.arc(64, y, 2.2, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(160, y, 2.2, 0, Math.PI * 2); ctx.fill();
        }
      } else if (type === 'drywall-58') {
        ctx.fillStyle = '#e5d6d2';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(248,250,252,0.65)';
        ctx.fillRect(W - 16, 0, 16, H);
        ctx.fillStyle = 'rgba(153,27,27,0.38)';
        ctx.font = '700 16px sans-serif';
        ctx.fillText('5/8" TYPE X', 20, 68);
        ctx.fillText('FIRE-RATED', 20, 92);
        ctx.fillStyle = 'rgba(71,85,105,0.35)';
        for (var y2 = 18; y2 < H; y2 += 36) {
          ctx.beginPath(); ctx.arc(128, y2, 2.2, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        // 1/2" Standard Drywall
        ctx.fillStyle = '#e5e3dc';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(W - 16, 0, 16, H);
        ctx.fillRect(0, H - 12, W, 12);
        ctx.fillStyle = 'rgba(100,116,139,0.35)';
        for (var y3 = 18; y3 < H; y3 += 36) {
          ctx.beginPath(); ctx.arc(72, y3, 2, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(168, y3, 2, 0, Math.PI * 2); ctx.fill();
        }
      }
    }, 1 / 48, 1 / 48);
  }

  // ---- Shared Joist Line Geometry (Exact Match for 3D + 2D Blueprint, Clamped to L-Shape) ----
  function computeJoistLines(cw, cd, cutoutRect, stack) {
    var st = normalizeStack(stack);
    var hw = cw / 2, hd = cd / 2;
    var sp = st.joistSpacing;
    var rim = 1.5;
    var cut = cutoutRect || null;
    var lines = []; // { x1, z1, x2, z2, len }

    if (st.joistDir === 'ns') {
      // Joists run along Z (North-South), spaced along X
      for (var x = -hw + sp; x < hw - rim - 0.5; x += sp) {
        var z0 = -hd + rim, z1 = hd - rim;
        if (cut && (x + 0.75) > cut.xMin + 0.1 && (x - 0.75) < cut.xMax - 0.1) {
          if (cut.corner === 'back-right' || cut.corner === 'back-left') {
            z0 = cut.zMax + rim;
          } else {
            z1 = cut.zMin - rim;
          }
        }
        if (z1 - z0 > 3) {
          lines.push({ x1: x, z1: z0, x2: x, z2: z1, len: z1 - z0, axis: 'z' });
        }
      }
    } else {
      // Joists run along X (East-West), spaced along Z
      for (var z = -hd + sp; z < hd - rim - 0.5; z += sp) {
        var x0 = -hw + rim, x1 = hw - rim;
        if (cut && (z + 0.75) > cut.zMin + 0.1 && (z - 0.75) < cut.zMax - 0.1) {
          if (cut.corner === 'back-right' || cut.corner === 'front-right') {
            x1 = cut.xMin - rim;
          } else {
            x0 = cut.xMax + rim;
          }
        }
        if (x1 - x0 > 3) {
          lines.push({ x1: x0, z1: z, x2: x1, z2: z, len: x1 - x0, axis: 'x' });
        }
      }
    }
    return lines;
  }

  // ---- Continuous Whole-Suite Floor Joists (Union Footprint, Bridged Across Shared Walls, Strictly Clamped) ----
  function computeSuiteJoistLines(rooms, stack) {
    var MR = TV.MultiRoom;
    var list = Array.isArray(rooms) && rooms.length ? rooms : [];
    if (!list.length) return [];
    if (list.length === 1 && !list[0].x && !list[0].z) {
      var cut0 = MR ? MR.getRoomCutoutRect(list[0]) : null;
      return computeJoistLines(list[0].w, list[0].d, cut0, stack);
    }

    var st = normalizeStack(stack);
    var sp = st.joistSpacing;
    var rim = 1.5;
    var bridgeTol = (MR ? MR.SHARED_WALL_T : 4.5) + 2.2;
    var sb = MR ? MR.getSuiteBounds(list) : { xMin: -72, xMax: 72, zMin: -60, zMax: 60 };
    var lines = [];

    function mergeBridgedIntervals(raw) {
      if (!raw.length) return [];
      raw.sort(function(a, b) { return a[0] - b[0]; });
      var merged = [[raw[0][0], raw[0][1]]];
      for (var i = 1; i < raw.length; i++) {
        var last = merged[merged.length - 1];
        if (raw[i][0] <= last[1] + bridgeTol) {
          last[1] = Math.max(last[1], raw[i][1]);
        } else {
          merged.push([raw[i][0], raw[i][1]]);
        }
      }
      return merged;
    }

    if (st.joistDir === 'ns') {
      // Continuous joists running along Z, spaced along global X grid
      for (var x = sb.xMin + sp; x < sb.xMax - rim - 0.5; x += sp) {
        var segsZ = [];
        for (var ri = 0; ri < list.length; ri++) {
          var r = list[ri];
          var rx0 = r.x - r.w / 2, rx1 = r.x + r.w / 2;
          if (x < rx0 + rim || x > rx1 - rim) continue;
          var z0 = r.z - r.d / 2, z1 = r.z + r.d / 2;
          var cut = MR ? MR.getRoomCutoutRect(r) : null;
          if (cut && (x + 0.75) > cut.xMin + 0.1 && (x - 0.75) < cut.xMax - 0.1) {
            if (cut.corner === 'back-right' || cut.corner === 'back-left') z0 = cut.zMax;
            else z1 = cut.zMin;
          }
          if (z1 - z0 > 4) segsZ.push([z0, z1]);
        }
        mergeBridgedIntervals(segsZ).forEach(function(iv) {
          var a = iv[0] + rim, b = iv[1] - rim;
          if (b - a > 3) lines.push({ x1: x, z1: a, x2: x, z2: b, len: b - a, axis: 'z' });
        });
      }
    } else {
      // Continuous joists running along X, spaced along global Z grid
      for (var z = sb.zMin + sp; z < sb.zMax - rim - 0.5; z += sp) {
        var segsX = [];
        for (var rj = 0; rj < list.length; rj++) {
          var r2 = list[rj];
          var rz0 = r2.z - r2.d / 2, rz1 = r2.z + r2.d / 2;
          if (z < rz0 + rim || z > rz1 - rim) continue;
          var x0 = r2.x - r2.w / 2, x1 = r2.x + r2.w / 2;
          var cut2 = MR ? MR.getRoomCutoutRect(r2) : null;
          if (cut2 && (z + 0.75) > cut2.zMin + 0.1 && (z - 0.75) < cut2.zMax - 0.1) {
            if (cut2.corner === 'back-right' || cut2.corner === 'front-right') x1 = cut2.xMin;
            else x0 = cut2.xMax;
          }
          if (x1 - x0 > 4) segsX.push([x0, x1]);
        }
        mergeBridgedIntervals(segsX).forEach(function(iv) {
          var a = iv[0] + rim, b = iv[1] - rim;
          if (b - a > 3) lines.push({ x1: a, z1: z, x2: b, z2: z, len: b - a, axis: 'x' });
        });
      }
    }
    return lines;
  }

  // Helper: subtract [b0, b1] intervals from [a0, a1]
  function subtractRangeIntervals(a0, a1, blocks) {
    var segs = [[a0, a1]];
    (blocks || []).forEach(function(b) {
      var next = [];
      segs.forEach(function(sg) {
        if (b[1] <= sg[0] + 0.25 || b[0] >= sg[1] - 0.25) {
          next.push(sg);
        } else {
          if (b[0] > sg[0] + 0.5) next.push([sg[0], b[0]]);
          if (b[1] < sg[1] - 0.5) next.push([b[1], sg[1]]);
        }
      });
      segs = next;
    });
    return segs.filter(function(s) { return (s[1] - s[0]) > 1.5; });
  }

  // ---- 1B. Build Whole-Suite Continuous Joists & Exterior Perimeter Rim Joists ----
  function buildSuiteJoists(parentRoot, rooms, sharedWalls, suiteSpec) {
    var m = getStackMetrics(suiteSpec);
    var st = m.stack;
    var gJoists = new THREE.Group();
    gJoists.name = 'cs-joists';

    var matJoist = new THREE.MeshLambertMaterial({ color: 0xd4a96a });
    var matRim = new THREE.MeshLambertMaterial({ color: 0xc29556 });
    var matFlange = new THREE.MeshLambertMaterial({ color: 0xdcb474 });
    var matWeb = new THREE.MeshLambertMaterial({ color: 0xa47c48 });

    var joistTopY = -m.subfloorT;
    var joistMidY = joistTopY - m.joistH / 2;

    // Exterior perimeter rim joists only (skipping welded shared wall segments to avoid double rims)
    rooms.forEach(function(r) {
      (r._walls || []).forEach(function(ws) {
        var blocks = [];
        (sharedWalls || []).forEach(function(sw) {
          if ((sw.roomA.id === r.id && sw.wallA.name === ws.name) || (sw.roomB.id === r.id && sw.wallB.name === ws.name)) {
            blocks.push([sw.s0, sw.s1]);
          }
        });
        var extSegs = subtractRangeIntervals(ws.s0, ws.s1, blocks);
        var nx = Math.sin(ws.rotY), nz = Math.cos(ws.rotY);
        extSegs.forEach(function(sg) {
          var sLen = sg[1] - sg[0];
          var midS = (sg[0] + sg[1]) / 2;
          var rx = ws.axis === 'x' ? midS : ws.coord;
          var rz = ws.axis === 'x' ? ws.coord : midS;
          var rimMesh = new THREE.Mesh(new THREE.BoxGeometry(sLen, m.joistH, 1.5), matRim);
          rimMesh.position.set(rx + nx * 0.75, joistMidY, rz + nz * 0.75);
          rimMesh.rotation.y = ws.rotY;
          gJoists.add(rimMesh);
        });
      });
    });

    // Continuous Field Joists clipped strictly to the union suite footprint
    var jLines = computeSuiteJoistLines(rooms, st);
    jLines.forEach(function(jl) {
      var cx = (jl.x1 + jl.x2) / 2;
      var cz = (jl.z1 + jl.z2) / 2;
      var isZ = jl.axis === 'z';
      if (m.isIJoist) {
        var fH = 1.5, fW = m.joistW;
        var webH = Math.max(2, m.joistH - fH * 2);
        var topGeo = isZ ? new THREE.BoxGeometry(fW, fH, jl.len) : new THREE.BoxGeometry(jl.len, fH, fW);
        var botGeo = topGeo.clone();
        var webGeo = isZ ? new THREE.BoxGeometry(0.45, webH, jl.len) : new THREE.BoxGeometry(jl.len, webH, 0.45);
        var topM = new THREE.Mesh(topGeo, matFlange); topM.position.set(cx, joistTopY - fH / 2, cz);
        var botM = new THREE.Mesh(botGeo, matFlange); botM.position.set(cx, joistTopY - m.joistH + fH / 2, cz);
        var webM = new THREE.Mesh(webGeo, matWeb);    webM.position.set(cx, joistMidY, cz);
        gJoists.add(topM, botM, webM);
      } else {
        var jGeo = isZ ? new THREE.BoxGeometry(m.joistW, m.joistH, jl.len) : new THREE.BoxGeometry(jl.len, m.joistH, m.joistW);
        var jMesh = new THREE.Mesh(jGeo, matJoist);
        jMesh.position.set(cx, joistMidY, cz);
        gJoists.add(jMesh);
      }
    });

    parentRoot.add(gJoists);
    return jLines;
  }

  // ---- 1C. Build Per-Room Subfloor + Underlayment + Finished Floor Slabs ----
  function buildRoomFloorLayers(rGrp, roomObj, suiteSpec, finishedFloorTex) {
    var m = getRoomStackMetrics(roomObj, suiteSpec);
    var polyPts = roomObj._poly;
    var gSubfloor = new THREE.Group(); gSubfloor.name = 'cs-subfloor';
    var gUnderlay = new THREE.Group(); gUnderlay.name = 'cs-underlayment';
    var gFinFloor = new THREE.Group(); gFinFloor.name = 'cs-finishedFloor';

    var fShape = new THREE.Shape();
    fShape.moveTo(polyPts[0][0], polyPts[0][1]);
    for (var pi = 1; pi < polyPts.length; pi++) fShape.lineTo(polyPts[pi][0], polyPts[pi][1]);
    fShape.closePath();

    function addSlab(grp, topY, thick, mat, isFloorPick) {
      if (thick <= 0.001) return null;
      var mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(fShape, { depth: thick, bevelEnabled: false }), mat);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = topY;
      mesh.receiveShadow = true;
      if (isFloorPick) { mesh.userData.isRoomFloor = true; mesh.userData.roomId = roomObj.id; }
      grp.add(mesh);
      return mesh;
    }

    if (m.subfloorKey === 'deck-plywood') {
      // Lower 5/4 deck boards + upper 3/4" staggered plywood subfloor
      addSlab(gSubfloor, -0.75, 1.0, new THREE.MeshLambertMaterial({ map: getSubfloorTex('deck') }), false);
      addSlab(gSubfloor, 0, 0.75, new THREE.MeshLambertMaterial({ map: getSubfloorTex('deck-plywood') }), true);
    } else {
      addSlab(gSubfloor, 0, m.subfloorT, new THREE.MeshLambertMaterial({ map: getSubfloorTex(m.subfloorKey) }), true);
    }

    if (m.underlayT > 0.001) {
      var matUnder = new THREE.MeshLambertMaterial({
        map: getUnderlayTex(m.underlaymentKey),
        transparent: m.underlaymentKey === 'vapor',
        opacity: m.underlaymentKey === 'vapor' ? 0.65 : 1.0
      });
      matUnder.userData.baseOpacity = m.underlaymentKey === 'vapor' ? 0.65 : 1.0;
      addSlab(gUnderlay, m.underTopY, m.underlayT, matUnder, false);
    }

    if (m.finishFloorT > 0.001) {
      addSlab(gFinFloor, m.finishTopY, m.finishFloorT, new THREE.MeshLambertMaterial({ map: finishedFloorTex }), true);
    } else {
      addSlab(gFinFloor, m.underTopY + 0.04, 0.04, new THREE.MeshLambertMaterial({ map: finishedFloorTex }), true);
    }

    rGrp.add(gSubfloor, gUnderlay, gFinFloor);
    return m;
  }

  // ---- 1. Build 4-Layer Floor Assembly Stack (Single-Room Backward Compatible) ----
  function buildFloorAssembly(parentRoot, cw, cd, polyPts, wallSpecs, cutoutRect, roomSpec, finishedFloorTex) {
    var m = getStackMetrics(roomSpec);
    var st = m.stack;

    var gJoists = new THREE.Group();        gJoists.name = 'cs-joists';
    var gSubfloor = new THREE.Group();      gSubfloor.name = 'cs-subfloor';
    var gUnderlay = new THREE.Group();      gUnderlay.name = 'cs-underlayment';
    var gFinFloor = new THREE.Group();      gFinFloor.name = 'cs-finishedFloor';

    // Materials
    var matJoist = new THREE.MeshLambertMaterial({ color: 0xd4a96a });
    var matRim = new THREE.MeshLambertMaterial({ color: 0xc29556 });
    var matFlange = new THREE.MeshLambertMaterial({ color: 0xdcb474 });
    var matWeb = new THREE.MeshLambertMaterial({ color: 0xa47c48 });

    var joistTopY = -m.subfloorT;
    var joistMidY = joistTopY - m.joistH / 2;

    // Layer 1A: Perimeter Rim Joists along every edge of the polygon (4 for rect, 6 for L-shape)
    wallSpecs.forEach(function(ws) {
      var rimGeo = new THREE.BoxGeometry(ws.len, m.joistH, 1.5);
      var rimMesh = new THREE.Mesh(rimGeo, matRim);
      // Offset inward by 0.75" along wall inward normal (sin(rotY), cos(rotY))
      var nx = Math.sin(ws.rotY), nz = Math.cos(ws.rotY);
      rimMesh.position.set(ws.pos[0] + nx * 0.75, joistMidY, ws.pos[2] + nz * 0.75);
      rimMesh.rotation.y = ws.rotY;
      gJoists.add(rimMesh);
    });

    // Layer 1B: Field Joists (solid lumber or true 3-part I-Joist) strictly clamped inside L-shape
    var jLines = computeJoistLines(cw, cd, cutoutRect, st);
    jLines.forEach(function(jl) {
      var cx = (jl.x1 + jl.x2) / 2;
      var cz = (jl.z1 + jl.z2) / 2;
      var isZ = jl.axis === 'z';
      if (m.isIJoist) {
        var fH = 1.5, fW = m.joistW;
        var webH = Math.max(2, m.joistH - fH * 2);
        var topGeo = isZ ? new THREE.BoxGeometry(fW, fH, jl.len) : new THREE.BoxGeometry(jl.len, fH, fW);
        var botGeo = topGeo.clone();
        var webGeo = isZ ? new THREE.BoxGeometry(0.45, webH, jl.len) : new THREE.BoxGeometry(jl.len, webH, 0.45);
        var topM = new THREE.Mesh(topGeo, matFlange);
        topM.position.set(cx, joistTopY - fH / 2, cz);
        var botM = new THREE.Mesh(botGeo, matFlange);
        botM.position.set(cx, joistTopY - m.joistH + fH / 2, cz);
        var webM = new THREE.Mesh(webGeo, matWeb);
        webM.position.set(cx, joistMidY, cz);
        gJoists.add(topM, botM, webM);
      } else {
        var jGeo = isZ ? new THREE.BoxGeometry(m.joistW, m.joistH, jl.len) : new THREE.BoxGeometry(jl.len, m.joistH, m.joistW);
        var jMesh = new THREE.Mesh(jGeo, matJoist);
        jMesh.position.set(cx, joistMidY, cz);
        gJoists.add(jMesh);
      }
    });

    // Shared 2D polygon shape for Subfloor, Underlayment, and Finished Floor
    var fShape = new THREE.Shape();
    fShape.moveTo(polyPts[0][0], polyPts[0][1]);
    for (var pi = 1; pi < polyPts.length; pi++) fShape.lineTo(polyPts[pi][0], polyPts[pi][1]);
    fShape.closePath();

    // Helper: ExtrudeGeometry rotated +PI/2 around X extrudes from y = posY DOWNWARD by depth
    function addFloorSlab(grp, topY, thick, mat, isFloorPick) {
      if (thick <= 0.001) return null;
      var geo = new THREE.ExtrudeGeometry(fShape, { depth: thick, bevelEnabled: false });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = topY;
      mesh.receiveShadow = true;
      if (isFloorPick) mesh.userData.isRoomFloor = true;
      grp.add(mesh);
      return mesh;
    }

    // Layer 2: Subfloor (top at y = 0, bottom at y = -subfloorT)
    if (st.subfloor === 'deck-plywood') {
      addFloorSlab(gSubfloor, -0.75, 1.0, new THREE.MeshLambertMaterial({ map: getSubfloorTex('deck') }), false);
      addFloorSlab(gSubfloor, 0, 0.75, new THREE.MeshLambertMaterial({ map: getSubfloorTex('deck-plywood') }), true);
    } else {
      var matSub = new THREE.MeshLambertMaterial({ map: getSubfloorTex(st.subfloor) });
      addFloorSlab(gSubfloor, 0, m.subfloorT, matSub, true);
    }

    // Layer 3: Underlayment / Wet Prep (top at y = underTopY, bottom at y = 0)
    if (m.underlayT > 0.001) {
      var matUnder = new THREE.MeshLambertMaterial({
        map: getUnderlayTex(st.underlayment),
        transparent: st.underlayment === 'vapor',
        opacity: st.underlayment === 'vapor' ? 0.65 : 1.0
      });
      matUnder.userData.baseOpacity = st.underlayment === 'vapor' ? 0.65 : 1.0;
      addFloorSlab(gUnderlay, m.underTopY, m.underlayT, matUnder, false);
    }

    // Layer 4: Finished Floor (top at y = finishTopY, bottom at y = underTopY)
    if (m.finishFloorT > 0.001) {
      var matFin = new THREE.MeshLambertMaterial({ map: finishedFloorTex });
      addFloorSlab(gFinFloor, m.finishTopY, m.finishFloorT, matFin, true);
    } else {
      // If floorType === 'plywood' (0" finish thickness), add a thin pickable top cap at underTopY
      var matFinThin = new THREE.MeshLambertMaterial({ map: finishedFloorTex });
      addFloorSlab(gFinFloor, m.underTopY + 0.04, 0.04, matFinThin, true);
    }

    parentRoot.add(gJoists, gSubfloor, gUnderlay, gFinFloor);
    return m;
  }

  // ---- 2. Build Procedural Wall Stud Framing (Outer Walls & Interior Partitions) ----
  // openings: array of { x0, x1, y0, y1, isNotch } in wall local coords where x in [-len/2, +len/2], y in [0, h]
  function buildWallFramingMembers(targetGroup, wallLen, wallH, openings, studD, studSpacing, centerZ, framingStyle) {
    var hl = wallLen / 2;
    var st = 1.5; // 1.5" lumber thickness
    var isPostFrame = framingStyle === 'post-frame';
    var matPlate = new THREE.MeshLambertMaterial({ color: isPostFrame ? 0x6d8f5e : 0xc99c5e });
    var matTopPlate = new THREE.MeshLambertMaterial({ color: 0xc99c5e });
    var matSeal = new THREE.MeshLambertMaterial({ color: 0x2563eb });
    var matStud = new THREE.MeshLambertMaterial({ color: 0xdcb374 });
    var matHeader = new THREE.MeshLambertMaterial({ color: isPostFrame ? 0xe5c590 : 0xb68446 });
    var matPost = new THREE.MeshLambertMaterial({ color: 0xa0724c });
    var matBeam = new THREE.MeshLambertMaterial({ color: 0x8f613c });

    function addBox(w, h, d, cx, cy, mat) {
      if (w <= 0.25 || h <= 0.25 || d <= 0.25) return;
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(cx, cy, centerZ);
      targetGroup.add(mesh);
    }

    var isHalf = wallH < 60;
    var topPlateH = isHalf ? 1.5 : (isPostFrame ? 5.0 : 3.0);
    var studBotY = isPostFrame ? (st + 0.25) : st; // PT plate + 1/4" blue sill seal in post-frame mode
    var studTopY = Math.max(studBotY + 1, wallH - topPlateH); // 92 - 5.0 = 87.0" -> exact 3.0" slot (84"->87") for double flat 2x4 header!
    var fullStudH = studTopY - studBotY;

    // Top Plate or Existing Porch Overhead Roof Beam (87" -> 92", resting flush atop double flat 2x4 headers!)
    if (isHalf) {
      addBox(wallLen, 1.5, studD, 0, wallH - 0.75, matTopPlate);
    } else if (isPostFrame) {
      // Existing continuous 4x6 overhead porch roof beam spanning cleanly onto shared 4x4 corner posts
      var beamExt = Math.abs(centerZ) * 2 + studD;
      addBox(wallLen + beamExt, topPlateH, Math.max(3.5, studD), 0, wallH - topPlateH / 2, matBeam);
    } else {
      addBox(wallLen, 1.46, studD, 0, wallH - 0.75, matTopPlate);
      addBox(wallLen, 1.46, studD, 0, wallH - 2.25, matTopPlate);
    }

    // Bottom plate segments (PT + blue sill seal in post-frame mode; interrupted cleanly at doorways)
    var notches = openings.filter(function(o) { return o.isNotch; }).map(function(o) {
      if (o.type === 'pocket-door') {
        var owP = o.x1 - o.x0;
        var slideLeft = (o.x0 - owP) >= (-hl + 3);
        var pMin = slideLeft ? Math.max(-hl + 3, o.x0 - owP) : o.x0;
        var pMax = slideLeft ? o.x1 : Math.min(hl - 3, o.x1 + owP);
        return { x0: pMin, x1: pMax };
      }
      return { x0: o.x0, x1: o.x1 };
    }).sort(function(a, b) { return a.x0 - b.x0; });
    var cursor = -hl;
    notches.forEach(function(n) {
      var segW = n.x0 - cursor;
      if (segW > 0.5) {
        if (isPostFrame) {
          addBox(segW, 0.25, studD, cursor + segW / 2, 0.125, matSeal);
          addBox(segW, st, studD, cursor + segW / 2, 0.25 + st / 2, matPlate);
        } else {
          addBox(segW, st, studD, cursor + segW / 2, st / 2, matPlate);
        }
      }
      cursor = Math.max(cursor, n.x1);
    });
    if (hl - cursor > 0.5) {
      if (isPostFrame) {
        addBox(hl - cursor, 0.25, studD, cursor + (hl - cursor) / 2, 0.125, matSeal);
        addBox(hl - cursor, st, studD, cursor + (hl - cursor) / 2, 0.25 + st / 2, matPlate);
      } else {
        addBox(hl - cursor, st, studD, cursor + (hl - cursor) / 2, st / 2, matPlate);
      }
    }

    // End / Corner Studs (in post-frame mode, exterior corners use dedicated shared 4x4 posts)
    if (!isPostFrame) {
      addBox(st, fullStudH, studD, -hl + st / 2, studBotY + fullStudH / 2, matStud);
      addBox(st, fullStudH, studD, hl - st / 2, studBotY + fullStudH / 2, matStud);
    }

    // Post-Frame Interior 4x4 Bay Posts between adjacent openings
    var blockedZones = [];
    var postFaces = []; // Track [leftFace, rightFace] of interior 4x4 posts so jack/filler studs fit cleanly with zero overlap!
    if (isPostFrame && openings.length >= 2) {
      var sortedOps = openings.slice().sort(function(a, b) { return a.x0 - b.x0; });
      for (var pi = 0; pi < sortedOps.length - 1; pi++) {
        var gapL = sortedOps[pi].x1;
        var gapR = sortedOps[pi + 1].x0;
        if (gapR - gapL >= 3.2) {
          var postCx = (gapL + gapR) / 2;
          addBox(3.5, wallH - topPlateH, 3.5, postCx, (wallH - topPlateH) / 2, matPost);
          blockedZones.push([postCx - 2.5, postCx + 2.5]);
          postFaces.push([postCx - 1.75, postCx + 1.75]);
        }
      }
    }

    // Openings: King Studs, Jack Studs, Headers (Double Flat 2x4 in Post-Frame, Double 2x6 in Standard), Sills & Cripples
    var matSplitSteel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.35 });
    openings.forEach(function(op) {
      var ox0 = Math.max(-hl + 3, op.x0);
      var ox1 = Math.min(hl - 3, op.x1);
      var ow = ox1 - ox0;
      if (ow < 6) return;

      var hdrBot = Math.min(studTopY - 1.5, op.y1);
      var hdrH = isPostFrame
        ? Math.min(3.0, Math.max(1.5, studTopY - hdrBot)) // Double flat 2x4 header (two 1.5" flat plates = 3.0")
        : Math.min(5.5, Math.max(1.5, studTopY - hdrBot));
      var hdrTop = hdrBot + hdrH;

      if (op.type === 'pocket-door') {
        var slideLeft = (ox0 - ow) >= (-hl + 3);
        var roMin = slideLeft ? Math.max(-hl + 3, ox0 - ow) : ox0;
        var roMax = slideLeft ? ox1 : Math.min(hl - 3, ox1 + ow);
        var totalRoW = roMax - roMin;

        addBox(totalRoW + st * 2, hdrH, studD, (roMin + roMax) / 2, hdrBot + hdrH / 2, matHeader);
        var trackMesh = new THREE.Mesh(new THREE.BoxGeometry(totalRoW, 1.0, Math.min(1.8, studD * 0.6)), matSplitSteel);
        trackMesh.position.set((roMin + roMax) / 2, hdrBot - 0.5, centerZ);
        targetGroup.add(trackMesh);

        var jackHP = Math.max(1, hdrBot - studBotY);
        addBox(st, jackHP, studD, roMin - st / 2, studBotY + jackHP / 2, matStud);
        addBox(st, jackHP, studD, roMax + st / 2, studBotY + jackHP / 2, matStud);
        if (roMin - st * 1.5 > -hl + st) addBox(st, fullStudH, studD, roMin - st * 1.5, studBotY + fullStudH / 2, matStud);
        if (roMax + st * 1.5 < hl - st)  addBox(st, fullStudH, studD, roMax + st * 1.5, studBotY + fullStudH / 2, matStud);

        var pocketStart = slideLeft ? roMin : ox1;
        var pocketEnd = slideLeft ? ox0 : roMax;
        var pocketSpan = pocketEnd - pocketStart;
        var splitD = Math.max(0.55, (studD - 1.9) / 2);
        var splitOffZ = (studD - splitD) / 2;
        if (pocketSpan > 6) {
          var splitXs = [slideLeft ? (ox0 - 0.75) : (ox1 + 0.75), pocketStart + pocketSpan * 0.5];
          splitXs.forEach(function(spx) {
            var fSplit = new THREE.Mesh(new THREE.BoxGeometry(1.1, jackHP, splitD), matSplitSteel);
            fSplit.position.set(spx, studBotY + jackHP / 2, centerZ + splitOffZ);
            var bSplit = new THREE.Mesh(new THREE.BoxGeometry(1.1, jackHP, splitD), matSplitSteel);
            bSplit.position.set(spx, studBotY + jackHP / 2, centerZ - splitOffZ);
            targetGroup.add(fSplit, bSplit);
          });
        }

        var upCripHP = studTopY - hdrTop;
        if (upCripHP > 1.0) {
          for (var uxp = roMin + studSpacing; uxp < roMax - 2; uxp += studSpacing) {
            addBox(st, upCripHP, studD, uxp, hdrTop + upCripHP / 2, matStud);
          }
        }
        blockedZones.push([roMin - st * 2 - 1.0, roMax + st * 2 + 1.0]);
        return;
      }

      // Header: Double Flat 2x4 (two crisp stacked flat 1.5" layers = 3.0" flush @ 84" -> 87") in Post-Frame mode, or Standard Double 2x6
      var hdrBotUse = (isPostFrame && op.alignHeaderToLaser) ? Math.min(studTopY - 3.0, Math.max(op.y1, 84)) : hdrBot;
      var hdrHUse = isPostFrame ? Math.min(3.0, Math.max(1.5, studTopY - hdrBotUse)) : hdrH;
      var hdrTopUse = hdrBotUse + hdrHUse;

      // Compute clean non-overlapping left/right jack/filler widths against adjacent 4x4 posts in post-frame mode
      var leftGapW = st, rightGapW = st;
      var hasPostLeft = false, hasPostRight = false;
      if (isPostFrame) {
        for (var pfi = 0; pfi < postFaces.length; pfi++) {
          var pf = postFaces[pfi];
          if (pf[1] <= ox0 + 0.2 && ox0 - pf[1] <= 4.5) { hasPostLeft = true; leftGapW = Math.max(0.4, Math.min(st, ox0 - pf[1])); }
          if (pf[0] >= ox1 - 0.2 && pf[0] - ox1 <= 4.5) { hasPostRight = true; rightGapW = Math.max(0.4, Math.min(st, pf[0] - ox1)); }
        }
      }

      if (isPostFrame) {
        var hdrSpanPF = ow + leftGapW + rightGapW;
        var hdrCxPF = (ox0 - leftGapW + ox1 + rightGapW) / 2;
        addBox(hdrSpanPF, 1.46, studD, hdrCxPF, hdrBotUse + 0.75, matHeader);
        if (hdrHUse >= 2.8) addBox(hdrSpanPF, 1.46, studD, hdrCxPF, hdrBotUse + 2.25, matHeader);
      } else {
        addBox(ow + st * 2, hdrH, studD, (ox0 + ox1) / 2, hdrBot + hdrH / 2, matHeader);
      }

      // Left & Right Jack / Filler Studs supporting header (zero overlap with 4x4 bay posts!)
      var jackH = Math.max(1, hdrBotUse - studBotY);
      addBox(leftGapW, jackH, studD, ox0 - leftGapW / 2, studBotY + jackH / 2, matStud);
      addBox(rightGapW, jackH, studD, ox1 + rightGapW / 2, studBotY + jackH / 2, matStud);

      // Left & Right Full-Height King Studs (skipped in post-frame mode where an existing 4x4 bay post serves as the king!)
      if (!hasPostLeft && ox0 - st * 1.5 > -hl + st) {
        addBox(st, fullStudH, studD, ox0 - st * 1.5, studBotY + fullStudH / 2, matStud);
      }
      if (!hasPostRight && ox1 + st * 1.5 < hl - st) {
        addBox(st, fullStudH, studD, ox1 + st * 1.5, studBotY + fullStudH / 2, matStud);
      }

      // Upper Cripples (above header to top plate / beam)
      var upCripH = studTopY - hdrTopUse;
      if (upCripH > 1.0) {
        for (var ux = ox0 + studSpacing; ux < ox1 - 2; ux += studSpacing) {
          addBox(st, upCripH, studD, ux, hdrTopUse + upCripH / 2, matStud);
        }
      }

      // Window Sill (Single Flat 2x4 = 1.5") + Lower Cripples (16" OC cleanly yielding 2 interior cripples under ~48" 4040 bays!)
      if (!op.isNotch && op.y0 > studBotY + 2) {
        var sillTop = op.y0;
        var sillBot = Math.max(studBotY, sillTop - st); // Single flat 2x4 rough sill (1.5")
        addBox(ow, sillTop - sillBot, studD, (ox0 + ox1) / 2, (sillTop + sillBot) / 2, matHeader);
        var loCripH = sillBot - studBotY;
        if (loCripH > 1.0) {
          if (isPostFrame) {
            var nCrip = Math.max(1, Math.floor((ow - 4) / (studSpacing || 16)));
            for (var ci = 1; ci <= nCrip; ci++) {
              var cx = ox0 + (ow * ci) / (nCrip + 1);
              addBox(st, loCripH, studD, cx, studBotY + loCripH / 2, matStud);
            }
          } else {
            for (var lx = ox0 + studSpacing; lx < ox1 - 2; lx += studSpacing) {
              addBox(st, loCripH, studD, lx, studBotY + loCripH / 2, matStud);
            }
          }
        }
      }

      blockedZones.push([ox0 - st * 2 - 1.0, ox1 + st * 2 + 1.0]);
    });

    // Regular Field Studs at studSpacing OC (skipping opening + king/jack + 4x4 post zones)
    for (var sx = -hl + studSpacing; sx < hl - st * 1.5; sx += studSpacing) {
      var blocked = false;
      for (var bi = 0; bi < blockedZones.length; bi++) {
        if (sx >= blockedZones[bi][0] && sx <= blockedZones[bi][1]) { blocked = true; break; }
      }
      if (!blocked) {
        addBox(st, fullStudH, studD, sx, studBotY + fullStudH / 2, matStud);
      }
    }
  }

  // ---- 2B. Build Exterior Sheathing + Non-Woven House Wrap + Flat Hardboard Siding + Picture-Frame Lower Bay Trim ----
  function addExteriorEnvelopeLayers(wallGroup, wallName, wallLen, wallH, wShape, acceptedOpenings, roomSpec, studD, subT) {
    var st = normalizeStack(roomSpec && roomSpec.constructionStack);
    if (st.framingStyle !== 'post-frame') return;
    if (wallName === 'back') return; // House Wall stays ready for interior finish / + Add Adjacent Room

    var outOsbZ = -0.08 - subT - studD - 0.22;
    var outWrapZ = outOsbZ - 0.14;
    var outSidZ = outWrapZ - 0.24;
    var outTrimZ = outSidZ - 0.36;
    var hl = wallLen / 2;

    // Seamless corner-miter overhangs around shared front 4x4 corner posts (ZERO corner gaps, ZERO Z-fighting!)
    function makeExtendedWallShape(extNeg, extPos) {
      var sh = new THREE.Shape();
      var xMin = -hl - extNeg;
      var xMax = hl + extPos;
      var notches = (acceptedOpenings || []).filter(function(a) { return a.isNotch; }).sort(function(a, b) { return a.x0 - b.x0; });
      var holes = (acceptedOpenings || []).filter(function(a) { return !a.isNotch; });
      sh.moveTo(xMin, 0);
      notches.forEach(function(n) {
        var topN = (n.alignHeaderToLaser) ? Math.max(n.y1, 84) : n.y1;
        sh.lineTo(n.x0, 0);
        sh.lineTo(n.x0, topN);
        sh.lineTo(n.x1, topN);
        sh.lineTo(n.x1, 0);
      });
      sh.lineTo(xMax, 0);
      sh.lineTo(xMax, wallH);
      sh.lineTo(xMin, wallH);
      holes.forEach(function(hr) {
        var hp = new THREE.Path();
        hp.moveTo(hr.x0, hr.y0);
        hp.lineTo(hr.x1, hr.y0);
        hp.lineTo(hr.x1, hr.y1);
        hp.lineTo(hr.x0, hr.y1);
        sh.holes.push(hp);
      });
      return sh;
    }

    var osbExt = Math.abs(outOsbZ);
    var wrapExt = Math.abs(outWrapZ);
    var sidExt = Math.abs(outSidZ);
    // front (+Z, rotY=PI): both -hl and +hl are front corners; left (-X, rotY=+PI/2): -hl is front corner; right (+X, rotY=-PI/2): +hl is front corner
    var osbNeg = (wallName === 'front') ? osbExt : (wallName === 'left' ? (osbExt - 0.05) : 0);
    var osbPos = (wallName === 'front') ? osbExt : (wallName === 'right' ? (osbExt - 0.05) : 0);
    var wrapNeg = (wallName === 'front') ? wrapExt : (wallName === 'left' ? (wrapExt - 0.05) : 0);
    var wrapPos = (wallName === 'front') ? wrapExt : (wallName === 'right' ? (wrapExt - 0.05) : 0);
    var sidNeg = (wallName === 'front') ? sidExt : (wallName === 'left' ? (sidExt - 0.05) : 0);
    var sidPos = (wallName === 'front') ? sidExt : (wallName === 'right' ? (sidExt - 0.05) : 0);

    // Layer A: Exterior OSB Sheathing + Non-Woven House Wrap (cs-envelope)
    var gEnv = new THREE.Group();
    gEnv.name = 'cs-envelope';
    var osbMat = new THREE.MeshLambertMaterial({ map: getSubfloorTex('osb'), side: THREE.BackSide });
    var osbMesh = new THREE.Mesh(new THREE.ShapeGeometry(makeExtendedWallShape(osbNeg, osbPos)), osbMat);
    osbMesh.position.z = outOsbZ;
    var wrapMat = new THREE.MeshLambertMaterial({ map: getHouseWrapTex(), side: THREE.BackSide });
    var wrapMesh = new THREE.Mesh(new THREE.ShapeGeometry(makeExtendedWallShape(wrapNeg, wrapPos)), wrapMat);
    wrapMesh.position.z = outWrapZ;
    gEnv.add(osbMesh, wrapMesh);
    wallGroup.add(gEnv);

    // Layer B: Exterior Flat Hardboard Siding + 3" Casing + Picture-Frame Lower Bay Trim (cs-extFinish)
    var gExt = new THREE.Group();
    gExt.name = 'cs-extFinish';
    var sidMat = new THREE.MeshLambertMaterial({ color: st.extSidingColor || '#d5dce3', side: THREE.BackSide });
    var sidMesh = new THREE.Mesh(new THREE.ShapeGeometry(makeExtendedWallShape(sidNeg, sidPos)), sidMat);
    sidMesh.position.z = outSidZ;
    gExt.add(sidMesh);

    var trimMat = new THREE.MeshLambertMaterial({ color: st.extTrimColor || '#f8fafc' });
    var trimT = 0.65;
    function addTrim(w, h, cx, cy) {
      if (w <= 0.5 || h <= 0.5) return;
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, trimT), trimMat);
      m.position.set(cx, cy, outTrimZ);
      gExt.add(m);
    }

    // Flush exterior 1x4 corner boards wrapped cleanly to the true outer mitered corners (zero gap!)
    if (wallName === 'front') {
      var frontCornerW = 3.5 + trimT;
      addTrim(frontCornerW, wallH, -hl - sidExt - trimT + frontCornerW / 2, wallH / 2);
      addTrim(frontCornerW, wallH,  hl + sidExt + trimT - frontCornerW / 2, wallH / 2);
    } else if (wallName === 'left') {
      addTrim(3.5, wallH, -hl - sidExt + 1.75, wallH / 2);
      addTrim(3.5, wallH,  hl - 1.75, wallH / 2);
    } else if (wallName === 'right') {
      addTrim(3.5, wallH,  hl + sidExt - 1.75, wallH / 2);
      // 24-3/4" house jut-out corner trim transition
      addTrim(3.5, wallH, -hl + 24.75 + 1.75, wallH / 2);
    }

    // Window / Door exterior casings + Picture-Frame Lower Bay Trim under every window bay
    (acceptedOpenings || []).forEach(function(op) {
      var ow = op.x1 - op.x0;
      var topY = op.alignHeaderToLaser ? Math.max(op.y1, 84) : op.y1;
      var oh = topY - op.y0;
      var cx = (op.x0 + op.x1) / 2;
      var cy = (op.y0 + topY) / 2;
      var cas = 3.0;
      addTrim(ow + cas * 2, cas, cx, topY + cas / 2);
      addTrim(cas, oh, op.x0 - cas / 2, cy);
      addTrim(cas, oh, op.x1 + cas / 2, cy);
      if (!op.isNotch && op.y0 > 8) {
        addTrim(ow + cas * 2, cas, cx, op.y0 - cas / 2);
        // Picture-Frame Trim recessed inside lower knee wall bay
        var pfBot = 3.5;
        var pfTop = op.y0 - cas - 2.5;
        var pfH = pfTop - pfBot;
        var pfW = Math.max(12, ow - 2.0);
        if (pfH >= 8) {
          var pfBar = 2.0;
          var pfY = pfBot + pfH / 2;
          addTrim(pfW, pfBar, cx, pfTop - pfBar / 2);
          addTrim(pfW, pfBar, cx, pfBot + pfBar / 2);
          addTrim(pfBar, pfH - pfBar * 2, cx - pfW / 2 + pfBar / 2, pfY);
          addTrim(pfBar, pfH - pfBar * 2, cx + pfW / 2 - pfBar / 2, pfY);
        }
      }
    });
    wallGroup.add(gExt);
  }

  // ---- 2C. Coplanar Shared Front 4x4 Corner Posts & Adjustable Red Laser Datum Line ----
  function buildPostFrameCorners(parentRoot, polyPts, wallH, roomSpec) {
    var m = getStackMetrics(roomSpec);
    var st = m.stack;
    if (st.framingStyle !== 'post-frame' || !Array.isArray(polyPts) || polyPts.length < 4) return;
    var gPosts = new THREE.Group();
    gPosts.name = 'cs-wallFraming';
    var matPost = new THREE.MeshLambertMaterial({ color: 0xa0724c });
    var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    polyPts.forEach(function(pt) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minZ) minZ = pt[1];
      if (pt[1] > maxZ) maxZ = pt[1];
    });
    // Align 4x4 posts strictly to the exact wall framing centerline (frameOut = 0.08 + subT + studD/2) — zero misalignment!
    var frameOut = 0.08 + m.substrateT + m.studD / 2;
    var postH = Math.max(24, wallH - 5.0); // Fits tightly underneath the 5.0" overhead roof beam (87"->92")
    var corners = [
      [minX - frameOut, maxZ + frameOut],
      [maxX + frameOut, maxZ + frameOut],
      [minX - frameOut, minZ + 1.75],
      [maxX + frameOut, minZ + 24.75 + 1.75]
    ];
    corners.forEach(function(c) {
      var pm = new THREE.Mesh(new THREE.BoxGeometry(3.5, postH, 3.5), matPost);
      pm.position.set(c[0], postH / 2, c[1]);
      gPosts.add(pm);
    });
    parentRoot.add(gPosts);
  }

  function buildLaserDatumLine(parentRoot, polysList, roomSpec) {
    var st = normalizeStack(roomSpec && roomSpec.constructionStack);
    if (!st.laserDatum || !st.laserDatum.enabled) return;
    var ly = Number(st.laserDatum.heightY) || 84;
    var gLaser = new THREE.Group();
    gLaser.name = 'cs-laserDatum';
    gLaser.userData.noPick = true;
    var lMat = new THREE.LineBasicMaterial({ color: 0xef4444 });
    (polysList || []).forEach(function(poly) {
      if (!Array.isArray(poly) || poly.length < 3) return;
      var inPts = poly.map(function(pt) { return new THREE.Vector3(pt[0], ly, pt[1]); });
      inPts.push(inPts[0].clone());
      gLaser.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(inPts), lMat));
      // Slight outer offset trace so the red laser is equally crisp from exterior angles
      var cx = 0, cz = 0;
      poly.forEach(function(pt) { cx += pt[0]; cz += pt[1]; });
      cx /= poly.length; cz /= poly.length;
      var outPts = poly.map(function(pt) {
        var dx = pt[0] - cx, dz = pt[1] - cz;
        var len = Math.hypot(dx, dz) || 1;
        return new THREE.Vector3(pt[0] + (dx / len) * 5.2, ly, pt[1] + (dz / len) * 5.2);
      });
      outPts.push(outPts[0].clone());
      gLaser.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(outPts), lMat));
    });
    parentRoot.add(gLaser);
  }

  // ---- 3. Build Outer Wall Framing + Substrate Layers inside a Wall Group ----
  function addOuterWallLayers(wallGroup, wallName, wallLen, wallH, wShape, acceptedOpenings, roomSpec) {
    var m = getStackMetrics(roomSpec);
    var st = m.stack;
    var subKey = (st.wallSubstrateOverrides && st.wallSubstrateOverrides[wallName]) || st.wallSubstrate;
    if (!SUBSTRATE_SPECS[subKey]) subKey = 'drywall-12';
    var subT = SUBSTRATE_SPECS[subKey].t;

    // Layer 2: Wall Substrate / Wet-Zone Backing (sits right behind Finish Surface at z = -0.08)
    var gSub = new THREE.Group();
    gSub.name = 'cs-wallSubstrate';
    var subMat = new THREE.MeshLambertMaterial({ map: getSubstrateTex(subKey), side: THREE.FrontSide });
    var subMesh = new THREE.Mesh(new THREE.ShapeGeometry(wShape), subMat);
    subMesh.position.z = -0.08;
    gSub.add(subMesh);
    wallGroup.add(gSub);

    // Layer 1: Wall Framing (sits directly behind Substrate cavity)
    var gFrame = new THREE.Group();
    gFrame.name = 'cs-wallFraming';
    var frameCenterZ = -0.08 - subT - m.studD / 2;
    var wallStyle = (st.framingStyle === 'post-frame' && wallName !== 'back') ? 'post-frame' : 'standard';
    buildWallFramingMembers(gFrame, wallLen, wallH, acceptedOpenings, m.studD, st.studSpacing, frameCenterZ, wallStyle);
    wallGroup.add(gFrame);

    // Optional Post-Frame Exterior Envelope (OSB + Non-Woven House Wrap) & Hardboard Siding + Picture-Frame Trim
    addExteriorEnvelopeLayers(wallGroup, wallName, wallLen, wallH, wShape, acceptedOpenings, roomSpec, m.studD, subT);
  }

  // ---- 3B. Multi-Room Wall Substrate + Exterior-Only Framing (Zero Double Framing on Shared Walls!) ----
  function addRoomWallSubstrateAndExteriorFraming(wallGroup, roomObj, wallName, wallLen, wallH, wShape, acceptedOpenings, sharedLocalIntervals, suiteSpec) {
    var m = getRoomStackMetrics(roomObj, suiteSpec);
    var st = m.stack;
    var rOvs = (roomObj && roomObj.wallSubstrateOverrides) || (roomObj && roomObj.id === 'room-1' ? st.wallSubstrateOverrides : null) || {};
    var subKey = rOvs[wallName] || m.wallSubstrateKey || st.wallSubstrate;
    if (!SUBSTRATE_SPECS[subKey]) subKey = 'drywall-12';
    var subT = SUBSTRATE_SPECS[subKey].t;

    // Layer 2: Wall Substrate / Wet-Zone Backing on THIS room's interior side
    var gSub = new THREE.Group();
    gSub.name = 'cs-wallSubstrate';
    var subMat = new THREE.MeshLambertMaterial({ map: getSubstrateTex(subKey), side: THREE.FrontSide });
    var subMesh = new THREE.Mesh(new THREE.ShapeGeometry(wShape), subMat);
    subMesh.position.z = -0.08;
    gSub.add(subMesh);
    wallGroup.add(gSub);

    // Layer 1: Exterior-Only Wall Framing segments (welded shared intervals are framed ONCE in buildSharedWallFraming!)
    var hl = wallLen / 2;
    var extSegs = subtractRangeIntervals(-hl, hl, sharedLocalIntervals || []);
    if (!extSegs.length) return;
    var gFrame = new THREE.Group();
    gFrame.name = 'cs-wallFraming';
    var frameCenterZ = -0.08 - subT - m.studD / 2;
    extSegs.forEach(function(sg) {
      var segLen = sg[1] - sg[0];
      if (segLen < 4) return;
      var segMid = (sg[0] + sg[1]) / 2;
      var segGrp = new THREE.Group();
      segGrp.position.x = segMid;
      var localOps = [];
      (acceptedOpenings || []).forEach(function(op) {
        if (op.x1 > sg[0] + 1 && op.x0 < sg[1] - 1) {
          localOps.push({
            x0: Math.max(sg[0], op.x0) - segMid,
            x1: Math.min(sg[1], op.x1) - segMid,
            y0: op.y0, y1: op.y1, isNotch: op.isNotch, type: op.type
          });
        }
      });
      var wallStyleMR = (st.framingStyle === 'post-frame' && roomObj && roomObj.id === 'room-1' && wallName !== 'back') ? 'post-frame' : 'standard';
      buildWallFramingMembers(segGrp, segLen, wallH, localOps, m.studD, st.studSpacing, frameCenterZ, wallStyleMR);
      gFrame.add(segGrp);
    });
    wallGroup.add(gFrame);
    if (st.framingStyle === 'post-frame' && roomObj && roomObj.id === 'room-1' && wallName !== 'back' && (!sharedLocalIntervals || !sharedLocalIntervals.length)) {
      addExteriorEnvelopeLayers(wallGroup, wallName, wallLen, wallH, wShape, acceptedOpenings, suiteSpec, m.studD, subT);
    }
  }

  // ---- 3C. Build Single Deduplicated Stud Wall Inside a Welded Shared Wall Cavity ----
  function buildSharedWallFraming(parentGroup, sw, sharedOps, suiteSpec) {
    var m = getStackMetrics(suiteSpec);
    var st = m.stack;
    var segLen = sw.s1 - sw.s0;
    if (segLen < 6) return;
    var wallH = Math.min(sw.roomA.h || 96, sw.roomB.h || 96);
    var midS = (sw.s0 + sw.s1) / 2;
    var midPerp = (sw.coordA + sw.coordB) / 2;
    var studD = Math.max(2.5, Math.min(m.studD, sw.thickness - 0.85));

    var gFrame = new THREE.Group();
    gFrame.name = 'cs-wallFraming';
    gFrame.position.set(sw.axis === 'z' ? midPerp : midS, 0, sw.axis === 'z' ? midS : midPerp);
    gFrame.rotation.y = sw.axis === 'z' ? (Math.PI / 2) : 0;
    buildWallFramingMembers(gFrame, segLen, wallH, sharedOps || [], studD, st.studSpacing, 0);
    parentGroup.add(gFrame);
  }

  // ---- 4. Build Interior Partition Framing + 2-Sided Substrate Layers ----
  function addPartitionLayers(partGroup, partId, pLen, ph, th, opRect, roomSpec) {
    var m = getStackMetrics(roomSpec);
    var st = m.stack;
    var subKey = (st.wallSubstrateOverrides && st.wallSubstrateOverrides[partId]) || st.wallSubstrate;
    if (!SUBSTRATE_SPECS[subKey]) subKey = 'drywall-12';

    var studD = Math.max(2.0, Math.min(m.studD, th - 0.9));
    var openings = opRect ? [opRect] : [];

    // Layer 1: Partition Stud Framing (centered at z = 0)
    var gFrame = new THREE.Group();
    gFrame.name = 'cs-wallFraming';
    buildWallFramingMembers(gFrame, pLen, ph, openings, studD, st.studSpacing, 0);
    partGroup.add(gFrame);

    // Layer 2: Partition Substrate on BOTH sides (just outside stud faces, just inside finish skin)
    var gSub = new THREE.Group();
    gSub.name = 'cs-wallSubstrate';
    var subMat = new THREE.MeshLambertMaterial({ map: getSubstrateTex(subKey), side: THREE.DoubleSide });
    var hl = pLen / 2;
    var pShape = new THREE.Shape();
    pShape.moveTo(-hl, 0);
    if (opRect && opRect.isNotch) {
      pShape.lineTo(opRect.x0, 0);
      pShape.lineTo(opRect.x0, opRect.y1);
      pShape.lineTo(opRect.x1, opRect.y1);
      pShape.lineTo(opRect.x1, 0);
    }
    pShape.lineTo(hl, 0);
    pShape.lineTo(hl, ph);
    pShape.lineTo(-hl, ph);
    if (opRect && !opRect.isNotch) {
      var hp = new THREE.Path();
      hp.moveTo(opRect.x0, opRect.y0);
      hp.lineTo(opRect.x1, opRect.y0);
      hp.lineTo(opRect.x1, opRect.y1);
      hp.lineTo(opRect.x0, opRect.y1);
      pShape.holes.push(hp);
    }
    var subZ = studD / 2 + 0.16;
    var sFront = new THREE.Mesh(new THREE.ShapeGeometry(pShape), subMat);
    sFront.position.z = subZ;
    var sBack = new THREE.Mesh(new THREE.ShapeGeometry(pShape), subMat);
    sBack.position.z = -subZ;
    gSub.add(sFront, sBack);
    partGroup.add(gSub);
  }

  // ---- 5. Instant Build-Stage, Layer Toggles & X-Ray Opacity Applier (Zero Rebuild!) ----
  var XRAY_TRANSLUCENT_LAYERS = {
    'cs-subfloor': true,
    'cs-underlayment': true,
    'cs-finishedFloor': true,
    'cs-wallSubstrate': true,
    'cs-wallFinish': true,
    'cs-envelope': true,
    'cs-extFinish': true
  };

  var LAYER_NAME_TO_KEY = {
    'cs-joists': 'joists',
    'cs-subfloor': 'subfloor',
    'cs-underlayment': 'underlayment',
    'cs-finishedFloor': 'finishedFloor',
    'cs-wallFraming': 'wallFraming',
    'cs-wallSubstrate': 'wallSubstrate',
    'cs-wallFinish': 'wallFinish',
    'cs-envelope': 'envelope',
    'cs-extFinish': 'extFinish'
  };

  function setGroupOpacity(grp, isXray, opacityVal) {
    grp.traverse(function(n) {
      if (!n.isMesh || !n.material) return;
      if (n.material.colorWrite === false) return; // Keep invisible pick targets untouched
      var baseOp = (n.material.userData && n.material.userData.baseOpacity !== undefined) ? n.material.userData.baseOpacity : 1.0;
      if (isXray) {
        n.material.transparent = true;
        n.material.opacity = Math.min(baseOp, opacityVal);
        n.material.depthWrite = false;
      } else {
        n.material.transparent = baseOp < 0.999;
        n.material.opacity = baseOp;
        n.material.depthWrite = baseOp >= 0.999;
      }
      n.material.needsUpdate = true;
    });
  }

  function applyLayerState(customRoomGroup, stack) {
    if (!customRoomGroup) return;
    var st = normalizeStack(stack);
    var isXray = st.stage === 'xray';
    var xOp = st.xrayOpacity;

    customRoomGroup.traverse(function(obj) {
      if (obj.name === 'cs-laserDatum') {
        obj.visible = !!(st.laserDatum && st.laserDatum.enabled);
        return;
      }
      var lKey = LAYER_NAME_TO_KEY[obj.name];
      if (!lKey) return;
      obj.visible = !!st.layers[lKey];
      if (XRAY_TRANSLUCENT_LAYERS[obj.name]) {
        setGroupOpacity(obj, isXray, xOp);
      }
    });
  }

  // ---- 6. v25 Photorealistic Render Guard (Snaps Custom Room to Opaque Finished & Hides Laser Datum) ----
  var savedRenderStack = null;

  function applyRenderFinishedOverride(customRoomGroup, liveSpec) {
    if (!customRoomGroup) return false;
    savedRenderStack = normalizeStack(liveSpec && liveSpec.constructionStack);
    var finishedState = applyStagePreset(savedRenderStack, 'finished');
    finishedState.laserDatum = { enabled: false, heightY: savedRenderStack.laserDatum ? savedRenderStack.laserDatum.heightY : 84 };
    applyLayerState(customRoomGroup, finishedState);
    return true;
  }

  function restoreAfterRender(customRoomGroup) {
    if (!customRoomGroup || !savedRenderStack) return;
    applyLayerState(customRoomGroup, savedRenderStack);
    savedRenderStack = null;
  }

  TV.ConstructionStack = {
    FRAMING_STYLES: FRAMING_STYLES,
    JOIST_SPECS: JOIST_SPECS,
    SUBFLOOR_SPECS: SUBFLOOR_SPECS,
    UNDERLAY_SPECS: UNDERLAY_SPECS,
    STUD_SPECS: STUD_SPECS,
    SUBSTRATE_SPECS: SUBSTRATE_SPECS,
    STAGE_PRESETS: STAGE_PRESETS,
    defaultStack: defaultStack,
    normalizeStack: normalizeStack,
    applyStagePreset: applyStagePreset,
    getStackMetrics: getStackMetrics,
    getRoomStackMetrics: getRoomStackMetrics,
    getFinishedFloorTopY: getFinishedFloorTopY,
    formatBlueprintSpec: formatBlueprintSpec,
    computeJoistLines: computeJoistLines,
    computeSuiteJoistLines: computeSuiteJoistLines,
    subtractRangeIntervals: subtractRangeIntervals,
    buildFloorAssembly: buildFloorAssembly,
    buildSuiteJoists: buildSuiteJoists,
    buildRoomFloorLayers: buildRoomFloorLayers,
    addOuterWallLayers: addOuterWallLayers,
    addRoomWallSubstrateAndExteriorFraming: addRoomWallSubstrateAndExteriorFraming,
    buildSharedWallFraming: buildSharedWallFraming,
    addPartitionLayers: addPartitionLayers,
    buildPostFrameCorners: buildPostFrameCorners,
    buildLaserDatumLine: buildLaserDatumLine,
    applyLayerState: applyLayerState,
    applyRenderFinishedOverride: applyRenderFinishedOverride,
    restoreAfterRender: restoreAfterRender
  };
})();
