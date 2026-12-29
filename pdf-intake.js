(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV) return;

  var PDFJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  var PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  var pdfJsPromise = null;

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function ensurePdfJs() {
    if (window.pdfjsLib) {
      if (window.pdfjsLib.GlobalWorkerOptions) window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
      return Promise.resolve(window.pdfjsLib);
    }
    if (pdfJsPromise) return pdfJsPromise;
    pdfJsPromise = new Promise(function(resolve, reject) {
      var sc = document.createElement('script');
      sc.src = PDFJS_CDN;
      sc.async = true;
      sc.onload = function() {
        if (window.pdfjsLib) {
          if (window.pdfjsLib.GlobalWorkerOptions) window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
          resolve(window.pdfjsLib);
        } else {
          reject(new Error('PDF.js loaded without pdfjsLib global'));
        }
      };
      sc.onerror = function() {
        pdfJsPromise = null;
        reject(new Error('Could not load PDF.js library'));
      };
      document.head.appendChild(sc);
    });
    return pdfJsPromise;
  }

  function autoClassifyPageText(text) {
    var t = String(text || '').toLowerCase();
    var isBoilerplate = /(terms and conditions|contract agreement|signature|warranty|payment schedule|scope of work|general conditions|cover sheet|invoice|estimate total|disclaimer)/.test(t) &&
      !/(floor\s*plan|vanity|alcove|shower|bathtub|toilet|kitchen island|\d+'\s*-?\s*\d+")/.test(t);
    if (isBoilerplate) return { tag: 'Spec / Fixture Sheet', select: false, reason: 'Contract / text page' };

    if (/(spec\s*schedule|fixture\s*allowance|finish\s*schedule|model\s*#|sku\b)/.test(t) && !/(floor\s*plan|floorplan|scale\s*:|room\s*dimensions)/.test(t)) {
      return { tag: 'Spec / Fixture Sheet', select: false, reason: 'Spec / fixture sheet' };
    }
    if (/(floor\s*plan|floorplan|bathroom\s*plan|kitchen\s*plan|layout|scale\s*:|1\/4"|room\s*dimensions|\d+['’′]\s*-\s*\d+)/.test(t)) {
      return { tag: 'Floorplan', select: true, reason: 'Detected floorplan / dimensions' };
    }
    if (/(elevation|section|wall\s*detail|wainscot|tile\s*height|ceiling\s*height)/.test(t)) {
      return { tag: 'Elevation', select: true, reason: 'Detected elevation / wall view' };
    }
    if (/(spec|schedule|fixture|kohler|moen|delta|allowance)/.test(t)) {
      return { tag: 'Spec / Fixture Sheet', select: false, reason: 'Spec / fixture list' };
    }
    return { tag: 'Inspo Photo', select: false, reason: '' };
  }

  function renderPageToDataUrl(pdfDoc, pageNum, maxEdge, quality) {
    return pdfDoc.getPage(pageNum).then(function(page) {
      var baseVp = page.getViewport({ scale: 1.0 });
      var longest = Math.max(baseVp.width || 1, baseVp.height || 1);
      var sc = Math.max(0.25, Math.min(3.5, (maxEdge || 1800) / longest));
      var vp = page.getViewport({ scale: sc });
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function() {
        var out = canvas.toDataURL('image/webp', quality || 0.84);
        if (out.indexOf('data:image/webp') !== 0) out = canvas.toDataURL('image/jpeg', quality || 0.85);
        return { dataUrl: out, w: canvas.width, h: canvas.height };
      });
    });
  }

  // ---- Multi-Page PDF Picker Modal ----
  function openPdfPickerModal(file, onConfirm) {
    var modal = document.getElementById('profile-modal');
    if (!modal || !file) return;

    modal.innerHTML =
      '<div class="modal-card" style="width:min(760px,95vw);max-height:92vh;overflow:auto;">' +
        '<div class="modal-head">' +
          '<h3>📄 Select PDF Pages — ' + escHtml(file.name) + '</h3>' +
          '<button class="icon-btn" id="pdfp-close">✕</button>' +
        '</div>' +
        '<div id="pdfp-status" style="font-size:12px;color:var(--muted);padding:14px 4px;">Loading PDF pages &amp; scanning for floorplans...</div>' +
      '</div>';
    modal.classList.add('show');
    document.getElementById('pdfp-close').onclick = function() { modal.classList.remove('show'); };

    var reader = new FileReader();
    reader.onerror = function() {
      var st = document.getElementById('pdfp-status');
      if (st) st.textContent = 'Could not read PDF file.';
    };
    reader.onload = function() {
      var buf = reader.result;
      ensurePdfJs().then(function(pdfjsLib) {
        return pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
      }).then(function(pdfDoc) {
        var total = Math.min(pdfDoc.numPages || 0, 30);
        var pageInfos = [];
        var chain = Promise.resolve();
        var autoCount = 0;

        for (var p = 1; p <= total; p++) {
          (function(pNum) {
            chain = chain.then(function() {
              return pdfDoc.getPage(pNum).then(function(page) {
                return page.getTextContent().catch(function() { return { items: [] }; }).then(function(tc) {
                  var txt = (tc.items || []).map(function(it) { return it.str || ''; }).join(' ').replace(/\s+/g, ' ').trim();
                  var cls = autoClassifyPageText(txt);
                  var sel = cls.select && autoCount < 4;
                  if (sel) autoCount++;
                  return renderPageToDataUrl(pdfDoc, pNum, 240, 0.72).then(function(thumb) {
                    pageInfos.push({
                      pageNum: pNum,
                      thumbUrl: thumb.dataUrl,
                      text: txt,
                      tag: cls.tag,
                      reason: cls.reason,
                      selected: sel
                    });
                  });
                });
              });
            });
          })(p);
        }

        return chain.then(function() {
          if (autoCount === 0 && pageInfos.length > 0) {
            pageInfos[0].selected = true;
            pageInfos[0].tag = 'Floorplan';
          }
          renderPickerGrid(pdfDoc, file, pageInfos, onConfirm);
        });
      }).catch(function(err) {
        var st = document.getElementById('pdfp-status');
        if (st) st.innerHTML = '<div class="warn-pill severe">PDF preview error: ' + escHtml(err && err.message ? err.message : 'Unable to parse PDF') + '</div>';
      });
    };
    reader.readAsArrayBuffer(file);
  }

  function renderPickerGrid(pdfDoc, file, pageInfos, onConfirm) {
    var modal = document.getElementById('profile-modal');
    if (!modal) return;
    var TAGS = ['Floorplan', 'Elevation', 'Spec / Fixture Sheet', 'Inspo Photo'];

    function selectedCount() {
      return pageInfos.filter(function(p) { return p.selected; }).length;
    }

    function draw() {
      var cnt = selectedCount();
      var gridHtml = pageInfos.map(function(pi, idx) {
        var tagOpts = TAGS.map(function(tg) {
          return '<option value="' + escHtml(tg) + '"' + (pi.tag === tg ? ' selected' : '') + '>' + escHtml(tg) + '</option>';
        }).join('');
        return (
          '<div class="proj-card' + (pi.selected ? ' active' : '') + '" data-pidx="' + idx + '" style="padding:7px;display:flex;flex-direction:column;gap:5px;">' +
            '<label style="display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;cursor:pointer;">' +
              '<input type="checkbox" class="pdfp-chk"' + (pi.selected ? ' checked' : '') + ' />' +
              'Page ' + pi.pageNum +
              (pi.reason ? ' <span style="font-size:9.5px;font-weight:500;color:#7dd3fc;">(' + escHtml(pi.reason) + ')</span>' : '') +
            '</label>' +
            '<div style="background:#fff;border-radius:5px;overflow:hidden;border:1px solid var(--panel-border);cursor:pointer;" class="pdfp-imgwrap">' +
              '<img src="' + pi.thumbUrl + '" alt="Page ' + pi.pageNum + '" style="width:100%;height:145px;object-fit:contain;display:block;" />' +
            '</div>' +
            '<select class="select-input pdfp-tag" style="font-size:10.5px;padding:3px 5px;">' + tagOpts + '</select>' +
            (pi.text ? '<div style="font-size:9.5px;color:var(--muted);max-height:26px;overflow:hidden;text-overflow:ellipsis;">' + escHtml(pi.text.slice(0, 90)) + '</div>' : '') +
          '</div>'
        );
      }).join('');

      modal.innerHTML =
        '<div class="modal-card" style="width:min(820px,95vw);max-height:92vh;overflow:auto;">' +
          '<div class="modal-head">' +
            '<h3>📄 Pick Relevant PDF Pages (' + pageInfos.length + ' total)</h3>' +
            '<button class="icon-btn" id="pdfp-close">✕</button>' +
          '</div>' +
          '<div style="font-size:11.5px;color:var(--muted);margin-bottom:8px;line-height:1.4;">' +
            'Select up to <strong>4 relevant pages</strong> (skip cover/contract pages). Selected pages are rendered at high resolution (<strong>1800px</strong>) so tiny dimensions stay razor sharp.' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:8px;margin-bottom:10px;" id="pdfp-grid">' +
            gridHtml +
          '</div>' +
          '<div class="mini-row" style="position:sticky;bottom:0;background:rgba(15,23,42,0.96);padding-top:8px;border-top:1px solid var(--panel-border);">' +
            '<button class="mini-btn" id="pdfp-clear" style="flex:0 0 auto;">Clear All</button>' +
            '<button class="mini-btn primary" id="pdfp-confirm"' + (cnt === 0 ? ' disabled' : '') + '>Use Selected Pages (' + cnt + ' / 4)</button>' +
          '</div>' +
        '</div>';

      document.getElementById('pdfp-close').onclick = function() { modal.classList.remove('show'); };
      document.getElementById('pdfp-clear').onclick = function() {
        pageInfos.forEach(function(p) { p.selected = false; });
        draw();
      };
      var gridEl = document.getElementById('pdfp-grid');
      gridEl.onclick = function(e) {
        if (e.target.closest('select')) return;
        var card = e.target.closest('[data-pidx]');
        if (!card) return;
        var idx = Number(card.getAttribute('data-pidx'));
        var pi = pageInfos[idx];
        if (!pi) return;
        if (e.target.classList.contains('pdfp-chk')) {
          if (e.target.checked && selectedCount() >= 4) {
            e.target.checked = false;
            if (TV.showToast) TV.showToast('Select up to 4 pages max for crispest AI accuracy');
            return;
          }
          pi.selected = e.target.checked;
          draw();
        } else if (e.target.closest('.pdfp-imgwrap')) {
          if (!pi.selected && selectedCount() >= 4) {
            if (TV.showToast) TV.showToast('Select up to 4 pages max for crispest AI accuracy');
            return;
          }
          pi.selected = !pi.selected;
          draw();
        }
      };
      gridEl.onchange = function(e) {
        var sel = e.target.closest('.pdfp-tag');
        if (!sel) return;
        var card = sel.closest('[data-pidx]');
        var idx = Number(card.getAttribute('data-pidx'));
        if (pageInfos[idx]) pageInfos[idx].tag = sel.value;
      };

      document.getElementById('pdfp-confirm').onclick = function() {
        var chosen = pageInfos.filter(function(p) { return p.selected; }).slice(0, 4);
        if (!chosen.length) return;
        var btn = this;
        btn.disabled = true;
        btn.textContent = 'Rendering high-res pages (1800px)...';

        var results = [];
        var chain = Promise.resolve();
        chosen.forEach(function(pi) {
          chain = chain.then(function() {
            return renderPageToDataUrl(pdfDoc, pi.pageNum, 1800, 0.84).then(function(hi) {
              results.push({
                id: 'pdfpg-' + Date.now() + '-' + pi.pageNum,
                name: file.name + ' (p.' + pi.pageNum + ' • ' + pi.tag + ')',
                dataUrl: hi.dataUrl,
                pageNum: pi.pageNum,
                tag: pi.tag,
                extractedText: pi.text.slice(0, 2800),
                isPdfPage: true,
                w: hi.w,
                h: hi.h
              });
            });
          });
        });

        chain.then(function() {
          modal.classList.remove('show');
          if (typeof onConfirm === 'function') onConfirm(results);
        }).catch(function(err) {
          btn.disabled = false;
          btn.textContent = 'Retry';
          if (TV.showToast) TV.showToast('Failed to render page: ' + (err && err.message ? err.message : 'error'));
        });
      };
    }

    draw();
  }

  // ---- Post-Build Geometric Sanitizer ----
  // Ensures all openings fit within host wall lengths, partitions stay inside bounds,
  // and no fixture spawns floating, overlapping the L-cutout, or outside the room!
  function sanitizeBuiltPlan(plan) {
    var out = JSON.parse(JSON.stringify(plan || {}));
    var rs = out.roomSpec && typeof out.roomSpec === 'object' ? out.roomSpec : {};
    var cw = Math.max(48, Math.min(480, Number(rs.w) || 120));
    var cd = Math.max(48, Math.min(480, Number(rs.d) || 96));
    var ch = Math.max(72, Math.min(144, Number(rs.h) || 96));
    var hw = cw / 2, hd = cd / 2;
    rs.w = cw; rs.d = cd; rs.h = ch;

    var isL = rs.shape === 'l-shape';
    var cut = null;
    if (isL) {
      var corner = (rs.cutout && ['back-right', 'back-left', 'front-right', 'front-left'].indexOf(rs.cutout.corner) >= 0) ? rs.cutout.corner : 'back-right';
      var cutW = Math.max(24, Math.min(cw - 36, Number(rs.cutout && rs.cutout.w) || Math.round(cw * 0.35)));
      var cutD = Math.max(24, Math.min(cd - 36, Number(rs.cutout && rs.cutout.d) || Math.round(cd * 0.35)));
      rs.cutout = { corner: corner, w: cutW, d: cutD };
      if (corner === 'back-right') cut = { corner: corner, xMin: hw - cutW, xMax: hw, zMin: -hd, zMax: -hd + cutD };
      else if (corner === 'back-left') cut = { corner: corner, xMin: -hw, xMax: -hw + cutW, zMin: -hd, zMax: -hd + cutD };
      else if (corner === 'front-right') cut = { corner: corner, xMin: hw - cutW, xMax: hw, zMin: hd - cutD, zMax: hd };
      else cut = { corner: corner, xMin: -hw, xMax: -hw + cutW, zMin: hd - cutD, zMax: hd };
    } else {
      rs.shape = 'rectangle';
      rs.cutout = null;
    }

    // Wall lengths for opening clamping
    var wallLenMap = { back: cw, front: cw, left: cd, right: cd };
    if (isL && rs.cutout) {
      wallLenMap['cut-x'] = rs.cutout.w;
      wallLenMap['cut-z'] = rs.cutout.d;
      if (rs.cutout.corner === 'back-right') { wallLenMap.back = cw - rs.cutout.w; wallLenMap.right = cd - rs.cutout.d; }
      else if (rs.cutout.corner === 'back-left') { wallLenMap.back = cw - rs.cutout.w; wallLenMap.left = cd - rs.cutout.d; }
      else if (rs.cutout.corner === 'front-right') { wallLenMap.front = cw - rs.cutout.w; wallLenMap.right = cd - rs.cutout.d; }
      else { wallLenMap.front = cw - rs.cutout.w; wallLenMap.left = cd - rs.cutout.d; }
    }

    rs.openings = (Array.isArray(rs.openings) ? rs.openings : []).filter(function(op) {
      return op && wallLenMap[op.wall] !== undefined && wallLenMap[op.wall] >= 24;
    }).map(function(op) {
      var wl = wallLenMap[op.wall];
      var ow = Math.max(18, Math.min(wl - 8, Number(op.w) || (op.type === 'french-door' ? 60 : op.type === 'door' ? 30 : 36)));
      var oh = Math.max(24, Math.min(ch - 6, Number(op.h) || (op.type === 'window' ? 48 : 80)));
      var sy = op.type === 'window' ? Math.max(12, Math.min(ch - oh - 4, Number(op.sillY !== undefined ? op.sillY : 32))) : 0;
      var maxOff = Math.max(0, wl / 2 - ow / 2 - 4);
      var off = Math.max(-maxOff, Math.min(maxOff, Number(op.offset) || 0));
      return {
        wall: op.wall,
        type: ['window', 'door', 'french-door', 'archway'].indexOf(op.type) >= 0 ? op.type : 'window',
        offset: Math.round(off),
        w: Math.round(ow),
        h: Math.round(oh),
        sillY: Math.round(sy),
        swing: op.swing === 'out' ? 'out' : 'in',
        hinge: op.hinge === 'right' ? 'right' : 'left'
      };
    });

    rs.partitions = (Array.isArray(rs.partitions) ? rs.partitions : []).filter(function(pt) {
      return pt && !isNaN(Number(pt.start)) && !isNaN(Number(pt.end));
    }).map(function(pt, idx) {
      var axis = pt.axis === 'z' ? 'z' : 'x';
      var limA = axis === 'x' ? hw : hd;
      var limP = axis === 'x' ? hd : hw;
      var s0 = Math.max(-limA, Math.min(limA, Number(pt.start)));
      var s1 = Math.max(-limA, Math.min(limA, Number(pt.end)));
      if (s1 < s0) { var t = s0; s0 = s1; s1 = t; }
      return {
        id: pt.id || ('pt-' + idx),
        label: String(pt.label || ('Wall ' + (idx + 1))).slice(0, 32),
        axis: axis,
        pos: Math.round(Math.max(-limP + 6, Math.min(limP - 6, Number(pt.pos) || 0))),
        start: Math.round(s0),
        end: Math.round(s1),
        h: Math.round(Math.max(24, Math.min(ch, Number(pt.h) || ch))),
        thick: Math.max(2.5, Math.min(10, Number(pt.thick) || 4.5)),
        opening: pt.opening || null
      };
    });

    // Clamp every fixture/furniture item cleanly inside room footprint & out of L-cutout
    var placedRects = [];
    out.actions = (Array.isArray(out.actions) ? out.actions : []).filter(function(act) {
      return act && act._keep !== false;
    }).map(function(act) {
      var def = (TV.Catalog && act.catalogId) ? TV.Catalog.getDef(act.catalogId) : null;
      var fw = Math.max(4, Math.min(cw - 4, Number(act.w) || (def ? def.w : 24)));
      var fd = Math.max(1, Math.min(cd - 4, Number(act.d) || (def ? def.d : 20)));
      var fh = Math.max(0.3, Math.min(ch - 2, Number(act.h) || (def ? def.h : 30)));
      var rot = (((Number(act.rotY) || 0) % 360) + 360) % 360;
      var rad = rot * Math.PI / 180;
      var hx = (fw * Math.abs(Math.cos(rad)) + fd * Math.abs(Math.sin(rad))) / 2;
      var hz = (fw * Math.abs(Math.sin(rad)) + fd * Math.abs(Math.cos(rad))) / 2;
      var nx = Math.max(-hw + hx + 0.7, Math.min(hw - hx - 0.7, Number(act.x) || 0));
      var nz = Math.max(-hd + hz + 0.7, Math.min(hd - hz - 0.7, Number(act.z) || 0));

      if (cut && !act.isRug) {
        var ox = (nx + hx > cut.xMin + 0.2) && (nx - hx < cut.xMax - 0.2);
        var oz = (nz + hz > cut.zMin + 0.2) && (nz - hz < cut.zMax - 0.2);
        if (ox && oz) {
          var px = (cut.corner === 'back-right' || cut.corner === 'front-right') ? (cut.xMin - hx - 0.5) : (cut.xMax + hx + 0.5);
          var pz = (cut.corner === 'back-right' || cut.corner === 'back-left') ? (cut.zMax + hz + 0.5) : (cut.zMin - hz - 0.5);
          if (Math.abs(nx - px) <= Math.abs(nz - pz)) nx = Math.max(-hw + hx + 0.7, Math.min(hw - hx - 0.7, px));
          else nz = Math.max(-hd + hz + 0.7, Math.min(hd - hz - 0.7, pz));
        }
      }

      // Gentle nudge if two solid floor items have nearly identical centers
      var isSolidFloor = !act.isRug && (!def || (!def.isRug && def.mount !== 'wall' && def.mount !== 'ceiling')) && act.mount !== 'wall' && act.mount !== 'ceiling';
      if (isSolidFloor) {
        for (var tries = 0; tries < 6; tries++) {
          var dup = placedRects.some(function(r) {
            return Math.abs(nx - r.x) < Math.min(hx, r.hx) * 0.7 && Math.abs(nz - r.z) < Math.min(hz, r.hz) * 0.7;
          });
          if (!dup) break;
          nx = Math.max(-hw + hx + 0.7, Math.min(hw - hx - 0.7, nx + (tries % 2 === 0 ? 18 : -18)));
          nz = Math.max(-hd + hz + 0.7, Math.min(hd - hz - 0.7, nz + (tries >= 2 ? 16 : 0)));
        }
        placedRects.push({ x: nx, z: nz, hx: hx, hz: hz });
      }

      var copy = Object.assign({}, act, { x: +nx.toFixed(1), z: +nz.toFixed(1), w: fw, d: fd, h: fh, rotY: rot });
      delete copy._keep;
      return copy;
    });

    out.roomSpec = rs;
    return out;
  }

  // ---- Mini 2D Floorplan Preview Renderer (for Review Extracted Plan Modal) ----
  function drawMiniPreview(canvas, plan) {
    if (!canvas || !plan || !plan.roomSpec) return;
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);

    var rs = plan.roomSpec;
    var rw = Math.max(48, Number(rs.w) || 120);
    var rd = Math.max(48, Number(rs.d) || 96);
    var hw = rw / 2, hd = rd / 2;
    var sc = Math.min((W - 56) / rw, (H - 46) / rd);
    var cx = W / 2, cy = H / 2 + 4;
    function tx(x) { return cx + x * sc; }
    function ty(z) { return cy + z * sc; }

    var isL = rs.shape === 'l-shape' && rs.cutout;
    var pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    if (isL) {
      var cw = Math.max(24, Math.min(rw - 36, Number(rs.cutout.w) || 40));
      var cd = Math.max(24, Math.min(rd - 36, Number(rs.cutout.d) || 40));
      var c = rs.cutout.corner || 'back-right';
      if (c === 'back-right') pts = [[-hw, -hd], [hw - cw, -hd], [hw - cw, -hd + cd], [hw, -hd + cd], [hw, hd], [-hw, hd]];
      else if (c === 'back-left') pts = [[-hw + cw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [-hw, -hd + cd], [-hw + cw, -hd + cd]];
      else if (c === 'front-right') pts = [[-hw, -hd], [hw, -hd], [hw, hd - cd], [hw - cw, hd - cd], [hw - cw, hd], [-hw, hd]];
      else pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw + cw, hd], [-hw + cw, hd - cd], [-hw, hd - cd]];
    }

    // Floor polygon
    ctx.beginPath();
    pts.forEach(function(p, i) { if (i === 0) ctx.moveTo(tx(p[0]), ty(p[1])); else ctx.lineTo(tx(p[0]), ty(p[1])); });
    ctx.closePath();
    ctx.fillStyle = 'rgba(56,189,248,0.12)';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Partitions
    (rs.partitions || []).forEach(function(pt) {
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      if (pt.axis === 'z') { ctx.moveTo(tx(pt.pos), ty(pt.start)); ctx.lineTo(tx(pt.pos), ty(pt.end)); }
      else { ctx.moveTo(tx(pt.start), ty(pt.pos)); ctx.lineTo(tx(pt.end), ty(pt.pos)); }
      ctx.stroke();
    });

    // Openings
    (rs.openings || []).forEach(function(op) {
      var ow = Number(op.w) || 32, off = Number(op.offset) || 0;
      ctx.strokeStyle = op.type === 'window' ? '#fbbf24' : '#34d399';
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (op.wall === 'back') { ctx.moveTo(tx(off - ow / 2), ty(-hd)); ctx.lineTo(tx(off + ow / 2), ty(-hd)); }
      else if (op.wall === 'front') { ctx.moveTo(tx(off - ow / 2), ty(hd)); ctx.lineTo(tx(off + ow / 2), ty(hd)); }
      else if (op.wall === 'left') { ctx.moveTo(tx(-hw), ty(off - ow / 2)); ctx.lineTo(tx(-hw), ty(off + ow / 2)); }
      else if (op.wall === 'right') { ctx.moveTo(tx(hw), ty(off - ow / 2)); ctx.lineTo(tx(hw), ty(off + ow / 2)); }
      ctx.stroke();
    });

    // Fixtures / Furniture
    (plan.actions || []).forEach(function(act) {
      if (act._keep === false) return;
      var def = (TV.Catalog && act.catalogId) ? TV.Catalog.getDef(act.catalogId) : null;
      var fw = (Number(act.w) || (def ? def.w : 24)) * sc;
      var fd = (Number(act.d) || (def ? def.d : 20)) * sc;
      ctx.save();
      ctx.translate(tx(Number(act.x) || 0), ty(Number(act.z) || 0));
      ctx.rotate(-(Number(act.rotY) || 0) * Math.PI / 180);
      ctx.fillStyle = 'rgba(56,189,248,0.28)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.3;
      ctx.fillRect(-fw / 2, -fd / 2, fw, fd);
      ctx.strokeRect(-fw / 2, -fd / 2, fw, fd);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 9px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(act.name || (def ? def.name : act.catalogId) || 'Item').slice(0, 12), 0, 0);
      ctx.restore();
    });

    // Dimensions text
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(Math.round(rw) + '" (' + (rw / 12).toFixed(1) + '\')', cx, ty(-hd) - 8);
    ctx.fillText(Math.round(rd) + '"', tx(-hw) - 18, cy);
  }

  // ---- Editable "Review Extracted Plan" Gate Modal ----
  function openRoomReviewModal(extracted, onBuild) {
    var modal = document.getElementById('profile-modal');
    if (!modal || !extracted || !extracted.roomSpec) return;

    var draft = sanitizeBuiltPlan({
      projectName: extracted.projectName || 'Extracted 3D Room',
      summary: extracted.summary || '',
      confidence: extracted.confidence || 'medium',
      notes: Array.isArray(extracted.notes) ? extracted.notes : [],
      modelUsed: extracted.modelUsed || '',
      roomSpec: extracted.roomSpec,
      actions: (Array.isArray(extracted.actions) ? extracted.actions : []).map(function(a) {
        return Object.assign({ _keep: true }, a);
      })
    });

    function render() {
      var rs = draft.roomSpec;
      var conf = String(draft.confidence || 'medium').toLowerCase();
      var confCol = conf === 'high' ? '#22c55e' : (conf === 'low' ? '#ef4444' : '#f59e0b');
      var notesHtml = draft.notes && draft.notes.length
        ? '<ul style="margin:4px 0 8px 16px;font-size:10.5px;color:#fde68a;line-height:1.35;">' +
            draft.notes.map(function(n) { return '<li>' + escHtml(n) + '</li>'; }).join('') +
          '</ul>'
        : '';

      var opRows = (rs.openings || []).map(function(op, idx) {
        return (
          '<div style="display:grid;grid-template-columns:1fr 1fr 54px 54px 54px 26px;gap:4px;margin-bottom:4px;align-items:center;" data-rop="' + idx + '">' +
            '<select class="select-input rop-type" style="padding:3px;font-size:10.5px;">' +
              ['window', 'door', 'french-door', 'archway'].map(function(t) { return '<option value="' + t + '"' + (op.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') +
            '</select>' +
            '<select class="select-input rop-wall" style="padding:3px;font-size:10.5px;">' +
              ['back', 'front', 'left', 'right'].map(function(w) { return '<option value="' + w + '"' + (op.wall === w ? ' selected' : '') + '>' + w + '</option>'; }).join('') +
            '</select>' +
            '<input type="number" class="text-input rop-w" value="' + Math.round(op.w || 32) + '" title="Width in" style="padding:3px;font-size:10.5px;" />' +
            '<input type="number" class="text-input rop-h" value="' + Math.round(op.h || 80) + '" title="Height in" style="padding:3px;font-size:10.5px;" />' +
            '<input type="number" class="text-input rop-off" value="' + Math.round(op.offset || 0) + '" title="Offset in" style="padding:3px;font-size:10.5px;" />' +
            '<button class="mini-btn danger rop-del" style="padding:2px 5px;">×</button>' +
          '</div>'
        );
      }).join('') || '<div style="font-size:10.5px;color:var(--muted);">No openings detected — click + Add Opening if needed.</div>';

      var fixRows = (draft.actions || []).map(function(act, idx) {
        var def = (TV.Catalog && act.catalogId) ? TV.Catalog.getDef(act.catalogId) : null;
        var nm = act.name || (def ? def.name : act.catalogId) || 'Fixture';
        return (
          '<div style="display:grid;grid-template-columns:20px 1fr 52px 52px 52px 52px;gap:4px;margin-bottom:4px;align-items:center;" data-rfix="' + idx + '">' +
            '<input type="checkbox" class="rfix-keep"' + (act._keep !== false ? ' checked' : '') + ' />' +
            '<input type="text" class="text-input rfix-name" value="' + escHtml(nm) + '" style="padding:3px 5px;font-size:10.5px;" />' +
            '<input type="number" class="text-input rfix-w" value="' + Math.round(act.w || (def ? def.w : 24)) + '" title="W in" style="padding:3px;font-size:10.5px;" />' +
            '<input type="number" class="text-input rfix-d" value="' + Math.round(act.d || (def ? def.d : 20)) + '" title="D in" style="padding:3px;font-size:10.5px;" />' +
            '<input type="number" class="text-input rfix-x" value="' + Math.round(act.x || 0) + '" title="X in" style="padding:3px;font-size:10.5px;" />' +
            '<input type="number" class="text-input rfix-z" value="' + Math.round(act.z || 0) + '" title="Z in" style="padding:3px;font-size:10.5px;" />' +
          '</div>'
        );
      }).join('') || '<div style="font-size:10.5px;color:var(--muted);">No fixtures auto-placed (you can add any from Furnish tab).</div>';

      modal.innerHTML =
        '<div class="modal-card" style="width:min(760px,95vw);max-height:92vh;overflow:auto;">' +
          '<div class="modal-head">' +
            '<h3>🧭 Review Extracted Room Plan</h3>' +
            '<button class="icon-btn" id="rev-close">✕</button>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">' +
            '<span style="font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(15,23,42,0.8);border:1px solid ' + confCol + ';color:' + confCol + ';">Confidence: ' + conf.toUpperCase() + '</span>' +
            (draft.modelUsed ? '<span style="font-size:10px;color:var(--muted);">Model: ' + escHtml(draft.modelUsed) + '</span>' : '') +
            '<span style="font-size:11px;color:var(--text);">' + escHtml(draft.summary) + '</span>' +
          '</div>' +
          notesHtml +
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-bottom:8px;">' +
            '<div>' +
              '<canvas id="rev-mini-cv" width="340" height="215" style="width:100%;border-radius:8px;border:1px solid var(--panel-border);display:block;"></canvas>' +
              '<div style="font-size:9.5px;color:var(--muted);margin-top:3px;text-align:center;">Live 2D Preview • Yellow=Window • Green=Door • Blue=Fixture</div>' +
            '</div>' +
            '<div>' +
              '<div class="door-cfg-row"><label>Project Name</label><input type="text" class="text-input" id="rev-name" value="' + escHtml(draft.projectName) + '" /></div>' +
              '<div class="dim-grid">' +
                '<div class="dim-field">Width"<input type="number" id="rev-w" min="48" max="480" value="' + Math.round(rs.w) + '" /></div>' +
                '<div class="dim-field">Depth"<input type="number" id="rev-d" min="48" max="480" value="' + Math.round(rs.d) + '" /></div>' +
                '<div class="dim-field">Ceiling"<input type="number" id="rev-h" min="72" max="144" value="' + Math.round(rs.h) + '" /></div>' +
              '</div>' +
              '<div class="door-cfg-row"><label>Footprint Shape</label>' +
                '<select class="select-input" id="rev-shape">' +
                  '<option value="rectangle"' + (rs.shape !== 'l-shape' ? ' selected' : '') + '>Rectangle</option>' +
                  '<option value="l-shape"' + (rs.shape === 'l-shape' ? ' selected' : '') + '>L-Shape</option>' +
                '</select>' +
              '</div>' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px;">' +
                '<div class="door-cfg-row"><label>Flooring</label><input type="text" class="text-input" id="rev-floor" value="' + escHtml(rs.floorType || 'tile') + '" /></div>' +
                '<div class="door-cfg-row"><label>Wall Finish</label><input type="text" class="text-input" id="rev-wallm" value="' + escHtml(rs.wallMaterial || 'paint') + '" /></div>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div style="border-top:1px solid var(--panel-border);padding-top:7px;margin-bottom:7px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">' +
              '<strong style="font-size:11px;color:var(--accent);">Wall Openings (Type / Wall / W" / H" / Slide")</strong>' +
              '<button class="mini-btn" id="rev-add-op" style="flex:0 0 auto;padding:2px 7px;">+ Add Opening</button>' +
            '</div>' +
            '<div id="rev-op-list">' + opRows + '</div>' +
          '</div>' +

          '<div style="border-top:1px solid var(--panel-border);padding-top:7px;margin-bottom:10px;">' +
            '<strong style="font-size:11px;color:var(--accent);display:block;margin-bottom:4px;">Detected Fixtures &amp; Furniture (Keep / Name / W" / D" / X" / Z")</strong>' +
            '<div id="rev-fix-list">' + fixRows + '</div>' +
          '</div>' +

          '<div class="mini-row">' +
            '<button class="mini-btn" id="rev-cancel">Cancel</button>' +
            '<button class="mini-btn primary" id="rev-build">✨ Build 3D Room</button>' +
          '</div>' +
        '</div>';

      modal.classList.add('show');
      drawMiniPreview(document.getElementById('rev-mini-cv'), draft);

      document.getElementById('rev-close').onclick = function() { modal.classList.remove('show'); };
      document.getElementById('rev-cancel').onclick = function() { modal.classList.remove('show'); };
      document.getElementById('rev-name').onchange = function() { draft.projectName = this.value.trim() || 'Extracted 3D Room'; };
      document.getElementById('rev-w').onchange = function() { draft.roomSpec.w = Math.max(48, Math.min(480, Number(this.value) || draft.roomSpec.w)); drawMiniPreview(document.getElementById('rev-mini-cv'), draft); };
      document.getElementById('rev-d').onchange = function() { draft.roomSpec.d = Math.max(48, Math.min(480, Number(this.value) || draft.roomSpec.d)); drawMiniPreview(document.getElementById('rev-mini-cv'), draft); };
      document.getElementById('rev-h').onchange = function() { draft.roomSpec.h = Math.max(72, Math.min(144, Number(this.value) || draft.roomSpec.h)); };
      document.getElementById('rev-shape').onchange = function() {
        draft.roomSpec.shape = this.value;
        if (this.value === 'l-shape' && !draft.roomSpec.cutout) {
          draft.roomSpec.cutout = { corner: 'back-right', w: Math.round(draft.roomSpec.w * 0.35), d: Math.round(draft.roomSpec.d * 0.35) };
        }
        drawMiniPreview(document.getElementById('rev-mini-cv'), draft);
      };
      document.getElementById('rev-floor').onchange = function() { draft.roomSpec.floorType = this.value.trim() || 'tile'; };
      document.getElementById('rev-wallm').onchange = function() { draft.roomSpec.wallMaterial = this.value.trim() || 'paint'; };

      document.getElementById('rev-add-op').onclick = function() {
        draft.roomSpec.openings.push({ wall: 'front', type: 'door', offset: 0, w: 30, h: 80, sillY: 0 });
        render();
      };
      var opList = document.getElementById('rev-op-list');
      opList.onclick = function(e) {
        var del = e.target.closest('.rop-del');
        if (!del) return;
        var idx = Number(del.closest('[data-rop]').getAttribute('data-rop'));
        draft.roomSpec.openings.splice(idx, 1);
        render();
      };
      opList.onchange = function(e) {
        var row = e.target.closest('[data-rop]');
        if (!row) return;
        var idx = Number(row.getAttribute('data-rop'));
        var op = draft.roomSpec.openings[idx];
        if (!op) return;
        op.type = row.querySelector('.rop-type').value;
        op.wall = row.querySelector('.rop-wall').value;
        op.w = Number(row.querySelector('.rop-w').value) || 32;
        op.h = Number(row.querySelector('.rop-h').value) || 80;
        op.offset = Number(row.querySelector('.rop-off').value) || 0;
        op.sillY = op.type === 'window' ? (op.sillY || 32) : 0;
        drawMiniPreview(document.getElementById('rev-mini-cv'), draft);
      };

      var fixList = document.getElementById('rev-fix-list');
      fixList.onchange = function(e) {
        var row = e.target.closest('[data-rfix]');
        if (!row) return;
        var idx = Number(row.getAttribute('data-rfix'));
        var act = draft.actions[idx];
        if (!act) return;
        act._keep = row.querySelector('.rfix-keep').checked;
        act.name = row.querySelector('.rfix-name').value.trim();
        act.w = Number(row.querySelector('.rfix-w').value) || act.w;
        act.d = Number(row.querySelector('.rfix-d').value) || act.d;
        act.x = Number(row.querySelector('.rfix-x').value) || 0;
        act.z = Number(row.querySelector('.rfix-z').value) || 0;
        drawMiniPreview(document.getElementById('rev-mini-cv'), draft);
      };

      document.getElementById('rev-build').onclick = function() {
        var sanitized = sanitizeBuiltPlan(draft);
        modal.classList.remove('show');
        if (typeof onBuild === 'function') onBuild(sanitized);
      };
    }

    render();
  }

  TV.Intake = {
    openPdfPicker: openPdfPickerModal,
    openRoomReview: openRoomReviewModal,
    sanitizePlan: sanitizeBuiltPlan,
    ensurePdfJs: ensurePdfJs
  };
})();
