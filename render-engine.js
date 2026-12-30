(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.THREE || !TV.scene || !TV.camera || !TV.renderer) return;

  var THREE = TV.THREE;
  var scene = TV.scene;
  var camera = TV.camera;
  var renderer = TV.renderer;

  var lastCleanCapture = null;
  var lastManifest = null;

  function screenZoneLabel(nx) {
    if (nx < -0.55) return 'far-left';
    if (nx < -0.22) return 'left';
    if (nx < -0.06) return 'center-left';
    if (nx <= 0.06) return 'center';
    if (nx <= 0.22) return 'center-right';
    if (nx <= 0.55) return 'right';
    return 'far-right';
  }

  function projectPt(x, y, z) {
    var v = new THREE.Vector3(x, y, z);
    var camPos = camera.position;
    var camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    var toPt = v.clone().sub(camPos);
    var depth = toPt.dot(camDir);
    v.project(camera);
    return {
      x: v.x,
      y: v.y,
      z: v.z,
      depth: depth,
      inFront: depth > 1 && v.z >= -1 && v.z <= 1,
      visible: depth > 1 && v.z >= -1 && v.z <= 1 && Math.abs(v.x) <= 1.18 && Math.abs(v.y) <= 1.25
    };
  }

  function evaluateWallVisibility(points3D, inwardNormal) {
    // Check if wall faces toward camera (or is visible from inside/angle) and sample 3 points
    var camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    var visPts = [];
    for (var i = 0; i < points3D.length; i++) {
      var pr = projectPt(points3D[i][0], points3D[i][1], points3D[i][2]);
      if (pr.visible) visPts.push(pr);
    }
    if (!visPts.length) return null;
    // Check facing: if camera is inside room or looking at wall's inward face
    var sumX = 0;
    for (var j = 0; j < visPts.length; j++) sumX += visPts[j].x;
    var avgX = sumX / visPts.length;
    var facingDot = inwardNormal ? inwardNormal.dot(camDir) : -1;
    // Wall inward normal points into room; looking AT the wall means camDir points opposite inwardNormal (dot < 0.35)
    return { avgX: avgX, screenPos: screenZoneLabel(avgX), facingInterior: facingDot < 0.35 };
  }

  // ---- 1. Clean Offscreen 3D Capture (Zero Visual Clutter, Zero Viewport Flicker) ----
  function captureCleanFrame(opts) {
    opts = opts || {};
    var finishedPorchShell = opts.finishedPorchShell !== false;
    var room = TV.room;
    var groups = TV.groups || {};

    var savedVis = [];
    function setVisTemp(obj, vis) {
      if (!obj || obj.visible === vis) return;
      savedVis.push({ obj: obj, prev: obj.visible });
      obj.visible = vis;
    }

    var vpW = Math.max(320, renderer.domElement.clientWidth || 1280);
    var vpH = Math.max(240, renderer.domElement.clientHeight || 720);
    var aspect = vpW / vpH;
    var outW, outH;
    if (aspect >= 1) {
      outW = Math.min(1280, Math.max(960, Math.round(vpW)));
      outH = Math.max(480, Math.round(outW / aspect));
    } else {
      outH = Math.min(1280, Math.max(960, Math.round(vpH)));
      outW = Math.max(480, Math.round(outH * aspect));
    }
    // Keep dimensions even for clean WebGL readback
    outW = outW - (outW % 2);
    outH = outH - (outH % 2);

    var rt = null;
    var prevTarget = renderer.getRenderTarget();
    var dataUrl = '';
    var usedCustomFinishedGuard = false;

    try {
      // Hide ALL non-architectural overlays and helpers (including 3D tape-measure lines and rough-in plumbing/radiant loops)
      if (groups.laser) setVisTemp(groups.laser, false);
      if (groups.doorSwings) setVisTemp(groups.doorSwings, false);
      var measRoot = scene.getObjectByName('measurements');
      if (measRoot) setVisTemp(measRoot, false);
      var plumbRoot = scene.getObjectByName('plumbing-root');
      if (plumbRoot) setVisTemp(plumbRoot, false);

      // Hide electrical wire runs overlay while keeping physical fixtures/outlets visible
      var elecRoot = scene.getObjectByName('electrical');
      if (elecRoot) {
        var runsGrp = elecRoot.getObjectByName('elec-runs');
        if (runsGrp) setVisTemp(runsGrp, false);
        elecRoot.traverse(function(n) {
          if (n.isMesh && n.geometry && n.geometry.type === 'RingGeometry') setVisTemp(n, false);
        });
      }

      // Hide selection BoxHelpers, Grids, Axes, Laser Datum traces, and custom-room floor swing-arc overlays (userData.noPick)
      scene.traverse(function(obj) {
        if (obj.type === 'BoxHelper' || obj.type === 'GridHelper' || obj.type === 'AxesHelper' || obj.name === 'cs-laserDatum') {
          setVisTemp(obj, false);
        } else if (obj.userData && obj.userData.noPick) {
          setVisTemp(obj, false);
        }
      });

      // Porch Finished-Shell Guard: ensure solid finished walls/beadboard/siding/floor so AI never sees bare studs or missing gaps
      if (!room.isCustomRoom && finishedPorchShell) {
        ['deck', 'house', 'posts', 'plates', 'headers', 'cripples', 'fillers', 'windows', 'plywood', 'osb', 'insul', 'siding', 'exttrim', 'bead', 'housebead'].forEach(function(gk) {
          if (groups[gk]) setVisTemp(groups[gk], true);
        });
      }

      // Custom Room Finished-Stage Guard: snap Rough Framing / Dry-In / X-Ray cleanly to opaque Finished mode for Concept Render
      if (room.isCustomRoom && finishedPorchShell && TV.ConstructionStack && TV.ConstructionStack.applyRenderFinishedOverride) {
        usedCustomFinishedGuard = TV.ConstructionStack.applyRenderFinishedOverride(groups.customRoom, TV.getRoomSpec ? TV.getRoomSpec() : null);
      }

      camera.updateMatrixWorld(true);
      rt = new THREE.WebGLRenderTarget(outW, outH, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat
      });
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, camera);

      var buf = new Uint8Array(outW * outH * 4);
      renderer.readRenderTargetPixels(rt, 0, 0, outW, outH, buf);

      var cv = document.createElement('canvas');
      cv.width = outW;
      cv.height = outH;
      var ctx = cv.getContext('2d');
      var imgData = ctx.createImageData(outW, outH);
      var dst = imgData.data;
      var rowBytes = outW * 4;
      // Flip WebGL bottom-up rows to top-down canvas pixels
      for (var y = 0; y < outH; y++) {
        var srcOff = (outH - 1 - y) * rowBytes;
        var dstOff = y * rowBytes;
        dst.set(buf.subarray(srcOff, srcOff + rowBytes), dstOff);
      }
      ctx.putImageData(imgData, 0, 0);
      dataUrl = cv.toDataURL('image/png');
    } finally {
      renderer.setRenderTarget(prevTarget);
      if (rt) rt.dispose();
      // Restore Custom Room Build-Stage / X-Ray state if overridden for clean render
      if (usedCustomFinishedGuard && TV.ConstructionStack && TV.ConstructionStack.restoreAfterRender) {
        TV.ConstructionStack.restoreAfterRender(groups.customRoom);
      }
      // Restore every temporarily hidden/shown object immediately (zero user state mutation)
      for (var ri = savedVis.length - 1; ri >= 0; ri--) {
        savedVis[ri].obj.visible = savedVis[ri].prev;
      }
    }

    lastCleanCapture = { dataUrl: dataUrl, width: outW, height: outH, finishedPorchShell: finishedPorchShell };
    return lastCleanCapture;
  }

  // ---- 2. Automatic Camera-Relative Structural Lock Manifest ----
  function buildStructuralLockManifest(opts) {
    opts = opts || {};
    var finishedPorchShell = opts.finishedPorchShell !== false;
    var room = TV.room;
    var mood = (TV.Moods && TV.Moods.getMood) ? TV.Moods.getMood() : 'studio';
    var moodLabels = {
      studio: 'Balanced Neutral Daylight',
      daylight: 'Bright Midday Daylight (crisp sun, bright natural sky)',
      golden: 'Golden Hour Sunset (low warm angled sun, soft long shadows, warm amber bounce)',
      evening: 'Cozy Evening Twilight (dim dark-blue exterior twilight through glass, warm glowing interior lamps & fixtures)'
    };

    camera.updateMatrixWorld(true);
    var visibleWalls = [];
    var visibleOpenings = [];
    var visibleItems = [];
    var finishLines = [];
    var roomHeader = '';

    if (!room.isCustomRoom) {
      roomHeader = 'Enclosed 3-Season Sunroom Porch (161-1/2" W × 141-3/4" D, flat/slight-slope roof ceiling at 92" height, all window & exterior door headers strictly level along the 84" datum).';
      var hw = room.HALF_W, hd = room.HALF_D;

      var porchWalls = [
        {
          id: 'house', name: 'House Wall (-Z)',
          pts: [[-hw + 20, 44, -hd], [0, 44, -hd], [hw - 20, 44, -hd]],
          normal: new THREE.Vector3(0, 0, 1),
          desc: 'Solid interior house wall (48-3/8" solid left + 65-1/2" 9-pane 3×3 French double doors + 47-5/8" solid right)'
        },
        {
          id: 'main', name: 'Main Front Wall (+Z)',
          pts: [[-hw + 25, 44, hd], [0, 44, hd], [hw - 25, 44, hd]],
          normal: new THREE.Vector3(0, 0, -1),
          desc: '3 bays separated by 4×4 posts, containing THREE 4040 horizontal-slider windows (48"×47.5", vertical center divider, aligned at 84" header)'
        },
        {
          id: 'smaller', name: 'Smaller Left Wall (-X)',
          pts: [[-hw, 44, -hd + 25], [-hw, 44, 0], [-hw, 44, hd - 25]],
          normal: new THREE.Vector3(1, 0, 0),
          desc: '3 bays separated by 4×4 posts, containing THREE 3040 single-hung windows (36"×47.75", horizontal center divider, aligned at 84" header)'
        },
        {
          id: 'door', name: 'Door Right Wall (+X)',
          pts: [[hw, 44, -hd + 14], [hw, 44, 12], [hw, 44, hd - 20]],
          normal: new THREE.Vector3(-1, 0, 0),
          desc: '24-3/4" solid house jut-out at back corner, followed by a 2844 single-hung window, a 34"×82" full-lite clear-glass Masonite exterior door, and a second 2844 single-hung window (all aligned at 84" header)'
        }
      ];

      porchWalls.forEach(function(pw) {
        var ev = evaluateWallVisibility(pw.pts, pw.normal);
        if (ev) visibleWalls.push({ id: pw.id, name: pw.name, avgX: ev.avgX, screenPos: ev.screenPos, desc: pw.desc });
      });

      var porchOpenings = [
        { name: '65-1/2" 9-pane (3×3) French Double Doors on House Wall', pos: [0, 42, -hd] },
        { name: 'Main Wall Left 4040 Slider Window (vertical divider)', pos: [-52, 60, hd] },
        { name: 'Main Wall Center 4040 Slider Window (vertical divider)', pos: [0, 60, hd] },
        { name: 'Main Wall Right 4040 Slider Window (vertical divider)', pos: [52, 60, hd] },
        { name: 'Smaller Wall Back 3040 Single-Hung Window (horizontal divider)', pos: [-hw, 60, -45] },
        { name: 'Smaller Wall Center 3040 Single-Hung Window (horizontal divider)', pos: [-hw, 60, 0] },
        { name: 'Smaller Wall Front 3040 Single-Hung Window (horizontal divider)', pos: [-hw, 60, 45] },
        { name: 'Door Wall Back 2844 Single-Hung Window', pos: [hw, 58, -25] },
        { name: 'Door Wall 34"×82" Full-Lite Clear-Glass Masonite Exterior Door', pos: [hw, 42, 12] },
        { name: 'Door Wall Front 2844 Single-Hung Window', pos: [hw, 58, 52] }
      ];
      porchOpenings.forEach(function(op) {
        var pr = projectPt(op.pos[0], op.pos[1], op.pos[2]);
        if (pr.visible) visibleOpenings.push({ name: op.name, avgX: pr.x, screenPos: screenZoneLabel(pr.x) });
      });

      var fin = TV.getFinishState ? TV.getFinishState() : null;
      var col = fin && fin.colors ? fin.colors : {};
      finishLines.push('Interior Walls: ' + (finishedPorchShell ? ('Solid white/painted vertical beadboard (' + (col.bead || '#f4f1ea') + ') with ' + (col.inttrim || '#ffffff') + ' casing/baseboard') : 'Exposed framing / active layer state'));
      finishLines.push('Exterior Cladding visible through openings/outside: Hardboard siding (' + (col.siding || '#d5dce3') + ') with ' + (col.exttrim || '#f8fafc') + ' trim');
      finishLines.push('Flooring: 4×8 staggered plywood subfloor (' + (col.floorMode === 'paint' ? ('solid paint ' + (col.floorPaint || '#64748b')) : ('wood stain ' + (col.floorStain || '#9a683a'))) + ')');
    } else {
      var rs = TV.getRoomSpec ? TV.getRoomSpec() : {};
      var cw = room.W || 144, cd = room.D || 120, ch = room.WALL_TOP_Y || 96;
      var isL = rs && rs.shape === 'l-shape';
      roomHeader = (isL ? 'L-Shaped Custom Interior Room' : 'Rectangular Custom Interior Room') + ' (' + Math.round(cw) + '" W × ' + Math.round(cd) + '" D × ' + Math.round(ch) + '" flat ceiling).';
      if (isL && rs.cutout) {
        roomHeader += ' L-shaped cutout at ' + rs.cutout.corner + ' corner (' + Math.round(rs.cutout.w) + '" × ' + Math.round(rs.cutout.d) + '").';
      }

      var customWalls = (room.getCustomWalls && room.getCustomWalls()) || [];
      var wallMap = {};
      customWalls.forEach(function(wm) {
        wallMap[wm.name] = wm;
        var tx = Math.cos(wm.rotY), tz = -Math.sin(wm.rotY);
        var nx = Math.sin(wm.rotY), nz = Math.cos(wm.rotY);
        var pts = [
          [wm.x - wm.len * 0.35 * tx, ch * 0.5, wm.z - wm.len * 0.35 * tz],
          [wm.x, ch * 0.5, wm.z],
          [wm.x + wm.len * 0.35 * tx, ch * 0.5, wm.z + wm.len * 0.35 * tz]
        ];
        var ev = evaluateWallVisibility(pts, new THREE.Vector3(nx, 0, nz));
        if (ev) {
          var isAcc = rs && rs.accentWall && rs.accentWall.wall === wm.name;
          visibleWalls.push({
            id: wm.name,
            name: wm.name.toUpperCase() + ' Wall (' + Math.round(wm.len) + '" wide)',
            avgX: ev.avgX,
            screenPos: ev.screenPos,
            desc: isAcc ? ('Accent wall finished in ' + (rs.accentWall.swatch && rs.accentWall.swatch.img ? 'custom uploaded wallpaper/swatch' : (rs.accentWall.material || 'paint') + ' ' + rs.accentWall.color)) : 'Perimeter wall'
          });
        }
      });

      // Interior partitions / closets / half-walls
      (rs && Array.isArray(rs.partitions) ? rs.partitions : []).forEach(function(pt) {
        var mid = ((Number(pt.start) || 0) + (Number(pt.end) || 0)) / 2;
        var px = pt.axis === 'z' ? (Number(pt.pos) || 0) : mid;
        var pz = pt.axis === 'z' ? mid : (Number(pt.pos) || 0);
        var pr = projectPt(px, (Number(pt.h) || ch) * 0.5, pz);
        if (pr.visible) {
          var kind = (Number(pt.h) || ch) < ch - 2 ? ('half-wall ' + Math.round(pt.h) + '" tall') : 'full-height interior partition';
          var opNote = (pt.opening && pt.opening.type && pt.opening.type !== 'none') ? (' with ' + pt.opening.w + '" ' + pt.opening.type) : '';
          visibleWalls.push({
            id: pt.id || 'part',
            name: (pt.label || 'Interior Partition') + ' (' + kind + opNote + ')',
            avgX: pr.x,
            screenPos: screenZoneLabel(pr.x),
            desc: 'Interior wall'
          });
        }
      });

      // Custom openings
      (rs && Array.isArray(rs.openings) ? rs.openings : []).forEach(function(op) {
        var wm = wallMap[op.wall];
        if (!wm) return;
        var tx = Math.cos(wm.rotY), tz = -Math.sin(wm.rotY);
        var off = Number(op.offset) || 0;
        var ox = wm.x + off * tx, oz = wm.z + off * tz;
        var oy = (op.type === 'window' ? (Number(op.sillY) || 32) : 0) + (Number(op.h) || 48) / 2;
        var pr = projectPt(ox, oy, oz);
        if (pr.visible) {
          visibleOpenings.push({
            name: Math.round(op.w || 36) + '"×' + Math.round(op.h || 48) + '" ' + op.type + ' on ' + op.wall + ' wall',
            avgX: pr.x,
            screenPos: screenZoneLabel(pr.x)
          });
        }
      });

      var flNote = (rs && rs.floorSwatch && rs.floorSwatch.img) ? 'custom uploaded photo flooring texture' : ((rs && rs.floorType) || 'hardwood') + (rs && rs.floorColor ? (' (' + rs.floorColor + ')') : '');
      var wlNote = (rs && rs.wallSwatch && rs.wallSwatch.img) ? 'custom uploaded wallpaper/swatch texture' : ((rs && rs.wallMaterial) || 'paint') + ' (' + ((rs && rs.wallColor) || '#e9e6df') + ')';
      var trimNote = (TV.Finishes && TV.Finishes.describeTrimForRender)
        ? TV.Finishes.describeTrimForRender(rs)
        : (((rs && rs.trimColor) || '#ffffff') + ' trim/baseboard/crown');
      finishLines.push('Flooring: ' + flNote);
      finishLines.push('Main Walls: ' + wlNote);
      finishLines.push('Trim, Doors & Windows: ' + trimNote);
      if (rs && rs.accentWall && rs.accentWall.wall) {
        finishLines.push('Accent Wall (' + rs.accentWall.wall + '): ' + (rs.accentWall.swatch && rs.accentWall.swatch.img ? 'custom uploaded swatch' : ((rs.accentWall.material || 'paint') + ' ' + rs.accentWall.color)));
      }
      // Note any connected adjacent rooms visible through open shared-wall doorways (v32 Multi-Room Sightlines)
      if (TV.MultiRoom && TV.MultiRoom.isMultiRoom(rs)) {
        var mrList = TV.MultiRoom.normalizeRooms(rs);
        var swList = TV.MultiRoom.detectSharedWalls(mrList);
        roomHeader = 'Connected Multi-Room Suite (' + mrList.length + ' rooms: ' + mrList.map(function(r) {
          return r.name + ' ' + Math.round(r.w) + '"×' + Math.round(r.d) + '"';
        }).join(' + ') + ').';
        if (swList.length) {
          finishLines.push('Adjacent Room Sightlines: ' + mrList.map(function(r) {
            return r.name + ' (' + (r.floorType || 'hardwood') + ' floor, ' + (r.wallColor || '#e9e6df') + ' walls)';
          }).join(' | ') + ' — preserve exact open doorway/pocket-door sightlines into adjacent rooms');
        }
      }
    }

    // Visible Furniture & Fixtures sorted left-to-right in screen space (+ up to 3 Custom Reference Photos!)
    var items = (TV.Planner && TV.Planner.getItems) ? TV.Planner.getItems() : [];
    var referenceItems = [];
    items.forEach(function(it) {
      var cy = it.mount === 'wall' ? ((it.wallY || 54) + it.h / 2) : (it.mount === 'ceiling' ? (room.WALL_TOP_Y - it.h / 2) : (it.h / 2));
      var pr = projectPt(it.x || 0, cy, it.z || 0);
      if (pr.visible) {
        var finDesc = (TV.Finishes && TV.Finishes.describeItemForRender) ? TV.Finishes.describeItemForRender(it) : '';
        var refPhoto = it.referencePhoto || (it.customDef && (it.customDef.referencePhoto || (it.customDef.blueprint && it.customDef.blueprint.photoDataUrl))) || '';
        var an = it.aiAnalysis || (it.customDef && it.customDef.aiAnalysis) || null;
        var shortDesc = (an && an.shortDescription) ? an.shortDescription : '';
        var screenPos = screenZoneLabel(pr.x);
        var dims = Math.round(it.w) + '"×' + Math.round(it.d) + '"×' + Math.round(it.h) + '"';
        visibleItems.push({
          id: it.id,
          name: it.name || it.catalogId || 'Item',
          dims: dims,
          avgX: pr.x,
          screenPos: screenPos,
          hasCustomPhoto: !!(it.colors && it.colors.swatch && it.colors.swatch.img),
          finDesc: finDesc,
          refPhoto: refPhoto,
          shortDesc: shortDesc
        });
      }
    });

    visibleWalls.sort(function(a, b) { return a.avgX - b.avgX; });
    visibleOpenings.sort(function(a, b) { return a.avgX - b.avgX; });
    visibleItems.sort(function(a, b) { return a.avgX - b.avgX; });

    // Collect up to 3 visible custom items with attached real-world reference photos (left-to-right order)
    visibleItems.forEach(function(it) {
      if (it.refPhoto && referenceItems.length < 3) {
        var refIdx = referenceItems.length + 1;
        it.refIndex = refIdx;
        referenceItems.push({
          index: refIdx,
          id: it.id,
          name: it.name,
          dims: it.dims,
          screenPos: it.screenPos,
          shortDescription: it.shortDesc || it.name,
          photoDataUrl: it.refPhoto
        });
      }
    });

    var lines = [
      'ROOM GEOMETRY: ' + roomHeader,
      'LIGHTING MOOD: ' + (moodLabels[mood] || moodLabels.studio),
      'MATERIALS: ' + finishLines.join(' | ')
    ];
    if (visibleWalls.length) {
      lines.push('VISIBLE WALLS (strictly left-to-right in camera view):');
      visibleWalls.forEach(function(w) { lines.push('- [' + w.screenPos + '] ' + w.name + ': ' + w.desc); });
    }
    if (visibleOpenings.length) {
      lines.push('VISIBLE WINDOWS & DOORS (strictly left-to-right in camera view — keep exact count, size, dividers, and pixel position):');
      visibleOpenings.forEach(function(o) { lines.push('- [' + o.screenPos + '] ' + o.name); });
    }
    if (visibleItems.length) {
      lines.push('VISIBLE FURNITURE & FIXTURES (left-to-right — keep in exact pixel locations):');
      visibleItems.forEach(function(it) {
        var extra = [];
        if (it.finDesc) extra.push(it.finDesc);
        if (it.shortDesc) extra.push(it.shortDesc);
        if (it.refIndex) extra.push('matches Reference Photo #' + it.refIndex);
        if (it.hasCustomPhoto) extra.push('preserve exact rug/photo pattern');
        lines.push('- [' + it.screenPos + '] ' + it.name + ' (' + it.dims + (extra.length ? ('; ' + extra.join('; ')) : '') + ')');
      });
    }
    if (referenceItems.length) {
      lines.push('CUSTOM ITEM REFERENCE PHOTO DIRECTIVES:');
      referenceItems.forEach(function(ri) {
        lines.push('- CUSTOM ITEM REFERENCE #' + ri.index + ': Render the 3D ' + ri.name + ' at [' + ri.screenPos + '] (' + ri.dims + ') as the EXACT piece shown in Reference Photo #' + ri.index + ' (' + ri.shortDescription + '), strictly matching its exact 3D footprint, orientation, and scale in the scene.');
      });
    }

    lastManifest = {
      manifestText: lines.join('\n'),
      referenceItems: referenceItems,
      structured: {
        roomType: room.isCustomRoom ? 'custom' : 'porch',
        mood: mood,
        moodLabel: moodLabels[mood] || moodLabels.studio,
        visibleWalls: visibleWalls,
        visibleOpenings: visibleOpenings,
        visibleItems: visibleItems,
        referenceItems: referenceItems
      }
    };
    return lastManifest;
  }

  TV.RenderEngine = {
    captureCleanFrame: captureCleanFrame,
    buildStructuralLockManifest: buildStructuralLockManifest,
    getLastCapture: function() { return lastCleanCapture; },
    getLastManifest: function() { return lastManifest; }
  };
})();
