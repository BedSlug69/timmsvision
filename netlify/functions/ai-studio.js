'use strict';

const crypto = require('crypto');

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, x-app-passcode',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store'
};

function passcodeMatches(expected, provided) {
  if (!expected || !provided) return false;
  const a = crypto.createHash('sha256').update(String(expected)).digest();
  const b = crypto.createHash('sha256').update(String(provided)).digest();
  return crypto.timingSafeEqual(a, b);
}

function respond(statusCode, body) {
  return {
    statusCode: statusCode,
    headers: JSON_HEADERS,
    body: JSON.stringify(body)
  };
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
    '      "x": number_in_inches,',
    '      "z": number_in_inches,',
    '      "rotY": degrees_0_to_359,',
    '      "wallY": number_for_wall_mount_only,',
    '      "w": number_inches, "d": number_inches, "h": number_inches,',
    '      "mount": "floor" | "wall" | "ceiling",',
    '      "isRug": boolean,',
    '      "colors": { "primary": "#hex", "accent": "#hex", "wood": "#hex", "pattern": "geometric|border|striped|jute|solid" },',
    '      "blueprint": {',
    '        "parts": [',
    '          { "shape": "box|cylinder|sphere|cone|plane", "w": num, "h": num, "d": num, "r": num, "x": num, "y": num, "z": num, "rx": deg, "ry": deg, "rz": deg, "color": "#hex", "material": "wood|fabric|matte|metal|glass|gloss", "photoFace": boolean }',
    '        ]',
    '      }',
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

function parseDataUrlParts(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

exports.handler = async function(event) {
  if (event.httpMethod === 'OPTIONS') return respond(200, { ok: true });
  if (event.httpMethod !== 'POST') return respond(405, { ok: false, error: 'Method not allowed' });

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (e) {
    return respond(400, { ok: false, error: 'Invalid JSON body' });
  }

  const envKey = (process.env.GEMINI_API_KEY || '').trim();
  const userKey = (typeof body.apiKey === 'string' ? body.apiKey.trim() : '');
  const serverPasscode = (process.env.APP_PASSCODE || '').trim();
  const hdrs = event.headers || {};
  const providedPasscode = String(hdrs['x-app-passcode'] || hdrs['X-App-Passcode'] || body.passcode || '').trim();

  // Lightweight unlock check for the UI
  if (body.mode === 'verify') {
    if (!envKey) {
      return respond(200, { ok: true, serverConfigured: false, unlocked: false });
    }
    if (!serverPasscode) {
      return respond(200, {
        ok: false,
        serverConfigured: true,
        unlocked: false,
        unauthorized: true,
        needsServerConfig: true,
        message: 'Server APP_PASSCODE is not set in Netlify environment variables yet.'
      });
    }
    if (passcodeMatches(serverPasscode, providedPasscode)) {
      return respond(200, { ok: true, serverConfigured: true, unlocked: true });
    }
    return respond(401, {
      ok: false,
      serverConfigured: true,
      unlocked: false,
      unauthorized: true,
      message: 'Invalid or missing access passcode.'
    });
  }

  // Fail-closed passcode gate whenever using the server-side GEMINI_API_KEY
  if (envKey && !userKey) {
    if (!serverPasscode) {
      return respond(200, {
        ok: false,
        unauthorized: true,
        needsServerConfig: true,
        message: 'Server APP_PASSCODE is not set in Netlify environment variables yet.'
      });
    }
    if (!providedPasscode || !passcodeMatches(serverPasscode, providedPasscode)) {
      return respond(401, {
        ok: false,
        unauthorized: true,
        message: 'Enter the Timms Vision access passcode to unlock shared Gemini AI.'
      });
    }
  }

  const apiKey = userKey || envKey;
  if (!apiKey) {
    return respond(200, { ok: false, noKey: true, message: 'No Gemini API key configured on server.' });
  }

  const mode = body.mode === 'render' ? 'render' : 'design';
  const images = Array.isArray(body.images) ? body.images.slice(0, 4) : [];

  try {
    if (mode === 'render') {
      const renderModel = String(body.renderModel || 'gemini-2.5-flash-image').replace(/[^a-zA-Z0-9._-]/g, '');
      const parts = [
        {
          text: 'Create a realistic, warm daylight architectural interior photograph of this exact sunroom/playroom porch based on the attached 3D layout snapshot. Preserve the exact window bays, wall layout, door positions, proportions, and furniture placement. Make materials look natural and lived-in (real white beadboard, wood grain, soft linen/cotton fabrics, sunlit glass reflections). User style notes: ' + String(body.prompt || 'Clean modern family sunroom and playroom with warm natural daylight.')
        }
      ];
      images.forEach(function(img) {
        const parsed = parseDataUrlParts(typeof img === 'string' ? img : (img && img.dataUrl));
        if (parsed) parts.push({ inlineData: parsed });
      });

      const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + renderModel + ':generateContent?key=' + encodeURIComponent(apiKey);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: parts }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
        })
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = (json && json.error && json.error.message) || ('Gemini API error ' + res.status);
        return respond(200, { ok: false, error: msg });
      }
      const candParts = (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts) || [];
      let imageDataUrl = '';
      let caption = '';
      for (let i = 0; i < candParts.length; i++) {
        const p = candParts[i];
        if (p.inlineData && p.inlineData.data) {
          imageDataUrl = 'data:' + (p.inlineData.mimeType || 'image/png') + ';base64,' + p.inlineData.data;
        } else if (p.text) {
          caption += p.text + ' ';
        }
      }
      if (!imageDataUrl) {
        return respond(200, {
          ok: false,
          error: 'No image returned by model ' + renderModel + '. Ensure image generation is enabled for your Gemini API key/model in Settings.'
        });
      }
      return respond(200, { ok: true, imageDataUrl: imageDataUrl, caption: caption.trim() });
    }

    // mode === 'design'
    const model = String(body.model || 'gemini-2.5-flash').replace(/[^a-zA-Z0-9._-]/g, '');
    const userText = [
      'USER REQUEST: ' + String(body.prompt || ''),
      'CURRENTLY PLACED ITEMS: ' + JSON.stringify(body.placedItems || []),
      body.productInfo ? ('LINKED PRODUCT INFO: ' + JSON.stringify(body.productInfo)) : ''
    ].filter(Boolean).join('\n\n');

    const parts = [{ text: userText }];
    images.forEach(function(img) {
      const parsed = parseDataUrlParts(typeof img === 'string' ? img : (img && img.dataUrl));
      if (parsed) parts.push({ inlineData: parsed });
    });

    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(apiKey);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildDesignSystemPrompt(body.roomContext, body.catalogSummary) }]
        },
        contents: [{ role: 'user', parts: parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4
        }
      })
    });
    const json = await res.json();
    if (!res.ok) {
      const msg = (json && json.error && json.error.message) || ('Gemini API error ' + res.status);
      return respond(200, { ok: false, error: msg });
    }
    const text = (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts && json.candidates[0].content.parts[0] && json.candidates[0].content.parts[0].text) || '{}';
    let result;
    try {
      result = JSON.parse(text);
    } catch (e) {
      return respond(200, { ok: false, error: 'Model returned invalid JSON.' });
    }
    return respond(200, { ok: true, result: result, provider: envKey ? 'netlify-env' : 'user-key' });
  } catch (err) {
    return respond(200, { ok: false, error: err && err.message ? err.message : 'AI request failed' });
  }
};
