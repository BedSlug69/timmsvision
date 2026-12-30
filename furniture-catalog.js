(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.THREE) return;
  var THREE = TV.THREE;

  var CUSTOM_STORAGE_KEY = 'timms_vision_custom_items_v1';

  // ---- Shared Procedural Textures (Cached) ----
  var texCache = {};

  function getWoodTexture() {
    if (texCache.wood) return texCache.wood;
    var c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 256);
    for (var y = 0; y < 256; y += 2) {
      var a = 0.04 + Math.sin(y * 0.14) * 0.025 + Math.cos(y * 0.037) * 0.02;
      ctx.fillStyle = (y % 4 === 0) ? 'rgba(60,35,15,' + a.toFixed(3) + ')' : 'rgba(200,170,130,' + (a * 0.6).toFixed(3) + ')';
      ctx.fillRect(0, y, 256, 2);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    texCache.wood = tex;
    return tex;
  }

  function getFabricTexture() {
    if (texCache.fabric) return texCache.fabric;
    var c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#f8f8f8';
    ctx.fillRect(0, 0, 128, 128);
    for (var y = 0; y < 128; y += 4) {
      ctx.fillStyle = 'rgba(0,0,0,0.04)';
      ctx.fillRect(0, y, 128, 1);
    }
    for (var x = 0; x < 128; x += 4) {
      ctx.fillStyle = 'rgba(0,0,0,0.03)';
      ctx.fillRect(x, 0, 1, 128);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    texCache.fabric = tex;
    return tex;
  }

  function getRugTexture(pattern, primary, accent) {
    var key = 'rug_' + pattern + '_' + primary + '_' + accent;
    if (texCache[key]) return texCache[key];
    var c = document.createElement('canvas');
    c.width = 512; c.height = 384;
    var ctx = c.getContext('2d');
    ctx.fillStyle = primary || '#e9e2d4';
    ctx.fillRect(0, 0, 512, 384);

    if (pattern === 'geometric') {
      ctx.strokeStyle = accent || '#64748b';
      ctx.lineWidth = 6;
      var step = 64;
      for (var x = -64; x <= 576; x += step) {
        for (var y = -64; y <= 448; y += step) {
          ctx.beginPath();
          ctx.moveTo(x, y + step / 2);
          ctx.lineTo(x + step / 2, y);
          ctx.lineTo(x + step, y + step / 2);
          ctx.lineTo(x + step / 2, y + step);
          ctx.closePath();
          ctx.stroke();
        }
      }
      ctx.strokeRect(18, 18, 476, 348);
    } else if (pattern === 'striped') {
      ctx.fillStyle = accent || '#64748b';
      for (var sy = 28; sy < 384; sy += 64) {
        ctx.fillRect(0, sy, 512, 18);
      }
    } else if (pattern === 'border') {
      ctx.strokeStyle = accent || '#475569';
      ctx.lineWidth = 24;
      ctx.strokeRect(24, 24, 464, 336);
      ctx.lineWidth = 5;
      ctx.strokeRect(52, 52, 408, 280);
    } else if (pattern === 'jute') {
      for (var jy = 0; jy < 384; jy += 8) {
        ctx.fillStyle = (jy % 16 === 0) ? 'rgba(90,65,35,0.14)' : 'rgba(255,240,210,0.10)';
        ctx.fillRect(0, jy, 512, 4);
      }
      ctx.strokeStyle = accent || '#8c6d4a';
      ctx.lineWidth = 10;
      ctx.strokeRect(16, 16, 480, 352);
    } else {
      // solid subtle weave
      for (var wy = 0; wy < 384; wy += 6) {
        ctx.fillStyle = 'rgba(0,0,0,0.03)';
        ctx.fillRect(0, wy, 512, 2);
      }
    }

    var tex = new THREE.CanvasTexture(c);
    texCache[key] = tex;
    return tex;
  }

  var activeFin = null;
  var activeColors = null;

  function F() { return TV.Finishes || null; }

  function matCab(c) {
    var fin = F();
    if (fin && activeFin) return fin.makeCabinetMat(activeFin.cabinetColor || c.primary, activeFin.cabinetStyle);
    return makeMat(c.primary, 'wood');
  }
  function matCounter(c) {
    var fin = F();
    if (fin && activeFin) return fin.makeCountertopMat(activeFin.countertop, activeFin.countertopTint, activeFin.countertopSwatch);
    return makeMat(c.accent || '#f8fafc', 'gloss');
  }
  function matSink(c) {
    var fin = F();
    if (fin && activeFin) return fin.makeSinkMat(activeFin.sink);
    return makeMat('#e2e8f0', 'gloss');
  }
  function matHw(c, fallbackHex) {
    var fin = F();
    if (fin && activeFin) return fin.makeMetalMat(activeFin.hardware, fallbackHex || c.accent);
    return makeMat(fallbackHex || c.accent || '#cbd5e1', 'metal');
  }
  function matPorc(c) {
    var fin = F();
    if (fin && activeFin) return fin.makePorcelainMats(activeFin.porcelain, c.primary);
    return { outer: makeMat(c.primary, 'gloss'), inner: makeMat('#e2e8f0', 'gloss') };
  }
  function matApp(c) {
    var fin = F();
    if (fin && activeFin) return fin.makeApplianceMat(activeFin.appliance, c.primary);
    return makeMat(c.primary, 'metal');
  }

  function makeMat(hex, kind) {
    var fin = F();
    if (fin && activeFin && activeColors) {
      if (hex === activeColors.primary && activeFin._useGeneralFeel) {
        return fin.makePrimaryFeelMat(hex, activeFin.primaryFeel);
      }
      if (hex === activeColors.wood && activeFin._useGeneralFrame && kind === 'wood') {
        return fin.makeFrameFinishMat(activeFin.frameFinish, hex);
      }
    }
    var col = new THREE.Color(hex || '#d6cfc2');
    if (kind === 'wood') {
      return new THREE.MeshLambertMaterial({ color: col, map: getWoodTexture() });
    } else if (kind === 'fabric') {
      return new THREE.MeshLambertMaterial({ color: col, map: getFabricTexture() });
    } else if (kind === 'metal') {
      return new THREE.MeshStandardMaterial({ color: col, metalness: 0.65, roughness: 0.32 });
    } else if (kind === 'glass') {
      return new THREE.MeshLambertMaterial({ color: col, transparent: true, opacity: 0.38, side: THREE.DoubleSide });
    } else if (kind === 'gloss') {
      return new THREE.MeshStandardMaterial({ color: col, metalness: 0.08, roughness: 0.25 });
    } else if (kind === 'emissive') {
      return new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45, roughness: 0.6 });
    }
    return new THREE.MeshLambertMaterial({ color: col });
  }

  function box(g, w, h, d, x, y, z, mat, rx, ry, rz) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    g.add(m);
    return m;
  }

  function cyl(g, rTop, rBot, h, segs, x, y, z, mat, rx, ry, rz) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs || 16), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    g.add(m);
    return m;
  }

  function sph(g, r, x, y, z, mat, sx, sy, sz) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), mat);
    m.position.set(x, y, z);
    if (sx || sy || sz) m.scale.set(sx || 1, sy || 1, sz || 1);
    g.add(m);
    return m;
  }

  function disposeGroup(group) {
    if (!group) return;
    group.traverse(function(obj) {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        var mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(function(mat) {
          if (mat && mat.dispose) {
            // Only dispose non-cached textures (e.g., data URL photos)
            if (mat.map && mat.userData && mat.userData.disposeMap) mat.map.dispose();
            mat.dispose();
          }
        });
      }
    });
  }

  // ---- Shared Reusable Sub-Builders ----

  function addChair(g, x, z, rotY, seatW, seatD, seatH, backH, mWood, mSeat) {
    var cg = new THREE.Group();
    var legT = Math.max(0.85, seatW * 0.085);
    var lx = seatW / 2 - legT * 0.7;
    var lz = seatD / 2 - legT * 0.7;
    box(cg, legT, seatH, legT, -lx, seatH / 2, -lz, mWood);
    box(cg, legT, seatH, legT, lx, seatH / 2, -lz, mWood);
    box(cg, legT, seatH, legT, -lx, seatH / 2, lz, mWood);
    box(cg, legT, seatH, legT, lx, seatH / 2, lz, mWood);
    box(cg, seatW, 1.3, seatD, 0, seatH + 0.65, 0, mSeat);
    // Backrest posts + slats
    box(cg, legT, backH - seatH, legT, -lx, seatH + (backH - seatH) / 2, -lz, mWood);
    box(cg, legT, backH - seatH, legT, lx, seatH + (backH - seatH) / 2, -lz, mWood);
    box(cg, seatW, Math.max(2.6, (backH - seatH) * 0.28), legT * 0.9, 0, backH - Math.max(1.5, (backH - seatH) * 0.16), -lz, mWood);
    box(cg, seatW - legT * 2, 1.1, legT * 0.7, 0, seatH + (backH - seatH) * 0.45, -lz, mWood);
    cg.position.set(x, 0, z);
    cg.rotation.y = rotY;
    g.add(cg);
  }

  function addBookRow(g, xStart, xEnd, yFloor, zBack, depth, hMin, hMax) {
    var bookPalette = ['#c0392b', '#2980b9', '#27ae60', '#d4a017', '#8e44ad', '#e67e22', '#34495e', '#16a085'];
    var cx = xStart;
    var i = 0;
    while (cx + 1.4 < xEnd) {
      var bt = 1.0 + ((i * 37) % 10) * 0.09;
      var bh = hMin + ((i * 53) % 100) / 100 * (hMax - hMin);
      var bd = Math.min(depth - 1.0, 5.8 + ((i * 19) % 20) * 0.08);
      if (cx + bt > xEnd) break;
      box(g, bt, bh, bd, cx + bt / 2, yFloor + bh / 2, zBack + bd / 2, makeMat(bookPalette[i % bookPalette.length], 'matte'));
      cx += bt + 0.15;
      i++;
    }
  }

  function addShakerDoors(g, w, h, zFace, yBot, doors, mBody, mKnob) {
    var gap = 0.28;
    var dw = (w - gap * (doors + 1)) / doors;
    var rail = Math.min(2.2, dw * 0.18, h * 0.14);
    for (var i = 0; i < doors; i++) {
      var cx = -w / 2 + gap + dw / 2 + i * (dw + gap);
      // Outer stiles/rails
      box(g, dw, h, 0.72, cx, yBot + h / 2, zFace, mBody);
      // Inner recessed shading via thin offset frame
      box(g, dw - rail * 2, h - rail * 2, 0.22, cx, yBot + h / 2, zFace + 0.30, makeMat('#cbd5e1', 'matte'));
      box(g, dw - rail * 2 - 0.5, h - rail * 2 - 0.5, 0.28, cx, yBot + h / 2, zFace + 0.28, mBody);
      // Knob
      var kx = doors === 1 ? cx + dw / 2 - 1.8 : (i % 2 === 0 ? cx + dw / 2 - 1.7 : cx - dw / 2 + 1.7);
      cyl(g, 0.45, 0.3, 0.7, 10, kx, yBot + Math.min(h - 3.5, h * 0.78), zFace + 0.65, mKnob, Math.PI / 2, 0, 0);
    }
  }

  // ---- Parameterized Archetype Builders ----

  function buildShakerCabinet(w, d, h, c, opts) {
    var g = new THREE.Group();
    opts = opts || {};
    var mBody = matCab(c);
    var mTop = (opts.isUpper || opts.isTall) ? mBody : matCounter(c);
    var mKnob = matHw(c, '#b89b5e');

    if (opts.isUpper) {
      box(g, w, h, d, 0, h / 2, 0, mBody);
      var doors = w >= 28 ? 2 : 1;
      addShakerDoors(g, w - 0.4, h - 1.2, d / 2 + 0.32, 0.6, doors, mBody, mKnob);
      box(g, w + 1.0, 1.4, d + 0.8, 0, h - 0.7, 0.2, mTop);
      return g;
    }

    var kickH = opts.isTall ? 4.0 : 4.0;
    var topH = opts.isTall ? 2.2 : 1.5;
    var bodyH = h - kickH - topH;

    // Toe kick
    box(g, w - 0.4, kickH, d - 3.0, 0, kickH / 2, -1.5, mBody);
    // Main carcass
    box(g, w, bodyH, d - 0.6, 0, kickH + bodyH / 2, -0.3, mBody);
    // Countertop / Crown
    if (opts.isTall) {
      box(g, w + 1.6, topH, d + 1.0, 0, h - topH / 2, 0.3, mBody);
      var uH = bodyH * 0.56, lH = bodyH * 0.42;
      var tDoors = w >= 24 ? 2 : 1;
      addShakerDoors(g, w - 0.4, lH, d / 2 - 0.2, kickH + 0.4, tDoors, mBody, mKnob);
      addShakerDoors(g, w - 0.4, uH - 0.6, d / 2 - 0.2, kickH + lH + 0.8, tDoors, mBody, mKnob);
    } else {
      // Countertop overhang
      box(g, w + 1.0, topH, d + 1.2, 0, h - topH / 2, 0.4, mTop);
      var drwH = Math.min(6.2, bodyH * 0.22);
      var drH = bodyH - drwH - 1.2;
      var doorCount = w >= 26 ? 2 : 1;
      // Top drawer
      box(g, w - 0.8, drwH, 0.72, 0, kickH + drH + 0.8 + drwH / 2, d / 2 - 0.2, mBody);
      box(g, Math.min(5.0, w * 0.22), 0.45, 0.65, 0, kickH + drH + 0.8 + drwH / 2, d / 2 + 0.45, mKnob);
      addShakerDoors(g, w - 0.4, drH, d / 2 - 0.2, kickH + 0.4, doorCount, mBody, mKnob);
    }
    return g;
  }

  function buildCubby(w, d, h, c, cols, rows, binPalette) {
    var g = new THREE.Group();
    var mFrame = makeMat(c.primary, 'wood');
    var t = 0.85;
    // Outer shell
    box(g, w, t, d, 0, t / 2, 0, mFrame);
    box(g, w, t, d, 0, h - t / 2, 0, mFrame);
    box(g, t, h - t * 2, d, -w / 2 + t / 2, h / 2, 0, mFrame);
    box(g, t, h - t * 2, d, w / 2 - t / 2, h / 2, 0, mFrame);
    box(g, w - t * 2, h - t * 2, 0.35, 0, h / 2, -d / 2 + 0.18, mFrame);

    var innerW = w - t * 2;
    var innerH = h - t * 2;
    var cellW = (innerW - t * (cols - 1)) / cols;
    var cellH = (innerH - t * (rows - 1)) / rows;

    for (var cc = 1; cc < cols; cc++) {
      box(g, t, innerH, d - 0.35, -innerW / 2 + cc * cellW + (cc - 0.5) * t, h / 2, 0.15, mFrame);
    }
    for (var rr = 1; rr < rows; rr++) {
      box(g, innerW, t, d - 0.35, 0, t + rr * cellH + (rr - 0.5) * t, 0.15, mFrame);
    }
    // Fabric bins in alternating/configured slots
    var palette = binPalette || [c.accent, '#e2e8f0', '#94a3b8', '#f59e0b'];
    var bi = 0;
    for (var r = 0; r < rows; r++) {
      for (var k = 0; k < cols; k++) {
        if ((r + k) % 2 === 0 || (rows === 2 && cols === 3)) {
          var bx = -innerW / 2 + cellW / 2 + k * (cellW + t);
          var by = t + r * (cellH + t);
          var bh = cellH - 1.4;
          var bm = makeMat(palette[bi % palette.length], 'fabric');
          box(g, cellW - 1.0, bh, d - 1.5, bx, by + bh / 2, 0.25, bm);
          cyl(g, 0.75, 0.75, 0.3, 10, bx, by + bh * 0.55, d / 2 - 0.4, makeMat('#cbd5e1', 'metal'), Math.PI / 2, 0, 0);
          bi++;
        }
      }
    }
    return g;
  }

  function buildBookcase(w, d, h, c, shelves) {
    var g = new THREE.Group();
    var mWood = makeMat(c.primary, 'wood');
    var t = 0.9;
    box(g, w, t, d, 0, 2.2, 0, mWood);
    box(g, w, t + 0.5, d + 0.5, 0, h - (t + 0.5) / 2, 0.25, mWood);
    box(g, t, h - 2.0, d, -w / 2 + t / 2, h / 2, 0, mWood);
    box(g, t, h - 2.0, d, w / 2 - t / 2, h / 2, 0, mWood);
    box(g, w - t * 2, h - 2.8, 0.4, 0, h / 2 + 0.4, -d / 2 + 0.2, mWood);
    box(g, w - t * 2, 2.2, 0.8, 0, 1.1, d / 2 - 1.0, mWood);
    var usable = h - 4.0;
    var step = usable / shelves;
    for (var s = 0; s < shelves; s++) {
      var sy = 2.6 + s * step;
      if (s > 0) box(g, w - t * 2, 0.8, d - 0.6, 0, sy, 0.1, mWood);
      addBookRow(g, -w / 2 + t + 1.0, w / 2 - t - 1.0, sy + (s > 0 ? 0.4 : 0.0), -d / 2 + 0.8, d, Math.min(8, step * 0.65), Math.min(11, step * 0.82));
    }
    return g;
  }

  function buildSofa(w, d, h, c, seats, isSectional) {
    var g = new THREE.Group();
    var mFab = makeMat(c.primary, 'fabric');
    var mAcc = makeMat(c.accent, 'fabric');
    var mLeg = makeMat(c.wood, 'wood');
    var legH = 4.5, armW = 5.5, backT = 6.5, seatH = 17.5;
    var baseH = 7.5;

    function buildSection(sx, sd, cx, cz) {
      box(g, sx, baseH, sd, cx, legH + baseH / 2, cz, mFab);
      var lx = sx / 2 - 2.5, lz = sd / 2 - 2.5;
      cyl(g, 1.2, 0.8, legH, 8, cx - lx, legH / 2, cz - lz, mLeg);
      cyl(g, 1.2, 0.8, legH, 8, cx + lx, legH / 2, cz - lz, mLeg);
      cyl(g, 1.2, 0.8, legH, 8, cx - lx, legH / 2, cz + lz, mLeg);
      cyl(g, 1.2, 0.8, legH, 8, cx + lx, legH / 2, cz + lz, mLeg);
    }

    if (isSectional) {
      var mainD = Math.min(35, d * 0.56);
      var chaiseW = Math.min(32, w * 0.38);
      var mainZ = -d / 2 + mainD / 2;
      buildSection(w, mainD, 0, mainZ);
      // Chaise on right side
      var chD = d - mainD;
      buildSection(chaiseW, chD, w / 2 - chaiseW / 2, mainZ + mainD / 2 + chD / 2);
      // Arms & back
      box(g, w, h - legH - 4, backT, 0, legH + (h - legH - 4) / 2, -d / 2 + backT / 2, mFab);
      box(g, armW, 19, mainD, -w / 2 + armW / 2, legH + 9.5, mainZ, mFab);
      box(g, armW, 19, mainD, w / 2 - armW / 2, legH + 9.5, mainZ, mFab);
      // Seat cushions
      var sW = (w - armW * 2) / 3;
      for (var i = 0; i < 3; i++) {
        var cx = -w / 2 + armW + sW * (i + 0.5);
        var cD = (i === 2) ? (d - backT - 1.0) : (mainD - backT - 0.5);
        var cZ = -d / 2 + backT + cD / 2;
        box(g, sW - 0.6, seatH - legH - baseH, cD, cx, legH + baseH + (seatH - legH - baseH) / 2, cZ, mFab);
        box(g, sW - 0.8, h - seatH + 1.0, 6.2, cx, seatH + (h - seatH) / 2 - 0.3, -d / 2 + backT + 2.8, mFab, -0.14, 0, 0);
      }
      // Throw pillows
      box(g, 14, 13, 4.0, -w / 2 + armW + 6, seatH + 6.5, -d / 2 + backT + 7.5, mAcc, -0.25, 0.35, 0.12);
      box(g, 14, 13, 4.0, w / 2 - armW - 6, seatH + 6.5, -d / 2 + backT + 7.5, mAcc, -0.25, -0.35, -0.12);
      return g;
    }

    buildSection(w, d, 0, 0);
    box(g, w, h - legH - 4.5, backT, 0, legH + (h - legH - 4.5) / 2, -d / 2 + backT / 2, mFab);
    box(g, armW, 19.5, d - 0.4, -w / 2 + armW / 2, legH + 9.75, 0, mFab);
    box(g, armW, 19.5, d - 0.4, w / 2 - armW / 2, legH + 9.75, 0, mFab);
    var innerW = w - armW * 2;
    var cw = innerW / seats;
    var cushH = seatH - legH - baseH;
    var cushD = d - backT - 0.5;
    for (var s = 0; s < seats; s++) {
      var sx = -innerW / 2 + cw * (s + 0.5);
      box(g, cw - 0.6, cushH, cushD, sx, legH + baseH + cushH / 2, backT / 2 + 0.25, mFab);
      box(g, cw - 0.8, h - seatH + 0.8, 6.0, sx, seatH + (h - seatH) / 2 - 0.4, -d / 2 + backT + 2.8, mFab, -0.14, 0, 0);
    }
    if (seats >= 2) {
      box(g, 13, 12, 3.8, -innerW / 2 + 5.5, seatH + 6, -d / 2 + backT + 7.5, mAcc, -0.22, 0.38, 0.1);
      box(g, 13, 12, 3.8, innerW / 2 - 5.5, seatH + 6, -d / 2 + backT + 7.5, mAcc, -0.22, -0.38, -0.1);
    } else {
      box(g, 14, 9.5, 3.6, 0, seatH + 4.8, -d / 2 + backT + 7.0, mAcc, -0.22, 0, 0);
    }
    return g;
  }

  function buildPlant(w, d, h, c, style) {
    var g = new THREE.Group();
    var mPot = makeMat(c.accent, 'matte');
    var mSoil = makeMat('#3b2a1a', 'matte');
    var mStem = makeMat('#5b4631', 'wood');
    var mLeaf = makeMat(c.primary, 'matte');
    var mLeaf2 = makeMat('#2e6f40', 'matte');

    if (style === 'hanging') {
      // Hanging basket (local bottom at 0, hangs down from top h)
      cyl(g, 0.8, 0.8, 1.0, 10, 0, h - 0.5, 0, makeMat('#334155', 'metal'));
      var potY = h * 0.42;
      var potH = h * 0.24;
      cyl(g, w * 0.36, w * 0.24, potH, 16, 0, potY, 0, mPot);
      // 3 hanging ropes
      for (var ri = 0; ri < 3; ri++) {
        var ang = (ri / 3) * Math.PI * 2;
        var rope = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, h - potY, 6), mStem);
        rope.position.set(Math.cos(ang) * w * 0.16, potY + (h - potY) / 2, Math.sin(ang) * w * 0.16);
        rope.rotation.z = Math.cos(ang) * 0.25;
        rope.rotation.x = -Math.sin(ang) * 0.25;
        g.add(rope);
      }
      // Trailing vines & leaves
      for (var vi = 0; vi < 14; vi++) {
        var a = (vi / 14) * Math.PI * 2;
        var rad = w * (0.28 + (vi % 3) * 0.08);
        var ly = potY + potH * 0.4 - (vi % 4) * (h * 0.12);
        sph(g, 2.2, Math.cos(a) * rad, Math.max(2.0, ly), Math.sin(a) * rad, vi % 2 === 0 ? mLeaf : mLeaf2, 1.3, 0.5, 0.9);
      }
      return g;
    }

    var potH2 = Math.min(18, h * 0.32);
    var potR = Math.min(w, d) * 0.34;
    cyl(g, potR, potR * 0.78, potH2, 16, 0, potH2 / 2, 0, mPot);
    cyl(g, potR * 0.92, potR * 0.92, 0.5, 16, 0, potH2 - 0.15, 0, mSoil);

    if (style === 'snake') {
      for (var bi = 0; bi < 10; bi++) {
        var ba = (bi / 10) * Math.PI * 2;
        var br = potR * 0.35 * ((bi % 2 === 0) ? 0.6 : 1.0);
        var bh = (h - potH2) * (0.68 + ((bi * 17) % 30) / 100);
        box(g, 1.8, bh, 0.35, Math.cos(ba) * br, potH2 + bh / 2 - 0.5, Math.sin(ba) * br, bi % 2 === 0 ? mLeaf : mLeaf2, (Math.sin(ba) * 0.08), ba, (Math.cos(ba) * 0.08));
      }
    } else if (style === 'fiddle') {
      cyl(g, 0.55, 0.85, h * 0.58, 8, 0, potH2 + h * 0.27, 0, mStem);
      for (var fi = 0; fi < 16; fi++) {
        var fa = fi * 2.39996;
        var fy = potH2 + h * 0.30 + (fi / 16) * (h * 0.42);
        var fr = (w * 0.26) * (1.0 - Math.abs((fi / 15) - 0.5) * 0.9);
        sph(g, Math.max(2.2, w * 0.16), Math.cos(fa) * fr, Math.min(h - 2, fy), Math.sin(fa) * fr, fi % 2 === 0 ? mLeaf : mLeaf2, 1.35, 0.32, 0.9);
      }
    } else {
      // Monstera
      for (var mi = 0; mi < 11; mi++) {
        var ma = (mi / 11) * Math.PI * 2;
        var mr = w * (0.24 + (mi % 2) * 0.11);
        var mh = potH2 + (h - potH2) * (0.42 + ((mi * 29) % 50) / 100);
        cyl(g, 0.2, 0.28, mh - potH2, 6, Math.cos(ma) * mr * 0.45, potH2 + (mh - potH2) / 2, Math.sin(ma) * mr * 0.45, mStem, Math.sin(ma) * 0.38, 0, -Math.cos(ma) * 0.38);
        sph(g, Math.max(2.5, w * 0.18), Math.cos(ma) * mr, Math.min(h - 2, mh), Math.sin(ma) * mr, mi % 2 === 0 ? mLeaf : mLeaf2, 1.4, 0.22, 1.05);
      }
    }
    return g;
  }

  function buildRug(w, d, h, c, isRound) {
    var g = new THREE.Group();
    var mat;
    if (c && c.swatch && c.swatch.img && /^(data:image\/|\/api\/(?:assets|share\/[^/]+\/assets)\/)/.test(String(c.swatch.img))) {
      var rImg = new Image();
      var rTex = new THREE.Texture(rImg);
      if (c.swatch.fit === 'tile') {
        var sc = Math.max(6, Math.min(180, Number(c.swatch.scale) || 24));
        rTex.wrapS = rTex.wrapT = THREE.RepeatWrapping;
        rTex.repeat.set(Math.max(1, w / sc), Math.max(1, d / sc));
      } else {
        rTex.wrapS = rTex.wrapT = THREE.ClampToEdgeWrapping;
      }
      rImg.onload = function() { rTex.needsUpdate = true; };
      rImg.src = c.swatch.img;
      mat = new THREE.MeshLambertMaterial({ map: rTex, side: THREE.DoubleSide });
      mat.userData = { disposeMap: true };
    } else {
      var tex = getRugTexture(c.pattern || 'geometric', c.primary, c.accent);
      mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
    }
    if (isRound) {
      var m = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, d / 2, Math.max(0.28, h), 36), mat);
      m.position.y = Math.max(0.28, h) / 2;
      g.add(m);
    } else {
      box(g, w, Math.max(0.28, h), d, 0, Math.max(0.28, h) / 2, 0, mat);
    }
    return g;
  }

  // ---- Catalog Definition (~48 Items Across 4 Categories) ----
  var ITEMS = [
    // ===== KIDS & PLAY =====
    {
      id: 'art-easel', name: 'Kids Art Easel', cat: 'kids', w: 24, d: 20, h: 46,
      colors: { primary: '#d8b482', accent: '#334155', wood: '#b88c5a' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mW = makeMat(c.primary, 'wood');
        var mChalk = makeMat(c.accent, 'matte');
        var mWhite = makeMat('#f8fafc', 'gloss');
        // A-frame legs
        box(g, 1.3, h, 1.3, -w / 2 + 1.2, h / 2 - 0.5, d * 0.22, mW, -0.17);
        box(g, 1.3, h, 1.3, w / 2 - 1.2, h / 2 - 0.5, d * 0.22, mW, -0.17);
        box(g, 1.3, h, 1.3, -w / 2 + 1.2, h / 2 - 0.5, -d * 0.22, mW, 0.17);
        box(g, 1.3, h, 1.3, w / 2 - 1.2, h / 2 - 0.5, -d * 0.22, mW, 0.17);
        // Chalkboard front & whiteboard back
        var bw = w - 2.6, bh = h * 0.45, by = h * 0.62;
        box(g, bw, bh, 0.8, 0, by, d * 0.12, mChalk, -0.17);
        box(g, bw, bh, 0.8, 0, by, -d * 0.12, mWhite, 0.17);
        // Top paper roll + hanging sheet
        cyl(g, 1.9, 1.9, w - 3.5, 16, 0, h - 1.8, 0, mWhite, 0, 0, Math.PI / 2);
        box(g, w - 6.0, bh * 0.65, 0.12, 0, by + 2.0, d * 0.18, mWhite, -0.17);
        // Supply tray & colorful paint cups
        box(g, w - 1.5, 1.2, d * 0.55, 0, h * 0.36, 0, mW);
        var cupCols = ['#ef4444', '#3b82f6', '#eab308', '#22c55e'];
        for (var i = 0; i < 4; i++) {
          cyl(g, 1.0, 0.85, 2.4, 10, -w * 0.27 + i * (w * 0.18), h * 0.36 + 1.8, d * 0.16, makeMat(cupCols[i], 'gloss'));
        }
        return g;
      }
    },
    {
      id: 'play-kitchen', name: 'Kids Play Kitchen', cat: 'kids', w: 34, d: 14, h: 38,
      colors: { primary: '#f8fafc', accent: '#64748b', wood: '#c8a274' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mBody = makeMat(c.primary, 'matte');
        var mAcc = makeMat(c.accent, 'matte');
        var mWood = makeMat(c.wood, 'wood');
        var mGlass = makeMat('#334155', 'glass');
        var mMetal = makeMat('#cbd5e1', 'metal');
        var counterH = h * 0.54;
        // Base cabinet + countertop
        box(g, w, counterH - 1.0, d, 0, (counterH - 1.0) / 2, 0, mBody);
        box(g, w + 0.6, 1.2, d + 0.8, 0, counterH - 0.5, 0.2, mWood);
        // Oven door & window (left half)
        box(g, w * 0.43, counterH * 0.62, 0.6, -w * 0.25, counterH * 0.42, d / 2 + 0.2, mAcc);
        box(g, w * 0.28, counterH * 0.28, 0.35, -w * 0.25, counterH * 0.45, d / 2 + 0.4, mGlass);
        // Right cabinet door
        box(g, w * 0.43, counterH * 0.72, 0.6, w * 0.25, counterH * 0.42, d / 2 + 0.2, mBody);
        cyl(g, 0.45, 0.45, 0.7, 8, w * 0.08, counterH * 0.56, d / 2 + 0.55, mMetal, Math.PI / 2);
        // 4 stove knobs
        for (var k = 0; k < 4; k++) {
          cyl(g, 0.65, 0.65, 0.8, 10, -w * 0.40 + k * (w * 0.095), counterH - 2.3, d / 2 + 0.45, mMetal, Math.PI / 2);
        }
        // Two burners (left)
        cyl(g, 2.3, 2.3, 0.3, 16, -w * 0.32, counterH + 0.15, 0.5, mAcc);
        cyl(g, 2.0, 2.0, 0.3, 16, -w * 0.15, counterH + 0.15, -1.5, mAcc);
        // Sink & curved faucet (right)
        box(g, w * 0.30, 0.35, d * 0.56, w * 0.24, counterH + 0.12, 0, mMetal);
        cyl(g, 0.4, 0.4, 4.5, 8, w * 0.24, counterH + 2.3, -d * 0.30, mMetal);
        box(g, 0.8, 0.8, 3.0, w * 0.24, counterH + 4.4, -d * 0.19, mMetal);
        // Backboard + upper microwave + shelf
        box(g, w, h - counterH, 1.2, 0, counterH + (h - counterH) / 2, -d / 2 + 0.6, mBody);
        box(g, w * 0.48, h * 0.26, d * 0.55, -w * 0.24, h - h * 0.15, -d * 0.20, mAcc);
        box(g, w * 0.28, h * 0.14, 0.3, -w * 0.26, h - h * 0.15, d * 0.08, mGlass);
        box(g, w * 0.44, 1.0, d * 0.48, w * 0.26, h - h * 0.20, -d * 0.24, mWood);
        return g;
      }
    },
    {
      id: 'montessori-cubby', name: 'Montessori Toy Cubby', cat: 'kids', w: 44, d: 13, h: 32,
      colors: { primary: '#d9b98c', accent: '#60a5fa', wood: '#d9b98c' },
      build: function(w, d, h, c) {
        return buildCubby(w, d, h, c, 3, 2, [c.accent, '#f59e0b', '#34d399', '#f472b6', '#a78bfa', '#38bdf8']);
      }
    },
    {
      id: 'play-couch', name: 'Play Couch (Modular)', cat: 'kids', w: 66, d: 33, h: 22,
      colors: { primary: '#5b8ea8', accent: '#8cb4c7', wood: '#b89468' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mMain = makeMat(c.primary, 'fabric');
        var mAcc = makeMat(c.accent, 'fabric');
        var bH = h * 0.34, tH = h * 0.22;
        box(g, w, bH, d, 0, bH / 2, 0, mMain);
        box(g, w - 0.6, tH, d - 0.8, 0, bH + tH / 2, 0, mAcc);
        // Two triangular back wedges
        var triShape = new THREE.Shape();
        triShape.moveTo(0, 0);
        triShape.lineTo(d * 0.46, 0);
        triShape.lineTo(0, h - bH - tH + 1.5);
        triShape.closePath();
        var extrude = new THREE.ExtrudeGeometry(triShape, { depth: (w / 2) - 1.5, bevelEnabled: false });
        var w1 = new THREE.Mesh(extrude, mMain);
        w1.rotation.y = Math.PI / 2;
        w1.position.set(-w / 2 + 0.8, bH + tH, -d / 2 + 0.8);
        w1.rotation.z = 0;
        // Re-orient properly so triangle stands on back facing forward
        extrude.dispose();
        box(g, w / 2 - 1.4, h - bH - tH + 1, d * 0.34, -w / 4, bH + tH + (h - bH - tH) / 2, -d / 2 + d * 0.20, mMain, -0.35);
        box(g, w / 2 - 1.4, h - bH - tH + 1, d * 0.34, w / 4, bH + tH + (h - bH - tH) / 2, -d / 2 + d * 0.20, mMain, -0.35);
        return g;
      }
    },
    {
      id: 'craft-table-set', name: 'Kids Craft Table + 4 Chairs', cat: 'kids', w: 46, d: 38, h: 21,
      colors: { primary: '#f8fafc', accent: '#60a5fa', wood: '#c9a06c' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mTop = makeMat(c.primary, 'gloss');
        var mWood = makeMat(c.wood, 'wood');
        var mChair = makeMat(c.accent, 'matte');
        var tw = w * 0.72, td = d * 0.62;
        box(g, tw, 1.4, td, 0, h - 0.7, 0, mTop);
        var lx = tw / 2 - 2.2, lz = td / 2 - 2.2;
        cyl(g, 1.0, 0.75, h - 1.4, 8, -lx, (h - 1.4) / 2, -lz, mWood);
        cyl(g, 1.0, 0.75, h - 1.4, 8, lx, (h - 1.4) / 2, -lz, mWood);
        cyl(g, 1.0, 0.75, h - 1.4, 8, -lx, (h - 1.4) / 2, lz, mWood);
        cyl(g, 1.0, 0.75, h - 1.4, 8, lx, (h - 1.4) / 2, lz, mWood);
        // 4 small kid chairs
        addChair(g, -tw * 0.24, -td * 0.56, 0, 10, 10, 11, 21, mWood, mChair);
        addChair(g, tw * 0.24, -td * 0.56, 0, 10, 10, 11, 21, mWood, mChair);
        addChair(g, -tw * 0.24, td * 0.56, Math.PI, 10, 10, 11, 21, mWood, mChair);
        addChair(g, tw * 0.24, td * 0.56, Math.PI, 10, 10, 11, 21, mWood, mChair);
        return g;
      }
    },
    {
      id: 'reading-teepee', name: 'Reading Teepee Tent', cat: 'kids', w: 46, d: 46, h: 58,
      colors: { primary: '#f4efe4', accent: '#64748b', wood: '#c7a170' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mFab = makeMat(c.primary, 'fabric');
        var mAcc = makeMat(c.accent, 'fabric');
        var mWood = makeMat(c.wood, 'wood');
        var r = Math.min(w, d) * 0.46;
        // Quilted floor mat
        box(g, w * 0.9, 1.6, d * 0.9, 0, 0.8, 0, mAcc);
        // Tent pyramid (3-panel open look via 4-sided cone)
        var tent = new THREE.Mesh(new THREE.ConeGeometry(r, h * 0.82, 4), mFab);
        tent.rotation.y = Math.PI / 4;
        tent.position.y = h * 0.42;
        g.add(tent);
        // Darkened interior opening doorway
        var door = new THREE.Mesh(new THREE.ConeGeometry(r * 0.34, h * 0.44, 3), makeMat('#334155', 'matte'));
        door.position.set(0, h * 0.23, r * 0.48);
        door.rotation.x = -0.35;
        g.add(door);
        // 4 wood poles crossing at top
        for (var i = 0; i < 4; i++) {
          var ang = Math.PI / 4 + i * Math.PI / 2;
          var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.75, h * 1.04, 8), mWood);
          pole.position.set(Math.cos(ang) * r * 0.42, h * 0.50, Math.sin(ang) * r * 0.42);
          pole.rotation.z = Math.cos(ang) * 0.34;
          pole.rotation.x = -Math.sin(ang) * 0.34;
          g.add(pole);
        }
        // Floor pillow inside
        sph(g, 6.5, 0, 3.8, -4, mAcc, 1.25, 0.55, 1.0);
        return g;
      }
    },
    {
      id: 'kids-bookshelf', name: 'Forward-Facing Bookshelf', cat: 'kids', w: 30, d: 12, h: 32,
      colors: { primary: '#f8fafc', accent: '#cbd5e1', wood: '#c9a370' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mSide = makeMat(c.primary, 'matte');
        var mSling = makeMat(c.accent, 'fabric');
        box(g, 1.0, h, d, -w / 2 + 0.5, h / 2, 0, mSide);
        box(g, 1.0, h, d, w / 2 - 0.5, h / 2, 0, mSide);
        box(g, w - 2.0, h - 2.0, 0.5, 0, h / 2, -d / 2 + 0.25, mSide);
        var tiers = 4;
        var bookCols = ['#ef4444', '#3b82f6', '#eab308', '#22c55e', '#f97316', '#8b5cf6', '#ec4899', '#14b8a6'];
        for (var t = 0; t < tiers; t++) {
          var ty = 4.5 + t * ((h - 7.5) / (tiers - 1));
          box(g, w - 2.0, 4.2, 0.6, 0, ty, d * 0.22 - t * 0.35, mSling);
          cyl(g, 0.55, 0.55, w - 2.0, 8, 0, ty + 2.1, d * 0.22 - t * 0.35, makeMat(c.wood, 'wood'), 0, 0, Math.PI / 2);
          for (var b = 0; b < 4; b++) {
            var bx = -w * 0.34 + b * (w * 0.225);
            box(g, w * 0.19, 6.2, 0.45, bx, ty + 1.8, d * 0.12 - t * 0.35, makeMat(bookCols[(t * 4 + b) % bookCols.length], 'matte'), -0.18);
          }
        }
        return g;
      }
    },
    {
      id: 'lego-table', name: 'Train / LEGO Play Table', cat: 'kids', w: 48, d: 32, h: 18,
      colors: { primary: '#d2ad7c', accent: '#4ade80', wood: '#b88d59' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mW = makeMat(c.primary, 'wood');
        var mMat = makeMat(c.accent, 'matte');
        var mWater = makeMat('#60a5fa', 'matte');
        box(g, w, 1.5, d, 0, h - 2.4, 0, mW);
        // Play surface (grass + blue pond)
        box(g, w - 3.0, 0.35, d - 3.0, 0, h - 1.55, 0, mMat);
        box(g, w * 0.32, 0.4, d * 0.36, -w * 0.18, h - 1.52, -d * 0.08, mWater);
        // Lipped rim
        box(g, w, 2.2, 1.2, 0, h - 1.1, d / 2 - 0.6, mW);
        box(g, w, 2.2, 1.2, 0, h - 1.1, -d / 2 + 0.6, mW);
        box(g, 1.2, 2.2, d - 2.4, -w / 2 + 0.6, h - 1.1, 0, mW);
        box(g, 1.2, 2.2, d - 2.4, w / 2 - 0.6, h - 1.1, 0, mW);
        // Drawer front
        box(g, w * 0.56, 4.2, d - 3.0, 0, h - 5.2, 0.5, makeMat('#e2e8f0', 'matte'));
        // Legs
        var lx = w / 2 - 2.2, lz = d / 2 - 2.2;
        box(g, 2.0, h - 2.4, 2.0, -lx, (h - 2.4) / 2, -lz, mW);
        box(g, 2.0, h - 2.4, 2.0, lx, (h - 2.4) / 2, -lz, mW);
        box(g, 2.0, h - 2.4, 2.0, -lx, (h - 2.4) / 2, lz, mW);
        box(g, 2.0, h - 2.4, 2.0, lx, (h - 2.4) / 2, lz, mW);
        return g;
      }
    },
    {
      id: 'dollhouse', name: 'Wooden Dollhouse', cat: 'kids', w: 26, d: 14, h: 34,
      colors: { primary: '#fdf2f8', accent: '#f472b6', wood: '#d6b48c' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mBody = makeMat(c.primary, 'matte');
        var mRoof = makeMat(c.accent, 'matte');
        var mWood = makeMat(c.wood, 'wood');
        var wallH = h * 0.72;
        box(g, w, 0.9, d, 0, 0.45, 0, mWood);
        box(g, 0.9, wallH, d, -w / 2 + 0.45, wallH / 2, 0, mBody);
        box(g, 0.9, wallH, d, w / 2 - 0.45, wallH / 2, 0, mBody);
        box(g, w, wallH, 0.6, 0, wallH / 2, -d / 2 + 0.3, mBody);
        // Floors
        box(g, w - 1.4, 0.7, d - 0.6, 0, wallH * 0.36, 0, mWood);
        box(g, w - 1.4, 0.7, d - 0.6, 0, wallH * 0.70, 0, mWood);
        box(g, w - 1.4, 0.7, d - 0.6, 0, wallH, 0, mWood);
        box(g, 0.6, wallH * 0.70, d - 1.0, 0, wallH * 0.35, 0, mBody);
        // Pitched roof
        box(g, w * 0.58, 1.0, d + 1.4, -w * 0.23, wallH + h * 0.14, 0.3, mRoof, 0, 0, 0.58);
        box(g, w * 0.58, 1.0, d + 1.4, w * 0.23, wallH + h * 0.14, 0.3, mRoof, 0, 0, -0.58);
        // Mini furniture accents
        box(g, 5.5, 3.0, 6.5, -w * 0.25, wallH * 0.36 + 1.8, -1.0, makeMat('#93c5fd', 'fabric'));
        box(g, 6.0, 3.2, 4.0, w * 0.22, 2.5, -1.5, makeMat('#fca5a5', 'fabric'));
        return g;
      }
    },
    {
      id: 'toy-chest', name: 'Toy Chest / Bench', cat: 'kids', w: 34, d: 16, h: 20,
      colors: { primary: '#f8fafc', accent: '#94a3b8', wood: '#c8a274' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mBody = makeMat(c.primary, 'matte');
        var mCush = makeMat(c.accent, 'fabric');
        box(g, w, h - 3.0, d, 0, (h - 3.0) / 2, 0, mBody);
        box(g, w + 0.8, 1.0, d + 0.8, 0, h - 2.6, 0.2, makeMat(c.wood, 'wood'));
        box(g, w - 0.6, 2.2, d - 0.6, 0, h - 1.1, 0, mCush);
        // Front panels
        box(g, w * 0.40, h * 0.46, 0.4, -w * 0.24, h * 0.42, d / 2 + 0.12, makeMat('#e2e8f0', 'matte'));
        box(g, w * 0.40, h * 0.46, 0.4, w * 0.24, h * 0.42, d / 2 + 0.12, makeMat('#e2e8f0', 'matte'));
        return g;
      }
    },

    // ===== CABINETS, BUILT-INS & STORAGE =====
    {
      id: 'base-cab-24', name: 'Base Cabinet (24")', cat: 'storage', w: 24, d: 24, h: 36,
      colors: { primary: '#f1f5f9', accent: '#e2e8f0', wood: '#b89468' },
      build: function(w, d, h, c) { return buildShakerCabinet(w, d, h, c); }
    },
    {
      id: 'base-cab-30', name: 'Base Cabinet (30")', cat: 'storage', w: 30, d: 24, h: 36,
      colors: { primary: '#f1f5f9', accent: '#e2e8f0', wood: '#b89468' },
      build: function(w, d, h, c) { return buildShakerCabinet(w, d, h, c); }
    },
    {
      id: 'base-cab-36', name: 'Base Cabinet (36")', cat: 'storage', w: 36, d: 24, h: 36,
      colors: { primary: '#f1f5f9', accent: '#e2e8f0', wood: '#b89468' },
      build: function(w, d, h, c) { return buildShakerCabinet(w, d, h, c); }
    },
    {
      id: 'tall-pantry', name: 'Tall Pantry / Locker', cat: 'storage', w: 30, d: 22, h: 78,
      colors: { primary: '#f1f5f9', accent: '#cbd5e1', wood: '#a67c52' },
      build: function(w, d, h, c) { return buildShakerCabinet(w, d, h, c, { isTall: true }); }
    },
    {
      id: 'hall-tree', name: 'Mudroom Hall Tree', cat: 'storage', w: 40, d: 18, h: 72,
      colors: { primary: '#f1f5f9', accent: '#64748b', wood: '#b89468' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mBody = matCab(c);
        var mWood = makeMat(c.wood, 'wood');
        var mCush = makeMat(c.accent, 'fabric');
        var mBrass = matHw(c, '#b89b5e');
        // Bench base with cubbies
        box(g, w, 17, d, 0, 8.5, 0, mBody);
        box(g, w - 0.8, 1.5, d + 0.6, 0, 17.75, 0.2, mWood);
        box(g, w - 2.0, 2.0, d - 1.5, 0, 19.5, 0.2, mCush);
        // Back beadboard panel
        box(g, w, h - 18, 1.2, 0, 18 + (h - 18) / 2, -d / 2 + 0.6, mBody);
        // Top shelf + crown + side cheeks
        box(g, w, 1.6, 11, 0, h - 10, -d / 2 + 5.5, mBody);
        box(g, w + 1.2, 2.0, 11.8, 0, h - 1.0, -d / 2 + 5.9, mBody);
        box(g, 1.2, 10, 11, -w / 2 + 0.6, h - 6, -d / 2 + 5.5, mBody);
        box(g, 1.2, 10, 11, w / 2 - 0.6, h - 6, -d / 2 + 5.5, mBody);
        // Coat hooks
        for (var i = 0; i < 4; i++) {
          var hx = -w * 0.34 + i * (w * 0.227);
          cyl(g, 0.45, 0.35, 2.2, 8, hx, h * 0.66, -d / 2 + 1.9, mBrass, Math.PI / 2);
        }
        return g;
      }
    },
    {
      id: 'cube-6', name: '6-Cube Organizer', cat: 'storage', w: 36, d: 13, h: 24,
      colors: { primary: '#f8fafc', accent: '#64748b', wood: '#c8a274' },
      build: function(w, d, h, c) { return buildCubby(w, d, h, c, 3, 2, [c.accent, '#cbd5e1', '#94a3b8']); }
    },
    {
      id: 'cube-9', name: '9-Cube Organizer', cat: 'storage', w: 36, d: 13, h: 36,
      colors: { primary: '#f8fafc', accent: '#64748b', wood: '#c8a274' },
      build: function(w, d, h, c) { return buildCubby(w, d, h, c, 3, 3, [c.accent, '#cbd5e1', '#94a3b8']); }
    },
    {
      id: 'credenza', name: 'Low Credenza / Sideboard', cat: 'storage', w: 58, d: 17, h: 30,
      colors: { primary: '#b98d5c', accent: '#e2e8f0', wood: '#8f673c' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mWood = matCab(c);
        var mLeg = makeMat(c.wood, 'wood');
        var mBrass = matHw(c, '#c5a35a');
        var legH = 6.0;
        var lx = w / 2 - 3.5, lz = d / 2 - 2.5;
        cyl(g, 1.0, 0.65, legH, 8, -lx, legH / 2, -lz, mLeg);
        cyl(g, 1.0, 0.65, legH, 8, lx, legH / 2, -lz, mLeg);
        cyl(g, 1.0, 0.65, legH, 8, -lx, legH / 2, lz, mLeg);
        cyl(g, 1.0, 0.65, legH, 8, lx, legH / 2, lz, mLeg);
        box(g, w, h - legH, d, 0, legH + (h - legH) / 2, 0, mWood);
        addShakerDoors(g, w - 1.0, h - legH - 2.0, d / 2 + 0.15, legH + 1.0, 3, mWood, mBrass);
        return g;
      }
    },
    {
      id: 'floating-shelf', name: 'Floating Wall Shelf', cat: 'storage', w: 36, d: 10, h: 8,
      mount: 'wall', defaultY: 56,
      colors: { primary: '#b98d5c', accent: '#334155', wood: '#8f673c' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        box(g, w, 2.2, d, 0, 1.1, 0, makeMat(c.primary, 'wood'));
        addBookRow(g, -w / 2 + 2.5, -w * 0.05, 2.2, -d / 2 + 1.0, d - 1.0, 5.2, 6.2);
        cyl(g, 2.2, 1.7, 3.6, 12, w * 0.25, 4.0, 0, makeMat('#f1f5f9', 'matte'));
        sph(g, 2.4, w * 0.25, 6.5, 0, makeMat('#3f7d4c', 'matte'), 1.1, 0.85, 1.1);
        return g;
      }
    },
    {
      id: 'upper-cabinet', name: 'Upper Wall Cabinet', cat: 'storage', w: 30, d: 13, h: 30,
      mount: 'wall', defaultY: 54,
      colors: { primary: '#f1f5f9', accent: '#e2e8f0', wood: '#b89468' },
      build: function(w, d, h, c) { return buildShakerCabinet(w, d, h, c, { isUpper: true }); }
    },
    {
      id: 'bookcase-tall', name: 'Tall Bookcase', cat: 'storage', w: 32, d: 12, h: 72,
      colors: { primary: '#b89060', accent: '#cbd5e1', wood: '#8c663c' },
      build: function(w, d, h, c) { return buildBookcase(w, d, h, c, 5); }
    },
    {
      id: 'bookcase-low', name: 'Low Bookcase', cat: 'storage', w: 36, d: 12, h: 30,
      colors: { primary: '#f8fafc', accent: '#cbd5e1', wood: '#b89468' },
      build: function(w, d, h, c) { return buildBookcase(w, d, h, c, 2); }
    },

    // ===== SEATING & TABLES =====
    {
      id: 'sofa-3seat', name: '3-Seat Sofa', cat: 'seating', w: 80, d: 35, h: 33,
      colors: { primary: '#e2ddd3', accent: '#607d8b', wood: '#8c6239' },
      build: function(w, d, h, c) { return buildSofa(w, d, h, c, 3, false); }
    },
    {
      id: 'loveseat', name: 'Loveseat (60")', cat: 'seating', w: 60, d: 34, h: 33,
      colors: { primary: '#d5dce3', accent: '#475569', wood: '#8c6239' },
      build: function(w, d, h, c) { return buildSofa(w, d, h, c, 2, false); }
    },
    {
      id: 'sectional-l', name: 'Compact L-Sectional', cat: 'seating', w: 84, d: 62, h: 33,
      colors: { primary: '#d8d4cc', accent: '#6b8e78', wood: '#7a5430' },
      build: function(w, d, h, c) { return buildSofa(w, d, h, c, 3, true); }
    },
    {
      id: 'armchair', name: 'Accent Armchair', cat: 'seating', w: 32, d: 33, h: 33,
      colors: { primary: '#8c9ea8', accent: '#f4efe4', wood: '#8c6239' },
      build: function(w, d, h, c) { return buildSofa(w, d, h, c, 1, false); }
    },
    {
      id: 'swivel-glider', name: 'Swivel Glider / Rocker', cat: 'seating', w: 32, d: 34, h: 37,
      colors: { primary: '#ebe6dc', accent: '#64748b', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mFab = makeMat(c.primary, 'fabric');
        var mAcc = makeMat(c.accent, 'fabric');
        cyl(g, w * 0.34, w * 0.36, 3.0, 20, 0, 1.5, 0, makeMat(c.wood, 'wood'));
        cyl(g, w * 0.45, w * 0.42, 13.5, 22, 0, 9.7, 0, mFab);
        // Curved back + winged sides
        var back = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.46, w * 0.44, h - 10, 22, 1, true, Math.PI * 0.58, Math.PI * 0.84), makeMat(c.primary, 'fabric'));
        back.material.side = THREE.DoubleSide;
        back.position.set(0, 10 + (h - 10) / 2, 0);
        g.add(back);
        box(g, w - 7, h - 14, 6.2, 0, 14 + (h - 14) / 2, -d / 2 + 5.0, mFab, -0.14);
        box(g, 5.2, 14, d * 0.72, -w / 2 + 3.0, 17, 0.5, mFab);
        box(g, 5.2, 14, d * 0.72, w / 2 - 3.0, 17, 0.5, mFab);
        box(g, 13, 8.5, 3.5, 0, 20.5, -d / 2 + 9.0, mAcc, -0.2);
        return g;
      }
    },
    {
      id: 'storage-ottoman', name: 'Storage Ottoman', cat: 'seating', w: 30, d: 20, h: 17,
      colors: { primary: '#9ca3af', accent: '#cbd5e1', wood: '#7c5330' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mFab = makeMat(c.primary, 'fabric');
        var mLeg = makeMat(c.wood, 'wood');
        var lx = w / 2 - 2.2, lz = d / 2 - 2.2;
        box(g, 2, 2.5, 2, -lx, 1.25, -lz, mLeg);
        box(g, 2, 2.5, 2, lx, 1.25, -lz, mLeg);
        box(g, 2, 2.5, 2, -lx, 1.25, lz, mLeg);
        box(g, 2, 2.5, 2, lx, 1.25, lz, mLeg);
        box(g, w, h - 5.5, d, 0, 2.5 + (h - 5.5) / 2, 0, mFab);
        box(g, w + 0.6, 3.2, d + 0.6, 0, h - 1.6, 0, makeMat(c.accent, 'fabric'));
        return g;
      }
    },
    {
      id: 'pouf', name: 'Pouf / Beanbag', cat: 'seating', w: 22, d: 22, h: 15,
      colors: { primary: '#c8b8a6', accent: '#9a7b5b', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        sph(g, 1.0, 0, h / 2, 0, makeMat(c.primary, 'fabric'), w / 2, h / 2, d / 2);
        return g;
      }
    },
    {
      id: 'coffee-rect', name: 'Coffee Table (Rect)', cat: 'seating', w: 46, d: 24, h: 17,
      colors: { primary: '#b58a57', accent: '#334155', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mTop = makeMat(c.primary, 'wood');
        var mLeg = makeMat(c.accent, 'metal');
        box(g, w, 1.6, d, 0, h - 0.8, 0, mTop);
        box(g, w - 4, 1.0, d - 4, 0, 4.5, 0, mTop);
        var lx = w / 2 - 2.5, lz = d / 2 - 2.5;
        box(g, 1.6, h - 1.6, 1.6, -lx, (h - 1.6) / 2, -lz, mLeg);
        box(g, 1.6, h - 1.6, 1.6, lx, (h - 1.6) / 2, -lz, mLeg);
        box(g, 1.6, h - 1.6, 1.6, -lx, (h - 1.6) / 2, lz, mLeg);
        box(g, 1.6, h - 1.6, 1.6, lx, (h - 1.6) / 2, lz, mLeg);
        return g;
      }
    },
    {
      id: 'coffee-round', name: 'Coffee Table (Round)', cat: 'seating', w: 34, d: 34, h: 17,
      colors: { primary: '#c49a6c', accent: '#334155', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var r = Math.min(w, d) / 2;
        cyl(g, r, r, 1.5, 28, 0, h - 0.75, 0, makeMat(c.primary, 'wood'));
        var mLeg = makeMat(c.accent, 'metal');
        for (var i = 0; i < 4; i++) {
          var a = Math.PI / 4 + i * Math.PI / 2;
          cyl(g, 0.75, 0.65, h - 1.5, 8, Math.cos(a) * r * 0.62, (h - 1.5) / 2, Math.sin(a) * r * 0.62, mLeg);
        }
        return g;
      }
    },
    {
      id: 'side-table', name: 'End / Side Table', cat: 'seating', w: 20, d: 20, h: 23,
      colors: { primary: '#c49a6c', accent: '#f1f5f9', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        cyl(g, w / 2, w / 2, 1.3, 24, 0, h - 0.65, 0, makeMat(c.primary, 'wood'));
        var mLeg = makeMat(c.wood, 'wood');
        for (var i = 0; i < 3; i++) {
          var a = (i / 3) * Math.PI * 2;
          cyl(g, 0.75, 0.5, h - 1.3, 8, Math.cos(a) * w * 0.32, (h - 1.3) / 2, Math.sin(a) * d * 0.32, mLeg, -Math.sin(a) * 0.14, 0, Math.cos(a) * 0.14);
        }
        return g;
      }
    },
    {
      id: 'console-table', name: 'Console Table', cat: 'seating', w: 46, d: 14, h: 30,
      colors: { primary: '#b58a57', accent: '#334155', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mTop = makeMat(c.primary, 'wood');
        var mLeg = makeMat(c.accent, 'metal');
        box(g, w, 1.5, d, 0, h - 0.75, 0, mTop);
        box(g, w - 3, 1.0, d - 3, 0, 7.0, 0, mTop);
        var lx = w / 2 - 1.8, lz = d / 2 - 1.8;
        box(g, 1.2, h - 1.5, 1.2, -lx, (h - 1.5) / 2, -lz, mLeg);
        box(g, 1.2, h - 1.5, 1.2, lx, (h - 1.5) / 2, -lz, mLeg);
        box(g, 1.2, h - 1.5, 1.2, -lx, (h - 1.5) / 2, lz, mLeg);
        box(g, 1.2, h - 1.5, 1.2, lx, (h - 1.5) / 2, lz, mLeg);
        return g;
      }
    },
    {
      id: 'bistro-set', name: 'Bistro / Dining Set (4)', cat: 'seating', w: 54, d: 54, h: 30,
      colors: { primary: '#c49a6c', accent: '#f8fafc', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var r = Math.min(w, d) * 0.34;
        cyl(g, r, r, 1.5, 28, 0, h - 0.75, 0, makeMat(c.primary, 'wood'));
        cyl(g, 2.2, 2.8, h - 2.5, 14, 0, (h - 2.5) / 2 + 1.0, 0, makeMat(c.wood, 'wood'));
        cyl(g, r * 0.55, r * 0.58, 1.4, 18, 0, 0.7, 0, makeMat(c.wood, 'wood'));
        var mWood = makeMat(c.wood, 'wood');
        var mSeat = makeMat(c.accent, 'fabric');
        var dist = r + 5.0;
        addChair(g, 0, -dist, 0, 15, 15, 17, 32, mWood, mSeat);
        addChair(g, 0, dist, Math.PI, 15, 15, 17, 32, mWood, mSeat);
        addChair(g, -dist, 0, Math.PI / 2, 15, 15, 17, 32, mWood, mSeat);
        addChair(g, dist, 0, -Math.PI / 2, 15, 15, 17, 32, mWood, mSeat);
        return g;
      }
    },
    {
      id: 'writing-desk', name: 'Compact Desk + Chair', cat: 'seating', w: 44, d: 28, h: 30,
      colors: { primary: '#c8a06e', accent: '#475569', wood: '#9e7448' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mWood = makeMat(c.primary, 'wood');
        var mLeg = makeMat(c.wood, 'wood');
        var td = d * 0.78;
        var tz = -d / 2 + td / 2;
        box(g, w, 1.3, td, 0, h - 0.65, tz, mWood);
        box(g, w - 2.0, 4.2, td - 2.0, 0, h - 3.4, tz, makeMat('#f8fafc', 'matte'));
        var lx = w / 2 - 2.0, lz = td / 2 - 2.0;
        box(g, 1.6, h - 1.3, 1.6, -lx, (h - 1.3) / 2, tz - lz, mLeg);
        box(g, 1.6, h - 1.3, 1.6, lx, (h - 1.3) / 2, tz - lz, mLeg);
        box(g, 1.6, h - 1.3, 1.6, -lx, (h - 1.3) / 2, tz + lz, mLeg);
        box(g, 1.6, h - 1.3, 1.6, lx, (h - 1.3) / 2, tz + lz, mLeg);
        addChair(g, 0, d / 2 - 6.5, Math.PI, 16, 15, 17.5, 32, mLeg, makeMat(c.accent, 'fabric'));
        return g;
      }
    },

    // ===== RUGS, DECOR & SUNROOM ESSENTIALS =====
    {
      id: 'rug-5x7', name: "Area Rug 5'×7'", cat: 'decor', w: 84, d: 60, h: 0.35, isRug: true,
      colors: { primary: '#ebe3d5', accent: '#64748b', wood: '#8c6239', pattern: 'geometric' },
      build: function(w, d, h, c) { return buildRug(w, d, h, c, false); }
    },
    {
      id: 'rug-6x9', name: "Area Rug 6'×9'", cat: 'decor', w: 108, d: 72, h: 0.35, isRug: true,
      colors: { primary: '#ebe3d5', accent: '#5b7083', wood: '#8c6239', pattern: 'border' },
      build: function(w, d, h, c) { return buildRug(w, d, h, c, false); }
    },
    {
      id: 'rug-8x10', name: "Area Rug 8'×10'", cat: 'decor', w: 120, d: 96, h: 0.35, isRug: true,
      colors: { primary: '#e6ded0', accent: '#6d7f74', wood: '#8c6239', pattern: 'striped' },
      build: function(w, d, h, c) { return buildRug(w, d, h, c, false); }
    },
    {
      id: 'rug-round-6', name: "Round Rug 6'", cat: 'decor', w: 72, d: 72, h: 0.35, isRug: true, isRound: true,
      colors: { primary: '#d8c3a5', accent: '#8c6d4a', wood: '#8c6239', pattern: 'jute' },
      build: function(w, d, h, c) { return buildRug(w, d, h, c, true); }
    },
    {
      id: 'plant-fiddle', name: 'Fiddle Leaf Fig', cat: 'decor', w: 20, d: 20, h: 58,
      colors: { primary: '#3d7c47', accent: '#e7e2d7', wood: '#6d4c32' },
      build: function(w, d, h, c) { return buildPlant(w, d, h, c, 'fiddle'); }
    },
    {
      id: 'plant-monstera', name: 'Monstera Plant', cat: 'decor', w: 22, d: 22, h: 38,
      colors: { primary: '#2d7a47', accent: '#d6a47c', wood: '#6d4c32' },
      build: function(w, d, h, c) { return buildPlant(w, d, h, c, 'monstera'); }
    },
    {
      id: 'plant-snake', name: 'Snake Plant', cat: 'decor', w: 13, d: 13, h: 30,
      colors: { primary: '#3a7a4f', accent: '#f1f5f9', wood: '#6d4c32' },
      build: function(w, d, h, c) { return buildPlant(w, d, h, c, 'snake'); }
    },
    {
      id: 'plant-hanging', name: 'Hanging Basket Plant', cat: 'decor', w: 16, d: 16, h: 28,
      mount: 'ceiling',
      colors: { primary: '#3f8a4e', accent: '#d6cfc2', wood: '#a3805c' },
      build: function(w, d, h, c) { return buildPlant(w, d, h, c, 'hanging'); }
    },
    {
      id: 'floor-lamp', name: 'Floor Lamp', cat: 'decor', w: 16, d: 16, h: 62,
      colors: { primary: '#f6eedc', accent: '#c5a35a', wood: '#334155' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mMet = matHw(c, c.accent);
        cyl(g, w * 0.36, w * 0.40, 1.4, 20, 0, 0.7, 0, mMet);
        cyl(g, 0.55, 0.65, h - 13, 10, 0, (h - 13) / 2 + 1.4, 0, mMet);
        var shade = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.36, w * 0.48, 12.5, 20, 1, true), makeMat(c.primary, 'emissive'));
        shade.material.side = THREE.DoubleSide;
        shade.userData.isLampGlow = true;
        shade.position.y = h - 6.25;
        g.add(shade);
        return g;
      }
    },
    {
      id: 'table-lamp', name: 'Table Lamp', cat: 'decor', w: 12, d: 12, h: 24,
      colors: { primary: '#f6eedc', accent: '#64748b', wood: '#c5a35a' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        cyl(g, w * 0.24, w * 0.32, h * 0.46, 18, 0, h * 0.23, 0, makeMat(c.accent, 'gloss'));
        cyl(g, 0.7, 0.9, h * 0.14, 12, 0, h * 0.50, 0, matHw(c, c.wood));
        var shade = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.36, w * 0.48, h * 0.42, 20, 1, true), makeMat(c.primary, 'emissive'));
        shade.material.side = THREE.DoubleSide;
        shade.userData.isLampGlow = true;
        shade.position.y = h * 0.77;
        g.add(shade);
        return g;
      }
    },
    {
      id: 'woven-basket', name: 'Woven Toy Basket', cat: 'decor', w: 16, d: 16, h: 15,
      colors: { primary: '#d2b48c', accent: '#8c6a43', wood: '#8c6a43' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var r = Math.min(w, d) / 2;
        cyl(g, r, r * 0.80, h, 18, 0, h / 2, 0, makeMat(c.primary, 'wood'));
        cyl(g, r * 0.88, r * 0.88, 0.6, 16, 0, h - 1.2, 0, makeMat('#5a4228', 'matte'));
        // Rolled rim
        var rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.96, 0.75, 8, 22), makeMat(c.accent, 'fabric'));
        rim.rotation.x = Math.PI / 2;
        rim.position.y = h - 0.5;
        g.add(rim);
        return g;
      }
    },
    {
      id: 'wall-art', name: 'Wall Art Frame', cat: 'decor', w: 28, d: 1.5, h: 22,
      mount: 'wall', defaultY: 54,
      colors: { primary: '#b58d5c', accent: '#60a5fa', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        box(g, w, h, d, 0, h / 2, 0, makeMat(c.primary, 'wood'));
        box(g, w - 2.4, h - 2.4, 0.4, 0, h / 2, d / 2 - 0.1, makeMat('#f8fafc', 'matte'));
        box(g, w - 6.0, h - 6.0, 0.45, 0, h / 2, d / 2 - 0.02, makeMat(c.accent, 'matte'));
        sph(g, Math.min(w, h) * 0.16, -w * 0.08, h * 0.58, d / 2 + 0.1, makeMat('#fde68a', 'matte'), 1, 1, 0.15);
        return g;
      }
    },
    {
      id: 'pet-bed', name: 'Cozy Pet Bed', cat: 'decor', w: 32, d: 24, h: 8,
      colors: { primary: '#8b9ba8', accent: '#ebe6dc', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        box(g, w, h * 0.45, d, 0, h * 0.225, 0, makeMat(c.accent, 'fabric'));
        var mRim = makeMat(c.primary, 'fabric');
        box(g, w, h, 3.8, 0, h / 2, -d / 2 + 1.9, mRim);
        box(g, 3.8, h, d - 3.8, -w / 2 + 1.9, h / 2, 1.9, mRim);
        box(g, 3.8, h, d - 3.8, w / 2 - 1.9, h / 2, 1.9, mRim);
        return g;
      }
    },
    {
      id: 'ceiling-fan', name: 'Ceiling Fan / Light', cat: 'decor', w: 48, d: 48, h: 15,
      mount: 'ceiling',
      colors: { primary: '#c8a06c', accent: '#334155', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mMet = matHw(c, c.accent);
        var mBlade = makeMat(c.primary, 'wood');
        cyl(g, 3.2, 3.2, 1.5, 16, 0, h - 0.75, 0, mMet);
        cyl(g, 0.75, 0.75, h - 7, 10, 0, (h - 7) / 2 + 5.5, 0, mMet);
        cyl(g, 5.2, 5.2, 3.5, 18, 0, 5.0, 0, mMet);
        var globe = sph(g, 3.8, 0, 2.6, 0, makeMat('#fff7dc', 'emissive'), 1, 0.58, 1);
        globe.userData.isLampGlow = true;
        for (var i = 0; i < 5; i++) {
          var ang = (i / 5) * Math.PI * 2;
          var blade = new THREE.Group();
          box(blade, w * 0.43, 0.45, 5.2, w * 0.25, 0, 0, mBlade);
          blade.position.y = 5.0;
          blade.rotation.y = ang;
          g.add(blade);
        }
        return g;
      }
    },

    // ===== BATHROOM ARCHITECTURAL FIXTURES =====
    {
      id: 'alcove-tub', name: 'Alcove Bathtub', cat: 'bath', w: 60, d: 30, h: 20,
      colors: { primary: '#f8fafc', accent: '#cbd5e1', wood: '#94a3b8' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var pm = matPorc(c);
        var mTub = pm.outer;
        var mIn = pm.inner;
        var mMet = matHw(c, c.accent);
        var rim = 3.2;
        box(g, w, h, rim, 0, h / 2, d / 2 - rim / 2, mTub);
        box(g, w, h, rim, 0, h / 2, -d / 2 + rim / 2, mTub);
        box(g, rim + 1.5, h, d - rim * 2, -w / 2 + (rim + 1.5) / 2, h / 2, 0, mTub);
        box(g, rim + 1.5, h, d - rim * 2, w / 2 - (rim + 1.5) / 2, h / 2, 0, mTub);
        box(g, w - (rim + 1.5) * 2, 3.2, d - rim * 2, 0, 1.6, 0, mIn);
        box(g, 3.0, h - 4, d - rim * 2 - 1, w / 2 - rim - 3.0, (h - 2) / 2, 0, mIn, 0, 0, 0.24);
        cyl(g, 1.3, 1.3, 0.4, 14, -w / 2 + 9, 3.3, 0, mMet);
        box(g, 4.8, 1.2, 1.4, -w / 2 + 5.5, h + 3.5, 0, mMet);
        cyl(g, 2.0, 2.0, 0.7, 16, -w / 2 + 1.2, h + 12, 0, mMet, 0, 0, Math.PI / 2);
        return g;
      }
    },
    {
      id: 'soaking-tub', name: 'Freestanding Soaking Tub', cat: 'bath', w: 66, d: 32, h: 23,
      colors: { primary: '#f8fafc', accent: '#cbd5e1', wood: '#334155' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var pm = matPorc(c);
        var mTub = pm.outer;
        var mIn = pm.inner;
        var mMet = matHw(c, c.accent);
        var outer = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.84, h, 32), mTub);
        outer.scale.set(w / 2, 1, d / 2);
        outer.position.y = h / 2;
        g.add(outer);
        var inner = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.88, 1.2, 30), mIn);
        inner.scale.set(w / 2 - 2.6, 1, d / 2 - 2.6);
        inner.position.y = h - 0.5;
        g.add(inner);
        cyl(g, 1.2, 1.2, 0.4, 14, 0, h + 0.15, 0, mMet);
        cyl(g, 0.8, 1.1, h + 11, 12, 0, (h + 11) / 2, -d / 2 - 2.5, mMet);
        box(g, 1.2, 1.2, 7.5, 0, h + 10.5, -d / 2 + 1.0, mMet);
        return g;
      }
    },
    {
      id: 'walkin-shower', name: 'Walk-In Glass Shower', cat: 'bath', w: 48, d: 36, h: 82,
      colors: { primary: '#e2e8f0', accent: '#cbd5e1', wood: '#94a3b8' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var fin = F();
        var glassKey = (activeFin && activeFin.showerGlass) || 'frameless';
        var glassSpec = (fin && fin.SHOWER_GLASS[glassKey]) || { grid: false, frameMetal: null };
        var panHex = (activeFin && activeFin.showerPan) || c.primary;
        var mPan = makeMat(panHex, 'gloss');
        var mGlass = fin ? fin.makeShowerGlassMat(glassKey) : makeMat('#bae6fd', 'glass');
        var mMet = matHw(c, c.accent);
        var mFrame = (fin && glassSpec.frameMetal) ? fin.makeMetalMat(glassSpec.frameMetal) : mMet;
        var mTile = fin
          ? fin.makeShowerTileMat(activeFin.showerTile, activeFin.showerTileTint, activeFin.showerTileSwatch)
          : makeMat('#f8fafc', 'matte');

        // Shower pan + perimeter curb + center drain
        box(g, w, 3.0, d, 0, 1.5, 0, mPan);
        box(g, w, 4.5, 2.8, 0, 2.25, d / 2 - 1.4, mPan);
        cyl(g, 1.8, 1.8, 0.4, 16, 0, 3.1, 0, mMet);

        // Independent Shower Surround Tile Walls (back -Z and left -X alcove faces)
        var surH = h - 3.0;
        box(g, w - 0.6, surH, 0.55, 0, 3.0 + surH / 2, -d / 2 + 0.3, mTile);
        box(g, 0.55, surH, d - 0.8, -w / 2 + 0.3, 3.0 + surH / 2, 0, mTile);

        // Glass front panels + right return panel
        var glH = h - 5;
        var glBot = 4.5;
        var glMidY = glBot + glH / 2;
        var frontZ = d / 2 - 1.4;
        box(g, w * 0.48, glH, 0.45, -w * 0.25, glMidY, frontZ, mGlass);
        box(g, w * 0.47, glH, 0.45, w * 0.25, glMidY, frontZ, mGlass);
        box(g, 0.45, glH, d - 2.8, w / 2 - 0.5, glMidY, 0, mGlass);

        // Enclosure framing (header bar + optional Brass Trim perimeter or Matte Black Grid mullions)
        box(g, w, 1.1, 1.2, 0, h - 0.55, frontZ, mFrame);
        if (glassSpec.grid || glassSpec.frameMetal) {
          // Perimeter channels on front & right glass
          box(g, 1.1, glH, 1.0, -w / 2 + 0.55, glMidY, frontZ, mFrame);
          box(g, 1.1, glH, 1.0, 0, glMidY, frontZ, mFrame);
          box(g, 1.1, glH, 1.0, w / 2 - 0.55, glMidY, frontZ, mFrame);
          box(g, 1.0, 1.1, d - 2.4, w / 2 - 0.5, h - 0.55, 0, mFrame);
          box(g, 1.0, glH, 1.0, w / 2 - 0.5, glMidY, -d / 2 + 1.0, mFrame);
        }
        if (glassSpec.grid) {
          // Factory-style Matte Black Grid horizontal & vertical mullions
          for (var row = 1; row <= 3; row++) {
            var ry = glBot + (glH / 4) * row;
            box(g, w - 1.2, 0.85, 0.85, 0, ry, frontZ, mFrame);
            box(g, 0.85, 0.85, d - 2.8, w / 2 - 0.5, ry, 0, mFrame);
          }
          box(g, 0.85, glH, 0.85, -w * 0.25, glMidY, frontZ, mFrame);
          box(g, 0.85, glH, 0.85, w * 0.25, glMidY, frontZ, mFrame);
          box(g, 0.85, glH, 0.85, w / 2 - 0.5, glMidY, 0, mFrame);
        }

        // Door handle, rainfall showerhead & mixing valve
        cyl(g, 0.4, 0.4, 10, 10, w * 0.06, 40, d / 2 + 0.3, mMet);
        cyl(g, 0.5, 0.5, 11, 10, 0, h - 6, -d / 2 + 5.8, mMet, Math.PI / 2);
        cyl(g, 4.5, 4.5, 0.7, 20, 0, h - 7.5, -d / 2 + 10.8, mMet);
        cyl(g, 2.4, 2.4, 0.8, 16, 0, 44, -d / 2 + 0.9, mMet, Math.PI / 2);
        return g;
      }
    },
    {
      id: 'vanity-single', name: 'Single Vanity w/ Sink', cat: 'bath', w: 36, d: 21, h: 34,
      colors: { primary: '#f1f5f9', accent: '#cbd5e1', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mCab = matCab(c);
        var mTop = matCounter(c);
        var mBowl = matSink(c);
        var mMet = matHw(c, c.accent);
        box(g, w - 1, 3.5, d - 2.5, 0, 1.75, -0.75, makeMat('#334155', 'matte'));
        box(g, w - 0.5, h - 5.0, d - 1.0, 0, 3.5 + (h - 5.0) / 2, 0, mCab);
        box(g, w, 1.5, d, 0, h - 0.75, 0, mTop);
        box(g, w, 4.0, 0.8, 0, h + 2.0, -d / 2 + 0.4, mTop);
        var dw = (w - 3.5) / 2;
        box(g, dw, h - 10, 0.7, -dw / 2 - 0.6, 3.5 + (h - 6) / 2, d / 2 - 0.1, mCab);
        box(g, dw, h - 10, 0.7, dw / 2 + 0.6, 3.5 + (h - 6) / 2, d / 2 - 0.1, mCab);
        box(g, 0.5, 4.5, 1.0, -2.0, h - 10, d / 2 + 0.6, mMet);
        box(g, 0.5, 4.5, 1.0, 2.0, h - 10, d / 2 + 0.6, mMet);
        var sink = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.85, 0.8, 22), mBowl);
        sink.scale.set(Math.min(9.5, w * 0.28), 1, 6.2);
        sink.position.set(0, h + 0.1, 0.8);
        g.add(sink);
        cyl(g, 0.55, 0.65, 5.2, 10, 0, h + 2.6, -d / 2 + 3.2, mMet);
        box(g, 0.8, 0.8, 4.5, 0, h + 5.0, -d / 2 + 5.2, mMet);
        return g;
      }
    },
    {
      id: 'vanity-double', name: 'Double Vanity w/ Sinks', cat: 'bath', w: 60, d: 21, h: 34,
      colors: { primary: '#f1f5f9', accent: '#cbd5e1', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mCab = matCab(c);
        var mTop = matCounter(c);
        var mBowl = matSink(c);
        var mMet = matHw(c, c.accent);
        box(g, w - 1, 3.5, d - 2.5, 0, 1.75, -0.75, makeMat('#334155', 'matte'));
        box(g, w - 0.5, h - 5.0, d - 1.0, 0, 3.5 + (h - 5.0) / 2, 0, mCab);
        box(g, w, 1.5, d, 0, h - 0.75, 0, mTop);
        box(g, w, 4.0, 0.8, 0, h + 2.0, -d / 2 + 0.4, mTop);
        for (var dr = 0; dr < 3; dr++) {
          box(g, w * 0.22, 6.8, 0.7, 0, 8.2 + dr * 7.8, d / 2 - 0.1, mCab);
          box(g, 4.5, 0.5, 1.0, 0, 8.2 + dr * 7.8, d / 2 + 0.6, mMet);
        }
        [-w * 0.28, w * 0.28].forEach(function(sx) {
          var sink = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.85, 0.8, 22), mBowl);
          sink.scale.set(8.5, 1, 6.0);
          sink.position.set(sx, h + 0.1, 0.8);
          g.add(sink);
          cyl(g, 0.5, 0.6, 5.0, 10, sx, h + 2.5, -d / 2 + 3.2, mMet);
          box(g, 0.8, 0.8, 4.2, sx, h + 4.8, -d / 2 + 5.0, mMet);
          box(g, w * 0.28, h - 10, 0.7, sx, 3.5 + (h - 6) / 2, d / 2 - 0.1, mCab);
          box(g, 0.5, 4.5, 1.0, sx, h - 10, d / 2 + 0.6, mMet);
        });
        return g;
      }
    },
    {
      id: 'toilet', name: 'Toilet', cat: 'bath', w: 18, d: 28, h: 30,
      colors: { primary: '#f8fafc', accent: '#cbd5e1', wood: '#94a3b8' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mPorc = matPorc(c).outer;
        var mMet = matHw(c, c.accent);
        box(g, w * 0.88, h * 0.52, d * 0.30, 0, h * 0.72, -d / 2 + d * 0.16, mPorc);
        box(g, w * 0.94, 1.4, d * 0.33, 0, h - 0.7, -d / 2 + d * 0.16, mPorc);
        box(g, 2.2, 0.6, 0.8, -w * 0.48, h - 4.2, -d / 2 + d * 0.25, mMet);
        cyl(g, w * 0.30, w * 0.36, 13.5, 18, 0, 6.75, 2.0, mPorc);
        var bowl = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.72, 6.5, 22), mPorc);
        bowl.scale.set(w * 0.44, 1, d * 0.36);
        bowl.position.set(0, 14.2, 3.2);
        g.add(bowl);
        var lid = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.3, 22), mPorc);
        lid.scale.set(w * 0.43, 1, d * 0.35);
        lid.position.set(0, 17.8, 3.2);
        g.add(lid);
        return g;
      }
    },
    {
      id: 'vanity-mirror', name: 'Vanity Mirror / Med. Cab.', cat: 'bath', w: 30, d: 5, h: 32,
      mount: 'wall', defaultY: 42,
      colors: { primary: '#334155', accent: '#cbd5e1', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mFrame = matHw(c, c.primary);
        var mMirr = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, metalness: 0.82, roughness: 0.12 });
        box(g, w, h, Math.max(1.2, d - 0.4), 0, h / 2, 0, mFrame);
        box(g, w - 2.4, h - 2.4, 0.5, 0, h / 2, d / 2 - 0.1, mMirr);
        return g;
      }
    },
    {
      id: 'linen-tower', name: 'Linen Cabinet / Tower', cat: 'bath', w: 24, d: 18, h: 78,
      colors: { primary: '#f1f5f9', accent: '#cbd5e1', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mCab = matCab(c);
        var mMet = matHw(c, c.accent);
        var mTowel = makeMat('#e2e8f0', 'fabric');
        box(g, w, h, d - 1, 0, h / 2, -0.5, mCab);
        box(g, w - 2.4, h * 0.42, 0.8, 0, h * 0.23, d / 2 - 0.2, mCab);
        box(g, 0.5, 4.5, 1.0, w * 0.35, h * 0.36, d / 2 + 0.5, mMet);
        for (var s = 0; s < 3; s++) {
          var sy = h * 0.50 + s * (h * 0.16);
          box(g, w - 2.4, 1.0, d - 1.5, 0, sy, 0, mCab);
          box(g, w * 0.62, 4.2, d * 0.62, 0, sy + 2.6, 0.5, mTowel);
        }
        return g;
      }
    },
    {
      id: 'towel-bar', name: 'Heated Towel Bar', cat: 'bath', w: 24, d: 4, h: 32,
      mount: 'wall', defaultY: 44,
      colors: { primary: '#cbd5e1', accent: '#f8fafc', wood: '#64748b' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mMet = matHw(c, c.primary);
        cyl(g, 0.55, 0.55, h, 10, -w / 2 + 1.2, h / 2, d / 2 - 0.6, mMet);
        cyl(g, 0.55, 0.55, h, 10, w / 2 - 1.2, h / 2, d / 2 - 0.6, mMet);
        for (var r = 0; r < 6; r++) {
          var ry = 3 + r * ((h - 6) / 5);
          cyl(g, 0.42, 0.42, w - 2.4, 10, 0, ry, d / 2 - 0.6, mMet, 0, 0, Math.PI / 2);
        }
        [-w / 2 + 1.2, w / 2 - 1.2].forEach(function(rx) {
          [4, h - 4].forEach(function(ry2) {
            cyl(g, 0.5, 0.5, d, 8, rx, ry2, 0, mMet, Math.PI / 2);
          });
        });
        return g;
      }
    },

    // ===== KITCHEN ARCHITECTURAL FIXTURES =====
    {
      id: 'kitchen-base-run', name: 'Kitchen Base Counter Run', cat: 'kitchen', w: 72, d: 25, h: 36,
      colors: { primary: '#f1f5f9', accent: '#cbd5e1', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mCab = matCab(c);
        var mTop = matCounter(c);
        var mMet = matHw(c, c.accent);
        box(g, w - 1, 3.5, d - 3, 0, 1.75, -1, makeMat('#334155', 'matte'));
        box(g, w - 0.5, h - 5.0, d - 1.2, 0, 3.5 + (h - 5.0) / 2, -0.3, mCab);
        box(g, w, 1.6, d, 0, h - 0.8, 0, mTop);
        box(g, w, 4.0, 0.8, 0, h + 2.0, -d / 2 + 0.4, mTop);
        var cols = Math.max(2, Math.round(w / 24));
        var cw = (w - 2) / cols;
        for (var i = 0; i < cols; i++) {
          var cx = -w / 2 + 1 + cw * (i + 0.5);
          box(g, cw - 1.6, 5.5, 0.7, cx, h - 5.2, d / 2 - 0.3, mCab);
          box(g, 4.5, 0.5, 1.0, cx, h - 5.2, d / 2 + 0.4, mMet);
          box(g, cw - 1.6, h - 13.5, 0.7, cx, 3.5 + (h - 13.5) / 2 + 0.8, d / 2 - 0.3, mCab);
          box(g, 0.5, 4.8, 1.0, cx + cw * 0.34, h - 14, d / 2 + 0.4, mMet);
        }
        return g;
      }
    },
    {
      id: 'kitchen-island', name: 'Kitchen Island', cat: 'kitchen', w: 72, d: 36, h: 36,
      colors: { primary: '#334155', accent: '#cbd5e1', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mCab = matCab(c);
        var mTop = matCounter(c);
        var mMet = matHw(c, c.accent);
        var bodyD = Math.max(16, d - 10);
        box(g, w - 3, h - 1.6, bodyD, 0, (h - 1.6) / 2, -5, mCab);
        box(g, w, 1.8, d, 0, h - 0.9, 0, mTop);
        var cols = Math.max(2, Math.round(w / 24));
        var cw = (w - 4) / cols;
        for (var i = 0; i < cols; i++) {
          var cx = -w / 2 + 2 + cw * (i + 0.5);
          box(g, cw - 1.6, h - 8, 0.7, cx, (h - 2) / 2, -5 - bodyD / 2 - 0.2, mCab);
          box(g, 0.5, 5.0, 1.0, cx, h - 9, -5 - bodyD / 2 - 0.8, mMet);
        }
        return g;
      }
    },
    {
      id: 'refrigerator', name: 'Refrigerator', cat: 'kitchen', w: 36, d: 31, h: 70,
      colors: { primary: '#cbd5e1', accent: '#64748b', wood: '#334155' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mBody = makeMat('#475569', 'metal');
        var mDoor = matApp(c);
        var mHand = matHw(c, '#e2e8f0');
        box(g, w - 0.6, h - 0.5, d - 3.0, 0, (h - 0.5) / 2, -1.5, mBody);
        var fzH = h * 0.30;
        var upH = h - fzH - 1.5;
        box(g, w / 2 - 0.6, upH, 2.4, -w / 4, fzH + 1.0 + upH / 2, d / 2 - 1.2, mDoor);
        box(g, w / 2 - 0.6, upH, 2.4, w / 4, fzH + 1.0 + upH / 2, d / 2 - 1.2, mDoor);
        box(g, w - 0.6, fzH - 0.8, 2.4, 0, fzH / 2, d / 2 - 1.2, mDoor);
        cyl(g, 0.5, 0.5, upH * 0.55, 10, -2.2, fzH + upH * 0.48, d / 2 + 1.1, mHand);
        cyl(g, 0.5, 0.5, upH * 0.55, 10, 2.2, fzH + upH * 0.48, d / 2 + 1.1, mHand);
        cyl(g, 0.5, 0.5, w * 0.65, 10, 0, fzH - 3.0, d / 2 + 1.1, mHand, 0, 0, Math.PI / 2);
        box(g, 6.5, 10.5, 0.8, -w / 4, fzH + upH * 0.52, d / 2 - 0.1, makeMat('#1e293b', 'matte'));
        return g;
      }
    },
    {
      id: 'range-oven', name: 'Range / Oven', cat: 'kitchen', w: 30, d: 28, h: 36,
      colors: { primary: '#cbd5e1', accent: '#1e293b', wood: '#475569' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mSt = matApp(c);
        var mDark = makeMat(c.accent, 'matte');
        var mGlass = makeMat('#0f172a', 'gloss');
        var mHand = matHw(c, '#e2e8f0');
        box(g, w, h, d - 1.5, 0, h / 2, -0.5, mSt);
        box(g, w, 7.5, 3.5, 0, h + 3.75, -d / 2 + 1.75, mSt);
        box(g, w - 1.2, h * 0.56, 1.4, 0, h * 0.44, d / 2 - 0.4, mSt);
        box(g, w * 0.64, h * 0.30, 0.6, 0, h * 0.48, d / 2 + 0.1, mGlass);
        cyl(g, 0.5, 0.5, w * 0.78, 10, 0, h * 0.68, d / 2 + 1.4, mHand, 0, 0, Math.PI / 2);
        box(g, w - 1.2, 0.6, d - 4.0, 0, h + 0.3, 0.5, mDark);
        [[-w * 0.24, -d * 0.18], [w * 0.24, -d * 0.18], [-w * 0.24, d * 0.20], [w * 0.24, d * 0.20]].forEach(function(bp) {
          cyl(g, 3.4, 3.6, 0.7, 16, bp[0], h + 0.85, bp[1], makeMat('#334155', 'metal'));
        });
        return g;
      }
    },
    {
      id: 'kitchen-sink-base', name: 'Kitchen Sink Base', cat: 'kitchen', w: 36, d: 25, h: 36,
      colors: { primary: '#f1f5f9', accent: '#cbd5e1', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mCab = matCab(c);
        var mTop = matCounter(c);
        var mSink = matSink(c);
        var mMet = matHw(c, c.accent);
        box(g, w - 1, 3.5, d - 3, 0, 1.75, -1, makeMat('#334155', 'matte'));
        box(g, w - 0.5, h - 5.0, d - 1.2, 0, 3.5 + (h - 5.0) / 2, -0.3, mCab);
        box(g, w, 1.6, d, 0, h - 0.8, 0, mTop);
        box(g, w, 4.0, 0.8, 0, h + 2.0, -d / 2 + 0.4, mTop);
        box(g, Math.min(28, w - 6), 0.7, 16, 0, h + 0.2, 0.8, mSink);
        cyl(g, 0.5, 0.6, 10.5, 10, 0, h + 5.2, -d / 2 + 3.0, mMet);
        box(g, 0.9, 0.9, 6.2, 0, h + 10.2, -d / 2 + 5.8, mMet);
        cyl(g, 0.45, 0.55, 2.5, 10, 0, h + 9.0, -d / 2 + 8.6, mMet);
        var dw = (w - 3.2) / 2;
        box(g, dw, h - 10, 0.7, -dw / 2 - 0.5, 3.5 + (h - 6) / 2, d / 2 - 0.2, mCab);
        box(g, dw, h - 10, 0.7, dw / 2 + 0.5, 3.5 + (h - 6) / 2, d / 2 - 0.2, mCab);
        box(g, 0.5, 4.8, 1.0, -1.8, h - 12, d / 2 + 0.5, mMet);
        box(g, 0.5, 4.8, 1.0, 1.8, h - 12, d / 2 + 0.5, mMet);
        return g;
      }
    },
    {
      id: 'kitchen-upper-cab', name: 'Upper Wall Cabinets', cat: 'kitchen', w: 36, d: 13, h: 30,
      mount: 'wall', defaultY: 54,
      colors: { primary: '#f1f5f9', accent: '#cbd5e1', wood: '#8c6239' },
      build: function(w, d, h, c) {
        var g = new THREE.Group();
        var mCab = matCab(c);
        var mMet = matHw(c, c.accent);
        box(g, w, h, d - 0.8, 0, h / 2, -0.4, mCab);
        box(g, w + 1.0, 1.6, d + 0.6, 0, h + 0.6, 0.2, mCab);
        var dw = (w - 2.6) / 2;
        box(g, dw, h - 2.0, 0.7, -dw / 2 - 0.4, h / 2, d / 2 - 0.1, mCab);
        box(g, dw, h - 2.0, 0.7, dw / 2 + 0.4, h / 2, d / 2 - 0.1, mCab);
        box(g, 0.5, 4.5, 1.0, -1.8, 5.5, d / 2 + 0.5, mMet);
        box(g, 0.5, 4.5, 1.0, 1.8, 5.5, d / 2 + 0.5, mMet);
        return g;
      }
    }
  ];

  var itemMap = {};
  ITEMS.forEach(function(it) { itemMap[it.id] = it; });

  // ---- v35 Parametric 3D Furniture PBR Material & Procedural Silhouette Engine ----
  var PARAMETRIC_CATEGORIES = [
    { id: 'sofa',             label: 'Sofa' },
    { id: 'sectional_left',   label: 'L-Sectional (Left Chaise)' },
    { id: 'sectional_right',  label: 'L-Sectional (Right Chaise)' },
    { id: 'loveseat',         label: 'Loveseat' },
    { id: 'armchair',         label: 'Armchair' },
    { id: 'ottoman',          label: 'Ottoman' },
    { id: 'bed',              label: 'Bed' },
    { id: 'coffee_table',     label: 'Coffee Table' },
    { id: 'dining_table',     label: 'Dining Table' },
    { id: 'console_credenza', label: 'Console / Credenza' },
    { id: 'dresser',          label: 'Dresser' },
    { id: 'bookcase',         label: 'Bookcase' },
    { id: 'vanity',           label: 'Vanity' },
    { id: 'cabinet',          label: 'Cabinet' },
    { id: 'tub',              label: 'Bathtub' },
    { id: 'lamp_floor',       label: 'Floor Lamp' },
    { id: 'rug',              label: 'Area Rug' },
    { id: 'generic_box',      label: 'Architectural Block' }
  ];

  var PARAMETRIC_OPTIONS = {
    armStyle:  [['track', 'Track Arm'], ['rolled', 'Rolled Arm'], ['sloped', 'Sloped Arm'], ['armless', 'Armless']],
    backStyle: [['standard', 'Standard Back'], ['low', 'Low Profile'], ['high', 'High Back'], ['tufted', 'Tufted Back']],
    legStyle:  [['tapered_wood', 'Tapered Wood'], ['metal_slim', 'Slim Metal'], ['block_wood', 'Block Wood'], ['skirted', 'Skirted Base'], ['plinth', 'Plinth Base']],
    shape:     [['rectangular', 'Rectangular'], ['round', 'Round'], ['oval', 'Oval']],
    material:  [['boucle', 'Bouclé'], ['fabric', 'Woven Fabric'], ['linen', 'Linen'], ['velvet', 'Velvet'], ['leather', 'Leather'], ['wood', 'Wood'], ['metal', 'Metal'], ['marble', 'Marble'], ['glass', 'Glass']],
    seatCount: [[1, '1 Seat'], [2, '2 Seats'], [3, '3 Seats'], [4, '4 Seats']]
  };

  function getBoucleTexture() {
    if (texCache.boucle) return texCache.boucle;
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#f6f5f2'; ctx.fillRect(0, 0, 128, 128);
    for (var i = 0; i < 900; i++) {
      var x = (i * 47) % 128, y = (i * 83) % 128;
      ctx.fillStyle = (i % 3 === 0) ? 'rgba(0,0,0,0.08)' : (i % 3 === 1) ? 'rgba(255,255,255,0.45)' : 'rgba(90,75,60,0.06)';
      ctx.beginPath(); ctx.arc(x, y, 1.2 + (i % 2) * 0.7, 0, Math.PI * 2); ctx.fill();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(4, 4);
    texCache.boucle = tex;
    return tex;
  }

  function getLeatherTexture() {
    if (texCache.leather) return texCache.leather;
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#f4f2ef'; ctx.fillRect(0, 0, 128, 128);
    for (var i = 0; i < 450; i++) {
      ctx.fillStyle = (i % 2 === 0) ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.14)';
      ctx.fillRect((i * 29) % 128, (i * 61) % 128, 3, 2);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 3);
    texCache.leather = tex;
    return tex;
  }

  function getMarbleTexture() {
    if (texCache.pmarble) return texCache.pmarble;
    var c = document.createElement('canvas'); c.width = 256; c.height = 256;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(100,116,139,0.22)'; ctx.lineWidth = 2;
    for (var v = 0; v < 7; v++) {
      ctx.beginPath();
      ctx.moveTo(0, (v * 39) % 256);
      ctx.bezierCurveTo(85, ((v * 53) + 40) % 256, 170, ((v * 29) + 12) % 256, 256, ((v * 47) + 60) % 256);
      ctx.stroke();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    texCache.pmarble = tex;
    return tex;
  }

  function makeParametricMat(hex, matType, finOverrideFeel) {
    var mType = finOverrideFeel || matType || 'fabric';
    var col = new THREE.Color(hex || '#d6cfc2');
    if (mType === 'boucle')  return new THREE.MeshStandardMaterial({ color: col, map: getBoucleTexture(), roughness: 0.94, metalness: 0.0 });
    if (mType === 'linen')   return new THREE.MeshStandardMaterial({ color: col, map: getFabricTexture(), roughness: 0.89, metalness: 0.0 });
    if (mType === 'velvet')  return new THREE.MeshStandardMaterial({ color: col, roughness: 0.72, metalness: 0.05 });
    if (mType === 'fabric')  return new THREE.MeshStandardMaterial({ color: col, map: getFabricTexture(), roughness: 0.85, metalness: 0.0 });
    if (mType === 'leather') return new THREE.MeshStandardMaterial({ color: col, map: getLeatherTexture(), roughness: 0.38, metalness: 0.06 });
    if (mType === 'wood')    return new THREE.MeshStandardMaterial({ color: col, map: getWoodTexture(), roughness: 0.56, metalness: 0.04 });
    if (mType === 'metal')   return new THREE.MeshStandardMaterial({ color: col, roughness: 0.28, metalness: 0.78 });
    if (mType === 'marble')  return new THREE.MeshStandardMaterial({ color: col, map: getMarbleTexture(), roughness: 0.22, metalness: 0.05 });
    if (mType === 'glass')   return new THREE.MeshStandardMaterial({ color: col, transparent: true, opacity: 0.34, roughness: 0.12, metalness: 0.15, side: THREE.DoubleSide });
    if (mType === 'painted') return new THREE.MeshStandardMaterial({ color: col, roughness: 0.48, metalness: 0.02 });
    return new THREE.MeshStandardMaterial({ color: col, map: getFabricTexture(), roughness: 0.82, metalness: 0.0 });
  }

  function normalizeAnalysis(raw, dims, fallbackName) {
    var r = raw && typeof raw === 'object' ? raw : {};
    var st = r.style && typeof r.style === 'object' ? r.style : {};
    var cl = r.colors && typeof r.colors === 'object' ? r.colors : {};
    var okCat = PARAMETRIC_CATEGORIES.some(function(c) { return c.id === r.category; }) ? r.category : 'sofa';
    var w = Number(dims && dims.w) || 72;
    var defaultSeats = okCat === 'loveseat' ? 2 : okCat === 'armchair' ? 1 : (w >= 96 ? 4 : w >= 70 ? 3 : 2);
    var seatCount = [1, 2, 3, 4].indexOf(Number(st.seatCount)) >= 0 ? Number(st.seatCount) : defaultSeats;
    var armStyle = ['track', 'rolled', 'sloped', 'armless'].indexOf(st.armStyle) >= 0 ? st.armStyle : 'track';
    var backStyle = ['low', 'standard', 'high', 'tufted'].indexOf(st.backStyle) >= 0 ? st.backStyle : 'standard';
    var legStyle = ['tapered_wood', 'metal_slim', 'block_wood', 'skirted', 'plinth'].indexOf(st.legStyle) >= 0 ? st.legStyle : 'tapered_wood';
    var shape = ['rectangular', 'round', 'oval'].indexOf(st.shape) >= 0 ? st.shape : 'rectangular';
    var chaiseSide = okCat === 'sectional_left' ? 'left' : okCat === 'sectional_right' ? 'right'
      : (['none', 'left', 'right'].indexOf(st.chaiseSide) >= 0 ? st.chaiseSide : 'none');
    var hexOk = function(v, fb) { return /^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : fb; };
    var mat = ['fabric', 'boucle', 'linen', 'velvet', 'leather', 'wood', 'metal', 'marble', 'glass'].indexOf(r.material) >= 0 ? r.material : 'fabric';
    var catLabel = (PARAMETRIC_CATEGORIES.filter(function(c) { return c.id === okCat; })[0] || { label: 'Furniture' }).label;
    return {
      category: okCat,
      style: { seatCount: seatCount, armStyle: armStyle, backStyle: backStyle, legStyle: legStyle, shape: shape, chaiseSide: chaiseSide },
      colors: {
        primaryHex: hexOk(cl.primaryHex, '#d6cfc2'),
        secondaryHex: hexOk(cl.secondaryHex, '#c2b9aa'),
        legHex: hexOk(cl.legHex, '#6b4428'),
        accentHex: hexOk(cl.accentHex, '#8c7a66')
      },
      material: mat,
      shortDescription: String(r.shortDescription || '').trim() || (mat.charAt(0).toUpperCase() + mat.slice(1) + ' ' + catLabel.toLowerCase()),
      suggestedName: String(r.suggestedName || fallbackName || catLabel).trim()
    };
  }

  function inferLocalAnalysis(name, dims, sampleHex) {
    var lower = String(name || '').toLowerCase();
    var w = Number(dims && dims.w) || 60, d = Number(dims && dims.d) || 32, h = Number(dims && dims.h) || 32;
    var cat = 'sofa';
    var mat = 'fabric';
    var legStyle = 'tapered_wood';
    var armStyle = 'track';
    var shape = /round|circle/.test(lower) ? 'round' : /oval/.test(lower) ? 'oval' : 'rectangular';

    if (/sectional|chaise/.test(lower)) cat = /left/.test(lower) ? 'sectional_left' : 'sectional_right';
    else if (/loveseat/.test(lower)) cat = 'loveseat';
    else if (/sofa|couch|settee|futon/.test(lower)) cat = (w < 66 ? 'loveseat' : 'sofa');
    else if (/armchair|chair|recliner|glider|accent/.test(lower)) cat = 'armchair';
    else if (/ottoman|pouf|footstool/.test(lower)) cat = 'ottoman';
    else if (/bed|mattress/.test(lower)) cat = 'bed';
    else if (/coffee\s*table/.test(lower)) { cat = 'coffee_table'; mat = 'wood'; }
    else if (/dining|table|desk/.test(lower)) { cat = 'dining_table'; mat = 'wood'; }
    else if (/credenza|console|sideboard|media|tv\s*stand/.test(lower)) { cat = 'console_credenza'; mat = 'wood'; legStyle = 'tapered_wood'; }
    else if (/dresser|chest/.test(lower)) { cat = 'dresser'; mat = 'wood'; legStyle = 'plinth'; }
    else if (/bookcase|bookshelf|shelf/.test(lower)) { cat = 'bookcase'; mat = 'wood'; legStyle = 'plinth'; }
    else if (/vanity/.test(lower)) { cat = 'vanity'; mat = 'wood'; legStyle = 'plinth'; }
    else if (/cabinet|pantry|wardrobe|armoire/.test(lower)) { cat = 'cabinet'; mat = 'wood'; legStyle = 'plinth'; }
    else if (/tub|bathtub/.test(lower)) { cat = 'tub'; mat = 'marble'; legStyle = 'plinth'; }
    else if (/lamp/.test(lower)) { cat = 'lamp_floor'; mat = 'metal'; legStyle = 'metal_slim'; }
    else if (/rug|carpet/.test(lower)) { cat = 'rug'; mat = 'fabric'; }
    else if (w >= 64 && d >= 30 && h >= 26 && h <= 42) cat = 'sofa';
    else if (h <= 22 && w >= 30 && d >= 20) { cat = 'coffee_table'; mat = 'wood'; }
    else if (h >= 48) { cat = 'cabinet'; mat = 'wood'; legStyle = 'plinth'; }
    else if (w <= 42 && d >= 26 && h >= 26) cat = 'armchair';

    if (/boucl/.test(lower)) mat = 'boucle';
    else if (/linen/.test(lower)) mat = 'linen';
    else if (/velvet/.test(lower)) mat = 'velvet';
    else if (/leather|cognac|saddle/.test(lower)) mat = 'leather';
    else if (/oak|walnut|wood|teak|mahogany/.test(lower)) mat = 'wood';
    else if (/marble|stone|quartz/.test(lower)) mat = 'marble';
    else if (/glass/.test(lower)) mat = 'glass';
    if (/rolled/.test(lower)) armStyle = 'rolled';
    else if (/sloped/.test(lower)) armStyle = 'sloped';
    else if (/armless/.test(lower)) armStyle = 'armless';
    if (/skirt/.test(lower)) legStyle = 'skirted';
    else if (/metal|brass|chrome|iron/.test(lower)) legStyle = 'metal_slim';

    var prim = /^#[0-9a-fA-F]{6}$/.test(String(sampleHex || '')) ? sampleHex : (mat === 'wood' ? '#9e7448' : mat === 'leather' ? '#8c532c' : '#d6cfc2');
    var seats = cat === 'loveseat' ? 2 : cat === 'armchair' ? 1 : (w >= 96 ? 4 : w >= 68 ? 3 : 2);
    var catLbl = (PARAMETRIC_CATEGORIES.filter(function(c) { return c.id === cat; })[0] || { label: 'Furniture' }).label;
    return normalizeAnalysis({
      category: cat,
      style: { seatCount: seats, armStyle: armStyle, backStyle: /tuft/.test(lower) ? 'tufted' : 'standard', legStyle: legStyle, shape: shape, chaiseSide: cat === 'sectional_left' ? 'left' : cat === 'sectional_right' ? 'right' : 'none' },
      colors: { primaryHex: prim, secondaryHex: prim, legHex: legStyle === 'metal_slim' ? '#27272a' : '#6b4428', accentHex: '#a39585' },
      material: mat,
      shortDescription: (mat.charAt(0).toUpperCase() + mat.slice(1)) + ' ' + (cat === 'sofa' || cat.indexOf('sectional') === 0 ? (seats + '-seat ' + armStyle + '-arm ') : '') + catLbl.toLowerCase(),
      suggestedName: name || catLbl
    }, dims, name);
  }

  function addLegsOrBase(g, w, d, legH, legStyle, mLeg, mUph, xOffset) {
    var ox = xOffset || 0;
    if (legStyle === 'skirted') {
      box(g, w - 0.5, legH - 0.35, d - 0.5, ox, 0.35 + (legH - 0.35) / 2, 0, mUph);
      return;
    }
    if (legStyle === 'plinth') {
      box(g, w - 2.6, legH, d - 2.6, ox, legH / 2, 0, mLeg);
      return;
    }
    var ix = Math.max(2.5, w / 2 - 3.2);
    var iz = Math.max(2.5, d / 2 - 3.2);
    var corners = [[-ix, -iz], [ix, -iz], [-ix, iz], [ix, iz]];
    if (w >= 72) corners.push([0, -iz], [0, iz]);
    corners.forEach(function(pt) {
      if (legStyle === 'metal_slim') {
        cyl(g, 0.45, 0.35, legH, 10, ox + pt[0], legH / 2, pt[1], mLeg);
      } else if (legStyle === 'block_wood') {
        box(g, 2.6, legH, 2.6, ox + pt[0], legH / 2, pt[1], mLeg);
      } else {
        // tapered_wood with subtle mid-century splay
        var tiltX = pt[0] < 0 ? 0.08 : pt[0] > 0 ? -0.08 : 0;
        var tiltZ = pt[1] < 0 ? -0.08 : 0.08;
        cyl(g, 1.15, 0.65, legH, 12, ox + pt[0], legH / 2, pt[1], mLeg, tiltZ, 0, tiltX);
      }
    });
    if (legStyle === 'metal_slim') {
      box(g, w - 5, 0.5, 0.5, ox, 1.4, -iz, mLeg);
      box(g, w - 5, 0.5, 0.5, ox, 1.4, iz, mLeg);
    }
  }

  function addBeveledCushion(g, cw, ch, cd, cx, cy, cz, mat) {
    var r = Math.min(ch * 0.42, 2.2);
    box(g, Math.max(2, cw - 0.8), ch, Math.max(2, cd - r), cx, cy, cz - r * 0.25, mat);
    // Soft rounded front bullnose edge so cushions read plush instead of sharp cubes
    cyl(g, r, r, Math.max(2, cw - 1.0), 12, cx, cy, cz + cd / 2 - r, mat, 0, 0, Math.PI / 2);
  }

  function buildParametricMesh(rawAnalysis, w, d, h, colors, finishes) {
    var an = normalizeAnalysis(rawAnalysis, { w: w, d: d, h: h });
    var st = an.style;
    var cat = an.category;
    var primHex = (colors && colors.primary) || an.colors.primaryHex || '#d6cfc2';
    var accHex = (colors && colors.accent) || an.colors.accentHex || '#94a3b8';
    var legHex = (colors && colors.wood) || an.colors.legHex || '#6b4428';
    var fin = F();
    var feelOverride = (finishes && finishes.primaryFeel) ? finishes.primaryFeel : null;
    var mPrim = makeParametricMat(primHex, an.material, feelOverride);
    var mSec = makeParametricMat(primHex, an.material, feelOverride);
    var mAcc = makeParametricMat(accHex, 'fabric', null);
    var mLeg = (fin && finishes && finishes.frameFinish)
      ? fin.makeFrameFinishMat(finishes.frameFinish, legHex)
      : makeParametricMat(legHex, st.legStyle === 'metal_slim' ? 'metal' : 'wood', null);
    var mMetal = makeParametricMat('#cbd5e1', 'metal', null);

    var g = new THREE.Group();

    // ---- SOFA / LOVESEAT / L-SECTIONAL / ARMCHAIR ----
    if (cat === 'sofa' || cat === 'loveseat' || cat === 'sectional_left' || cat === 'sectional_right' || cat === 'armchair') {
      var isSec = (cat === 'sectional_left' || cat === 'sectional_right' || st.chaiseSide === 'left' || st.chaiseSide === 'right');
      var chaiseSide = cat === 'sectional_left' ? 'left' : cat === 'sectional_right' ? 'right' : st.chaiseSide;
      var mainD = isSec ? Math.min(d * 0.62, 39) : d;
      var backZ = -d / 2;
      var mainCtrZ = backZ + mainD / 2;

      var legH = st.legStyle === 'skirted' ? 4.5 : st.legStyle === 'plinth' ? 3.5 : Math.min(6.5, h * 0.19);
      var deckH = Math.max(4.5, Math.min(7.0, h * 0.18));
      var cushH = Math.max(4.5, Math.min(6.8, h * 0.19));
      var seatTopY = legH + deckH + cushH;
      var armW = st.armStyle === 'armless' ? 0 : (cat === 'armchair' ? Math.min(5.5, w * 0.16) : Math.min(7.0, w * 0.085));
      var armH = Math.max(seatTopY + 3.5, Math.min(h * 0.78, seatTopY + 8.5));
      var backT = Math.min(7.5, mainD * 0.21);
      var backH = st.backStyle === 'low' ? h * 0.86 : st.backStyle === 'high' ? h : h * 0.96;

      // Base legs under main sofa body
      var mainLegGrp = new THREE.Group();
      mainLegGrp.position.z = mainCtrZ;
      addLegsOrBase(mainLegGrp, w, mainD, legH, st.legStyle, mLeg, mPrim, 0);
      g.add(mainLegGrp);

      // Main upholstered seat deck
      box(g, w - armW * 1.4, deckH, mainD - 1.0, 0, legH + deckH / 2, mainCtrZ, mPrim);
      // Solid structural back frame
      box(g, w, backH - legH - 2, backT, 0, legH + (backH - legH - 2) / 2, backZ + backT / 2, mPrim);

      // Arms matching armStyle
      if (armW > 0.5) {
        [-1, 1].forEach(function(side) {
          var ax = side * (w / 2 - armW / 2);
          var armBodyH = armH - legH;
          if (st.armStyle === 'rolled') {
            box(g, armW * 0.86, armBodyH - armW * 0.45, mainD - 0.6, ax, legH + (armBodyH - armW * 0.45) / 2, mainCtrZ, mPrim);
            cyl(g, armW * 0.55, armW * 0.55, mainD - 0.4, 14, ax, armH - armW * 0.35, mainCtrZ, mPrim, Math.PI / 2);
          } else if (st.armStyle === 'sloped') {
            box(g, armW, armBodyH * 0.88, mainD - 0.8, ax, legH + armBodyH * 0.44, mainCtrZ, mPrim, -0.10);
          } else {
            // Crisp track arm
            box(g, armW, armBodyH, mainD - 0.4, ax, legH + armBodyH / 2, mainCtrZ, mPrim);
          }
        });
      }

      // Individual Seat Cushions & Back Cushions matching seatCount
      var innerW = Math.max(12, w - armW * 2 - 0.8);
      var seats = cat === 'armchair' ? 1 : (cat === 'loveseat' ? Math.min(2, st.seatCount) : Math.max(2, st.seatCount));
      var cw = (innerW - (seats - 1) * 0.6) / seats;
      var seatD = mainD - backT - 0.8;
      var seatZ = backZ + backT + seatD / 2;

      for (var si = 0; si < seats; si++) {
        var cx = -innerW / 2 + cw * (si + 0.5) + si * 0.6;
        var isChaiseSeat = isSec && ((chaiseSide === 'left' && si === 0) || (chaiseSide === 'right' && si === seats - 1));
        if (isChaiseSeat) {
          // Extended L-chaise base + legs + full-depth chaise cushion reaching +d/2!
          var chExtD = d - mainD;
          var chCtrZ = backZ + mainD + chExtD / 2;
          var chW = Math.max(cw, Math.min(36, w * 0.36));
          var chX = chaiseSide === 'left' ? (-w / 2 + armW * 0.5 + chW / 2) : (w / 2 - armW * 0.5 - chW / 2);
          var chLegGrp = new THREE.Group();
          chLegGrp.position.set(chX, 0, chCtrZ);
          addLegsOrBase(chLegGrp, chW, chExtD, legH, st.legStyle, mLeg, mPrim, 0);
          g.add(chLegGrp);
          box(g, chW, deckH, chExtD + 1.0, chX, legH + deckH / 2, chCtrZ - 0.5, mPrim);
          addBeveledCushion(g, chW - 0.4, cushH, d - backT - 1.0, chX, legH + deckH + cushH / 2, backZ + backT + (d - backT - 1.0) / 2, mSec);
        } else {
          addBeveledCushion(g, cw, cushH, seatD, cx, legH + deckH + cushH / 2, seatZ, mSec);
        }

        // Backrest cushion (slightly reclined)
        var bcH = Math.max(10, backH - seatTopY + 2.0);
        var bcD = Math.min(7.5, seatD * 0.28);
        var bcY = seatTopY + bcH / 2 - 1.0;
        var bcZ = backZ + backT + bcD / 2 - 0.4;
        box(g, cw - 0.6, bcH, bcD, cx, bcY, bcZ, mSec, -0.14);

        if (st.backStyle === 'tufted') {
          var mBtn = makeParametricMat(accHex, 'fabric', null);
          [-cw * 0.22, cw * 0.22].forEach(function(bx) {
            sph(g, 0.55, cx + bx, bcY + bcH * 0.10, bcZ + bcD / 2 - 0.1, mBtn);
            sph(g, 0.55, cx + bx, bcY - bcH * 0.18, bcZ + bcD / 2 + 0.1, mBtn);
          });
        }
      }

      // Tailored accent throw pillows at corners
      if (seats >= 2) {
        [-1, 1].forEach(function(side) {
          var px = side * (innerW / 2 - 5.2);
          box(g, 11.5, 11.5, 3.8, px, seatTopY + 5.5, backZ + backT + 5.2, mAcc, -0.18, side * -0.32, side * 0.08);
        });
      }
      return g;
    }

    // ---- OTTOMAN ----
    if (cat === 'ottoman') {
      var oLegH = st.legStyle === 'skirted' ? h * 0.45 : Math.min(5.5, h * 0.30);
      var oTopH = h - oLegH;
      if (st.shape === 'round' || st.shape === 'oval') {
        var r = Math.min(w, d) / 2;
        var oGrp = new THREE.Group();
        var topC = cyl(oGrp, r, r * 0.96, oTopH, 28, 0, oLegH + oTopH / 2, 0, mPrim);
        if (st.legStyle === 'skirted') {
          cyl(oGrp, r * 0.98, r * 0.99, oLegH - 0.3, 28, 0, 0.3 + (oLegH - 0.3) / 2, 0, mPrim);
        } else {
          for (var li = 0; li < 4; li++) {
            var a = li * Math.PI / 2 + Math.PI / 4;
            cyl(oGrp, 0.9, 0.55, oLegH, 10, Math.cos(a) * r * 0.65, oLegH / 2, Math.sin(a) * r * 0.65, mLeg);
          }
        }
        if (st.shape === 'oval') oGrp.scale.set(w / (r * 2), 1, d / (r * 2));
        g.add(oGrp);
      } else {
        addLegsOrBase(g, w, d, oLegH, st.legStyle, mLeg, mPrim, 0);
        addBeveledCushion(g, w, oTopH, d, 0, oLegH + oTopH / 2, 0, mPrim);
      }
      return g;
    }

    // ---- COFFEE TABLE / DINING TABLE ----
    if (cat === 'coffee_table' || cat === 'dining_table') {
      var topT = Math.max(1.2, Math.min(2.4, h * 0.09));
      var apronH = Math.min(2.6, h * 0.12);
      var tLegH = Math.max(4, h - topT);
      if (st.shape === 'round' || st.shape === 'oval') {
        var tr = Math.min(w, d) / 2;
        var tGrp = new THREE.Group();
        cyl(tGrp, tr, tr * 0.98, topT, 32, 0, h - topT / 2, 0, mPrim);
        if (st.legStyle === 'plinth') {
          cyl(tGrp, tr * 0.32, tr * 0.42, tLegH, 24, 0, tLegH / 2, 0, mLeg);
        } else {
          for (var ti = 0; ti < 4; ti++) {
            var ta = ti * Math.PI / 2 + Math.PI / 4;
            cyl(tGrp, st.legStyle === 'metal_slim' ? 0.5 : 1.2, st.legStyle === 'metal_slim' ? 0.4 : 0.7, tLegH, 12, Math.cos(ta) * tr * 0.62, tLegH / 2, Math.sin(ta) * tr * 0.62, mLeg);
          }
        }
        if (st.shape === 'oval') tGrp.scale.set(w / (tr * 2), 1, d / (tr * 2));
        g.add(tGrp);
      } else {
        box(g, w, topT, d, 0, h - topT / 2, 0, mPrim);
        box(g, w - 3.5, apronH, d - 3.5, 0, h - topT - apronH / 2, 0, mLeg);
        addLegsOrBase(g, w, d, tLegH - apronH * 0.3, st.legStyle === 'skirted' ? 'tapered_wood' : st.legStyle, mLeg, mPrim, 0);
      }
      return g;
    }

    // ---- CASEGOODS: CONSOLE / CREDENZA / DRESSER / BOOKCASE / VANITY / CABINET ----
    if (cat === 'console_credenza' || cat === 'dresser' || cat === 'bookcase' || cat === 'vanity' || cat === 'cabinet') {
      var cLegH = st.legStyle === 'plinth' ? 3.5 : (cat === 'bookcase' ? 3.0 : Math.min(6.5, h * 0.18));
      var bodyH = Math.max(8, h - cLegH - 1.2);
      var bodyY = cLegH + bodyH / 2;
      addLegsOrBase(g, w, d, cLegH, st.legStyle === 'skirted' ? 'plinth' : st.legStyle, mLeg, mPrim, 0);
      // Main cabinet carcass + top slab
      var mTop = (cat === 'vanity') ? makeParametricMat('#f8fafc', 'marble', null) : mPrim;
      box(g, w - 0.6, bodyH, d - 1.0, 0, bodyY, -0.3, mPrim);
      box(g, w, 1.4, d, 0, h - 0.7, 0, mTop);

      if (cat === 'bookcase') {
        var shelves = Math.max(3, Math.round(bodyH / 13));
        for (var sh = 0; sh < shelves; sh++) {
          var sy = cLegH + (bodyH * (sh + 0.5)) / shelves;
          box(g, w - 2.4, 0.9, d - 1.4, 0, sy, 0.2, mPrim);
          box(g, w * 0.32, Math.min(9, bodyH / shelves - 2), d * 0.55, -w * 0.20, sy + Math.min(4.5, (bodyH / shelves) * 0.4), 0.3, mAcc);
        }
      } else if (cat === 'dresser') {
        var rows = Math.max(3, Math.min(5, Math.round(bodyH / 8.5)));
        var cols = w >= 48 ? 2 : 1;
        var rwD = (w - 2.4 - (cols - 1) * 0.8) / cols;
        var rhD = (bodyH - 2.0 - (rows - 1) * 0.6) / rows;
        for (var rIdx = 0; rIdx < rows; rIdx++) {
          var dy = cLegH + 1.0 + rhD * (rIdx + 0.5) + rIdx * 0.6;
          for (var cIdx = 0; cIdx < cols; cIdx++) {
            var dx = -w / 2 + 1.2 + rwD * (cIdx + 0.5) + cIdx * 0.8;
            box(g, rwD, rhD, 0.7, dx, dy, d / 2 - 0.1, mSec);
            box(g, Math.min(5.0, rwD * 0.28), 0.55, 1.0, dx, dy, d / 2 + 0.55, mMetal);
          }
        }
      } else {
        // Credenza / Vanity / Cabinet shaker doors + pulls
        var dCols = Math.max(2, Math.min(4, Math.round(w / 18)));
        var dw = (w - 2.4 - (dCols - 1) * 0.6) / dCols;
        for (var di = 0; di < dCols; di++) {
          var dcx = -w / 2 + 1.2 + dw * (di + 0.5) + di * 0.6;
          box(g, dw, bodyH - 2.4, 0.7, dcx, bodyY, d / 2 - 0.1, mSec);
          box(g, 0.55, 4.8, 1.0, dcx + (di % 2 === 0 ? dw * 0.34 : -dw * 0.34), bodyY + bodyH * 0.22, d / 2 + 0.55, mMetal);
        }
        if (cat === 'vanity') {
          var sinks = w >= 54 ? [-w * 0.25, w * 0.25] : [0];
          sinks.forEach(function(sx) {
            box(g, Math.min(18, w * 0.32), 0.6, Math.min(13, d * 0.55), sx, h + 0.2, 1.0, makeParametricMat('#f8fafc', 'marble', null));
            cyl(g, 0.45, 0.55, 6.5, 10, sx, h + 3.25, -d / 2 + 3.2, mMetal);
            box(g, 0.75, 0.75, 4.2, sx, h + 6.3, -d / 2 + 5.0, mMetal);
          });
        }
      }
      return g;
    }

    // ---- BED ----
    if (cat === 'bed') {
      var bLegH = 5.5;
      var railH = 7.5;
      var mattH = 11.0;
      addLegsOrBase(g, w, d, bLegH, st.legStyle === 'skirted' ? 'plinth' : st.legStyle, mLeg, mPrim, 0);
      // Frame rails
      box(g, w, railH, d - 3.5, 0, bLegH + railH / 2, 1.5, mPrim);
      // Headboard (full h)
      box(g, w + 1.5, h - bLegH, 4.0, 0, bLegH + (h - bLegH) / 2, -d / 2 + 2.0, mPrim);
      // Mattress + folded duvet + pillows
      var mSheet = makeParametricMat('#f8fafc', 'linen', null);
      box(g, w - 3.0, mattH, d - 6.0, 0, bLegH + railH + mattH / 2 - 2.0, 1.5, mSheet);
      box(g, w - 2.0, mattH * 0.78, (d - 6.0) * 0.68, 0, bLegH + railH + mattH * 0.48 - 1.5, 1.5 + (d - 6.0) * 0.16, mAcc);
      var pCnt = w >= 66 ? 2 : 1;
      for (var pi = 0; pi < pCnt; pi++) {
        var px2 = pCnt === 2 ? (pi === 0 ? -w * 0.23 : w * 0.23) : 0;
        box(g, w * (pCnt === 2 ? 0.40 : 0.65), 5.5, 15, px2, bLegH + railH + mattH + 0.6, -d / 2 + 12.5, mSheet, -0.22);
      }
      return g;
    }

    // ---- BATHTUB ----
    if (cat === 'tub') {
      var mPorc = makeParametricMat(primHex, 'marble', null);
      box(g, w, h, d, 0, h / 2, 0, mPorc);
      box(g, w - 5, h * 0.72, d - 5, 0, h * 0.65, 0, makeParametricMat('#e2e8f0', 'marble', null));
      cyl(g, 0.7, 0.7, h + 10, 12, -w / 2 + 3, (h + 10) / 2, -d / 2 + 3, mMetal);
      return g;
    }

    // ---- FLOOR LAMP ----
    if (cat === 'lamp_floor') {
      var br = Math.min(w, d) * 0.44;
      cyl(g, br, br * 1.05, 1.8, 20, 0, 0.9, 0, mLeg);
      cyl(g, 0.6, 0.7, h - 14, 12, 0, 1.8 + (h - 14) / 2, 0, mLeg);
      cyl(g, br * 0.85, br * 1.05, 13, 22, 0, h - 6.5, 0, makeParametricMat(primHex, 'linen', null));
      return g;
    }

    // ---- AREA RUG ----
    if (cat === 'rug') {
      var rugH = Math.max(0.25, Math.min(0.8, h));
      if (st.shape === 'round' || st.shape === 'oval') {
        var rr = Math.min(w, d) / 2;
        var rg = cyl(g, rr, rr, rugH, 32, 0, rugH / 2, 0, mPrim);
        if (st.shape === 'oval') rg.scale.set(w / (rr * 2), 1, d / (rr * 2));
      } else {
        box(g, w, rugH, d, 0, rugH / 2, 0, mPrim);
      }
      return g;
    }

    // ---- ARCHITECTURAL BLOCK (Clean PBR fallback — no stretched white backgrounds!) ----
    box(g, w, h, d, 0, h / 2, 0, mPrim);
    return g;
  }

  // ---- Safe Procedural Blueprint Builder (Legacy Backward Compatibility) ----
  function buildBlueprint(blueprint, w, d, h, colors) {
    var g = new THREE.Group();
    var parts = (blueprint && Array.isArray(blueprint.parts)) ? blueprint.parts : [];
    var photoUrl = (blueprint && blueprint.photoDataUrl) || null;
    var photoTex = null;
    if (photoUrl) {
      var img = new Image();
      photoTex = new THREE.Texture(img);
      img.onload = function() { photoTex.needsUpdate = true; };
      img.src = photoUrl;
    }

    if (parts.length === 0) {
      // Fallback: sleek scaled body with optional photo-mapped front face
      var mBody = makeMat((colors && colors.primary) || '#cbd5e1', 'wood');
      box(g, w, h, d, 0, h / 2, 0, mBody);
      if (photoTex) {
        var mPhoto = new THREE.MeshBasicMaterial({ map: photoTex, side: THREE.DoubleSide });
        mPhoto.userData = { disposeMap: true };
        var pf = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, h * 0.94), mPhoto);
        pf.position.set(0, h / 2, d / 2 + 0.12);
        g.add(pf);
        var pb = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, h * 0.94), mPhoto);
        pb.rotation.y = Math.PI;
        pb.position.set(0, h / 2, -d / 2 - 0.12);
        g.add(pb);
      }
      return g;
    }

    // Build parts safely, then normalize bounding box to match target w x d x h
    var inner = new THREE.Group();
    parts.slice(0, 64).forEach(function(p) {
      var col = p.color || (colors && colors.primary) || '#d6cfc2';
      var mat = makeMat(col, p.material || 'matte');
      var mesh = null;
      var pw = Math.max(0.2, Number(p.w) || 4);
      var ph = Math.max(0.2, Number(p.h) || 4);
      var pd = Math.max(0.2, Number(p.d) || 4);
      var pr = Math.max(0.15, Number(p.r) || pw / 2);

      if (p.shape === 'cylinder') {
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(pr, Number(p.rBot) || pr, ph, 16), mat);
      } else if (p.shape === 'sphere') {
        mesh = new THREE.Mesh(new THREE.SphereGeometry(pr, 14, 12), mat);
        mesh.scale.set(pw / (pr * 2), ph / (pr * 2), pd / (pr * 2));
      } else if (p.shape === 'cone') {
        mesh = new THREE.Mesh(new THREE.ConeGeometry(pr, ph, 14), mat);
      } else if (p.shape === 'plane') {
        var pm = mat;
        if (p.photoFace && photoTex) {
          pm = new THREE.MeshBasicMaterial({ map: photoTex, side: THREE.DoubleSide });
          pm.userData = { disposeMap: true };
        }
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), pm);
      } else {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, pd), mat);
      }
      mesh.position.set(Number(p.x) || 0, Number(p.y) || ph / 2, Number(p.z) || 0);
      if (p.rx) mesh.rotation.x = Number(p.rx) * Math.PI / 180;
      if (p.ry) mesh.rotation.y = Number(p.ry) * Math.PI / 180;
      if (p.rz) mesh.rotation.z = Number(p.rz) * Math.PI / 180;
      inner.add(mesh);
    });

    // Normalize inner group to exact w × h × d resting at y = 0
    inner.updateMatrixWorld(true);
    var bb = new THREE.Box3().setFromObject(inner);
    var sz = new THREE.Vector3();
    var ctr = new THREE.Vector3();
    bb.getSize(sz);
    bb.getCenter(ctr);
    if (sz.x > 0.01 && sz.y > 0.01 && sz.z > 0.01) {
      var sx = w / sz.x, sy = h / sz.y, szScale = d / sz.z;
      inner.scale.set(sx, sy, szScale);
      inner.position.set(-ctr.x * sx, -bb.min.y * sy, -ctr.z * szScale);
    }
    g.add(inner);

    if (photoTex && !parts.some(function(p) { return p.photoFace; })) {
      var mPh = new THREE.MeshBasicMaterial({ map: photoTex, side: THREE.DoubleSide });
      mPh.userData = { disposeMap: true };
      var overlay = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.88, h * 0.88), mPh);
      overlay.position.set(0, h / 2, d / 2 + 0.18);
      g.add(overlay);
    }
    return g;
  }

  // ---- Custom Items Storage ("My Custom Items") ----
  var sharedCustomItemsOverride = null;

  function loadCustomItems() {
    if (Array.isArray(sharedCustomItemsOverride)) return sharedCustomItemsOverride;
    try {
      var raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveCustomItems(list) {
    if (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly()) return false;
    try {
      localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(list));
      return true;
    } catch (e) {
      if (TV.showToast) TV.showToast('Storage full — could not save custom item.');
      return false;
    }
  }

  function addCustomItem(def) {
    var list = loadCustomItems();
    var item = {
      id: def.id || ('custom-' + Date.now() + '-' + Math.floor(Math.random() * 1000)),
      name: def.name || 'Custom Item',
      cat: 'custom',
      isCustom: true,
      w: Math.max(2, Number(def.w) || 24),
      d: Math.max(1, Number(def.d) || 18),
      h: Math.max(1, Number(def.h) || 30),
      mount: def.mount || 'floor',
      defaultY: Number(def.defaultY) || 54,
      isRug: !!def.isRug,
      colors: Object.assign({ primary: '#cbd5e1', accent: '#64748b', wood: '#9e7448' }, def.colors || {}),
      blueprint: def.blueprint || null,
      aiAnalysis: def.aiAnalysis ? JSON.parse(JSON.stringify(def.aiAnalysis)) : null,
      referencePhoto: def.referencePhoto || (def.blueprint && def.blueprint.photoDataUrl) || '',
      sourceUrl: def.sourceUrl || ''
    };
    list.unshift(item);
    saveCustomItems(list);
    return item;
  }

  function removeCustomItem(id) {
    var list = loadCustomItems().filter(function(it) { return it.id !== id; });
    saveCustomItems(list);
  }

  function getDef(id) {
    if (itemMap[id]) return itemMap[id];
    var custom = loadCustomItems();
    for (var i = 0; i < custom.length; i++) {
      if (custom[i].id === id) return custom[i];
    }
    return null;
  }

  function getAllItems() {
    return ITEMS.concat(loadCustomItems());
  }

  function buildMesh(def, w, d, h, colors, finishes, item) {
    if (!def) return new THREE.Group();
    var c = Object.assign({}, def.colors || {}, colors || {});
    var analysis = (item && item.aiAnalysis) || (def && def.aiAnalysis) || null;
    if (analysis) {
      return buildParametricMesh(analysis, w, d, h, c, finishes);
    }
    if (def.isCustom || def.blueprint || typeof def.build !== 'function') {
      return buildBlueprint(def.blueprint || null, w, d, h, c);
    }
    var fin = F();
    var prevFin = activeFin;
    var prevColors = activeColors;
    try {
      activeColors = c;
      if (fin) {
        activeFin = fin.normalizeItemFinishes({ catalogId: def.id, isRug: !!def.isRug, colors: c, finishes: finishes });
        var slots = fin.getSlotsForItem({ catalogId: def.id, isRug: !!def.isRug });
        activeFin._useGeneralFeel = slots.indexOf('primaryFeel') >= 0 && !!(finishes && finishes.primaryFeel);
        activeFin._useGeneralFrame = slots.indexOf('frameFinish') >= 0 && !!(finishes && finishes.frameFinish);
      } else {
        activeFin = null;
      }
      return def.build(w, d, h, c);
    } finally {
      activeFin = prevFin;
      activeColors = prevColors;
    }
  }

  function getCatalogSummary() {
    return ITEMS.map(function(it) {
      return {
        id: it.id,
        name: it.name,
        cat: it.cat,
        w: it.w, d: it.d, h: it.h,
        mount: it.mount || 'floor',
        isRug: !!it.isRug
      };
    });
  }

  TV.Catalog = {
    CATEGORIES: [
      { id: 'all', label: 'All' },
      { id: 'bath', label: 'Bathroom' },
      { id: 'kitchen', label: 'Kitchen' },
      { id: 'kids', label: 'Kids & Play' },
      { id: 'storage', label: 'Cabinets' },
      { id: 'seating', label: 'Seating' },
      { id: 'decor', label: 'Decor' },
      { id: 'custom', label: 'Custom' }
    ],
    ITEMS: ITEMS,
    PARAMETRIC_CATEGORIES: PARAMETRIC_CATEGORIES,
    PARAMETRIC_OPTIONS: PARAMETRIC_OPTIONS,
    normalizeAnalysis: normalizeAnalysis,
    inferLocalAnalysis: inferLocalAnalysis,
    buildParametricMesh: buildParametricMesh,
    getDef: getDef,
    getAllItems: getAllItems,
    buildMesh: buildMesh,
    buildBlueprint: buildBlueprint,
    disposeGroup: disposeGroup,
    loadCustomItems: loadCustomItems,
    setSharedCustomItems: function(list) { sharedCustomItemsOverride = Array.isArray(list) ? list : null; },
    setCustomItems: function(list) { saveCustomItems(Array.isArray(list) ? list : []); },
    addCustomItem: addCustomItem,
    removeCustomItem: removeCustomItem,
    getCatalogSummary: getCatalogSummary
  };
})();
