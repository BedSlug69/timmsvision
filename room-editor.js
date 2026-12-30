(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV) return;

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function defaultSpec() {
    return {
      w: 144, d: 120, h: 96,
      shape: 'rectangle',
      cutout: { corner: 'back-right', w: 54, d: 48 },
      wallMaterial: 'paint',
      wallColor: '#e9e6df',
      trimColor: '#ffffff',
      floorType: 'hardwood',
      floorColor: '',
      accentWall: null,
      openings: [],
      partitions: [],
      zones: []
    };
  }

  var FLOOR_GROUPS = [
    { label: 'Wood & Plank', items: [
      ['hardwood', 'True Solid Hardwood (Oak)'],
      ['wide-plank', 'Wide-Plank Engineered Wood'],
      ['herringbone', 'Herringbone Parquet Wood'],
      ['lvp', 'LVP (Luxury Vinyl Plank)'],
      ['laminate', 'Laminate Wood Flooring'],
      ['bamboo', 'Natural Bamboo Strips']
    ]},
    { label: 'Carpet', items: [
      ['carpet', 'Plush Carpet'],
      ['berber', 'Berber / Loop Carpet']
    ]},
    { label: 'Tile & Stone', items: [
      ['tile', 'Ceramic Square Tile (12")'],
      ['large-tile', 'Large-Format Porcelain (24")'],
      ['checkerboard', 'Classic Checkerboard Tile'],
      ['stone', 'Natural Slate / Flagstone'],
      ['terrazzo', 'Speckled Terrazzo']
    ]},
    { label: 'Utility & Porch', items: [
      ['concrete', 'Polished Concrete'],
      ['plywood', 'Staggered Plywood / Porch Flooring']
    ]}
  ];

  var WALL_GROUPS = [
    { label: 'Paint & Plaster', items: [
      ['paint', 'Matte Painted Drywall'],
      ['plaster', 'Venetian Plaster / Limewash']
    ]},
    { label: 'Wallpaper & Woven Coverings', items: [
      ['grasscloth', 'Natural Woven Grasscloth'],
      ['linen', 'Woven Linen / Fabric'],
      ['wallpaper-stripe', 'Classic Stripe Wallpaper'],
      ['wallpaper-botanical', 'Botanical / Leaf Wallpaper'],
      ['wallpaper-geo', 'Geometric / Art Deco Wallpaper']
    ]},
    { label: 'Wood Paneling & Millwork', items: [
      ['shiplap', 'Horizontal Shiplap Boards'],
      ['beadboard', 'Continuous Interior Beadboard'],
      ['wainscoting', 'Picture-Frame Wainscoting'],
      ['board-batten', 'Vertical Board & Batten'],
      ['wood-slat', 'Acoustic Vertical Wood Slats']
    ]},
    { label: 'Masonry & Stone', items: [
      ['brick', 'Exposed Brick'],
      ['stone-veneer', 'Stacked Stone Veneer']
    ]}
  ];

  function groupedOptionsHtml(groups, selected) {
    return groups.map(function(g) {
      return '<optgroup label="' + escHtml(g.label) + '">' +
        g.items.map(function(it) {
          return '<option value="' + it[0] + '"' + (selected === it[0] ? ' selected' : '') + '>' + escHtml(it[1]) + '</option>';
        }).join('') +
      '</optgroup>';
    }).join('');
  }

  function getFullSpec() {
    var cur = TV.getRoomSpec ? TV.getRoomSpec() : null;
    if (!cur) return null;
    var base = defaultSpec();
    var merged = Object.assign({}, base, cur);
    if (!merged.cutout || typeof merged.cutout !== 'object') {
      merged.cutout = { corner: 'back-right', w: Math.round((merged.w || 144) * 0.38), d: Math.round((merged.d || 120) * 0.4) };
    }
    if (!Array.isArray(merged.openings)) merged.openings = [];
    if (!Array.isArray(merged.partitions)) merged.partitions = [];
    if (!Array.isArray(merged.zones)) merged.zones = [];
    return merged;
  }

  function getSpec() {
    var full = getFullSpec();
    if (!full) return null;
    var MR = TV.MultiRoom;
    if (MR && MR.isMultiRoom(full)) {
      var rooms = MR.normalizeRooms(full);
      var act = MR.getActiveRoom(full);
      var view = Object.assign({}, defaultSpec(), act);
      if (!view.cutout || typeof view.cutout !== 'object') {
        view.cutout = { corner: 'back-right', w: Math.round((view.w || 144) * 0.38), d: Math.round((view.d || 120) * 0.4) };
      }
      view.constructionStack = full.constructionStack;
      view._fullSpec = full;
      view._rooms = rooms;
      return view;
    }
    return full;
  }

  function mergeActiveViewIntoFull(specView) {
    var MR = TV.MultiRoom;
    if (MR && specView && specView._fullSpec && MR.isMultiRoom(specView._fullSpec)) {
      var full = JSON.parse(JSON.stringify(specView._fullSpec));
      var rooms = MR.normalizeRooms(full);
      var aid = MR.getActiveRoomId(full);
      var cleanRoom = Object.assign({}, specView);
      delete cleanRoom._fullSpec;
      delete cleanRoom._rooms;
      delete cleanRoom.constructionStack;
      for (var i = 0; i < rooms.length; i++) {
        if (rooms[i].id === aid) {
          rooms[i] = Object.assign({}, rooms[i], cleanRoom);
          // If this room is attached to another room and resized, keep its attached edge welded!
          if (rooms[i].attachedTo && i > 0) {
            var att = rooms[i].attachedTo;
            var host = rooms.filter(function(r) { return r.id === att.roomId; })[0];
            if (host) {
              var nextPos = MR.computeAttachedOrigin(host, att.side, rooms[i].w, rooms[i].d, att.align || 'center', att.slideOffset || 0);
              rooms[i].x = nextPos.x;
              rooms[i].z = nextPos.z;
            }
          }
          break;
        }
      }
      full.rooms = rooms;
      full.constructionStack = specView.constructionStack || full.constructionStack;
      MR.syncRootToSpec(full);
      return full;
    }
    return specView;
  }

  function commitSpec(spec, rerender, historyLabel) {
    if (!TV.updateCustomRoomSpec) return;
    var toSave = mergeActiveViewIntoFull(spec);
    TV.updateCustomRoomSpec(toSave);
    if (TV.Planner && TV.Planner.reclampAll) TV.Planner.reclampAll();
    if (TV.History && TV.History.commit && !(TV.History.isRestoring && TV.History.isRestoring())) {
      TV.History.commit(historyLabel || 'Edit Room');
    }
    if (rerender) renderEditor();
    syncEditSelectionVisuals();
  }

  function previewSpec(spec) {
    if (!TV.previewCustomRoomSpec) return;
    TV.previewCustomRoomSpec(mergeActiveViewIntoFull(spec));
  }

  function openAddRoomModal() {
    var modal = document.getElementById('profile-modal');
    var MR = TV.MultiRoom;
    var full = getFullSpec();
    if (!modal || !MR || !full) return;
    var rooms = MR.normalizeRooms(full);
    if (rooms.length >= MR.MAX_ROOMS) {
      if (TV.showToast) TV.showToast('Max ' + MR.MAX_ROOMS + ' connected rooms reached.');
      return;
    }
    var host = MR.getActiveRoom(full);
    var preset = MR.ROOM_PRESETS[0];
    var state = {
      name: preset.label,
      w: preset.w,
      d: preset.d,
      floorType: preset.floorType,
      wallColor: preset.wallColor,
      side: 'east',
      align: 'center',
      slide: 0,
      doorType: 'door'
    };

    function renderAddModal() {
      var pos = MR.computeAttachedOrigin(host, state.side, state.w, state.d, state.align, state.slide);
      var clash = MR.findOverlap(rooms, { x: pos.x, z: pos.z, w: state.w, d: state.d }, null);
      var statusHtml = clash
        ? '<div class="warn-pill severe" style="margin:6px 0;font-size:11px;">⚠️ Overlaps with <strong>' + escHtml(clash.name) + '</strong> — pick another wall, slide offset, or smaller size.</div>'
        : '<div style="margin:6px 0;padding:5px 8px;border-radius:6px;background:rgba(34,197,94,0.14);border:1px solid rgba(34,197,94,0.35);font-size:11px;color:#86efac;">✓ Ready to weld onto ' + escHtml(host.name) + '\'s ' + state.side.toUpperCase() + ' wall</div>';

      modal.innerHTML =
        '<div class="modal-card" style="width:min(460px,95vw);max-height:92vh;overflow:auto;">' +
          '<div class="modal-head">' +
            '<h3>➕ Add Adjacent Room</h3>' +
            '<button class="icon-btn" id="mr-add-close">✕</button>' +
          '</div>' +
          '<div style="font-size:11px;color:var(--muted);margin-bottom:8px;">Attaching to: <strong style="color:var(--text);">' + escHtml(host.name) + '</strong> (' + Math.round(host.w) + '"×' + Math.round(host.d) + '")</div>' +
          '<div class="door-cfg-row"><label>Room Preset</label>' +
            '<select class="select-input" id="mr-preset">' +
              MR.ROOM_PRESETS.map(function(p) {
                return '<option value="' + p.id + '"' + (p.label === state.name ? ' selected' : '') + '>' + escHtml(p.label) + ' (' + Math.round(p.w / 12) + '\'×' + Math.round(p.d / 12) + '\')</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="door-cfg-row"><label>Room Name</label>' +
            '<input type="text" class="text-input" id="mr-name" value="' + escHtml(state.name) + '" />' +
          '</div>' +
          '<div class="door-cfg-row"><label>Attach to Wall</label>' +
            '<select class="select-input" id="mr-side">' +
              '<option value="east"' + (state.side === 'east' ? ' selected' : '') + '>East (Right +X)</option>' +
              '<option value="west"' + (state.side === 'west' ? ' selected' : '') + '>West (Left -X)</option>' +
              '<option value="north"' + (state.side === 'north' ? ' selected' : '') + '>North (Back -Z)</option>' +
              '<option value="south"' + (state.side === 'south' ? ' selected' : '') + '>South (Front +Z)</option>' +
            '</select>' +
          '</div>' +
          '<div class="dim-grid" style="grid-template-columns:1fr 1fr;">' +
            '<div class="dim-field">Width (in)<input type="number" id="mr-w" value="' + state.w + '" min="36" max="360" step="6" /></div>' +
            '<div class="dim-field">Depth (in)<input type="number" id="mr-d" value="' + state.d + '" min="36" max="360" step="6" /></div>' +
          '</div>' +
          '<div class="dim-grid" style="grid-template-columns:1fr 1fr;">' +
            '<div class="dim-field">Alignment' +
              '<select class="select-input" id="mr-align" style="margin-top:2px;">' +
                '<option value="center"' + (state.align === 'center' ? ' selected' : '') + '>Center</option>' +
                '<option value="start"' + (state.align === 'start' ? ' selected' : '') + '>Align Start</option>' +
                '<option value="end"' + (state.align === 'end' ? ' selected' : '') + '>Align End</option>' +
              '</select>' +
            '</div>' +
            '<div class="dim-field">Slide Offset"<input type="number" id="mr-slide" value="' + state.slide + '" min="-180" max="180" step="6" /></div>' +
          '</div>' +
          '<div class="door-cfg-row"><label>Shared Wall Opening</label>' +
            '<select class="select-input" id="mr-door">' +
              '<option value="door"' + (state.doorType === 'door' ? ' selected' : '') + '>Standard Pass-Through Door (30")</option>' +
              '<option value="pocket-door"' + (state.doorType === 'pocket-door' ? ' selected' : '') + '>Pocket Door (30")</option>' +
              '<option value="archway"' + (state.doorType === 'archway' ? ' selected' : '') + '>Open Archway (48")</option>' +
              '<option value="none"' + (state.doorType === 'none' ? ' selected' : '') + '>Solid Welded Wall (Add Opening Later)</option>' +
            '</select>' +
          '</div>' +
          statusHtml +
          '<div class="mini-row" style="margin-top:8px;">' +
            '<button class="mini-btn primary" id="mr-confirm"' + (clash ? ' disabled' : '') + '>+ Weld &amp; Add Room</button>' +
          '</div>' +
        '</div>';

      modal.classList.add('show');
      document.getElementById('mr-add-close').onclick = function() { modal.classList.remove('show'); };
      document.getElementById('mr-preset').onchange = function() {
        var pr = MR.ROOM_PRESETS.filter(function(p) { return p.id === this.value; }.bind(this))[0];
        if (pr) {
          state.name = pr.label; state.w = pr.w; state.d = pr.d;
          state.floorType = pr.floorType; state.wallColor = pr.wallColor;
          renderAddModal();
        }
      };
      document.getElementById('mr-name').oninput = function() { state.name = this.value; };
      document.getElementById('mr-side').onchange = function() { state.side = this.value; renderAddModal(); };
      document.getElementById('mr-w').onchange = function() { state.w = Math.max(36, Math.min(360, Number(this.value) || 72)); renderAddModal(); };
      document.getElementById('mr-d').onchange = function() { state.d = Math.max(36, Math.min(360, Number(this.value) || 72)); renderAddModal(); };
      document.getElementById('mr-align').onchange = function() { state.align = this.value; renderAddModal(); };
      document.getElementById('mr-slide').onchange = function() { state.slide = Number(this.value) || 0; renderAddModal(); };
      document.getElementById('mr-door').onchange = function() { state.doorType = this.value; };
      document.getElementById('mr-confirm').onclick = function() {
        if (clash) return;
        var nextFull = JSON.parse(JSON.stringify(full));
        var nextRooms = MR.normalizeRooms(nextFull);
        var newId = 'room-' + Date.now();
        var oppWall = state.side === 'east' ? 'left' : state.side === 'west' ? 'right' : state.side === 'north' ? 'front' : 'back';
        var initOpenings = [];
        if (state.doorType && state.doorType !== 'none') {
          initOpenings.push({
            wall: oppWall,
            type: state.doorType,
            offset: 0,
            w: state.doorType === 'archway' ? 48 : 30,
            h: 80,
            sillY: 0,
            swing: 'in',
            hinge: 'left'
          });
        }
        var isWetFloor = ['tile', 'large-tile', 'stone', 'checkerboard', 'terrazzo'].indexOf(state.floorType || '') >= 0;
        nextRooms.push({
          id: newId,
          name: (state.name || 'Adjacent Room').trim().slice(0, 36),
          x: pos.x, z: pos.z,
          w: state.w, d: state.d, h: host.h || 96,
          shape: 'rectangle', cutout: null,
          wallMaterial: 'paint', wallColor: state.wallColor || '#ece8e0', wallSwatch: null,
          floorType: state.floorType || 'hardwood', floorColor: '', floorSwatch: null,
          underlayment: isWetFloor ? 'ditra' : 'none',
          wallSubstrate: isWetFloor ? 'greenboard' : 'drywall-12',
          wallSubstrateOverrides: {},
          trimColor: host.trimColor || '#ffffff', trimFinishes: host.trimFinishes ? JSON.parse(JSON.stringify(host.trimFinishes)) : null,
          accentWall: null,
          openings: initOpenings,
          partitions: [],
          zones: [],
          attachedTo: { roomId: host.id, side: state.side, align: state.align, slideOffset: state.slide }
        });
        nextFull.rooms = nextRooms;
        nextFull.activeRoomId = newId;
        MR.syncRootToSpec(nextFull);
        modal.classList.remove('show');
        TV.updateCustomRoomSpec(nextFull);
        if (TV.Planner && TV.Planner.reclampAll) TV.Planner.reclampAll();
        renderEditor();
        if (TV.showToast) TV.showToast('Added "' + state.name + '" welded to ' + host.name + '!');
      };
    }
    renderAddModal();
  }

  function applyLayersFast(spec, rerender) {
    if (!spec || !TV.applyConstructionLayers) return;
    TV.applyConstructionLayers(spec.constructionStack);
    syncCustomStageBar(spec.constructionStack && spec.constructionStack.stage);
    if (TV.Projects && TV.Projects.scheduleAutoSave) TV.Projects.scheduleAutoSave();
    if (rerender) renderEditor();
  }

  function syncCustomStageBar(stageKey) {
    var bar = document.getElementById('custom-stage-bar');
    if (!bar) return;
    var activeKey = stageKey || 'finished';
    bar.querySelectorAll('[data-cs-stage]').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-cs-stage') === activeKey);
    });
  }

  function bindCustomStageBarOnce() {
    var bar = document.getElementById('custom-stage-bar');
    if (!bar || bar.dataset.csBound) return;
    bar.dataset.csBound = '1';
    bar.addEventListener('click', function(e) {
      var btn = e.target.closest('[data-cs-stage]');
      if (!btn || !TV.ConstructionStack) return;
      var s = getSpec(); if (!s) return;
      s.constructionStack = TV.ConstructionStack.applyStagePreset(s.constructionStack, btn.getAttribute('data-cs-stage'));
      applyLayersFast(s, true);
    });
  }

  function swatchControlHtml(idPrefix, label, swatch) {
    var has = !!(swatch && swatch.img);
    var sc = Math.round(Number(swatch && swatch.scale) || 24);
    return (
      '<div style="margin:5px 0 7px;padding:6px;border-radius:6px;background:rgba(15,23,42,0.5);border:1px solid var(--panel-border);">' +
        '<div style="display:flex;align-items:center;gap:6px;justify-content:space-between;">' +
          '<span style="font-size:10.5px;color:var(--muted);display:flex;align-items:center;gap:5px;">' +
            (has ? '<span class="swatch-chip" style="background-image:url(\'' + swatch.img + '\');"></span>' : '') +
            escHtml(label) + (has ? ' <strong style="color:#86efac;">Custom</strong>' : '') +
          '</span>' +
          '<div style="display:flex;gap:4px;">' +
            '<button class="mini-btn" id="' + idPrefix + '-up" style="flex:0 0 auto;padding:2px 7px;font-size:10.5px;">📷 ' + (has ? 'Replace' : 'Upload Swatch') + '</button>' +
            (has ? '<button class="mini-btn danger" id="' + idPrefix + '-clr" style="flex:0 0 auto;padding:2px 6px;font-size:10.5px;" title="Reset to built-in">Reset</button>' : '') +
          '</div>' +
          '<input type="file" id="' + idPrefix + '-file" accept="image/*" style="display:none;" />' +
        '</div>' +
        (has
          ? '<div class="slider-row" style="margin-top:5px;">Tile Scale: <span id="' + idPrefix + '-scv">' + sc + '"</span>' +
              '<input type="range" id="' + idPrefix + '-sc" min="6" max="96" step="2" value="' + sc + '" />' +
            '</div>'
          : '') +
      '</div>'
    );
  }

  function bindSwatchControl(idPrefix, getTargetSwatch, setTargetSwatch) {
    var upBtn = document.getElementById(idPrefix + '-up');
    var fileInp = document.getElementById(idPrefix + '-file');
    var clrBtn = document.getElementById(idPrefix + '-clr');
    var scInp = document.getElementById(idPrefix + '-sc');
    if (upBtn && fileInp) {
      upBtn.onclick = function() { fileInp.click(); };
      fileInp.onchange = function() {
        var f = this.files && this.files[0];
        this.value = '';
        if (!f || !TV.compressImageFile) return;
        TV.compressImageFile(f, 512, 0.78).then(function(dataUrl) {
          var s = getSpec(); if (!s) return;
          var cur = getTargetSwatch(s) || {};
          setTargetSwatch(s, { img: dataUrl, scale: Number(cur.scale) || 24 });
          commitSpec(s, true);
          if (TV.showToast) TV.showToast('Applied custom photo swatch!');
        }).catch(function(err) {
          if (TV.showToast) TV.showToast(err && err.message ? err.message : 'Could not load swatch image');
        });
      };
    }
    if (clrBtn) {
      clrBtn.onclick = function() {
        var s = getSpec(); if (!s) return;
        setTargetSwatch(s, null);
        commitSpec(s, true);
      };
    }
    if (scInp) {
      scInp.oninput = function() {
        var val = Number(this.value) || 24;
        var lbl = document.getElementById(idPrefix + '-scv');
        if (lbl) lbl.textContent = val + '"';
        var s = getSpec(); if (!s) return;
        var cur = getTargetSwatch(s);
        if (!cur || !cur.img) return;
        setTargetSwatch(s, { img: cur.img, scale: val });
        if (TV.previewCustomRoomSpec) previewSpec(s);
      };
      scInp.onchange = function() {
        var val = Number(this.value) || 24;
        var s = getSpec(); if (!s) return;
        var cur = getTargetSwatch(s);
        if (!cur || !cur.img) return;
        setTargetSwatch(s, { img: cur.img, scale: val });
        commitSpec(s, false);
      };
    }
  }

  function wallOptionsHtml(selected, isL) {
    var opts = [
      ['back', 'Back Wall (-Z)'],
      ['front', 'Front Wall (+Z)'],
      ['left', 'Left Wall (-X)'],
      ['right', 'Right Wall (+X)']
    ];
    if (isL) {
      opts.push(['cut-x', 'L-Notch Front/Back']);
      opts.push(['cut-z', 'L-Notch Left/Right']);
    }
    return opts.map(function(o) {
      return '<option value="' + o[0] + '"' + (selected === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('');
  }

  function renderEditor() {
    var host = document.getElementById('custom-room-editor');
    if (!host) return;
    var spec = getSpec();
    if (!spec) {
      host.innerHTML = '';
      return;
    }

    var isL = spec.shape === 'l-shape';
    var accWall = (spec.accentWall && spec.accentWall.wall) ? spec.accentWall.wall : 'none';
    var accCol = (spec.accentWall && spec.accentWall.color) ? spec.accentWall.color : '#334155';
    var accMat = (spec.accentWall && spec.accentWall.material) ? spec.accentWall.material : (spec.wallMaterial || 'paint');
    var floorDefaults = {
      hardwood: '#9a683a', 'wide-plank': '#8b623d', herringbone: '#a47449',
      lvp: '#a89784', laminate: '#b38b62', bamboo: '#d4b47c',
      carpet: '#d8d2c7', berber: '#cec5b6',
      tile: '#e2e8f0', 'large-tile': '#d6dce3', checkerboard: '#f1f5f9',
      stone: '#7c828a', terrazzo: '#e6e1d6', concrete: '#94a3b8', plywood: '#c49a6c'
    };
    var defaultFloorHex = floorDefaults[spec.floorType] || '#9a683a';
    var floorHex = /^#[0-9a-fA-F]{6}$/.test(String(spec.floorColor || '')) ? spec.floorColor : defaultFloorHex;

    var openingsHtml = spec.openings.length
      ? spec.openings.map(function(op, idx) {
          var isWin = op.type === 'window';
          return (
            '<div class="proj-card" data-op-idx="' + idx + '" style="margin-bottom:6px;padding:7px;">' +
              '<div style="display:flex;gap:4px;align-items:center;margin-bottom:5px;">' +
                '<select class="select-input op-type" style="flex:1;padding:3px 5px;font-size:11px;">' +
                  '<option value="window"' + (op.type === 'window' ? ' selected' : '') + '>Window</option>' +
                  '<option value="door"' + (op.type === 'door' ? ' selected' : '') + '>Door</option>' +
                  '<option value="pocket-door"' + (op.type === 'pocket-door' ? ' selected' : '') + '>Pocket Door</option>' +
                  '<option value="french-door"' + (op.type === 'french-door' ? ' selected' : '') + '>French Door</option>' +
                  '<option value="archway"' + (op.type === 'archway' ? ' selected' : '') + '>Archway</option>' +
                '</select>' +
                '<select class="select-input op-wall" style="flex:1;padding:3px 5px;font-size:11px;">' +
                  wallOptionsHtml(op.wall, isL) +
                '</select>' +
                '<button class="mini-btn danger op-del" style="flex:0 0 auto;padding:2px 7px;" title="Remove">×</button>' +
              '</div>' +
              '<div class="dim-grid" style="grid-template-columns:repeat(' + (isWin ? 4 : 3) + ',1fr);gap:4px;">' +
                '<label style="font-size:10px;">W"<input type="number" class="op-w" value="' + (Math.round((Number(op.w) || 36) * 8) / 8) + '" min="18" max="144" step="0.125" /></label>' +
                '<label style="font-size:10px;">H"<input type="number" class="op-h" value="' + (Math.round((Number(op.h) || (isWin ? 48 : 80)) * 8) / 8) + '" min="24" max="120" step="0.125" /></label>' +
                '<label style="font-size:10px;">Slide"<input type="number" class="op-off" value="' + (Math.round((Number(op.offset) || 0) * 4) / 4) + '" min="-200" max="200" step="1" /></label>' +
                (isWin ? '<label style="font-size:10px;">Sill"<input type="number" class="op-sill" value="' + (Math.round((Number(op.sillY !== undefined ? op.sillY : 32)) * 8) / 8) + '" min="12" max="72" step="0.25" /></label>' : '') +
              '</div>' +
              (isWin
                ? '<div style="margin-top:4px;display:flex;align-items:center;gap:5px;font-size:10px;color:var(--muted);"><span>Window Style:</span>' +
                    '<select class="select-input op-wstyle" style="flex:1;padding:2px 4px;font-size:10px;">' +
                      '<option value="grid"' + ((!op.winStyle || op.winStyle === 'grid') ? ' selected' : '') + '>4-Pane Grid</option>' +
                      '<option value="slider"' + (op.winStyle === 'slider' ? ' selected' : '') + '>Horizontal Slider (4040)</option>' +
                      '<option value="single-hung"' + (op.winStyle === 'single-hung' ? ' selected' : '') + '>Single-Hung (3040 / 2844)</option>' +
                    '</select>' +
                  '</div>'
                : (op.type === 'door'
                  ? '<div style="margin-top:4px;display:flex;align-items:center;gap:5px;font-size:10px;color:var(--muted);"><span>Door Style:</span>' +
                      '<select class="select-input op-dstyle" style="flex:1;padding:2px 4px;font-size:10px;">' +
                        '<option value="slab"' + ((!op.doorStyle || op.doorStyle === 'slab') ? ' selected' : '') + '>Solid Panel Slab</option>' +
                        '<option value="full-lite"' + (op.doorStyle === 'full-lite' ? ' selected' : '') + '>Full-Lite Clear Glass</option>' +
                      '</select>' +
                    '</div>'
                  : '')) +
            '</div>'
          );
        }).join('')
      : '<div style="font-size:11px;color:var(--muted);padding:4px 0;">No windows or doors yet. Click a button above to add one.</div>';

    var partitionsHtml = spec.partitions.length
      ? spec.partitions.map(function(pt, idx) {
          var opType = (pt.opening && pt.opening.type) ? pt.opening.type : 'none';
          var opW = (pt.opening && Number(pt.opening.w)) ? Math.round(Number(pt.opening.w)) : (opType === 'archway' ? 54 : 30);
          return (
            '<div class="proj-card" data-pt-idx="' + idx + '" style="margin-bottom:6px;padding:7px;">' +
              '<div style="display:flex;gap:4px;align-items:center;margin-bottom:5px;">' +
                '<input type="text" class="text-input pt-label" value="' + escHtml(pt.label || ('Wall ' + (idx + 1))) + '" style="flex:1;padding:3px 6px;font-size:11px;" />' +
                '<select class="select-input pt-axis" style="flex:0 0 auto;width:96px;padding:3px 5px;font-size:11px;">' +
                  '<option value="x"' + (pt.axis !== 'z' ? ' selected' : '') + '>Left ↔ Right</option>' +
                  '<option value="z"' + (pt.axis === 'z' ? ' selected' : '') + '>Front ↔ Back</option>' +
                '</select>' +
                '<button class="mini-btn danger pt-del" style="flex:0 0 auto;padding:2px 7px;" title="Remove">×</button>' +
              '</div>' +
              '<div class="dim-grid" style="grid-template-columns:repeat(4,1fr);gap:4px;margin-bottom:5px;">' +
                '<label style="font-size:10px;">Pos"<input type="number" class="pt-pos" value="' + Math.round(Number(pt.pos) || 0) + '" min="-220" max="220" step="4" /></label>' +
                '<label style="font-size:10px;">Start"<input type="number" class="pt-start" value="' + Math.round(Number(pt.start) || -48) + '" min="-240" max="240" step="4" /></label>' +
                '<label style="font-size:10px;">End"<input type="number" class="pt-end" value="' + Math.round(Number(pt.end) || 48) + '" min="-240" max="240" step="4" /></label>' +
                '<label style="font-size:10px;">H"<input type="number" class="pt-h" value="' + Math.round(Number(pt.h) || spec.h || 96) + '" min="24" max="144" step="2" /></label>' +
              '</div>' +
              '<div style="display:flex;gap:5px;align-items:center;">' +
                '<select class="select-input pt-optype" style="flex:1;padding:3px 5px;font-size:11px;">' +
                  '<option value="none"' + (opType === 'none' ? ' selected' : '') + '>Solid Wall</option>' +
                  '<option value="door"' + (opType === 'door' ? ' selected' : '') + '>With Doorway</option>' +
                  '<option value="archway"' + (opType === 'archway' ? ' selected' : '') + '>Open Archway</option>' +
                  '<option value="pass-through"' + (opType === 'pass-through' ? ' selected' : '') + '>Pass-Through Window</option>' +
                '</select>' +
                (opType !== 'none'
                  ? '<label style="font-size:10px;display:flex;align-items:center;gap:3px;color:var(--muted);">W"<input type="number" class="text-input pt-opw" value="' + opW + '" min="20" max="144" step="2" style="width:52px;padding:2px 4px;font-size:11px;" /></label>'
                  : '') +
              '</div>' +
            '</div>'
          );
        }).join('')
      : '<div style="font-size:11px;color:var(--muted);padding:4px 0;">Add closets, kitchen half-walls, or open-concept archways.</div>';

    var zonesHtml = spec.zones.length
      ? spec.zones.map(function(z, idx) {
          return (
            '<div style="display:flex;gap:4px;align-items:center;margin-bottom:4px;" data-zn-idx="' + idx + '">' +
              '<input type="text" class="text-input zn-label" value="' + escHtml(z.label || 'Zone') + '" style="flex:1;padding:3px 6px;font-size:11px;" />' +
              '<input type="number" class="text-input zn-x" value="' + Math.round(Number(z.x) || 0) + '" title="X inches" style="width:48px;padding:3px 4px;font-size:11px;" />' +
              '<input type="number" class="text-input zn-z" value="' + Math.round(Number(z.z) || 0) + '" title="Z inches" style="width:48px;padding:3px 4px;font-size:11px;" />' +
              '<button class="mini-btn danger zn-del" style="flex:0 0 auto;padding:2px 6px;">×</button>' +
            '</div>'
          );
        }).join('')
      : '';

    var CS = TV.ConstructionStack;
    var csStack = CS ? CS.normalizeStack(spec.constructionStack) : null;
    var csRoomMetrics = (CS && CS.getRoomStackMetrics) ? CS.getRoomStackMetrics(spec, getFullSpec() || spec) : (CS ? CS.getStackMetrics(spec) : null);
    var csMetrics = csRoomMetrics;
    var activeUnderlayKey = csRoomMetrics ? csRoomMetrics.underlaymentKey : (csStack ? csStack.underlayment : 'none');
    var activeWallSubKey = csRoomMetrics ? csRoomMetrics.wallSubstrateKey : (csStack ? csStack.wallSubstrate : 'drywall-12');
    var activeWallSubOvs = (spec.wallSubstrateOverrides && typeof spec.wallSubstrateOverrides === 'object')
      ? spec.wallSubstrateOverrides
      : (csStack ? csStack.wallSubstrateOverrides : {});
    var isMultiNow = !!(TV.MultiRoom && TV.MultiRoom.isMultiRoom(getFullSpec() || spec));
    var activeRoomTag = isMultiNow ? (' (' + (spec.name || 'Room') + ')') : '';
    syncCustomStageBar(csStack ? csStack.stage : 'finished');

    var csWallOptions = [
      ['back', 'Back Wall (-Z)'],
      ['front', 'Front Wall (+Z)'],
      ['left', 'Left Wall (-X)'],
      ['right', 'Right Wall (+X)']
    ];
    if (isL) {
      csWallOptions.push(['cut-x', 'L-Notch Front/Back']);
      csWallOptions.push(['cut-z', 'L-Notch Left/Right']);
    }
    spec.partitions.forEach(function(pt, idx) {
      csWallOptions.push([pt.id || ('pt-' + idx), 'Partition: ' + (pt.label || ('Wall ' + (idx + 1)))]);
    });

    var csOverridesHtml = '';
    if (csStack && activeWallSubOvs) {
      var ovKeys = Object.keys(activeWallSubOvs);
      if (ovKeys.length) {
        csOverridesHtml = '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px;">' + ovKeys.map(function(wk) {
          var subCode = activeWallSubOvs[wk];
          var subShort = (CS.SUBSTRATE_SPECS[subCode] && CS.SUBSTRATE_SPECS[subCode].short) || subCode;
          var wLabel = wk;
          for (var wi = 0; wi < csWallOptions.length; wi++) {
            if (csWallOptions[wi][0] === wk) { wLabel = csWallOptions[wi][1]; break; }
          }
          return '<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:999px;background:rgba(220,38,38,0.22);border:1px solid rgba(248,113,113,0.45);font-size:10px;color:#fecaca;">' +
            escHtml(wLabel.split(' ')[0] + ': ' + subShort) +
            '<button class="cs-ov-del" data-ov-wall="' + escHtml(wk) + '" style="background:none;border:none;color:#fca5a5;cursor:pointer;font-weight:700;padding:0 2px;">×</button>' +
          '</span>';
        }).join('') + '</div>';
      }
    }

    var buildLayersSectionHtml = CS ? (
      '<div id="re-design-build-hint" style="display:none;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;padding:7px 9px;border-radius:8px;background:rgba(14,165,233,0.10);border:1px solid rgba(56,189,248,0.28);font-size:10.5px;color:#bae6fd;">' +
        '<span>Need Joists, X-Ray, Plumbing or Takeoff?</span>' +
        '<button class="mini-btn primary" id="re-jump-build" style="flex:0 0 auto;padding:3px 7px;font-size:10px;">🏗️ Build / MEP</button>' +
      '</div>' +
      '<div class="section" id="re-build-layers-sec">' +
        '<div class="section-title">Build Layers &amp; X-Ray</div>' +
        '<div class="mini-row" style="gap:4px;margin-bottom:6px;flex-wrap:wrap;">' +
          '<button class="mini-btn' + (csStack.stage === 'framing' ? ' primary' : '') + '" data-cs-preset="framing" style="font-size:10.5px;padding:4px 6px;">🪵 Rough Framing</button>' +
          '<button class="mini-btn' + (csStack.stage === 'dryin' ? ' primary' : '') + '" data-cs-preset="dryin" style="font-size:10.5px;padding:4px 6px;">📐 Dry-In / Wrap</button>' +
          '<button class="mini-btn' + (csStack.stage === 'xray' ? ' primary' : '') + '" data-cs-preset="xray" style="font-size:10.5px;padding:4px 6px;">🩻 X-Ray</button>' +
          '<button class="mini-btn' + (csStack.stage === 'finished' ? ' primary' : '') + '" data-cs-preset="finished" style="font-size:10.5px;padding:4px 6px;">🏠 Finished</button>' +
        '</div>' +
        (csStack.stage === 'xray'
          ? '<div class="slider-row" style="margin:4px 0 6px;">X-Ray Surface Opacity: <span id="cs-xray-val">' + Math.round(csStack.xrayOpacity * 100) + '%</span>' +
              '<input type="range" id="cs-xray-op" min="10" max="65" step="2" value="' + Math.round(csStack.xrayOpacity * 100) + '" />' +
            '</div>'
          : '') +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin:6px 0;padding:5px 7px;border-radius:6px;background:rgba(239,68,68,0.10);border:1px solid rgba(239,68,68,0.32);">' +
          '<label style="display:flex;align-items:center;gap:5px;font-size:11px;font-weight:600;color:#fecaca;cursor:pointer;">' +
            '<input type="checkbox" id="cs-laser-en"' + (csStack.laserDatum && csStack.laserDatum.enabled ? ' checked' : '') + ' />' +
            '<span>🔴 Laser Datum Line</span>' +
          '</label>' +
          '<label style="display:flex;align-items:center;gap:3px;font-size:10px;color:#fca5a5;">' +
            '<input type="number" class="text-input" id="cs-laser-y" value="' + (csStack.laserDatum ? csStack.laserDatum.heightY : 84) + '" min="24" max="132" step="0.5" style="width:52px;padding:2px 4px;font-size:10.5px;text-align:right;" />" AFF' +
          '</label>' +
        '</div>' +
        '<div class="cs-layer-grid">' +
          '<label><input type="checkbox" class="cs-layer-cb" data-cs-layer="joists"' + (csStack.layers.joists ? ' checked' : '') + ' /> Joists</label>' +
          '<label><input type="checkbox" class="cs-layer-cb" data-cs-layer="subfloor"' + (csStack.layers.subfloor ? ' checked' : '') + ' /> Subfloor</label>' +
          '<label><input type="checkbox" class="cs-layer-cb" data-cs-layer="underlayment"' + (csStack.layers.underlayment ? ' checked' : '') + ' /> Underlayment</label>' +
          '<label><input type="checkbox" class="cs-layer-cb" data-cs-layer="finishedFloor"' + (csStack.layers.finishedFloor ? ' checked' : '') + ' /> Finished Floor</label>' +
          '<label><input type="checkbox" class="cs-layer-cb" data-cs-layer="wallFraming"' + (csStack.layers.wallFraming ? ' checked' : '') + ' /> Wall Framing</label>' +
          '<label><input type="checkbox" class="cs-layer-cb" data-cs-layer="wallSubstrate"' + (csStack.layers.wallSubstrate ? ' checked' : '') + ' /> Wall Substrate</label>' +
          '<label><input type="checkbox" class="cs-layer-cb" data-cs-layer="wallFinish"' + (csStack.layers.wallFinish ? ' checked' : '') + ' /> Wall Finishes</label>' +
          (csStack.framingStyle === 'post-frame'
            ? '<label><input type="checkbox" class="cs-layer-cb" data-cs-layer="envelope"' + (csStack.layers.envelope ? ' checked' : '') + ' /> Sheathing &amp; Wrap</label>' +
              '<label><input type="checkbox" class="cs-layer-cb" data-cs-layer="extFinish"' + (csStack.layers.extFinish ? ' checked' : '') + ' /> Ext. Siding &amp; Trim</label>'
            : '') +
        '</div>' +
        '<div style="margin-top:8px;padding-top:7px;border-top:1px solid var(--panel-border);">' +
          '<div style="font-size:10.5px;font-weight:700;color:var(--accent);text-transform:uppercase;margin-bottom:5px;">Framing Style &amp; Floor Stack</div>' +
          '<div class="door-cfg-row"><label>Framing Style</label>' +
            '<select class="select-input" id="cs-framing-style">' +
              Object.keys(CS.FRAMING_STYLES).map(function(k) {
                return '<option value="' + k + '"' + (csStack.framingStyle === k ? ' selected' : '') + '>' + escHtml(CS.FRAMING_STYLES[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          (csStack.framingStyle === 'post-frame'
            ? '<div style="margin:4px 0 6px;padding:5px 7px;border-radius:6px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.28);font-size:10px;color:#bae6fd;">' +
                '4×4 Posts + Roof Beam • Double Flat 2×4 Headers • Single Flat 2×4 Sills • 16" OC Cripples' +
                '<div style="display:flex;gap:8px;margin-top:5px;align-items:center;">' +
                  '<label style="display:flex;align-items:center;gap:4px;">Ext Siding <input type="color" id="cs-ext-siding" value="' + escHtml(csStack.extSidingColor || '#d5dce3') + '" style="width:24px;height:18px;border:none;background:none;cursor:pointer;" /></label>' +
                  '<label style="display:flex;align-items:center;gap:4px;">Ext Trim <input type="color" id="cs-ext-trim" value="' + escHtml(csStack.extTrimColor || '#f8fafc') + '" style="width:24px;height:18px;border:none;background:none;cursor:pointer;" /></label>' +
                '</div>' +
              '</div>'
            : '') +
          '<div class="door-cfg-row"><label>Joist Size</label>' +
            '<select class="select-input" id="cs-joist-size">' +
              Object.keys(CS.JOIST_SPECS).map(function(k) {
                return '<option value="' + k + '"' + (csStack.joistSize === k ? ' selected' : '') + '>' + escHtml(CS.JOIST_SPECS[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="dim-grid" style="grid-template-columns:1fr 1fr;gap:5px;margin-bottom:5px;">' +
            '<label style="font-size:10.5px;">Joist OC' +
              '<select class="select-input" id="cs-joist-oc" style="margin-top:2px;">' +
                '<option value="16"' + (csStack.joistSpacing === 16 ? ' selected' : '') + '>16" OC</option>' +
                '<option value="24"' + (csStack.joistSpacing === 24 ? ' selected' : '') + '>24" OC</option>' +
              '</select>' +
            '</label>' +
            '<label style="font-size:10.5px;">Joist Run' +
              '<select class="select-input" id="cs-joist-dir" style="margin-top:2px;">' +
                '<option value="ew"' + (csStack.joistDir === 'ew' ? ' selected' : '') + '>East–West</option>' +
                '<option value="ns"' + (csStack.joistDir === 'ns' ? ' selected' : '') + '>North–South</option>' +
              '</select>' +
            '</label>' +
          '</div>' +
          '<div class="door-cfg-row"><label>Subfloor</label>' +
            '<select class="select-input" id="cs-subfloor">' +
              Object.keys(CS.SUBFLOOR_SPECS).map(function(k) {
                return '<option value="' + k + '"' + (csStack.subfloor === k ? ' selected' : '') + '>' + escHtml(CS.SUBFLOOR_SPECS[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="door-cfg-row"><label>Underlayment' + escHtml(activeRoomTag) + '</label>' +
            '<select class="select-input" id="cs-underlay">' +
              Object.keys(CS.UNDERLAY_SPECS).map(function(k) {
                return '<option value="' + k + '"' + (activeUnderlayKey === k ? ' selected' : '') + '>' + escHtml(CS.UNDERLAY_SPECS[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="cs-stack-readout">Floor Assembly' + escHtml(activeRoomTag) + ': <strong>' + csMetrics.totalFloorDepth.toFixed(2) + '"</strong> total • Finish Top: <strong>+' + csMetrics.finishTopY.toFixed(2) + '"</strong> above subfloor</div>' +
        '</div>' +
        '<div style="margin-top:8px;padding-top:7px;border-top:1px solid var(--panel-border);">' +
          '<div style="font-size:10.5px;font-weight:700;color:var(--accent);text-transform:uppercase;margin-bottom:5px;">Wall Assembly Stack</div>' +
          '<div class="dim-grid" style="grid-template-columns:1fr 1fr;gap:5px;margin-bottom:5px;">' +
            '<label style="font-size:10.5px;">Stud Size' +
              '<select class="select-input" id="cs-stud-size" style="margin-top:2px;">' +
                Object.keys(CS.STUD_SPECS).map(function(k) {
                  return '<option value="' + k + '"' + (csStack.studSize === k ? ' selected' : '') + '>' + escHtml(CS.STUD_SPECS[k].label) + '</option>';
                }).join('') +
              '</select>' +
            '</label>' +
            '<label style="font-size:10.5px;">Stud OC' +
              '<select class="select-input" id="cs-stud-oc" style="margin-top:2px;">' +
                '<option value="16"' + (csStack.studSpacing === 16 ? ' selected' : '') + '>16" OC</option>' +
                '<option value="24"' + (csStack.studSpacing === 24 ? ' selected' : '') + '>24" OC</option>' +
              '</select>' +
            '</label>' +
          '</div>' +
          '<div class="door-cfg-row"><label>Backing' + escHtml(activeRoomTag) + '</label>' +
            '<select class="select-input" id="cs-wall-sub">' +
              Object.keys(CS.SUBSTRATE_SPECS).map(function(k) {
                return '<option value="' + k + '"' + (activeWallSubKey === k ? ' selected' : '') + '>' + escHtml(CS.SUBSTRATE_SPECS[k].label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div style="margin-top:5px;padding:6px;border-radius:6px;background:rgba(15,23,42,0.5);border:1px solid var(--panel-border);">' +
            '<div style="font-size:10px;color:var(--muted);margin-bottom:4px;">Per-Wall Wet Zone / Substrate Override</div>' +
            '<div style="display:flex;gap:4px;">' +
              '<select class="select-input" id="cs-ov-wall" style="flex:1;padding:3px 4px;font-size:10.5px;">' +
                csWallOptions.map(function(o) { return '<option value="' + escHtml(o[0]) + '">' + escHtml(o[1]) + '</option>'; }).join('') +
              '</select>' +
              '<select class="select-input" id="cs-ov-mat" style="flex:1;padding:3px 4px;font-size:10.5px;">' +
                '<option value="">Room Default</option>' +
                Object.keys(CS.SUBSTRATE_SPECS).map(function(k) {
                  return '<option value="' + k + '">' + escHtml(CS.SUBSTRATE_SPECS[k].short) + '</option>';
                }).join('') +
              '</select>' +
              '<button class="mini-btn primary" id="cs-ov-apply" style="flex:0 0 auto;padding:3px 7px;font-size:10.5px;">Set</button>' +
            '</div>' +
            csOverridesHtml +
          '</div>' +
        '</div>' +
      '</div>'
    ) : '';

    var MR = TV.MultiRoom;
    var mrFull = getFullSpec();
    var mrRooms = (MR && mrFull) ? MR.normalizeRooms(mrFull) : [];
    var mrActiveId = (MR && mrFull) ? MR.getActiveRoomId(mrFull) : 'room-1';
    var mrActiveIdx = 0;
    for (var mi = 0; mi < mrRooms.length; mi++) { if (mrRooms[mi].id === mrActiveId) { mrActiveIdx = mi; break; } }
    var mrActiveRoom = mrRooms[mrActiveIdx] || null;
    var roomsBarHtml = MR ? (
      '<div class="section" id="re-rooms-bar" style="padding-bottom:8px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;margin-bottom:6px;">' +
          '<div class="section-title" style="margin:0;">Rooms (' + mrRooms.length + '/' + MR.MAX_ROOMS + ')</div>' +
          '<button class="mini-btn primary" id="re-add-adj-room" style="flex:0 0 auto;padding:3px 8px;font-size:10.5px;">+ Add Adjacent Room</button>' +
        '</div>' +
        '<div class="mr-pills">' +
          mrRooms.map(function(rm) {
            return '<button class="mr-pill' + (rm.id === mrActiveId ? ' active' : '') + '" data-mr-id="' + escHtml(rm.id) + '">' + escHtml(rm.name) + '</button>';
          }).join('') +
        '</div>' +
        (mrRooms.length >= 2 && mrActiveRoom
          ? '<div style="display:flex;gap:4px;align-items:center;">' +
              '<input type="text" class="text-input" id="re-room-rename" value="' + escHtml(mrActiveRoom.name) + '" style="flex:1;padding:3px 6px;font-size:11px;" title="Rename active room" />' +
              (mrActiveIdx > 0 && mrActiveRoom.attachedTo
                ? '<label style="font-size:9.5px;color:var(--muted);display:flex;align-items:center;gap:3px;">Slide"<input type="number" class="text-input" id="re-room-slide" value="' + Math.round(Number(mrActiveRoom.attachedTo.slideOffset) || 0) + '" step="6" style="width:48px;padding:3px 4px;font-size:10.5px;" /></label>'
                : '') +
              (mrActiveIdx > 0
                ? '<button class="mini-btn danger" id="re-room-del" style="flex:0 0 auto;padding:3px 7px;font-size:10.5px;" title="Delete this room">×</button>'
                : '') +
            '</div>'
          : '') +
      '</div>'
    ) : '';

    host.innerHTML =
      roomsBarHtml +
      '<div class="section">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;margin-bottom:6px;flex-wrap:wrap;">' +
          '<div class="section-title" style="margin:0;">' + (mrRooms.length >= 2 && mrActiveRoom ? escHtml(mrActiveRoom.name) + ' Dims' : 'Room Shape &amp; Dimensions') + '</div>' +
          '<div style="display:flex;gap:4px;">' +
            '<button class="mini-btn primary" id="re-open-takeoff" style="flex:0 0 auto;padding:3px 7px;font-size:10.5px;">📋 Takeoff</button>' +
            '<button class="mini-btn primary" id="re-export-bp" style="flex:0 0 auto;padding:3px 7px;font-size:10.5px;">📐 Blueprint</button>' +
          '</div>' +
        '</div>' +
        '<div class="floor-mode-row" style="margin-bottom:7px;">' +
          '<button id="re-shape-rect"' + (!isL ? ' class="active"' : '') + '>Rectangle</button>' +
          '<button id="re-shape-l"' + (isL ? ' class="active"' : '') + '>L-Shape Floorplan</button>' +
        '</div>' +
        '<div class="dim-grid">' +
          '<label>Width (in)<input type="number" id="re-w" value="' + Math.round(spec.w) + '" min="48" max="480" step="6" /></label>' +
          '<label>Depth (in)<input type="number" id="re-d" value="' + Math.round(spec.d) + '" min="48" max="480" step="6" /></label>' +
          '<label>Ceiling (in)<input type="number" id="re-h" value="' + Math.round(spec.h) + '" min="72" max="144" step="6" /></label>' +
        '</div>' +
        (isL
          ? '<div style="margin-top:7px;padding:7px;border-radius:7px;background:rgba(15,23,42,0.55);border:1px solid var(--panel-border);">' +
              '<div class="door-cfg-row" style="margin-bottom:5px;"><label>L-Cutout Corner</label>' +
                '<select class="select-input" id="re-cut-corner">' +
                  '<option value="back-right"' + (spec.cutout.corner === 'back-right' ? ' selected' : '') + '>Back-Right</option>' +
                  '<option value="back-left"' + (spec.cutout.corner === 'back-left' ? ' selected' : '') + '>Back-Left</option>' +
                  '<option value="front-right"' + (spec.cutout.corner === 'front-right' ? ' selected' : '') + '>Front-Right</option>' +
                  '<option value="front-left"' + (spec.cutout.corner === 'front-left' ? ' selected' : '') + '>Front-Left</option>' +
                '</select>' +
              '</div>' +
              '<div class="dim-grid" style="grid-template-columns:1fr 1fr;">' +
                '<label>Cutout W"<input type="number" id="re-cut-w" value="' + Math.round(spec.cutout.w || 54) + '" min="24" max="' + Math.max(36, Math.round(spec.w) - 36) + '" step="6" /></label>' +
                '<label>Cutout D"<input type="number" id="re-cut-d" value="' + Math.round(spec.cutout.d || 48) + '" min="24" max="' + Math.max(36, Math.round(spec.d) - 36) + '" step="6" /></label>' +
              '</div>' +
            '</div>'
          : '') +
      '</div>' +

      buildLayersSectionHtml +

      '<div class="section">' +
        '<div class="section-title">Flooring &amp; Wall Coverings</div>' +
        '<div class="door-cfg-row"><label>Flooring</label>' +
          '<select class="select-input" id="re-floor-type">' +
            groupedOptionsHtml(FLOOR_GROUPS, spec.floorType || 'hardwood') +
          '</select>' +
        '</div>' +
        '<div class="color-row"><span>Floor Color / Stain</span><input type="color" id="re-floor-col" value="' + floorHex + '" /></div>' +
        swatchControlHtml('re-flsw', 'Floor Photo', spec.floorSwatch) +
        '<div class="door-cfg-row" style="margin-top:4px;"><label>Wall Material</label>' +
          '<select class="select-input" id="re-wall-mat">' +
            groupedOptionsHtml(WALL_GROUPS, spec.wallMaterial || 'paint') +
          '</select>' +
        '</div>' +
        '<div class="color-row"><span>Wall Base Color</span><input type="color" id="re-wall-col" value="' + escHtml(spec.wallColor || '#e9e6df') + '" /></div>' +
        swatchControlHtml('re-wlsw', 'Walls Photo', spec.wallSwatch) +
        (function() {
          var Fin = TV.Finishes;
          var tf = Fin ? Fin.normalizeTrimFinishes(spec) : {
            trimColor: spec.trimColor || '#ffffff', trimStyle: 'painted',
            doorColor: '#f8fafc', doorStyle: 'painted',
            windowFrameColor: spec.trimColor || '#ffffff', windowFrameStyle: 'painted', windowFramePreset: 'white'
          };
          var hwOpts = Fin ? Object.keys(Fin.METALS).map(function(k) {
            return '<option value="' + k + '">' + escHtml(Fin.METALS[k].label) + '</option>';
          }).join('') : '';
          var wfOpts = Fin ? (
            Object.keys(Fin.WINDOW_FRAME_PRESETS).map(function(k) {
              return '<option value="' + k + '"' + (tf.windowFramePreset === k ? ' selected' : '') + '>' + escHtml(Fin.WINDOW_FRAME_PRESETS[k].label) + '</option>';
            }).join('') + '<option value="custom"' + (tf.windowFramePreset === 'custom' ? ' selected' : '') + '>Custom Color</option>'
          ) : '';
          return (
            '<div style="margin:6px 0;padding:7px;border-radius:7px;background:rgba(15,23,42,0.5);border:1px solid var(--panel-border);">' +
              '<div style="font-size:10.5px;font-weight:700;color:var(--accent);text-transform:uppercase;margin-bottom:5px;">Trim, Doors &amp; Window Frames</div>' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:5px;margin-bottom:5px;">' +
                '<span style="font-size:11px;color:var(--muted);">Baseboards &amp; Casing</span>' +
                '<div style="display:flex;align-items:center;gap:4px;">' +
                  '<input type="color" id="re-trim-col" value="' + escHtml(tf.trimColor) + '" />' +
                  '<select class="select-input" id="re-trim-style" style="width:74px;padding:2px 4px;font-size:10.5px;">' +
                    '<option value="painted"' + (tf.trimStyle !== 'wood' ? ' selected' : '') + '>Painted</option>' +
                    '<option value="wood"' + (tf.trimStyle === 'wood' ? ' selected' : '') + '>Wood</option>' +
                  '</select>' +
                '</div>' +
              '</div>' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:5px;margin-bottom:5px;">' +
                '<span style="font-size:11px;color:var(--muted);">Door Slabs</span>' +
                '<div style="display:flex;align-items:center;gap:4px;">' +
                  '<input type="color" id="re-door-col" value="' + escHtml(tf.doorColor) + '" />' +
                  '<select class="select-input" id="re-door-style" style="width:74px;padding:2px 4px;font-size:10.5px;">' +
                    '<option value="painted"' + (tf.doorStyle !== 'wood' ? ' selected' : '') + '>Painted</option>' +
                    '<option value="wood"' + (tf.doorStyle === 'wood' ? ' selected' : '') + '>Wood</option>' +
                  '</select>' +
                '</div>' +
              '</div>' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:5px;margin-bottom:4px;">' +
                '<span style="font-size:11px;color:var(--muted);">Window Frames</span>' +
                '<div style="display:flex;align-items:center;gap:4px;">' +
                  '<select class="select-input" id="re-winf-preset" style="width:118px;padding:2px 4px;font-size:10.5px;">' + wfOpts + '</select>' +
                  '<input type="color" id="re-winf-col" value="' + escHtml(tf.windowFrameColor) + '" />' +
                '</div>' +
              '</div>' +
              (hwOpts
                ? '<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--panel-border);">' +
                    '<div style="font-size:10px;color:var(--muted);margin-bottom:4px;">Sync Every Faucet, Shower, Mirror &amp; Pull</div>' +
                    '<div style="display:flex;gap:4px;">' +
                      '<select class="select-input" id="re-match-hw-sel" style="flex:1;padding:3px 5px;font-size:10.5px;">' + hwOpts + '</select>' +
                      '<button class="mini-btn primary" id="re-match-hw-btn" style="flex:0 0 auto;padding:3px 8px;font-size:10.5px;">✨ Match All</button>' +
                    '</div>' +
                  '</div>'
                : '') +
            '</div>'
          );
        })() +
        '<div class="door-cfg-row" style="margin-top:4px;"><label>Accent Wall</label>' +
          '<select class="select-input" id="re-acc-wall">' +
            '<option value="none"' + (accWall === 'none' ? ' selected' : '') + '>None</option>' +
            '<option value="back"' + (accWall === 'back' ? ' selected' : '') + '>Back Wall</option>' +
            '<option value="front"' + (accWall === 'front' ? ' selected' : '') + '>Front Wall</option>' +
            '<option value="left"' + (accWall === 'left' ? ' selected' : '') + '>Left Wall</option>' +
            '<option value="right"' + (accWall === 'right' ? ' selected' : '') + '>Right Wall</option>' +
          '</select>' +
        '</div>' +
        (accWall !== 'none'
          ? '<div class="door-cfg-row" style="margin-top:4px;"><label>Accent Covering</label>' +
              '<select class="select-input" id="re-acc-mat">' +
                groupedOptionsHtml(WALL_GROUPS, accMat) +
              '</select>' +
            '</div>' +
            '<div class="color-row"><span>Accent Color</span><input type="color" id="re-acc-col" value="' + escHtml(accCol) + '" /></div>' +
            swatchControlHtml('re-acsw', 'Accent Photo', spec.accentWall && spec.accentWall.swatch)
          : '') +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">Windows &amp; Doors (' + spec.openings.length + ')</div>' +
        '<div class="mini-row" style="margin-bottom:7px;flex-wrap:wrap;">' +
          '<button class="mini-btn" id="re-add-win">+ Window</button>' +
          '<button class="mini-btn" id="re-add-door">+ Door</button>' +
          '<button class="mini-btn" id="re-add-pocket">+ Pocket</button>' +
          '<button class="mini-btn" id="re-add-french">+ French</button>' +
          '<button class="mini-btn" id="re-add-arch">+ Arch</button>' +
        '</div>' +
        '<div id="re-openings-list">' + openingsHtml + '</div>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">Interior Walls, Closets &amp; Zones (' + spec.partitions.length + ')</div>' +
        '<div class="mini-row" style="margin-bottom:7px;flex-wrap:wrap;">' +
          '<button class="mini-btn" id="re-add-closet">+ Closet</button>' +
          '<button class="mini-btn" id="re-add-part">+ Archway Wall</button>' +
          '<button class="mini-btn" id="re-add-half">+ Half-Wall</button>' +
          '<button class="mini-btn" id="re-add-zone">+ Zone Label</button>' +
        '</div>' +
        '<div id="re-partitions-list">' + partitionsHtml + '</div>' +
        (zonesHtml ? '<div style="margin-top:6px;"><div style="font-size:10.5px;color:var(--muted);margin-bottom:4px;">Zone Labels (Name, X", Z")</div><div id="re-zones-list">' + zonesHtml + '</div></div>' : '') +
      '</div>';

    // ---- Bind Multi-Room Strip & Add Adjacent Room ----
    var addAdjBtn = document.getElementById('re-add-adj-room');
    if (addAdjBtn) addAdjBtn.onclick = openAddRoomModal;
    host.querySelectorAll('[data-mr-id]').forEach(function(pill) {
      pill.onclick = function() {
        var nextId = pill.getAttribute('data-mr-id');
        var f = getFullSpec(); if (!f || !MR) return;
        f.rooms = MR.normalizeRooms(f);
        f.activeRoomId = nextId;
        clearSelection();
        TV.updateCustomRoomSpec(f);
        renderEditor();
      };
    });
    var renInp = document.getElementById('re-room-rename');
    if (renInp) {
      renInp.onchange = function() {
        var f = getFullSpec(); if (!f || !MR) return;
        var rms = MR.normalizeRooms(f);
        var aid = MR.getActiveRoomId(f);
        rms.forEach(function(rm) { if (rm.id === aid) rm.name = (renInp.value || '').trim().slice(0, 36) || rm.name; });
        f.rooms = rms;
        TV.updateCustomRoomSpec(f);
        renderEditor();
      };
    }
    var slideInp = document.getElementById('re-room-slide');
    if (slideInp) {
      slideInp.onchange = function() {
        var f = getFullSpec(); if (!f || !MR) return;
        var rms = MR.normalizeRooms(f);
        var aid = MR.getActiveRoomId(f);
        var cur = rms.filter(function(r) { return r.id === aid; })[0];
        if (!cur || !cur.attachedTo) return;
        var hostR = rms.filter(function(r) { return r.id === cur.attachedTo.roomId; })[0];
        if (!hostR) return;
        var nextSlide = Number(this.value) || 0;
        var pos = MR.computeAttachedOrigin(hostR, cur.attachedTo.side, cur.w, cur.d, cur.attachedTo.align || 'center', nextSlide);
        var clash = MR.findOverlap(rms, { x: pos.x, z: pos.z, w: cur.w, d: cur.d }, cur.id);
        if (clash) {
          if (TV.showToast) TV.showToast('Cannot slide — overlaps with ' + clash.name);
          this.value = String(Math.round(cur.attachedTo.slideOffset || 0));
          return;
        }
        cur.attachedTo.slideOffset = nextSlide;
        cur.x = pos.x; cur.z = pos.z;
        f.rooms = rms;
        TV.updateCustomRoomSpec(f);
        if (TV.Planner && TV.Planner.reclampAll) TV.Planner.reclampAll();
        renderEditor();
      };
    }
    var delRmBtn = document.getElementById('re-room-del');
    if (delRmBtn) {
      delRmBtn.onclick = function() {
        var f = getFullSpec(); if (!f || !MR) return;
        var rms = MR.normalizeRooms(f);
        var aid = MR.getActiveRoomId(f);
        if (rms.length <= 1 || rms[0].id === aid) return;
        var kept = rms.filter(function(r) { return r.id !== aid; });
        f.rooms = kept.length >= 2 ? kept : undefined;
        f.activeRoomId = kept[0].id;
        MR.syncRootToSpec(Object.assign(f, { rooms: kept }));
        if (kept.length < 2) delete f.rooms;
        clearSelection();
        TV.updateCustomRoomSpec(f);
        if (TV.Planner && TV.Planner.reclampAll) TV.Planner.reclampAll();
        renderEditor();
        if (TV.showToast) TV.showToast('Removed room');
      };
    }

    // ---- Bind Shape & Dimensions ----
    var tkBtn = document.getElementById('re-open-takeoff');
    if (tkBtn) tkBtn.onclick = function() { if (TV.Takeoff && TV.Takeoff.openModal) TV.Takeoff.openModal(); };
    var bpBtn = document.getElementById('re-export-bp');
    if (bpBtn) bpBtn.onclick = function() { if (TV.Blueprint && TV.Blueprint.openModal) TV.Blueprint.openModal(); };
    document.getElementById('re-shape-rect').onclick = function() {
      var s = getSpec(); if (!s) return;
      s.shape = 'rectangle';
      commitSpec(s, true);
    };
    document.getElementById('re-shape-l').onclick = function() {
      var s = getSpec(); if (!s) return;
      s.shape = 'l-shape';
      if (!s.cutout) s.cutout = { corner: 'back-right', w: Math.round(s.w * 0.38), d: Math.round(s.d * 0.4) };
      commitSpec(s, true);
    };
    function bindDim(id, key) {
      var el = document.getElementById(id);
      if (!el) return;
      el.onchange = function() {
        var s = getSpec(); if (!s) return;
        s[key] = Number(this.value) || s[key];
        commitSpec(s, false);
      };
    }
    bindDim('re-w', 'w');
    bindDim('re-d', 'd');
    bindDim('re-h', 'h');

    var cutCornerEl = document.getElementById('re-cut-corner');
    if (cutCornerEl) {
      cutCornerEl.onchange = function() {
        var s = getSpec(); if (!s) return;
        s.cutout.corner = this.value;
        commitSpec(s, false);
      };
    }
    var cutWEl = document.getElementById('re-cut-w');
    if (cutWEl) {
      cutWEl.onchange = function() {
        var s = getSpec(); if (!s) return;
        s.cutout.w = Number(this.value) || 54;
        commitSpec(s, false);
      };
    }
    var cutDEl = document.getElementById('re-cut-d');
    if (cutDEl) {
      cutDEl.onchange = function() {
        var s = getSpec(); if (!s) return;
        s.cutout.d = Number(this.value) || 48;
        commitSpec(s, false);
      };
    }

    // ---- Bind Build Layers & Construction Assembly Stack ----
    var jumpBuildBtn = document.getElementById('re-jump-build');
    if (jumpBuildBtn) {
      jumpBuildBtn.onclick = function() {
        if (TV.WorkspaceMode && TV.WorkspaceMode.setMode) TV.WorkspaceMode.setMode('build', false);
      };
    }
    if (TV.WorkspaceMode && TV.WorkspaceMode.sync) TV.WorkspaceMode.sync();
    if (CS) {
      host.querySelectorAll('[data-cs-preset]').forEach(function(btn) {
        btn.onclick = function() {
          var s = getSpec(); if (!s) return;
          s.constructionStack = CS.applyStagePreset(s.constructionStack, btn.getAttribute('data-cs-preset'));
          applyLayersFast(s, true);
        };
      });
      var xraySlider = document.getElementById('cs-xray-op');
      if (xraySlider) {
        xraySlider.oninput = function() {
          var pct = Number(this.value) || 28;
          var lbl = document.getElementById('cs-xray-val');
          if (lbl) lbl.textContent = pct + '%';
          var s = getSpec(); if (!s) return;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          s.constructionStack.xrayOpacity = pct / 100;
          if (TV.applyConstructionLayers) TV.applyConstructionLayers(s.constructionStack);
        };
        xraySlider.onchange = function() {
          var s = getSpec(); if (!s) return;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          s.constructionStack.xrayOpacity = (Number(this.value) || 28) / 100;
          applyLayersFast(s, false);
        };
      }
      host.querySelectorAll('.cs-layer-cb').forEach(function(cb) {
        cb.onchange = function() {
          var s = getSpec(); if (!s) return;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          s.constructionStack.layers[cb.getAttribute('data-cs-layer')] = cb.checked;
          applyLayersFast(s, false);
        };
      });
      function bindStackSelect(id, prop, parseFn, rerenderAfter) {
        var el = document.getElementById(id);
        if (!el) return;
        el.onchange = function() {
          var s = getSpec(); if (!s) return;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          s.constructionStack[prop] = parseFn ? parseFn(this.value) : this.value;
          commitSpec(s, !!rerenderAfter);
        };
      }
      bindStackSelect('cs-framing-style', 'framingStyle', null, true);
      bindStackSelect('cs-joist-size', 'joistSize', null, true);
      var laserEnEl = document.getElementById('cs-laser-en');
      if (laserEnEl) {
        laserEnEl.onchange = function() {
          var s = getSpec(); if (!s) return;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          s.constructionStack.laserDatum.enabled = !!this.checked;
          commitSpec(s, false);
        };
      }
      var laserYEl = document.getElementById('cs-laser-y');
      if (laserYEl) {
        laserYEl.onchange = function() {
          var s = getSpec(); if (!s) return;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          var ly = Number(this.value);
          if (!isNaN(ly)) s.constructionStack.laserDatum.heightY = Math.max(24, Math.min(132, Math.round(ly * 4) / 4));
          commitSpec(s, false);
        };
      }
      var extSidEl = document.getElementById('cs-ext-siding');
      if (extSidEl) {
        extSidEl.oninput = function() {
          var s = getSpec(); if (!s) return;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          s.constructionStack.extSidingColor = this.value;
          commitSpec(s, false);
        };
      }
      var extTrimEl = document.getElementById('cs-ext-trim');
      if (extTrimEl) {
        extTrimEl.oninput = function() {
          var s = getSpec(); if (!s) return;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          s.constructionStack.extTrimColor = this.value;
          commitSpec(s, false);
        };
      }
      bindStackSelect('cs-joist-oc', 'joistSpacing', Number, false);
      bindStackSelect('cs-joist-dir', 'joistDir', null, false);
      bindStackSelect('cs-subfloor', 'subfloor', null, true);
      var ulEl = document.getElementById('cs-underlay');
      if (ulEl) {
        ulEl.onchange = function() {
          var s = getSpec(); if (!s) return;
          s.underlayment = this.value;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          var fullSp = getFullSpec();
          if (!TV.MultiRoom || !TV.MultiRoom.isMultiRoom(fullSp) || TV.MultiRoom.getActiveRoomId(fullSp) === 'room-1') {
            s.constructionStack.underlayment = this.value;
          }
          commitSpec(s, true);
        };
      }
      bindStackSelect('cs-stud-size', 'studSize', null, false);
      bindStackSelect('cs-stud-oc', 'studSpacing', Number, false);
      var wsEl = document.getElementById('cs-wall-sub');
      if (wsEl) {
        wsEl.onchange = function() {
          var s = getSpec(); if (!s) return;
          s.wallSubstrate = this.value;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          var fullSp = getFullSpec();
          if (!TV.MultiRoom || !TV.MultiRoom.isMultiRoom(fullSp) || TV.MultiRoom.getActiveRoomId(fullSp) === 'room-1') {
            s.constructionStack.wallSubstrate = this.value;
          }
          commitSpec(s, false);
        };
      }

      var ovBtn = document.getElementById('cs-ov-apply');
      if (ovBtn) {
        ovBtn.onclick = function() {
          var wKey = document.getElementById('cs-ov-wall').value;
          var mVal = document.getElementById('cs-ov-mat').value;
          var s = getSpec(); if (!s) return;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          s.wallSubstrateOverrides = Object.assign({}, s.wallSubstrateOverrides || {});
          if (!mVal) delete s.wallSubstrateOverrides[wKey];
          else s.wallSubstrateOverrides[wKey] = mVal;
          var fullSp = getFullSpec();
          if (!TV.MultiRoom || !TV.MultiRoom.isMultiRoom(fullSp) || TV.MultiRoom.getActiveRoomId(fullSp) === 'room-1') {
            if (!mVal) delete s.constructionStack.wallSubstrateOverrides[wKey];
            else s.constructionStack.wallSubstrateOverrides[wKey] = mVal;
          }
          commitSpec(s, true);
        };
      }
      host.querySelectorAll('.cs-ov-del').forEach(function(db) {
        db.onclick = function() {
          var wk = db.getAttribute('data-ov-wall');
          var s = getSpec(); if (!s) return;
          s.constructionStack = CS.normalizeStack(s.constructionStack);
          if (s.wallSubstrateOverrides) delete s.wallSubstrateOverrides[wk];
          var fullSp = getFullSpec();
          if (!TV.MultiRoom || !TV.MultiRoom.isMultiRoom(fullSp) || TV.MultiRoom.getActiveRoomId(fullSp) === 'room-1') {
            delete s.constructionStack.wallSubstrateOverrides[wk];
          }
          commitSpec(s, true);
        };
      });
    }

    // ---- Bind Finishes & Colors ----
    document.getElementById('re-floor-type').onchange = function() {
      var s = getSpec(); if (!s) return;
      s.floorType = this.value;
      s.floorColor = '';
      commitSpec(s, true);
    };
    document.getElementById('re-floor-col').oninput = function() {
      var s = getSpec(); if (!s) return;
      s.floorColor = this.value;
      commitSpec(s, false);
    };
    document.getElementById('re-wall-mat').onchange = function() {
      var s = getSpec(); if (!s) return;
      s.wallMaterial = this.value;
      commitSpec(s, false);
    };
    document.getElementById('re-wall-col').oninput = function() {
      var s = getSpec(); if (!s) return;
      s.wallColor = this.value;
      commitSpec(s, false);
    };
    function ensureTrimFinishes(s) {
      s.trimFinishes = TV.Finishes ? TV.Finishes.normalizeTrimFinishes(s) : (s.trimFinishes || {
        trimColor: s.trimColor || '#ffffff', trimStyle: 'painted',
        doorColor: '#f8fafc', doorStyle: 'painted',
        windowFrameColor: s.trimColor || '#ffffff', windowFrameStyle: 'painted', windowFramePreset: 'white'
      });
      return s.trimFinishes;
    }
    document.getElementById('re-trim-col').oninput = function() {
      var s = getSpec(); if (!s) return;
      s.trimColor = this.value;
      ensureTrimFinishes(s).trimColor = this.value;
      commitSpec(s, false);
    };
    var reTrimSt = document.getElementById('re-trim-style');
    if (reTrimSt) reTrimSt.onchange = function() {
      var s = getSpec(); if (!s) return;
      ensureTrimFinishes(s).trimStyle = this.value;
      commitSpec(s, false);
    };
    var reDoorCol = document.getElementById('re-door-col');
    if (reDoorCol) reDoorCol.oninput = function() {
      var s = getSpec(); if (!s) return;
      ensureTrimFinishes(s).doorColor = this.value;
      commitSpec(s, false);
    };
    var reDoorSt = document.getElementById('re-door-style');
    if (reDoorSt) reDoorSt.onchange = function() {
      var s = getSpec(); if (!s) return;
      ensureTrimFinishes(s).doorStyle = this.value;
      commitSpec(s, false);
    };
    var reWinPreset = document.getElementById('re-winf-preset');
    var reWinCol = document.getElementById('re-winf-col');
    if (reWinPreset) reWinPreset.onchange = function() {
      var s = getSpec(); if (!s) return;
      var tf = ensureTrimFinishes(s);
      var pr = TV.Finishes && TV.Finishes.WINDOW_FRAME_PRESETS[this.value];
      if (pr) {
        tf.windowFramePreset = this.value;
        tf.windowFrameColor = pr.hex;
        tf.windowFrameStyle = pr.style;
        if (reWinCol) reWinCol.value = pr.hex;
      } else {
        tf.windowFramePreset = 'custom';
      }
      commitSpec(s, false);
    };
    if (reWinCol) reWinCol.oninput = function() {
      var s = getSpec(); if (!s) return;
      var tf = ensureTrimFinishes(s);
      tf.windowFrameColor = this.value;
      tf.windowFrameStyle = 'painted';
      tf.windowFramePreset = 'custom';
      if (reWinPreset) reWinPreset.value = 'custom';
      commitSpec(s, false);
    };
    var reMatchBtn = document.getElementById('re-match-hw-btn');
    var reMatchSel = document.getElementById('re-match-hw-sel');
    if (reMatchBtn && reMatchSel) {
      reMatchBtn.onclick = function() {
        if (TV.Planner && TV.Planner.matchAllHardware) {
          TV.Planner.matchAllHardware(reMatchSel.value);
        }
      };
    }
    document.getElementById('re-acc-wall').onchange = function() {
      var s = getSpec(); if (!s) return;
      var prevSw = (s.accentWall && s.accentWall.swatch) || null;
      s.accentWall = this.value === 'none' ? null : { wall: this.value, color: accCol, material: accMat, swatch: prevSw };
      commitSpec(s, true);
    };
    var accMatEl = document.getElementById('re-acc-mat');
    if (accMatEl) {
      accMatEl.onchange = function() {
        var s = getSpec(); if (!s || !s.accentWall) return;
        s.accentWall.material = this.value;
        commitSpec(s, false);
      };
    }
    var accColEl = document.getElementById('re-acc-col');
    if (accColEl) {
      accColEl.oninput = function() {
        var s = getSpec(); if (!s || !s.accentWall) return;
        s.accentWall.color = this.value;
        commitSpec(s, false);
      };
    }
    bindSwatchControl('re-flsw', function(s) { return s.floorSwatch; }, function(s, v) { s.floorSwatch = v; });
    bindSwatchControl('re-wlsw', function(s) { return s.wallSwatch; }, function(s, v) { s.wallSwatch = v; });
    bindSwatchControl('re-acsw', function(s) { return s.accentWall && s.accentWall.swatch; }, function(s, v) { if (s.accentWall) s.accentWall.swatch = v; });

    // ---- Bind Openings ----
    function addOpening(type) {
      var s = getSpec(); if (!s) return;
      var defW = type === 'french-door' ? 64 : type === 'archway' ? 54 : (type === 'door' || type === 'pocket-door') ? 30 : 36;
      var defH = type === 'window' ? 48 : 80;
      var defWall = type === 'window' ? 'right' : 'left';
      s.openings.push({ wall: defWall, type: type, offset: 0, w: defW, h: defH, sillY: type === 'window' ? 32 : 0 });
      commitSpec(s, true);
    }
    document.getElementById('re-add-win').onclick = function() { addOpening('window'); };
    document.getElementById('re-add-door').onclick = function() { addOpening('door'); };
    var pckBtn = document.getElementById('re-add-pocket');
    if (pckBtn) pckBtn.onclick = function() { addOpening('pocket-door'); };
    document.getElementById('re-add-french').onclick = function() { addOpening('french-door'); };
    document.getElementById('re-add-arch').onclick = function() { addOpening('archway'); };

    var opList = document.getElementById('re-openings-list');
    opList.onclick = function(e) {
      var del = e.target.closest('.op-del');
      if (!del) return;
      var card = del.closest('[data-op-idx]');
      var idx = Number(card.getAttribute('data-op-idx'));
      var s = getSpec(); if (!s) return;
      s.openings.splice(idx, 1);
      commitSpec(s, true);
    };
    opList.onchange = function(e) {
      var card = e.target.closest('[data-op-idx]');
      if (!card) return;
      var idx = Number(card.getAttribute('data-op-idx'));
      var s = getSpec(); if (!s || !s.openings[idx]) return;
      var op = s.openings[idx];
      var tEl = card.querySelector('.op-type');
      var wEl = card.querySelector('.op-wall');
      var owEl = card.querySelector('.op-w');
      var ohEl = card.querySelector('.op-h');
      var offEl = card.querySelector('.op-off');
      var sillEl = card.querySelector('.op-sill');
      var wStEl = card.querySelector('.op-wstyle');
      var dStEl = card.querySelector('.op-dstyle');
      var prevType = op.type;
      op.type = tEl.value;
      op.wall = wEl.value;
      op.w = Number(owEl.value) || 36;
      op.h = Number(ohEl.value) || (op.type === 'window' ? 48 : 80);
      op.offset = Number(offEl.value) || 0;
      op.sillY = op.type === 'window' ? (sillEl ? Number(sillEl.value) || 32 : 32) : 0;
      if (wStEl && op.type === 'window') op.winStyle = wStEl.value;
      if (dStEl && op.type === 'door') op.doorStyle = dStEl.value;
      commitSpec(s, prevType !== op.type);
    };

    // ---- Bind Partitions & Closets ----
    document.getElementById('re-add-closet').onclick = function() {
      var s = getSpec(); if (!s) return;
      var hw = Math.round(s.w / 2), hd = Math.round(s.d / 2);
      var cW = Math.min(60, Math.round(s.w * 0.35));
      var cD = Math.min(36, Math.round(s.d * 0.3));
      s.partitions.push({
        id: 'pt-' + Date.now() + 'a',
        label: 'Closet Front',
        axis: 'x',
        pos: -hd + cD,
        start: -hw,
        end: -hw + cW,
        h: s.h,
        thick: 4.5,
        opening: { type: 'door', offset: 0, w: Math.min(30, cW - 10), h: 80, sillY: 0 }
      });
      s.partitions.push({
        id: 'pt-' + Date.now() + 'b',
        label: 'Closet Side',
        axis: 'z',
        pos: -hw + cW,
        start: -hd,
        end: -hd + cD,
        h: s.h,
        thick: 4.5,
        opening: null
      });
      s.zones.push({ label: 'Closet', x: -hw + Math.round(cW / 2), z: -hd + Math.round(cD / 2) });
      commitSpec(s, true);
    };
    document.getElementById('re-add-part').onclick = function() {
      var s = getSpec(); if (!s) return;
      var hd = Math.round(s.d / 2);
      s.partitions.push({
        id: 'pt-' + Date.now(),
        label: 'Divider Wall',
        axis: 'z',
        pos: 0,
        start: -hd,
        end: hd,
        h: s.h,
        thick: 4.5,
        opening: { type: 'archway', offset: 0, w: Math.min(64, Math.round(s.d * 0.45)), h: Math.min(82, s.h - 10), sillY: 0 }
      });
      commitSpec(s, true);
    };
    document.getElementById('re-add-half').onclick = function() {
      var s = getSpec(); if (!s) return;
      var span = Math.min(72, Math.round(s.w * 0.5));
      s.partitions.push({
        id: 'pt-' + Date.now(),
        label: 'Half-Wall / Bar',
        axis: 'x',
        pos: 0,
        start: -Math.round(span / 2),
        end: Math.round(span / 2),
        h: 42,
        thick: 5.5,
        opening: null
      });
      commitSpec(s, true);
    };
    document.getElementById('re-add-zone').onclick = function() {
      var s = getSpec(); if (!s) return;
      s.zones.push({ label: 'Living Area', x: 0, z: 0 });
      commitSpec(s, true);
    };

    var ptList = document.getElementById('re-partitions-list');
    ptList.onclick = function(e) {
      var del = e.target.closest('.pt-del');
      if (!del) return;
      var idx = Number(del.closest('[data-pt-idx]').getAttribute('data-pt-idx'));
      var s = getSpec(); if (!s) return;
      s.partitions.splice(idx, 1);
      commitSpec(s, true);
    };
    ptList.onchange = function(e) {
      var card = e.target.closest('[data-pt-idx]');
      if (!card) return;
      var idx = Number(card.getAttribute('data-pt-idx'));
      var s = getSpec(); if (!s || !s.partitions[idx]) return;
      var pt = s.partitions[idx];
      var prevOp = (pt.opening && pt.opening.type) ? pt.opening.type : 'none';
      pt.label = card.querySelector('.pt-label').value.trim().slice(0, 32) || 'Wall';
      pt.axis = card.querySelector('.pt-axis').value === 'z' ? 'z' : 'x';
      pt.pos = Number(card.querySelector('.pt-pos').value) || 0;
      pt.start = Number(card.querySelector('.pt-start').value) || -48;
      pt.end = Number(card.querySelector('.pt-end').value) || 48;
      pt.h = Number(card.querySelector('.pt-h').value) || s.h;
      var nextOp = card.querySelector('.pt-optype').value;
      var opWEl = card.querySelector('.pt-opw');
      var opW = opWEl ? (Number(opWEl.value) || 36) : (nextOp === 'archway' ? 54 : nextOp === 'pass-through' ? 48 : 30);
      if (nextOp === 'none') {
        pt.opening = null;
      } else {
        pt.opening = {
          type: nextOp,
          offset: (pt.opening && Number(pt.opening.offset)) || 0,
          w: opW,
          h: nextOp === 'pass-through' ? 36 : Math.min(80, pt.h - 8),
          sillY: nextOp === 'pass-through' ? 36 : 0
        };
      }
      commitSpec(s, prevOp !== nextOp);
    };

    var znList = document.getElementById('re-zones-list');
    if (znList) {
      znList.onclick = function(e) {
        var del = e.target.closest('.zn-del');
        if (!del) return;
        var idx = Number(del.closest('[data-zn-idx]').getAttribute('data-zn-idx'));
        var s = getSpec(); if (!s) return;
        s.zones.splice(idx, 1);
        commitSpec(s, true);
      };
      znList.onchange = function(e) {
        var row = e.target.closest('[data-zn-idx]');
        if (!row) return;
        var idx = Number(row.getAttribute('data-zn-idx'));
        var s = getSpec(); if (!s || !s.zones[idx]) return;
        s.zones[idx].label = row.querySelector('.zn-label').value.trim().slice(0, 28) || 'Zone';
        s.zones[idx].x = Number(row.querySelector('.zn-x').value) || 0;
        s.zones[idx].z = Number(row.querySelector('.zn-z').value) || 0;
        commitSpec(s, false);
      };
    }
  }

  // =========================================================================
  // 3D Direct Click-to-Edit & Drag for Custom Room Openings & Partitions
  // (Strictly active only in custom rooms — never alters locked My Porch framing)
  // =========================================================================
  var THREE = TV.THREE;
  var editSel = null; // { kind: 'opening'|'partition', idx: number }
  var editHelper = null;
  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();
  var dragState = null;

  function clearEditHelper() {
    if (editHelper) {
      TV.scene.remove(editHelper);
      if (editHelper.geometry) editHelper.geometry.dispose();
      if (editHelper.material) editHelper.material.dispose();
      editHelper = null;
    }
  }

  function syncEditSelectionVisuals() {
    clearEditHelper();
    var insp = document.getElementById('room-edit-inspector');
    if (!TV.room || !TV.room.isCustomRoom || !editSel) {
      if (insp) insp.classList.remove('show');
      return;
    }
    var spec = getSpec();
    var targets = TV.getRoomEditTargets ? TV.getRoomEditTargets() : null;
    if (!spec || !targets) {
      editSel = null;
      if (insp) insp.classList.remove('show');
      return;
    }
    var grp = editSel.kind === 'opening' ? targets.openings[editSel.idx] : targets.partitions[editSel.idx];
    var rec = editSel.kind === 'opening' ? spec.openings[editSel.idx] : spec.partitions[editSel.idx];
    if (!grp || !rec) {
      editSel = null;
      if (insp) insp.classList.remove('show');
      return;
    }
    grp.updateMatrixWorld(true);
    editHelper = new THREE.BoxHelper(grp, 0x38bdf8);
    TV.scene.add(editHelper);
    renderFloatingRoomInspector();
  }

  function selectRoomEdit(kind, idx) {
    if (!TV.room || !TV.room.isCustomRoom) return;
    editSel = (kind && idx >= 0) ? { kind: kind, idx: idx } : null;
    if (editSel) {
      if (TV.hideFramingInspector) TV.hideFramingInspector();
      if (TV.Planner && TV.Planner.selectItem) TV.Planner.selectItem(null);
      if (TV.Electrical && TV.Electrical.selectDevice) TV.Electrical.selectDevice(null);
    }
    syncEditSelectionVisuals();
  }

  function clearSelection() {
    editSel = null;
    clearEditHelper();
    var insp = document.getElementById('room-edit-inspector');
    if (insp) insp.classList.remove('show');
  }

  function getWallMeta(wallName) {
    var list = (TV.room && TV.room.getCustomWalls) ? TV.room.getCustomWalls() : [];
    var full = getFullSpec();
    var actId = (TV.MultiRoom && full && TV.MultiRoom.isMultiRoom(full)) ? TV.MultiRoom.getActiveRoomId(full) : null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].name === wallName && (!actId || list[i].roomId === actId)) return list[i];
    }
    for (var j = 0; j < list.length; j++) {
      if (list[j].name === wallName) return list[j];
    }
    return null;
  }

  function isOpeningLocked(op) {
    if (!op) return false;
    if (op.locked) return true;
    return !!(TV.History && TV.History.isAllOpeningsLocked && TV.History.isAllOpeningsLocked());
  }

  function isPartitionLocked(pt) {
    return !!(pt && pt.locked);
  }

  function renderFloatingRoomInspector() {
    var el = document.getElementById('room-edit-inspector');
    if (!el) return;
    if (!TV.room || !TV.room.isCustomRoom || !editSel) {
      el.classList.remove('show');
      return;
    }
    var spec = getSpec();
    if (!spec) { el.classList.remove('show'); return; }
    var isL = spec.shape === 'l-shape';

    if (editSel.kind === 'opening') {
      var op = spec.openings[editSel.idx];
      if (!op) { clearSelection(); return; }
      var wMeta = getWallMeta(op.wall);
      var wallLen = wMeta ? wMeta.len : ((op.wall === 'left' || op.wall === 'right') ? spec.d : spec.w);
      var ow = Math.round((Number(op.w) || (op.type === 'french-door' ? 64 : op.type === 'door' ? 32 : 36)) * 8) / 8;
      var oh = Math.round((Number(op.h) || (op.type === 'window' ? 48 : 80)) * 8) / 8;
      var sy = Math.round((Number(op.sillY !== undefined ? op.sillY : 32)) * 8) / 8;
      var maxOff = Math.max(0, Math.floor(wallLen / 2 - ow / 2 - 4));
      var curOff = Math.max(-maxOff, Math.min(maxOff, Math.round(Number(op.offset) || 0)));
      var isWin = op.type === 'window';
      var isDoor = op.type === 'door' || op.type === 'french-door';
      var swingDir = op.swing === 'out' ? 'out' : 'in';
      var hingeSide = op.hinge === 'right' ? 'right' : 'left';
      var titleMap = { window: 'Window', door: 'Door', 'pocket-door': 'Pocket Door', 'french-door': 'French Door', archway: 'Archway' };
      var opLocked = isOpeningLocked(op);
      var allOpLocked = !!(TV.History && TV.History.isAllOpeningsLocked && TV.History.isAllOpeningsLocked());
      var disOp = opLocked ? ' disabled' : '';

      el.innerHTML =
        '<button class="close-ins" id="rei-close" title="Deselect">×</button>' +
        '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-right:20px;">' +
          '<h4 style="margin:0;">' + escHtml(op.label || ((titleMap[op.type] || 'Opening') + ' #' + (editSel.idx + 1))) + '</h4>' +
          (opLocked ? '<span class="locked-pill">🔒 Locked</span>' : '') +
        '</div>' +
        '<div style="font-size:10px;color:var(--muted);margin-bottom:5px;">' +
          (opLocked ? (allOpLocked ? 'All openings locked in toolbar — click Unlock to edit' : 'Locked — click Unlock to move or edit') : 'Drag along wall in 3D or fine-tune below') +
        '</div>' +
        '<div class="mini-row" style="margin-bottom:5px;">' +
          '<button class="mini-btn' + (opLocked ? ' primary' : '') + '" id="rei-lock-btn">' + (opLocked ? '🔓 Unlock Opening' : '🔒 Lock Opening') + '</button>' +
        '</div>' +
        '<div style="display:flex;gap:4px;margin-bottom:5px;">' +
          '<select class="select-input" id="rei-op-type" style="flex:1;padding:3px 5px;font-size:11px;"' + disOp + '>' +
            '<option value="window"' + (op.type === 'window' ? ' selected' : '') + '>Window</option>' +
            '<option value="door"' + (op.type === 'door' ? ' selected' : '') + '>Door</option>' +
            '<option value="pocket-door"' + (op.type === 'pocket-door' ? ' selected' : '') + '>Pocket Door</option>' +
            '<option value="french-door"' + (op.type === 'french-door' ? ' selected' : '') + '>French Door</option>' +
            '<option value="archway"' + (op.type === 'archway' ? ' selected' : '') + '>Archway</option>' +
          '</select>' +
          '<select class="select-input" id="rei-op-wall" style="flex:1;padding:3px 5px;font-size:11px;"' + disOp + '>' +
            wallOptionsHtml(op.wall, isL) +
          '</select>' +
        '</div>' +
        '<div class="slider-row" style="margin:5px 0;">Slide Along Wall: <span id="rei-off-val">' + curOff + '"</span>' +
          '<input type="range" id="rei-off" min="' + (-maxOff) + '" max="' + maxOff + '" step="1" value="' + curOff + '"' + disOp + ' />' +
        '</div>' +
        '<div class="dim-grid" style="grid-template-columns:repeat(' + (isWin ? 3 : 2) + ',1fr);">' +
          '<div class="dim-field">Width"<input type="number" id="rei-ow" min="18" max="144" step="0.125" value="' + ow + '"' + disOp + ' /></div>' +
          '<div class="dim-field">Height"<input type="number" id="rei-oh" min="24" max="' + Math.round(spec.h - 4) + '" step="0.125" value="' + oh + '"' + disOp + ' /></div>' +
          (isWin ? '<div class="dim-field">Sill"<input type="number" id="rei-sill" min="12" max="72" step="0.25" value="' + sy + '"' + disOp + ' /></div>' : '') +
        '</div>' +
        (isDoor
          ? '<div style="font-size:10px;color:var(--muted);margin-top:4px;">Door Swing Direction</div>' +
            '<div class="seg-row">' +
              '<button id="rei-sw-in" class="' + (swingDir === 'in' ? 'active' : '') + '"' + disOp + '>Inswing (Room)</button>' +
              '<button id="rei-sw-out" class="' + (swingDir === 'out' ? 'active' : '') + '"' + disOp + '>Outswing</button>' +
            '</div>' +
            (op.type === 'door'
              ? '<div style="font-size:10px;color:var(--muted);margin-top:4px;">Hinge Side</div>' +
                '<div class="seg-row">' +
                  '<button id="rei-hg-l" class="' + (hingeSide === 'left' ? 'active' : '') + '"' + disOp + '>Left Hinge</button>' +
                  '<button id="rei-hg-r" class="' + (hingeSide === 'right' ? 'active' : '') + '"' + disOp + '>Right Hinge</button>' +
                '</div>'
              : '')
          : '') +
        '<div class="mini-row" style="margin-top:6px;">' +
          '<button class="mini-btn danger" id="rei-del"' + disOp + '>Delete Opening</button>' +
        '</div>';

      el.classList.add('show');
      document.getElementById('rei-close').onclick = clearSelection;
      document.getElementById('rei-lock-btn').onclick = function() {
        if (opLocked && allOpLocked && !op.locked) {
          if (TV.History && TV.History.setGlobalLocks) TV.History.setGlobalLocks({ allOpenings: false }, 'Unlock All Openings');
          if (TV.showToast) TV.showToast('🔓 Unlocked all openings');
          return;
        }
        var s = getSpec(); if (!s || !s.openings[editSel.idx]) return;
        s.openings[editSel.idx].locked = !s.openings[editSel.idx].locked;
        commitSpec(s, true, (s.openings[editSel.idx].locked ? 'Lock ' : 'Unlock ') + (titleMap[op.type] || 'Opening'));
        if (TV.History && TV.History.syncUI) TV.History.syncUI();
        if (TV.showToast) TV.showToast(s.openings[editSel.idx].locked ? '🔒 Locked opening' : '🔓 Unlocked opening');
      };
      document.getElementById('rei-op-type').onchange = function() {
        var s = getSpec(); if (!s || !s.openings[editSel.idx]) return;
        s.openings[editSel.idx].type = this.value;
        if (this.value === 'window') {
          if (!s.openings[editSel.idx].sillY) s.openings[editSel.idx].sillY = 32;
          if (s.openings[editSel.idx].h > 66) s.openings[editSel.idx].h = 48;
        } else {
          s.openings[editSel.idx].sillY = 0;
          if (s.openings[editSel.idx].h < 72) s.openings[editSel.idx].h = 80;
        }
        commitSpec(s, true);
      };
      document.getElementById('rei-op-wall').onchange = function() {
        var s = getSpec(); if (!s || !s.openings[editSel.idx]) return;
        s.openings[editSel.idx].wall = this.value;
        s.openings[editSel.idx].offset = 0;
        commitSpec(s, true);
      };
      var offRng = document.getElementById('rei-off');
      offRng.oninput = function() {
        var v = Number(this.value) || 0;
        document.getElementById('rei-off-val').textContent = v + '"';
        var s = getSpec(); if (!s || !s.openings[editSel.idx]) return;
        s.openings[editSel.idx].offset = v;
        if (TV.previewCustomRoomSpec) previewSpec(s);
        var tg = TV.getRoomEditTargets && TV.getRoomEditTargets().openings[editSel.idx];
        clearEditHelper();
        if (tg) { tg.updateMatrixWorld(true); editHelper = new THREE.BoxHelper(tg, 0x38bdf8); TV.scene.add(editHelper); }
      };
      offRng.onchange = function() {
        var s = getSpec(); if (!s || !s.openings[editSel.idx]) return;
        s.openings[editSel.idx].offset = Number(this.value) || 0;
        commitSpec(s, true);
      };
      function bindOpNum(id, key) {
        var inp = document.getElementById(id);
        if (!inp) return;
        inp.onchange = function() {
          var s = getSpec(); if (!s || !s.openings[editSel.idx]) return;
          s.openings[editSel.idx][key] = Number(this.value) || s.openings[editSel.idx][key];
          commitSpec(s, true);
        };
      }
      bindOpNum('rei-ow', 'w');
      bindOpNum('rei-oh', 'h');
      bindOpNum('rei-sill', 'sillY');
      var swIn = document.getElementById('rei-sw-in');
      var swOut = document.getElementById('rei-sw-out');
      if (swIn) swIn.onclick = function() { var s = getSpec(); if (!s) return; s.openings[editSel.idx].swing = 'in'; commitSpec(s, true); };
      if (swOut) swOut.onclick = function() { var s = getSpec(); if (!s) return; s.openings[editSel.idx].swing = 'out'; commitSpec(s, true); };
      var hgL = document.getElementById('rei-hg-l');
      var hgR = document.getElementById('rei-hg-r');
      if (hgL) hgL.onclick = function() { var s = getSpec(); if (!s) return; s.openings[editSel.idx].hinge = 'left'; commitSpec(s, true); };
      if (hgR) hgR.onclick = function() { var s = getSpec(); if (!s) return; s.openings[editSel.idx].hinge = 'right'; commitSpec(s, true); };
      document.getElementById('rei-del').onclick = function() {
        var s = getSpec(); if (!s) return;
        s.openings.splice(editSel.idx, 1);
        editSel = null;
        commitSpec(s, true);
      };
      return;
    }

    if (editSel.kind === 'partition') {
      var pt = spec.partitions[editSel.idx];
      if (!pt) { clearSelection(); return; }
      var axis = pt.axis === 'z' ? 'z' : 'x';
      var s0 = Number(pt.start) || -48, s1 = Number(pt.end) || 48;
      if (s1 < s0) { var tmp = s0; s0 = s1; s1 = tmp; }
      var len = Math.round(s1 - s0);
      var ph = Math.round(Number(pt.h) || spec.h || 96);
      var th = Number(pt.thick) || 4.5;
      var isHalf = ph < (spec.h - 2);
      var opType = (pt.opening && pt.opening.type) ? pt.opening.type : 'none';
      var opW = (pt.opening && Number(pt.opening.w)) ? Math.round(Number(pt.opening.w)) : (opType === 'archway' ? 54 : 30);

      el.innerHTML =
        '<button class="close-ins" id="rei-close" title="Deselect">×</button>' +
        '<h4>' + escHtml(pt.label || ('Partition #' + (editSel.idx + 1))) + '</h4>' +
        '<div style="font-size:10px;color:var(--muted);margin-bottom:5px;">Drag wall on floor in 3D or edit below</div>' +
        '<div style="display:flex;gap:4px;margin-bottom:5px;">' +
          '<input type="text" class="text-input" id="rei-pt-label" value="' + escHtml(pt.label || 'Wall') + '" style="flex:1;padding:3px 6px;font-size:11px;" />' +
          '<select class="select-input" id="rei-pt-axis" style="flex:0 0 auto;width:96px;padding:3px 5px;font-size:11px;">' +
            '<option value="x"' + (axis === 'x' ? ' selected' : '') + '>Left ↔ Right</option>' +
            '<option value="z"' + (axis === 'z' ? ' selected' : '') + '>Front ↔ Back</option>' +
          '</select>' +
        '</div>' +
        '<div class="seg-row">' +
          '<button id="rei-pt-full" class="' + (!isHalf ? 'active' : '') + '">Full Height (' + Math.round(spec.h) + '")</button>' +
          '<button id="rei-pt-half" class="' + (isHalf ? 'active' : '') + '">Half-Wall (42")</button>' +
        '</div>' +
        '<div class="dim-grid" style="grid-template-columns:repeat(4,1fr);">' +
          '<div class="dim-field">' + (axis === 'x' ? 'Z Pos"' : 'X Pos"') + '<input type="number" id="rei-pt-pos" step="2" value="' + Math.round(Number(pt.pos) || 0) + '" /></div>' +
          '<div class="dim-field">Len"<input type="number" id="rei-pt-len" min="12" max="420" step="2" value="' + len + '" /></div>' +
          '<div class="dim-field">H"<input type="number" id="rei-pt-h" min="24" max="' + Math.round(spec.h) + '" step="2" value="' + ph + '" /></div>' +
          '<div class="dim-field">Thick"<input type="number" id="rei-pt-th" min="2.5" max="10" step="0.5" value="' + th + '" /></div>' +
        '</div>' +
        '<div style="display:flex;gap:5px;align-items:center;margin-top:4px;">' +
          '<select class="select-input" id="rei-pt-op" style="flex:1;padding:3px 5px;font-size:11px;">' +
            '<option value="none"' + (opType === 'none' ? ' selected' : '') + '>Solid Wall</option>' +
            '<option value="door"' + (opType === 'door' ? ' selected' : '') + '>With Doorway</option>' +
            '<option value="archway"' + (opType === 'archway' ? ' selected' : '') + '>Open Archway</option>' +
            '<option value="pass-through"' + (opType === 'pass-through' ? ' selected' : '') + '>Pass-Through</option>' +
          '</select>' +
          (opType !== 'none'
            ? '<input type="number" class="text-input" id="rei-pt-opw" value="' + opW + '" min="20" max="144" step="2" title="Opening Width" style="width:52px;padding:3px 4px;font-size:11px;" />'
            : '') +
        '</div>' +
        '<div class="mini-row" style="margin-top:6px;">' +
          '<button class="mini-btn danger" id="rei-del">Delete Partition</button>' +
        '</div>';

      el.classList.add('show');
      document.getElementById('rei-close').onclick = clearSelection;
      document.getElementById('rei-pt-label').onchange = function() {
        var s = getSpec(); if (!s || !s.partitions[editSel.idx]) return;
        s.partitions[editSel.idx].label = this.value.trim().slice(0, 32) || 'Wall';
        commitSpec(s, true);
      };
      document.getElementById('rei-pt-axis').onchange = function() {
        var s = getSpec(); if (!s || !s.partitions[editSel.idx]) return;
        s.partitions[editSel.idx].axis = this.value === 'z' ? 'z' : 'x';
        commitSpec(s, true);
      };
      document.getElementById('rei-pt-full').onclick = function() {
        var s = getSpec(); if (!s || !s.partitions[editSel.idx]) return;
        s.partitions[editSel.idx].h = s.h;
        commitSpec(s, true);
      };
      document.getElementById('rei-pt-half').onclick = function() {
        var s = getSpec(); if (!s || !s.partitions[editSel.idx]) return;
        s.partitions[editSel.idx].h = 42;
        s.partitions[editSel.idx].opening = null;
        commitSpec(s, true);
      };
      document.getElementById('rei-pt-pos').onchange = function() {
        var s = getSpec(); if (!s || !s.partitions[editSel.idx]) return;
        s.partitions[editSel.idx].pos = Number(this.value) || 0;
        commitSpec(s, true);
      };
      document.getElementById('rei-pt-len').onchange = function() {
        var s = getSpec(); if (!s || !s.partitions[editSel.idx]) return;
        var p = s.partitions[editSel.idx];
        var mid = ((Number(p.start) || 0) + (Number(p.end) || 0)) / 2;
        var nl = Math.max(12, Math.min(420, Number(this.value) || 48));
        var lim = (p.axis === 'z' ? s.d : s.w) / 2;
        p.start = Math.max(-lim, Math.round(mid - nl / 2));
        p.end = Math.min(lim, Math.round(mid + nl / 2));
        commitSpec(s, true);
      };
      document.getElementById('rei-pt-h').onchange = function() {
        var s = getSpec(); if (!s || !s.partitions[editSel.idx]) return;
        s.partitions[editSel.idx].h = Math.max(24, Math.min(s.h, Number(this.value) || s.h));
        commitSpec(s, true);
      };
      document.getElementById('rei-pt-th').onchange = function() {
        var s = getSpec(); if (!s || !s.partitions[editSel.idx]) return;
        s.partitions[editSel.idx].thick = Math.max(2.5, Math.min(10, Number(this.value) || 4.5));
        commitSpec(s, true);
      };
      document.getElementById('rei-pt-op').onchange = function() {
        var s = getSpec(); if (!s || !s.partitions[editSel.idx]) return;
        var p = s.partitions[editSel.idx];
        if (this.value === 'none') p.opening = null;
        else p.opening = { type: this.value, offset: 0, w: this.value === 'archway' ? 54 : 30, h: this.value === 'pass-through' ? 36 : Math.min(80, p.h - 8), sillY: this.value === 'pass-through' ? 36 : 0 };
        commitSpec(s, true);
      };
      var opWInp = document.getElementById('rei-pt-opw');
      if (opWInp) {
        opWInp.onchange = function() {
          var s = getSpec(); if (!s || !s.partitions[editSel.idx] || !s.partitions[editSel.idx].opening) return;
          s.partitions[editSel.idx].opening.w = Math.max(20, Math.min(144, Number(this.value) || 32));
          commitSpec(s, true);
        };
      }
      document.getElementById('rei-del').onclick = function() {
        var s = getSpec(); if (!s) return;
        s.partitions.splice(editSel.idx, 1);
        editSel = null;
        commitSpec(s, true);
      };
    }
  }

  function pickRoomEditTarget(cx, cy) {
    if (!TV.room || !TV.room.isCustomRoom || !TV.getRoomEditTargets) return null;
    var targets = TV.getRoomEditTargets();
    var roots = [];
    (targets.openings || []).forEach(function(g) { if (g && g.parent && g.parent.visible) roots.push(g); });
    (targets.partitions || []).forEach(function(g) { if (g && g.visible) roots.push(g); });
    if (!roots.length) return null;

    var rect = TV.dom.getBoundingClientRect();
    ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, TV.camera);
    var hits = raycaster.intersectObjects(roots, true);
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      if (o.userData && o.userData.noPick) continue;
      var cur = o;
      while (cur) {
        if (cur.userData && cur.userData.roomEdit) {
          return { kind: cur.userData.roomEdit, idx: cur.userData.idx, point: hits[i].point.clone() };
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  if (TV.pointerHooks) {
    TV.pointerHooks.push({
      onDown: function(cx, cy) {
        if (!TV.room || !TV.room.isCustomRoom) return false;
        var hit = pickRoomEditTarget(cx, cy);
        if (!hit) {
          if (editSel) clearSelection();
          // Click a different room's floor in 3D to switch Active Room cleanly!
          var MRf = TV.MultiRoom;
          var fullSp = getFullSpec();
          if (MRf && fullSp && MRf.isMultiRoom(fullSp) && TV.groups && TV.groups.customRoom) {
            var rectF = TV.dom.getBoundingClientRect();
            ndc.x = ((cx - rectF.left) / rectF.width) * 2 - 1;
            ndc.y = -((cy - rectF.top) / rectF.height) * 2 + 1;
            raycaster.setFromCamera(ndc, TV.camera);
            var fHits = raycaster.intersectObjects(TV.groups.customRoom.children, true);
            for (var fi = 0; fi < fHits.length; fi++) {
              var fo = fHits[fi].object;
              if (fo.userData && fo.userData.isRoomFloor && fo.userData.roomId) {
                if (fo.userData.roomId !== MRf.getActiveRoomId(fullSp)) {
                  fullSp.activeRoomId = fo.userData.roomId;
                  TV.updateCustomRoomSpec(fullSp);
                  renderEditor();
                }
                break;
              }
            }
          }
          return false;
        }
        selectRoomEdit(hit.kind, hit.idx);
        var spec = getSpec();
        if (!spec) return true;
        if (hit.kind === 'opening') {
          var op = spec.openings[hit.idx];
          var wm = op ? getWallMeta(op.wall) : null;
          if (!op || !wm) return true;
          var normal = new THREE.Vector3(Math.sin(wm.rotY), 0, Math.cos(wm.rotY));
          var tangent = new THREE.Vector3(Math.cos(wm.rotY), 0, -Math.sin(wm.rotY));
          var wallOrigin = new THREE.Vector3(wm.x, 0, wm.z);
          var plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, wallOrigin);
          var hitPt = new THREE.Vector3();
          var startAlong = raycaster.ray.intersectPlane(plane, hitPt)
            ? hitPt.clone().sub(wallOrigin).dot(tangent)
            : (Number(op.offset) || 0);
          dragState = {
            kind: 'opening', idx: hit.idx, plane: plane, origin: wallOrigin, tangent: tangent,
            startAlong: startAlong, origOffset: Number(op.offset) || 0, wallLen: wm.len, moved: false
          };
        } else {
          var pt = spec.partitions[hit.idx];
          if (!pt) return true;
          var floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -Math.min(24, (Number(pt.h) || 48) / 2));
          var fHit = new THREE.Vector3();
          if (!raycaster.ray.intersectPlane(floorPlane, fHit)) fHit.copy(hit.point);
          dragState = {
            kind: 'partition', idx: hit.idx, plane: floorPlane,
            startX: fHit.x, startZ: fHit.z,
            origPos: Number(pt.pos) || 0, origStart: Number(pt.start) || -48, origEnd: Number(pt.end) || 48,
            axis: pt.axis === 'z' ? 'z' : 'x', moved: false
          };
        }
        return true;
      },
      onMove: function(cx, cy) {
        if (!dragState) return;
        var rect = TV.dom.getBoundingClientRect();
        ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
        ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(ndc, TV.camera);
        var pt3 = new THREE.Vector3();
        if (!raycaster.ray.intersectPlane(dragState.plane, pt3)) return;
        var spec = getSpec();
        if (!spec) return;

        if (dragState.kind === 'opening') {
          var op = spec.openings[dragState.idx];
          if (!op) return;
          if (isOpeningLocked(op)) {
            if (TV.History && TV.History.notifyLockedToast) TV.History.notifyLockedToast();
            return;
          }
          var curAlong = pt3.clone().sub(dragState.origin).dot(dragState.tangent);
          var ow = Number(op.w) || 36;
          var maxOff = Math.max(0, dragState.wallLen / 2 - ow / 2 - 4);
          var nextOff = Math.round(Math.max(-maxOff, Math.min(maxOff, dragState.origOffset + (curAlong - dragState.startAlong))));
          if (nextOff === op.offset) return;
          dragState.moved = true;
          op.offset = nextOff;
          if (TV.previewCustomRoomSpec) previewSpec(spec);
          var offEl = document.getElementById('rei-off');
          var offV = document.getElementById('rei-off-val');
          if (offEl) offEl.value = String(nextOff);
          if (offV) offV.textContent = nextOff + '"';
          var tg = TV.getRoomEditTargets && TV.getRoomEditTargets().openings[dragState.idx];
          clearEditHelper();
          if (tg) { tg.updateMatrixWorld(true); editHelper = new THREE.BoxHelper(tg, 0x38bdf8); TV.scene.add(editHelper); }
        } else {
          var pt = spec.partitions[dragState.idx];
          if (!pt) return;
          if (isPartitionLocked(pt)) {
            if (TV.History && TV.History.notifyLockedToast) TV.History.notifyLockedToast();
            return;
          }
          var dx = pt3.x - dragState.startX;
          var dz = pt3.z - dragState.startZ;
          var hw = spec.w / 2, hd = spec.d / 2;
          var len = Math.abs(dragState.origEnd - dragState.origStart);
          var sMin = Math.min(dragState.origStart, dragState.origEnd);
          if (dragState.axis === 'x') {
            var nextPos = Math.round(Math.max(-hd + 6, Math.min(hd - 6, dragState.origPos + dz)));
            var nextS = Math.round(Math.max(-hw, Math.min(hw - len, sMin + dx)));
            if (nextPos === pt.pos && nextS === pt.start) return;
            dragState.moved = true;
            pt.pos = nextPos; pt.start = nextS; pt.end = nextS + len;
          } else {
            var nextPosZ = Math.round(Math.max(-hw + 6, Math.min(hw - 6, dragState.origPos + dx)));
            var nextSZ = Math.round(Math.max(-hd, Math.min(hd - len, sMin + dz)));
            if (nextPosZ === pt.pos && nextSZ === pt.start) return;
            dragState.moved = true;
            pt.pos = nextPosZ; pt.start = nextSZ; pt.end = nextSZ + len;
          }
          if (TV.previewCustomRoomSpec) previewSpec(spec);
          var posInp = document.getElementById('rei-pt-pos');
          if (posInp) posInp.value = String(pt.pos);
          var pg = TV.getRoomEditTargets && TV.getRoomEditTargets().partitions[dragState.idx];
          clearEditHelper();
          if (pg) { pg.updateMatrixWorld(true); editHelper = new THREE.BoxHelper(pg, 0x38bdf8); TV.scene.add(editHelper); }
        }
      },
      onUp: function() {
        if (dragState && dragState.moved) {
          var lbl = dragState.kind === 'opening' ? 'Move Opening' : 'Move Partition';
          var s = getSpec();
          if (s) commitSpec(s, true, lbl);
        }
        dragState = null;
      },
      onCancel: function() { dragState = null; }
    });
  }

  bindCustomStageBarOnce();
  if (TV.onRoomChange) {
    TV.onRoomChange(function() {
      renderEditor();
      if (!TV.room || !TV.room.isCustomRoom) clearSelection();
      else syncEditSelectionVisuals();
    });
  }
  renderEditor();

  function unlockAllOpeningsAndPartitions() {
    var full = getFullSpec();
    if (!full) return;
    var rooms = (TV.MultiRoom && TV.MultiRoom.isMultiRoom(full)) ? TV.MultiRoom.normalizeRooms(full) : [full];
    rooms.forEach(function(r) {
      (r.openings || []).forEach(function(op) { if (op) op.locked = false; });
      (r.partitions || []).forEach(function(pt) { if (pt) pt.locked = false; });
    });
    if (TV.MultiRoom && TV.MultiRoom.isMultiRoom(full)) {
      full.rooms = rooms;
      TV.MultiRoom.syncRootToSpec(full);
    }
    if (TV.updateCustomRoomSpec) TV.updateCustomRoomSpec(full);
    renderEditor();
    syncEditSelectionVisuals();
  }

  function deleteSelectedIfUnlocked() {
    if (!editSel) return false;
    var s = getSpec();
    if (!s) return false;
    if (editSel.kind === 'opening') {
      var op = s.openings[editSel.idx];
      if (!op) return false;
      if (isOpeningLocked(op)) {
        if (TV.History && TV.History.notifyLockedToast) TV.History.notifyLockedToast();
        return true;
      }
      s.openings.splice(editSel.idx, 1);
      editSel = null;
      commitSpec(s, true, 'Delete Opening');
      return true;
    }
    if (editSel.kind === 'partition') {
      var pt = s.partitions[editSel.idx];
      if (!pt) return false;
      if (isPartitionLocked(pt)) {
        if (TV.History && TV.History.notifyLockedToast) TV.History.notifyLockedToast();
        return true;
      }
      s.partitions.splice(editSel.idx, 1);
      editSel = null;
      commitSpec(s, true, 'Delete Partition');
      return true;
    }
    return false;
  }

  TV.RoomEditor = {
    render: renderEditor,
    selectOpening: function(idx) { selectRoomEdit('opening', idx); },
    selectPartition: function(idx) { selectRoomEdit('partition', idx); },
    clearSelection: clearSelection,
    syncSelection: syncEditSelectionVisuals,
    unlockAllOpeningsAndPartitions: unlockAllOpeningsAndPartitions,
    deleteSelectedIfUnlocked: deleteSelectedIfUnlocked,
    getSelection: function() { return editSel ? Object.assign({}, editSel) : null; }
  };
})();
