// Timms Vision — Cloudflare Worker (Static Assets + KV Profiles + Direct Google Gemini AI)
// Zero external dependencies; uses Web Crypto API, Cloudflare KV, and native fetch.

const INDEX_KEY = 'profiles/index.json';
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, x-app-passcode, x-invite-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store'
};

function respond(status, body) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function slugifyId(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

const enc = new TextEncoder();

function toHex(buf) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Bytes(str) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(str))));
}

async function timingSafeEqualStr(expected, provided) {
  if (!expected || !provided) return false;
  const a = await sha256Bytes(expected);
  const b = await sha256Bytes(provided);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hmacHex32(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(String(message)));
  return toHex(sig).slice(0, 32);
}

async function mintMemberToken(secret, profileId) {
  const pid = slugifyId(profileId);
  if (!secret || !pid) return '';
  const sig = await hmacHex32(secret, 'timms-vision-member-v1:' + pid);
  return pid + '.' + sig;
}

async function verifyMemberToken(secret, token) {
  if (!secret || !token) return null;
  const raw = String(token).trim();
  const dot = raw.lastIndexOf('.');
  if (dot <= 0) return null;
  const pid = slugifyId(raw.slice(0, dot));
  const sig = raw.slice(dot + 1);
  if (!pid || !sig || sig.length !== 32) return null;
  const expected = await hmacHex32(secret, 'timms-vision-member-v1:' + pid);
  if (!(await timingSafeEqualStr(expected, sig))) return null;
  return pid;
}

async function mintJoinToken(secret) {
  if (!secret) return '';
  const sig = await hmacHex32(secret, 'timms-vision-join-v1');
  return 'join.' + sig;
}

async function verifyJoinToken(secret, token) {
  if (!secret || !token) return false;
  const expected = await mintJoinToken(secret);
  return timingSafeEqualStr(expected, String(token).trim());
}

async function verifyAccess(req, body, env) {
  const serverPasscode = String(env.APP_PASSCODE || '').trim();
  if (!serverPasscode) {
    return { ok: false, role: 'none', profileId: null, needsServerConfig: true };
  }
  const providedCode = String(req.headers.get('x-app-passcode') || (body && body.passcode) || '').trim();
  if (providedCode && (await timingSafeEqualStr(serverPasscode, providedCode))) {
    return { ok: true, role: 'admin', profileId: null, needsServerConfig: false };
  }
  const providedToken = String(req.headers.get('x-invite-token') || (body && body.inviteToken) || '').trim();
  if (providedToken) {
    const pid = await verifyMemberToken(serverPasscode, providedToken);
    if (pid) {
      return { ok: true, role: 'member', profileId: pid, needsServerConfig: false };
    }
  }
  return { ok: false, role: 'none', profileId: null, needsServerConfig: false };
}

function defaultPorchProject() {
  const now = new Date().toISOString();
  return {
    id: 'porch-default',
    name: 'My Porch (Default)',
    type: 'porch',
    roomDims: { w: 161.5, d: 141.75, h: 92 },
    stage: 'framing',
    colors: {
      siding: '#d5dce3',
      exttrim: '#f8fafc',
      bead: '#f4f1ea',
      inttrim: '#ffffff',
      floorMode: 'stain',
      floorStain: '#9a683a',
      stainOpacity: 55,
      floorPaint: '#64748b'
    },
    doorSwings: { french: 'inswing', masonite: 'inswing' },
    items: [],
    electrical: { devices: [], runs: [], showOverlay: true },
    createdAt: now,
    updatedAt: now
  };
}

function defaultProfileIndex() {
  return [
    { id: 'montgomery', name: 'Montgomery', color: '#38bdf8' },
    { id: 'wife', name: 'Wife', color: '#f472b6' }
  ];
}

function makeInitialProfile(meta) {
  const proj = defaultPorchProject();
  const cleanZip = String(meta.zipCode || '').replace(/\D/g, '').slice(0, 5);
  return {
    id: meta.id,
    name: meta.name,
    color: meta.color || '#38bdf8',
    zipCode: cleanZip,
    jurisdiction: String(meta.jurisdiction || '').trim().slice(0, 80),
    activeProjectId: proj.id,
    projects: [proj],
    customItems: [],
    updatedAt: new Date().toISOString()
  };
}

// ---- /api/projects (Cloudflare KV) ----
async function handleProjects(req, env) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  let body;
  try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }

  const kv = env.TIMMS_VISION_KV;
  if (!kv) return respond(200, { ok: false, unavailable: true, error: 'Cloudflare KV unavailable.' });

  const action = String(body.action || 'list_profiles');
  const secret = String(env.APP_PASSCODE || '').trim();

  if (action === 'join_profile') {
    const jTok = String(body.joinToken || '').trim();
    if (!secret || !(await verifyJoinToken(secret, jTok))) {
      return respond(401, { ok: false, unauthorized: true, error: 'Invalid or expired invite link.' });
    }
    const rawName = String(body.name || '').trim().slice(0, 40);
    if (!rawName) return respond(400, { ok: false, error: 'Please enter your name.' });
    try {
      let index = await kv.get(INDEX_KEY, 'json');
      if (!Array.isArray(index) || index.length === 0) index = defaultProfileIndex();
      let baseId = slugifyId(rawName) || 'guest';
      if (baseId === 'montgomery') baseId = 'guest-montgomery';
      let pid = baseId;
      while (index.some((p) => p.id === pid) || pid === 'montgomery') {
        pid = baseId.slice(0, 32) + '-' + Math.floor(100 + Math.random() * 900);
      }
      const cleanColor = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? body.color : '#34d399';
      const cleanZip = String(body.zipCode || '').replace(/\D/g, '').slice(0, 5);
      const meta = { id: pid, name: rawName, color: cleanColor };
      const prof = makeInitialProfile({ id: pid, name: rawName, color: cleanColor, zipCode: cleanZip });
      index.push(meta);
      await kv.put('profiles/' + pid + '.json', JSON.stringify(prof));
      await kv.put(INDEX_KEY, JSON.stringify(index));
      const inviteToken = await mintMemberToken(secret, pid);
      return respond(200, {
        ok: true,
        role: 'member',
        memberProfileId: pid,
        inviteToken,
        profile: prof,
        profiles: [meta]
      });
    } catch (err) {
      return respond(500, { ok: false, error: err && err.message ? err.message : 'Could not create profile' });
    }
  }

  const auth = await verifyAccess(req, body, env);
  if (!auth.ok) {
    return respond(401, {
      ok: false,
      unauthorized: true,
      role: 'none',
      message: 'Valid access passcode or invite link required for cloud profiles.'
    });
  }

  const isAdmin = auth.role === 'admin';

  try {
    let index = await kv.get(INDEX_KEY, 'json');
    if (!Array.isArray(index) || index.length === 0) {
      index = defaultProfileIndex();
      await kv.put(INDEX_KEY, JSON.stringify(index));
    }

    if (!isAdmin) {
      const memberMeta = index.find((p) => p.id === auth.profileId);
      if (!memberMeta) {
        return respond(401, {
          ok: false,
          unauthorized: true,
          revoked: true,
          message: 'This invite link is no longer active.'
        });
      }
    }

    if (action === 'list_profiles') {
      const visible = isAdmin ? index : index.filter((p) => p.id === auth.profileId);
      return respond(200, { ok: true, role: auth.role, memberProfileId: auth.profileId, profiles: visible });
    }

    if (action === 'mint_join') {
      if (!isAdmin) return respond(403, { ok: false, error: 'Admin access required to generate signup links.' });
      return respond(200, { ok: true, joinToken: await mintJoinToken(secret) });
    }

    if (action === 'mint_invite') {
      if (!isAdmin) return respond(403, { ok: false, error: 'Admin access required to create invite links.' });
      const pid = slugifyId(body.profileId || '');
      if (!pid || pid === 'montgomery') {
        return respond(400, { ok: false, error: 'Choose a non-admin member profile to invite.' });
      }
      if (!index.some((p) => p.id === pid)) {
        const cleanName = String(body.name || pid).trim().slice(0, 40) || pid;
        const cleanColor = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? body.color : '#34d399';
        const meta = { id: pid, name: cleanName, color: cleanColor };
        index.push(meta);
        await kv.put(INDEX_KEY, JSON.stringify(index));
        await kv.put('profiles/' + pid + '.json', JSON.stringify(makeInitialProfile(meta)));
      }
      const token = await mintMemberToken(secret, pid);
      return respond(200, { ok: true, profileId: pid, inviteToken: token, profiles: index });
    }

    if (action === 'get_profile') {
      const requestedId = slugifyId(body.profileId || (isAdmin ? 'montgomery' : auth.profileId));
      if (!isAdmin && requestedId !== auth.profileId) {
        return respond(403, { ok: false, forbidden: true, error: 'You can only access your own profile.' });
      }
      const pid = isAdmin ? (requestedId || 'montgomery') : auth.profileId;
      const key = 'profiles/' + pid + '.json';
      let prof = await kv.get(key, 'json');
      if (!prof || typeof prof !== 'object') {
        const meta = index.find((p) => p.id === pid) || {
          id: pid,
          name: String(body.name || pid).replace(/\b\w/g, (c) => c.toUpperCase()),
          color: String(body.color || '#38bdf8')
        };
        prof = makeInitialProfile(meta);
        await kv.put(key, JSON.stringify(prof));
        if (!index.some((p) => p.id === pid)) {
          index.push({ id: meta.id, name: meta.name, color: meta.color });
          await kv.put(INDEX_KEY, JSON.stringify(index));
        }
      }
      const visible = isAdmin ? index : index.filter((p) => p.id === auth.profileId);
      return respond(200, { ok: true, role: auth.role, memberProfileId: auth.profileId, profiles: visible, profile: prof });
    }

    if (action === 'save_profile') {
      const incoming = body.profile;
      if (!incoming || typeof incoming !== 'object') {
        return respond(400, { ok: false, error: 'Missing profile payload' });
      }
      const requestedId = slugifyId(incoming.id || body.profileId || incoming.name);
      if (!isAdmin && requestedId !== auth.profileId) {
        return respond(403, { ok: false, forbidden: true, error: 'You can only save your own profile.' });
      }
      const pid = isAdmin ? (requestedId || 'montgomery') : auth.profileId;
      const cleanName = String(incoming.name || pid).trim().slice(0, 40) || pid;
      const cleanColor = /^#[0-9a-fA-F]{6}$/.test(String(incoming.color || '')) ? incoming.color : '#38bdf8';
      const cleanZip = String(incoming.zipCode || '').replace(/\D/g, '').slice(0, 5);
      const cleanJuris = String(incoming.jurisdiction || '').trim().slice(0, 80);
      const projects = Array.isArray(incoming.projects) && incoming.projects.length
        ? incoming.projects.slice(0, 30)
        : [defaultPorchProject()];
      const cleanProfile = {
        id: pid,
        name: cleanName,
        color: cleanColor,
        zipCode: cleanZip,
        jurisdiction: cleanJuris,
        activeProjectId: String(incoming.activeProjectId || projects[0].id),
        projects,
        customItems: Array.isArray(incoming.customItems) ? incoming.customItems.slice(0, 40) : [],
        updatedAt: new Date().toISOString()
      };
      await kv.put('profiles/' + pid + '.json', JSON.stringify(cleanProfile));
      const existingIdx = index.findIndex((p) => p.id === pid);
      if (existingIdx >= 0) {
        index[existingIdx] = { id: pid, name: cleanName, color: cleanColor };
      } else if (isAdmin) {
        index.push({ id: pid, name: cleanName, color: cleanColor });
      }
      await kv.put(INDEX_KEY, JSON.stringify(index));
      const visible = isAdmin ? index : index.filter((p) => p.id === auth.profileId);
      return respond(200, { ok: true, role: auth.role, memberProfileId: auth.profileId, profiles: visible, profile: cleanProfile });
    }

    if (action === 'delete_profile') {
      if (!isAdmin) return respond(403, { ok: false, forbidden: true, error: 'Admin access required to delete profiles.' });
      const pid = slugifyId(body.profileId || '');
      if (!pid || pid === 'montgomery' || index.length <= 1) {
        return respond(400, { ok: false, error: 'Cannot delete the primary admin profile.' });
      }
      index = index.filter((p) => p.id !== pid);
      await kv.delete('profiles/' + pid + '.json');
      await kv.put(INDEX_KEY, JSON.stringify(index));
      return respond(200, { ok: true, role: auth.role, profiles: index });
    }

    return respond(400, { ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return respond(500, { ok: false, error: err && err.message ? err.message : 'Cloud storage error' });
  }
}

// ---- Direct Google Gemini REST helper ----
async function callGeminiDirect(apiKey, model, payload) {
  const cleanModel = String(model || 'gemini-3.5-flash-lite').replace(/[^a-zA-Z0-9._-]/g, '');
  const url = `${GEMINI_BASE}/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  if (!r.ok) {
    const errMsg = (json && json.error && json.error.message) ? json.error.message : text.slice(0, 400);
    throw new Error(errMsg || ('HTTP ' + r.status));
  }
  return json;
}

function parseDataUrlParts(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

function buildDesignSystemPrompt(roomContext, catalogSummary) {
  return [
    'You are Timms Vision AI, an expert interior sunroom/playroom space planner and procedural 3D furniture designer.',
    'Respond ONLY with a valid JSON object matching this schema:',
    '{',
    '  "summary": "Short friendly explanation of what you changed",',
    '  "actions": [',
    '    {',
    '      "type": "add" | "move" | "remove" | "clear" | "custom",',
    '      "catalogId": "exact catalog id if type=add",',
    '      "target": "existing item id or partial name for move/remove",',
    '      "name": "display name for custom/add",',
    '      "x": number_in_inches, "z": number_in_inches, "rotY": degrees_0_to_359,',
    '      "wallY": number_for_wall_mount_only,',
    '      "w": number_inches, "d": number_inches, "h": number_inches,',
    '      "mount": "floor" | "wall" | "ceiling", "isRug": boolean,',
    '      "colors": { "primary": "#hex", "accent": "#hex", "wood": "#hex", "pattern": "geometric|border|striped|jute|solid" },',
    '      "blueprint": { "parts": [ { "shape": "box|cylinder|sphere|cone|plane", "w": num, "h": num, "d": num, "r": num, "x": num, "y": num, "z": num, "rx": deg, "ry": deg, "rz": deg, "color": "#hex", "material": "wood|fabric|matte|metal|glass|gloss", "photoFace": boolean } ] }',
    '    }',
    '  ]',
    '}',
    '',
    'ROOM COORDINATES (inches, origin at center of clear interior):',
    JSON.stringify(roomContext || {}),
    '- Facing House Wall (-Z): Door Wall is RIGHT (+X), Smaller Wall is LEFT (-X), Main Wall is FRONT (+Z).',
    '- House Wall (-Z) solid left of French doors: x from -80.75 to -32.375; French doors: -32.375 to +33.125; solid right: +33.125 to +80.75.',
    '- Door Wall (+X): solid 24-3/4" jut-out z from -70.875 to -46.125; left window bay z from -42.625 to -8.25 (sill 32.25"); Masonite door z from -4.75 to +29.25 (swings into porch!); right window bay z from +35.125 to +70.875 (sill 32.25").',
    '- Front of every item is +Z at rotY=0. So against House Wall (-Z) use rotY=0; against Main Wall (+Z) use rotY=180; against Smaller Wall (-X) use rotY=90; against Door Wall (+X) use rotY=-90.',
    '- Keep doors unobstructed unless user explicitly asks otherwise.',
    '- For linked/photographed items that do not closely match a catalogId, use type="custom" with a recognizable multi-part blueprint (8-28 parts).',
    '',
    'BUILT-IN CATALOG:',
    JSON.stringify(catalogSummary || [])
  ].join('\n');
}

// ---- /api/ai-studio ----
async function handleAIStudio(req, env) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  let body;
  try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }

  const serverKey = String(env.USER_GEMINI_API_KEY || '').trim();
  const hasServerAI = Boolean(serverKey);
  const userKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const auth = await verifyAccess(req, body, env);

  if (body.mode === 'verify') {
    if (!hasServerAI) return respond(200, { ok: true, serverConfigured: false, unlocked: false, role: auth.role });
    if (auth.needsServerConfig) {
      return respond(200, { ok: false, serverConfigured: true, unlocked: false, needsServerConfig: true, message: 'Server APP_PASSCODE not configured.' });
    }
    if (auth.ok) {
      return respond(200, { ok: true, serverConfigured: true, unlocked: true, role: auth.role, memberProfileId: auth.profileId, provider: 'google-gemini-direct' });
    }
    return respond(401, { ok: false, serverConfigured: true, unlocked: false, unauthorized: true, role: 'none', message: 'Invalid or missing access passcode / invite link.' });
  }

  if (hasServerAI && !userKey) {
    if (auth.needsServerConfig) return respond(200, { ok: false, unauthorized: true, needsServerConfig: true, message: 'Server APP_PASSCODE not set.' });
    if (!auth.ok) return respond(401, { ok: false, unauthorized: true, message: 'Enter an access passcode or open your personal invite link to unlock Gemini AI.' });
  }

  const activeKey = userKey || serverKey;
  if (!activeKey) return respond(200, { ok: false, noKey: true, message: 'No Gemini API key configured on server.' });

  const mode = body.mode === 'render' ? 'render' : 'design';
  const images = Array.isArray(body.images) ? body.images.slice(0, 4) : [];

  try {
    if (mode === 'render') {
      const renderModel = String(body.renderModel || 'gemini-2.5-flash-image');
      const parts = [
        {
          text:
            'Transform this 3D sunroom architectural layout screenshot into a realistic, sunlit interior photograph while keeping the exact room geometry, windows, French doors, ceiling framing, and furniture positions. ' +
            (body.prompt ? 'Style/details requested by user: ' + String(body.prompt) : 'Warm natural daylight, realistic wood grain, soft fabrics, cozy lived-in family sunroom look.')
        }
      ];
      if (body.viewportImage) {
        const vp = parseDataUrlParts(body.viewportImage);
        if (vp) parts.push({ inlineData: vp });
      }
      for (const img of images) {
        const parsed = parseDataUrlParts(img);
        if (parsed) parts.push({ inlineData: parsed });
      }

      const data = await callGeminiDirect(activeKey, renderModel, {
        contents: [{ role: 'user', parts }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
      });

      const candParts = data?.candidates?.[0]?.content?.parts || [];
      let outImg = null;
      let outText = '';
      for (const p of candParts) {
        if (p.inlineData && p.inlineData.data) {
          outImg = 'data:' + (p.inlineData.mimeType || 'image/png') + ';base64,' + p.inlineData.data;
        } else if (p.text) {
          outText += p.text + ' ';
        }
      }
      if (!outImg) return respond(502, { ok: false, error: 'Model did not return an image. ' + outText.trim() });
      return respond(200, { ok: true, image: outImg, notes: outText.trim(), provider: 'google-gemini-direct' });
    }

    const designModel = String(body.model || 'gemini-3.5-flash-lite');
    const userParts = [];
    const textLines = [];
    if (body.prompt) textLines.push('USER REQUEST: ' + String(body.prompt));
    if (body.productInfo) textLines.push('IMPORTED PRODUCT INFO: ' + JSON.stringify(body.productInfo));
    if (Array.isArray(body.currentItems)) textLines.push('CURRENTLY PLACED ITEMS: ' + JSON.stringify(body.currentItems));
    if (!textLines.length) textLines.push('Analyze the attached image(s) and create a properly scaled custom 3D model or room layout.');
    userParts.push({ text: textLines.join('\n\n') });

    for (const img of images) {
      const parsed = parseDataUrlParts(img);
      if (parsed) userParts.push({ inlineData: parsed });
    }

    const data = await callGeminiDirect(activeKey, designModel, {
      systemInstruction: { parts: [{ text: buildDesignSystemPrompt(body.roomContext, body.catalogSummary) }] },
      contents: [{ role: 'user', parts: userParts }],
      generationConfig: { temperature: 0.25, responseMimeType: 'application/json' }
    });

    const rawText = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    let parsedJson;
    try { parsedJson = JSON.parse(rawText); } catch {
      const m = rawText.match(/\{[\s\S]*\}/);
      parsedJson = m ? JSON.parse(m[0]) : { summary: 'No structured actions returned.', actions: [] };
    }
    return respond(200, {
      ok: true,
      provider: 'google-gemini-direct',
      summary: parsedJson.summary || 'Updated layout.',
      actions: Array.isArray(parsedJson.actions) ? parsedJson.actions : []
    });
  } catch (err) {
    return respond(502, { ok: false, error: err && err.message ? err.message : 'AI request failed' });
  }
}

// ---- /api/electrical-ai ----
const VALID_ELEC_TYPES = new Set([
  'gfci-20a', 'duplex-15a', 'usb-outlet', 'tv-recessed', 'floor-outlet',
  'switch-3way', 'switch-1g', 'dimmer-fan',
  'recessed-6in', 'ceiling-fan-box', 'pendant-light', 'wall-sconce', 'exterior-lantern',
  'subpanel-feed', 'junction-box'
]);
const VALID_ELEC_WALLS = new Set(['house', 'main', 'smaller', 'door', 'ceiling', 'floor']);

function buildElectricalSystemPrompt(ctx) {
  return [
    'You are a licensed-code-aware residential electrical planning assistant for Timms Vision (3D sunroom / porch & custom room planner).',
    'Given the user\'s US 5-digit ZIP code, room geometry, window sills, doors, furniture, and custom notes, return ONLY a valid JSON object matching this exact schema:',
    '{',
    '  "jurisdiction": "City, ST • Adopted NEC Edition (e.g. Columbus, OH • NEC 2023)",',
    '  "codeEdition": "NEC 2023",',
    '  "preferEMT": boolean,',
    '  "notes": ["3 to 6 concise code bullet points specific to this ZIP code, state amendments, AFCI/GFCI/WR sunroom rules, permit/inspection tip"],',
    '  "devices": [{ "type": "gfci-20a|duplex-15a|usb-outlet|tv-recessed|floor-outlet|switch-3way|switch-1g|dimmer-fan|recessed-6in|ceiling-fan-box|pendant-light|wall-sconce|exterior-lantern|subpanel-feed|junction-box", "label": "Short label", "wall": "house|main|smaller|door|ceiling|floor", "x": num, "y": num, "z": num, "circuit": "C1: 20A Outlets (12/2)|C2: 15A Lighting (14/2)|C3: Dedicated 20A Heater/AC (12/2)|C4: Exterior / Porch 20A GFCI (12/2)|Home Run Feed", "gauge": "12/2|14/2|14/3|12/3|EMT", "gfci": boolean, "wr": boolean }]',
    '}',
    'ROOM COORDINATES & OBSTACLE RULES (inches, origin at center):',
    JSON.stringify(ctx.roomBounds || {}),
    '- Room type: ' + (ctx.isCustomRoom ? 'Custom Interior Room' : 'Enclosed Porch / Sunroom (161.5" W x 141.75" D, 84" header laser line)'),
    '- House wall (-Z): French doors span x=[-32.375, +33.125] — NEVER put devices inside x=[-34, +34]! Solid wall at [-78,-36] and [+36,+78].',
    '- Main wall (+Z) & Smaller wall (-X): Window sills at ~36.25" — place outlets at y=16"-18" AFF cleanly beneath sills!',
    '- Door wall (+X): Masonite exterior door spans z=[-5, +30] (NEVER place devices inside door!); window bays sills at 32" -> outlets at y=16" AFF; exterior entry switch at y=48" AFF beside door; exterior coach light at y=66" AFF.',
    '- Ceiling: y = ceilY - 0.6. Include 1 subpanel-feed on house wall (x=-68, y=78) and 10-22 total devices.',
    'PLACED FURNITURE:',
    JSON.stringify((ctx.furniture || []).slice(0, 20))
  ].join('\n');
}

async function handleElectricalAI(req, env) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  let body;
  try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }

  const serverKey = String(env.USER_GEMINI_API_KEY || '').trim();
  const hasServerAI = Boolean(serverKey);
  const userKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const auth = await verifyAccess(req, body, env);

  if (hasServerAI && !userKey) {
    if (auth.needsServerConfig) return respond(200, { ok: false, unauthorized: true, error: 'Server APP_PASSCODE not configured.' });
    if (!auth.ok) return respond(401, { ok: false, unauthorized: true, error: 'Sign in with your passcode or personal invite link to use AI Electrical Designer.' });
  }

  const activeKey = userKey || serverKey;
  if (!activeKey) return respond(200, { ok: false, noKey: true, error: 'No Gemini API key configured.' });

  const zipCode = String(body.zipCode || '').replace(/\D/g, '').slice(0, 5);
  const userPrompt = String(body.prompt || '').trim().slice(0, 600);

  try {
    const model = String(body.model || 'gemini-3.5-flash-lite');
    const promptLines = [
      zipCode ? ('Target US ZIP Code: ' + zipCode) : 'Target Location: US General (NEC 2023 baseline)',
      'Room Use: ' + String(body.roomUse || 'sunroom'),
      userPrompt ? ('User Special Requests: ' + userPrompt) : 'Generate a complete, practical, code-compliant residential electrical plan.'
    ];

    const data = await callGeminiDirect(activeKey, model, {
      systemInstruction: { parts: [{ text: buildElectricalSystemPrompt(body) }] },
      contents: [{ role: 'user', parts: [{ text: promptLines.join('\n') }] }],
      generationConfig: { temperature: 0.25, responseMimeType: 'application/json' }
    });

    const rawText = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    let parsed;
    try { parsed = JSON.parse(rawText); } catch {
      const m = rawText.match(/\{[\s\S]*\}/);
      parsed = m ? JSON.parse(m[0]) : null;
    }
    if (!parsed || !Array.isArray(parsed.devices) || !parsed.devices.length) {
      return respond(200, { ok: false, error: 'AI returned an empty electrical layout.' });
    }
    const cleanDevices = parsed.devices.slice(0, 32).map((d) => ({
      type: VALID_ELEC_TYPES.has(d && d.type) ? d.type : 'gfci-20a',
      label: String((d && d.label) || (d && d.type) || 'Device').slice(0, 48),
      wall: VALID_ELEC_WALLS.has(d && d.wall) ? d.wall : 'house',
      x: Number(d && d.x) || 0,
      y: (d && d.y !== undefined) ? Number(d.y) : 18,
      z: Number(d && d.z) || 0,
      circuit: String((d && d.circuit) || 'C1: 20A Outlets (12/2)').slice(0, 48),
      gauge: ['12/2', '14/2', '14/3', '12/3', 'EMT'].includes(d && d.gauge) ? d.gauge : (parsed.preferEMT ? 'EMT' : '12/2'),
      gfci: Boolean(d && d.gfci),
      wr: Boolean(d && d.wr)
    }));

    return respond(200, {
      ok: true,
      provider: 'google-gemini-direct',
      plan: {
        jurisdiction: String(parsed.jurisdiction || (zipCode ? ('ZIP ' + zipCode + ' • NEC') : 'NEC 2023')).slice(0, 80),
        codeEdition: String(parsed.codeEdition || 'NEC 2023').slice(0, 50),
        preferEMT: Boolean(parsed.preferEMT),
        notes: Array.isArray(parsed.notes) ? parsed.notes.slice(0, 7).map((n) => String(n).slice(0, 260)) : [],
        devices: cleanDevices
      }
    });
  } catch (err) {
    return respond(502, { ok: false, error: err && err.message ? err.message : 'Electrical AI request failed' });
  }
}

// ---- /api/fetch-product ----
function slugTitleFromUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const segs = u.pathname.split('/').filter(Boolean);
    const best = segs
      .map((s) => s.replace(/\.html?$/i, '').replace(/-[a-z0-9]{6,}$/i, ''))
      .sort((a, b) => b.length - a.length)[0] || u.hostname;
    const words = best.replace(/[-_+]+/g, ' ').replace(/\b\d{5,}\b/g, '').trim();
    return words ? words.replace(/\b\w/g, (c) => c.toUpperCase()) : u.hostname;
  } catch { return 'Imported Product'; }
}

function extractDimensionsInches(text) {
  const s = String(text || '');
  let m = s.match(/(\d+(?:\.\d+)?)\s*(?:"|in\.?|inches)?\s*[Ww]?\s*[x×X]\s*(\d+(?:\.\d+)?)\s*(?:"|in\.?|inches)?\s*[DdLl]?\s*[x×X]\s*(\d+(?:\.\d+)?)\s*(?:"|in\.?|inches)?\s*[Hh]?/);
  if (m) return { w: parseFloat(m[1]), d: parseFloat(m[2]), h: parseFloat(m[3]) };
  const wM = s.match(/(?:width|wide)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:"|in)/i);
  const dM = s.match(/(?:depth|deep|length)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:"|in)/i);
  const hM = s.match(/(?:height|tall|high)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:"|in)/i);
  if (wM || dM || hM) return { w: wM ? parseFloat(wM[1]) : null, d: dM ? parseFloat(dM[1]) : null, h: hM ? parseFloat(hM[1]) : null };
  return null;
}

function getMeta(html, prop) {
  const r1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i');
  const r2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i');
  const m = html.match(r1) || html.match(r2);
  return m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() : '';
}

async function handleFetchProduct(req, env) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  let body;
  try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }

  const auth = await verifyAccess(req, body, env);
  if (!auth.ok && !auth.needsServerConfig) {
    return respond(401, { ok: false, unauthorized: true, error: 'Passcode or invite link required.' });
  }

  const rawUrl = String(body.url || '').trim();
  if (!/^https?:\/\//i.test(rawUrl)) return respond(400, { ok: false, error: 'Please provide a valid http(s) product URL.' });

  let hostname = '';
  try { hostname = new URL(rawUrl).hostname.replace(/^www\./, ''); } catch {}
  const fallbackTitle = slugTitleFromUrl(rawUrl);

  try {
    const res = await fetch(rawUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (!res.ok) {
      return respond(200, {
        ok: true, blocked: true, status: res.status, url: rawUrl, retailer: hostname,
        title: fallbackTitle, description: '', image: '', dimensions: extractDimensionsInches(fallbackTitle),
        note: `${hostname || 'This retailer'} blocked automated scraping (HTTP ${res.status}). Keywords were inferred from the URL — drop a screenshot for exact visual matching!`
      });
    }
    const html = (await res.text()).slice(0, 350000);
    const lower = html.toLowerCase();
    const looksBlocked = lower.includes('captcha') || lower.includes('perimeterx') || lower.includes('access denied') || lower.includes('robot check') || lower.includes('verify you are human');

    const ogTitle = getMeta(html, 'og:title') || getMeta(html, 'twitter:title');
    const titleTag = (html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] || '';
    const title = (ogTitle || titleTag || fallbackTitle).replace(/\s*[|\-–]\s*(Wayfair|Amazon|IKEA|Target|Pottery Barn).*$/i, '').trim() || fallbackTitle;
    const description = getMeta(html, 'og:description') || getMeta(html, 'description') || '';
    const image = getMeta(html, 'og:image') || getMeta(html, 'twitter:image') || '';
    const dimensions = extractDimensionsInches(title + ' ' + description + ' ' + html.slice(0, 60000));

    return respond(200, {
      ok: true, blocked: looksBlocked && !ogTitle, url: rawUrl, retailer: hostname,
      title, description: description.slice(0, 500), image, dimensions,
      note: looksBlocked && !ogTitle ? `${hostname || 'Retailer'} showed an anti-bot page. Inferred "${title}" from URL — drop a screenshot for best accuracy.` : ''
    });
  } catch (err) {
    return respond(200, {
      ok: true, blocked: true, url: rawUrl, retailer: hostname,
      title: fallbackTitle, description: '', image: '', dimensions: extractDimensionsInches(fallbackTitle),
      note: `Could not fetch ${hostname || 'URL'} directly (${err && err.message ? err.message : 'network error'}). Inferred "${fallbackTitle}" from URL.`
    });
  }
}

// ---- Main Worker Fetch Entrypoint ----
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;

    // API routes (support both /api/* and legacy /.netlify/functions/* seamlessly!)
    if (p === '/api/projects' || p === '/.netlify/functions/projects') {
      return handleProjects(request, env);
    }
    if (p === '/api/ai-studio' || p === '/.netlify/functions/ai-studio') {
      return handleAIStudio(request, env);
    }
    if (p === '/api/electrical-ai' || p === '/.netlify/functions/electrical-ai') {
      return handleElectricalAI(request, env);
    }
    if (p === '/api/fetch-product' || p === '/.netlify/functions/fetch-product') {
      return handleFetchProduct(request, env);
    }

    // Static assets (index.html, JS modules, icons, manifest, sw.js)
    const assetRes = await env.ASSETS.fetch(request);
    const headers = new Headers(assetRes.headers);
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (p === '/' || p === '/index.html' || p === '/sw.js' || p === '/manifest.json') {
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
    return new Response(assetRes.body, {
      status: assetRes.status,
      statusText: assetRes.statusText,
      headers
    });
  }
};
