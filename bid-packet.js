(function() {
  'use strict';

  // =========================================================================
  // Timms Vision v39 — All-In-One Multi-Page Contractor Bid Packet (PDF Print)
  // Generates crisp light-mode architectural sheets (SHEET A-1, A-2, A-3...)
  // covering Cover Sheet, 2D Floorplan, Per-Room 2D Wall Elevations,
  // Contractor Finish Schedule, Material Takeoff & Cut List, and optional Budget.
  // =========================================================================

  var TV = window.TimmsVision;
  if (!TV) return;

  function escHtml(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtMoney(v) {
    var n = Number(v) || 0;
    return '$' + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function isBudgetAllowed() {
    if (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly()) {
      return !!(TV.Share.includeBudget && TV.Share.includeBudget());
    }
    return true;
  }

  function fmtFtIn(inches) {
    var n = Math.round((Number(inches) || 0) * 4) / 4;
    var ft = Math.floor(n / 12);
    var rem = Math.round((n - ft * 12) * 4) / 4;
    if (rem >= 12) { ft++; rem -= 12; }
    var whole = Math.floor(rem);
    var frac = rem - whole;
    var fStr = frac === 0.25 ? '-1/4' : frac === 0.5 ? '-1/2' : frac === 0.75 ? '-3/4' : '';
    return ft + "'" + (whole || fStr ? (' ' + whole + fStr + '"') : ' 0"');
  }

  function getRoomsList() {
    if (TV.Elevations && TV.Elevations.getRoomsList) {
      var list = TV.Elevations.getRoomsList();
      if (Array.isArray(list) && list.length) return list;
    }
    var rs = TV.getRoomSpec ? TV.getRoomSpec() : null;
    if (rs && TV.MultiRoom && TV.MultiRoom.normalizeRooms) {
      return TV.MultiRoom.normalizeRooms(rs);
    }
    return rs ? [{ id: 'room-1', name: rs.name || 'Main Room', w: rs.w || 144, d: rs.d || 120, h: rs.h || 96, floorType: rs.floorType || 'hardwood', wallMaterial: rs.wallMaterial || 'paint', wallColor: rs.wallColor || '#e9e6df' }] : [];
  }

  function getLatestRenderHero() {
    if (!TV.RenderHistory || !TV.RenderHistory.getList) return Promise.resolve(null);
    var list = TV.RenderHistory.getList();
    if (!Array.isArray(list) || !list.length) return Promise.resolve(null);
    var first = list[0];
    if (!first || !first.id) return Promise.resolve(null);
    if (TV.RenderHistory.fetchFullRender) {
      return TV.RenderHistory.fetchFullRender(first.id).then(function(full) {
        if (full && full.afterUrl) {
          return {
            src: full.afterUrl,
            mood: full.moodLabel || full.mood || 'Studio',
            createdAt: full.createdAt || first.createdAt || ''
          };
        }
        return first.thumbDataUrl ? { src: first.thumbDataUrl, mood: first.moodLabel || 'Studio', createdAt: first.createdAt || '' } : null;
      }).catch(function() {
        return first.thumbDataUrl ? { src: first.thumbDataUrl, mood: first.moodLabel || 'Studio', createdAt: first.createdAt || '' } : null;
      });
    }
    return Promise.resolve(first.thumbDataUrl ? { src: first.thumbDataUrl, mood: first.moodLabel || 'Studio', createdAt: first.createdAt || '' } : null);
  }

  function sheetHeaderHtml(projName, sheetNo, sheetTitle, scopeText, dateStr) {
    return (
      '<div class="bp-hdr">' +
        '<div class="bp-hdr-l">' +
          '<div class="bp-brand">TIMMS VISION • CONTRACTOR BID PACKET</div>' +
          '<div class="bp-proj">' + escHtml(projName) + '</div>' +
        '</div>' +
        '<div class="bp-hdr-c">' +
          '<div class="bp-stitle">' + escHtml(sheetTitle) + '</div>' +
          '<div class="bp-scope">' + escHtml(scopeText) + '</div>' +
        '</div>' +
        '<div class="bp-hdr-r">' +
          '<div class="bp-sno">SHEET A-' + sheetNo + '</div>' +
          '<div class="bp-date">' + escHtml(dateStr) + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function sheetFooterHtml(projName, sheetNo, totalSheets, ownerName) {
    return (
      '<div class="bp-ftr">' +
        '<span>' + escHtml(projName) + (ownerName ? (' • Prepared by ' + escHtml(ownerName)) : '') + '</span>' +
        '<span>Verify all field dimensions, structural framing &amp; local building codes prior to fabrication</span>' +
        '<span><strong>SHEET A-' + sheetNo + ' of ' + totalSheets + '</strong></span>' +
      '</div>'
    );
  }

  function buildPacketData(opts) {
    opts = Object.assign({
      cover: true,
      floorplan: true,
      elevations: true,
      finishSchedule: true,
      takeoff: true,
      budget: false
    }, opts || {});

    var allowBudget = isBudgetAllowed();
    opts.budget = !!(opts.budget && allowBudget);

    var proj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
    var prof = TV.Projects && TV.Projects.getActiveProfile ? TV.Projects.getActiveProfile() : null;
    var shareMeta = (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly() && TV.Share.getMeta) ? TV.Share.getMeta() : null;

    var projName = (proj && proj.name) || (shareMeta && shareMeta.projectName) || 'Custom Remodel Project';
    var ownerName = (shareMeta && shareMeta.ownerName) || (prof && prof.name) || 'Homeowner';
    var dateStr = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    var rs = TV.getRoomSpec ? TV.getRoomSpec() : null;
    var rooms = getRoomsList();
    var takeoff = (TV.Takeoff && TV.Takeoff.compute) ? TV.Takeoff.compute() : null;
    var stackCfg = (rs && rs.construction) ? rs.construction : {};
    var elecSummary = (TV.Electrical && TV.Electrical.getBlueprintData) ? TV.Electrical.getBlueprintData() : null;
    var plumbSummary = (TV.Plumbing && TV.Plumbing.exportState) ? TV.Plumbing.exportState() : null;
    var radiantSummary = (TV.Plumbing && TV.Plumbing.getRadiantSummary) ? TV.Plumbing.getRadiantSummary() : null;

    var heroPromise = opts.cover ? getLatestRenderHero() : Promise.resolve(null);

    return heroPromise.then(function(heroRender) {
      var sheets = [];

      // 1. Cover Sheet & Project Summary
      if (opts.cover) {
        var framingStyle = stackCfg.framingStyle === 'porch-infill' ? 'Porch / Post-Frame Infill (4×4 Posts + Double Flat 2×4 Headers)' : 'Standard Stick-Frame';
        var joistSpec = (stackCfg.joistSize || '2x10').toUpperCase() + ' @ ' + (stackCfg.joistSpacing || 16) + '" OC (' + (stackCfg.joistDir === 'ew' ? 'East–West' : 'North–South') + ')';
        var studSpec = (stackCfg.studSize || '2x4').toUpperCase() + ' @ ' + (stackCfg.studSpacing || 16) + '" OC';
        var laserTxt = (stackCfg.laserDatum && stackCfg.laserDatum.enabled) ? (Math.round((stackCfg.laserDatum.heightIn || 84) * 4) / 4 + '" AFF Laser Datum Active') : 'Standard AFF';

        var elecDevs = (elecSummary && Array.isArray(elecSummary.devices)) ? elecSummary.devices : [];
        var gfciCnt = elecDevs.filter(function(d) { return d && String(d.type || '').indexOf('gfci') >= 0; }).length;
        var stubCnt = (plumbSummary && Array.isArray(plumbSummary.stubs)) ? plumbSummary.stubs.length : 0;
        var radTxt = (radiantSummary && radiantSummary.enabled)
          ? ((radiantSummary.systemType === 'hydronic' ? 'Hydronic PEX' : 'Electric Radiant') + ' • ' + radiantSummary.heatedSqFt + ' sq ft' + (radiantSummary.watts ? (' • ' + radiantSummary.watts + ' W') : ''))
          : 'None specified';

        var roomRows = rooms.map(function(rm) {
          var sq = Math.round((rm.w * rm.d) / 144);
          var ul = (rm.underlayment || stackCfg.underlayment || 'none');
          return (
            '<tr>' +
              '<td><strong>' + escHtml(rm.name || 'Room') + '</strong></td>' +
              '<td>' + escHtml(fmtFtIn(rm.w) + ' × ' + fmtFtIn(rm.d)) + '</td>' +
              '<td>' + escHtml(fmtFtIn(rm.h || 96)) + '</td>' +
              '<td style="text-align:right;">' + sq + ' sq ft</td>' +
              '<td>' + escHtml(rm.floorType || 'hardwood') + '</td>' +
              '<td>' + escHtml(rm.wallMaterial || 'paint') + '</td>' +
              '<td>' + escHtml(ul === 'none' ? 'Standard' : ul) + '</td>' +
            '</tr>'
          );
        }).join('');

        var coverBody =
          '<div class="bp-cover-grid">' +
            '<div class="bp-cover-main">' +
              '<div class="bp-kpi-row">' +
                '<div class="bp-kpi"><div class="bp-kpi-lbl">Total Net Floor Area</div><div class="bp-kpi-val">' + (takeoff ? takeoff.netFloorSqFt : 0) + ' sq ft</div></div>' +
                '<div class="bp-kpi"><div class="bp-kpi-lbl">Net Wall Area</div><div class="bp-kpi-val">' + (takeoff ? takeoff.totalNetWallSqFt : 0) + ' sq ft</div></div>' +
                '<div class="bp-kpi"><div class="bp-kpi-lbl">Connected Rooms</div><div class="bp-kpi-val">' + rooms.length + '</div></div>' +
                '<div class="bp-kpi"><div class="bp-kpi-lbl">Takeoff Waste Factor</div><div class="bp-kpi-val">' + (takeoff ? takeoff.wastePct : 10) + '%</div></div>' +
              '</div>' +
              '<h3 class="bp-h3">Room Schedule</h3>' +
              '<table class="bp-tbl"><thead><tr><th>Room</th><th>Dimensions</th><th>Ceiling</th><th style="text-align:right;">Area</th><th>Flooring</th><th>Wall Finish</th><th>Underlayment</th></tr></thead><tbody>' + roomRows + '</tbody></table>' +
              '<h3 class="bp-h3">Construction Assembly &amp; MEP Summary</h3>' +
              '<table class="bp-tbl bp-spec-tbl"><tbody>' +
                '<tr><td class="bp-k">Framing Style</td><td>' + escHtml(framingStyle) + '</td><td class="bp-k">Datum / Reference</td><td>' + escHtml(laserTxt) + '</td></tr>' +
                '<tr><td class="bp-k">Floor Joists</td><td>' + escHtml(joistSpec) + '</td><td class="bp-k">Subfloor</td><td>' + escHtml(stackCfg.subfloor || '3/4" Advantech / OSB') + '</td></tr>' +
                '<tr><td class="bp-k">Wall Framing</td><td>' + escHtml(studSpec) + '</td><td class="bp-k">Wall Substrate</td><td>' + escHtml(stackCfg.wallSubstrate || '1/2" Drywall') + '</td></tr>' +
                '<tr><td class="bp-k">Electrical Scope</td><td>' + elecDevs.length + ' devices (' + gfciCnt + ' GFCI)</td><td class="bp-k">Plumbing / Radiant</td><td>' + stubCnt + ' fixture stubs • ' + escHtml(radTxt) + '</td></tr>' +
              '</tbody></table>' +
            '</div>' +
            (heroRender && heroRender.src ? (
              '<div class="bp-cover-hero">' +
                '<div class="bp-hero-lbl">CONCEPT DESIGN RENDERING</div>' +
                '<img src="' + heroRender.src + '" alt="Concept Render" class="bp-hero-img" />' +
                '<div class="bp-hero-cap">' + escHtml(heroRender.mood || 'Studio') + ' • Concept visualization for material &amp; layout intent</div>' +
              '</div>'
            ) : '') +
          '</div>';

        sheets.push({
          title: 'COVER SHEET & PROJECT SUMMARY',
          scope: (takeoff ? takeoff.roomDims : '') + (rooms.length > 1 ? (' • ' + rooms.length + '-Room Suite') : ''),
          bodyHtml: coverBody
        });
      }

      // 2. 2D Architectural Floorplan (White CAD)
      if (opts.floorplan && TV.Blueprint && TV.Blueprint.renderCanvas) {
        var fpCanvas = TV.Blueprint.renderCanvas('light', {
          showMeasurements: true,
          showElectrical: true,
          showJoists: true,
          showPlumbing: true,
          showRadiant: true
        });
        var fpUrl = fpCanvas ? fpCanvas.toDataURL('image/png') : '';
        if (fpUrl) {
          sheets.push({
            title: '2D ARCHITECTURAL FLOORPLAN & MEP LAYOUT',
            scope: 'White CAD • Dimensions, Welded Walls, Joists, Plumbing, Electrical & Radiant Zones',
            bodyHtml: '<div class="bp-cad-wrap"><img src="' + fpUrl + '" alt="2D Architectural Floorplan" class="bp-cad-img" /></div>'
          });
        }
      }

      // 3. 2D Interior Wall Elevations (1 Sheet Per Room in Suite)
      if (opts.elevations && TV.Elevations && TV.Elevations.renderElevationCanvas) {
        rooms.forEach(function(rm) {
          var elCanvas = TV.Elevations.renderElevationCanvas({
            theme: 'light',
            wall: 'all',
            roomId: rm.id,
            showMep: true
          });
          var elUrl = elCanvas ? elCanvas.toDataURL('image/png') : '';
          if (elUrl) {
            sheets.push({
              title: 'INTERIOR WALL ELEVATIONS — ' + String(rm.name || 'ROOM').toUpperCase(),
              scope: 'All 4 Walls (N/S/E/W) • ' + Math.round(rm.w) + '"×' + Math.round(rm.d) + '"×' + Math.round(rm.h || 96) + '" • MEP AFF Rough-Ins & Laser Datum',
              bodyHtml: '<div class="bp-cad-wrap"><img src="' + elUrl + '" alt="Wall Elevations — ' + escHtml(rm.name) + '" class="bp-cad-img" /></div>'
            });
          }
        });
      }

      // 4. Contractor Finish Schedule
      if (opts.finishSchedule && takeoff && Array.isArray(takeoff.finishSchedule) && takeoff.finishSchedule.length) {
        var finHtml = '';
        if (takeoff.isMulti) {
          finHtml = takeoff.rooms.map(function(rm) {
            var rRows = takeoff.finishSchedule.filter(function(f) { return f.roomId === rm.id; });
            if (!rRows.length) return '';
            return (
              '<h3 class="bp-h3">' + escHtml(rm.name) + ' (' + Math.round(rm.w) + '" × ' + Math.round(rm.d) + '")</h3>' +
              '<table class="bp-tbl"><thead><tr><th style="width:18%;">Category</th><th style="width:28%;">Element</th><th>Specified Finish, Color &amp; Material</th></tr></thead><tbody>' +
              rRows.map(function(f) {
                return '<tr><td><strong>' + escHtml(f.category) + '</strong></td><td>' + escHtml(f.element) + '</td><td>' + escHtml(f.finish) + '</td></tr>';
              }).join('') +
              '</tbody></table>'
            );
          }).join('');
        } else {
          finHtml =
            '<table class="bp-tbl"><thead><tr><th style="width:18%;">Category</th><th style="width:28%;">Element</th><th>Specified Finish, Color &amp; Material</th></tr></thead><tbody>' +
            takeoff.finishSchedule.map(function(f) {
              return '<tr><td><strong>' + escHtml(f.category) + '</strong></td><td>' + escHtml(f.element) + '</td><td>' + escHtml(f.finish) + '</td></tr>';
            }).join('') +
            '</tbody></table>';
        }
        sheets.push({
          title: 'CONTRACTOR FINISH SCHEDULE',
          scope: takeoff.finishSchedule.length + ' Specified Architectural & Fixture Finishes',
          bodyHtml: finHtml
        });
      }

      // 5. Material Takeoff & Framing Cut List
      if (opts.takeoff && takeoff) {
        var trades = [];
        var byTrade = {};
        (takeoff.lines || []).forEach(function(ln) {
          var t = ln.trade || 'General';
          if (!byTrade[t]) { byTrade[t] = []; trades.push(t); }
          byTrade[t].push(ln);
        });
        var tkHtml = trades.map(function(tr) {
          var rows = byTrade[tr].map(function(ln) {
            return (
              '<tr>' +
                (takeoff.isMulti ? ('<td>' + escHtml(ln.roomLabel || 'Suite') + '</td>') : '') +
                '<td><strong>' + escHtml(ln.item) + '</strong></td>' +
                '<td>' + escHtml(ln.spec || '') + '</td>' +
                '<td style="text-align:right;">' + ln.netQty + ' ' + escHtml(ln.unit) + '</td>' +
                '<td style="text-align:right;"><strong>' + ln.orderQty + ' ' + escHtml(ln.unit) + '</strong></td>' +
              '</tr>'
            );
          }).join('');
          return (
            '<h3 class="bp-h3">' + escHtml(tr) + '</h3>' +
            '<table class="bp-tbl"><thead><tr>' +
              (takeoff.isMulti ? '<th style="width:15%;">Room</th>' : '') +
              '<th style="width:26%;">Material / Item</th><th>Specification</th><th style="width:12%;text-align:right;">Net Qty</th><th style="width:14%;text-align:right;">Order (+' + takeoff.wastePct + '%)</th>' +
            '</tr></thead><tbody>' + rows + '</tbody></table>'
          );
        }).join('');

        sheets.push({
          title: 'MATERIAL TAKEOFF & QUANTITIES',
          scope: (takeoff.lines ? takeoff.lines.length : 0) + ' Line Items • Waste Factor: ' + takeoff.wastePct + '% (Quantities Only — No Pricing)',
          bodyHtml: tkHtml || '<p>No material takeoff lines computed.</p>'
        });

        // Dedicated Framing Cut List sheet when present (e.g., My Porch 2.0 or Stick-Frame projects)
        if (Array.isArray(takeoff.cutList) && takeoff.cutList.length) {
          var cutRows = takeoff.cutList.map(function(c) {
            return (
              '<tr>' +
                '<td>' + escHtml(c.wall || c.roomLabel || 'Framing') + '</td>' +
                '<td><strong>' + escHtml(c.member || c.item || 'Stud') + '</strong></td>' +
                '<td>' + escHtml(c.size || '2×4') + '</td>' +
                '<td style="text-align:right;"><strong>' + escHtml(c.lengthLabel || (c.lengthIn ? (c.lengthIn + '"') : '')) + '</strong></td>' +
                '<td style="text-align:right;">' + (c.qty || 1) + '</td>' +
                '<td>' + escHtml(c.notes || '') + '</td>' +
              '</tr>'
            );
          }).join('');
          sheets.push({
            title: 'ROUGH FRAMING CUT LIST',
            scope: takeoff.cutList.length + ' Cut Entries • Verify exact rough openings & datum heights on site',
            bodyHtml:
              '<table class="bp-tbl"><thead><tr><th style="width:16%;">Wall / Bay</th><th style="width:20%;">Member</th><th style="width:12%;">Lumber</th><th style="width:14%;text-align:right;">Cut Length</th><th style="width:8%;text-align:right;">Qty</th><th>Notes</th></tr></thead><tbody>' +
              cutRows +
              '</tbody></table>'
          });
        }
      }

      // 6. Optional Budget & Cost Estimate (strictly omitted when OFF or disallowed in Share Mode)
      if (opts.budget && allowBudget && takeoff) {
        var bRows = (takeoff.lines || []).map(function(ln) {
          return (
            '<tr>' +
              '<td>' + escHtml(ln.trade) + '</td>' +
              '<td><strong>' + escHtml(ln.item) + '</strong> <span style="color:#64748b;font-size:9.5px;">' + escHtml(ln.spec || '') + '</span></td>' +
              '<td style="text-align:right;">' + ln.orderQty + ' ' + escHtml(ln.unit) + '</td>' +
              '<td style="text-align:right;">' + fmtMoney(ln.unitPrice) + '</td>' +
              '<td style="text-align:right;"><strong>' + fmtMoney(ln.lineTotal) + '</strong></td>' +
            '</tr>'
          );
        }).join('');
        var bHtml =
          '<table class="bp-tbl"><thead><tr><th style="width:18%;">Trade</th><th>Item &amp; Specification</th><th style="width:13%;text-align:right;">Order Qty</th><th style="width:12%;text-align:right;">Unit Price</th><th style="width:14%;text-align:right;">Line Total</th></tr></thead><tbody>' +
          bRows +
          '</tbody></table>' +
          '<div class="bp-totals">' +
            '<div class="bp-trow"><span>Materials &amp; Allowances Subtotal</span><span>' + fmtMoney(takeoff.subtotal) + '</span></div>' +
            '<div class="bp-trow"><span>Contingency (' + takeoff.contingencyPct + '%)</span><span>' + fmtMoney(takeoff.contingencyAmt) + '</span></div>' +
            '<div class="bp-trow bp-grand"><span>Estimated Grand Total</span><span>' + fmtMoney(takeoff.grandTotal) + '</span></div>' +
          '</div>';
        sheets.push({
          title: 'BUDGET & COST ESTIMATE',
          scope: 'Owner Reference Pricing • Contingency ' + takeoff.contingencyPct + '%',
          bodyHtml: bHtml
        });
      }

      var total = sheets.length;
      var sheetsMarkup = sheets.map(function(sh, idx) {
        var num = idx + 1;
        return (
          '<section class="bp-sheet" data-sheet-no="' + num + '">' +
            sheetHeaderHtml(projName, num, sh.title, sh.scope, dateStr) +
            '<div class="bp-sheet-body">' + sh.bodyHtml + '</div>' +
            sheetFooterHtml(projName, num, total, ownerName) +
          '</section>'
        );
      }).join('\n');

      var printCss =
        '@page { size: letter landscape; margin: 0.32in; }\n' +
        '* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }\n' +
        'html, body { margin: 0; padding: 0; background: #ffffff; color: #0f172a; font-family: "Segoe UI", -apple-system, Arial, sans-serif; font-size: 11px; }\n' +
        '.bp-sheet { background: #ffffff; color: #0f172a; border: 2px solid #0f172a; padding: 14px 16px; margin: 0 auto 18px; width: 100%; max-width: 1060px; display: flex; flex-direction: column; min-height: 7.4in; page-break-after: always; break-after: page; }\n' +
        '.bp-sheet:last-child { page-break-after: auto; break-after: auto; margin-bottom: 0; }\n' +
        '.bp-hdr { display: flex; justify-content: space-between; align-items: stretch; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; gap: 12px; }\n' +
        '.bp-hdr-l { flex: 1.2; }\n' +
        '.bp-hdr-c { flex: 1.4; text-align: center; border-left: 1px solid #cbd5e1; border-right: 1px solid #cbd5e1; padding: 0 10px; display: flex; flex-direction: column; justify-content: center; }\n' +
        '.bp-hdr-r { flex: 0.7; text-align: right; display: flex; flex-direction: column; justify-content: center; }\n' +
        '.bp-brand { font-size: 9px; font-weight: 800; letter-spacing: 0.9px; color: #0369a1; }\n' +
        '.bp-proj { font-size: 16px; font-weight: 800; color: #0f172a; margin-top: 2px; }\n' +
        '.bp-stitle { font-size: 13px; font-weight: 800; color: #0f172a; letter-spacing: 0.3px; }\n' +
        '.bp-scope { font-size: 9.5px; color: #475569; margin-top: 2px; }\n' +
        '.bp-sno { font-size: 15px; font-weight: 800; color: #0369a1; }\n' +
        '.bp-date { font-size: 10px; color: #475569; margin-top: 2px; }\n' +
        '.bp-sheet-body { flex: 1; }\n' +
        '.bp-ftr { border-top: 1px solid #cbd5e1; padding-top: 6px; margin-top: 10px; display: flex; justify-content: space-between; font-size: 9px; color: #64748b; gap: 8px; }\n' +
        '.bp-cover-grid { display: flex; gap: 14px; align-items: flex-start; }\n' +
        '.bp-cover-main { flex: 1.45; min-width: 0; }\n' +
        '.bp-cover-hero { flex: 0.85; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; background: #f8fafc; }\n' +
        '.bp-hero-lbl { font-size: 9px; font-weight: 800; letter-spacing: 0.6px; color: #0369a1; margin-bottom: 5px; }\n' +
        '.bp-hero-img { width: 100%; max-height: 300px; object-fit: cover; border-radius: 4px; display: block; border: 1px solid #cbd5e1; }\n' +
        '.bp-hero-cap { font-size: 9px; color: #475569; margin-top: 5px; }\n' +
        '.bp-kpi-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 10px; }\n' +
        '.bp-kpi { border: 1px solid #cbd5e1; border-radius: 5px; padding: 7px 9px; background: #f8fafc; }\n' +
        '.bp-kpi-lbl { font-size: 9px; text-transform: uppercase; letter-spacing: 0.4px; color: #475569; font-weight: 700; }\n' +
        '.bp-kpi-val { font-size: 16px; font-weight: 800; color: #0369a1; margin-top: 2px; }\n' +
        '.bp-h3 { margin: 10px 0 4px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; color: #0369a1; border-bottom: 1px solid #bae6fd; padding-bottom: 2px; }\n' +
        '.bp-tbl { width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 10px; }\n' +
        '.bp-tbl th, .bp-tbl td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; vertical-align: top; color: #0f172a; }\n' +
        '.bp-tbl th { background: #f1f5f9; font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.3px; }\n' +
        '.bp-spec-tbl td.bp-k { width: 16%; background: #f8fafc; font-weight: 700; color: #334155; }\n' +
        '.bp-cad-wrap { display: flex; align-items: center; justify-content: center; width: 100%; }\n' +
        '.bp-cad-img { width: 100%; max-height: 5.95in; object-fit: contain; display: block; border: 1px solid #e2e8f0; background: #ffffff; }\n' +
        '.bp-totals { margin-left: auto; width: 300px; border: 1.5px solid #0f172a; border-radius: 5px; padding: 8px 10px; background: #f8fafc; }\n' +
        '.bp-trow { display: flex; justify-content: space-between; padding: 2px 0; font-size: 10.5px; }\n' +
        '.bp-trow.bp-grand { border-top: 1.5px solid #0f172a; margin-top: 5px; padding-top: 5px; font-size: 13px; font-weight: 800; color: #0f172a; }\n' +
        '@media print { body { background: #ffffff !important; } .bp-sheet { border: 1.5px solid #0f172a; margin: 0; max-width: none; min-height: 0; } }\n';

      var fullDoc =
        '<!DOCTYPE html><html><head><meta charset="utf-8" /><title>' + escHtml(projName) + ' — Contractor Bid Packet</title>' +
        '<style>' + printCss + '</style></head><body>' + sheetsMarkup + '</body></html>';

      return {
        projName: projName,
        sheetCount: total,
        sheets: sheets,
        sheetsMarkup: sheetsMarkup,
        printCss: printCss,
        fullHtml: fullDoc
      };
    });
  }

  function openPrintWindow(fullHtml) {
    var w = window.open('', '_blank', 'width=1120,height=800');
    if (!w) {
      if (TV.showToast) TV.showToast('Popup blocked — use Download HTML or allow popups to print PDF.');
      return false;
    }
    w.document.open();
    w.document.write(fullHtml);
    w.document.close();
    setTimeout(function() { try { w.focus(); w.print(); } catch (e) {} }, 350);
    return true;
  }

  function openModal() {
    var modal = document.getElementById('bid-packet-modal');
    if (!modal) return;
    if (!TV.room || !TV.room.isCustomRoom) {
      if (TV.showToast) TV.showToast('Bid Packet PDF is available for Custom Rooms, Multi-Room Suites, and My Porch 2.0.');
      return;
    }

    var allowBudget = isBudgetAllowed();
    var rooms = getRoomsList();
    var opts = {
      cover: true,
      floorplan: true,
      elevations: true,
      finishSchedule: true,
      takeoff: true,
      budget: false
    };
    var generated = null;
    var generating = false;

    function renderConfig() {
      var proj = TV.Projects && TV.Projects.getActiveProject ? TV.Projects.getActiveProject() : null;
      var pName = (proj && proj.name) || 'Project';

      if (generated) {
        modal.innerHTML =
          '<div class="modal-card" style="width:min(980px,96vw);max-height:94vh;display:flex;flex-direction:column;">' +
            '<div class="modal-head">' +
              '<h3>📑 Contractor Bid Packet — ' + escHtml(generated.projName) + ' (' + generated.sheetCount + ' Sheets)</h3>' +
              '<button class="icon-btn" id="bid-close" title="Close">✕</button>' +
            '</div>' +
            '<div class="mini-row" style="margin-bottom:10px;flex-wrap:wrap;gap:6px;">' +
              '<button class="mini-btn primary" id="bid-print-now" style="flex:0 0 auto;padding:6px 14px;">🖨️ Print / Save as PDF</button>' +
              '<button class="mini-btn" id="bid-dl-html" style="flex:0 0 auto;padding:6px 12px;">⬇ Download Printable HTML</button>' +
              '<button class="mini-btn" id="bid-back-cfg" style="flex:0 0 auto;padding:6px 12px;">← Edit Sections</button>' +
              '<span style="font-size:11px;color:var(--muted);margin-left:auto;align-self:center;">Light-mode architectural sheets • Landscape Letter PDF</span>' +
            '</div>' +
            '<div id="bid-preview-scroll" style="flex:1;overflow:auto;background:#e2e8f0;border-radius:8px;padding:12px;border:1px solid var(--panel-border);">' +
              '<style id="bid-preview-style">' + generated.printCss.replace(/html,\s*body\s*\{[^}]*\}/g, '') + '</style>' +
              '<div id="bid-preview-sheets">' + generated.sheetsMarkup + '</div>' +
            '</div>' +
          '</div>';
        modal.classList.add('show');
        document.getElementById('bid-close').onclick = function() { modal.classList.remove('show'); };
        document.getElementById('bid-back-cfg').onclick = function() { generated = null; renderConfig(); };
        document.getElementById('bid-print-now').onclick = function() { openPrintWindow(generated.fullHtml); };
        document.getElementById('bid-dl-html').onclick = function() {
          var safe = generated.projName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          var blob = new Blob([generated.fullHtml], { type: 'text/html;charset=utf-8' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = 'timms-vision-' + safe + '-bid-packet.html';
          a.click();
          setTimeout(function() { URL.revokeObjectURL(url); }, 1500);
          if (TV.showToast) TV.showToast('Downloaded printable Bid Packet HTML!');
        };
        return;
      }

      modal.innerHTML =
        '<div class="modal-card" style="width:min(520px,95vw);max-height:92vh;overflow:auto;">' +
          '<div class="modal-head">' +
            '<h3>📑 Full Contractor Bid Packet (PDF)</h3>' +
            '<button class="icon-btn" id="bid-close" title="Close">✕</button>' +
          '</div>' +
          '<div style="font-size:11.5px;color:var(--muted);line-height:1.45;margin-bottom:10px;">' +
            'Build a clean, multi-page light-mode architectural PDF packet for <strong style="color:var(--text);">' + escHtml(pName) + '</strong> with numbered title blocks (<code>SHEET A-1</code>, <code>A-2</code>, <code>A-3</code>...).' +
          '</div>' +
          '<div style="background:rgba(15,23,42,0.55);border:1px solid var(--panel-border);border-radius:8px;padding:10px 12px;margin-bottom:12px;display:flex;flex-direction:column;gap:6px;">' +
            '<label class="toggle-row" style="font-size:12px;"><input type="checkbox" id="bid-opt-cover"' + (opts.cover ? ' checked' : '') + ' /><span><strong>Cover Sheet &amp; Project Summary</strong> <span style="color:var(--muted);font-size:10.5px;">(Room schedule, assembly stack, MEP &amp; latest render)</span></span></label>' +
            '<label class="toggle-row" style="font-size:12px;"><input type="checkbox" id="bid-opt-fp"' + (opts.floorplan ? ' checked' : '') + ' /><span><strong>2D Architectural Floorplan</strong> <span style="color:var(--muted);font-size:10.5px;">(White CAD w/ joists, plumbing, electrical &amp; radiant)</span></span></label>' +
            '<label class="toggle-row" style="font-size:12px;"><input type="checkbox" id="bid-opt-elev"' + (opts.elevations ? ' checked' : '') + ' /><span><strong>2D Interior Wall Elevations</strong> <span style="color:var(--muted);font-size:10.5px;">(' + rooms.length + ' sheet' + (rooms.length === 1 ? '' : 's') + ' • All 4 walls + MEP AFF + Laser datum)</span></span></label>' +
            '<label class="toggle-row" style="font-size:12px;"><input type="checkbox" id="bid-opt-fin"' + (opts.finishSchedule ? ' checked' : '') + ' /><span><strong>Contractor Finish Schedule</strong> <span style="color:var(--muted);font-size:10.5px;">(Room-grouped surfaces, trim &amp; fixture finishes)</span></span></label>' +
            '<label class="toggle-row" style="font-size:12px;"><input type="checkbox" id="bid-opt-tk"' + (opts.takeoff ? ' checked' : '') + ' /><span><strong>Material Takeoff &amp; Cut List</strong> <span style="color:var(--muted);font-size:10.5px;">(Quantities by trade + framing cut list)</span></span></label>' +
            (allowBudget
              ? '<label class="toggle-row" style="font-size:12px;"><input type="checkbox" id="bid-opt-bud"' + (opts.budget ? ' checked' : '') + ' /><span><strong>Budget &amp; Cost Estimate</strong> <span style="color:var(--muted);font-size:10.5px;">(OFF by default for clean contractor bids)</span></span></label>'
              : '') +
          '</div>' +
          '<button class="mini-btn primary" id="bid-generate-btn" style="width:100%;padding:9px 12px;font-size:12.5px;"' + (generating ? ' disabled' : '') + '>' +
            (generating ? '⏳ Building Architectural Sheets…' : '🖨️ Generate &amp; Preview / Print PDF') +
          '</button>' +
        '</div>';

      modal.classList.add('show');
      document.getElementById('bid-close').onclick = function() { modal.classList.remove('show'); };
      document.getElementById('bid-opt-cover').onchange = function() { opts.cover = this.checked; };
      document.getElementById('bid-opt-fp').onchange = function() { opts.floorplan = this.checked; };
      document.getElementById('bid-opt-elev').onchange = function() { opts.elevations = this.checked; };
      document.getElementById('bid-opt-fin').onchange = function() { opts.finishSchedule = this.checked; };
      document.getElementById('bid-opt-tk').onchange = function() { opts.takeoff = this.checked; };
      var budCb = document.getElementById('bid-opt-bud');
      if (budCb) budCb.onchange = function() { opts.budget = this.checked; };

      var genBtn = document.getElementById('bid-generate-btn');
      if (genBtn) {
        genBtn.onclick = function() {
          if (!opts.cover && !opts.floorplan && !opts.elevations && !opts.finishSchedule && !opts.takeoff && !opts.budget) {
            if (TV.showToast) TV.showToast('Select at least one section to include in the Bid Packet.');
            return;
          }
          generating = true;
          renderConfig();
          setTimeout(function() {
            buildPacketData(opts).then(function(pkt) {
              generating = false;
              generated = pkt;
              renderConfig();
            }).catch(function(err) {
              generating = false;
              renderConfig();
              if (TV.showToast) TV.showToast('Bid Packet error: ' + (err && err.message ? err.message : 'failed'));
            });
          }, 30);
        };
      }
    }

    renderConfig();
  }

  function wireBackdrop() {
    var modal = document.getElementById('bid-packet-modal');
    if (modal && !modal._bpWired) {
      modal._bpWired = true;
      modal.addEventListener('click', function(e) {
        if (e.target === modal) modal.classList.remove('show');
      });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireBackdrop);
  else wireBackdrop();

  TV.BidPacket = {
    openModal: openModal,
    buildPacketData: buildPacketData,
    openPrintWindow: openPrintWindow
  };
})();
