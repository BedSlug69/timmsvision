// Timms Vision — Cloudflare Worker (Static Assets + KV Email/Password Auth + Direct Google Gemini AI)
// Zero external dependencies; uses Web Crypto PBKDF2 + HMAC-SHA256 HttpOnly sessions + Cloudflare KV.

const INDEX_KEY = 'profiles/index.json';
const USERS_KEY = 'auth/users.json';
const EMAIL_PREFIX = 'auth/email/';
const SETUP_PREFIX = 'auth/setup/';
const SESSION_COOKIE = 'tv_session';
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30-day rolling session
const SETUP_TTL_SEC = 60 * 60 * 24 * 7;    // 7-day one-time setup/reset link
const PBKDF2_ITERS = 100000;
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const BASE_JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store'
};

function respond(status, body, extraHeaders) {
  const headers = new Headers(BASE_JSON_HEADERS);
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (v !== undefined && v !== null) headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function slugifyId(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function normalizeEmail(raw) {
  return String(raw || '').trim().toLowerCase().slice(0, 120);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

const enc = new TextEncoder();

function toHex(buf) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  const clean = String(hex || '').trim();
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function toBase64Url(str) {
  const bytes = enc.encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64u) {
  try {
    let b64 = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function randomHex(byteLen) {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return toHex(arr);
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

async function hmacHex(secret, message, hexLen = 32) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(String(message)));
  return toHex(sig).slice(0, hexLen);
}

// ---- Password Hashing (PBKDF2-SHA256, 100,000 iterations, random 16-byte per-user salt) ----
async function hashPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERS },
    baseKey,
    256
  );
  return `pbkdf2$${PBKDF2_ITERS}$${toHex(salt)}$${toHex(bits)}`;
}

async function verifyPassword(password, storedHash) {
  if (!password || !storedHash) return false;
  const parts = String(storedHash).split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iters = parseInt(parts[1], 10);
  const salt = fromHex(parts[2]);
  const expectedHex = parts[3];
  if (!iters || iters < 10000 || iters > 200000 || !salt || !expectedHex) return false;
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iters },
    baseKey,
    256
  );
  return timingSafeEqualStr(expectedHex, toHex(bits));
}

// ---- Signed HttpOnly Session Cookie ----
function getSessionSecret(env) {
  return String(env.SESSION_SECRET || env.APP_PASSCODE || '').trim();
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      if (k) out[k] = v;
    }
  }
  return out;
}

async function createSessionToken(env, user) {
  const secret = getSessionSecret(env);
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    uid: user.id,
    role: user.role,
    tv: Number(user.tokenVersion || 1),
    iat: now,
    exp: now + SESSION_TTL_SEC
  };
  const b64 = toBase64Url(JSON.stringify(payload));
  const sig = await hmacHex(secret, 'tv-sess-v1:' + b64, 48);
  return b64 + '.' + sig;
}

async function verifySessionToken(env, token) {
  const secret = getSessionSecret(env);
  if (!secret || !token) return null;
  const dot = String(token).lastIndexOf('.');
  if (dot <= 0) return null;
  const b64 = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!b64 || !sig) return null;
  const expected = await hmacHex(secret, 'tv-sess-v1:' + b64, 48);
  if (!(await timingSafeEqualStr(expected, sig))) return null;
  const raw = fromBase64Url(b64);
  if (!raw) return null;
  let payload;
  try { payload = JSON.parse(raw); } catch { return null; }
  const now = Math.floor(Date.now() / 1000);
  if (!payload || !payload.uid || !payload.exp || payload.exp < now) return null;
  return payload;
}

function buildSessionCookieHeader(token, maxAgeSec) {
  const age = maxAgeSec === 0 ? 0 : SESSION_TTL_SEC;
  return `${SESSION_COOKIE}=${token || ''}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
}

// ---- Reusable Invite Code / Join Token ----
async function getReusableJoinCode(env) {
  const explicit = String(env.APP_INVITE_CODE || '').trim();
  if (explicit) return explicit;
  const secret = String(env.APP_PASSCODE || env.SESSION_SECRET || '').trim();
  if (!secret) return '';
  return 'join.' + (await hmacHex(secret, 'timms-vision-join-v1', 32));
}

async function verifyInviteCode(env, provided) {
  const clean = String(provided || '').trim();
  if (!clean) return false;
  const explicit = String(env.APP_INVITE_CODE || '').trim();
  if (explicit && (await timingSafeEqualStr(explicit.toLowerCase(), clean.toLowerCase()))) return true;
  const secret = String(env.APP_PASSCODE || '').trim();
  if (secret) {
    const legacyJoin = 'join.' + (await hmacHex(secret, 'timms-vision-join-v1', 32));
    if (await timingSafeEqualStr(legacyJoin, clean)) return true;
  }
  const sessSecret = String(env.SESSION_SECRET || '').trim();
  if (sessSecret) {
    const sessJoin = 'join.' + (await hmacHex(sessSecret, 'timms-vision-join-v1', 32));
    if (await timingSafeEqualStr(sessJoin, clean)) return true;
  }
  return false;
}

// ---- Optional Future Email Hook (Resend API when RESEND_API_KEY is configured) ----
async function sendOptionalAuthEmail(env, { to, subject, html }) {
  const apiKey = String(env.RESEND_API_KEY || '').trim();
  const from = String(env.RESEND_FROM || 'Timms Vision <noreply@timmsvision.app>').trim();
  if (!apiKey || !to || !isValidEmail(to)) {
    return { sent: false, reason: 'Email delivery not configured' };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ from, to: [to], subject, html })
    });
    return { sent: res.ok, status: res.status };
  } catch (err) {
    return { sent: false, reason: err && err.message ? err.message : 'Email request failed' };
  }
}

// ---- Profile & User Store Helpers ----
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

function sanitizeUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email || '',
    role: u.role === 'admin' ? 'admin' : 'member',
    color: u.color || '#38bdf8',
    status: u.status || 'active',
    hasPassword: Boolean(u.passwordHash),
    createdAt: u.createdAt || '',
    updatedAt: u.updatedAt || ''
  };
}

async function loadUsers(kv) {
  let users = await kv.get(USERS_KEY, 'json');
  if (Array.isArray(users) && users.length > 0) return users;
  // Seed from existing profiles/index.json if present so zero data is ever lost
  const pIndex = await kv.get(INDEX_KEY, 'json');
  const now = new Date().toISOString();
  if (Array.isArray(pIndex) && pIndex.length > 0) {
    users = pIndex.map((p) => ({
      id: p.id,
      name: p.name,
      email: p.id === 'montgomery' ? 'montgomery.r.timms@gmail.com' : '',
      role: p.id === 'montgomery' ? 'admin' : 'member',
      color: p.color || '#38bdf8',
      status: 'pending_setup',
      tokenVersion: 1,
      passwordHash: null,
      createdAt: now,
      updatedAt: now
    }));
  } else {
    users = [{
      id: 'montgomery',
      name: 'Montgomery',
      email: 'montgomery.r.timms@gmail.com',
      role: 'admin',
      color: '#38bdf8',
      status: 'pending_setup',
      tokenVersion: 1,
      passwordHash: null,
      createdAt: now,
      updatedAt: now
    }];
  }
  await kv.put(USERS_KEY, JSON.stringify(users));
  return users;
}

async function saveUsersAndIndex(kv, users) {
  await kv.put(USERS_KEY, JSON.stringify(users));
  const pIndex = users.map((u) => ({ id: u.id, name: u.name, color: u.color || '#38bdf8' }));
  await kv.put(INDEX_KEY, JSON.stringify(pIndex));
}

async function getOrCreateProfile(kv, user) {
  const key = 'profiles/' + user.id + '.json';
  let prof = await kv.get(key, 'json');
  if (!prof || typeof prof !== 'object') {
    prof = makeInitialProfile({ id: user.id, name: user.name, color: user.color });
    await kv.put(key, JSON.stringify(prof));
  }
  return prof;
}

async function mintOneTimeSetupToken(kv, user, purpose) {
  const token = randomHex(24);
  const record = {
    userId: user.id,
    purpose: purpose === 'reset' ? 'reset' : 'setup',
    emailHint: user.email || '',
    nameHint: user.name || '',
    expiresAt: new Date(Date.now() + SETUP_TTL_SEC * 1000).toISOString()
  };
  await kv.put(SETUP_PREFIX + token, JSON.stringify(record), { expirationTtl: SETUP_TTL_SEC });
  return token;
}

// ---- Strict Session Verification ----
async function authenticateRequest(req, env) {
  const kv = env.TIMMS_VISION_KV;
  if (!kv) return { ok: false, status: 500, error: 'KV storage unavailable' };
  const cookies = parseCookies(req);
  const rawTok = cookies[SESSION_COOKIE];
  if (!rawTok) return { ok: false, status: 401, error: 'Sign in required.' };

  const sess = await verifySessionToken(env, rawTok);
  if (!sess) return { ok: false, status: 401, error: 'Session expired. Please sign in.' };

  const users = await loadUsers(kv);
  const user = users.find((u) => u.id === sess.uid);
  if (!user || user.status === 'disabled') {
    return { ok: false, status: 401, error: 'Account is disabled or no longer exists.' };
  }
  if (Number(user.tokenVersion || 1) !== Number(sess.tv || 1)) {
    return { ok: false, status: 401, error: 'Session invalidated. Please sign in again.' };
  }

  // Rolling 30-day session refresh if older than 24 hours
  let refreshCookie = null;
  const now = Math.floor(Date.now() / 1000);
  if (now - Number(sess.iat || 0) > 86400) {
    const nextTok = await createSessionToken(env, user);
    refreshCookie = buildSessionCookieHeader(nextTok);
  }

  return {
    ok: true,
    user,
    users,
    role: user.role === 'admin' ? 'admin' : 'member',
    profileId: user.id,
    refreshCookie
  };
}

// ---- Auth Route Handlers ----
async function handleAuthMe(req, env) {
  if (req.method !== 'GET') return respond(405, { ok: false, error: 'Method not allowed' });
  const auth = await authenticateRequest(req, env);
  if (!auth.ok) {
    return respond(401, { ok: false, authenticated: false, error: auth.error });
  }
  const kv = env.TIMMS_VISION_KV;
  const prof = await getOrCreateProfile(kv, auth.user);
  const visible = auth.role === 'admin'
    ? auth.users.map((u) => ({ id: u.id, name: u.name, color: u.color || '#38bdf8' }))
    : [{ id: auth.user.id, name: auth.user.name, color: auth.user.color || '#38bdf8' }];

  const freshTok = await createSessionToken(env, auth.user);
  let unreadFeedbackCount = 0;
  if (auth.role === 'admin') {
    const fbList = await loadFeedback(kv);
    unreadFeedbackCount = fbList.filter((f) => f && f.status === 'new').length;
  }
  return respond(
    200,
    {
      ok: true,
      authenticated: true,
      user: sanitizeUser(auth.user),
      role: auth.role,
      profile: prof,
      profiles: visible,
      ...(auth.role === 'admin' ? { unreadFeedbackCount } : {})
    },
    { 'Set-Cookie': buildSessionCookieHeader(freshTok) }
  );
}

async function handleAuthLogin(req, env) {
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });
  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }

  const kv = env.TIMMS_VISION_KV;
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  if (!email || !password) return respond(400, { ok: false, error: 'Enter your email and password.' });

  const users = await loadUsers(kv);
  let user = null;
  const emailRec = await kv.get(EMAIL_PREFIX + email, 'json');
  if (emailRec && emailRec.userId) {
    user = users.find((u) => u.id === emailRec.userId) || null;
  }
  if (!user) {
    user = users.find((u) => normalizeEmail(u.email) === email) || null;
  }

  if (!user || !user.passwordHash) {
    return respond(401, { ok: false, error: 'Invalid email or password.' });
  }
  if (user.status === 'disabled') {
    return respond(401, { ok: false, error: 'This account has been disabled. Contact Montgomery.' });
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return respond(401, { ok: false, error: 'Invalid email or password.' });
  }

  const token = await createSessionToken(env, user);
  const prof = await getOrCreateProfile(kv, user);
  const visible = user.role === 'admin'
    ? users.map((u) => ({ id: u.id, name: u.name, color: u.color || '#38bdf8' }))
    : [{ id: user.id, name: user.name, color: user.color || '#38bdf8' }];
  let unreadFeedbackCount = 0;
  if (user.role === 'admin') {
    const fbList = await loadFeedback(kv);
    unreadFeedbackCount = fbList.filter((f) => f && f.status === 'new').length;
  }

  return respond(
    200,
    {
      ok: true,
      user: sanitizeUser(user),
      role: user.role === 'admin' ? 'admin' : 'member',
      profile: prof,
      profiles: visible,
      ...(user.role === 'admin' ? { unreadFeedbackCount } : {})
    },
    { 'Set-Cookie': buildSessionCookieHeader(token) }
  );
}

async function handleAuthSignup(req, env) {
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });
  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }

  const kv = env.TIMMS_VISION_KV;
  const inviteCode = String(body.inviteCode || body.joinToken || '').trim();
  if (!(await verifyInviteCode(env, inviteCode))) {
    return respond(403, { ok: false, error: 'A valid invite code is required to create an account.' });
  }

  const name = String(body.name || '').trim().slice(0, 40);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const zipCode = String(body.zipCode || '').replace(/\D/g, '').slice(0, 5);
  const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? body.color : '#34d399';

  if (!name) return respond(400, { ok: false, error: 'Please enter your name.' });
  if (!isValidEmail(email)) return respond(400, { ok: false, error: 'Please enter a valid email address.' });
  if (password.length < 8) return respond(400, { ok: false, error: 'Password must be at least 8 characters.' });

  const users = await loadUsers(kv);
  const existingEmail = await kv.get(EMAIL_PREFIX + email, 'json');
  if (existingEmail || users.some((u) => normalizeEmail(u.email) === email)) {
    return respond(409, { ok: false, error: 'An account with that email already exists. Try signing in instead.' });
  }

  let baseId = slugifyId(name) || 'member';
  if (baseId === 'montgomery') baseId = 'member-montgomery';
  let uid = baseId;
  while (users.some((u) => u.id === uid) || uid === 'montgomery') {
    uid = baseId.slice(0, 32) + '-' + Math.floor(100 + Math.random() * 900);
  }

  const now = new Date().toISOString();
  const pwHash = await hashPassword(password);
  const newUser = {
    id: uid,
    name,
    email,
    role: 'member',
    color,
    status: 'active',
    tokenVersion: 1,
    passwordHash: pwHash,
    createdAt: now,
    updatedAt: now
  };
  users.push(newUser);

  const prof = makeInitialProfile({ id: uid, name, color, zipCode });
  await kv.put('profiles/' + uid + '.json', JSON.stringify(prof));
  await kv.put(EMAIL_PREFIX + email, JSON.stringify({ userId: uid }));
  await saveUsersAndIndex(kv, users);

  const token = await createSessionToken(env, newUser);
  return respond(
    200,
    {
      ok: true,
      user: sanitizeUser(newUser),
      role: 'member',
      profile: prof,
      profiles: [{ id: uid, name, color }]
    },
    { 'Set-Cookie': buildSessionCookieHeader(token) }
  );
}

async function handleAuthLogout(req) {
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });
  return respond(200, { ok: true }, { 'Set-Cookie': buildSessionCookieHeader('', 0) });
}

async function handleAuthClaimSetup(req, env) {
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });
  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }

  const kv = env.TIMMS_VISION_KV;
  const setupTok = String(body.token || '').trim();
  if (!setupTok || !/^[a-fA-F0-9]{20,80}$/.test(setupTok)) {
    return respond(400, { ok: false, error: 'Invalid setup or reset link.' });
  }

  const rec = await kv.get(SETUP_PREFIX + setupTok, 'json');
  if (!rec || !rec.userId) {
    return respond(401, { ok: false, error: 'This setup link has expired or was already used. Ask Montgomery for a fresh link.' });
  }
  if (rec.expiresAt && Date.parse(rec.expiresAt) < Date.now()) {
    await kv.delete(SETUP_PREFIX + setupTok);
    return respond(401, { ok: false, error: 'This setup link has expired. Ask Montgomery for a fresh link.' });
  }

  const users = await loadUsers(kv);
  const user = users.find((u) => u.id === rec.userId);
  if (!user) {
    return respond(404, { ok: false, error: 'Account not found.' });
  }

  // Inspect mode: greet user cleanly without consuming the one-time token
  if (body.mode === 'inspect') {
    return respond(200, {
      ok: true,
      purpose: rec.purpose || 'setup',
      name: user.name,
      email: user.email || '',
      role: user.role
    });
  }

  const email = normalizeEmail(body.email || user.email);
  const password = String(body.password || '');
  const nextName = String(body.name || user.name).trim().slice(0, 40) || user.name;
  const zipCode = String(body.zipCode || '').replace(/\D/g, '').slice(0, 5);

  if (!isValidEmail(email)) return respond(400, { ok: false, error: 'Please enter a valid email address.' });
  if (password.length < 8) return respond(400, { ok: false, error: 'Password must be at least 8 characters.' });

  // Ensure email isn't already owned by a different user
  const conflict = users.find((u) => u.id !== user.id && normalizeEmail(u.email) === email);
  if (conflict) {
    return respond(409, { ok: false, error: 'That email address is already registered to another account.' });
  }

  const oldEmail = normalizeEmail(user.email);
  if (oldEmail && oldEmail !== email) {
    await kv.delete(EMAIL_PREFIX + oldEmail);
  }

  user.name = nextName;
  user.email = email;
  user.passwordHash = await hashPassword(password);
  user.status = 'active';
  user.tokenVersion = Number(user.tokenVersion || 1) + 1;
  user.updatedAt = new Date().toISOString();

  await kv.put(EMAIL_PREFIX + email, JSON.stringify({ userId: user.id }));
  await saveUsersAndIndex(kv, users);

  const prof = await getOrCreateProfile(kv, user);
  prof.name = user.name;
  if (zipCode) prof.zipCode = zipCode;
  await kv.put('profiles/' + user.id + '.json', JSON.stringify(prof));

  // One-time token: delete immediately on successful redemption!
  await kv.delete(SETUP_PREFIX + setupTok);

  const sessTok = await createSessionToken(env, user);
  const visible = user.role === 'admin'
    ? users.map((u) => ({ id: u.id, name: u.name, color: u.color || '#38bdf8' }))
    : [{ id: user.id, name: user.name, color: user.color || '#38bdf8' }];

  return respond(
    200,
    {
      ok: true,
      user: sanitizeUser(user),
      role: user.role === 'admin' ? 'admin' : 'member',
      profile: prof,
      profiles: visible
    },
    { 'Set-Cookie': buildSessionCookieHeader(sessTok) }
  );
}

// Fallback bootstrap for Montgomery (?code=...) ONLY until he has set his email + password
async function handleBootstrapAdmin(req, env) {
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });
  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }

  const serverPass = String(env.APP_PASSCODE || '').trim();
  const provided = String(body.passcode || '').trim();
  if (!serverPass || !(await timingSafeEqualStr(serverPass, provided))) {
    return respond(401, { ok: false, error: 'Invalid bootstrap passcode.' });
  }

  const kv = env.TIMMS_VISION_KV;
  const users = await loadUsers(kv);
  const admin = users.find((u) => u.id === 'montgomery');
  if (!admin) return respond(404, { ok: false, error: 'Admin account not found.' });

  if (admin.passwordHash) {
    return respond(403, {
      ok: false,
      alreadyClaimed: true,
      error: 'Admin account already has an email & password set. Please sign in normally.'
    });
  }

  if (body.mode === 'check') {
    return respond(200, { ok: true, canBootstrap: true, email: admin.email || 'montgomery.r.timms@gmail.com', name: admin.name });
  }

  const email = normalizeEmail(body.email || admin.email || 'montgomery.r.timms@gmail.com');
  const password = String(body.password || '');
  if (!isValidEmail(email)) return respond(400, { ok: false, error: 'Please enter a valid email address.' });
  if (password.length < 8) return respond(400, { ok: false, error: 'Password must be at least 8 characters.' });

  admin.email = email;
  admin.passwordHash = await hashPassword(password);
  admin.status = 'active';
  admin.tokenVersion = Number(admin.tokenVersion || 1) + 1;
  admin.updatedAt = new Date().toISOString();

  await kv.put(EMAIL_PREFIX + email, JSON.stringify({ userId: admin.id }));
  await saveUsersAndIndex(kv, users);

  const prof = await getOrCreateProfile(kv, admin);
  const sessTok = await createSessionToken(env, admin);
  const visible = users.map((u) => ({ id: u.id, name: u.name, color: u.color || '#38bdf8' }));

  return respond(
    200,
    {
      ok: true,
      user: sanitizeUser(admin),
      role: 'admin',
      profile: prof,
      profiles: visible
    },
    { 'Set-Cookie': buildSessionCookieHeader(sessTok) }
  );
}

async function handleChangePassword(req, env) {
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });
  const auth = await authenticateRequest(req, env);
  if (!auth.ok) return respond(401, { ok: false, error: auth.error });

  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }
  const curPw = String(body.currentPassword || '');
  const nextPw = String(body.newPassword || '');
  if (nextPw.length < 8) return respond(400, { ok: false, error: 'New password must be at least 8 characters.' });

  if (auth.user.passwordHash) {
    const okCur = await verifyPassword(curPw, auth.user.passwordHash);
    if (!okCur) return respond(401, { ok: false, error: 'Current password is incorrect.' });
  }

  auth.user.passwordHash = await hashPassword(nextPw);
  auth.user.tokenVersion = Number(auth.user.tokenVersion || 1) + 1;
  auth.user.updatedAt = new Date().toISOString();
  await saveUsersAndIndex(env.TIMMS_VISION_KV, auth.users);

  const freshTok = await createSessionToken(env, auth.user);
  return respond(200, { ok: true, message: 'Password updated!' }, { 'Set-Cookie': buildSessionCookieHeader(freshTok) });
}

// ---- Admin Account Manager (/api/admin/users) ----
async function handleAdminUsers(req, env) {
  const auth = await authenticateRequest(req, env);
  if (!auth.ok) return respond(401, { ok: false, error: auth.error });
  if (auth.role !== 'admin') return respond(403, { ok: false, error: 'Admin access required.' });

  const kv = env.TIMMS_VISION_KV;
  const origin = new URL(req.url).origin;

  if (req.method === 'GET') {
    const joinCode = await getReusableJoinCode(env);
    const fbList = await loadFeedback(kv);
    const unreadFeedbackCount = fbList.filter((f) => f && f.status === 'new').length;
    return respond(200, {
      ok: true,
      users: auth.users.map(sanitizeUser),
      joinCode,
      joinUrl: `${origin}/?join=${encodeURIComponent(joinCode)}`,
      unreadFeedbackCount
    });
  }

  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });
  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }
  const action = String(body.action || 'list');

  if (action === 'list') {
    const joinCode = await getReusableJoinCode(env);
    return respond(200, {
      ok: true,
      users: auth.users.map(sanitizeUser),
      joinCode,
      joinUrl: `${origin}/?join=${encodeURIComponent(joinCode)}`
    });
  }

  if (action === 'create') {
    const name = String(body.name || '').trim().slice(0, 40);
    const email = normalizeEmail(body.email || '');
    const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? body.color : '#34d399';
    if (!name) return respond(400, { ok: false, error: 'Please enter a name.' });
    if (email && !isValidEmail(email)) return respond(400, { ok: false, error: 'Invalid email format.' });
    if (email && auth.users.some((u) => normalizeEmail(u.email) === email)) {
      return respond(409, { ok: false, error: 'That email is already assigned to another user.' });
    }

    let baseId = slugifyId(name) || 'member';
    if (baseId === 'montgomery') baseId = 'member-montgomery';
    let uid = baseId;
    while (auth.users.some((u) => u.id === uid) || uid === 'montgomery') {
      uid = baseId.slice(0, 32) + '-' + Math.floor(100 + Math.random() * 900);
    }

    const now = new Date().toISOString();
    const newUser = {
      id: uid,
      name,
      email,
      role: 'member',
      color,
      status: 'pending_setup',
      tokenVersion: 1,
      passwordHash: null,
      createdAt: now,
      updatedAt: now
    };
    auth.users.push(newUser);
    const prof = makeInitialProfile({ id: uid, name, color });
    await kv.put('profiles/' + uid + '.json', JSON.stringify(prof));
    if (email) await kv.put(EMAIL_PREFIX + email, JSON.stringify({ userId: uid }));
    await saveUsersAndIndex(kv, auth.users);

    const setupToken = await mintOneTimeSetupToken(kv, newUser, 'setup');
    const setupUrl = `${origin}/?setup=${encodeURIComponent(setupToken)}`;

    let emailResult = { sent: false };
    if (email) {
      emailResult = await sendOptionalAuthEmail(env, {
        to: email,
        subject: 'Set up your Timms Vision account',
        html: `<p>Hi ${name},</p><p>Tap the link below to set your password and open Timms Vision:</p><p><a href="${setupUrl}">${setupUrl}</a></p>`
      });
    }

    return respond(200, {
      ok: true,
      user: sanitizeUser(newUser),
      users: auth.users.map(sanitizeUser),
      setupToken,
      setupUrl,
      emailSent: emailResult.sent
    });
  }

  if (action === 'reset_link') {
    const uid = slugifyId(body.userId || '');
    const target = auth.users.find((u) => u.id === uid);
    if (!target) return respond(404, { ok: false, error: 'User not found.' });
    const purpose = target.passwordHash ? 'reset' : 'setup';
    const setupToken = await mintOneTimeSetupToken(kv, target, purpose);
    const setupUrl = `${origin}/?setup=${encodeURIComponent(setupToken)}`;

    let emailResult = { sent: false };
    if (target.email) {
      emailResult = await sendOptionalAuthEmail(env, {
        to: target.email,
        subject: purpose === 'reset' ? 'Reset your Timms Vision password' : 'Set up your Timms Vision account',
        html: `<p>Hi ${target.name},</p><p>Tap this one-time link to ${purpose === 'reset' ? 'reset your password' : 'finish setting up your account'}:</p><p><a href="${setupUrl}">${setupUrl}</a></p>`
      });
    }

    return respond(200, {
      ok: true,
      purpose,
      setupToken,
      setupUrl,
      emailSent: emailResult.sent
    });
  }

  if (action === 'set_status') {
    const uid = slugifyId(body.userId || '');
    if (!uid || uid === 'montgomery') return respond(400, { ok: false, error: 'Cannot disable the primary admin account.' });
    const target = auth.users.find((u) => u.id === uid);
    if (!target) return respond(404, { ok: false, error: 'User not found.' });
    const nextStatus = body.status === 'disabled' ? 'disabled' : (target.passwordHash ? 'active' : 'pending_setup');
    target.status = nextStatus;
    target.tokenVersion = Number(target.tokenVersion || 1) + 1; // Immediately revokes all active cookies!
    target.updatedAt = new Date().toISOString();
    await saveUsersAndIndex(kv, auth.users);
    return respond(200, { ok: true, user: sanitizeUser(target), users: auth.users.map(sanitizeUser) });
  }

  if (action === 'delete') {
    const uid = slugifyId(body.userId || '');
    if (!uid || uid === 'montgomery') return respond(400, { ok: false, error: 'Cannot delete the primary admin account.' });
    const target = auth.users.find((u) => u.id === uid);
    if (!target) return respond(404, { ok: false, error: 'User not found.' });
    if (target.email) await kv.delete(EMAIL_PREFIX + normalizeEmail(target.email));
    await kv.delete('profiles/' + uid + '.json');
    const remaining = auth.users.filter((u) => u.id !== uid);
    await saveUsersAndIndex(kv, remaining);
    return respond(200, { ok: true, users: remaining.map(sanitizeUser) });
  }

  return respond(400, { ok: false, error: 'Unknown admin action: ' + action });
}

// ---- /api/projects (Strictly Authenticated via Session Cookie) ----
async function handleProjects(req, env) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  const auth = await authenticateRequest(req, env);
  if (!auth.ok) {
    return respond(401, { ok: false, unauthorized: true, role: 'none', message: auth.error });
  }

  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }
  const kv = env.TIMMS_VISION_KV;
  const action = String(body.action || 'list_profiles');
  const isAdmin = auth.role === 'admin';
  const extraHeaders = auth.refreshCookie ? { 'Set-Cookie': auth.refreshCookie } : null;

  try {
    const index = auth.users.map((u) => ({ id: u.id, name: u.name, color: u.color || '#38bdf8' }));

    if (action === 'list_profiles') {
      const visible = isAdmin ? index : index.filter((p) => p.id === auth.profileId);
      return respond(200, { ok: true, role: auth.role, memberProfileId: auth.profileId, profiles: visible }, extraHeaders);
    }

    if (action === 'get_profile') {
      const requestedId = slugifyId(body.profileId || (isAdmin ? 'montgomery' : auth.profileId));
      if (!isAdmin && requestedId !== auth.profileId) {
        return respond(403, { ok: false, forbidden: true, error: 'You can only access your own profile.' });
      }
      const pid = isAdmin ? (requestedId || 'montgomery') : auth.profileId;
      const targetUser = auth.users.find((u) => u.id === pid);
      if (!targetUser) return respond(404, { ok: false, error: 'Profile not found.' });
      const prof = await getOrCreateProfile(kv, targetUser);
      const visible = isAdmin ? index : index.filter((p) => p.id === auth.profileId);
      return respond(200, { ok: true, role: auth.role, memberProfileId: auth.profileId, profiles: visible, profile: prof }, extraHeaders);
    }

    if (action === 'save_profile') {
      const incoming = body.profile;
      if (!incoming || typeof incoming !== 'object') return respond(400, { ok: false, error: 'Missing profile payload' });
      const requestedId = slugifyId(incoming.id || body.profileId || auth.profileId);
      if (!isAdmin && requestedId !== auth.profileId) {
        return respond(403, { ok: false, forbidden: true, error: 'You can only save your own profile.' });
      }
      const pid = isAdmin ? (requestedId || 'montgomery') : auth.profileId;
      const targetUser = auth.users.find((u) => u.id === pid);
      if (!targetUser) return respond(404, { ok: false, error: 'Profile not found.' });

      const cleanName = String(incoming.name || targetUser.name).trim().slice(0, 40) || targetUser.name;
      const cleanColor = /^#[0-9a-fA-F]{6}$/.test(String(incoming.color || '')) ? incoming.color : (targetUser.color || '#38bdf8');
      const cleanZip = String(incoming.zipCode || '').replace(/\D/g, '').slice(0, 5);
      const cleanJuris = String(incoming.jurisdiction || '').trim().slice(0, 80);
      const projects = Array.isArray(incoming.projects) && incoming.projects.length
        ? incoming.projects.slice(0, 30)
        : [defaultPorchProject()];

      // Clean up dedicated KV render keys for any project removed from this profile
      try {
        const prevProf = await kv.get('profiles/' + pid + '.json', 'json');
        if (prevProf && Array.isArray(prevProf.projects)) {
          const nextIds = new Set(projects.map((pr) => String(pr && pr.id)));
          for (const oldP of prevProf.projects) {
            if (oldP && oldP.id && !nextIds.has(String(oldP.id))) {
              await cleanupProjectRenders(kv, pid, String(oldP.id));
              await cleanupProjectShare(kv, pid, String(oldP.id));
            }
          }
        }
      } catch {}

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

      if (targetUser.name !== cleanName || targetUser.color !== cleanColor) {
        targetUser.name = cleanName;
        targetUser.color = cleanColor;
        targetUser.updatedAt = cleanProfile.updatedAt;
        await saveUsersAndIndex(kv, auth.users);
      }

      const nextIdx = auth.users.map((u) => ({ id: u.id, name: u.name, color: u.color || '#38bdf8' }));
      const visible = isAdmin ? nextIdx : nextIdx.filter((p) => p.id === auth.profileId);
      return respond(200, { ok: true, role: auth.role, memberProfileId: auth.profileId, profiles: visible, profile: cleanProfile }, extraHeaders);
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
  const m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9+.-]+|application\/pdf);base64,(.+)$/);
  return m ? { mimeType: m[1], data: m[2] } : null;
}

function buildRoomGenSystemPrompt(catalogSummary) {
  return [
    'You are Timms Vision AI, a licensed-grade residential architect and 3D floorplan reconstruction specialist.',
    'Analyze the user\'s selected PDF page(s) (each tagged as Floorplan, Elevation, Spec/Fixture Sheet, or Inspo Photo), room photo(s), optional user dimensions, and extracted PDF text to produce an accurate 3D architectural model.',
    'STRICT ACCURACY RULES:',
    '1. Read EXPLICIT printed dimensions first (convert ft-in like 8\'-6" to 102 inches, 5\'-0" to 60 inches). NEVER invent extra rooms, extra walls, or phantom fixtures from contract/boilerplate/text pages.',
    '2. Identify exact footprint (Rectangle or L-Shape), ceiling height, and interior partitions/alcoves (tub alcoves, shower nib walls, linen closets, toilet cubbies, kitchen half-walls).',
    '3. Identify exact wall-by-wall openings: back (-Z), front (+Z), left (-X), right (+X), cut-x, cut-z with width, height, sillY, offset from wall center, and door swing ("in"|"out") + hinge ("left"|"right").',
    '4. Map bathroom & kitchen fixtures directly to BUILT-IN CATALOG IDs (alcove-tub, soaking-tub, walkin-shower, vanity-single, vanity-double, toilet, vanity-mirror, linen-tower, towel-bar, kitchen-base-run, kitchen-island, refrigerator, range-oven, kitchen-sink-base, kitchen-upper-cab) using their exact real dimensions from the plan/specs.',
    '5. Rate your extraction confidence honestly ("high" | "medium" | "low") and list any assumptions or unreadable callouts in "notes".',
    'Respond ONLY with a valid JSON object matching this exact schema:',
    '{',
    '  "projectName": "Short descriptive room name (e.g. Primary Bathroom Remodel, Kitchen & Dining)",',
    '  "confidence": "high" | "medium" | "low",',
    '  "notes": ["Explicitly list any assumed dimensions, unclear labels, or verified specs"],',
    '  "summary": "2-sentence summary of detected footprint, dimensions, materials, openings, and fixtures",',
    '  "roomSpec": {',
    '    "w": number_inches_48_to_480,',
    '    "d": number_inches_48_to_480,',
    '    "h": number_inches_72_to_144,',
    '    "shape": "rectangle" | "l-shape",',
    '    "cutout": null | { "corner": "back-right" | "back-left" | "front-right" | "front-left", "w": number_inches, "d": number_inches },',
    '    "wallMaterial": "paint" | "plaster" | "grasscloth" | "linen" | "wallpaper-stripe" | "wallpaper-botanical" | "wallpaper-geo" | "shiplap" | "beadboard" | "wainscoting" | "board-batten" | "wood-slat" | "brick" | "stone-veneer",',
    '    "wallColor": "#hex",',
    '    "trimColor": "#hex",',
    '    "floorType": "hardwood" | "wide-plank" | "herringbone" | "lvp" | "laminate" | "bamboo" | "carpet" | "berber" | "tile" | "large-tile" | "checkerboard" | "stone" | "terrazzo" | "concrete" | "plywood",',
    '    "floorColor": "#hex",',
    '    "accentWall": null | { "wall": "back" | "front" | "left" | "right", "color": "#hex", "material": "paint|grasscloth|wallpaper-botanical|shiplap|wood-slat|brick|stone-veneer|..." },',
    '    "openings": [',
    '      { "wall": "back" | "front" | "left" | "right" | "cut-x" | "cut-z", "type": "window" | "door" | "french-door" | "archway", "offset": number_inches_from_wall_center, "w": number_inches, "h": number_inches, "sillY": number_inches_0_for_doors, "swing": "in" | "out", "hinge": "left" | "right" }',
    '    ],',
    '    "partitions": [',
    '      { "label": "Tub Alcove | Linen Closet | Shower Wall | Half-Wall", "axis": "x" | "z", "pos": number_inches_from_center, "start": number_inches, "end": number_inches, "h": number_inches_or_42_for_half_wall, "thick": 4.5, "opening": null | { "type": "door" | "archway" | "pass-through", "offset": number_inches, "w": number_inches, "h": number_inches, "sillY": number_inches } }',
    '    ],',
    '    "zones": [',
    '      { "label": "Bath | Shower | Vanity | Kitchen | Living", "x": number_inches, "z": number_inches }',
    '    ]',
    '  },',
    '  "actions": [',
    '    { "type": "add" | "custom", "catalogId": "exact id from catalog if add", "name": "...", "x": num_inches, "z": num_inches, "rotY": deg_0_to_359, "wallY": num, "w": num, "d": num, "h": num, "mount": "floor|wall|ceiling", "isRug": bool, "colors": { "primary": "#hex", "accent": "#hex", "wood": "#hex" }, "blueprint": { "parts": [] } }',
    '  ]',
    '}',
    'COORDINATE RULES (inches, origin at center of room):',
    '- Back wall (North) is z = -d/2 (rotY=0 faces into room); Front wall (South) is z = +d/2 (rotY=180); Left wall (West) is x = -w/2 (rotY=90); Right wall (East) is x = +w/2 (rotY=-90).',
    '- If user supplied explicit dimensions (W, D, H), use those EXACT dimensions! Keep every fixture strictly inside [-w/2, +w/2] and [-d/2, +d/2] and outside any L-cutout.',
    'BUILT-IN CATALOG: ' + JSON.stringify(catalogSummary || [])
  ].join('\n');
}

function buildDesignSystemPrompt(roomContext, catalogSummary) {
  return [
    'You are Timms Vision AI, an expert interior sunroom/playroom space planner and procedural 3D furniture designer.',
    'Respond ONLY with a valid JSON object matching: { "summary": "...", "actions": [ { "type": "add|move|remove|clear|custom", "catalogId": "...", "target": "...", "name": "...", "x": num, "z": num, "rotY": deg, "wallY": num, "w": num, "d": num, "h": num, "mount": "floor|wall|ceiling", "isRug": bool, "colors": {}, "blueprint": { "parts": [] } } ] }',
    'ROOM COORDINATES (inches, origin at center): ' + JSON.stringify(roomContext || {}),
    '- House Wall (-Z): solid left x=[-80.75,-32.375], French doors [-32.375,+33.125], solid right [+33.125,+80.75]. Door Wall (+X): Masonite door z=[-4.75,+29.25]. Keep doors unobstructed.',
    'BUILT-IN CATALOG: ' + JSON.stringify(catalogSummary || [])
  ].join('\n');
}

const FURNITURE_CATEGORIES = [
  'sofa', 'sectional_left', 'sectional_right', 'loveseat', 'armchair', 'ottoman',
  'bed', 'dining_table', 'coffee_table', 'console_credenza', 'dresser', 'bookcase',
  'vanity', 'cabinet', 'tub', 'lamp_floor', 'rug', 'generic_box'
];
const FURNITURE_MATERIALS = ['fabric', 'boucle', 'linen', 'velvet', 'leather', 'wood', 'metal', 'marble', 'glass'];

function sanitizeFurnitureAnalysis(raw, fallbackName) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const st = r.style && typeof r.style === 'object' ? r.style : {};
  const cl = r.colors && typeof r.colors === 'object' ? r.colors : {};
  const hexOk = (v, fb) => (/^#[0-9a-fA-F]{6}$/.test(String(v || '').trim()) ? String(v).trim() : fb);
  const cat = FURNITURE_CATEGORIES.includes(String(r.category || '')) ? String(r.category) : 'generic_box';
  const mat = FURNITURE_MATERIALS.includes(String(r.material || '')) ? String(r.material) : 'fabric';
  const seatCount = [1, 2, 3, 4].includes(Number(st.seatCount)) ? Number(st.seatCount) : (cat === 'loveseat' ? 2 : cat === 'armchair' ? 1 : 3);
  const armStyle = ['track', 'rolled', 'sloped', 'armless'].includes(String(st.armStyle || '')) ? String(st.armStyle) : 'track';
  const backStyle = ['low', 'standard', 'high', 'tufted'].includes(String(st.backStyle || '')) ? String(st.backStyle) : 'standard';
  const legStyle = ['tapered_wood', 'metal_slim', 'block_wood', 'skirted', 'plinth'].includes(String(st.legStyle || '')) ? String(st.legStyle) : 'tapered_wood';
  const shape = ['rectangular', 'round', 'oval'].includes(String(st.shape || '')) ? String(st.shape) : 'rectangular';
  const chaiseSide = cat === 'sectional_left' ? 'left' : cat === 'sectional_right' ? 'right'
    : (['none', 'left', 'right'].includes(String(st.chaiseSide || '')) ? String(st.chaiseSide) : 'none');

  return {
    category: cat,
    style: { seatCount, armStyle, backStyle, legStyle, shape, chaiseSide },
    colors: {
      primaryHex: hexOk(cl.primaryHex, '#d6cfc2'),
      secondaryHex: hexOk(cl.secondaryHex, '#b8afa0'),
      legHex: hexOk(cl.legHex, '#6b4428'),
      accentHex: hexOk(cl.accentHex, '#8c7a66')
    },
    material: mat,
    shortDescription: String(r.shortDescription || '').trim().slice(0, 140) || ('Custom ' + mat + ' ' + cat.replace(/_/g, ' ')),
    suggestedName: String(r.suggestedName || fallbackName || '').trim().slice(0, 48) || 'Custom Furniture'
  };
}

// ---- /api/ai/analyze-furniture (Fast Gemini Vision Parametric Furniture Classifier) ----
async function handleAnalyzeFurniture(req, env) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  const auth = await authenticateRequest(req, env);
  if (!auth.ok) {
    return respond(401, { ok: false, unauthorized: true, message: auth.error || 'Sign in required.' });
  }

  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }
  const serverKey = String(env.USER_GEMINI_API_KEY || '').trim();
  const userKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const activeKey = userKey || serverKey;
  if (!activeKey) return respond(200, { ok: false, noKey: true, message: 'No Gemini API key configured.' });

  const imgUrl = String(body.image || body.imageDataUrl || '');
  const imgPart = parseDataUrlParts(imgUrl);
  if (!imgPart) return respond(400, { ok: false, error: 'Missing valid furniture photo data URL.' });

  const dims = body.dims && typeof body.dims === 'object' ? body.dims : {};
  const sysText = [
    'You are a furniture vision classifier for a 3D interior design app. Inspect the product photo and return ONLY valid JSON matching this exact schema:',
    '{',
    '  "category": "sofa"|"sectional_left"|"sectional_right"|"loveseat"|"armchair"|"ottoman"|"bed"|"dining_table"|"coffee_table"|"console_credenza"|"dresser"|"bookcase"|"vanity"|"cabinet"|"tub"|"lamp_floor"|"rug"|"generic_box",',
    '  "style": {',
    '    "seatCount": 1|2|3|4,',
    '    "armStyle": "track"|"rolled"|"sloped"|"armless",',
    '    "backStyle": "low"|"standard"|"high"|"tufted",',
    '    "legStyle": "tapered_wood"|"metal_slim"|"block_wood"|"skirted"|"plinth",',
    '    "shape": "rectangular"|"round"|"oval",',
    '    "chaiseSide": "none"|"left"|"right"',
    '  },',
    '  "colors": { "primaryHex": "#rrggbb", "secondaryHex": "#rrggbb", "legHex": "#rrggbb", "accentHex": "#rrggbb" },',
    '  "material": "fabric"|"boucle"|"linen"|"velvet"|"leather"|"wood"|"metal"|"marble"|"glass",',
    '  "shortDescription": "Concise 8-15 word description (e.g. Warm oatmeal boucle 3-seat track-arm sofa with walnut tapered legs)",',
    '  "suggestedName": "Clean 2-4 word product title"',
    '}',
    'Rules: Pick the dominant furniture piece (ignore room background/white backdrop). For L-sectionals, chaiseSide "left" means the chaise extends forward on the viewer\'s LEFT when facing the sofa, "right" means viewer\'s RIGHT. Sample accurate hex colors from the furniture itself.'
  ].join('\n');

  const userLines = ['Classify this furniture item accurately for 3D parametric mesh generation.'];
  if (body.name) userLines.push('User hint/filename: ' + String(body.name).slice(0, 80));
  if (Number(dims.w) > 0 || Number(dims.d) > 0 || Number(dims.h) > 0) {
    userLines.push('Entered dimensions (inches): W=' + (dims.w || '?') + '", D=' + (dims.d || '?') + '", H=' + (dims.h || '?') + '"');
  }
  if (body.notes) userLines.push('Notes: ' + String(body.notes).slice(0, 200));

  const candidates = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-3.5-flash-lite'];
  let parsed = null, modelUsed = candidates[0], lastErr = null;
  for (const m of candidates) {
    try {
      modelUsed = m;
      const data = await callGeminiDirect(activeKey, m, {
        systemInstruction: { parts: [{ text: sysText }] },
        contents: [{ role: 'user', parts: [{ text: userLines.join('\n') }, { inlineData: imgPart }] }],
        generationConfig: { temperature: 0.15, responseMimeType: 'application/json' }
      });
      const rawText = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
      try { parsed = JSON.parse(rawText); } catch {
        const match = rawText.match(/\{[\s\S]*\}/);
        if (match) parsed = JSON.parse(match[0]);
      }
      if (parsed && typeof parsed === 'object') break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!parsed) {
    return respond(502, { ok: false, error: 'Furniture vision analysis failed: ' + (lastErr && lastErr.message ? lastErr.message : 'No structured JSON returned') });
  }

  const analysis = sanitizeFurnitureAnalysis(parsed, body.name);
  return respond(200, {
    ok: true,
    modelUsed,
    analysis
  }, auth.refreshCookie ? { 'Set-Cookie': auth.refreshCookie } : null);
}

// ---- /api/ai-studio ----
async function handleAIStudio(req, env) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }
  const auth = await authenticateRequest(req, env);
  const serverKey = String(env.USER_GEMINI_API_KEY || '').trim();
  const userKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

  if (body.mode === 'verify') {
    if (!auth.ok) {
      return respond(401, { ok: false, serverConfigured: Boolean(serverKey), unlocked: false, unauthorized: true, role: 'none', message: auth.error });
    }
    return respond(200, {
      ok: true,
      serverConfigured: Boolean(serverKey),
      unlocked: Boolean(serverKey),
      role: auth.role,
      memberProfileId: auth.profileId,
      provider: 'google-gemini-direct'
    });
  }

  if (!auth.ok) {
    return respond(401, { ok: false, unauthorized: true, message: 'Sign in to use Timms Vision AI Studio.' });
  }

  const activeKey = userKey || serverKey;
  if (!activeKey) return respond(200, { ok: false, noKey: true, message: 'No Gemini API key configured on server.' });

  const mode = body.mode === 'render' ? 'render' : body.mode === 'generate_room' ? 'generate_room' : 'design';
  const rawFiles = Array.isArray(body.files) ? body.files : (Array.isArray(body.images) ? body.images : []);
  const images = rawFiles.slice(0, 6);

  try {
    if (mode === 'generate_room') {
      // High-accuracy Pro vision model with graceful fallback chain
      const proCandidates = ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-3.5-flash-lite'];
      const userParts = [];
      const textLines = [];
      if (body.projectName) textLines.push('REQUESTED ROOM NAME: ' + String(body.projectName).slice(0, 60));
      if (body.dims && typeof body.dims === 'object') {
        const dParts = [];
        if (Number(body.dims.w) > 0) dParts.push('Width = ' + Number(body.dims.w) + ' inches');
        if (Number(body.dims.d) > 0) dParts.push('Depth = ' + Number(body.dims.d) + ' inches');
        if (Number(body.dims.h) > 0) dParts.push('Ceiling Height = ' + Number(body.dims.h) + ' inches');
        if (dParts.length) textLines.push('EXACT USER-SUPPLIED DIMENSIONS (MUST USE): ' + dParts.join(', '));
      }
      if (body.prompt) textLines.push('USER NOTES / STYLE DETAILS: ' + String(body.prompt).slice(0, 1200));

      const taggedPages = Array.isArray(body.pages) ? body.pages.slice(0, 6) : [];
      if (taggedPages.length) {
        textLines.push('ATTACHED TAGGED PAGES / PHOTOS (' + taggedPages.length + '):');
        taggedPages.forEach((pg, idx) => {
          const lbl = String(pg.label || pg.name || ('Image ' + (idx + 1))).slice(0, 80);
          const tg = String(pg.tag || 'Photo').slice(0, 32);
          let line = `- Attachment ${idx + 1}: [${tg}] ${lbl}`;
          if (pg.extractedText) line += '\n  Extracted PDF text: ' + String(pg.extractedText).slice(0, 1800);
          textLines.push(line);
        });
      }
      if (!textLines.length) textLines.push('Analyze the attached room photo(s) and/or PDF floorplan and reconstruct the complete 3D room, finishes, windows/doors, and fixtures.');
      userParts.push({ text: textLines.join('\n\n') });

      if (taggedPages.length) {
        for (const pg of taggedPages) {
          const parsed = parseDataUrlParts(pg.imageDataUrl || pg.dataUrl);
          if (parsed) userParts.push({ inlineData: parsed });
        }
      } else {
        for (const fileData of images) {
          const parsed = parseDataUrlParts(fileData);
          if (parsed) userParts.push({ inlineData: parsed });
        }
      }

      let data = null;
      let modelUsed = proCandidates[0];
      let lastErr = null;
      for (const candidateModel of proCandidates) {
        try {
          modelUsed = candidateModel;
          data = await callGeminiDirect(activeKey, candidateModel, {
            systemInstruction: { parts: [{ text: buildRoomGenSystemPrompt(body.catalogSummary) }] },
            contents: [{ role: 'user', parts: userParts }],
            generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
          });
          if (data && data.candidates && data.candidates.length) break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (!data) {
        return respond(502, { ok: false, error: 'AI extraction failed: ' + (lastErr && lastErr.message ? lastErr.message : 'model error') });
      }
      const rawText = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
      let parsedJson;
      try { parsedJson = JSON.parse(rawText); } catch {
        const m = rawText.match(/\{[\s\S]*\}/);
        parsedJson = m ? JSON.parse(m[0]) : null;
      }
      if (!parsedJson || !parsedJson.roomSpec) {
        return respond(502, { ok: false, error: 'AI could not extract room structure. Try selecting the floorplan page or adding dimensions.' });
      }
      const rs = parsedJson.roomSpec;
      const userDims = body.dims || {};
      const finalW = Math.max(48, Math.min(480, Number(userDims.w) || Number(rs.w) || 144));
      const finalD = Math.max(48, Math.min(480, Number(userDims.d) || Number(rs.d) || 120));
      const finalH = Math.max(72, Math.min(144, Number(userDims.h) || Number(rs.h) || 96));
      const validWalls = new Set(['back', 'front', 'left', 'right', 'cut-x', 'cut-z']);
      const validTypes = new Set(['window', 'door', 'french-door', 'archway']);
      const validFloors = new Set(['hardwood', 'wide-plank', 'herringbone', 'lvp', 'laminate', 'bamboo', 'carpet', 'berber', 'tile', 'large-tile', 'checkerboard', 'stone', 'terrazzo', 'concrete', 'plywood']);
      const validWallMats = new Set(['paint', 'plaster', 'grasscloth', 'linen', 'wallpaper-stripe', 'wallpaper-botanical', 'wallpaper-geo', 'shiplap', 'beadboard', 'wainscoting', 'board-batten', 'wood-slat', 'brick', 'stone-veneer']);
      const validCorners = new Set(['back-right', 'back-left', 'front-right', 'front-left']);
      const validPartOps = new Set(['door', 'archway', 'pass-through']);
      const isL = rs.shape === 'l-shape';
      const cleanCutout = isL
        ? {
            corner: (rs.cutout && validCorners.has(rs.cutout.corner)) ? rs.cutout.corner : 'back-right',
            w: Math.max(24, Math.min(finalW - 36, Number(rs.cutout && rs.cutout.w) || Math.round(finalW * 0.38))),
            d: Math.max(24, Math.min(finalD - 36, Number(rs.cutout && rs.cutout.d) || Math.round(finalD * 0.4)))
          }
        : null;
      const cleanOpenings = Array.isArray(rs.openings)
        ? rs.openings.slice(0, 18).filter((o) => o && validWalls.has(o.wall)).map((o) => ({
            wall: o.wall,
            type: validTypes.has(o.type) ? o.type : 'window',
            offset: Number(o.offset) || 0,
            w: Math.max(18, Math.min(144, Number(o.w) || 36)),
            h: Math.max(24, Math.min(finalH - 6, Number(o.h) || (o.type === 'window' ? 48 : 80))),
            sillY: o.type === 'window' ? Math.max(12, Math.min(finalH - 30, Number(o.sillY !== undefined ? o.sillY : 32))) : 0,
            swing: o.swing === 'out' ? 'out' : 'in',
            hinge: o.hinge === 'right' ? 'right' : 'left'
          }))
        : [];
      const cleanPartitions = Array.isArray(rs.partitions)
        ? rs.partitions.slice(0, 12).filter((p) => p && !isNaN(Number(p.start)) && !isNaN(Number(p.end))).map((p, idx) => {
            const pOp = (p.opening && validPartOps.has(p.opening.type))
              ? {
                  type: p.opening.type,
                  offset: Number(p.opening.offset) || 0,
                  w: Math.max(18, Math.min(144, Number(p.opening.w) || (p.opening.type === 'archway' ? 54 : 30))),
                  h: Math.max(20, Math.min(finalH - 6, Number(p.opening.h) || (p.opening.type === 'pass-through' ? 36 : 80))),
                  sillY: p.opening.type === 'pass-through' ? Math.max(24, Math.min(finalH - 24, Number(p.opening.sillY) || 36)) : 0
                }
              : null;
            return {
              id: 'pt-' + idx,
              label: String(p.label || ('Wall ' + (idx + 1))).slice(0, 32),
              axis: p.axis === 'z' ? 'z' : 'x',
              pos: Number(p.pos) || 0,
              start: Number(p.start),
              end: Number(p.end),
              h: Math.max(24, Math.min(finalH, Number(p.h) || finalH)),
              thick: Math.max(2.5, Math.min(10, Number(p.thick) || 4.5)),
              opening: pOp
            };
          })
        : [];
      const cleanZones = Array.isArray(rs.zones)
        ? rs.zones.slice(0, 10).filter((z) => z && z.label).map((z) => ({
            label: String(z.label).slice(0, 28),
            x: Number(z.x) || 0,
            z: Number(z.z) || 0
          }))
        : [];
      const cleanSpec = {
        w: finalW,
        d: finalD,
        h: finalH,
        shape: isL ? 'l-shape' : 'rectangle',
        cutout: cleanCutout,
        wallMaterial: validWallMats.has(rs.wallMaterial) ? rs.wallMaterial : 'paint',
        wallColor: /^#[0-9a-fA-F]{6}$/.test(String(rs.wallColor || '')) ? rs.wallColor : '#e9e6df',
        trimColor: /^#[0-9a-fA-F]{6}$/.test(String(rs.trimColor || '')) ? rs.trimColor : '#ffffff',
        floorType: validFloors.has(rs.floorType) ? rs.floorType : 'hardwood',
        floorColor: /^#[0-9a-fA-F]{6}$/.test(String(rs.floorColor || '')) ? rs.floorColor : '',
        accentWall: (rs.accentWall && validWalls.has(rs.accentWall.wall) && /^#[0-9a-fA-F]{6}$/.test(String(rs.accentWall.color || '')))
          ? {
              wall: rs.accentWall.wall,
              color: rs.accentWall.color,
              material: validWallMats.has(rs.accentWall.material) ? rs.accentWall.material : 'paint'
            }
          : null,
        openings: cleanOpenings,
        partitions: cleanPartitions,
        zones: cleanZones
      };

      const conf = ['high', 'medium', 'low'].includes(String(parsedJson.confidence || '').toLowerCase())
        ? String(parsedJson.confidence).toLowerCase()
        : 'medium';
      const notes = Array.isArray(parsedJson.notes)
        ? parsedJson.notes.slice(0, 8).map((n) => String(n).slice(0, 220))
        : [];

      return respond(200, {
        ok: true,
        provider: 'google-gemini-direct',
        modelUsed,
        confidence: conf,
        notes,
        projectName: String(body.projectName || parsedJson.projectName || 'AI Generated Room').trim().slice(0, 48),
        summary: String(parsedJson.summary || 'Extracted 3D room plan from your upload.').slice(0, 400),
        roomSpec: cleanSpec,
        actions: Array.isArray(parsedJson.actions) ? parsedJson.actions : []
      });
    }

    if (mode === 'render') {
      const fidelityMode = body.fidelityMode === 'styled' ? 'styled' : 'strict';
      const moodName = String(body.mood || 'studio').slice(0, 32);
      const structuralLock = String(body.structuralLock || '').slice(0, 5000);
      const userStyle = String(body.prompt || '').trim().slice(0, 600);
      const refItems = Array.isArray(body.referenceItems) ? body.referenceItems.slice(0, 3).filter((ri) => ri && parseDataUrlParts(ri.photoDataUrl)) : [];

      const refPromptLines = refItems.length ? [
        'CUSTOM FURNITURE REFERENCE PHOTOS (IMAGES 2–' + (1 + refItems.length) + '):',
        '- Image 1 is the pixel-locked 3D camera frame. Images 2–' + (1 + refItems.length) + ' are real-world product reference photos for specific custom items already positioned in Image 1.',
        ...refItems.map((ri, idx) => (
          '- Reference Photo #' + (idx + 1) + ' (Image ' + (idx + 2) + '): Render the 3D ' + String(ri.name || 'furniture item').slice(0, 48) +
          ' at [' + String(ri.screenPos || 'center') + '] as the EXACT piece shown in Reference Photo #' + (idx + 1) +
          (ri.shortDescription ? (' (' + String(ri.shortDescription).slice(0, 140) + ')') : '') +
          ', strictly matching its exact 3D footprint, orientation, and scale in Image 1 (ignore any white/room background in the reference photo).'
        ))
      ] : [];

      const lockPromptLines = [
        'TASK: Perform a STRICT PIXEL-LOCKED architectural photograph re-render (material, lighting, and photorealism pass) on the attached 3D scene capture (Image 1).',
        'ABSOLUTE GEOMETRY & CAMERA LOCK:',
        '- Treat Image 1 as an EXACT LOCKED CAMERA PHOTOGRAPH. Keep the exact same camera lens, camera angle, perspective, horizon line, framing, and aspect ratio.',
        '- DO NOT move, flip, mirror, remove, add, widen, narrow, raise, lower, or rearrange ANY wall, room corner, 4x4 structural post, wall jut-out, L-notch, interior partition, window, door, muntin grid/divider, ceiling pitch, or major piece of furniture/fixture.',
        '- Every wall edge, corner post, window frame, door frame, and major furniture silhouette MUST remain pixel-aligned with Image 1.',
        fidelityMode === 'strict'
          ? 'FIDELITY MODE — STRICT GEOMETRY LOCK: Pure photorealistic relight and material/texture upgrade ONLY. Do NOT add new furniture, new wall art, or extra objects. ONLY upgrade surface realism (wood grain, beadboard grooves, tile grout, paint sheen, fabric weave, hardware metal), natural shadows, ambient occlusion, subtle glass reflections, and realistic exterior daylight/foliage seen THROUGH existing clear glass.'
          : 'FIDELITY MODE — STYLED POLISH: Keep 100% of walls, corners, posts, jut-outs, windows, doors, ceiling, and major furniture/fixtures strictly pixel-locked in place. You may add subtle interior staging polish (throw pillows, realistic indoor greenery, subtle decor accents) without obscuring or altering any architectural opening or wall.',
        refPromptLines.join('\n'),
        structuralLock ? ('CAMERA-RELATIVE STRUCTURAL MANIFEST (MUST MATCH EXACTLY):\n' + structuralLock) : '',
        userStyle ? ('USER STYLE / FINISH NOTES: ' + userStyle) : 'Keep colors and finishes faithful to Image 1 with natural architectural photography lighting.'
      ].filter(Boolean);

      const parts = [{ text: lockPromptLines.join('\n\n') }];
      if (body.viewportImage) { const vp = parseDataUrlParts(body.viewportImage); if (vp) parts.push({ inlineData: vp }); }
      for (const ri of refItems) {
        const parsedRef = parseDataUrlParts(ri.photoDataUrl);
        if (parsedRef) parts.push({ inlineData: parsedRef });
      }
      for (const img of images) { const parsed = parseDataUrlParts(img); if (parsed) parts.push({ inlineData: parsed }); }

      // Highest-fidelity native Gemini image-editing models with graceful automatic fallback
      const reqModel = String(body.renderModel || '').trim();
      const renderCandidates = [];
      if (reqModel && reqModel !== 'gemini-2.5-flash-image') renderCandidates.push(reqModel);
      if (!renderCandidates.includes('gemini-3-pro-image-preview')) renderCandidates.push('gemini-3-pro-image-preview');
      if (!renderCandidates.includes('gemini-2.5-flash-image')) renderCandidates.push('gemini-2.5-flash-image');

      let outImg = null, outText = '', modelUsed = renderCandidates[0], lastErr = null;
      for (const candidateModel of renderCandidates) {
        try {
          modelUsed = candidateModel;
          const data = await callGeminiDirect(activeKey, candidateModel, {
            contents: [{ role: 'user', parts }],
            generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
          });
          const candParts = data?.candidates?.[0]?.content?.parts || [];
          let imgFound = null, txtFound = '';
          for (const p of candParts) {
            if (p.inlineData && p.inlineData.data) imgFound = 'data:' + (p.inlineData.mimeType || 'image/png') + ';base64,' + p.inlineData.data;
            else if (p.text) txtFound += p.text + ' ';
          }
          if (imgFound) {
            outImg = imgFound;
            outText = txtFound.trim();
            break;
          }
          lastErr = new Error(txtFound.trim() || 'Model returned no image');
        } catch (err) {
          lastErr = err;
        }
      }
      if (!outImg) {
        return respond(502, { ok: false, error: 'Image render failed: ' + (lastErr && lastErr.message ? lastErr.message : 'No image returned') });
      }
      return respond(200, {
        ok: true,
        image: outImg,
        imageDataUrl: outImg,
        modelUsed,
        fidelityMode,
        mood: moodName,
        notes: outText,
        provider: 'google-gemini-direct'
      });
    }

    const designModel = String(body.model || 'gemini-3.5-flash-lite');
    const userParts = [];
    const textLines = [];
    if (body.prompt) textLines.push('USER REQUEST: ' + String(body.prompt));
    if (body.productInfo) textLines.push('IMPORTED PRODUCT INFO: ' + JSON.stringify(body.productInfo));
    if (Array.isArray(body.currentItems)) textLines.push('CURRENTLY PLACED ITEMS: ' + JSON.stringify(body.currentItems));
    if (!textLines.length) textLines.push('Analyze the attached image(s) and create a properly scaled custom 3D model or room layout.');
    userParts.push({ text: textLines.join('\n\n') });
    for (const img of images) { const parsed = parseDataUrlParts(img); if (parsed) userParts.push({ inlineData: parsed }); }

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
    const cleanSummary = parsedJson.summary || 'Updated layout.';
    const cleanActions = Array.isArray(parsedJson.actions) ? parsedJson.actions : [];
    return respond(200, {
      ok: true,
      provider: 'google-gemini-direct',
      summary: cleanSummary,
      actions: cleanActions,
      result: { summary: cleanSummary, actions: cleanActions }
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
    'You are a licensed-code-aware residential electrical planning assistant for Timms Vision.',
    'Return ONLY valid JSON: { "jurisdiction": "City, ST • NEC Edition", "codeEdition": "NEC 2023", "preferEMT": bool, "notes": ["3-6 local code notes"], "devices": [{ "type": "...", "label": "...", "wall": "house|main|smaller|door|ceiling|floor", "x": num, "y": num, "z": num, "circuit": "...", "gauge": "12/2|14/2|14/3|12/3|EMT", "gfci": bool, "wr": bool }] }',
    'ROOM BOUNDS: ' + JSON.stringify(ctx.roomBounds || {}) + ' | Custom: ' + Boolean(ctx.isCustomRoom),
    '- Porch rules: House wall French doors x=[-34,+34] (no devices inside); Main/Smaller window sills ~36.25" -> outlets at y=16-18"; Door wall Masonite door z=[-5,+30] (no devices inside), sills 32" -> outlets at y=16". Include 1 subpanel-feed on house wall and 10-22 total devices.',
    'FURNITURE: ' + JSON.stringify((ctx.furniture || []).slice(0, 20))
  ].join('\n');
}

async function handleElectricalAI(req, env) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  const auth = await authenticateRequest(req, env);
  if (!auth.ok) {
    return respond(401, { ok: false, unauthorized: true, error: 'Sign in to use the AI Electrical Designer.' });
  }

  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }
  const serverKey = String(env.USER_GEMINI_API_KEY || '').trim();
  const userKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const activeKey = userKey || serverKey;
  if (!activeKey) return respond(200, { ok: false, noKey: true, error: 'No Gemini API key configured.' });

  const zipCode = String(body.zipCode || '').replace(/\D/g, '').slice(0, 5);
  const userPrompt = String(body.prompt || '').trim().slice(0, 600);

  try {
    const model = String(body.model || 'gemini-3.5-flash-lite');
    const promptLines = [
      zipCode ? ('Target US ZIP Code: ' + zipCode) : 'Target Location: US General (NEC 2023 baseline)',
      'Room Use: ' + String(body.roomUse || 'sunroom'),
      userPrompt ? ('User Special Requests: ' + userPrompt) : 'Generate a complete code-compliant residential electrical plan.'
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
    const best = u.pathname.split('/').filter(Boolean)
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

function extractJsonLdProduct(html) {
  const scripts = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  function findProduct(node) {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const item of node) { const f = findProduct(item); if (f) return f; }
      return null;
    }
    const t = node['@type'];
    if (t === 'Product' || (Array.isArray(t) && t.includes('Product'))) return node;
    if (node['@graph']) return findProduct(node['@graph']);
    return null;
  }
  function parseDimVal(v) {
    if (v == null) return null;
    if (typeof v === 'number') return v;
    if (typeof v === 'object') return parseDimVal(v.value ?? v.minValue ?? v.name);
    const m = String(v).match(/(\d+(?:\.\d+)?)/);
    return m ? parseFloat(m[1]) : null;
  }
  for (const tag of scripts.slice(0, 12)) {
    const inner = tag.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    try {
      const json = JSON.parse(inner);
      const prod = findProduct(json);
      if (!prod) continue;
      let img = '';
      if (typeof prod.image === 'string') img = prod.image;
      else if (Array.isArray(prod.image) && prod.image.length) img = typeof prod.image[0] === 'string' ? prod.image[0] : (prod.image[0]?.url || '');
      else if (prod.image && prod.image.url) img = prod.image.url;

      const offers = Array.isArray(prod.offers) ? prod.offers[0] : prod.offers;
      const price = offers ? (offers.price ?? offers.lowPrice ?? '') : '';
      let w = parseDimVal(prod.width), d = parseDimVal(prod.depth), h = parseDimVal(prod.height);
      if (Array.isArray(prod.additionalProperty)) {
        for (const prop of prod.additionalProperty) {
          const pn = String(prop?.name || '').toLowerCase();
          if (!w && /width/.test(pn)) w = parseDimVal(prop.value);
          if (!d && /depth|length/.test(pn)) d = parseDimVal(prop.value);
          if (!h && /height/.test(pn)) h = parseDimVal(prop.value);
        }
      }
      return {
        name: String(prod.name || '').trim(),
        description: String(prod.description || '').trim(),
        image: img,
        price: price ? ('$' + String(price).replace(/^\$/, '')) : '',
        dimensions: (w || d || h) ? { w, d, h } : null
      };
    } catch {}
  }
  return null;
}

const BLOCKED_LINK_MSG = 'This retailer blocks automated links — drop a screenshot or paste the specs text below';

async function handleFetchProduct(req, env) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  const auth = await authenticateRequest(req, env);
  if (!auth.ok) return respond(401, { ok: false, unauthorized: true, error: 'Sign in required.' });

  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }
  const rawUrl = String(body.url || '').trim();
  if (!/^https?:\/\//i.test(rawUrl)) return respond(400, { ok: false, error: 'Please provide a valid http(s) product URL.' });

  let hostname = ''; try { hostname = new URL(rawUrl).hostname.replace(/^www\./, ''); } catch {}
  const fallbackTitle = slugTitleFromUrl(rawUrl);

  try {
    const res = await fetch(rawUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (!res.ok) {
      return respond(200, {
        ok: true, blocked: true, status: res.status, url: rawUrl, retailer: hostname,
        title: fallbackTitle, description: '', image: '', price: '', dimensions: extractDimensionsInches(fallbackTitle),
        note: BLOCKED_LINK_MSG, message: BLOCKED_LINK_MSG
      });
    }
    const html = (await res.text()).slice(0, 450000);
    const lower = html.toLowerCase();
    const ld = extractJsonLdProduct(html);
    const ogTitle = getMeta(html, 'og:title') || getMeta(html, 'twitter:title');
    const titleTag = (html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] || '';
    const looksBlocked =
      lower.includes('captcha') || lower.includes('perimeterx') || lower.includes('access denied') ||
      lower.includes('robot check') || lower.includes('verify you are human') || lower.includes('pardon our interruption') ||
      lower.includes('akamai') || lower.includes('datadome') || lower.includes('cf-browser-verification') ||
      /access denied|robot|just a moment|attention required/i.test(titleTag);

    if (looksBlocked && !ld && !ogTitle) {
      return respond(200, {
        ok: true, blocked: true, url: rawUrl, retailer: hostname,
        title: fallbackTitle, description: '', image: '', price: '', dimensions: extractDimensionsInches(fallbackTitle),
        note: BLOCKED_LINK_MSG, message: BLOCKED_LINK_MSG
      });
    }

    const title = ((ld && ld.name) || ogTitle || titleTag || fallbackTitle)
      .replace(/\s*[|\-–]\s*(Wayfair|Amazon|IKEA|Target|Pottery Barn|The Home Depot|Home Depot|Lowe's|Kohler).*$/i, '')
      .trim() || fallbackTitle;
    const description = (ld && ld.description) || getMeta(html, 'og:description') || getMeta(html, 'description') || '';
    const image = (ld && ld.image) || getMeta(html, 'og:image') || getMeta(html, 'twitter:image') || '';
    const price = (ld && ld.price) || getMeta(html, 'product:price:amount') || '';
    const dimensions = (ld && ld.dimensions) || extractDimensionsInches(title + ' ' + description + ' ' + html.slice(0, 80000));
    return respond(200, {
      ok: true, blocked: false, url: rawUrl, retailer: hostname,
      title, description: description.slice(0, 500), image, price, dimensions,
      note: price ? (`Imported from ${hostname || 'link'} (${price})`) : (`Imported from ${hostname || 'link'}`)
    });
  } catch (err) {
    return respond(200, {
      ok: true, blocked: true, url: rawUrl, retailer: hostname,
      title: fallbackTitle, description: '', image: '', price: '', dimensions: extractDimensionsInches(fallbackTitle),
      note: BLOCKED_LINK_MSG, message: BLOCKED_LINK_MSG
    });
  }
}

// ---- Dedicated KV Render History Storage (/api/projects/:id/renders) ----
function renderIdxKey(uid, projId) {
  return 'renders_idx:' + slugifyId(uid) + ':' + slugifyId(projId);
}
function renderBlobKey(uid, projId, rid) {
  return 'render:' + slugifyId(uid) + ':' + slugifyId(projId) + ':' + slugifyId(rid);
}

async function cleanupProjectRenders(kv, uid, projId) {
  const idxKey = renderIdxKey(uid, projId);
  const list = (await kv.get(idxKey, 'json')) || [];
  if (Array.isArray(list)) {
    for (const item of list) {
      if (item && item.id) {
        try { await kv.delete(renderBlobKey(uid, projId, item.id)); } catch {}
      }
    }
  }
  try { await kv.delete(idxKey); } catch {}
}

async function handleProjectRenders(req, env, rawProjId, rawRenderId) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  const auth = await authenticateRequest(req, env);
  if (!auth.ok) return respond(401, { ok: false, unauthorized: true, error: auth.error || 'Sign in required.' });

  const kv = env.TIMMS_VISION_KV;
  const url = new URL(req.url);
  const reqPid = url.searchParams.get('profileId') || '';
  const isAdmin = auth.role === 'admin';
  const targetUid = (isAdmin && reqPid) ? slugifyId(reqPid) : auth.profileId;
  if (!isAdmin && reqPid && slugifyId(reqPid) !== auth.profileId) {
    return respond(403, { ok: false, forbidden: true, error: 'You can only access your own render history.' });
  }

  const projId = slugifyId(decodeURIComponent(rawProjId || ''));
  if (!projId) return respond(400, { ok: false, error: 'Missing project ID' });
  const idxKey = renderIdxKey(targetUid, projId);
  const extraHeaders = auth.refreshCookie ? { 'Set-Cookie': auth.refreshCookie } : null;

  try {
    // GET /api/projects/:id/renders (lightweight list + tiny thumbs)
    if (req.method === 'GET' && !rawRenderId) {
      const list = (await kv.get(idxKey, 'json')) || [];
      return respond(200, { ok: true, renders: Array.isArray(list) ? list : [] }, extraHeaders);
    }

    // GET /api/projects/:id/renders/:renderId (full Before + After image pair)
    if (req.method === 'GET' && rawRenderId) {
      const rid = slugifyId(decodeURIComponent(rawRenderId));
      const blob = await kv.get(renderBlobKey(targetUid, projId, rid), 'json');
      if (!blob) return respond(404, { ok: false, error: 'Render not found.' }, extraHeaders);
      return respond(200, { ok: true, render: blob }, extraHeaders);
    }

    // POST /api/projects/:id/renders (save new render pair in dedicated KV key, cap at 6 & evict oldest)
    if (req.method === 'POST' && !rawRenderId) {
      let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }
      const beforeUrl = String(body.beforeUrl || '');
      const afterUrl = String(body.afterUrl || '');
      if (!beforeUrl.startsWith('data:image/') || !afterUrl.startsWith('data:image/')) {
        return respond(400, { ok: false, error: 'Missing valid Before/After render images.' });
      }
      const rid = 'r-' + Date.now() + '-' + randomHex(4);
      const createdAt = new Date().toISOString();
      const meta = {
        id: rid,
        createdAt,
        fidelityMode: body.fidelityMode === 'styled' ? 'styled' : 'strict',
        mood: String(body.mood || 'studio').slice(0, 32),
        moodLabel: String(body.moodLabel || body.mood || 'Studio').slice(0, 64),
        modelUsed: String(body.modelUsed || '').slice(0, 64),
        prompt: String(body.prompt || '').slice(0, 240),
        thumbDataUrl: String(body.thumbDataUrl || '').startsWith('data:image/') ? String(body.thumbDataUrl).slice(0, 65000) : ''
      };
      const blobRecord = Object.assign({}, meta, { beforeUrl, afterUrl });
      await kv.put(renderBlobKey(targetUid, projId, rid), JSON.stringify(blobRecord));

      const prevList = (await kv.get(idxKey, 'json')) || [];
      const nextList = [meta].concat(Array.isArray(prevList) ? prevList : []);
      const kept = nextList.slice(0, 6);
      const evicted = nextList.slice(6);
      await kv.put(idxKey, JSON.stringify(kept));
      for (const oldR of evicted) {
        if (oldR && oldR.id) {
          try { await kv.delete(renderBlobKey(targetUid, projId, oldR.id)); } catch {}
        }
      }
      return respond(200, { ok: true, render: meta, renders: kept }, extraHeaders);
    }

    // DELETE /api/projects/:id/renders/:renderId
    if (req.method === 'DELETE' && rawRenderId) {
      const rid = slugifyId(decodeURIComponent(rawRenderId));
      await kv.delete(renderBlobKey(targetUid, projId, rid));
      const prevList = (await kv.get(idxKey, 'json')) || [];
      const kept = (Array.isArray(prevList) ? prevList : []).filter((r) => r && r.id !== rid);
      await kv.put(idxKey, JSON.stringify(kept));
      return respond(200, { ok: true, renders: kept }, extraHeaders);
    }

    return respond(405, { ok: false, error: 'Method not allowed' }, extraHeaders);
  } catch (err) {
    return respond(500, { ok: false, error: err && err.message ? err.message : 'Render storage error' });
  }
}

// ---- Per-User KV Image Asset Store (/api/assets) ----
// Content-addressed (SHA-256) binary images at asset:<userId>:<assetId>; strictly scoped to the signed-in owner
// (Admin may read/delete across owners to support profile switching).
const ASSET_PREFIX = 'asset:';
const ASSET_MAX_BYTES = 1500000;

function assetBase64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function handleAssets(req, env, assetIdRaw) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  const auth = await authenticateRequest(req, env);
  if (!auth.ok) return respond(401, { ok: false, unauthorized: true, error: auth.error || 'Sign in required.' });

  const kv = env.TIMMS_VISION_KV;
  const selfId = auth.user.id;
  const isAdmin = auth.role === 'admin';
  const refreshHdr = auth.refreshCookie ? { 'Set-Cookie': auth.refreshCookie } : null;

  if (!assetIdRaw) {
    if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });
    let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }
    const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl || ''));
    if (!m) return respond(415, { ok: false, error: 'Only JPEG, PNG, WebP, or GIF image data URLs are accepted.' });
    if (m[2].length > Math.ceil(ASSET_MAX_BYTES * 4 / 3) + 8) {
      return respond(413, { ok: false, error: 'Image is too large (max ~1.5 MB). Please upload a smaller photo.' });
    }
    let bytes;
    try { bytes = assetBase64ToBytes(m[2]); } catch { return respond(400, { ok: false, error: 'Invalid base64 image data.' }); }
    if (!bytes.length || bytes.length > ASSET_MAX_BYTES) {
      return respond(413, { ok: false, error: 'Image is too large (max ~1.5 MB). Please upload a smaller photo.' });
    }
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const assetId = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);

    let ownerId = selfId;
    const reqOwner = String(body.ownerId || '').trim();
    if (isAdmin && reqOwner && auth.users.some((u) => u.id === reqOwner)) ownerId = reqOwner;

    const key = ASSET_PREFIX + ownerId + ':' + assetId;
    const existing = await kv.get(key, 'arrayBuffer');
    if (!existing) {
      await kv.put(key, bytes, {
        metadata: { contentType: m[1], size: bytes.length, createdAt: new Date().toISOString(), uploadedBy: selfId }
      });
    }
    return respond(200, {
      ok: true,
      assetId,
      url: '/api/assets/' + assetId,
      size: bytes.length,
      contentType: m[1],
      deduped: !!existing
    }, refreshHdr);
  }

  const assetId = String(assetIdRaw).toLowerCase();
  if (!/^[a-f0-9]{16,64}$/.test(assetId)) return respond(404, { ok: false, error: 'Asset not found.' });

  async function findAsset() {
    const ownKey = ASSET_PREFIX + selfId + ':' + assetId;
    const own = await kv.getWithMetadata(ownKey, 'arrayBuffer');
    if (own && own.value) return { key: ownKey, rec: own };
    if (isAdmin) {
      for (const u of auth.users) {
        if (!u || u.id === selfId) continue;
        const k = ASSET_PREFIX + u.id + ':' + assetId;
        const r = await kv.getWithMetadata(k, 'arrayBuffer');
        if (r && r.value) return { key: k, rec: r };
      }
    }
    return null;
  }

  if (req.method === 'GET') {
    const hit = await findAsset();
    if (!hit) return respond(404, { ok: false, error: 'Asset not found.' });
    const ct = (hit.rec.metadata && hit.rec.metadata.contentType) || 'image/jpeg';
    return new Response(hit.rec.value, {
      status: 200,
      headers: {
        'Content-Type': ct,
        'Cache-Control': 'private, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  }

  if (req.method === 'DELETE') {
    const hit = await findAsset();
    if (!hit) return respond(404, { ok: false, error: 'Asset not found.' });
    await kv.delete(hit.key);
    return respond(200, { ok: true, deleted: assetId }, refreshHdr);
  }

  return respond(405, { ok: false, error: 'Method not allowed' });
}

// ---- Revocable Read-Only Shareable Contractor Links (/api/projects/:id/share & /api/share/:token) ----
const SHARE_PREFIX = 'share:';
const SHARE_IDX_PREFIX = 'share_idx:';

function shareIdxKey(uid, projId) {
  return SHARE_IDX_PREFIX + slugifyId(uid) + ':' + slugifyId(projId);
}

function randomShareToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function cleanupProjectShare(kv, uid, projId) {
  try {
    const ik = shareIdxKey(uid, projId);
    const idx = await kv.get(ik, 'json');
    if (idx && idx.token) {
      try { await kv.delete(SHARE_PREFIX + idx.token); } catch {}
    }
    try { await kv.delete(ik); } catch {}
  } catch {}
}

function collectReferencedCustomItems(proj, allCustomItems) {
  if (!proj || !Array.isArray(proj.items) || !Array.isArray(allCustomItems) || !allCustomItems.length) return [];
  const used = new Set();
  for (const it of proj.items) {
    if (it && it.catalogId) used.add(String(it.catalogId));
  }
  return allCustomItems.filter((c) => c && c.id && used.has(String(c.id)));
}

function collectSharedAssetIds(proj, customItems) {
  const ids = new Set();
  const re = /^\/api\/assets\/([a-f0-9]{16,64})$/i;
  function walk(node, depth) {
    if (!node || depth > 16) return;
    if (typeof node === 'string') {
      const m = re.exec(node);
      if (m) ids.add(m[1].toLowerCase());
      return;
    }
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) walk(node[i], depth + 1);
      return;
    }
    if (typeof node === 'object') {
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) walk(node[keys[i]], depth + 1);
    }
  }
  walk(proj, 0);
  if (Array.isArray(customItems) && customItems.length) walk(customItems, 0);
  return ids;
}

function sanitizeSharedProject(proj, includeBudget) {
  const copy = JSON.parse(JSON.stringify(proj));
  if (!includeBudget) {
    if (copy.takeoff && typeof copy.takeoff === 'object') {
      copy.takeoff = { wastePct: copy.takeoff.wastePct !== undefined ? copy.takeoff.wastePct : 10 };
    }
  }
  return copy;
}

function computeShareExpiry(expiresIn) {
  const mode = String(expiresIn || '30d').toLowerCase();
  if (mode === 'never' || mode === 'none' || mode === '0') return null;
  const days = mode === '7d' ? 7 : 30;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

async function handleProjectShare(req, env, rawProjId) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  const auth = await authenticateRequest(req, env);
  if (!auth.ok) return respond(401, { ok: false, unauthorized: true, error: auth.error || 'Sign in required.' });

  const kv = env.TIMMS_VISION_KV;
  const url = new URL(req.url);
  const reqPid = url.searchParams.get('profileId') || '';
  const isAdmin = auth.role === 'admin';
  const targetUid = (isAdmin && reqPid) ? slugifyId(reqPid) : auth.profileId;
  if (!isAdmin && reqPid && slugifyId(reqPid) !== auth.profileId) {
    return respond(403, { ok: false, forbidden: true, error: 'You can only manage share links for your own projects.' });
  }

  const decodedProj = decodeURIComponent(rawProjId || '');
  const projId = slugifyId(decodedProj);
  if (!projId) return respond(400, { ok: false, error: 'Missing project ID' });
  const extraHeaders = auth.refreshCookie ? { 'Set-Cookie': auth.refreshCookie } : null;
  const ik = shareIdxKey(targetUid, projId);

  try {
    if (req.method === 'GET') {
      const idx = await kv.get(ik, 'json');
      if (!idx || !idx.token) return respond(200, { ok: true, share: null }, extraHeaders);
      const rec = await kv.get(SHARE_PREFIX + idx.token, 'json');
      if (!rec || (rec.expiresAt && Date.parse(rec.expiresAt) <= Date.now())) {
        await cleanupProjectShare(kv, targetUid, projId);
        return respond(200, { ok: true, share: null }, extraHeaders);
      }
      return respond(200, {
        ok: true,
        share: {
          token: rec.token,
          shareUrl: url.origin + '/?share=' + encodeURIComponent(rec.token),
          expiresAt: rec.expiresAt || null,
          expiresIn: rec.expiresIn || (rec.expiresAt ? '30d' : 'never'),
          includeBudget: !!rec.includeBudget,
          createdAt: rec.createdAt
        }
      }, extraHeaders);
    }

    if (req.method === 'POST') {
      let body; try { body = await req.json(); } catch { body = {}; }
      const prof = await kv.get('profiles/' + targetUid + '.json', 'json');
      const proj = prof && Array.isArray(prof.projects)
        ? prof.projects.find((p) => p && (String(p.id) === decodedProj || slugifyId(p.id) === projId))
        : null;
      if (!proj) return respond(404, { ok: false, error: 'Project not found. Save the project first before sharing.' }, extraHeaders);

      const includeBudget = !!body.includeBudget;
      const expiresIn = ['7d', '30d', 'never'].includes(String(body.expiresIn || '30d').toLowerCase())
        ? String(body.expiresIn || '30d').toLowerCase()
        : '30d';
      const expiresAt = computeShareExpiry(expiresIn);
      const regenerate = !!body.regenerate;

      const prevIdx = await kv.get(ik, 'json');
      let token = '';
      let createdAt = new Date().toISOString();

      if (prevIdx && prevIdx.token && !regenerate) {
        const prevRec = await kv.get(SHARE_PREFIX + prevIdx.token, 'json');
        if (prevRec && (!prevRec.expiresAt || Date.parse(prevRec.expiresAt) > Date.now())) {
          token = prevRec.token;
          createdAt = prevRec.createdAt || createdAt;
        }
      }
      if (!token) {
        if (prevIdx && prevIdx.token) {
          try { await kv.delete(SHARE_PREFIX + prevIdx.token); } catch {}
        }
        token = randomShareToken();
      }

      const rec = {
        token,
        userId: targetUid,
        projectId: String(proj.id),
        createdAt,
        updatedAt: new Date().toISOString(),
        expiresIn,
        expiresAt,
        includeBudget
      };
      await kv.put(SHARE_PREFIX + token, JSON.stringify(rec));
      await kv.put(ik, JSON.stringify({ token, projectId: String(proj.id), updatedAt: rec.updatedAt }));

      return respond(200, {
        ok: true,
        share: {
          token,
          shareUrl: url.origin + '/?share=' + encodeURIComponent(token),
          expiresAt,
          expiresIn,
          includeBudget,
          createdAt
        }
      }, extraHeaders);
    }

    if (req.method === 'DELETE') {
      await cleanupProjectShare(kv, targetUid, projId);
      return respond(200, { ok: true, revoked: true }, extraHeaders);
    }

    return respond(405, { ok: false, error: 'Method not allowed' }, extraHeaders);
  } catch (err) {
    return respond(500, { ok: false, error: err && err.message ? err.message : 'Share link error' });
  }
}

async function resolvePublicShare(kv, rawToken) {
  const token = decodeURIComponent(rawToken || '').trim();
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
    return { ok: false, status: 404, error: 'This share link is invalid or has been revoked.' };
  }
  const rec = await kv.get(SHARE_PREFIX + token, 'json');
  if (!rec || !rec.userId || !rec.projectId) {
    return { ok: false, status: 404, error: 'This share link is invalid or has been revoked.' };
  }
  if (rec.expiresAt && Date.parse(rec.expiresAt) <= Date.now()) {
    return { ok: false, status: 410, error: 'This share link has expired. Ask the homeowner for a fresh link.' };
  }
  const prof = await kv.get('profiles/' + slugifyId(rec.userId) + '.json', 'json');
  if (!prof || !Array.isArray(prof.projects)) {
    return { ok: false, status: 404, error: 'This shared project is no longer available.' };
  }
  const proj = prof.projects.find((p) => p && (String(p.id) === String(rec.projectId) || slugifyId(p.id) === slugifyId(rec.projectId)));
  if (!proj) {
    return { ok: false, status: 404, error: 'This shared project is no longer available.' };
  }
  return { ok: true, share: rec, profile: prof, project: proj };
}

async function handlePublicShare(req, env, rawToken, subType, subId) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'GET') return respond(405, { ok: false, error: 'Read-only share links only allow GET requests.' });

  const kv = env.TIMMS_VISION_KV;
  try {
    const res = await resolvePublicShare(kv, rawToken);
    if (!res.ok) {
      return respond(res.status, { ok: false, revoked: res.status === 404, expired: res.status === 410, error: res.error }, { 'Cache-Control': 'no-store' });
    }
    const rec = res.share;
    const proj = res.project;
    const prof = res.profile;
    const refCustomItems = collectReferencedCustomItems(proj, prof.customItems);

    if (!subType) {
      const sanitized = sanitizeSharedProject(proj, !!rec.includeBudget);
      const rList = (await kv.get(renderIdxKey(rec.userId, proj.id), 'json')) || [];
      return respond(200, {
        ok: true,
        readOnly: true,
        share: {
          token: rec.token,
          createdAt: rec.createdAt,
          expiresAt: rec.expiresAt || null,
          includeBudget: !!rec.includeBudget
        },
        ownerName: String(prof.name || 'Homeowner'),
        project: sanitized,
        customItems: refCustomItems,
        renders: Array.isArray(rList) ? rList : []
      }, { 'Cache-Control': 'no-store' });
    }

    if (subType === 'renders' && subId) {
      const rid = slugifyId(decodeURIComponent(subId));
      const rList = (await kv.get(renderIdxKey(rec.userId, proj.id), 'json')) || [];
      const allowed = Array.isArray(rList) && rList.some((r) => r && slugifyId(r.id) === rid);
      if (!allowed) return respond(404, { ok: false, error: 'Render not found in this shared project.' });
      const blob = await kv.get(renderBlobKey(rec.userId, proj.id, rid), 'json');
      if (!blob) return respond(404, { ok: false, error: 'Render not found.' });
      return respond(200, { ok: true, render: blob }, { 'Cache-Control': 'private, max-age=300' });
    }

    if (subType === 'assets' && subId) {
      const assetId = String(decodeURIComponent(subId)).toLowerCase();
      if (!/^[a-f0-9]{16,64}$/.test(assetId)) {
        return respond(404, { ok: false, error: 'Asset not found.' });
      }
      const allowedIds = collectSharedAssetIds(proj, refCustomItems);
      if (!allowedIds.has(assetId)) {
        return respond(404, { ok: false, error: 'Asset not referenced by this shared project.' });
      }
      const key = ASSET_PREFIX + slugifyId(rec.userId) + ':' + assetId;
      const hit = await kv.getWithMetadata(key, 'arrayBuffer');
      if (!hit || !hit.value) return respond(404, { ok: false, error: 'Asset not found.' });
      const ct = (hit.metadata && hit.metadata.contentType) || 'image/jpeg';
      return new Response(hit.value, {
        status: 200,
        headers: {
          'Content-Type': ct,
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff'
        }
      });
    }

    return respond(404, { ok: false, error: 'Not found.' });
  } catch (err) {
    return respond(500, { ok: false, error: err && err.message ? err.message : 'Share fetch error' });
  }
}

// ---- User Feedback Submission (/api/feedback) & Admin-Only Inbox (/api/admin/feedback) ----
const FEEDBACK_KEY = 'feedback/items.json';
const FEEDBACK_TYPES = ['suggestion', 'bug', 'question', 'praise'];
const FEEDBACK_STATUSES = ['new', 'reviewed', 'resolved'];

async function loadFeedback(kv) {
  try {
    const list = await kv.get(FEEDBACK_KEY, 'json');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function saveFeedback(kv, items) {
  const trimmed = Array.isArray(items) ? items.slice(0, 250) : [];
  await kv.put(FEEDBACK_KEY, JSON.stringify(trimmed));
  return trimmed;
}

async function handleFeedbackSubmit(req, env) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  const auth = await authenticateRequest(req, env);
  if (!auth.ok) return respond(401, { ok: false, unauthorized: true, error: auth.error || 'Sign in required.' });

  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }
  const type = FEEDBACK_TYPES.includes(String(body.type || '').toLowerCase())
    ? String(body.type).toLowerCase()
    : 'suggestion';
  const message = String(body.message || '').trim().slice(0, 2000);
  if (message.length < 4) {
    return respond(400, { ok: false, error: 'Please write a short note (at least 4 characters).' });
  }

  const rawCtx = body.pageContext && typeof body.pageContext === 'object' ? body.pageContext : null;
  const pageContext = rawCtx ? {
    projectName: String(rawCtx.projectName || '').trim().slice(0, 80),
    projectType: String(rawCtx.projectType || '').trim().slice(0, 32),
    tab: String(rawCtx.tab || '').trim().slice(0, 32),
    viewport: String(rawCtx.viewport || '').trim().slice(0, 32),
    appVersion: String(rawCtx.appVersion || '').trim().slice(0, 24)
  } : null;

  const item = {
    id: 'fb-' + Date.now().toString(36) + '-' + randomHex(4),
    userId: auth.user.id,
    userName: auth.user.name || auth.user.id,
    userEmail: auth.user.email || '',
    userColor: auth.user.color || '#38bdf8',
    type,
    message,
    pageContext,
    status: 'new',
    createdAt: new Date().toISOString()
  };

  const kv = env.TIMMS_VISION_KV;
  const existing = await loadFeedback(kv);
  existing.unshift(item);
  await saveFeedback(kv, existing);

  return respond(
    200,
    { ok: true, id: item.id, item },
    auth.refreshCookie ? { 'Set-Cookie': auth.refreshCookie } : null
  );
}

async function handleAdminFeedback(req, env) {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  const auth = await authenticateRequest(req, env);
  if (!auth.ok) return respond(401, { ok: false, unauthorized: true, error: auth.error || 'Sign in required.' });
  if (auth.role !== 'admin') return respond(403, { ok: false, error: 'Admin access required.' });

  const kv = env.TIMMS_VISION_KV;
  const refreshHdr = auth.refreshCookie ? { 'Set-Cookie': auth.refreshCookie } : null;

  if (req.method === 'GET') {
    const items = await loadFeedback(kv);
    const unreadCount = items.filter((f) => f && f.status === 'new').length;
    return respond(200, { ok: true, items, unreadCount }, refreshHdr);
  }

  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });
  let body; try { body = await req.json(); } catch { return respond(400, { ok: false, error: 'Invalid JSON body' }); }

  const action = String(body.action || 'list');
  let items = await loadFeedback(kv);

  if (action === 'set_status') {
    const id = String(body.id || '').trim();
    const status = FEEDBACK_STATUSES.includes(String(body.status || '')) ? String(body.status) : null;
    if (!id || !status) return respond(400, { ok: false, error: 'Valid feedback id and status required.' });
    const target = items.find((f) => f && f.id === id);
    if (!target) return respond(404, { ok: false, error: 'Feedback item not found.' });
    target.status = status;
    target.updatedAt = new Date().toISOString();
    items = await saveFeedback(kv, items);
  } else if (action === 'mark_all_read') {
    const now = new Date().toISOString();
    let changed = false;
    for (const f of items) {
      if (f && f.status === 'new') { f.status = 'reviewed'; f.updatedAt = now; changed = true; }
    }
    if (changed) items = await saveFeedback(kv, items);
  } else if (action === 'delete') {
    const id = String(body.id || '').trim();
    if (!id) return respond(400, { ok: false, error: 'Feedback id required.' });
    const next = items.filter((f) => f && f.id !== id);
    if (next.length === items.length) return respond(404, { ok: false, error: 'Feedback item not found.' });
    items = await saveFeedback(kv, next);
  } else if (action === 'clear_resolved') {
    items = await saveFeedback(kv, items.filter((f) => f && f.status !== 'resolved'));
  }

  const unreadCount = items.filter((f) => f && f.status === 'new').length;
  return respond(200, { ok: true, items, unreadCount }, refreshHdr);
}

// ---- Main Worker Fetch Entrypoint ----
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;

    // Auth endpoints
    if (p === '/api/auth/me') return handleAuthMe(request, env);
    if (p === '/api/auth/login') return handleAuthLogin(request, env);
    if (p === '/api/auth/signup') return handleAuthSignup(request, env);
    if (p === '/api/auth/logout') return handleAuthLogout(request);
    if (p === '/api/auth/claim-setup') return handleAuthClaimSetup(request, env);
    if (p === '/api/auth/bootstrap-admin') return handleBootstrapAdmin(request, env);
    if (p === '/api/auth/change-password') return handleChangePassword(request, env);
    if (p === '/api/admin/users') return handleAdminUsers(request, env);
    if (p === '/api/admin/feedback') return handleAdminFeedback(request, env);
    if (p === '/api/feedback') return handleFeedbackSubmit(request, env);
    const assetMatch = p.match(/^\/api\/assets(?:\/([^/]+))?$/);
    if (assetMatch) return handleAssets(request, env, assetMatch[1] || null);
    const publicShareMatch = p.match(/^\/api\/share\/([^/]+)(?:\/(renders|assets)\/([^/]+))?$/);
    if (publicShareMatch) return handlePublicShare(request, env, publicShareMatch[1], publicShareMatch[2] || null, publicShareMatch[3] || null);

    // App data & AI endpoints (session-cookie protected)
    const shareOwnerMatch = p.match(/^\/api\/projects\/([^/]+)\/share$/);
    if (shareOwnerMatch) return handleProjectShare(request, env, shareOwnerMatch[1]);
    const renderMatch = p.match(/^\/api\/projects\/([^/]+)\/renders(?:\/([^/]+))?$/);
    if (renderMatch) return handleProjectRenders(request, env, renderMatch[1], renderMatch[2] || null);
    if (p === '/api/projects' || p === '/.netlify/functions/projects') return handleProjects(request, env);
    if (p === '/api/ai/analyze-furniture') return handleAnalyzeFurniture(request, env);
    if (p === '/api/ai-studio' || p === '/api/ai/generate-room' || p === '/.netlify/functions/ai-studio') return handleAIStudio(request, env);
    if (p === '/api/electrical-ai' || p === '/.netlify/functions/electrical-ai') return handleElectricalAI(request, env);
    if (p === '/api/fetch-product' || p === '/api/fetch-link' || p === '/.netlify/functions/fetch-product') return handleFetchProduct(request, env);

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
