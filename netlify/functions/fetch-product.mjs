import crypto from 'node:crypto';

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, x-app-passcode',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store'
};

function respond(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS
  });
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

function isBlockedHost(hostname) {
  if (!hostname) return true;
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^(fc|fd|fe80)/i.test(h)) return true;

  // Reject raw private/loopback/link-local IPv4 ranges
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const a = Number(m[1]), b = Number(m[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
  }
  return false;
}

function titleFromSlug(urlObj) {
  const parts = (urlObj.pathname || '')
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) return urlObj.hostname.replace(/^www\./i, '');

  let best = parts[parts.length - 1];
  for (let i = parts.length - 1; i >= 0; i--) {
    const seg = parts[i].replace(/\.html?$/i, '');
    if (seg.includes('-') && seg.length > best.length && !/^(pdp|product|products|dp|gp|item|furniture|p)$/i.test(seg)) {
      best = seg;
    }
  }
  best = best
    .replace(/\.html?$/i, '')
    .replace(/[-_]?[w]\d{5,}$/i, '')
    .replace(/[-_]?b0[a-z0-9]{8}$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!best) return urlObj.hostname.replace(/^www\./i, '');
  return best.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function extractKeywords(text) {
  const stop = new Set(['the', 'and', 'for', 'with', 'inch', 'inches', 'from', 'html', 'com', 'www', 'pdp', 'by', 'in', 'of', 'to', 'a', 'an']);
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stop.has(w))
    .slice(0, 14);
}

function parseDimsFromText(text) {
  const t = String(text || '');
  let m = t.match(/(\d+(?:\.\d+)?)\s*(?:"|in\.?|inches)?\s*(?:W|wide)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:"|in\.?|inches)?\s*(?:D|deep)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:"|in\.?|inches)?\s*(?:H|high|tall)?/i);
  if (m) return { w: Number(m[1]), d: Number(m[2]), h: Number(m[3]) };
  m = t.match(/\b(3|4|5|6|7|8|9|10)\s*(?:'|ft\.?|foot|feet)?\s*[x×]\s*(5|6|7|8|9|10|11|12)\s*(?:'|ft\.?|foot|feet)\b/i);
  if (m && /rug|carpet|mat/i.test(t)) return { w: Number(m[2]) * 12, d: Number(m[1]) * 12, h: 0.35 };
  const wm = t.match(/(\d+(?:\.\d+)?)\s*(?:"|in\.?|inch(?:es)?)\s*(?:w|wide|width)/i) ||
             t.match(/(?:width|wide)\s*[:=-]?\s*(\d+(?:\.\d+)?)\s*(?:"|in\.?|inch(?:es)?)/i);
  const dm = t.match(/(\d+(?:\.\d+)?)\s*(?:"|in\.?|inch(?:es)?)\s*(?:d|deep|depth)/i) ||
             t.match(/(?:depth|deep)\s*[:=-]?\s*(\d+(?:\.\d+)?)\s*(?:"|in\.?|inch(?:es)?)/i);
  const hm = t.match(/(\d+(?:\.\d+)?)\s*(?:"|in\.?|inch(?:es)?)\s*(?:h|high|tall|height)/i) ||
             t.match(/(?:height|tall|high)\s*[:=-]?\s*(\d+(?:\.\d+)?)\s*(?:"|in\.?|inch(?:es)?)/i);
  if (wm || dm || hm) {
    return {
      w: wm ? Number(wm[1]) : null,
      d: dm ? Number(dm[1]) : null,
      h: hm ? Number(hm[1]) : null
    };
  }
  return null;
}

function decodeEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function getMeta(html, name) {
  const re1 = new RegExp('<meta[^>]+(?:property|name)=["\']' + name + '["\'][^>]+content=["\']([^"\']+)["\']', 'i');
  const re2 = new RegExp('<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']' + name + '["\']', 'i');
  const m = html.match(re1) || html.match(re2);
  return m ? decodeEntities(m[1]) : '';
}

function parseJsonLd(html) {
  const out = { title: '', description: '', image: '', dimensions: null };
  const scripts = html.match(/<script[^>]+type=["\']application\/ld\+json["\'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const sc of scripts) {
    const inner = sc.replace(/^<script[^>]*>|<\/script>$/gi, '').trim();
    try {
      const data = JSON.parse(inner);
      const list = Array.isArray(data) ? data : (data['@graph'] ? data['@graph'] : [data]);
      for (const node of list) {
        if (!node || typeof node !== 'object') continue;
        if (/Product/i.test(String(node['@type'] || ''))) {
          if (!out.title && node.name) out.title = decodeEntities(node.name);
          if (!out.description && node.description) out.description = decodeEntities(node.description).slice(0, 400);
          if (!out.image && node.image) {
            out.image = Array.isArray(node.image) ? String(node.image[0] || '') : String(node.image.url || node.image || '');
          }
          const w = node.width && Number(node.width.value || node.width);
          const d = node.depth && Number(node.depth.value || node.depth);
          const h = node.height && Number(node.height.value || node.height);
          if ((w && w > 0) || (d && d > 0) || (h && h > 0)) {
            out.dimensions = { w: w || null, d: d || null, h: h || null };
          }
        }
      }
    } catch (e) {}
  }
  return out;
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

  const rawUrl = String(body.url || '').trim();
  if (!rawUrl) return respond(400, { ok: false, error: 'Missing url' });

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (e) {
    return respond(400, { ok: false, error: 'Invalid URL' });
  }

  if (parsed.protocol !== 'https:') {
    return respond(400, { ok: false, error: 'Only https:// product links are supported' });
  }
  if (isBlockedHost(parsed.hostname)) {
    return respond(400, { ok: false, error: 'Host not permitted' });
  }

  const slugTitle = titleFromSlug(parsed);
  const keywords = extractKeywords(slugTitle);
  const fallbackDims = parseDimsFromText(slugTitle);

  const serverPasscode = getEnv('APP_PASSCODE');
  const providedPasscode = String(req.headers.get('x-app-passcode') || body.passcode || '').trim();
  if (serverPasscode && !passcodeMatches(serverPasscode, providedPasscode)) {
    return respond(401, {
      ok: false,
      unauthorized: true,
      blocked: true,
      url: rawUrl,
      title: slugTitle,
      keywords,
      dimensions: fallbackDims,
      image: '',
      description: '',
      message: 'Access passcode required for live link fetch — parsed details from link slug instead.'
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    clearTimeout(timer);

    if (res.status === 403 || res.status === 429 || res.status === 503) {
      return respond(200, {
        ok: true,
        blocked: true,
        url: rawUrl,
        title: slugTitle,
        keywords,
        dimensions: fallbackDims,
        image: '',
        description: '',
        message: 'Site blocked automated fetch (HTTP ' + res.status + ') — parsed details from the link. Edit W×D×H or drop a screenshot of the product page.'
      });
    }
    if (!res.ok) {
      return respond(200, {
        ok: true,
        blocked: true,
        url: rawUrl,
        title: slugTitle,
        keywords,
        dimensions: fallbackDims,
        image: '',
        description: '',
        message: 'Could not read page (HTTP ' + res.status + ') — parsed details from the link.'
      });
    }

    const reader = res.body && res.body.getReader ? res.body.getReader() : null;
    let html = '';
    if (reader) {
      const decoder = new TextDecoder('utf-8');
      let total = 0;
      const MAX_BYTES = 512 * 1024;
      while (total < MAX_BYTES) {
        const chunk = await reader.read();
        if (chunk.done) break;
        total += chunk.value.byteLength;
        html += decoder.decode(chunk.value, { stream: true });
      }
      try { reader.cancel(); } catch (e) {}
    } else {
      html = (await res.text()).slice(0, 512 * 1024);
    }

    if (/captcha|perimeterx|cf-challenge|access denied|robot check|are you a human/i.test(html.slice(0, 20000))) {
      return respond(200, {
        ok: true,
        blocked: true,
        url: rawUrl,
        title: slugTitle,
        keywords,
        dimensions: fallbackDims,
        image: '',
        description: '',
        message: 'Site returned a bot check — parsed details from the link. Edit W×D×H or drop a screenshot of the product page.'
      });
    }

    const ld = parseJsonLd(html);
    const ogTitle = getMeta(html, 'og:title');
    const ogDesc = getMeta(html, 'og:description') || getMeta(html, 'description');
    const ogImg = getMeta(html, 'og:image');
    const tagTitle = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';

    const title = ld.title || ogTitle || decodeEntities(tagTitle).slice(0, 140) || slugTitle;
    const description = (ld.description || ogDesc || '').slice(0, 400);
    const image = ld.image || ogImg || '';
    const dimensions = ld.dimensions || parseDimsFromText(title + ' ' + description) || fallbackDims;

    return respond(200, {
      ok: true,
      blocked: false,
      url: rawUrl,
      title,
      description,
      image,
      dimensions,
      keywords: extractKeywords(title + ' ' + slugTitle)
    });
  } catch (err) {
    clearTimeout(timer);
    return respond(200, {
      ok: true,
      blocked: true,
      url: rawUrl,
      title: slugTitle,
      keywords,
      dimensions: fallbackDims,
      image: '',
      description: '',
      message: 'Could not reach product page directly — parsed details from the link. Edit W×D×H or drop a screenshot.'
    });
  }
};
