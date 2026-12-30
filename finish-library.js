(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.THREE) return;
  var THREE = TV.THREE;

  // ---- Curated Construction & Fixture Finish Presets ----
  var METALS = {
    'matte-black':       { label: 'Matte Black',        hex: '#1e2024', metalness: 0.35, roughness: 0.58 },
    'brushed-nickel':    { label: 'Brushed Nickel',     hex: '#b5bac2', metalness: 0.78, roughness: 0.34 },
    'polished-chrome':   { label: 'Polished Chrome',    hex: '#e2e8f0', metalness: 0.92, roughness: 0.12 },
    'brushed-brass':     { label: 'Brushed Brass / Gold', hex: '#d4a94e', metalness: 0.82, roughness: 0.28 },
    'oil-rubbed-bronze': { label: 'Oil-Rubbed Bronze',  hex: '#3d3028', metalness: 0.62, roughness: 0.42 },
    'champagne-bronze':  { label: 'Champagne Bronze',   hex: '#c7ab82', metalness: 0.76, roughness: 0.30 }
  };

  var CABINET_PRESETS = [
    { id: 'white',      label: 'White',            hex: '#f8fafc', style: 'painted' },
    { id: 'cream',      label: 'Warm Cream',       hex: '#f3ede0', style: 'painted' },
    { id: 'sage',       label: 'Sage Green',       hex: '#7f9682', style: 'painted' },
    { id: 'navy',       label: 'Navy',             hex: '#1e3a5f', style: 'painted' },
    { id: 'charcoal',   label: 'Charcoal',         hex: '#374151', style: 'painted' },
    { id: 'white-oak',  label: 'Natural White Oak',hex: '#c8a87e', style: 'wood' },
    { id: 'walnut',     label: 'Walnut',           hex: '#6b4428', style: 'wood' },
    { id: 'espresso',   label: 'Espresso Stain',   hex: '#3a2418', style: 'wood' }
  ];

  var COUNTERTOPS = {
    'white-quartz':   { label: 'White Quartz',       hex: '#f8fafc', roughness: 0.22 },
    'carrara-marble': { label: 'Carrara Marble',     hex: '#f1f5f9', roughness: 0.20 },
    'dark-granite':   { label: 'Dark Granite',       hex: '#2b3038', roughness: 0.24 },
    'butcher-block':  { label: 'Butcher Block Wood', hex: '#b88856', roughness: 0.55 },
    'soapstone':      { label: 'Soapstone',          hex: '#3f464e', roughness: 0.45 },
    'concrete':       { label: 'Polished Concrete',  hex: '#94a3b8', roughness: 0.35 },
    'laminate':       { label: 'Matte Laminate',     hex: '#e2e8f0', roughness: 0.62 }
  };

  var SINKS = {
    'white-porcelain':   { label: 'White Porcelain',   hex: '#f8fafc', kind: 'gloss' },
    'warm-biscuit':      { label: 'Warm Biscuit',      hex: '#f3ead8', kind: 'gloss' },
    'brushed-stainless': { label: 'Brushed Stainless', hex: '#adb5bd', kind: 'metal', metalness: 0.85, roughness: 0.28 },
    'matte-black':       { label: 'Matte Black',       hex: '#23262b', kind: 'satin', metalness: 0.15, roughness: 0.55 },
    'hammered-copper':   { label: 'Hammered Copper',   hex: '#b86538', kind: 'copper', metalness: 0.80, roughness: 0.32 }
  };

  var SHOWER_TILES = {
    'subway':         { label: 'Subway Tile',          defaultHex: '#f8fafc' },
    'marble-slab':    { label: 'Marble Slab',          defaultHex: '#f1f5f9' },
    'hex':            { label: 'Hex Tile',             defaultHex: '#f1f5f9' },
    'vertical-stack': { label: 'Vertical Stacked Tile',defaultHex: '#e2e8f0' },
    'slate':          { label: 'Slate Stone Tile',     defaultHex: '#4b5563' }
  };

  var SHOWER_GLASS = {
    'frameless':  { label: 'Frameless Clear',    opacity: 0.28, color: '#bae6fd', grid: false, frameMetal: null },
    'frosted':    { label: 'Frosted Privacy',    opacity: 0.68, color: '#e2e8f0', grid: false, frameMetal: null },
    'black-grid': { label: 'Matte Black Grid',   opacity: 0.30, color: '#bae6fd', grid: true,  frameMetal: 'matte-black' },
    'brass-trim': { label: 'Brushed Brass Trim', opacity: 0.28, color: '#bae6fd', grid: false, frameMetal: 'brushed-brass' }
  };

  var PORCELAIN = {
    'white':           { label: 'White Porcelain',          hex: '#f8fafc', innerHex: '#e8eef5' },
    'biscuit':         { label: 'Warm Biscuit',             hex: '#f3ead8', innerHex: '#e6dac5' },
    'matte-black':     { label: 'Matte Black',              hex: '#24272c', innerHex: '#333840' },
    'cast-iron-slate': { label: 'Cast Iron Slate Exterior', hex: '#475569', innerHex: '#f8fafc', twoTone: true }
  };

  var APPLIANCES = {
    'stainless':       { label: 'Stainless Steel', hex: '#cbd5e1', metalness: 0.86, roughness: 0.22 },
    'black-stainless': { label: 'Black Stainless', hex: '#383e47', metalness: 0.78, roughness: 0.28 },
    'white':           { label: 'Classic White',   hex: '#f8fafc', metalness: 0.08, roughness: 0.22 },
    'matte-black':     { label: 'Matte Black',     hex: '#22252a', metalness: 0.22, roughness: 0.55 },
    'panel-ready':     { label: 'Panel-Ready',     hex: '#e9e6df', metalness: 0.0,  roughness: 0.78, panelReady: true }
  };

  var PRIMARY_FEELS = {
    fabric:  { label: 'Fabric' },
    leather: { label: 'Leather' },
    wood:    { label: 'Wood Stain' },
    painted: { label: 'Painted' }
  };

  var FRAME_PRESETS = {
    wood:              { label: 'Wood',           kind: 'wood',  hex: null },
    'matte-black':     { label: 'Matte Black',    kind: 'metal', metalKey: 'matte-black' },
    'brushed-brass':   { label: 'Brushed Brass',  kind: 'metal', metalKey: 'brushed-brass' },
    'polished-chrome': { label: 'Polished Chrome',kind: 'metal', metalKey: 'polished-chrome' }
  };

  var WINDOW_FRAME_PRESETS = {
    'white':        { label: 'Classic White',      hex: '#ffffff', style: 'painted' },
    'matte-black':  { label: 'Matte Black Modern', hex: '#1e2024', style: 'painted' },
    'dark-bronze':  { label: 'Dark Bronze',        hex: '#3b302a', style: 'painted' },
    'natural-wood': { label: 'Natural Wood',       hex: '#b88b58', style: 'wood' }
  };

  // ---- Cached Procedural Texture Generators (LRU-capped to protect mobile GPU memory) ----
  var texCache = {};
  var texOrder = [];
  var TEX_CACHE_MAX = 48;

  function touchKey(key) {
    var i = texOrder.indexOf(key);
    if (i >= 0) texOrder.splice(i, 1);
    texOrder.push(key);
  }

  function cachePut(key, tex) {
    tex.userData = tex.userData || {};
    tex.userData.cached = true; // Room rebuild disposal skips cached textures; LRU owns their lifecycle
    texCache[key] = tex;
    touchKey(key);
    while (texOrder.length > TEX_CACHE_MAX) {
      var oldKey = texOrder.shift();
      var old = texCache[oldKey];
      delete texCache[oldKey];
      // Safe: three.js transparently re-uploads a disposed texture if a live material still references it
      if (old && old.dispose) old.dispose();
    }
    return tex;
  }

  function getCached(key, size, drawFn, repX, repY) {
    if (texCache[key]) { touchKey(key); return texCache[key]; }
    var cv = document.createElement('canvas');
    cv.width = size; cv.height = size;
    var ctx = cv.getContext('2d');
    drawFn(ctx, size, size);
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repX || 1, repY || 1);
    return cachePut(key, tex);
  }

  function getSwatchTexture(dataUrl, repX, repY) {
    if (!dataUrl) return null;
    var key = 'sw_' + dataUrl.length + '_' + dataUrl.slice(-24) + '_' + (repX || 1) + '_' + (repY || 1);
    if (texCache[key]) { touchKey(key); return texCache[key]; }
    var img = new Image();
    var tex = new THREE.Texture(img);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repX || 1, repY || 1);
    img.onload = function() { tex.needsUpdate = true; };
    img.src = dataUrl; // Works for legacy inline data: URLs AND /api/assets/<id> KV asset references
    return cachePut(key, tex);
  }

  function getWoodGrainTex() {
    return getCached('fin_wood', 256, function(ctx, W, H) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      for (var y = 0; y < H; y += 2) {
        var a = 0.05 + Math.sin(y * 0.13) * 0.03 + Math.cos(y * 0.04) * 0.02;
        ctx.fillStyle = (y % 4 === 0) ? ('rgba(55,32,14,' + a.toFixed(3) + ')') : ('rgba(215,180,140,' + (a * 0.5).toFixed(3) + ')');
        ctx.fillRect(0, y, W, 2);
      }
    }, 1, 1);
  }

  function getLeatherTex() {
    return getCached('fin_leather', 128, function(ctx, W, H) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      for (var i = 0; i < 650; i++) {
        ctx.fillStyle = (i % 2 === 0) ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.04)';
        ctx.beginPath();
        ctx.arc((i * 37) % W, (i * 71) % H, 1.5 + (i % 2), 0, Math.PI * 2);
        ctx.fill();
      }
    }, 3, 3);
  }

  function getFabricWeaveTex() {
    return getCached('fin_fabric', 128, function(ctx, W, H) {
      ctx.fillStyle = '#fafafa';
      ctx.fillRect(0, 0, W, H);
      for (var y = 0; y < H; y += 4) { ctx.fillStyle = 'rgba(0,0,0,0.045)'; ctx.fillRect(0, y, W, 1); }
      for (var x = 0; x < W; x += 4) { ctx.fillStyle = 'rgba(0,0,0,0.035)'; ctx.fillRect(x, 0, 1, H); }
    }, 3, 3);
  }

  function getCopperHammeredTex() {
    return getCached('fin_copper', 128, function(ctx, W, H) {
      ctx.fillStyle = '#c8713e';
      ctx.fillRect(0, 0, W, H);
      for (var y = 4; y < H; y += 10) {
        for (var x = 4; x < W; x += 10) {
          var ox = (y % 20 === 4) ? 0 : 5;
          var grd = ctx.createRadialGradient(x + ox - 1, y - 1, 1, x + ox, y, 5);
          grd.addColorStop(0, '#e39664');
          grd.addColorStop(1, '#934720');
          ctx.fillStyle = grd;
          ctx.beginPath(); ctx.arc(x + ox, y, 4.6, 0, Math.PI * 2); ctx.fill();
        }
      }
    }, 2, 2);
  }

  function getCountertopTex(type, tintHex) {
    var key = 'ct_' + type + '_' + (tintHex || 'def');
    return getCached(key, 256, function(ctx, W, H) {
      var base = tintHex || (COUNTERTOPS[type] && COUNTERTOPS[type].hex) || '#f8fafc';
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, W, H);
      if (type === 'white-quartz') {
        for (var i = 0; i < 320; i++) {
          ctx.fillStyle = (i % 3 === 0) ? 'rgba(148,163,184,0.20)' : 'rgba(203,213,225,0.28)';
          ctx.fillRect((i * 59) % W, (i * 83) % H, 2 + (i % 2), 2);
        }
      } else if (type === 'carrara-marble') {
        // Soft natural diagonal gray veining
        for (var v = 0; v < 9; v++) {
          ctx.strokeStyle = (v % 2 === 0) ? 'rgba(100,116,139,0.22)' : 'rgba(148,163,184,0.16)';
          ctx.lineWidth = (v % 3 === 0) ? 2.6 : 1.3;
          ctx.beginPath();
          var sy = (v * 34) % H;
          ctx.moveTo(0, sy);
          for (var sx = 16; sx <= W; sx += 16) {
            ctx.lineTo(sx, (sy + sx * 0.45 + Math.sin(sx * 0.05 + v * 1.9) * 14) % H);
          }
          ctx.stroke();
        }
      } else if (type === 'dark-granite') {
        var specs = ['rgba(226,232,240,0.24)', 'rgba(148,163,184,0.28)', 'rgba(15,23,42,0.55)', 'rgba(203,213,225,0.18)'];
        for (var g = 0; g < 900; g++) {
          ctx.fillStyle = specs[g % specs.length];
          ctx.fillRect((g * 47) % W, (g * 97) % H, 2 + (g % 3), 2 + (g % 2));
        }
      } else if (type === 'butcher-block') {
        var stripH = 16;
        var woodTones = ['#c69663', '#b3804e', '#cf9f6c', '#a37142', '#be8e5b'];
        for (var row = 0; row < H / stripH; row++) {
          var xCur = 0;
          var seed = row * 7;
          while (xCur < W) {
            var segW = 48 + ((seed * 31) % 64);
            ctx.fillStyle = woodTones[seed % woodTones.length];
            ctx.fillRect(xCur, row * stripH, segW, stripH - 1);
            ctx.fillStyle = 'rgba(65,38,16,0.25)';
            ctx.fillRect(xCur, row * stripH, 1, stripH);
            xCur += segW;
            seed++;
          }
          ctx.fillStyle = 'rgba(65,38,16,0.22)';
          ctx.fillRect(0, row * stripH + stripH - 1, W, 1);
        }
      } else if (type === 'soapstone') {
        for (var s = 0; s < 6; s++) {
          ctx.strokeStyle = 'rgba(226,232,240,0.16)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          var y0 = s * 44;
          ctx.moveTo(0, y0);
          ctx.bezierCurveTo(W * 0.35, y0 + 26, W * 0.65, y0 - 18, W, y0 + 22);
          ctx.stroke();
        }
      } else if (type === 'concrete') {
        for (var c = 0; c < 180; c++) {
          ctx.fillStyle = (c % 2 === 0) ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
          ctx.beginPath();
          ctx.arc((c * 61) % W, (c * 89) % H, 8 + (c % 14), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, 2, 1);
  }

  function getShowerTileTex(type, tintHex) {
    var key = 'shtile_' + type + '_' + (tintHex || 'def');
    return getCached(key, 256, function(ctx, W, H) {
      var base = tintHex || (SHOWER_TILES[type] && SHOWER_TILES[type].defaultHex) || '#f8fafc';
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, W, H);
      var grout = (type === 'slate') ? 'rgba(15,23,42,0.55)' : 'rgba(148,163,184,0.52)';
      ctx.strokeStyle = grout;
      if (type === 'subway') {
        var rH = 24, tW = 64;
        ctx.lineWidth = 2;
        for (var r = 0; r < H / rH; r++) {
          var y = r * rH;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
          var off = (r % 2 === 0) ? 0 : tW / 2;
          for (var x = off; x < W; x += tW) {
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + rH); ctx.stroke();
          }
        }
      } else if (type === 'marble-slab') {
        for (var v = 0; v < 10; v++) {
          ctx.strokeStyle = (v % 2 === 0) ? 'rgba(100,116,139,0.22)' : 'rgba(148,163,184,0.16)';
          ctx.lineWidth = (v % 3 === 0) ? 3.0 : 1.4;
          ctx.beginPath();
          var y0 = v * 28;
          ctx.moveTo(0, y0);
          ctx.bezierCurveTo(W * 0.3, y0 + 25, W * 0.7, y0 - 20, W, y0 + 35);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(148,163,184,0.28)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(1, 1, W - 2, H - 2);
      } else if (type === 'hex') {
        var rad = 16;
        var dx = rad * 1.5;
        var dy = rad * Math.sqrt(3);
        ctx.lineWidth = 1.6;
        for (var col = -1; col < W / dx + 2; col++) {
          for (var row = -1; row < H / dy + 2; row++) {
            var cx = col * dx;
            var cy = row * dy + (col % 2 !== 0 ? dy / 2 : 0);
            ctx.beginPath();
            for (var k = 0; k < 6; k++) {
              var a = (Math.PI / 3) * k;
              var px = cx + rad * Math.cos(a), py = cy + rad * Math.sin(a);
              if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
          }
        }
      } else if (type === 'vertical-stack') {
        var cW = 24, vH = 64;
        ctx.lineWidth = 2;
        for (var vx = 0; vx < W; vx += cW) {
          ctx.beginPath(); ctx.moveTo(vx, 0); ctx.lineTo(vx, H); ctx.stroke();
        }
        for (var vy = 0; vy < H; vy += vH) {
          ctx.beginPath(); ctx.moveTo(0, vy); ctx.lineTo(W, vy); ctx.stroke();
        }
      } else {
        // Slate large-format tiles with subtle natural variation
        var sw = 64, sh = 42;
        for (var sr = 0; sr < H / sh + 1; sr++) {
          for (var sc = 0; sc < W / sw + 1; sc++) {
            ctx.fillStyle = ((sr + sc) % 2 === 0) ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
            ctx.fillRect(sc * sw, sr * sh, sw, sh);
            ctx.strokeRect(sc * sw, sr * sh, sw, sh);
          }
        }
      }
    }, 2, 3);
  }

  // ---- Material Factories ----
  function makeMetalMat(metalKey, fallbackHex) {
    var p = METALS[metalKey];
    if (!p) {
      return new THREE.MeshStandardMaterial({ color: new THREE.Color(fallbackHex || '#cbd5e1'), metalness: 0.72, roughness: 0.30 });
    }
    return new THREE.MeshStandardMaterial({ color: new THREE.Color(p.hex), metalness: p.metalness, roughness: p.roughness });
  }

  function makeCabinetMat(hex, style) {
    var col = new THREE.Color(hex || '#f1f5f9');
    if (style === 'wood') {
      return new THREE.MeshLambertMaterial({ color: col, map: getWoodGrainTex() });
    }
    return new THREE.MeshStandardMaterial({ color: col, metalness: 0.02, roughness: 0.62 });
  }

  function makeCountertopMat(ctKey, tintHex, swatchDataUrl) {
    var spec = COUNTERTOPS[ctKey] || COUNTERTOPS['white-quartz'];
    if (swatchDataUrl) {
      return new THREE.MeshStandardMaterial({
        map: getSwatchTexture(swatchDataUrl, 2, 1),
        metalness: 0.05,
        roughness: spec.roughness
      });
    }
    return new THREE.MeshStandardMaterial({
      map: getCountertopTex(ctKey || 'white-quartz', tintHex || ''),
      metalness: 0.05,
      roughness: spec.roughness
    });
  }

  function makeSinkMat(sinkKey) {
    var spec = SINKS[sinkKey] || SINKS['white-porcelain'];
    if (spec.kind === 'copper') {
      return new THREE.MeshStandardMaterial({ map: getCopperHammeredTex(), metalness: 0.80, roughness: 0.32 });
    }
    if (spec.kind === 'metal') {
      return new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.hex), metalness: spec.metalness, roughness: spec.roughness });
    }
    if (spec.kind === 'satin') {
      return new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.hex), metalness: spec.metalness, roughness: spec.roughness });
    }
    return new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.hex), metalness: 0.08, roughness: 0.18 });
  }

  function makeShowerTileMat(tileKey, tintHex, swatchDataUrl) {
    if (swatchDataUrl) {
      return new THREE.MeshLambertMaterial({ map: getSwatchTexture(swatchDataUrl, 2, 3) });
    }
    return new THREE.MeshLambertMaterial({ map: getShowerTileTex(tileKey || 'subway', tintHex || '') });
  }

  function makeShowerGlassMat(glassKey) {
    var g = SHOWER_GLASS[glassKey] || SHOWER_GLASS.frameless;
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(g.color),
      transparent: true,
      opacity: g.opacity,
      roughness: glassKey === 'frosted' ? 0.72 : 0.10,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false
    });
  }

  function makePorcelainMats(porcKey, fallbackHex) {
    var p = PORCELAIN[porcKey];
    if (!p) {
      var m = new THREE.MeshStandardMaterial({ color: new THREE.Color(fallbackHex || '#f8fafc'), metalness: 0.08, roughness: 0.22 });
      return { outer: m, inner: new THREE.MeshStandardMaterial({ color: 0xe8eef5, metalness: 0.08, roughness: 0.20 }) };
    }
    var rough = porcKey === 'matte-black' ? 0.52 : (porcKey === 'cast-iron-slate' ? 0.45 : 0.18);
    return {
      outer: new THREE.MeshStandardMaterial({ color: new THREE.Color(p.hex), metalness: 0.08, roughness: rough }),
      inner: new THREE.MeshStandardMaterial({ color: new THREE.Color(p.innerHex), metalness: 0.08, roughness: 0.18 })
    };
  }

  function makeApplianceMat(appKey, panelHex) {
    var a = APPLIANCES[appKey] || APPLIANCES.stainless;
    if (a.panelReady) {
      return makeCabinetMat(panelHex || a.hex, 'painted');
    }
    return new THREE.MeshStandardMaterial({ color: new THREE.Color(a.hex), metalness: a.metalness, roughness: a.roughness });
  }

  function makePrimaryFeelMat(hex, feel) {
    var col = new THREE.Color(hex || '#d6cfc2');
    if (feel === 'wood') return new THREE.MeshLambertMaterial({ color: col, map: getWoodGrainTex() });
    if (feel === 'leather') return new THREE.MeshStandardMaterial({ color: col, map: getLeatherTex(), metalness: 0.05, roughness: 0.36 });
    if (feel === 'painted') return new THREE.MeshStandardMaterial({ color: col, metalness: 0.02, roughness: 0.55 });
    return new THREE.MeshLambertMaterial({ color: col, map: getFabricWeaveTex() });
  }

  function makeFrameFinishMat(frameKey, woodHex) {
    var f = FRAME_PRESETS[frameKey];
    if (f && f.kind === 'metal') return makeMetalMat(f.metalKey);
    return new THREE.MeshLambertMaterial({ color: new THREE.Color(woodHex || '#8c6239'), map: getWoodGrainTex() });
  }

  function makeTrimMat(hex, style, side) {
    var col = new THREE.Color(hex || '#ffffff');
    var opts = { color: col };
    if (style === 'wood') opts.map = getWoodGrainTex();
    if (side !== undefined) opts.side = side;
    return new THREE.MeshLambertMaterial(opts);
  }

  // ---- Per-Item Slot Mapping & Normalization ----
  var SLOT_MAP = {
    'vanity-single':     ['cabinet', 'countertop', 'sink', 'hardware'],
    'vanity-double':     ['cabinet', 'countertop', 'sink', 'hardware'],
    'kitchen-sink-base': ['cabinet', 'countertop', 'sink', 'hardware'],
    'base-cab-24':       ['cabinet', 'countertop', 'hardware'],
    'base-cab-30':       ['cabinet', 'countertop', 'hardware'],
    'base-cab-36':       ['cabinet', 'countertop', 'hardware'],
    'kitchen-base-run':  ['cabinet', 'countertop', 'hardware'],
    'kitchen-island':    ['cabinet', 'countertop', 'hardware'],
    'tall-pantry':       ['cabinet', 'hardware'],
    'upper-cabinet':     ['cabinet', 'hardware'],
    'kitchen-upper-cab': ['cabinet', 'hardware'],
    'linen-tower':       ['cabinet', 'hardware'],
    'hall-tree':         ['cabinet', 'hardware'],
    'credenza':          ['cabinet', 'hardware'],
    'walkin-shower':     ['showerTile', 'showerPan', 'showerGlass', 'hardware'],
    'alcove-tub':        ['porcelain', 'hardware'],
    'soaking-tub':       ['porcelain', 'hardware'],
    'toilet':            ['porcelain', 'hardware'],
    'vanity-mirror':     ['hardware'],
    'towel-bar':         ['hardware'],
    'floor-lamp':        ['hardware'],
    'table-lamp':        ['hardware'],
    'ceiling-fan':       ['hardware'],
    'refrigerator':      ['appliance', 'hardware'],
    'range-oven':        ['appliance', 'hardware']
  };

  function getSlotsForItem(item) {
    if (!item) return [];
    if (item.isRug) return [];
    var cid = String(item.catalogId || '');
    if (SLOT_MAP[cid]) return SLOT_MAP[cid].slice();
    return ['primaryFeel', 'frameFinish'];
  }

  function hasHardwareSlot(item) {
    return getSlotsForItem(item).indexOf('hardware') >= 0;
  }

  function defaultFinishesFor(catalogId, colors) {
    var cid = String(catalogId || '');
    var c = colors || {};
    var isKitchenSink = cid === 'kitchen-sink-base';
    return {
      cabinetColor: c.primary || '#f1f5f9',
      cabinetStyle: (cid === 'credenza') ? 'wood' : 'painted',
      countertop: 'white-quartz',
      countertopTint: '',
      countertopSwatch: '',
      sink: isKitchenSink ? 'brushed-stainless' : 'white-porcelain',
      hardware: (cid === 'vanity-mirror' || cid === 'ceiling-fan') ? 'matte-black' : (cid === 'floor-lamp' || cid === 'hall-tree' || cid === 'credenza') ? 'brushed-brass' : 'brushed-nickel',
      showerTile: 'subway',
      showerTileTint: '',
      showerTileSwatch: '',
      showerPan: '#f1f5f9',
      showerGlass: 'frameless',
      porcelain: 'white',
      appliance: 'stainless',
      primaryFeel: (cid.indexOf('sofa') >= 0 || cid.indexOf('chair') >= 0 || cid === 'loveseat' || cid === 'sectional-l' || cid === 'glider' || cid === 'ottoman' || cid === 'pouf' || cid === 'play-couch') ? 'fabric' : 'wood',
      frameFinish: 'wood'
    };
  }

  function normalizeItemFinishes(item) {
    var def = defaultFinishesFor(item && item.catalogId, item && item.colors);
    var src = (item && item.finishes && typeof item.finishes === 'object') ? item.finishes : {};
    var out = Object.assign({}, def, src);
    if (!METALS[out.hardware]) out.hardware = def.hardware;
    if (!COUNTERTOPS[out.countertop]) out.countertop = def.countertop;
    if (!SINKS[out.sink]) out.sink = def.sink;
    if (!SHOWER_TILES[out.showerTile]) out.showerTile = def.showerTile;
    if (!SHOWER_GLASS[out.showerGlass]) out.showerGlass = def.showerGlass;
    if (!PORCELAIN[out.porcelain]) out.porcelain = def.porcelain;
    if (!APPLIANCES[out.appliance]) out.appliance = def.appliance;
    if (!PRIMARY_FEELS[out.primaryFeel]) out.primaryFeel = def.primaryFeel;
    if (!FRAME_PRESETS[out.frameFinish]) out.frameFinish = def.frameFinish;
    if (src.cabinetColor) out.cabinetColor = src.cabinetColor;
    else if (item && item.colors && item.colors.primary) out.cabinetColor = item.colors.primary;
    return out;
  }

  function normalizeTrimFinishes(roomSpec) {
    var rs = roomSpec && typeof roomSpec === 'object' ? roomSpec : {};
    var tf = (rs.trimFinishes && typeof rs.trimFinishes === 'object') ? rs.trimFinishes : {};
    var baseTrim = /^#[0-9a-fA-F]{6}$/.test(String(tf.trimColor || '')) ? tf.trimColor :
      (/^#[0-9a-fA-F]{6}$/.test(String(rs.trimColor || '')) ? rs.trimColor : '#ffffff');
    return {
      trimColor: baseTrim,
      trimStyle: tf.trimStyle === 'wood' ? 'wood' : 'painted',
      doorColor: /^#[0-9a-fA-F]{6}$/.test(String(tf.doorColor || '')) ? tf.doorColor : '#f8fafc',
      doorStyle: tf.doorStyle === 'wood' ? 'wood' : 'painted',
      windowFrameColor: /^#[0-9a-fA-F]{6}$/.test(String(tf.windowFrameColor || '')) ? tf.windowFrameColor : baseTrim,
      windowFrameStyle: tf.windowFrameStyle === 'wood' ? 'wood' : 'painted',
      windowFramePreset: WINDOW_FRAME_PRESETS[tf.windowFramePreset] ? tf.windowFramePreset : 'custom'
    };
  }

  function friendlyHexName(hex) {
    var h = String(hex || '').toLowerCase();
    for (var i = 0; i < CABINET_PRESETS.length; i++) {
      if (CABINET_PRESETS[i].hex.toLowerCase() === h) return CABINET_PRESETS[i].label;
    }
    var wk = Object.keys(WINDOW_FRAME_PRESETS);
    for (var j = 0; j < wk.length; j++) {
      if (WINDOW_FRAME_PRESETS[wk[j]].hex.toLowerCase() === h) return WINDOW_FRAME_PRESETS[wk[j]].label;
    }
    return hex || '';
  }

  // ---- Render Engine Manifest Helpers (v25 Strict Geometry Lock Integration) ----
  function describeItemForRender(item) {
    if (!item) return '';
    var slots = getSlotsForItem(item);
    if (!item.finishes && !slots.length) return '';
    var f = normalizeItemFinishes(item);
    var parts = [];
    if (slots.indexOf('cabinet') >= 0) {
      var cName = friendlyHexName(f.cabinetColor);
      parts.push((cName ? cName + ' ' : '') + (f.cabinetStyle === 'wood' ? 'wood' : 'painted') + ' cabinetry');
    }
    if (slots.indexOf('countertop') >= 0) {
      parts.push((f.countertopSwatch ? 'custom uploaded swatch' : COUNTERTOPS[f.countertop].label) + ' countertop');
    }
    if (slots.indexOf('sink') >= 0) {
      parts.push(SINKS[f.sink].label + ' sink');
    }
    if (slots.indexOf('showerTile') >= 0) {
      parts.push((f.showerTileSwatch ? 'custom tile swatch' : SHOWER_TILES[f.showerTile].label) + ' shower surround');
    }
    if (slots.indexOf('showerGlass') >= 0) {
      parts.push(SHOWER_GLASS[f.showerGlass].label + ' enclosure');
    }
    if (slots.indexOf('porcelain') >= 0) {
      parts.push(PORCELAIN[f.porcelain].label);
    }
    if (slots.indexOf('appliance') >= 0) {
      parts.push(APPLIANCES[f.appliance].label + ' finish');
    }
    if (slots.indexOf('hardware') >= 0) {
      parts.push(METALS[f.hardware].label + ' hardware/fixtures');
    }
    if (slots.indexOf('primaryFeel') >= 0 && item.finishes) {
      parts.push(PRIMARY_FEELS[f.primaryFeel].label + ' (' + (item.colors && item.colors.primary || '') + ')');
      if (f.frameFinish && f.frameFinish !== 'wood') {
        parts.push(FRAME_PRESETS[f.frameFinish].label + ' frame/legs');
      }
    }
    return parts.join(', ');
  }

  function describeTrimForRender(roomSpec) {
    var tf = normalizeTrimFinishes(roomSpec);
    var trimLbl = (friendlyHexName(tf.trimColor) || tf.trimColor) + (tf.trimStyle === 'wood' ? ' stained wood' : ' painted') + ' baseboards & casing';
    var doorLbl = (friendlyHexName(tf.doorColor) || tf.doorColor) + (tf.doorStyle === 'wood' ? ' stained wood' : ' painted') + ' door slabs';
    var winLbl = (WINDOW_FRAME_PRESETS[tf.windowFramePreset] ? WINDOW_FRAME_PRESETS[tf.windowFramePreset].label : ((friendlyHexName(tf.windowFrameColor) || tf.windowFrameColor) + (tf.windowFrameStyle === 'wood' ? ' wood' : ''))) + ' window frames & mullions';
    return trimLbl + '; ' + doorLbl + '; ' + winLbl;
  }

  TV.Finishes = {
    METALS: METALS,
    CABINET_PRESETS: CABINET_PRESETS,
    COUNTERTOPS: COUNTERTOPS,
    SINKS: SINKS,
    SHOWER_TILES: SHOWER_TILES,
    SHOWER_GLASS: SHOWER_GLASS,
    PORCELAIN: PORCELAIN,
    APPLIANCES: APPLIANCES,
    PRIMARY_FEELS: PRIMARY_FEELS,
    FRAME_PRESETS: FRAME_PRESETS,
    WINDOW_FRAME_PRESETS: WINDOW_FRAME_PRESETS,
    makeMetalMat: makeMetalMat,
    makeCabinetMat: makeCabinetMat,
    makeCountertopMat: makeCountertopMat,
    makeSinkMat: makeSinkMat,
    makeShowerTileMat: makeShowerTileMat,
    makeShowerGlassMat: makeShowerGlassMat,
    makePorcelainMats: makePorcelainMats,
    makeApplianceMat: makeApplianceMat,
    makePrimaryFeelMat: makePrimaryFeelMat,
    makeFrameFinishMat: makeFrameFinishMat,
    makeTrimMat: makeTrimMat,
    getSlotsForItem: getSlotsForItem,
    hasHardwareSlot: hasHardwareSlot,
    normalizeItemFinishes: normalizeItemFinishes,
    normalizeTrimFinishes: normalizeTrimFinishes,
    describeItemForRender: describeItemForRender,
    describeTrimForRender: describeTrimForRender
  };
})();
