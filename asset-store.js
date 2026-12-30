(function() {
  'use strict';

  // =========================================================================
  // KV Image Asset Store (/api/assets) — keeps profile JSON & Undo snapshots tiny
  // - New photo swatches & v35 reference photos upload once (content-addressed)
  //   and are stored in project JSON as lightweight "/api/assets/<id>" refs.
  // - Legacy inline "data:image/..." strings still render untouched and are
  //   migrated automatically on the next cloud save (zero data loss).
  // - Local static preview (no Worker) gracefully keeps inline data URLs.
  // =========================================================================

  var TV = window.TimmsVision;
  if (!TV) return;

  var REF_RE = /^\/api\/(?:assets\/|share\/[^/]+\/assets\/)[a-f0-9]{16,64}$/i;
  var MIN_INLINE_LEN = 1200;     // Ignore tiny inline glyphs/placeholders
  var MAX_UPLOAD_CHARS = 2000000; // Matches Worker size cap (~1.5 MB binary)

  var refByHash = {};   // inline hash -> ref
  var dataByRef = {};   // ref -> inline data URL (avoid re-fetching for AI renders)
  var pending = {};     // inline hash -> Promise<ref|dataUrl>
  var remoteAvailable = true;

  function isInline(s) { return typeof s === 'string' && s.indexOf('data:image/') === 0; }
  function isRef(s) { return typeof s === 'string' && REF_RE.test(s); }
  function isImageSrc(s) { return isInline(s) || isRef(s); }

  function hashStr(s) {
    var h1 = 0x811c9dc5, h2 = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 16777619);
      h2 = (h2 * 31 + c) | 0;
    }
    return (h1 >>> 0).toString(36) + '_' + (h2 >>> 0).toString(36) + '_' + s.length;
  }

  function activeOwnerId() {
    var prof = (TV.Projects && TV.Projects.getActiveProfile) ? TV.Projects.getActiveProfile() : null;
    return prof && prof.id ? String(prof.id) : '';
  }

  function upload(dataUrl) {
    if (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly()) return Promise.resolve(dataUrl);
    if (!isInline(dataUrl) || dataUrl.length < MIN_INLINE_LEN) return Promise.resolve(dataUrl);
    if (!remoteAvailable || dataUrl.length > MAX_UPLOAD_CHARS) return Promise.resolve(dataUrl);
    var k = hashStr(dataUrl);
    if (refByHash[k]) return Promise.resolve(refByHash[k]);
    if (pending[k]) return pending[k];
    pending[k] = fetch('/api/assets', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl: dataUrl, ownerId: activeOwnerId() })
    }).then(function(r) {
      if (r.status === 404 || r.status === 405 || r.status === 501) { remoteAvailable = false; return null; }
      if (!r.ok) return null; // 401 (signed out) / 413 / 415 -> keep inline, retry later
      return r.json().catch(function() { return null; });
    }).then(function(d) {
      delete pending[k];
      if (d && d.ok && d.url && isRef(d.url)) {
        refByHash[k] = d.url;
        dataByRef[d.url] = dataUrl;
        return d.url;
      }
      return dataUrl;
    }).catch(function() {
      delete pending[k];
      return dataUrl;
    });
    return pending[k];
  }

  // Resolve a ref back to an inline data URL (needed when sending reference photos to Gemini)
  function toDataUrl(src) {
    if (!src) return Promise.resolve('');
    if (isInline(src)) return Promise.resolve(src);
    if (!isRef(src)) return Promise.resolve('');
    if (dataByRef[src]) return Promise.resolve(dataByRef[src]);
    return fetch(src, { credentials: 'same-origin' }).then(function(r) {
      if (!r.ok) throw new Error('asset ' + r.status);
      return r.blob();
    }).then(function(blob) {
      return new Promise(function(resolve, reject) {
        var fr = new FileReader();
        fr.onload = function() { dataByRef[src] = String(fr.result); resolve(dataByRef[src]); };
        fr.onerror = function() { reject(new Error('read failed')); };
        fr.readAsDataURL(blob);
      });
    }).catch(function() { return ''; });
  }

  function resolveRefItems(items) {
    var list = Array.isArray(items) ? items : [];
    return Promise.all(list.map(function(ri) {
      return toDataUrl(ri && ri.photoDataUrl).then(function(du) {
        return du ? Object.assign({}, ri, { photoDataUrl: du }) : null;
      });
    })).then(function(out) { return out.filter(Boolean); });
  }

  // Walk any JSON object and replace large inline data:image strings with KV asset refs (in place)
  function migrateDeep(root) {
    if (TV.Share && TV.Share.isReadOnly && TV.Share.isReadOnly()) return Promise.resolve(0);
    if (!root || typeof root !== 'object' || !remoteAvailable) return Promise.resolve(0);
    var hits = [];
    // Profile JSON is acyclic (it round-trips through JSON.stringify), so a depth guard is enough
    (function walk(node, depth) {
      if (!node || typeof node !== 'object' || depth > 14) return;
      var keys = Array.isArray(node) ? node.map(function(_, i) { return i; }) : Object.keys(node);
      keys.forEach(function(key) {
        var v = node[key];
        if (isInline(v) && v.length >= MIN_INLINE_LEN) hits.push({ parent: node, key: key, value: v });
        else if (v && typeof v === 'object') walk(v, depth + 1);
      });
    })(root, 0);
    if (!hits.length) return Promise.resolve(0);
    var changed = 0;
    // Sequential uploads keep mobile networks & Worker CPU calm (deduped by content hash)
    return hits.reduce(function(chain, h) {
      return chain.then(function() {
        return upload(h.value).then(function(res) {
          if (isRef(res) && h.parent[h.key] === h.value) {
            h.parent[h.key] = res;
            changed++;
          }
        });
      });
    }, Promise.resolve()).then(function() { return changed; });
  }

  // Wrap the shared image compressor so every swatch upload becomes a lightweight KV ref automatically
  if (typeof TV.compressImageFile === 'function' && !TV.compressImageFile._assetWrapped) {
    var origCompress = TV.compressImageFile;
    var wrapped = function(file, maxDim, quality) {
      return origCompress(file, maxDim, quality).then(upload);
    };
    wrapped._assetWrapped = true;
    TV.compressImageFile = wrapped;
  }

  TV.Assets = {
    isInline: isInline,
    isRef: isRef,
    isImageSrc: isImageSrc,
    upload: upload,
    toDataUrl: toDataUrl,
    resolveRefItems: resolveRefItems,
    migrateDeep: migrateDeep,
    isRemoteAvailable: function() { return remoteAvailable; }
  };
})();
