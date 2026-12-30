(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.THREE || !TV.scene || !TV.camera) return;

  var THREE = TV.THREE;
  var scene = TV.scene;
  var camera = TV.camera;
  var dom = TV.dom;

  var measureRoot = new THREE.Group();
  measureRoot.name = 'measurements';
  scene.add(measureRoot);

  var linesGroup = new THREE.Group();
  var previewGroup = new THREE.Group();
  measureRoot.add(linesGroup);
  measureRoot.add(previewGroup);

  var measurements = []; // [{ id, a:[x,y,z], b:[x,y,z], distIn, clearance }]
  var showMeasurements = true;
  var measureMode = false;
  var startPoint = null;  // THREE.Vector3 when picking second point
  var hoverPoint = null;  // THREE.Vector3
  var nextMid = 1;
  var labelEls = [];      // [{ el, pos: Vector3 }]
  var previewLabelEl = null;

  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();
  var projVec = new THREE.Vector3();

  // ---- Feet & Inches Formatter (e.g. 3' 2-1/2" (38.5")) ----
  function formatFeetInches(totalIn) {
    var v = Math.max(0, Number(totalIn) || 0);
    var rounded8 = Math.round(v * 8) / 8;
    var ft = Math.floor(rounded8 / 12);
    var rem = rounded8 - ft * 12;
    var whole = Math.floor(rem);
    var eighths = Math.round((rem - whole) * 8);
    if (eighths === 8) { whole += 1; eighths = 0; }
    if (whole === 12) { ft += 1; whole = 0; }
    var fracStr = '';
    if (eighths > 0) {
      var gcd = function(a, b) { return b ? gcd(b, a % b) : a; };
      var g = gcd(eighths, 8);
      fracStr = (whole > 0 ? '-' : '') + (eighths / g) + '/' + (8 / g);
    }
    var inPart = (whole > 0 || !fracStr ? String(whole) : '') + fracStr + '"';
    var mainStr = ft > 0 ? (ft + "' " + inPart) : inPart;
    return mainStr + ' (' + v.toFixed(1).replace(/\.0$/, '') + '")';
  }

  function evaluateClearance(distIn, a, b) {
    // Only flag horizontal/floor-level spacing clearances (ignore tiny vertical thickness measurements < 3")
    var horiz = Math.hypot(b[0] - a[0], b[2] - a[2]);
    var vert = Math.abs(b[1] - a[1]);
    if (horiz < 3 || vert > horiz * 1.5) return null;
    if (distIn < 21) return { level: 'tight', text: '<21" fixture clearance', color: '#ef4444', hex: 0xef4444 };
    if (distIn < 30) return { level: 'warn', text: '<30" walkway clearance', color: '#f59e0b', hex: 0xf59e0b };
    return null;
  }

  // ---- Smart Magnetic 3D Snapping ----
  function collectSnapCandidates(refY) {
    var room = TV.room;
    var pts = [];
    var hw = room.HALF_W || 80.75;
    var hd = room.HALF_D || 70.875;
    var fy = room.floorY ? room.floorY(0) : 0;
    var yLevels = [fy, refY];

    // 1. Room corners & L-notch corners
    var corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    var cut = room.getCutoutRect ? room.getCutoutRect() : null;
    if (cut) {
      corners.push([cut.xMin, cut.zMin], [cut.xMax, cut.zMin], [cut.xMin, cut.zMax], [cut.xMax, cut.zMax]);
    }
    corners.forEach(function(c) {
      pts.push({ x: c[0], y: refY, z: c[1], kind: 'corner' });
    });

    // 2. Interior partition endpoints
    var parts = room.getPartitions ? room.getPartitions() : [];
    parts.forEach(function(pt) {
      if (pt.axis === 'x') {
        pts.push({ x: pt.start, y: refY, z: pt.pos, kind: 'partition' });
        pts.push({ x: pt.end, y: refY, z: pt.pos, kind: 'partition' });
      } else {
        pts.push({ x: pt.pos, y: refY, z: pt.start, kind: 'partition' });
        pts.push({ x: pt.pos, y: refY, z: pt.end, kind: 'partition' });
      }
    });

    // 3. Porch / Custom door & window jambs
    if (!room.isCustomRoom && room.doors) {
      pts.push({ x: room.doors.french.xLeft, y: refY, z: -hd, kind: 'jamb' });
      pts.push({ x: room.doors.french.xRight, y: refY, z: -hd, kind: 'jamb' });
      pts.push({ x: hw, y: refY, z: room.doors.masonite.zMin, kind: 'jamb' });
      pts.push({ x: hw, y: refY, z: room.doors.masonite.zMax, kind: 'jamb' });
    } else if (room.isCustomRoom && TV.getRoomSpec && room.getCustomWalls) {
      var rs = TV.getRoomSpec();
      var wMap = {};
      room.getCustomWalls().forEach(function(w) { wMap[w.name] = w; });
      (rs && Array.isArray(rs.openings) ? rs.openings : []).forEach(function(op) {
        var wm = wMap[op.wall];
        if (!wm) return;
        var tx = Math.cos(wm.rotY), tz = -Math.sin(wm.rotY);
        var ow = Number(op.w) || 32, off = Number(op.offset) || 0;
        pts.push({ x: wm.x + (off - ow / 2) * tx, y: refY, z: wm.z + (off - ow / 2) * tz, kind: 'jamb' });
        pts.push({ x: wm.x + (off + ow / 2) * tx, y: refY, z: wm.z + (off + ow / 2) * tz, kind: 'jamb' });
      });
    }

    // 4. Placed furniture / fixture bounding edges & corners
    var items = (TV.Planner && TV.Planner.getItems) ? TV.Planner.getItems() : [];
    items.forEach(function(it) {
      var rad = (it.rotY || 0) * Math.PI / 180;
      var hx = (it.w * Math.abs(Math.cos(rad)) + it.d * Math.abs(Math.sin(rad))) / 2;
      var hz = (it.w * Math.abs(Math.sin(rad)) + it.d * Math.abs(Math.cos(rad))) / 2;
      var cx = it.x || 0, cz = it.z || 0;
      pts.push(
        { x: cx - hx, y: refY, z: cz - hz, kind: 'fixture' },
        { x: cx + hx, y: refY, z: cz - hz, kind: 'fixture' },
        { x: cx - hx, y: refY, z: cz + hz, kind: 'fixture' },
        { x: cx + hx, y: refY, z: cz + hz, kind: 'fixture' },
        { x: cx, y: refY, z: cz - hz, kind: 'fixture' },
        { x: cx, y: refY, z: cz + hz, kind: 'fixture' },
        { x: cx - hx, y: refY, z: cz, kind: 'fixture' },
        { x: cx + hx, y: refY, z: cz, kind: 'fixture' }
      );
    });

    return pts;
  }

  function snapWorldPoint(pt) {
    var out = pt.clone();
    var room = TV.room;
    var snapTol = 6.0;
    var cands = collectSnapCandidates(out.y);
    var best = null, bestD = snapTol;

    for (var i = 0; i < cands.length; i++) {
      var d = Math.hypot(out.x - cands[i].x, out.z - cands[i].z);
      if (d < bestD) { bestD = d; best = cands[i]; }
    }
    if (best) {
      out.x = best.x;
      out.z = best.z;
      return { point: out, snapped: best.kind };
    }

    // Wall plane magnetic snap (outer walls + interior partitions)
    var b = room.getBounds();
    var snappedKind = null;
    if (Math.abs(out.x - b.xLeft) < snapTol) { out.x = b.xLeft; snappedKind = 'wall'; }
    else if (Math.abs(out.x - b.xRight) < snapTol) { out.x = b.xRight; snappedKind = 'wall'; }
    if (Math.abs(out.z - b.zHouse) < snapTol) { out.z = b.zHouse; snappedKind = 'wall'; }
    else if (Math.abs(out.z - b.zFront) < snapTol) { out.z = b.zFront; snappedKind = 'wall'; }

    var parts = room.getPartitions ? room.getPartitions() : [];
    parts.forEach(function(p) {
      if (p.axis === 'x' && out.x >= p.start - 4 && out.x <= p.end + 4 && Math.abs(out.z - p.pos) < snapTol) {
        out.z = p.pos; snappedKind = 'partition';
      } else if (p.axis === 'z' && out.z >= p.start - 4 && out.z <= p.end + 4 && Math.abs(out.x - p.pos) < snapTol) {
        out.x = p.pos; snappedKind = 'partition';
      }
    });

    // If picking 2nd point, gently lock Y to startPoint.y when within 8" for clean level floor/clearance lines
    if (startPoint && Math.abs(out.y - startPoint.y) < 10) {
      out.y = startPoint.y;
    }
    return { point: out, snapped: snappedKind };
  }

  function raycastScenePoint(cx, cy) {
    var rect = dom.getBoundingClientRect();
    ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    var targets = [];
    if (TV.groups) {
      if (TV.groups.furniture) targets.push(TV.groups.furniture);
      if (TV.room.isCustomRoom && TV.groups.customRoom) {
        targets.push(TV.groups.customRoom);
      } else {
        ['deck', 'plywood', 'house', 'posts', 'plates', 'headers', 'windows', 'bead', 'siding'].forEach(function(k) {
          if (TV.groups[k] && TV.groups[k].visible) targets.push(TV.groups[k]);
        });
      }
    }
    var hits = raycaster.intersectObjects(targets, true);
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      if (o.isMesh && !(o.userData && o.userData.noPick)) {
        var pt = hits[i].point.clone();
        // Lift slightly off floor so measurement lines never Z-fight with floor mesh
        var fy = TV.room.floorY ? TV.room.floorY(pt.x) : 0;
        if (Math.abs(pt.y - fy) < 2.5) pt.y = fy + 0.9;
        return snapWorldPoint(pt);
      }
    }

    // Fallback to floor plane
    var fy0 = TV.room.floorY ? TV.room.floorY(0) : 0;
    var plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(fy0 + 0.9));
    var hitPt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(plane, hitPt)) {
      return snapWorldPoint(hitPt);
    }
    return null;
  }

  // ---- Build 3D Measurement Lines & Ticks ----
  function clearGroup(grp) {
    while (grp.children.length > 0) {
      var c = grp.children.pop();
      c.traverse(function(n) {
        if (n.geometry) n.geometry.dispose();
        if (n.material) n.material.dispose();
      });
    }
  }

  function clearLabels() {
    labelEls.forEach(function(rec) { if (rec.el && rec.el.parentNode) rec.el.parentNode.removeChild(rec.el); });
    labelEls = [];
  }

  function addMeasureSegment(targetGrp, aArr, bArr, colorHex) {
    var va = new THREE.Vector3(aArr[0], aArr[1], aArr[2]);
    var vb = new THREE.Vector3(bArr[0], bArr[1], bArr[2]);
    var matLine = new THREE.LineBasicMaterial({ color: colorHex });
    targetGrp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([va, vb]), matLine));

    // Perpendicular end-cap ticks (4" wide)
    var dir = vb.clone().sub(va);
    var perp = new THREE.Vector3(-dir.z, 0, dir.x);
    if (perp.lengthSq() < 0.001) perp.set(1, 0, 0);
    perp.normalize().multiplyScalar(2.4);

    [va, vb].forEach(function(pt) {
      var t1 = pt.clone().add(perp), t2 = pt.clone().sub(perp);
      targetGrp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([t1, t2]), matLine));
      var dot = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), new THREE.MeshBasicMaterial({ color: colorHex }));
      dot.position.copy(pt);
      targetGrp.add(dot);
    });
  }

  function rebuildMeasurements() {
    clearGroup(linesGroup);
    clearLabels();
    measureRoot.visible = showMeasurements || measureMode;
    linesGroup.visible = showMeasurements;
    var host = document.getElementById('labels-layer');

    measurements.forEach(function(m) {
      var clr = m.clearance ? m.clearance.hex : 0x38bdf8;
      addMeasureSegment(linesGroup, m.a, m.b, clr);
      if (host) {
        var el = document.createElement('div');
        el.className = 'lbl-dim';
        el.style.background = m.clearance ? (m.clearance.level === 'tight' ? '#fee2e2' : '#fef3c7') : '#0f172a';
        el.style.color = m.clearance ? '#0f172a' : '#7dd3fc';
        el.style.border = '1px solid ' + (m.clearance ? m.clearance.color : '#38bdf8');
        el.style.fontWeight = '700';
        el.style.padding = '2px 6px';
        el.textContent = formatFeetInches(m.distIn) + (m.clearance ? (' ⚠') : '');
        host.appendChild(el);
        labelEls.push({
          el: el,
          pos: new THREE.Vector3((m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2 + 2.5, (m.a[2] + m.b[2]) / 2)
        });
      }
    });
    renderMeasureHud();
  }

  function rebuildPreview() {
    clearGroup(previewGroup);
    if (!previewLabelEl) {
      var host = document.getElementById('labels-layer');
      if (host) {
        previewLabelEl = document.createElement('div');
        previewLabelEl.className = 'lbl-dim';
        previewLabelEl.style.background = '#0284c7';
        previewLabelEl.style.color = '#ffffff';
        previewLabelEl.style.border = '1px solid #bae6fd';
        previewLabelEl.style.display = 'none';
        host.appendChild(previewLabelEl);
      }
    }
    if (!measureMode || !hoverPoint) {
      if (previewLabelEl) previewLabelEl.style.display = 'none';
      return;
    }
    var dot = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 10), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
    dot.position.copy(hoverPoint);
    previewGroup.add(dot);

    if (startPoint) {
      addMeasureSegment(previewGroup, [startPoint.x, startPoint.y, startPoint.z], [hoverPoint.x, hoverPoint.y, hoverPoint.z], 0x22d3ee);
      var dist = startPoint.distanceTo(hoverPoint);
      if (previewLabelEl) {
        previewLabelEl.textContent = formatFeetInches(dist);
        previewLabelEl.style.display = 'block';
      }
      var liveEl = document.getElementById('meas-live-readout');
      if (liveEl) liveEl.textContent = 'Live: ' + formatFeetInches(dist);
    } else if (previewLabelEl) {
      previewLabelEl.style.display = 'none';
    }
  }

  // ---- Project Floating Measurement Labels Each Frame ----
  function tickLabels() {
    requestAnimationFrame(tickLabels);
    var w = dom.clientWidth, h = dom.clientHeight;
    var vis = showMeasurements && measureRoot.visible;
    for (var i = 0; i < labelEls.length; i++) {
      var rec = labelEls[i];
      if (!vis) { rec.el.style.display = 'none'; continue; }
      projVec.copy(rec.pos).project(camera);
      if (projVec.z < 1 && projVec.z > -1) {
        rec.el.style.display = 'block';
        rec.el.style.left = ((projVec.x * 0.5 + 0.5) * w) + 'px';
        rec.el.style.top = ((-projVec.y * 0.5 + 0.5) * h) + 'px';
      } else {
        rec.el.style.display = 'none';
      }
    }
    if (previewLabelEl && measureMode && startPoint && hoverPoint) {
      var mid = startPoint.clone().add(hoverPoint).multiplyScalar(0.5);
      mid.y += 3.0;
      projVec.copy(mid).project(camera);
      if (projVec.z < 1 && projVec.z > -1) {
        previewLabelEl.style.display = 'block';
        previewLabelEl.style.left = ((projVec.x * 0.5 + 0.5) * w) + 'px';
        previewLabelEl.style.top = ((-projVec.y * 0.5 + 0.5) * h) + 'px';
      } else {
        previewLabelEl.style.display = 'none';
      }
    }
  }
  tickLabels();

  // ---- Floating Measure HUD (#measure-hud) ----
  function renderMeasureHud() {
    var hud = document.getElementById('measure-hud');
    var btn = document.getElementById('btn-measure-mode');
    if (btn) {
      btn.classList.toggle('highlight', measureMode);
      btn.innerHTML = measureMode ? '📏<span class="cam-lbl"> Measuring (Done)</span>' : '📏<span class="cam-lbl"> Measure</span>';
    }
    if (!hud) return;
    if (!measureMode && !measurements.length) {
      hud.classList.remove('show');
      return;
    }
    if (measureMode) hud.classList.add('show');

    var listHtml = measurements.length
      ? measurements.map(function(m, idx) {
          var badge = m.clearance
            ? '<div style="font-size:9.5px;color:' + m.clearance.color + ';font-weight:600;">⚠ ' + m.clearance.text + '</div>'
            : '';
          return (
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:4px 6px;border-radius:5px;background:rgba(15,23,42,0.55);border:1px solid var(--panel-border);margin-bottom:4px;">' +
              '<div>' +
                '<div style="font-size:11px;font-weight:700;color:#e0f2fe;">#' + (idx + 1) + ': ' + formatFeetInches(m.distIn) + '</div>' +
                badge +
              '</div>' +
              '<button class="mini-btn danger meas-del" data-mid="' + m.id + '" style="flex:0 0 auto;padding:1px 6px;">×</button>' +
            '</div>'
          );
        }).join('')
      : '<div style="font-size:10.5px;color:var(--muted);">No tape lines dropped yet.</div>';

    hud.innerHTML =
      '<button class="close-ins" id="meas-hud-close" title="Close HUD">×</button>' +
      '<h4>📏 3D Tape-Measure &amp; Clearance</h4>' +
      (measureMode
        ? '<div id="meas-live-readout" style="font-size:10.5px;color:#7dd3fc;margin-bottom:6px;">' +
            (startPoint ? 'Tap Point 2 in 3D to finish line...' : 'Tap Point 1 in 3D (snaps to corners, walls &amp; fixtures)') +
          '</div>'
        : '') +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;">' +
        '<label class="toggle-row" style="font-size:10.5px;padding:0;"><input type="checkbox" id="meas-show-cb"' + (showMeasurements ? ' checked' : '') + ' />Show lines</label>' +
        (measurements.length ? '<button class="mini-btn danger" id="meas-clear-btn" style="flex:0 0 auto;padding:2px 7px;font-size:10px;">Clear All</button>' : '') +
      '</div>' +
      '<div id="meas-list" style="max-height:170px;overflow-y:auto;">' + listHtml + '</div>';

    document.getElementById('meas-hud-close').onclick = function() {
      setMode(false);
      hud.classList.remove('show');
    };
    document.getElementById('meas-show-cb').onchange = function() {
      showMeasurements = this.checked;
      linesGroup.visible = showMeasurements;
    };
    var clr = document.getElementById('meas-clear-btn');
    if (clr) clr.onclick = clearAll;
    hud.querySelectorAll('.meas-del').forEach(function(b) {
      b.onclick = function() { removeMeasurement(this.getAttribute('data-mid')); };
    });
  }

  // ---- CRUD + Persistence Hook ----
  function notifyChanged() {
    if (TV.Projects && TV.Projects.scheduleAutoSave) TV.Projects.scheduleAutoSave();
  }

  function addMeasurement(aArr, bArr, silent) {
    var dx = bArr[0] - aArr[0], dy = bArr[1] - aArr[1], dz = bArr[2] - aArr[2];
    var distIn = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (distIn < 0.5) return null;
    var rec = {
      id: 'm-' + (nextMid++),
      a: [+aArr[0].toFixed(2), +aArr[1].toFixed(2), +aArr[2].toFixed(2)],
      b: [+bArr[0].toFixed(2), +bArr[1].toFixed(2), +bArr[2].toFixed(2)],
      distIn: +distIn.toFixed(2),
      clearance: evaluateClearance(distIn, aArr, bArr)
    };
    measurements.push(rec);
    rebuildMeasurements();
    if (!silent) {
      notifyChanged();
      if (TV.showToast) TV.showToast('Measured ' + formatFeetInches(distIn));
    }
    return rec;
  }

  function removeMeasurement(id) {
    measurements = measurements.filter(function(m) { return m.id !== id; });
    rebuildMeasurements();
    notifyChanged();
  }

  function clearAll() {
    measurements = [];
    startPoint = null;
    rebuildPreview();
    rebuildMeasurements();
    notifyChanged();
  }

  function setMode(on) {
    measureMode = !!on;
    startPoint = null;
    hoverPoint = null;
    rebuildPreview();
    if (measureMode) {
      showMeasurements = true;
      linesGroup.visible = true;
      measureRoot.visible = true;
      if (TV.hideFramingInspector) TV.hideFramingInspector();
      if (TV.Planner && TV.Planner.selectItem) TV.Planner.selectItem(null);
      if (TV.RoomEditor && TV.RoomEditor.clearSelection) TV.RoomEditor.clearSelection();
      if (TV.showToast) TV.showToast('Measure Mode ON: tap 2 points in 3D');
    }
    renderMeasureHud();
  }

  // ---- Pointer / Touch Hook (highest priority ONLY when measureMode is active) ----
  if (TV.pointerHooks) {
    TV.pointerHooks.unshift({
      onDown: function(cx, cy) {
        if (!measureMode) return false;
        var res = raycastScenePoint(cx, cy);
        if (!res) return true;
        if (!startPoint) {
          startPoint = res.point.clone();
          hoverPoint = res.point.clone();
          rebuildPreview();
          renderMeasureHud();
        } else {
          addMeasurement([startPoint.x, startPoint.y, startPoint.z], [res.point.x, res.point.y, res.point.z], false);
          startPoint = null;
          hoverPoint = null;
          rebuildPreview();
          renderMeasureHud();
        }
        return true;
      },
      onMove: function() {},
      onUp: function() {}
    });
  }

  // Live hover rubber-band preview on desktop mousemove
  dom.addEventListener('mousemove', function(e) {
    if (!measureMode) return;
    var res = raycastScenePoint(e.clientX, e.clientY);
    if (res) {
      hoverPoint = res.point;
      rebuildPreview();
    }
  });

  // Escape key cancels in-progress point or exits measure mode
  window.addEventListener('keydown', function(e) {
    if (e.key === 'Escape' && measureMode) {
      if (startPoint) { startPoint = null; rebuildPreview(); renderMeasureHud(); }
      else setMode(false);
    }
  });

  var toggleBtn = document.getElementById('btn-measure-mode');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', function() { setMode(!measureMode); });
  }

  function exportState() {
    return {
      show: showMeasurements,
      lines: measurements.map(function(m) {
        return { id: m.id, a: m.a, b: m.b, distIn: m.distIn };
      })
    };
  }

  function loadState(st) {
    st = st || {};
    startPoint = null;
    hoverPoint = null;
    showMeasurements = st.show !== false;
    measurements = [];
    if (Array.isArray(st.lines)) {
      st.lines.forEach(function(ln) {
        if (!ln || !Array.isArray(ln.a) || !Array.isArray(ln.b)) return;
        var m = String(ln.id || '').match(/(\d+)$/);
        if (m) nextMid = Math.max(nextMid, parseInt(m[1], 10) + 1);
        var dx = ln.b[0] - ln.a[0], dy = ln.b[1] - ln.a[1], dz = ln.b[2] - ln.a[2];
        var d = Number(ln.distIn) || Math.sqrt(dx * dx + dy * dy + dz * dz);
        measurements.push({
          id: ln.id || ('m-' + (nextMid++)),
          a: [Number(ln.a[0]) || 0, Number(ln.a[1]) || 0, Number(ln.a[2]) || 0],
          b: [Number(ln.b[0]) || 0, Number(ln.b[1]) || 0, Number(ln.b[2]) || 0],
          distIn: +d.toFixed(2),
          clearance: evaluateClearance(d, ln.a, ln.b)
        });
      });
    }
    rebuildPreview();
    rebuildMeasurements();
  }

  TV.Measure = {
    setMode: setMode,
    isMode: function() { return measureMode; },
    addMeasurement: addMeasurement,
    removeMeasurement: removeMeasurement,
    clearAll: clearAll,
    setVisible: function(v) { showMeasurements = !!v; linesGroup.visible = showMeasurements; renderMeasureHud(); },
    isVisible: function() { return showMeasurements; },
    getMeasurements: function() { return JSON.parse(JSON.stringify(measurements)); },
    formatFeetInches: formatFeetInches,
    exportState: exportState,
    loadState: loadState
  };

  // Defensive hydration if Projects already loaded before measure-tool.js
  if (TV.Projects && TV.Projects.getActiveProject) {
    var ap = TV.Projects.getActiveProject();
    if (ap && ap.measurements) loadState(ap.measurements);
  }
})();
