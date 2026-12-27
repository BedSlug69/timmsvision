import { getStore } from '@netlify/blobs';
import { getEnv, slugifyId, verifyAccess, mintMemberToken } from '../lib/auth.mjs';

const STORE_NAME = 'timms-vision-profiles-v1';
const INDEX_KEY = 'profiles/index.json';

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

  const auth = verifyAccess(req, body);
  if (!auth.ok) {
    return respond(401, {
      ok: false,
      unauthorized: true,
      role: 'none',
      message: 'Valid access passcode or invite link required for cloud profiles.'
    });
  }

  let store;
  try {
    store = getStore(STORE_NAME);
  } catch (err) {
    return respond(200, { ok: false, unavailable: true, error: 'Netlify Blobs unavailable in this environment.' });
  }

  const action = String(body.action || 'list_profiles');
  const isAdmin = auth.role === 'admin';

  try {
    let index = await store.get(INDEX_KEY, { type: 'json' });
    if (!Array.isArray(index) || index.length === 0) {
      index = defaultProfileIndex();
      await store.setJSON(INDEX_KEY, index);
    }

    // If caller is a member, confirm their profile still exists (deleting profile revokes invite!)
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
      return respond(200, {
        ok: true,
        role: auth.role,
        memberProfileId: auth.profileId,
        profiles: visible
      });
    }

    if (action === 'mint_invite') {
      if (!isAdmin) {
        return respond(403, { ok: false, error: 'Admin access required to create invite links.' });
      }
      const pid = slugifyId(body.profileId || '');
      if (!pid || pid === 'montgomery') {
        return respond(400, { ok: false, error: 'Choose a non-admin member profile to invite.' });
      }
      if (!index.some((p) => p.id === pid)) {
        const cleanName = String(body.name || pid).trim().slice(0, 40) || pid;
        const cleanColor = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? body.color : '#34d399';
        const meta = { id: pid, name: cleanName, color: cleanColor };
        index.push(meta);
        await store.setJSON(INDEX_KEY, index);
        await store.setJSON('profiles/' + pid + '.json', makeInitialProfile(meta));
      }
      const token = mintMemberToken(getEnv('APP_PASSCODE'), pid);
      return respond(200, { ok: true, profileId: pid, inviteToken: token, profiles: index });
    }

    if (action === 'get_profile') {
      const requestedId = slugifyId(body.profileId || (isAdmin ? 'montgomery' : auth.profileId));
      // Strict isolation: members can ONLY access their own profile
      if (!isAdmin && requestedId !== auth.profileId) {
        return respond(403, { ok: false, forbidden: true, error: 'You can only access your own profile.' });
      }
      const pid = isAdmin ? (requestedId || 'montgomery') : auth.profileId;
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
      const visible = isAdmin ? index : index.filter((p) => p.id === auth.profileId);
      return respond(200, {
        ok: true,
        role: auth.role,
        memberProfileId: auth.profileId,
        profiles: visible,
        profile: prof
      });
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
      } else if (isAdmin) {
        index.push({ id: pid, name: cleanName, color: cleanColor });
      }
      await store.setJSON(INDEX_KEY, index);
      const visible = isAdmin ? index : index.filter((p) => p.id === auth.profileId);
      return respond(200, {
        ok: true,
        role: auth.role,
        memberProfileId: auth.profileId,
        profiles: visible,
        profile: cleanProfile
      });
    }

    if (action === 'delete_profile') {
      if (!isAdmin) {
        return respond(403, { ok: false, forbidden: true, error: 'Admin access required to delete profiles.' });
      }
      const pid = slugifyId(body.profileId || '');
      if (!pid || pid === 'montgomery' || index.length <= 1) {
        return respond(400, { ok: false, error: 'Cannot delete the primary admin profile.' });
      }
      index = index.filter((p) => p.id !== pid);
      await store.delete('profiles/' + pid + '.json');
      await store.setJSON(INDEX_KEY, index);
      return respond(200, { ok: true, role: auth.role, profiles: index });
    }

    return respond(400, { ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return respond(500, { ok: false, error: err && err.message ? err.message : 'Cloud storage error' });
  }
};
