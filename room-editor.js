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
    { label: 'Utility', items: [
      ['concrete', 'Polished Concrete'],
      ['plywood', 'Plywood Subfloor']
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
      ['beadboard', 'Vertical Beadboard Paneling'],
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

  function getSpec() {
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

  function commitSpec(spec, rerender) {
    if (!TV.updateCustomRoomSpec) return;
    TV.updateCustomRoomSpec(spec);
    if (rerender) renderEditor();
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
                  '<option value="french-door"' + (op.type === 'french-door' ? ' selected' : '') + '>French Door</option>' +
                  '<option value="archway"' + (op.type === 'archway' ? ' selected' : '') + '>Archway</option>' +
                '</select>' +
                '<select class="select-input op-wall" style="flex:1;padding:3px 5px;font-size:11px;">' +
                  wallOptionsHtml(op.wall, isL) +
                '</select>' +
                '<button class="mini-btn danger op-del" style="flex:0 0 auto;padding:2px 7px;" title="Remove">×</button>' +
              '</div>' +
              '<div class="dim-grid" style="grid-template-columns:repeat(' + (isWin ? 4 : 3) + ',1fr);gap:4px;">' +
                '<label style="font-size:10px;">W"<input type="number" class="op-w" value="' + Math.round(Number(op.w) || 36) + '" min="18" max="144" step="2" /></label>' +
                '<label style="font-size:10px;">H"<input type="number" class="op-h" value="' + Math.round(Number(op.h) || (isWin ? 48 : 80)) + '" min="24" max="120" step="2" /></label>' +
                '<label style="font-size:10px;">Slide"<input type="number" class="op-off" value="' + Math.round(Number(op.offset) || 0) + '" min="-200" max="200" step="4" /></label>' +
                (isWin ? '<label style="font-size:10px;">Sill"<input type="number" class="op-sill" value="' + Math.round(Number(op.sillY !== undefined ? op.sillY : 32)) + '" min="12" max="72" step="2" /></label>' : '') +
              '</div>' +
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

    host.innerHTML =
      '<div class="section">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
          '<div class="section-title" style="margin:0;">Room Shape &amp; Dimensions</div>' +
          '<button class="mini-btn primary" id="re-export-bp" style="flex:0 0 auto;padding:3px 8px;font-size:10.5px;">📐 2D Blueprint</button>' +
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

      '<div class="section">' +
        '<div class="section-title">Flooring &amp; Wall Coverings</div>' +
        '<div class="door-cfg-row"><label>Flooring</label>' +
          '<select class="select-input" id="re-floor-type">' +
            groupedOptionsHtml(FLOOR_GROUPS, spec.floorType || 'hardwood') +
          '</select>' +
        '</div>' +
        '<div class="color-row"><span>Floor Color / Stain</span><input type="color" id="re-floor-col" value="' + floorHex + '" /></div>' +
        '<div class="door-cfg-row" style="margin-top:4px;"><label>Wall Material</label>' +
          '<select class="select-input" id="re-wall-mat">' +
            groupedOptionsHtml(WALL_GROUPS, spec.wallMaterial || 'paint') +
          '</select>' +
        '</div>' +
        '<div class="color-row"><span>Wall Base Color</span><input type="color" id="re-wall-col" value="' + escHtml(spec.wallColor || '#e9e6df') + '" /></div>' +
        '<div class="color-row"><span>Trim / Molding</span><input type="color" id="re-trim-col" value="' + escHtml(spec.trimColor || '#ffffff') + '" /></div>' +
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
            '<div class="color-row"><span>Accent Color</span><input type="color" id="re-acc-col" value="' + escHtml(accCol) + '" /></div>'
          : '') +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">Windows &amp; Doors (' + spec.openings.length + ')</div>' +
        '<div class="mini-row" style="margin-bottom:7px;flex-wrap:wrap;">' +
          '<button class="mini-btn" id="re-add-win">+ Window</button>' +
          '<button class="mini-btn" id="re-add-door">+ Door</button>' +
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

    // ---- Bind Shape & Dimensions ----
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
    document.getElementById('re-trim-col').oninput = function() {
      var s = getSpec(); if (!s) return;
      s.trimColor = this.value;
      commitSpec(s, false);
    };
    document.getElementById('re-acc-wall').onchange = function() {
      var s = getSpec(); if (!s) return;
      s.accentWall = this.value === 'none' ? null : { wall: this.value, color: accCol, material: accMat };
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

    // ---- Bind Openings ----
    function addOpening(type) {
      var s = getSpec(); if (!s) return;
      var defW = type === 'french-door' ? 64 : type === 'archway' ? 54 : type === 'door' ? 32 : 36;
      var defH = type === 'window' ? 48 : 80;
      var defWall = type === 'window' ? 'right' : 'left';
      s.openings.push({ wall: defWall, type: type, offset: 0, w: defW, h: defH, sillY: type === 'window' ? 32 : 0 });
      commitSpec(s, true);
    }
    document.getElementById('re-add-win').onclick = function() { addOpening('window'); };
    document.getElementById('re-add-door').onclick = function() { addOpening('door'); };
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
      var prevType = op.type;
      op.type = tEl.value;
      op.wall = wEl.value;
      op.w = Number(owEl.value) || 36;
      op.h = Number(ohEl.value) || (op.type === 'window' ? 48 : 80);
      op.offset = Number(offEl.value) || 0;
      op.sillY = op.type === 'window' ? (sillEl ? Number(sillEl.value) || 32 : 32) : 0;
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

  if (TV.onRoomChange) {
    TV.onRoomChange(function() {
      renderEditor();
    });
  }
  renderEditor();

  TV.RoomEditor = { render: renderEditor };
})();
