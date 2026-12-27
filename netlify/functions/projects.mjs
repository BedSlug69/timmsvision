import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';

const STORE_NAME = 'timms-vision-profiles-v1';
const INDEX_KEY = 'profiles/index.json';

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, x-app-passcode',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store'
};

function respond(status, body) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function getEnv(name) {
  try {
    if (typeof Netlify !== 'undefined' && Netlify.env && typeof Netlify.env.get === 'function') {
      const val = Netlify.env.get(name);
      if (val !== undefined) return String(val).trim();
    }
  } catch (e) {}
  return String((typeof process !== 'undefined' && process.env && process.env[name]) || '').trim();
}

function passcodeMatches(expected, provided) {
  if (!expected || !provided) return false;
  const a = crypto.createHash('sha256').update(String(expected)).digest();
  const b = crypto.createHash('sha256').update(String(provided)).digest();
  return crypto.timingSafeEqual(a, b);
}

function slugifyId(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || ('user-' + Date.now());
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
  return {
    id: meta.id,
    name: meta.name,
    color: meta.color || '#38bdf8',
    activeProjectId: proj.id,
    projects: [proj],
    customItems: [],
    updatedAt: new Date().toISOString()
  };
}

export default async (req) => {
  if (req.method === 'OPTIONS') return respond(200, { ok: true });
  if (req.method !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  let body;
  try {
    body = await req.json();
  } catch (e) {
    return respond(400, { ok: false, error: 'Invalid JSON body' });
  }

  // Enforce APP_PASSCODE server-side for cloud profile sync
  const serverPasscode = getEnv('APP_PASSCODE');
  const providedPasscode = String(req.headers.get('x-app-passcode') || body.passcode || '').trim();
  if (serverPasscode && !passcodeMatches(serverPasscode, providedPasscode)) {
    return respond(401, {
      ok: false,
      unauthorized: true,
      message: 'Access passcode required for cloud profile sync.'
    });
  }

  let store;
  try {
    store = getStore(STORE_NAME);
  } catch (err) {
    return respond(200, { ok: false, unavailable: true, error: 'Netlify Blobs unavailable in this environment.' });
  }

  const action = String(body.action || 'list_profiles');

  try {
    let index = await store.get(INDEX_KEY, { type: 'json' });
    if (!Array.isArray(index) || index.length === 0) {
      index = defaultProfileIndex();
      await store.setJSON(INDEX_KEY, index);
    }

    if (action === 'list_profiles') {
      return respond(200, { ok: true, profiles: index });
    }

    if (action === 'get_profile') {
      const pid = slugifyId(body.profileId || 'montgomery');
      const key = 'profiles/' + pid + '.json';
      let prof = await store.get(key, { type: 'json' });
      if (!prof || typeof prof !== 'object') {
        const meta = index.find((p) => p.id === pid) || {
          id: pid,
          name: String(body.name || pid).replace(/\b\w/g, (c) => c.toUpperCase()),
          color: String(body.color || '#38bdf8')
        };
        prof = makeInitialProfile(meta);
        await store.setJSON(key, prof);
        if (!index.some((p) => p.id === pid)) {
          index.push({ id: meta.id, name: meta.name, color: meta.color });
          await store.setJSON(INDEX_KEY, index);
        }
      }
      return respond(200, { ok: true, profiles: index, profile: prof });
    }

    if (action === 'save_profile') {
      const incoming = body.profile;
      if (!incoming || typeof incoming !== 'object') {
        return respond(400, { ok: false, error: 'Missing profile payload' });
      }
      const pid = slugifyId(incoming.id || body.profileId || incoming.name);
      const cleanName = String(incoming.name || pid).trim().slice(0, 40) || pid;
      const cleanColor = /^#[0-9a-fA-F]{6}$/.test(String(incoming.color || '')) ? incoming.color : '#38bdf8';
      const projects = Array.isArray(incoming.projects) && incoming.projects.length
        ? incoming.projects.slice(0, 30)
        : [defaultPorchProject()];
      const cleanProfile = {
        id: pid,
        name: cleanName,
        color: cleanColor,
        activeProjectId: String(incoming.activeProjectId || projects[0].id),
        projects,
        customItems: Array.isArray(incoming.customItems) ? incoming.customItems.slice(0, 40) : [],
        updatedAt: new Date().toISOString()
      };

      await store.setJSON('profiles/' + pid + '.json', cleanProfile);
      const existingIdx = index.findIndex((p) => p.id === pid);
      if (existingIdx >= 0) {
        index[existingIdx] = { id: pid, name: cleanName, color: cleanColor };
      } else {
        index.push({ id: pid, name: cleanName, color: cleanColor });
      }
      await store.setJSON(INDEX_KEY, index);
      return respond(200, { ok: true, profiles: index, profile: cleanProfile });
    }

    if (action === 'delete_profile') {
      const pid = slugifyId(body.profileId || '');
      if (!pid || index.length <= 1) {
        return respond(400, { ok: false, error: 'Cannot delete the last remaining profile.' });
      }
      index = index.filter((p) => p.id !== pid);
      await store.delete('profiles/' + pid + '.json');
      await store.setJSON(INDEX_KEY, index);
      return respond(200, { ok: true, profiles: index });
    }

    return respond(400, { ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return respond(500, { ok: false, error: err && err.message ? err.message : 'Cloud storage error' });
  }
};
