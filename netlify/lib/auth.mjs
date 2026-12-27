import crypto from 'node:crypto';

export function getEnv(name) {
  try {
    if (typeof Netlify !== 'undefined' && Netlify.env && typeof Netlify.env.get === 'function') {
      const val = Netlify.env.get(name);
      if (val !== undefined) return String(val).trim();
    }
  } catch (e) {}
  return String((typeof process !== 'undefined' && process.env && process.env[name]) || '').trim();
}

export function slugifyId(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function timingSafeEqualStr(expected, provided) {
  if (!expected || !provided) return false;
  const a = crypto.createHash('sha256').update(String(expected)).digest();
  const b = crypto.createHash('sha256').update(String(provided)).digest();
  return crypto.timingSafeEqual(a, b);
}

function signProfileId(secret, profileId) {
  return crypto
    .createHmac('sha256', String(secret))
    .update('timms-vision-member-v1:' + String(profileId))
    .digest('hex')
    .slice(0, 32);
}

export function mintMemberToken(secret, profileId) {
  const pid = slugifyId(profileId);
  if (!secret || !pid) return '';
  return pid + '.' + signProfileId(secret, pid);
}

export function verifyMemberToken(secret, token) {
  if (!secret || !token) return null;
  const raw = String(token).trim();
  const dot = raw.lastIndexOf('.');
  if (dot <= 0) return null;
  const pid = slugifyId(raw.slice(0, dot));
  const sig = raw.slice(dot + 1);
  if (!pid || !sig || sig.length !== 32) return null;
  const expected = signProfileId(secret, pid);
  if (!timingSafeEqualStr(expected, sig)) return null;
  return pid;
}

export function mintJoinToken(secret) {
  if (!secret) return '';
  const sig = crypto
    .createHmac('sha256', String(secret))
    .update('timms-vision-join-v1')
    .digest('hex')
    .slice(0, 32);
  return 'join.' + sig;
}

export function verifyJoinToken(secret, token) {
  if (!secret || !token) return false;
  const expected = mintJoinToken(secret);
  return timingSafeEqualStr(expected, String(token).trim());
}

export function verifyAccess(req, body) {
  const serverPasscode = getEnv('APP_PASSCODE');
  if (!serverPasscode) {
    return { ok: false, role: 'none', profileId: null, needsServerConfig: true };
  }
  const providedCode = String(req.headers.get('x-app-passcode') || (body && body.passcode) || '').trim();
  if (providedCode && timingSafeEqualStr(serverPasscode, providedCode)) {
    return { ok: true, role: 'admin', profileId: null, needsServerConfig: false };
  }
  const providedToken = String(req.headers.get('x-invite-token') || (body && body.inviteToken) || '').trim();
  if (providedToken) {
    const pid = verifyMemberToken(serverPasscode, providedToken);
    if (pid) {
      return { ok: true, role: 'member', profileId: pid, needsServerConfig: false };
    }
  }
  return { ok: false, role: 'none', profileId: null, needsServerConfig: false };
}
