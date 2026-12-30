(function() {
  'use strict';

  var TV = window.TimmsVision;
  if (!TV || !TV.Catalog || !TV.Planner) return;
  var Catalog = TV.Catalog;
  var Planner = TV.Planner;
  var room = TV.room;

  var AI_SETTINGS_KEY = 'timms_vision_ai_settings_v1';
  var DEFAULT_MODEL = 'gemini-3.5-flash-lite';
  var DEFAULT_RENDER_MODEL = 'gemini-2.5-flash-image';

  var settings = {
    apiKey: '',
    passcode: '',
    inviteToken: '',
    model: DEFAULT_MODEL,
    renderModel: DEFAULT_RENDER_MODEL
  };

  try {
    var saved = JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      settings.apiKey = String(saved.apiKey || '').trim();
      settings.passcode = String(saved.passcode || '').trim();
      settings.inviteToken = String(saved.inviteToken || '').trim();
      var savedModel = String(saved.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
      settings.model = (savedModel === 'gemini-3.8-flash' || savedModel === 'gemini-2.5-flash') ? DEFAULT_MODEL : savedModel;
      settings.renderModel = String(saved.renderModel || DEFAULT_RENDER_MODEL).trim() || DEFAULT_RENDER_MODEL;
    }
  } catch (e) {}

  // Auth is now managed via HttpOnly session cookies in auth-ui.js (keep personal API key override in localStorage)

  var serverUnlocked = false;
  var serverNeedsPasscode = false;

  function saveSettings() {
    try { localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
    updateStatusBadge();
  }

  function functionHeaders() {
    var h = { 'Content-Type': 'application/json' };
    if (settings.passcode) h['x-app-passcode'] = settings.passcode;
    if (settings.inviteToken) h['x-invite-token'] = settings.inviteToken;
    return h;
  }

  function setUnlockBoxVisible(show, noteText) {
    var box = document.getElementById('ai-unlock-box');
    if (!box) return;
    box.style.display = show ? 'block' : 'none';
    if (noteText) {
      var nt = document.getElementById('ai-unlock-note');
      if (nt) nt.textContent = noteText;
    }
  }

  function verifyServerPasscode(isUserAction) {
    if (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly()) {
      serverUnlocked = false;
      serverNeedsPasscode = false;
      setUnlockBoxVisible(false);
      updateStatusBadge();
      return Promise.resolve({ unlocked: false, readOnly: true });
    }
    if (settings.apiKey) {
      serverUnlocked = true;
      serverNeedsPasscode = false;
      setUnlockBoxVisible(false);
      updateStatusBadge();
      return Promise.resolve({ unlocked: true });
    }
    return fetch('/api/ai-studio', {
      method: 'POST',
      credentials: 'same-origin',
      headers: functionHeaders(),
      body: JSON.stringify({ mode: 'verify' })
    }).then(function(r) {
      return r.json().catch(function() { return null; }).then(function(data) {
        return { status: r.status, data: data };
      });
    }).then(function(res) {
      var d = res.data;
      if (!d) {
        serverUnlocked = false;
        serverNeedsPasscode = false;
        updateStatusBadge();
        return { unlocked: false };
      }
      if (d.unlocked) {
        serverUnlocked = true;
        serverNeedsPasscode = false;
        setUnlockBoxVisible(false);
        updateStatusBadge();
        if (isUserAction) {
          addLog('Unlocked shared Gemini AI.');
          if (TV.showToast) TV.showToast('Shared Gemini AI unlocked!');
        }
        return { unlocked: true };
      }
      if (d.unauthorized || res.status === 401) {
        serverUnlocked = false;
        serverNeedsPasscode = true;
        setUnlockBoxVisible(true, d.message || 'Enter the Timms Vision access passcode to unlock shared Gemini AI.');
        updateStatusBadge();
        if (isUserAction) {
          addLog(d.message || 'Invalid access passcode.', true);
          if (TV.showToast) TV.showToast(d.needsServerConfig ? 'Server passcode not set yet' : 'Invalid access passcode');
        }
        return { unlocked: false, unauthorized: true };
      }
      serverUnlocked = false;
      serverNeedsPasscode = false;
      setUnlockBoxVisible(false);
      updateStatusBadge();
      return { unlocked: false };
    }).catch(function() {
      // Static localhost without Netlify Functions — keep Local Smart Mode quietly
      serverUnlocked = false;
      serverNeedsPasscode = false;
      updateStatusBadge();
      return { unlocked: false };
    });
  }

  var attachments = [];    // [{ id, name, dataUrl, w, h }]
  var pendingImport = null; // { name, url, imageDataUrl, w, d, h, mount, isRug, catalogId, colors, note }
  var isBusy = false;

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ---- Color Dictionary for Local Smart Mode ----
  var COLOR_WORDS = {
    cream: '#f3ede0', ivory: '#f6f1e4', beige: '#dfd3bf', tan: '#d2b48c', sand: '#d8c5a8',
    white: '#f8fafc', offwhite: '#f4f1ea', black: '#1e293b', charcoal: '#334155',
    gray: '#94a3b8', grey: '#94a3b8', slate: '#64748b',
    navy: '#1e3a5f', blue: '#60a5fa', sky: '#7dd3fc', teal: '#2a9d8f',
    sage: '#8aa38c', green: '#5a8a62', olive: '#6b7b4e', forest: '#2d5a3d',
    pink: '#f4a2b8', blush: '#efc2c8', rose: '#e08d9d', coral: '#e87a64',
    terracotta: '#c46a4a', rust: '#b3593a', orange: '#e67e22',
    yellow: '#eab308', mustard: '#d4a017', gold: '#c9a24b',
    brown: '#7c5330', walnut: '#614027', oak: '#c49a6c', maple: '#d9b98c',
    pine: '#cfa978', natural: '#d4b483', espresso: '#3b2618', wood: '#b88d59'
  };

  function detectColor(text) {
    var lower = String(text || '').toLowerCase();
    var keys = Object.keys(COLOR_WORDS);
    for (var i = 0; i < keys.length; i++) {
      var re = new RegExp('\\b' + keys[i] + '\\b', 'i');
      if (re.test(lower)) return COLOR_WORDS[keys[i]];
    }
    return null;
  }

  // ---- Rich Synonym Dictionary for Built-In Items (including Bathroom & Kitchen Fixtures) ----
  var SYNONYMS = [
    { id: 'alcove-tub', terms: ['alcove tub', 'alcove bathtub', 'bathtub', 'tub'] },
    { id: 'soaking-tub', terms: ['soaking tub', 'freestanding tub', 'clawfoot tub', 'standalone tub'] },
    { id: 'walkin-shower', terms: ['walk-in shower', 'walk in shower', 'glass shower', 'shower stall', 'shower enclosure', 'shower'] },
    { id: 'vanity-double', terms: ['double vanity', 'dual vanity', '60 vanity', '60" vanity', '72 vanity', '72" vanity', 'double sink vanity'] },
    { id: 'vanity-single', terms: ['single vanity', 'bathroom vanity', 'vanity', 'pedestal sink', 'bathroom sink'] },
    { id: 'toilet', terms: ['toilet', 'water closet', 'commode', 'wc'] },
    { id: 'vanity-mirror', terms: ['vanity mirror', 'medicine cabinet', 'bathroom mirror', 'mirror'] },
    { id: 'linen-tower', terms: ['linen tower', 'linen cabinet', 'bathroom tower', 'towel cabinet'] },
    { id: 'towel-bar', terms: ['heated towel bar', 'towel warmer', 'towel bar', 'towel rack'] },
    { id: 'kitchen-island', terms: ['kitchen island', 'island'] },
    { id: 'kitchen-base-run', terms: ['kitchen base', 'counter run', 'kitchen counter', 'kitchen cabinets'] },
    { id: 'refrigerator', terms: ['refrigerator', 'fridge', 'french door fridge'] },
    { id: 'range-oven', terms: ['range', 'oven', 'stove', 'cooktop'] },
    { id: 'kitchen-sink-base', terms: ['kitchen sink', 'farmhouse sink', 'apron sink', 'sink base'] },
    { id: 'kitchen-upper-cab', terms: ['kitchen upper', 'upper wall cabinet'] },
    { id: 'play-kitchen', terms: ['play kitchen', 'kids kitchen', 'toy kitchen', 'kitchenette'] },
    { id: 'art-easel', terms: ['art easel', 'kids easel', 'chalkboard easel', 'easel'] },
    { id: 'montessori-cubby', terms: ['montessori cubby', 'montessori', 'toy organizer', 'toy cubby', 'cubby shelf', 'cubby'] },
    { id: 'play-couch', terms: ['play couch', 'nugget', 'modular sofa', 'kids couch', 'play sofa'] },
    { id: 'craft-table-set', terms: ['craft table', 'activity table', 'kids table', 'art table'] },
    { id: 'reading-teepee', terms: ['teepee', 'play tent', 'reading tent', 'tent'] },
    { id: 'kids-bookshelf', terms: ['kids bookshelf', 'forward facing bookshelf', 'sling bookshelf', 'children bookshelf'] },
    { id: 'lego-table', terms: ['lego table', 'train table', 'block table', 'play table'] },
    { id: 'dollhouse', terms: ['dollhouse', 'doll house', 'toy barn', 'miniature barn'] },
    { id: 'toy-chest', terms: ['toy chest', 'toy box', 'storage bench'] },
    { id: 'base-cab-24', terms: ['24 base cabinet', '24" base cabinet', '24 inch base cabinet', '24 inch cabinet', '24" cabinet'] },
    { id: 'base-cab-30', terms: ['30 base cabinet', '30" base cabinet', '30 inch base cabinet', '30 inch cabinet', '30" cabinet'] },
    { id: 'base-cab-36', terms: ['36 base cabinet', '36" base cabinet', '36 inch base cabinet', '36 inch cabinet', '36" cabinet', 'base cabinet', 'cabinet'] },
    { id: 'tall-pantry', terms: ['tall pantry', 'pantry', 'linen cabinet', 'locker cabinet', 'tall cabinet'] },
    { id: 'hall-tree', terms: ['hall tree', 'mudroom', 'coat rack bench', 'cubby bench'] },
    { id: 'cube-9', terms: ['9 cube', '9-cube', 'nine cube'] },
    { id: 'cube-6', terms: ['6 cube', '6-cube', 'six cube', 'cube organizer', 'cube shelf'] },
    { id: 'credenza', terms: ['credenza', 'sideboard', 'media console', 'buffet', 'tv stand'] },
    { id: 'floating-shelf', terms: ['floating shelf', 'floating shelves', 'wall shelf', 'wall shelves'] },
    { id: 'upper-cabinet', terms: ['upper cabinet', 'wall cabinet', 'upper wall cabinet'] },
    { id: 'bookcase-low', terms: ['low bookcase', 'short bookcase', 'low shelf'] },
    { id: 'bookcase-tall', terms: ['tall bookcase', 'bookcase', 'bookshelf'] },
    { id: 'sectional-l', terms: ['sectional', 'l-shaped', 'l shaped', 'chaise sofa'] },
    { id: 'loveseat', terms: ['loveseat', 'love seat', '2-seat sofa', 'small sofa'] },
    { id: 'sofa-3seat', terms: ['sofa', 'couch', '3-seat'] },
    { id: 'swivel-glider', terms: ['swivel glider', 'swivel chair', 'swivel', 'glider', 'rocker', 'rocking chair'] },
    { id: 'armchair', terms: ['armchair', 'accent chair', 'club chair', 'reading chair', 'lounge chair', 'chair'] },
    { id: 'storage-ottoman', terms: ['storage ottoman', 'ottoman', 'footstool'] },
    { id: 'pouf', terms: ['pouf', 'beanbag', 'bean bag', 'floor pillow'] },
    { id: 'coffee-round', terms: ['round coffee table', 'round table'] },
    { id: 'coffee-rect', terms: ['coffee table'] },
    { id: 'side-table', terms: ['side table', 'end table', 'nightstand', 'accent table'] },
    { id: 'console-table', terms: ['console table', 'sofa table', 'entry table'] },
    { id: 'bistro-set', terms: ['bistro set', 'bistro table', 'dining set', 'dining table'] },
    { id: 'writing-desk', terms: ['writing desk', 'compact desk', 'desk'] },
    { id: 'rug-round-6', terms: ['round rug', 'circle rug', 'jute round'] },
    { id: 'rug-8x10', terms: ['8x10 rug', "8'x10' rug", '8x10', "8'x10'", 'large rug'] },
    { id: 'rug-6x9', terms: ['6x9 rug', "6'x9' rug", '6x9', "6'x9'", 'rug'] },
    { id: 'rug-5x7', terms: ['5x7 rug', "5'x7' rug", '5x7', "5'x7'", 'small rug'] },
    { id: 'plant-fiddle', terms: ['fiddle leaf', 'fiddle', 'tall plant', 'tree'] },
    { id: 'plant-monstera', terms: ['monstera', 'potted plant', 'plant'] },
    { id: 'plant-snake', terms: ['snake plant', 'small plant'] },
    { id: 'plant-hanging', terms: ['hanging basket', 'hanging plant'] },
    { id: 'floor-lamp', terms: ['floor lamp', 'lamp', 'standing lamp'] },
    { id: 'woven-basket', terms: ['woven basket', 'toy basket', 'basket'] },
    { id: 'wall-art', terms: ['wall art', 'picture frame', 'art frame', 'painting', 'poster'] },
    { id: 'pet-bed', terms: ['pet bed', 'dog bed', 'cat bed'] },
    { id: 'ceiling-fan', terms: ['ceiling fan', 'pendant light', 'fan'] }
  ];

  function matchCatalogId(text) {
    var lower = String(text || '').toLowerCase();
    for (var i = 0; i < SYNONYMS.length; i++) {
      var entry = SYNONYMS[i];
      for (var j = 0; j < entry.terms.length; j++) {
        if (lower.indexOf(entry.terms[j]) !== -1) return entry.id;
      }
    }
    return null;
  }

  function parseDims(text, isRug) {
    var t = String(text || '');
    var m = t.match(/(\d+(?:\.\d+)?)\s*(?:"|in\.?|inch(?:es)?)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:"|in\.?|inch(?:es)?)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:"|in\.?|inch(?:es)?)?/i);
    if (m) return { w: Number(m[1]), d: Number(m[2]), h: Number(m[3]) };
    var rm = t.match(/\b(3|4|5|6|7|8|9|10)\s*(?:'|ft\.?)?\s*[x×]\s*(5|6|7|8|9|10|11|12)\s*(?:'|ft\.?)?\b/i);
    if (rm && (isRug || /rug|carpet/i.test(t))) {
      return { w: Number(rm[2]) * 12, d: Number(rm[1]) * 12, h: 0.35 };
    }
    var singleW = t.match(/(\d+(?:\.\d+)?)\s*(?:"|in\.?|-?inch(?:es)?)\b/i);
    if (singleW) {
      return { w: Number(singleW[1]), d: null, h: null };
    }
    return null;
  }

  function parseCount(text) {
    var t = String(text || '').toLowerCase();
    if (/\btwo\b|\b2\b/.test(t) && !/\b24\b|\b2\s*-?\s*seat\b/.test(t)) return 2;
    if (/\bthree\b|\b3\b/.test(t) && !/\b30\b|\b36\b|\b3\s*-?\s*seat\b/.test(t)) return 3;
    if (/\bfour\b|\b4\b/.test(t) && !/\b44\b|\b48\b|\b46\b/.test(t)) return 4;
    return 1;
  }

  function parseLocation(text, itemW, itemD, isRug) {
    var t = String(text || '').toLowerCase();
    var b = room.getBounds();
    var lm = room.landmarks;

    // House Wall (-Z)
    if (/house wall|french door|back wall/.test(t)) {
      var zH = b.zHouse + itemD / 2 + 0.15;
      if (/left/.test(t)) {
        return { x: (lm.houseLeftWall.xMin + lm.houseLeftWall.xMax) / 2, z: zH, rotY: 0, label: 'House Wall (left of French doors)' };
      }
      if (/right/.test(t)) {
        return { x: (lm.houseRightWall.xMin + lm.houseRightWall.xMax) / 2, z: zH, rotY: 0, label: 'House Wall (right of French doors)' };
      }
      return { x: (lm.houseLeftWall.xMin + lm.houseLeftWall.xMax) / 2, z: zH, rotY: 0, label: 'House Wall' };
    }

    // Door Wall (+X)
    if (/door wall|right wall|masonite|jut[- ]?out/.test(t)) {
      var xR = b.xRight - itemD / 2 - 0.15;
      if (/jut[- ]?out/.test(t)) {
        return { x: xR, z: (lm.doorJutOut.zMin + lm.doorJutOut.zMax) / 2, rotY: -90, label: 'Door Wall jut-out' };
      }
      if (/left window|left bay|near house/.test(t)) {
        return { x: xR, z: (lm.doorLeftBay.zMin + lm.doorLeftBay.zMax) / 2, rotY: -90, label: 'Door Wall (left window bay)' };
      }
      if (/right window|right bay|front/.test(t)) {
        return { x: xR, z: (lm.doorRightBay.zMin + lm.doorRightBay.zMax) / 2, rotY: -90, label: 'Door Wall (right window bay)' };
      }
      return { x: xR, z: (lm.doorRightBay.zMin + lm.doorRightBay.zMax) / 2, rotY: -90, label: 'Door Wall' };
    }

    // Smaller Wall (-X)
    if (/smaller wall|small wall|left wall/.test(t)) {
      var xL = b.xLeft + itemD / 2 + 0.15;
      var zS = /back|house/.test(t) ? -42 : (/front|main/.test(t) ? 42 : 0);
      return { x: xL, z: zS, rotY: 90, label: 'Smaller Wall' };
    }

    // Main Wall (+Z)
    if (/main wall|front wall|front window/.test(t)) {
      var zF = b.zFront - itemD / 2 - 0.15;
      var xM = /left/.test(t) ? -48 : (/right/.test(t) ? 48 : 0);
      return { x: xM, z: zF, rotY: 180, label: 'Main Wall' };
    }

    // Corners
    if (/front[- ]?left corner/.test(t)) return { x: b.xLeft + itemW / 2 + 1, z: b.zFront - itemD / 2 - 1, rotY: 135, label: 'Front-left corner' };
    if (/front[- ]?right corner/.test(t)) return { x: b.xRight - itemW / 2 - 1, z: b.zFront - itemD / 2 - 1, rotY: -135, label: 'Front-right corner' };
    if (/back[- ]?left corner/.test(t)) return { x: b.xLeft + itemW / 2 + 1, z: b.zHouse + itemD / 2 + 1, rotY: 45, label: 'Back-left corner' };

    if (/center|middle/.test(t) || isRug) {
      return { x: 0, z: 0, rotY: 0, label: 'center of room' };
    }

    return null;
  }

  function extractFirstUrl(text) {
    var m = String(text || '').match(/https?:\/\/[^\s"'<>]+/i);
    return m ? m[0].replace(/[),.;]+$/, '') : '';
  }

  function clientSlugParse(rawUrl) {
    try {
      var u = new URL(rawUrl);
      var segs = u.pathname.split('/').filter(Boolean);
      var best = segs[segs.length - 1] || u.hostname;
      for (var i = segs.length - 1; i >= 0; i--) {
        var s = segs[i].replace(/\.html?$/i, '');
        if (s.indexOf('-') !== -1 && s.length > best.length && !/^(pdp|product|products|dp|gp|item|furniture|p)$/i.test(s)) {
          best = s;
        }
      }
      best = best
        .replace(/\.html?$/i, '')
        .replace(/[-_]?w\d{5,}$/i, '')
        .replace(/[-_]?b0[a-z0-9]{8}$/i, '')
        .replace(/[-_]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      var title = best ? best.replace(/\b\w/g, function(ch) { return ch.toUpperCase(); }) : 'Imported Product';
      return { ok: true, blocked: true, url: rawUrl, retailer: u.hostname.replace(/^www\./, ''), title: title, dimensions: parseDims(title, /rug/i.test(title)), message: 'This retailer blocks automated links — drop a screenshot or paste the specs text below' };
    } catch (e) {
      return null;
    }
  }

  // ---- Logging & UI Helpers ----
  function addLog(msg, isWarn) {
    var log = document.getElementById('ai-log');
    if (!log) return;
    var div = document.createElement('div');
    div.className = 'ai-log-entry' + (isWarn ? ' warn' : '');
    div.textContent = msg;
    log.insertBefore(div, log.firstChild);
    while (log.children.length > 14) log.removeChild(log.lastChild);
  }

  function setBusy(flag, label) {
    isBusy = flag;
    var b1 = document.getElementById('ai-apply-btn');
    var b2 = document.getElementById('ai-render-btn');
    if (b1) {
      b1.disabled = flag;
      b1.textContent = flag && label ? label : 'Apply to 3D Room';
    }
    if (b2) b2.disabled = flag;
  }

  function updateStatusBadge() {
    var el = document.getElementById('ai-status-badge');
    if (!el) return;
    if (settings.apiKey) {
      el.innerHTML = '<span class="ai-dot"></span>Gemini AI (Personal Key)';
    } else if (serverUnlocked) {
      el.innerHTML = '<span class="ai-dot"></span>Gemini AI (Unlocked)';
    } else if (serverNeedsPasscode) {
      el.innerHTML = '<span class="ai-dot local" style="background:#f59e0b;"></span>Shared AI (Passcode Locked)';
    } else {
      el.innerHTML = '<span class="ai-dot local"></span>Local Smart Mode (Ready)';
    }
  }

  function renderAttachments() {
    var wrap = document.getElementById('ai-thumbs');
    if (!wrap) return;
    wrap.innerHTML = '';
    attachments.forEach(function(att) {
      var d = document.createElement('div');
      d.className = 'ai-thumb';
      if (att.isPdf || att.rawBadge) {
        d.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;padding:4px;font-size:9px;color:#e0f2fe;background:rgba(14,165,233,0.18);border-color:var(--accent);text-align:center;';
        d.innerHTML = '<div style="font-size:15px;line-height:1;">' + (att.isPdf ? '📄' : '🖼️') + '</div><div style="max-width:48px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;" title="' + escHtml(att.name) + '">' + escHtml(att.isPdf ? 'PDF' : (att.rawBadge || 'IMG')) + '</div>';
      } else {
        d.innerHTML = '<img src="' + att.dataUrl + '" alt="' + escHtml(att.name) + '" />' +
          (att.tag ? '<span style="position:absolute;left:2px;bottom:2px;right:2px;background:rgba(15,23,42,0.86);color:#7dd3fc;font-size:8px;padding:1px 2px;border-radius:3px;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml(att.tag) + '</span>' : '');
      }
      var btn = document.createElement('button');
      btn.textContent = '×';
      btn.title = 'Remove file';
      btn.onclick = function() {
        attachments = attachments.filter(function(x) { return x.id !== att.id; });
        renderAttachments();
      };
      d.appendChild(btn);
      wrap.appendChild(d);
    });
  }

  function isSupportedUpload(file) {
    if (!file) return false;
    var t = String(file.type || '').toLowerCase();
    var n = String(file.name || '').toLowerCase();
    if (t.indexOf('image/') === 0 || t === 'application/pdf') return true;
    return /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif|tiff?|pdf)$/i.test(n);
  }

  function readAttachmentFile(file, cb) {
    if (!isSupportedUpload(file)) return;
    var t = String(file.type || '').toLowerCase();
    var n = String(file.name || '').toLowerCase();
    var isPdf = t === 'application/pdf' || /\.pdf$/i.test(n);
    if (isPdf) {
      if (file.size > 6 * 1024 * 1024) {
        if (TV.showToast) TV.showToast('PDF too large (max 6 MB)');
        return;
      }
      var r = new FileReader();
      r.onload = function() {
        cb({
          id: 'pdf-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          name: file.name || 'floorplan.pdf',
          dataUrl: String(r.result),
          isPdf: true,
          w: 0, h: 0
        });
      };
      r.readAsDataURL(file);
      return;
    }
    downscaleImageFile(file, cb);
  }

  function downscaleImageFile(file, cb) {
    var reader = new FileReader();
    reader.onload = function() {
      var rawDataUrl = String(reader.result || '');
      var img = new Image();
      img.onload = function() {
        var maxSide = 1024;
        var w = img.width, h = img.height;
        var scale = Math.min(1, maxSide / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * scale));
        var ch = Math.max(1, Math.round(h * scale));
        var c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        var ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, cw, ch);
        var dataUrl = c.toDataURL('image/jpeg', 0.86);
        cb({
          id: 'img-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          name: file.name || 'photo.jpg',
          dataUrl: dataUrl,
          w: cw,
          h: ch
        });
      };
      img.onerror = function() {
        // Fallback for HEIC / HEIF / RAW formats that browser canvas can't decode directly — send raw bytes to Gemini!
        var ext = (String(file.name || '').split('.').pop() || 'HEIC').toUpperCase().slice(0, 5);
        var fixedUrl = rawDataUrl;
        if (fixedUrl.indexOf('data:application/octet-stream') === 0 || fixedUrl.indexOf('data:;base64,') === 0) {
          var mime = /\.heif$/i.test(file.name || '') ? 'image/heif' : 'image/heic';
          fixedUrl = fixedUrl.replace(/^data:[^;]*;/, 'data:' + mime + ';');
        }
        cb({
          id: 'img-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          name: file.name || 'photo.heic',
          dataUrl: fixedUrl,
          rawBadge: ext,
          w: 0,
          h: 0
        });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  }

  function ingestFiles(fileList) {
    if (!fileList || !fileList.length) return;
    Array.prototype.slice.call(fileList, 0, 6).forEach(function(file) {
      if (!isSupportedUpload(file)) return;
      var isPdf = String(file.type || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(String(file.name || ''));
      if (isPdf && TV.Intake && TV.Intake.openPdfPicker) {
        TV.Intake.openPdfPicker(file, function(selectedPages) {
          (selectedPages || []).forEach(function(pg) {
            attachments.push(pg);
            if (attachments.length > 6) attachments.shift();
          });
          renderAttachments();
          addLog('Selected ' + selectedPages.length + ' high-res PDF page(s) — click "🏠 Generate New 3D Room" to extract & review.');
          if (TV.showToast) TV.showToast('Added ' + selectedPages.length + ' high-res PDF page(s)');
        });
        return;
      }
      readAttachmentFile(file, function(att) {
        att.tag = att.tag || 'Inspo Photo';
        attachments.push(att);
        if (attachments.length > 6) attachments.shift();
        renderAttachments();
        if (att.isPdf) {
          addLog('Attached PDF "' + att.name + '" — click "🏠 Generate New 3D Room" or "Apply to 3D Room".');
          if (TV.showToast) TV.showToast('Attached PDF: ' + att.name);
          return;
        }
        var ratio = att.w && att.h ? att.w / att.h : 1;
        var defaultH = 34;
        var defaultW = Math.max(18, Math.min(96, Math.round(defaultH * ratio)));
        var cleanName = String(file.name || 'Custom Item').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
        cleanName = cleanName ? cleanName.replace(/\b\w/g, function(ch) { return ch.toUpperCase(); }) : 'Photo Item';
        var defaultD = /sofa|couch|sectional|bed/.test(cleanName.toLowerCase()) ? 38 : /chair|recliner/.test(cleanName.toLowerCase()) ? 32 : 24;
        if (/sofa|couch|sectional/.test(cleanName.toLowerCase()) && defaultW < 66) defaultW = 84;
        var rawImg = att.rawBadge ? '' : att.dataUrl;
        pendingImport = {
          name: cleanName,
          url: '',
          imageDataUrl: rawImg,
          w: defaultW,
          d: defaultD,
          h: defaultH,
          mount: 'floor',
          isRug: /rug|carpet/i.test(cleanName),
          catalogId: null,
          analyzing: !!rawImg,
          analysisSource: 'local',
          aiAnalysis: Catalog.inferLocalAnalysis ? Catalog.inferLocalAnalysis(cleanName, { w: defaultW, d: defaultD, h: defaultH }, null) : null,
          colors: { primary: '#d4c8b8', accent: '#64748b', wood: '#6b4428' },
          note: ''
        };
        if (pendingImport.aiAnalysis) {
          pendingImport.colors = {
            primary: pendingImport.aiAnalysis.colors.primaryHex,
            accent: pendingImport.aiAnalysis.colors.accentHex,
            wood: pendingImport.aiAnalysis.colors.legHex
          };
        }
        renderImportCard();
        if (rawImg) {
          compressAndAnalyzeImport(pendingImport, rawImg);
        }
        addLog('Attached "' + att.name + '" — analyzing silhouette for parametric 3D mesh.');
      });
    });
  }

  function compressPhotoDataUrl512(dataUrl, cb) {
    var img = new Image();
    img.onload = function() {
      var maxSide = 512;
      var w = img.naturalWidth || 512, h = img.naturalHeight || 512;
      var scale = Math.min(1, maxSide / Math.max(w, h));
      var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
      var cv = document.createElement('canvas');
      cv.width = cw; cv.height = ch;
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(img, 0, 0, cw, ch);
      var outUrl = dataUrl;
      try { outUrl = cv.toDataURL('image/jpeg', 0.75); } catch (e) {}

      // Sample dominant non-white / non-black furniture color on a tiny 32x32 grid for instant offline accuracy
      var sc = document.createElement('canvas'); sc.width = 32; sc.height = 32;
      var sctx = sc.getContext('2d');
      sctx.drawImage(img, 0, 0, 32, 32);
      var sampleHex = null;
      try {
        var px = sctx.getImageData(6, 6, 20, 20).data;
        var rSum = 0, gSum = 0, bSum = 0, cnt = 0;
        for (var i = 0; i < px.length; i += 4) {
          var r = px[i], g = px[i + 1], b = px[i + 2];
          var luma = 0.299 * r + 0.587 * g + 0.114 * b;
          if (luma < 240 && luma > 18) { rSum += r; gSum += g; bSum += b; cnt++; }
        }
        if (cnt > 12) {
          var hex2 = function(n) { return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'); };
          sampleHex = '#' + hex2(rSum / cnt) + hex2(gSum / cnt) + hex2(bSum / cnt);
        }
      } catch (e) {}
      cb(outUrl, sampleHex);
    };
    img.onerror = function() { cb(dataUrl, null); };
    img.src = dataUrl;
  }

  function compressAndAnalyzeImport(pObj, rawDataUrl) {
    if (TV.Share && TV.Share.guardEdit && TV.Share.guardEdit('AI Furniture Importer')) return;
    compressPhotoDataUrl512(rawDataUrl, function(compressedUrl, sampleHex) {
      if (pendingImport !== pObj) return;
      pObj.imageDataUrl = compressedUrl;
      if (sampleHex && Catalog.inferLocalAnalysis) {
        var loc = Catalog.inferLocalAnalysis(pObj.name, { w: pObj.w, d: pObj.d, h: pObj.h }, sampleHex);
        pObj.aiAnalysis = loc;
        pObj.colors = { primary: loc.colors.primaryHex, accent: loc.colors.accentHex, wood: loc.colors.legHex };
        renderImportCard();
      }
      fetch('/api/ai/analyze-furniture', {
        method: 'POST',
        credentials: 'same-origin',
        headers: functionHeaders(),
        body: JSON.stringify({
          image: compressedUrl,
          name: pObj.name,
          dims: { w: pObj.w, d: pObj.d, h: pObj.h },
          apiKey: settings.apiKey || ''
        })
      }).then(function(r) {
        return r.ok ? r.json() : null;
      }).then(function(data) {
        if (pendingImport !== pObj) return;
        if (data && data.ok && data.analysis && Catalog.normalizeAnalysis) {
          var norm = Catalog.normalizeAnalysis(data.analysis, { w: pObj.w, d: pObj.d, h: pObj.h }, pObj.name);
          pObj.aiAnalysis = norm;
          pObj.analysisSource = 'gemini';
          if (norm.suggestedName && (!pObj.name || /^photo|image|img|screenshot|download|couch|sofa/i.test(pObj.name))) {
            pObj.name = norm.suggestedName;
          }
          pObj.colors = {
            primary: norm.colors.primaryHex,
            accent: norm.colors.accentHex,
            wood: norm.colors.legHex
          };
          pObj.isRug = norm.category === 'rug';
          addLog('AI detected: ' + norm.shortDescription);
        }
      }).catch(function() {
        // Clean local parametric fallback already active — never falls back to a flat box!
      }).finally(function() {
        if (pendingImport === pObj) {
          pObj.analyzing = false;
          renderImportCard();
        }
      });
    });
  }

  function formatAnalysisSummaryBadge(an) {
    if (!an) return '';
    var catObj = (Catalog.PARAMETRIC_CATEGORIES || []).filter(function(c) { return c.id === an.category; })[0];
    var catLbl = catObj ? catObj.label : an.category;
    var parts = [];
    if (['sofa', 'sectional_left', 'sectional_right', 'loveseat'].indexOf(an.category) >= 0) {
      parts.push((an.style.seatCount || 3) + '-Seat ' + (an.style.armStyle || 'track').replace(/^\w/, function(c) { return c.toUpperCase(); }) + '-Arm ' + catLbl);
    } else {
      parts.push(catLbl);
    }
    if (an.material) parts.push(an.material.charAt(0).toUpperCase() + an.material.slice(1));
    if (an.style && an.style.legStyle) {
      var legObj = (Catalog.PARAMETRIC_OPTIONS.legStyle || []).filter(function(l) { return l[0] === an.style.legStyle; })[0];
      if (legObj) parts.push(legObj[1]);
    }
    return parts.join(' • ');
  }

  function renderImportCard() {
    var host = document.getElementById('ai-import-host');
    if (!host) return;
    if (!pendingImport) {
      host.innerHTML = '';
      return;
    }
    var p = pendingImport;
    if (!p.aiAnalysis && Catalog.inferLocalAnalysis) {
      p.aiAnalysis = Catalog.inferLocalAnalysis(p.name, { w: p.w, d: p.d, h: p.h }, p.colors && p.colors.primary);
    }
    var an = p.aiAnalysis ? Catalog.normalizeAnalysis(p.aiAnalysis, { w: p.w, d: p.d, h: p.h }, p.name) : null;
    p.aiAnalysis = an;

    var blockedBanner = p.blocked
      ? '<div class="warn-pill" id="imp-blocked-banner" style="margin:4px 0 6px;">🔒 This retailer blocks automated links — drop a screenshot or paste the specs text below</div>' +
        '<textarea class="ai-textarea" id="imp-specs" style="min-height:48px;margin-bottom:5px;" placeholder="Paste specs text here (e.g. 88 in. W x 38 in. D x 34 in. H Boucle Sofa)..."></textarea>' +
        '<div class="mini-row" style="margin-bottom:6px;">' +
          '<button class="mini-btn" id="imp-parse-specs">Extract Specs</button>' +
          '<button class="mini-btn" id="imp-shot-btn">📷 Upload Screenshot</button>' +
          '<input type="file" id="imp-shot-file" accept="image/*" style="display:none;" />' +
        '</div>'
      : '';

    var optSel = function(id, label, val, pairs) {
      return '<label style="font-size:10px;color:var(--muted);">' + label +
        '<select class="select-input" id="' + id + '" style="margin-top:2px;font-size:10px;padding:2px 4px;">' +
          pairs.map(function(pr) {
            return '<option value="' + escHtml(pr[0]) + '"' + (String(val) === String(pr[0]) ? ' selected' : '') + '>' + escHtml(pr[1]) + '</option>';
          }).join('') +
        '</select>' +
      '</label>';
    };

    var parametricHtml = '';
    if (an && Catalog.PARAMETRIC_CATEGORIES) {
      var catPairs = Catalog.PARAMETRIC_CATEGORIES.map(function(c) { return [c.id, c.label]; });
      var isSeating = ['sofa', 'sectional_left', 'sectional_right', 'loveseat', 'armchair'].indexOf(an.category) >= 0;
      var hasSeats = ['sofa', 'sectional_left', 'sectional_right', 'loveseat'].indexOf(an.category) >= 0;
      parametricHtml =
        '<div id="imp-analysis-badge" style="margin:5px 0 6px;padding:5px 7px;border-radius:6px;background:rgba(14,165,233,0.14);border:1px solid rgba(56,189,248,0.35);font-size:10.5px;color:#bae6fd;line-height:1.35;">' +
          (p.analyzing
            ? '🔍 <strong>Analyzing photo with Gemini Vision...</strong>'
            : ('✨ <strong>Detected:</strong> ' + escHtml(formatAnalysisSummaryBadge(an)))) +
        '</div>' +
        '<div class="door-cfg-row" style="margin-bottom:4px;"><label>3D Silhouette</label>' +
          '<select class="select-input" id="imp-cat" style="font-size:10.5px;padding:3px 5px;">' +
            catPairs.map(function(pr) {
              return '<option value="' + escHtml(pr[0]) + '"' + (an.category === pr[0] ? ' selected' : '') + '>' + escHtml(pr[1]) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div class="dim-grid" style="grid-template-columns:1fr 1fr;gap:4px;margin-bottom:6px;">' +
          (hasSeats ? optSel('imp-seats', 'Seats', an.style.seatCount, Catalog.PARAMETRIC_OPTIONS.seatCount) : '') +
          (isSeating ? optSel('imp-arm', 'Arm Style', an.style.armStyle, Catalog.PARAMETRIC_OPTIONS.armStyle) : '') +
          optSel('imp-leg', 'Legs / Base', an.style.legStyle, Catalog.PARAMETRIC_OPTIONS.legStyle) +
          optSel('imp-mat', 'Material', an.material, Catalog.PARAMETRIC_OPTIONS.material) +
        '</div>';
    }

    host.innerHTML =
      '<div class="ai-card" id="imp-card">' +
        '<button class="close-ins" id="imp-close" style="float:right;background:none;border:none;color:var(--muted);cursor:pointer;font-size:14px;">×</button>' +
        '<h4>📷 Photo → Parametric 3D Item' + (p.price ? (' <span style="color:#86efac;font-weight:600;">' + escHtml(p.price) + '</span>') : '') + '</h4>' +
        (p.imageDataUrl ? '<img src="' + p.imageDataUrl + '" alt="Imported preview" />' : '') +
        blockedBanner +
        parametricHtml +
        '<input type="text" class="text-input" id="imp-name" value="' + escHtml(p.name) + '" placeholder="Item name..." />' +
        '<div class="dim-grid" style="margin-top:6px;">' +
          '<div class="dim-field">W"<input type="number" id="imp-w" min="2" max="160" step="0.5" value="' + p.w + '" /></div>' +
          '<div class="dim-field">D"<input type="number" id="imp-d" min="0.25" max="140" step="0.5" value="' + p.d + '" /></div>' +
          '<div class="dim-field">H"<input type="number" id="imp-h" min="0.25" max="90" step="0.5" value="' + p.h + '" /></div>' +
        '</div>' +
        '<div class="mini-row">' +
          '<button class="mini-btn primary" id="imp-place">Place 3D Mesh</button>' +
          '<button class="mini-btn" id="imp-save">Save Custom</button>' +
        '</div>' +
      '</div>';

    document.getElementById('imp-close').onclick = function() { pendingImport = null; renderImportCard(); };

    // Bind inline parametric silhouette overrides BEFORE placing
    var cSel = document.getElementById('imp-cat');
    if (cSel && p.aiAnalysis) {
      cSel.onchange = function() {
        p.aiAnalysis.category = this.value;
        p.aiAnalysis.style.chaiseSide = this.value === 'sectional_left' ? 'left' : this.value === 'sectional_right' ? 'right' : 'none';
        p.isRug = this.value === 'rug';
        renderImportCard();
      };
    }
    var stSel = document.getElementById('imp-seats');
    if (stSel && p.aiAnalysis) stSel.onchange = function() { p.aiAnalysis.style.seatCount = Number(this.value) || 3; renderImportCard(); };
    var armSel = document.getElementById('imp-arm');
    if (armSel && p.aiAnalysis) armSel.onchange = function() { p.aiAnalysis.style.armStyle = this.value; renderImportCard(); };
    var legSel = document.getElementById('imp-leg');
    if (legSel && p.aiAnalysis) legSel.onchange = function() { p.aiAnalysis.style.legStyle = this.value; renderImportCard(); };
    var matSel = document.getElementById('imp-mat');
    if (matSel && p.aiAnalysis) matSel.onchange = function() { p.aiAnalysis.material = this.value; renderImportCard(); };

    var parseBtn = document.getElementById('imp-parse-specs');
    if (parseBtn) {
      parseBtn.onclick = function() {
        var sp = (document.getElementById('imp-specs').value || '').trim();
        if (!sp) return;
        var dm = parseDims(sp, /rug/i.test(sp));
        if (dm) {
          if (dm.w) { p.w = dm.w; document.getElementById('imp-w').value = dm.w; }
          if (dm.d) { p.d = dm.d; document.getElementById('imp-d').value = dm.d; }
          if (dm.h) { p.h = dm.h; document.getElementById('imp-h').value = dm.h; }
        }
        if (Catalog.inferLocalAnalysis) {
          p.aiAnalysis = Catalog.inferLocalAnalysis(sp, { w: p.w, d: p.d, h: p.h }, p.colors && p.colors.primary);
          renderImportCard();
        }
        if (TV.showToast) TV.showToast(dm ? ('Extracted ' + p.w + '"×' + p.d + '"×' + p.h + '" from specs!') : 'Parsed specs — adjust W×D×H if needed');
      };
    }
    var shotBtn = document.getElementById('imp-shot-btn');
    var shotFile = document.getElementById('imp-shot-file');
    if (shotBtn && shotFile) {
      shotBtn.onclick = function() { shotFile.click(); };
      shotFile.onchange = function() {
        var f = this.files && this.files[0];
        this.value = '';
        if (!f) return;
        downscaleImageFile(f, function(att) {
          p.imageDataUrl = att.dataUrl;
          p.analyzing = true;
          renderImportCard();
          compressAndAnalyzeImport(p, att.dataUrl);
          if (TV.showToast) TV.showToast('Analyzing screenshot for 3D mesh...');
        });
      };
    }

    function readFormDef() {
      var name = document.getElementById('imp-name').value.trim() || 'Custom Item';
      var w = Math.max(2, parseFloat(document.getElementById('imp-w').value) || p.w);
      var d = Math.max(0.25, parseFloat(document.getElementById('imp-d').value) || p.d);
      var h = Math.max(0.25, parseFloat(document.getElementById('imp-h').value) || p.h);
      p.name = name; p.w = w; p.d = d; p.h = h;
      var normAn = Catalog.normalizeAnalysis ? Catalog.normalizeAnalysis(p.aiAnalysis, { w: w, d: d, h: h }, name) : p.aiAnalysis;
      var itemCols = Object.assign({
        primary: (normAn && normAn.colors && normAn.colors.primaryHex) || '#d4c8b8',
        accent: (normAn && normAn.colors && normAn.colors.accentHex) || '#8c7a66',
        wood: (normAn && normAn.colors && normAn.colors.legHex) || '#6b4428'
      }, p.colors || {});
      return {
        useCatalog: false,
        def: {
          id: 'custom-' + Date.now() + '-' + Math.floor(Math.random() * 999),
          name: name,
          cat: 'custom',
          isCustom: true,
          w: w, d: d, h: h,
          mount: p.mount || 'floor',
          isRug: !!(p.isRug || (normAn && normAn.category === 'rug')),
          colors: itemCols,
          aiAnalysis: normAn,
          referencePhoto: p.imageDataUrl || '',
          blueprint: null,
          sourceUrl: p.url || ''
        }
      };
    }

    document.getElementById('imp-place').onclick = function() {
      var data = readFormDef();
      var btnPlace = this;
      btnPlace.disabled = true;
      // Offload the reference photo to a KV asset first so project JSON & Undo snapshots stay featherweight
      var refUp = (TV.Assets && TV.Assets.upload) ? TV.Assets.upload(data.def.referencePhoto) : Promise.resolve(data.def.referencePhoto);
      refUp.then(function(refPhoto) {
        data.def.referencePhoto = refPhoto || data.def.referencePhoto;
        var added = Planner.addItem({
          customDef: data.def,
          aiAnalysis: data.def.aiAnalysis,
          referencePhoto: data.def.referencePhoto,
          colors: data.def.colors
        });
        if (added) {
          addLog('Placed 3D "' + added.name + '" (' + added.w + '"×' + added.d + '"×' + added.h + '").');
          if (TV.showToast) TV.showToast('Placed sculpted 3D ' + added.name);
        }
      }).finally(function() { btnPlace.disabled = false; });
    };

    document.getElementById('imp-save').onclick = function() {
      var data = readFormDef();
      var refUpS = (TV.Assets && TV.Assets.upload) ? TV.Assets.upload(data.def.referencePhoto) : Promise.resolve(data.def.referencePhoto);
      refUpS.then(function(refPhoto) {
        data.def.referencePhoto = refPhoto || data.def.referencePhoto;
        saveImportedCustom(data);
      });
    };

    function saveImportedCustom(data) {
      var saved = Catalog.addCustomItem(data.def);
      if (saved) {
        Planner.refreshCatalog();
        addLog('Saved 3D "' + saved.name + '" to Furnish → Custom.');
        if (TV.showToast) TV.showToast('Saved to My Custom Items');
      }
    };
  }

  // ---- Apply Structured AI Actions Array ----
  function applyActions(actions, summary) {
    if (!Array.isArray(actions) || !actions.length) {
      addLog(summary || 'No room changes were returned.', true);
      return;
    }
    var count = 0;
    actions.forEach(function(act) {
      if (!act || !act.type) return;
      if (act.type === 'clear') {
        Planner.clearAll();
        addLog('Cleared room.');
        count++;
      } else if (act.type === 'remove') {
        if (Planner.removeItem(act.target || act.catalogId || act.name)) {
          addLog('Removed "' + (act.target || act.name || act.catalogId) + '".');
          count++;
        }
      } else if (act.type === 'move') {
        if (Planner.moveItem(act.target || act.name || act.catalogId, act)) {
          addLog('Moved "' + (act.target || act.name || act.catalogId) + '".');
          count++;
        }
      } else if (act.type === 'custom') {
        var cDef = {
          id: 'custom-' + Date.now() + '-' + Math.floor(Math.random() * 999),
          name: act.name || 'Custom AI Item',
          cat: 'custom',
          isCustom: true,
          w: Number(act.w) || 30,
          d: Number(act.d) || 16,
          h: Number(act.h) || 30,
          mount: act.mount || 'floor',
          isRug: !!act.isRug,
          colors: act.colors || { primary: '#d4c8b8', accent: '#64748b', wood: '#9e7448' },
          blueprint: act.blueprint || { parts: [] }
        };
        if (attachments[0] && !cDef.blueprint.photoDataUrl) {
          cDef.blueprint.photoDataUrl = attachments[0].dataUrl;
        }
        var addedC = Planner.addItem({
          customDef: cDef,
          x: act.x, z: act.z, rotY: act.rotY, wallY: act.wallY, select: true
        });
        if (addedC) {
          addLog('Created custom 3D "' + addedC.name + '".');
          count++;
        }
      } else if (act.type === 'add') {
        var added = Planner.addItem({
          catalogId: act.catalogId,
          name: act.name,
          x: act.x, z: act.z, rotY: act.rotY, wallY: act.wallY,
          w: act.w, d: act.d, h: act.h,
          colors: act.colors
        });
        if (added) {
          addLog('Placed "' + added.name + '".');
          count++;
        }
      }
    });
    if (summary) addLog(summary);
    if (count > 0 && TV.showToast) TV.showToast('Applied ' + count + ' change' + (count === 1 ? '' : 's') + ' to 3D room');
  }

  // ---- Direct Browser Gemini Call (for personal API key) ----
  function parseDataUrlParts(dataUrl) {
    var m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    return m ? { mimeType: m[1], data: m[2] } : null;
  }

  function buildSystemPrompt(roomCtx, catSum) {
    return [
      'You are Timms Vision AI, a 3D sunroom/playroom planner and procedural furniture designer.',
      'Respond ONLY with valid JSON: { "summary": "...", "actions": [ { "type": "add|move|remove|clear|custom", "catalogId": "...", "target": "...", "name": "...", "x": num, "z": num, "rotY": deg, "wallY": num, "w": num, "d": num, "h": num, "mount": "floor|wall|ceiling", "isRug": bool, "colors": { "primary": "#hex", "accent": "#hex", "wood": "#hex", "pattern": "geometric|border|striped|jute|solid" }, "blueprint": { "parts": [ { "shape": "box|cylinder|sphere|cone|plane", "w": num, "h": num, "d": num, "r": num, "x": num, "y": num, "z": num, "rx": deg, "ry": deg, "rz": deg, "color": "#hex", "material": "wood|fabric|matte|metal|glass|gloss", "photoFace": bool } ] } } ] }',
      'ROOM: ' + JSON.stringify(roomCtx),
      'House Wall (-Z) solid left: x -80.75..-32.375; French doors: -32.375..+33.125; solid right: +33.125..+80.75.',
      'Door Wall (+X) jut-out: z -70.875..-46.125; left bay: -42.625..-8.25 (sill 32.25"); Masonite door: -4.75..+29.25 (swings into porch); right bay: +35.125..+70.875 (sill 32.25").',
      'Front of items is +Z at rotY=0. House Wall rotY=0, Main Wall rotY=180, Smaller Wall rotY=90, Door Wall rotY=-90.',
      'CATALOG: ' + JSON.stringify(catSum)
    ].join('\n');
  }

  function callGeminiDirectDesign(payload) {
    var parts = [{
      text: 'USER REQUEST: ' + payload.prompt + '\nCURRENT ITEMS: ' + JSON.stringify(payload.placedItems) +
            (payload.productInfo ? ('\nLINKED PRODUCT: ' + JSON.stringify(payload.productInfo)) : '')
    }];
    (payload.images || []).forEach(function(dUrl) {
      var p = parseDataUrlParts(dUrl);
      if (p) parts.push({ inlineData: p });
    });
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(settings.model || DEFAULT_MODEL) + ':generateContent?key=' + encodeURIComponent(settings.apiKey);
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: buildSystemPrompt(payload.roomContext, payload.catalogSummary) }] },
        contents: [{ role: 'user', parts: parts }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.4 }
      })
    }).then(function(r) { return r.json().then(function(j) { return { ok: r.ok, json: j }; }); })
      .then(function(res) {
        if (!res.ok) throw new Error((res.json && res.json.error && res.json.error.message) || 'Gemini API error');
        var txt = res.json.candidates[0].content.parts[0].text;
        return { ok: true, result: JSON.parse(txt) };
      });
  }

  function callGeminiDirectRender(promptText, images) {
    var parts = [{
      text: 'Create a realistic warm daylight architectural interior photograph of this exact sunroom/playroom porch based on the attached 3D layout snapshot. Preserve exact windows, doors, wall layout, proportions, and furniture placement. Style notes: ' + (promptText || 'Clean warm family sunroom and playroom.')
    }];
    images.forEach(function(dUrl) {
      var p = parseDataUrlParts(dUrl);
      if (p) parts.push({ inlineData: p });
    });
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(settings.renderModel || DEFAULT_RENDER_MODEL) + ':generateContent?key=' + encodeURIComponent(settings.apiKey);
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: parts }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
      })
    }).then(function(r) { return r.json().then(function(j) { return { ok: r.ok, json: j }; }); })
      .then(function(res) {
        if (!res.ok) throw new Error((res.json && res.json.error && res.json.error.message) || 'Gemini render error');
        var cParts = (res.json.candidates && res.json.candidates[0] && res.json.candidates[0].content && res.json.candidates[0].content.parts) || [];
        for (var i = 0; i < cParts.length; i++) {
          if (cParts[i].inlineData && cParts[i].inlineData.data) {
            return { ok: true, imageDataUrl: 'data:' + (cParts[i].inlineData.mimeType || 'image/png') + ';base64,' + cParts[i].inlineData.data };
          }
        }
        throw new Error('No image returned by ' + settings.renderModel + '. Verify image generation model/quota in Settings.');
      });
  }

  // ---- Fetch Product URL via Worker /api/fetch-link (with JSON-LD & blocked-retailer fallback) ----
  function fetchProductInfo(url) {
    if (TV.Share && TV.Share.guardEdit && TV.Share.guardEdit('Product link import')) return Promise.resolve(null);
    return fetch('/api/fetch-link', {
      method: 'POST',
      credentials: 'same-origin',
      headers: functionHeaders(),
      body: JSON.stringify({ url: url })
    }).then(function(r) {
      if (r.status === 401) {
        return r.json().catch(function() { return null; }).then(function(d) {
          serverNeedsPasscode = true;
          serverUnlocked = false;
          setUnlockBoxVisible(true, (d && d.message) || 'Sign in to enable live product link fetching.');
          updateStatusBadge();
          return (d && d.title) ? d : clientSlugParse(url);
        });
      }
      if (!r.ok) throw new Error('status ' + r.status);
      return r.json();
    }).then(function(data) {
      if (data && (data.ok || data.title)) return data;
      return clientSlugParse(url);
    }).catch(function() {
      return clientSlugParse(url);
    });
  }

  // ---- Local Smart Mode Natural-Language Engine ----
  function runLocalSmartParser(promptText, productInfo) {
    var actions = [];
    var text = String(promptText || '').trim();

    if (productInfo) {
      var matchedId = matchCatalogId((productInfo.title || '') + ' ' + (productInfo.description || ''));
      var baseDef = matchedId ? Catalog.getDef(matchedId) : null;
      var pd = productInfo.dimensions || {};
      var w = pd.w || (baseDef ? baseDef.w : 36);
      var d = pd.d || (baseDef ? baseDef.d : 22);
      var h = pd.h || (baseDef ? baseDef.h : 34);
      var col = detectColor(productInfo.title || '') || (baseDef ? baseDef.colors.primary : '#c49a6c');
      pendingImport = {
        name: productInfo.title || 'Imported Item',
        url: productInfo.url || '',
        imageDataUrl: productInfo.image || (attachments[0] && attachments[0].dataUrl) || '',
        price: productInfo.price || '',
        blocked: !!productInfo.blocked,
        w: w, d: d, h: h,
        mount: baseDef ? (baseDef.mount || 'floor') : 'floor',
        isRug: baseDef ? !!baseDef.isRug : /rug/i.test(productInfo.title || ''),
        catalogId: matchedId,
        colors: { primary: col, accent: baseDef ? baseDef.colors.accent : '#64748b', wood: '#9e7448' },
        note: productInfo.message || productInfo.note || (productInfo.blocked ? 'This retailer blocks automated links — drop a screenshot or paste the specs text below' : 'Fetched product details! Adjust W×D×H if needed.')
      };
      renderImportCard();
      if (productInfo.blocked) {
        addLog('Retailer blocked link — drop a screenshot or paste specs text in the card below.', true);
      } else if (baseDef) {
        addLog('Matched link to "' + baseDef.name + '" (' + w + '"×' + d + '"×' + h + '"). Click "Place in Room" or edit dimensions.');
      } else {
        addLog('Imported "' + pendingImport.name + '" (' + w + '"×' + d + '"×' + h + '"). Edit W×D×H below to place or save.');
      }
      if (!/\b(add|put|place|center)\b/i.test(text.replace(productInfo.url, ''))) {
        return;
      }
    }

    // Strip URL from NL clause parsing
    var nl = text.replace(/https?:\/\/[^\s"'<>]+/gi, '').trim();
    if (!nl) {
      if (pendingImport && attachments.length && !productInfo) {
        addLog('Drop-in photo ready! Adjust W×D×H in the card above and click "Place in Room".');
      }
      return;
    }

    if (/\bclear(\s+the)?\s+room\b|\breset\s+room\b|\bremove\s+all\b/i.test(nl)) {
      actions.push({ type: 'clear' });
    }

    var clauses = nl.split(/(?:\s*;\s*|\s*,\s*|\s+\band\b\s+|\s+\bthen\b\s+)/i)
      .map(function(c) { return c.trim(); })
      .filter(Boolean);

    var placedCount = 0;
    clauses.forEach(function(clause) {
      var lc = clause.toLowerCase();

      // Swap A for B
      var sw = lc.match(/swap\s+(?:the\s+)?(.+?)\s+(?:for|with|to)\s+(?:a\s+|an\s+|the\s+)?(.+)/i);
      if (sw) {
        var oldId = matchCatalogId(sw[1]);
        var newId = matchCatalogId(sw[2]);
        var oldItems = Planner.getItems();
        var matchOld = oldItems.find(function(it) {
          return (oldId && it.catalogId === oldId) || it.name.toLowerCase().indexOf(sw[1].trim()) !== -1;
        });
        if (matchOld && newId) {
          var newDef = Catalog.getDef(newId);
          var qty = parseCount(sw[2]);
          actions.push({ type: 'remove', target: matchOld.id });
          for (var qi = 0; qi < qty; qi++) {
            actions.push({
              type: 'add',
              catalogId: newId,
              x: matchOld.x + (qty > 1 ? (qi - (qty - 1) / 2) * (newDef.w + 6) : 0),
              z: matchOld.z,
              rotY: matchOld.rotY
            });
          }
          placedCount++;
          return;
        }
      }

      // Remove
      if (/^(remove|delete|take out)\b/i.test(lc)) {
        var rid = matchCatalogId(lc);
        var remName = rid || lc.replace(/^(remove|delete|take out)\s+(the\s+|a\s+|an\s+)?/i, '').trim();
        if (remName) {
          actions.push({ type: 'remove', target: remName });
          placedCount++;
        }
        return;
      }

      // Move
      if (/^move\b/i.test(lc)) {
        var mid = matchCatalogId(lc);
        var defM = mid ? Catalog.getDef(mid) : null;
        if (defM) {
          var locM = parseLocation(lc, defM.w, defM.d, defM.isRug);
          if (locM) {
            actions.push({ type: 'move', target: mid, x: locM.x, z: locM.z, rotY: locM.rotY });
            placedCount++;
            return;
          }
        }
      }

      // Add / Put / Place / Center
      var cid = matchCatalogId(lc);
      if (cid) {
        var def = Catalog.getDef(cid);
        var dims = parseDims(lc, def.isRug);
        var w = (dims && dims.w) ? dims.w : def.w;
        var d = (dims && dims.d) ? dims.d : def.d;
        var h = (dims && dims.h) ? dims.h : def.h;
        var col = detectColor(lc);
        var loc = parseLocation(lc, w, d, def.isRug) || { x: undefined, z: undefined, rotY: 0 };
        var qtyAdd = parseCount(lc);
        for (var ai = 0; ai < qtyAdd; ai++) {
          var ax = loc.x !== undefined ? loc.x + (qtyAdd > 1 ? (ai - (qtyAdd - 1) / 2) * (w + 6) : 0) : undefined;
          actions.push({
            type: 'add',
            catalogId: cid,
            x: ax, z: loc.z, rotY: loc.rotY,
            w: w, d: d, h: h,
            colors: col ? { primary: col } : undefined
          });
        }
        placedCount++;
      }
    });

    if (placedCount > 0) {
      applyActions(actions, 'Local Smart Mode applied ' + placedCount + ' instruction' + (placedCount === 1 ? '' : 's') + '.');
    } else if (!productInfo && !pendingImport) {
      addLog('Could not match a catalog item. Try naming an item + wall (e.g. "Add a kids play kitchen against the house wall left of French doors").', true);
    }
  }

  // ---- Main Submit ("Apply to 3D Room") ----
  function handleApply() {
    if (isBusy) return;
    var promptEl = document.getElementById('ai-prompt');
    var promptText = promptEl ? promptEl.value.trim() : '';
    if (!promptText && !attachments.length) {
      if (TV.showToast) TV.showToast('Type a prompt, paste a product link, or drop a photo.');
      return;
    }

    var detectedUrl = extractFirstUrl(promptText);
    setBusy(true, detectedUrl ? 'Reading link...' : 'Designing...');

    var productPromise = detectedUrl ? fetchProductInfo(detectedUrl) : Promise.resolve(null);
    productPromise.then(function(productInfo) {
      // Never feed bot-blocked HTML / empty scrape into AI — show the clean inline fallback card immediately!
      if (productInfo && productInfo.blocked && !attachments.length) {
        runLocalSmartParser(promptText, productInfo);
        return;
      }
      var payload = {
        mode: 'design',
        prompt: promptText || 'Analyze the attached photo and create/place a matching scaled 3D furniture item.',
        roomContext: {
          W: room.W, D: room.D, sills: room.sills,
          bounds: room.getBounds(), doors: room.doors
        },
        placedItems: Planner.getItems().map(function(it) {
          return { id: it.id, catalogId: it.catalogId, name: it.name, x: +it.x.toFixed(1), z: +it.z.toFixed(1), rotY: it.rotY, w: it.w, d: it.d, h: it.h };
        }),
        catalogSummary: Catalog.getCatalogSummary(),
        productInfo: productInfo,
        images: attachments.map(function(a) { return a.dataUrl; }),
        apiKey: settings.apiKey,
        model: settings.model
      };

      // Path 1: Personal API key in Settings -> call Google Gemini Developer API directly
      if (settings.apiKey) {
        return callGeminiDirectDesign(payload)
          .then(function(res) {
            if (res && res.ok && res.result) {
              applyActions(res.result.actions, res.result.summary);
            }
          })
          .catch(function(err) {
            addLog('Gemini error: ' + err.message + ' — falling back to Local Smart Mode.', true);
            runLocalSmartParser(promptText, productInfo);
          });
      }

      if (TV.Share && TV.Share.guardEdit && TV.Share.guardEdit('AI Design Studio')) return Promise.resolve();
      // Path 2: Try Netlify Function (auto-uses server GEMINI_API_KEY if configured & passcode/invite valid)
      return fetch('/api/ai-studio', {
        method: 'POST',
        credentials: 'same-origin',
        headers: functionHeaders(),
        body: JSON.stringify(payload)
      }).then(function(r) {
        if (r.status === 401) {
          return r.json().catch(function() { return {}; }).then(function(d) {
            return { _status: 401, data: d };
          });
        }
        if (!r.ok) throw new Error('no-fn');
        return r.json().then(function(d) { return { _status: r.status, data: d }; });
      }).then(function(res) {
        var data = res.data;
        var outObj = (data && data.result) ? data.result : data;
        if (data && data.ok && outObj && Array.isArray(outObj.actions)) {
          serverUnlocked = true;
          serverNeedsPasscode = false;
          setUnlockBoxVisible(false);
          updateStatusBadge();
          applyActions(outObj.actions, outObj.summary);
        } else if (res._status === 401 || (data && data.unauthorized)) {
          serverUnlocked = false;
          serverNeedsPasscode = true;
          setUnlockBoxVisible(true, (data && data.message) || 'Enter the Timms Vision access passcode to unlock shared Gemini AI.');
          updateStatusBadge();
          addLog((data && data.message) || 'Passcode required for shared Gemini AI — using Local Smart Mode.', true);
          runLocalSmartParser(promptText, productInfo);
        } else {
          // Path 3: Graceful Local Smart Mode fallback
          runLocalSmartParser(promptText, productInfo);
        }
      }).catch(function() {
        runLocalSmartParser(promptText, productInfo);
      });
    }).finally(function() {
      setBusy(false);
    });
  }

  // ---- Interactive "3D vs. Photorealistic Render" Swipe Comparison Modal ----
  var renderFidelityMode = 'strict'; // 'strict' | 'styled'
  var renderFinishedWalls = true;

  function showRenderModal(beforeUrl, afterUrl, message, meta) {
    meta = meta || {};
    var modal = document.getElementById('render-modal');
    if (!modal) return;
    var fidLabel = (meta.fidelityMode || renderFidelityMode) === 'styled' ? '✨ Styled Polish' : '🔒 Strict Geometry Lock';
    var moodLabel = meta.moodLabel || ((TV.Moods && TV.Moods.getMood) ? TV.Moods.getMood() : 'studio');
    var modelLabel = meta.modelUsed || '';
    var refList = Array.isArray(meta.referenceItems) ? meta.referenceItems : [];
    var refBadgeHtml = refList.length
      ? '<div id="render-ref-badge" style="margin:6px 0;padding:6px 8px;border-radius:7px;background:rgba(14,165,233,0.14);border:1px solid rgba(56,189,248,0.35);display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11px;color:#bae6fd;">' +
          '<span>📎 <strong>' + refList.length + ' custom item reference photo' + (refList.length === 1 ? '' : 's') + ' attached</strong></span>' +
          refList.map(function(ri) {
            return '<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:999px;background:rgba(15,23,42,0.65);border:1px solid rgba(148,163,184,0.3);font-size:10px;color:#e2e8f0;">' +
              '<img src="' + ri.photoDataUrl + '" alt="" style="width:18px;height:18px;object-fit:cover;border-radius:3px;" />#' + ri.index + ' ' + escHtml(ri.name) +
            '</span>';
          }).join('') +
        '</div>'
      : '';

    modal.innerHTML =
      '<div class="modal-card wide" style="width:min(860px,95vw);max-height:93vh;overflow:auto;">' +
        '<div class="modal-head">' +
          '<h3>✨ Photorealistic Concept Render</h3>' +
          '<button class="icon-btn" id="render-close">✕</button>' +
        '</div>' +
        (afterUrl ? (
          '<div id="render-swipe-wrap" style="position:relative;width:100%;overflow:hidden;border-radius:10px;border:1px solid var(--panel-border);background:#0b1222;user-select:none;touch-action:none;cursor:ew-resize;">' +
            '<img id="render-img-before" src="' + beforeUrl + '" alt="Clean 3D Capture" draggable="false" style="width:100%;display:block;pointer-events:none;" />' +
            '<div id="render-after-clip" style="position:absolute;inset:0;clip-path:inset(0 0 0 50%);pointer-events:none;">' +
              '<img id="render-img-after" src="' + afterUrl + '" alt="Photorealistic Render" draggable="false" style="width:100%;height:100%;object-fit:fill;display:block;" />' +
            '</div>' +
            '<div id="render-swipe-line" style="position:absolute;top:0;bottom:0;left:50%;width:2px;background:#38bdf8;box-shadow:0 0 10px rgba(56,189,248,0.85);transform:translateX(-1px);pointer-events:none;">' +
              '<div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:34px;height:34px;border-radius:999px;background:rgba(15,23,42,0.92);border:2px solid #38bdf8;color:#e0f2fe;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;box-shadow:0 2px 10px rgba(0,0,0,0.5);">◀▶</div>' +
            '</div>' +
            '<span style="position:absolute;top:10px;left:10px;background:rgba(15,23,42,0.84);color:#e2e8f0;font-size:10.5px;font-weight:700;padding:3px 8px;border-radius:999px;border:1px solid rgba(148,163,184,0.4);pointer-events:none;">3D Model</span>' +
            '<span style="position:absolute;top:10px;right:10px;background:rgba(2,132,199,0.88);color:#fff;font-size:10.5px;font-weight:700;padding:3px 8px;border-radius:999px;border:1px solid #7dd3fc;pointer-events:none;">Photorealistic</span>' +
          '</div>' +
          '<input type="range" id="render-swipe-range" min="0" max="100" value="50" aria-label="Before and after swipe slider" style="width:100%;margin:7px 0 4px;accent-color:#38bdf8;" />' +
          '<div class="mini-row" style="margin-top:4px;flex-wrap:wrap;">' +
            '<button class="mini-btn" id="render-toggle-view">⇄ Toggle 3D / Render</button>' +
            '<button class="mini-btn" id="render-split-50">50 / 50 Split</button>' +
            '<button class="mini-btn" id="render-regen">↻ Regenerate</button>' +
            '<a class="mini-btn primary" style="text-align:center;text-decoration:none;" href="' + afterUrl + '" download="timms-vision-render.png">⬇ Download PNG</a>' +
          '</div>' +
          '<div id="render-meta-footer" style="margin-top:7px;padding-top:6px;border-top:1px solid var(--panel-border);font-size:10.5px;color:var(--muted);display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;">' +
            '<span>Mode: <strong style="color:var(--text);">' + escHtml(fidLabel) + '</strong></span>' +
            '<span>Mood: <strong style="color:var(--text);">' + escHtml(moodLabel) + '</strong></span>' +
            (modelLabel ? '<span>Model: <strong style="color:#7dd3fc;">' + escHtml(modelLabel) + '</strong></span>' : '') +
            (meta.createdAt ? '<span>Saved: <strong style="color:var(--text);">' + escHtml(new Date(meta.createdAt).toLocaleString()) + '</strong></span>' : '') +
          '</div>' +
          refBadgeHtml +
          (meta.structuralLock
            ? '<details id="render-lock-details" style="margin-top:6px;font-size:10.5px;color:var(--muted);"><summary style="cursor:pointer;color:#7dd3fc;">🔒 Structural Lock &amp; Reference Directives</summary><pre id="render-lock-pre" style="white-space:pre-wrap;margin:5px 0 0;padding:6px;border-radius:6px;background:rgba(15,23,42,0.75);border:1px solid var(--panel-border);font-size:10px;color:#e2e8f0;max-height:160px;overflow:auto;">' + escHtml(meta.structuralLock) + '</pre></details>'
            : '')
        ) : (
          '<div class="compare-box" style="margin-bottom:10px;"><span>Clean 3D Reference Frame (Overlays Hidden)</span><img src="' + beforeUrl + '" style="max-height:320px;margin:0 auto;display:block;border-radius:8px;" alt="3D Snapshot" /></div>' +
          refBadgeHtml +
          '<div class="warn-pill" style="font-size:11.5px;">' + escHtml(message) + '</div>' +
          '<div class="mini-row" style="margin-top:8px;flex-wrap:wrap;">' +
            '<button class="mini-btn primary" id="render-open-settings">Open AI Settings</button>' +
            '<button class="mini-btn" id="render-save-local">💾 Save Preview to History</button>' +
            '<a class="mini-btn" style="text-align:center;text-decoration:none;" href="' + beforeUrl + '" download="timms-vision-clean-3d.png">⬇ Download Clean 3D Frame</a>' +
          '</div>' +
          (meta.structuralLock
            ? '<details id="render-lock-details" style="margin-top:8px;font-size:10.5px;color:var(--muted);"><summary style="cursor:pointer;color:#7dd3fc;">🔒 Structural Lock &amp; Custom Finishes Manifest</summary><pre id="render-lock-pre" style="white-space:pre-wrap;margin:5px 0 0;padding:6px;border-radius:6px;background:rgba(15,23,42,0.75);border:1px solid var(--panel-border);font-size:10px;color:#e2e8f0;max-height:160px;overflow:auto;">' + escHtml(meta.structuralLock) + '</pre></details>'
            : '')
        )) +
      '</div>';

    modal.classList.add('show');
    document.getElementById('render-close').onclick = function() { modal.classList.remove('show'); };
    var os = document.getElementById('render-open-settings');
    if (os) os.onclick = function() { modal.classList.remove('show'); openSettingsModal(); };
    var svLoc = document.getElementById('render-save-local');
    if (svLoc) svLoc.onclick = function() {
      if (!TV.RenderHistory || !TV.RenderHistory.saveRender) return;
      TV.RenderHistory.saveRender({
        beforeUrl: beforeUrl,
        afterUrl: beforeUrl,
        fidelityMode: meta.fidelityMode || renderFidelityMode,
        mood: (TV.Moods && TV.Moods.getMood) ? TV.Moods.getMood() : 'studio',
        moodLabel: moodLabel,
        modelUsed: 'local-3d-preview',
        prompt: ''
      }).then(function() {
        modal.classList.remove('show');
        if (TV.showToast) TV.showToast('Saved preview to Render History');
      });
    };

    var wrap = document.getElementById('render-swipe-wrap');
    var clip = document.getElementById('render-after-clip');
    var line = document.getElementById('render-swipe-line');
    var rng = document.getElementById('render-swipe-range');
    if (wrap && clip && line && rng) {
      var curPct = 50;
      function applySplit(pct) {
        curPct = Math.max(0, Math.min(100, Number(pct)));
        clip.style.clipPath = 'inset(0 0 0 ' + curPct + '%)';
        line.style.left = curPct + '%';
        rng.value = String(Math.round(curPct));
      }
      applySplit(50);

      rng.oninput = function() { applySplit(this.value); };
      var dragging = false;
      function updateFromClientX(cx) {
        var r = wrap.getBoundingClientRect();
        if (r.width <= 0) return;
        applySplit(((cx - r.left) / r.width) * 100);
      }
      wrap.addEventListener('pointerdown', function(e) {
        dragging = true;
        if (wrap.setPointerCapture) { try { wrap.setPointerCapture(e.pointerId); } catch (err) {} }
        updateFromClientX(e.clientX);
      });
      wrap.addEventListener('pointermove', function(e) { if (dragging) updateFromClientX(e.clientX); });
      wrap.addEventListener('pointerup', function() { dragging = false; });
      wrap.addEventListener('pointercancel', function() { dragging = false; });
      // Explicit touch fallback for older mobile Safari
      wrap.addEventListener('touchstart', function(e) { if (e.touches[0]) { dragging = true; updateFromClientX(e.touches[0].clientX); } }, { passive: true });
      wrap.addEventListener('touchmove', function(e) { if (dragging && e.touches[0]) updateFromClientX(e.touches[0].clientX); }, { passive: true });
      wrap.addEventListener('touchend', function() { dragging = false; });

      document.getElementById('render-toggle-view').onclick = function() {
        applySplit(curPct < 50 ? 100 : 0);
      };
      document.getElementById('render-split-50').onclick = function() { applySplit(50); };
      document.getElementById('render-regen').onclick = function() {
        modal.classList.remove('show');
        handleConceptRender();
      };
    }
  }

  // ---- Local Smart Extraction Helper (reads ft-in / inch dimensions & bath/kitchen fixtures from PDF text/prompt) ----
  function buildLocalExtractedRoom(projectName, dims, promptText, pages) {
    var combined = [projectName, promptText].concat((pages || []).map(function(p) { return p.extractedText || ''; })).join(' ');
    var lower = combined.toLowerCase();

    function ftInToInches(ft, inch) { return (Number(ft) || 0) * 12 + (Number(inch) || 0); }
    var fw = Number(dims && dims.w) || 0;
    var fd = Number(dims && dims.d) || 0;
    var fh = Number(dims && dims.h) || 96;

    if (!fw || !fd) {
      // Match ft-in x ft-in (handles straight or curly/prime quotes from PDF.js Type1 fonts)
      var ftM = combined.match(/(\d{1,2})\s*['’′]\s*-?\s*(\d{0,2})\s*["”″]?\s*[WwLl]?\s*[x×]\s*(\d{1,2})\s*['’′]\s*-?\s*(\d{0,2})\s*["”″]?/i);
      if (ftM) {
        if (!fw) fw = ftInToInches(ftM[1], ftM[2]);
        if (!fd) fd = ftInToInches(ftM[3], ftM[4]);
      } else {
        // Match explicit inch pairs (e.g. 102" W x 120" D), preferring room-sized pairs >= 60" over fixture callouts like 48"x36"
        var allIn = combined.match(/(\d{2,3})\s*["”″]?\s*[WwLl]?\s*[x×]\s*(\d{2,3})\s*["”″]?\s*[DdLl]?/gi) || [];
        var bestPair = null;
        allIn.forEach(function(seg) {
          var mm = seg.match(/(\d{2,3})\s*["”″]?\s*[WwLl]?\s*[x×]\s*(\d{2,3})/i);
          if (!mm) return;
          var a = Number(mm[1]), b = Number(mm[2]);
          if (a >= 48 && b >= 48 && a <= 480 && b <= 480) {
            if (!bestPair || (a * b) > (bestPair[0] * bestPair[1])) bestPair = [a, b];
          }
        });
        if (bestPair) {
          if (!fw) fw = bestPair[0];
          if (!fd) fd = bestPair[1];
        }
      }
    }
    var isBath = /bath|tub|shower|vanity|toilet|powder room|restroom/.test(lower);
    var isKitchen = !isBath && /kitchen|island|fridge|refrigerator|range|oven/.test(lower);

    fw = Math.max(48, Math.min(480, fw || (isBath ? 102 : 168)));
    fd = Math.max(48, Math.min(480, fd || (isBath ? 120 : 144)));
    fh = Math.max(72, Math.min(144, fh || 96));
    var hw = fw / 2, hd = fd / 2;

    var actions = [];
    var openings = [];
    var notes = [];
    if (isBath) {
      openings.push({ wall: 'front', type: 'door', offset: Math.round(-hw * 0.35), w: 30, h: 80, sillY: 0, swing: 'in', hinge: 'left' });
      openings.push({ wall: 'back', type: 'window', offset: 0, w: 36, h: 36, sillY: 48 });
      if (/soaking|freestanding/.test(lower)) {
        actions.push({ type: 'add', catalogId: 'soaking-tub', name: 'Freestanding Soaking Tub', x: Math.round(-hw + 34), z: Math.round(-hd + 18), rotY: 0, w: 66, d: 32, h: 23 });
      } else if (/tub|bath/.test(lower)) {
        actions.push({ type: 'add', catalogId: 'alcove-tub', name: 'Alcove Bathtub (60")', x: Math.round(-hw + 31), z: Math.round(-hd + 16), rotY: 0, w: 60, d: 30, h: 20 });
      }
      if (/shower/.test(lower)) {
        actions.push({ type: 'add', catalogId: 'walkin-shower', name: 'Walk-In Glass Shower', x: Math.round(hw - 25), z: Math.round(-hd + 19), rotY: 0, w: 48, d: 36, h: 82 });
      }
      if (/double vanity|60"? vanity|72"? vanity/.test(lower)) {
        actions.push({ type: 'add', catalogId: 'vanity-double', name: 'Double Vanity w/ Sinks', x: Math.round(hw - 12), z: 10, rotY: -90, w: 60, d: 21, h: 34 });
        actions.push({ type: 'add', catalogId: 'vanity-mirror', name: 'Vanity Mirror', x: Math.round(hw - 3), z: 10, rotY: -90, wallY: 42, w: 54, d: 5, h: 32, mount: 'wall' });
      } else {
        actions.push({ type: 'add', catalogId: 'vanity-single', name: 'Single Vanity w/ Sink', x: Math.round(hw - 12), z: 12, rotY: -90, w: 36, d: 21, h: 34 });
        actions.push({ type: 'add', catalogId: 'vanity-mirror', name: 'Vanity Mirror', x: Math.round(hw - 3), z: 12, rotY: -90, wallY: 42, w: 30, d: 5, h: 32, mount: 'wall' });
      }
      if (/toilet|wc|commode/.test(lower) || isBath) {
        actions.push({ type: 'add', catalogId: 'toilet', name: 'Toilet', x: Math.round(-hw + 15), z: Math.round(hd - 34), rotY: 90, w: 18, d: 28, h: 30 });
      }
      if (/linen/.test(lower)) {
        actions.push({ type: 'add', catalogId: 'linen-tower', name: 'Linen Cabinet', x: Math.round(hw - 14), z: Math.round(hd - 14), rotY: 180, w: 24, d: 18, h: 78 });
      }
      notes.push('Extracted bathroom dimensions (' + Math.round(fw) + '" × ' + Math.round(fd) + '") & fixtures from PDF/text.');
    } else if (isKitchen) {
      openings.push({ wall: 'back', type: 'window', offset: 0, w: 48, h: 44, sillY: 42 });
      openings.push({ wall: 'left', type: 'archway', offset: 0, w: 60, h: 82, sillY: 0 });
      actions.push({ type: 'add', catalogId: 'kitchen-sink-base', name: 'Kitchen Sink Base', x: 0, z: Math.round(-hd + 14), rotY: 0, w: 36, d: 25, h: 36 });
      actions.push({ type: 'add', catalogId: 'range-oven', name: 'Range / Oven', x: Math.round(hw - 15), z: -12, rotY: -90, w: 30, d: 28, h: 36 });
      actions.push({ type: 'add', catalogId: 'refrigerator', name: 'Refrigerator', x: Math.round(hw - 16), z: 26, rotY: -90, w: 36, d: 31, h: 70 });
      actions.push({ type: 'add', catalogId: 'kitchen-island', name: 'Kitchen Island', x: -6, z: 12, rotY: 0, w: 72, d: 36, h: 36 });
      notes.push('Extracted kitchen dimensions (' + Math.round(fw) + '" × ' + Math.round(fd) + '") & appliances.');
    } else {
      openings.push({ wall: 'right', type: 'window', offset: 0, w: 48, h: 48, sillY: 32 });
      openings.push({ wall: 'left', type: 'door', offset: 24, w: 32, h: 80, sillY: 0, swing: 'in', hinge: 'left' });
      notes.push('Local mode starter shell — sign in on cloud app for Gemini Pro visual analysis.');
    }

    return {
      projectName: projectName || (isBath ? 'Bathroom Remodel Plan' : isKitchen ? 'Kitchen Remodel Plan' : ('Custom Room (' + Math.round(fw / 12) + "'×" + Math.round(fd / 12) + "')")),
      confidence: isBath || isKitchen ? 'medium' : 'low',
      modelUsed: 'local-smart-parser',
      notes: notes,
      summary: 'Extracted ' + Math.round(fw) + '" × ' + Math.round(fd) + '" × ' + Math.round(fh) + '" ' + (isBath ? 'bathroom' : isKitchen ? 'kitchen' : 'room') + ' with ' + actions.length + ' fixture(s). Review & click Build 3D Room.',
      roomSpec: {
        w: fw, d: fd, h: fh, shape: 'rectangle', cutout: null,
        wallMaterial: isBath ? 'wainscoting' : 'paint',
        wallColor: '#eae6df', trimColor: '#ffffff',
        floorType: isBath ? 'tile' : 'hardwood',
        floorColor: isBath ? '#e2e8f0' : '#9a683a',
        openings: openings, partitions: [], zones: []
      },
      actions: actions
    };
  }

  // ---- Generate Full 3D Custom Room From Photos / Tagged PDF Pages / Dimensions ----
  function generateRoomFromFiles(opts) {
    opts = opts || {};
    var pageList = Array.isArray(opts.pages) && opts.pages.length
      ? opts.pages
      : attachments.map(function(a) {
          return {
            name: a.name,
            tag: a.tag || (a.isPdfPage ? 'Floorplan' : 'Inspo Photo'),
            pageNum: a.pageNum || null,
            imageDataUrl: a.dataUrl,
            extractedText: a.extractedText || ''
          };
        });
    var filesArr = Array.isArray(opts.files) && opts.files.length ? opts.files : pageList.map(function(p) { return p.imageDataUrl; });
    var promptText = String(opts.prompt || '').trim();
    var dims = opts.dims || {};
    var projectName = String(opts.projectName || '').trim();

    if (!filesArr.length && !promptText && !dims.w && !dims.d) {
      if (TV.showToast) TV.showToast('Attach room photo(s) or a PDF, or describe/measure the room first.');
      return Promise.resolve({ ok: false });
    }

    function presentForReview(extracted) {
      var commitBuilt = function(sanitizedPlan) {
        if (TV.Projects && TV.Projects.createGeneratedRoomProject) {
          TV.Projects.createGeneratedRoomProject({
            name: sanitizedPlan.projectName || projectName || 'AI Generated Room',
            roomSpec: sanitizedPlan.roomSpec,
            actions: sanitizedPlan.actions || [],
            summary: sanitizedPlan.summary || ''
          });
        }
        addLog('🏠 Built 3D room "' + (sanitizedPlan.projectName || 'AI Room') + '": ' + (sanitizedPlan.summary || ''));
      };
      if (TV.Intake && TV.Intake.openRoomReview) {
        TV.Intake.openRoomReview(extracted, commitBuilt);
      } else {
        commitBuilt(extracted);
      }
    }

    var payload = {
      mode: 'generate_room',
      projectName: projectName,
      dims: dims,
      prompt: promptText,
      pages: pageList.slice(0, 6),
      files: filesArr.slice(0, 6),
      catalogSummary: Catalog.getCatalogSummary(),
      apiKey: settings.apiKey || '',
      model: settings.model
    };

    if (TV.Share && TV.Share.guardEdit && TV.Share.guardEdit('AI Room Generator')) return Promise.resolve({ ok: false });
    return fetch('/api/ai/generate-room', {
      method: 'POST',
      credentials: 'same-origin',
      headers: functionHeaders(),
      body: JSON.stringify(payload)
    }).then(function(r) {
      return r.json().catch(function() { return null; }).then(function(d) { return { ok: r.ok, status: r.status, data: d }; });
    }).then(function(res) {
      if (res.ok && res.data && res.data.ok && res.data.roomSpec) {
        serverUnlocked = true;
        serverNeedsPasscode = false;
        setUnlockBoxVisible(false);
        updateStatusBadge();
        presentForReview(res.data);
        return { ok: true, data: res.data };
      }
      if (res.status === 401) {
        if (TV.Auth && TV.Auth.showAuthScreen) TV.Auth.showAuthScreen({ mode: 'login', info: 'Sign in to generate 3D rooms from photos or PDFs.' });
        return { ok: false, error: 'Sign in required' };
      }
      var localPlan = buildLocalExtractedRoom(projectName, dims, promptText, pageList);
      presentForReview(localPlan);
      return { ok: true, localFallback: true };
    }).catch(function() {
      var localPlan = buildLocalExtractedRoom(projectName, dims, promptText, pageList);
      presentForReview(localPlan);
      return { ok: true, localFallback: true };
    });
  }

  function handleGenerateRoomClick() {
    if (isBusy) return;
    var promptEl = document.getElementById('ai-prompt');
    var promptText = promptEl ? promptEl.value.trim() : '';
    if (!attachments.length && !promptText) {
      if (TV.showToast) TV.showToast('Drop room photo(s) or a PDF — or describe the room — then click Generate Room.');
      return;
    }
    setBusy(true, 'Extracting room plan...');
    generateRoomFromFiles({
      prompt: promptText,
      pages: attachments.map(function(a) {
        return { name: a.name, tag: a.tag || 'Inspo Photo', pageNum: a.pageNum || null, imageDataUrl: a.dataUrl, extractedText: a.extractedText || '' };
      })
    }).finally(function() {
      setBusy(false);
    });
  }

  function handleConceptRender() {
    if (TV.Share && TV.Share.guardEdit && TV.Share.guardEdit('AI Concept Render')) return;
    if (isBusy) return;
    var promptEl = document.getElementById('ai-prompt');
    var stylePrompt = promptEl ? promptEl.value.trim() : '';
    var finCb = document.getElementById('ai-finished-walls');
    renderFinishedWalls = finCb ? finCb.checked : true;

    // 1. Clean high-res offscreen 3D capture (zero clutter, zero flicker, finished porch shell guard)
    var cap = (TV.RenderEngine && TV.RenderEngine.captureCleanFrame)
      ? TV.RenderEngine.captureCleanFrame({ finishedPorchShell: renderFinishedWalls })
      : { dataUrl: TV.getSnapshotDataURL('image/png') };
    var snapshot = cap.dataUrl;

    // 2. Camera-relative structural lock manifest
    var lockObj = (TV.RenderEngine && TV.RenderEngine.buildStructuralLockManifest)
      ? TV.RenderEngine.buildStructuralLockManifest({ finishedPorchShell: renderFinishedWalls })
      : { manifestText: '', structured: { mood: 'studio', moodLabel: 'Studio' } };

    var moodName = (lockObj.structured && lockObj.structured.mood) || 'studio';
    var moodLabel = (lockObj.structured && lockObj.structured.moodLabel) || moodName;
    var refItems = Array.isArray(lockObj.referenceItems) ? lockObj.referenceItems.slice(0, 3) : [];

    // v38: reference photos may be lightweight /api/assets/<id> KV refs — resolve to image bytes before sending to Gemini
    var resolveRefs = (TV.Assets && TV.Assets.resolveRefItems) ? TV.Assets.resolveRefItems(refItems) : Promise.resolve(refItems);
    setBusy(true, 'Preparing reference photos...');
    resolveRefs.then(function(resolved) {
      setBusy(false);
      refItems = resolved;
      runConceptRender();
    }, function() {
      setBusy(false);
      runConceptRender();
    });
    return;

    function runConceptRender() {
    var imgs = [snapshot]
      .concat(refItems.map(function(ri) { return ri.photoDataUrl; }))
      .concat(attachments.map(function(a) { return a.dataUrl; }));

    if (settings.apiKey) {
      setBusy(true, 'Rendering...');
      var directPrompt = (renderFidelityMode === 'strict' ? 'STRICT GEOMETRY LOCK — DO NOT move any wall, window, door, or furniture. ' : 'STYLED POLISH — keep all walls, windows, and doors locked. ') +
        lockObj.manifestText + (stylePrompt ? ('\nStyle notes: ' + stylePrompt) : '');
      callGeminiDirectRender(directPrompt, imgs)
        .then(function(res) {
          var metaObj = { fidelityMode: renderFidelityMode, mood: moodName, moodLabel: moodLabel, modelUsed: settings.renderModel, prompt: stylePrompt, createdAt: new Date().toISOString(), structuralLock: lockObj.manifestText, referenceItems: refItems };
          showRenderModal(snapshot, res.imageDataUrl, '', metaObj);
          if (TV.RenderHistory && TV.RenderHistory.saveRender) {
            TV.RenderHistory.saveRender(Object.assign({ beforeUrl: snapshot, afterUrl: res.imageDataUrl }, metaObj));
          }
        })
        .catch(function(err) { showRenderModal(snapshot, '', err.message, { fidelityMode: renderFidelityMode, moodLabel: moodLabel, structuralLock: lockObj.manifestText, referenceItems: refItems }); })
        .finally(function() { setBusy(false); });
      return;
    }

    setBusy(true, 'Rendering locked 3D frame...');
    fetch('/api/ai-studio', {
      method: 'POST',
      credentials: 'same-origin',
      headers: functionHeaders(),
      body: JSON.stringify({
        mode: 'render',
        prompt: stylePrompt,
        fidelityMode: renderFidelityMode,
        mood: moodName,
        structuralLock: lockObj.manifestText,
        viewportImage: snapshot,
        referenceItems: refItems,
        images: attachments.map(function(a) { return a.dataUrl; }),
        apiKey: settings.apiKey || '',
        renderModel: settings.renderModel
      })
    }).then(function(r) {
      if (r.status === 401) {
        return r.json().catch(function() { return {}; }).then(function(d) {
          return { _status: 401, data: d };
        });
      }
      if (!r.ok) throw new Error('local');
      return r.json().then(function(d) { return { _status: r.status, data: d }; });
    }).then(function(res) {
      var data = res.data;
      var renderImg = data && (data.imageDataUrl || data.image);
      if (data && data.ok && renderImg) {
        serverUnlocked = true;
        serverNeedsPasscode = false;
        setUnlockBoxVisible(false);
        updateStatusBadge();
        var metaObj = {
          fidelityMode: data.fidelityMode || renderFidelityMode,
          mood: data.mood || moodName,
          moodLabel: moodLabel,
          modelUsed: data.modelUsed || 'gemini-image',
          prompt: stylePrompt,
          createdAt: new Date().toISOString(),
          structuralLock: lockObj.manifestText,
          referenceItems: refItems
        };
        showRenderModal(snapshot, renderImg, '', metaObj);
        if (TV.RenderHistory && TV.RenderHistory.saveRender) {
          TV.RenderHistory.saveRender(Object.assign({ beforeUrl: snapshot, afterUrl: renderImg }, metaObj));
        }
      } else if (res._status === 401 || (data && data.unauthorized)) {
        serverUnlocked = false;
        serverNeedsPasscode = true;
        setUnlockBoxVisible(true, (data && data.message) || 'Sign in to unlock shared Gemini Concept Renders.');
        updateStatusBadge();
        showRenderModal(snapshot, '', (data && data.message) || 'Sign in to unlock shared Gemini Concept Renders.', { fidelityMode: renderFidelityMode, moodLabel: moodLabel, structuralLock: lockObj.manifestText, referenceItems: refItems });
      } else if (data && data.noKey) {
        showRenderModal(snapshot, '', 'Concept Render requires a Gemini API key. Click "Open AI Settings" to add your personal Gemini key or sign in on the cloud app.', { fidelityMode: renderFidelityMode, moodLabel: moodLabel, structuralLock: lockObj.manifestText, referenceItems: refItems });
      } else {
        showRenderModal(snapshot, '', (data && data.error) || 'Concept Render is unavailable right now.', { fidelityMode: renderFidelityMode, moodLabel: moodLabel, structuralLock: lockObj.manifestText, referenceItems: refItems });
      }
    }).catch(function() {
      showRenderModal(snapshot, '', 'Concept Render requires cloud sign-in or a Gemini API key in Settings. Your clean offscreen 3D frame is shown above.', { fidelityMode: renderFidelityMode, moodLabel: moodLabel, structuralLock: lockObj.manifestText, referenceItems: refItems });
    }).finally(function() {
      setBusy(false);
    });
    }
  }

  // ---- Settings Modal ----
  function openSettingsModal() {
    var modal = document.getElementById('ai-settings-modal');
    if (!modal) return;
    modal.innerHTML =
      '<div class="modal-card">' +
        '<div class="modal-head">' +
          '<h3>AI Studio Settings</h3>' +
          '<button class="icon-btn" id="set-close">✕</button>' +
        '</div>' +
        '<div style="font-size:11.5px;color:var(--muted);line-height:1.4;margin-bottom:10px;">' +
          'Timms Vision works out of the box in <strong>Local Smart Mode</strong>. Enter the shared <strong>Access Passcode</strong> (or use an invite link) to unlock cloud Gemini AI, or enter your own personal Gemini API key below. Stored only in your browser\'s localStorage.' +
        '</div>' +
        '<div class="door-cfg-row"><label>Access Passcode (Shared AI)</label>' +
          '<input type="password" class="text-input" id="set-passcode" value="' + escHtml(settings.passcode) + '" placeholder="Enter access passcode..." />' +
        '</div>' +
        '<div id="set-invite-wrap" style="margin:6px 0 8px;display:' + (settings.passcode ? 'block' : 'none') + ';">' +
          '<button class="mini-btn" id="set-copy-invite" style="width:100%;">🔗 Copy Invite Link (?code=...)</button>' +
        '</div>' +
        '<div class="door-cfg-row"><label>Personal Gemini API Key (Optional Override)</label>' +
          '<input type="password" class="text-input" id="set-key" value="' + escHtml(settings.apiKey) + '" placeholder="AIza..." />' +
        '</div>' +
        '<div class="door-cfg-row"><label>Design / Layout Model</label>' +
          '<input type="text" class="text-input" id="set-model" value="' + escHtml(settings.model) + '" />' +
        '</div>' +
        '<div class="door-cfg-row"><label>Concept Render Image Model</label>' +
          '<input type="text" class="text-input" id="set-render-model" value="' + escHtml(settings.renderModel) + '" />' +
        '</div>' +
        '<div class="mini-row" style="margin-top:12px;">' +
          '<button class="mini-btn primary" id="set-save">Save Settings</button>' +
          '<button class="mini-btn danger" id="set-clear">Clear Key &amp; Code</button>' +
        '</div>' +
      '</div>';
    modal.classList.add('show');
    document.getElementById('set-close').onclick = function() { modal.classList.remove('show'); };
    var pcInp = document.getElementById('set-passcode');
    var invWrap = document.getElementById('set-invite-wrap');
    pcInp.oninput = function() {
      invWrap.style.display = this.value.trim() ? 'block' : 'none';
    };
    document.getElementById('set-copy-invite').onclick = function() {
      var code = pcInp.value.trim();
      if (!code) return;
      var inviteUrl = window.location.origin + window.location.pathname + '?code=' + encodeURIComponent(code);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(inviteUrl).then(function() {
          if (TV.showToast) TV.showToast('Invite link copied!');
        }).catch(function() {
          window.prompt('Copy invite link:', inviteUrl);
        });
      } else {
        window.prompt('Copy invite link:', inviteUrl);
      }
    };
    document.getElementById('set-save').onclick = function() {
      settings.passcode = pcInp.value.trim();
      settings.apiKey = document.getElementById('set-key').value.trim();
      settings.model = document.getElementById('set-model').value.trim() || DEFAULT_MODEL;
      settings.renderModel = document.getElementById('set-render-model').value.trim() || DEFAULT_RENDER_MODEL;
      saveSettings();
      modal.classList.remove('show');
      if (settings.apiKey) {
        serverUnlocked = true;
        serverNeedsPasscode = false;
        setUnlockBoxVisible(false);
        updateStatusBadge();
        if (TV.showToast) TV.showToast('Gemini API key saved locally');
      } else {
        verifyServerPasscode(!!settings.passcode);
        if (!settings.passcode && TV.showToast) TV.showToast('Using Local Smart Mode');
      }
    };
    document.getElementById('set-clear').onclick = function() {
      settings.apiKey = '';
      settings.passcode = '';
      settings.inviteToken = '';
      serverUnlocked = false;
      saveSettings();
      document.getElementById('set-key').value = '';
      pcInp.value = '';
      invWrap.style.display = 'none';
      verifyServerPasscode(false);
      if (TV.showToast) TV.showToast('Cleared personal key & access code');
    };
  }

  // ---- Mount AI Studio Tab (#tab-ai) ----
  function mountAITab() {
    var root = document.getElementById('tab-ai');
    if (!root) return;

    root.innerHTML =
      '<div class="ai-status">' +
        '<span class="ai-badge" id="ai-status-badge"></span>' +
        '<button class="mini-btn" id="ai-settings-btn" style="flex:0 0 auto;padding:3px 8px;">⚙ Settings</button>' +
      '</div>' +

      '<div id="ai-unlock-box" class="ai-card" style="display:none;margin-top:0;margin-bottom:8px;border-color:#f59e0b;">' +
        '<h4 style="color:#fde68a;">Sign In for Cloud Gemini AI</h4>' +
        '<div id="ai-unlock-note" style="font-size:10px;color:var(--muted);margin-bottom:6px;">Sign in to your Timms Vision account to unlock cloud Gemini AI &amp; photorealistic Concept Renders.</div>' +
        '<div class="mini-row">' +
          '<button class="mini-btn primary" id="ai-unlock-btn">Sign In / Create Account</button>' +
        '</div>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">Unified AI Composer</div>' +
        '<textarea class="ai-textarea" id="ai-prompt" placeholder="Type room instructions, paste a product link, or drop room photos (JPG/PNG/HEIC/WebP) or a PDF..."></textarea>' +
        '<div class="ai-dropzone" id="ai-dropzone">Drop or click to attach any photos (JPG, PNG, HEIC, WebP) or PDF</div>' +
        '<input type="file" id="ai-file-input" accept="image/*,.heic,.heif,.webp,.jpg,.jpeg,.png,.gif,.bmp,.avif,.pdf,application/pdf" multiple style="display:none;" />' +
        '<div class="ai-thumbs" id="ai-thumbs"></div>' +
        '<div class="mini-row" style="margin-top:8px;">' +
          '<button class="mini-btn primary" id="ai-apply-btn">Apply to 3D Room</button>' +
          '<button class="mini-btn" id="ai-render-btn">✨ Concept Render</button>' +
        '</div>' +
        '<div style="margin-top:6px;padding:6px;border-radius:7px;background:rgba(15,23,42,0.5);border:1px solid var(--panel-border);">' +
          '<div style="font-size:9.5px;color:var(--muted);margin-bottom:3px;text-transform:uppercase;letter-spacing:0.04em;">Render Fidelity Mode</div>' +
          '<div class="seg-row" style="margin:0 0 4px;">' +
            '<button id="ai-fid-strict" class="active">🔒 Strict Geometry Lock</button>' +
            '<button id="ai-fid-styled">✨ Styled Polish</button>' +
          '</div>' +
          '<label class="toggle-row" style="font-size:10.5px;padding:2px 0 0;"><input type="checkbox" id="ai-finished-walls" checked />Show finished walls in render</label>' +
        '</div>' +
        '<div class="mini-row" style="margin-top:6px;">' +
          '<button class="mini-btn" id="ai-genroom-btn" style="border-color:var(--accent);color:var(--accent);">🏠 Generate New 3D Room from Photos / PDF</button>' +
        '</div>' +
      '</div>' +

      '<div id="ai-import-host"></div>' +
      '<div id="ai-render-history-host"></div>' +

      '<div class="section" style="margin-top:8px;">' +
        '<div class="section-title">Quick Starters</div>' +
        '<div class="ai-chips">' +
          '<button class="ai-chip" data-prompt="Add a kids play kitchen against the house wall to the left of the French doors, put an art easel by the smaller wall, and center a 6x9 cream rug">Kids Playroom</button>' +
          '<button class="ai-chip" data-prompt="Add a 36 inch base cabinet on the main wall, a reading teepee in the back left corner, and a 5x7 sage rug">Cabinet + Nook</button>' +
          '<button class="ai-chip" data-prompt="Add a sofa against the main wall, a coffee table in the center, and a fiddle leaf fig by the door wall right window">Sunroom Lounge</button>' +
          '<button class="ai-chip" data-prompt="Swap the sofa for two swivel chairs">Swap → 2 Swivels</button>' +
        '</div>' +
      '</div>' +

      '<div class="section">' +
        '<div class="section-title">Activity Log</div>' +
        '<div class="ai-log" id="ai-log">' +
          '<div class="ai-log-entry">Ready! Works immediately in Local Smart Mode — or add a Gemini API key in Settings for custom 3D blueprints &amp; photorealistic renders.</div>' +
        '</div>' +
      '</div>';

    updateStatusBadge();

    document.getElementById('ai-settings-btn').addEventListener('click', openSettingsModal);
    document.getElementById('ai-unlock-btn').addEventListener('click', function() {
      if (TV.Auth && TV.Auth.showAuthScreen) TV.Auth.showAuthScreen({ mode: 'login' });
      else verifyServerPasscode(true);
    });
    if (!settings.apiKey) {
      verifyServerPasscode(false);
    }
    document.getElementById('ai-apply-btn').addEventListener('click', handleApply);
    document.getElementById('ai-render-btn').addEventListener('click', handleConceptRender);
    document.getElementById('ai-genroom-btn').addEventListener('click', handleGenerateRoomClick);
    var fidStrict = document.getElementById('ai-fid-strict');
    var fidStyled = document.getElementById('ai-fid-styled');
    if (fidStrict && fidStyled) {
      fidStrict.onclick = function() {
        renderFidelityMode = 'strict';
        fidStrict.classList.add('active');
        fidStyled.classList.remove('active');
      };
      fidStyled.onclick = function() {
        renderFidelityMode = 'styled';
        fidStyled.classList.add('active');
        fidStrict.classList.remove('active');
      };
    }

    // Quick starters
    root.querySelectorAll('.ai-chip').forEach(function(chip) {
      chip.addEventListener('click', function() {
        document.getElementById('ai-prompt').value = this.getAttribute('data-prompt');
      });
    });

    // Dropzone / file upload / clipboard paste
    var dz = document.getElementById('ai-dropzone');
    var fi = document.getElementById('ai-file-input');
    dz.addEventListener('click', function() { fi.click(); });
    fi.addEventListener('change', function() { ingestFiles(this.files); this.value = ''; });
    dz.addEventListener('dragover', function(e) { e.preventDefault(); dz.classList.add('over'); });
    dz.addEventListener('dragleave', function() { dz.classList.remove('over'); });
    dz.addEventListener('drop', function(e) {
      e.preventDefault();
      dz.classList.remove('over');
      if (e.dataTransfer && e.dataTransfer.files) ingestFiles(e.dataTransfer.files);
    });
    document.getElementById('ai-prompt').addEventListener('paste', function(e) {
      var items = (e.clipboardData && e.clipboardData.items) || [];
      var files = [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].kind === 'file' && items[i].type.indexOf('image/') === 0) {
          files.push(items[i].getAsFile());
        }
      }
      if (files.length) ingestFiles(files);
    });

    // Close modals on backdrop click
    ['ai-settings-modal', 'render-modal'].forEach(function(mid) {
      var m = document.getElementById(mid);
      if (m) {
        m.addEventListener('click', function(e) {
          if (e.target === m) m.classList.remove('show');
        });
      }
    });
  }

  mountAITab();
  if (TV.RenderHistory && TV.RenderHistory.refresh) TV.RenderHistory.refresh();

  if (TV.Auth && TV.Auth.onAuthChange) {
    TV.Auth.onAuthChange(function() { verifyServerPasscode(false); });
  }

  TV.AIStudio = {
    openSettings: openSettingsModal,
    refreshAuth: function() { return verifyServerPasscode(false); },
    generateRoomFromFiles: generateRoomFromFiles,
    readAttachmentFile: readAttachmentFile,
    showRenderModal: showRenderModal,
    applyActions: applyActions,
    applyPrompt: function(txt) {
      var el = document.getElementById('ai-prompt');
      if (el) el.value = txt;
      handleApply();
    },
    ingestFiles: ingestFiles
  };
})();
