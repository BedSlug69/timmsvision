import { GoogleGenAI } from '@google/genai';
import { getEnv, verifyAccess } from '../lib/auth.mjs';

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

const VALID_TYPES = new Set([
  'gfci-20a', 'duplex-15a', 'usb-outlet', 'tv-recessed', 'floor-outlet',
  'switch-3way', 'switch-1g', 'dimmer-fan',
  'recessed-6in', 'ceiling-fan-box', 'pendant-light', 'wall-sconce', 'exterior-lantern',
  'subpanel-feed', 'junction-box'
]);

const VALID_WALLS = new Set(['house', 'main', 'smaller', 'door', 'ceiling', 'floor']);

function buildElectricalSystemPrompt(ctx) {
  return [
    'You are a licensed-code-aware residential electrical planning assistant for Timms Vision (3D sunroom / porch & custom room planner).',
    'Given the user\'s US 5-digit ZIP code, room geometry, window sills, doors, furniture, and custom notes, return ONLY a valid JSON object matching this exact schema:',
    '{',
    '  "jurisdiction": "City, ST • Adopted NEC Edition (e.g. Columbus, OH • NEC 2023)",',
    '  "codeEdition": "NEC 2023" (or applicable local/state code edition for that ZIP),',
    '  "preferEMT": boolean (true ONLY for jurisdictions requiring metal EMT conduit like Chicago 606xx / Cook County where applicable, else false),',
    '  "notes": [',
    '    "3 to 6 concise, practical code bullet points specific to this ZIP code, state amendments (e.g., NEC edition adopted, AFCI/GFCI dual-function rules, damp/WR requirements for sunrooms/porches, Title 24 dimmers in CA, EMT conduit in Chicago, permit/inspection tip)"',
    '  ],',
    '  "devices": [',
    '    {',
    '      "type": "gfci-20a" | "duplex-15a" | "usb-outlet" | "tv-recessed" | "floor-outlet" | "switch-3way" | "switch-1g" | "dimmer-fan" | "recessed-6in" | "ceiling-fan-box" | "pendant-light" | "wall-sconce" | "exterior-lantern" | "subpanel-feed" | "junction-box",',
    '      "label": "Short descriptive label",',
    '      "wall": "house" | "main" | "smaller" | "door" | "ceiling" | "floor",',
    '      "x": number_in_inches,',
    '      "y": number_in_inches_AFF,',
    '      "z": number_in_inches,',
    '      "circuit": "C1: 20A Outlets (12/2)" | "C2: 15A Lighting (14/2)" | "C3: Dedicated 20A Heater/AC (12/2)" | "C4: Exterior / Porch 20A GFCI (12/2)" | "Home Run Feed",',
    '      "gauge": "12/2" | "14/2" | "14/3" | "12/3" | "EMT",',
    '      "gfci": boolean,',
    '      "wr": boolean',
    '    }',
    '  ]',
    '}',
    '',
    'ROOM COORDINATES & OBSTACLE RULES (CRITICAL — inches, origin at room center):',
    JSON.stringify(ctx.roomBounds || {}),
    '- Room type: ' + (ctx.isCustomRoom ? 'Custom Interior Room' : 'Enclosed Porch / Sunroom (161.5" W x 141.75" D, 84" header laser line)'),
    '- Intended room use: ' + (ctx.roomUse || 'sunroom'),
    '- Wall coordinate conventions:',
    '  * wall="house": z = zHouse (back wall). For the Porch, French double doors span x=-32.375 to +33.125 — NEVER place switches or outlets inside x=[-34, +34] on house wall! Solid wall exists at x=[-78, -36] and x=[+36, +78].',
    '  * wall="main": z = zFront (front wall). For the Porch, 3 big window bays have rough sills at y=36.5" — ALWAYS place wall outlets at y=16" to 18" AFF cleanly below the window sills!',
    '  * wall="smaller": x = xLeft (left wall). For the Porch, 3 window bays have sills at y=36.25" — ALWAYS place wall outlets at y=16" to 18" AFF below sills!',
    '  * wall="door": x = xRight (right wall). For the Porch, solid jut-out is z=[-70, -47], left window bay z=[-42, -9] (sill y=32"), Masonite exterior door spans z=[-5, +30] (NEVER put devices inside door opening!), right window bay z=[+36, +68] (sill y=32"). Place outlets under windows at y=16" AFF; place exterior entry switch on latch side (z=-10 to -20 or z=+34) at y=48" AFF; exterior entry coach light at y=66" AFF beside door.',
    '  * wall="ceiling": y = ceilY - 0.6 (around 91"). Space recessed lights evenly in a symmetrical grid (e.g. 4 or 6 LED wafers) + optional center ceiling fan at (0, 0).',
    '- Always include 1 "subpanel-feed" on wall="house" (near x=-68, y=78) so wire routing has a clean home-run feed.',
    '- Follow NEC 210.52(A) (6-ft / 12-ft wall receptacle spacing), NEC 210.8(A) (GFCI for porches/sunrooms/damp locations), NEC 210.70(A) (entry switches, 3-way switches if 2 entries, exterior entry light), and NEC 314.27(C) (fan-rated ceiling box).',
    '- Keep total devices between 10 and 22 for a clean, realistic, code-compliant layout.',
    '',
    'PLACED FURNITURE (avoid burying outlets right behind tall built-ins if practical):',
    JSON.stringify((ctx.furniture || []).slice(0, 20))
  ].join('\n');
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

  const serverKey = getEnv('USER_GEMINI_API_KEY');
  const hasServerAI = Boolean(serverKey);
  const userKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const auth = verifyAccess(req, body);

  if (hasServerAI && !userKey) {
    if (auth.needsServerConfig) {
      return respond(200, { ok: false, unauthorized: true, error: 'Server APP_PASSCODE not configured.' });
    }
    if (!auth.ok) {
      return respond(401, { ok: false, unauthorized: true, error: 'Sign in with your passcode or personal invite link to use AI Electrical Designer.' });
    }
  }

  const activeKey = userKey || serverKey;
  if (!activeKey) {
    return respond(200, { ok: false, noKey: true, error: 'No Gemini API key configured.' });
  }

  const zipCode = String(body.zipCode || '').replace(/\D/g, '').slice(0, 5);
  const userPrompt = String(body.prompt || '').trim().slice(0, 600);

  // Explicitly bind to Google Gemini Developer API (0 Netlify AI Gateway credits)
  const ai = new GoogleGenAI({
    apiKey: activeKey,
    httpOptions: { baseUrl: 'https://generativelanguage.googleapis.com' }
  });

  try {
    const model = String(body.model || 'gemini-3.5-flash-lite').replace(/[^a-zA-Z0-9._-]/g, '');
    const promptLines = [
      zipCode ? ('Target US ZIP Code: ' + zipCode) : 'Target Location: US General (NEC 2023 baseline)',
      'Room Use: ' + String(body.roomUse || 'sunroom'),
      userPrompt ? ('User Special Requests: ' + userPrompt) : 'Generate a complete, practical, code-compliant residential electrical plan (outlets, switches, lighting, ceiling fan, exterior entry light if porch, and home-run feed).'
    ];

    const result = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts: [{ text: promptLines.join('\n') }] }],
      config: {
        systemInstruction: buildElectricalSystemPrompt(body),
        temperature: 0.25,
        responseMimeType: 'application/json'
      }
    });

    const rawText = (result && result.text) ? String(result.text) : '';
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (e) {
      const m = rawText.match(/\{[\s\S]*\}/);
      parsed = m ? JSON.parse(m[0]) : null;
    }

    if (!parsed || !Array.isArray(parsed.devices) || !parsed.devices.length) {
      return respond(200, { ok: false, error: 'AI returned an empty electrical layout.' });
    }

    const cleanDevices = parsed.devices.slice(0, 32).map((d) => {
      const type = VALID_TYPES.has(d && d.type) ? d.type : 'gfci-20a';
      const wall = VALID_WALLS.has(d && d.wall) ? d.wall : 'house';
      return {
        type,
        label: String((d && d.label) || type).slice(0, 48),
        wall,
        x: Number(d && d.x) || 0,
        y: (d && d.y !== undefined) ? Number(d.y) : 18,
        z: Number(d && d.z) || 0,
        circuit: String((d && d.circuit) || 'C1: 20A Outlets (12/2)').slice(0, 48),
        gauge: ['12/2', '14/2', '14/3', '12/3', 'EMT'].includes(d && d.gauge) ? d.gauge : (parsed.preferEMT ? 'EMT' : '12/2'),
        gfci: Boolean(d && d.gfci),
        wr: Boolean(d && d.wr)
      };
    });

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
    return respond(502, {
      ok: false,
      error: (err && err.message) ? err.message : 'Electrical AI request failed'
    });
  }
};
