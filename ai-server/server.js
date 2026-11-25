'use strict';
const http = require('http');
const { URL } = require('url');

const PORT = +(process.env.PORT || 3101);
const KEY = process.env.GEMINI_API_KEY || '';
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const MODEL_FALLBACKS = (process.env.GEMINI_FALLBACKS || 'gemini-flash-lite-latest,gemini-3.1-flash-lite,gemini-3.5-flash,gemini-3.6-flash')
  .split(',').map(s => s.trim()).filter(Boolean);
const MODELS = [MODEL, ...MODEL_FALLBACKS.filter(m => m !== MODEL)];
const RATE_LIMIT = +(process.env.RATE_LIMIT || 20);
const RATE_WINDOW_MS = +(process.env.RATE_WINDOW_MS || 600000);
const MAX_CHARS = 2000;
const MAX_HISTORY = 8;

const buckets = new Map();

function clientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  if (typeof xf === 'string' && xf.trim()) return xf.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function rateOk(ip) {
  const now = Date.now();
  let b = buckets.get(ip);
  if (!b || now - b.start > RATE_WINDOW_MS) {
    b = { start: now, n: 0 };
    buckets.set(ip, b);
  }
  b.n += 1;
  return b.n <= RATE_LIMIT;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > 64 * 1024) {
        reject(Object.assign(new Error('Body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(Object.assign(new Error('Invalid JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function clip(s, n) {
  s = String(s || '').trim();
  return s.length > n ? s.slice(0, n) : s;
}

function isBusyErr(status, msg) {
  return status === 429 || status === 503 || /high demand|try again later|unavailable|overloaded/i.test(msg || '');
}

async function geminiOnce(model, system, text) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(KEY)}`;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text }] }],
    generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
  };
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (data.error && data.error.message) || ('Gemini HTTP ' + r.status);
    const err = new Error(msg);
    err.status = r.status === 429 ? 429 : (r.status === 503 ? 503 : 502);
    err.busy = isBusyErr(r.status, msg);
    throw err;
  }
  const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
  return parts.map(p => p.text || '').join('').trim();
}

async function gemini(system, userParts) {
  if (!KEY) {
    const err = new Error('GEMINI_API_KEY is not configured');
    err.status = 503;
    throw err;
  }
  const text = (userParts || []).filter(Boolean).join('\n\n') || 'Hello';
  let last = null;
  for (const model of MODELS) {
    try {
      return await geminiOnce(model, system, text);
    } catch (e) {
      last = e;
      if (!e.busy) throw e;
    }
  }
  throw last || Object.assign(new Error('AI unavailable'), { status: 503 });
}

function buildChatPrompt(message, history, context) {
  const lines = [];
  const ctx = clip(context, 12000);
  if (ctx) {
    lines.push('Planify data snapshot (from the user\'s browser — use this to answer):');
    lines.push(ctx);
    lines.push('');
  }
  if (Array.isArray(history)) {
    history.slice(-MAX_HISTORY).forEach(h => {
      if (!h || !h.role || !h.text) return;
      lines.push((h.role === 'assistant' ? 'Assistant' : 'User') + ': ' + clip(h.text, 800));
    });
  }
  lines.push('User: ' + message);
  lines.push('Assistant:');
  return lines.join('\n');
}

const CHAT_SYS = `You are Planify AI, a concise helpful assistant inside Planify (Luna Beach Club IT planning app).
A Planify data snapshot may be included with each question (purchases, tasks, projects, subscriptions).
When the user asks about their data, answer from that snapshot with concrete numbers, names, statuses, and short lists.
If something is missing from the snapshot, say so clearly. Do not invent records.
Google Calendar live events are not in the snapshot unless listed.
Keep answers short: bullets preferred. For slideshow requests, suggest Slides mode.`;

const SLIDE_SYS = `You create short presentation decks as JSON only.
Return ONLY valid JSON with this shape:
{"title":"string","slides":[{"heading":"string","bullets":["string","string"]}]}
Rules:
- 4 to 8 slides including a title-style first slide (heading = title idea, 1-2 bullets).
- Each content slide: short heading, 2-5 bullets, no markdown.
- If a Planify data snapshot is provided, ground the deck in those facts (do not invent records).
- style hints: status = status update; standup = meeting standup; free = general.`;

function parseSlides(raw) {
  let t = String(raw || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) t = t.slice(start, end + 1);
  const j = JSON.parse(t);
  if (!j || typeof j.title !== 'string' || !Array.isArray(j.slides)) throw new Error('Bad slide shape');
  const slides = j.slides.slice(0, 12).map(s => ({
    heading: clip(s.heading || 'Slide', 120),
    bullets: (Array.isArray(s.bullets) ? s.bullets : []).slice(0, 8).map(b => clip(b, 200)).filter(Boolean)
  })).filter(s => s.heading);
  if (!slides.length) throw new Error('No slides');
  return { title: clip(j.title, 160) || 'Deck', slides };
}

async function handleChat(body) {
  const message = clip(body.message, MAX_CHARS);
  if (message.length < 2) {
    const err = new Error('Type a short question first');
    err.status = 400;
    throw err;
  }
  const history = Array.isArray(body.history) ? body.history : [];
  const prompt = buildChatPrompt(message, history, body.context);
  const reply = await gemini(CHAT_SYS, [prompt]);
  if (!reply) {
    const err = new Error('Empty reply from AI');
    err.status = 502;
    throw err;
  }
  return { reply: clip(reply, 8000) };
}

async function handleSlides(body) {
  const brief = clip(body.brief, MAX_CHARS);
  if (brief.length < 2) {
    const err = new Error('Describe the deck briefly first');
    err.status = 400;
    throw err;
  }
  const style = ['status', 'standup', 'free'].includes(body.style) ? body.style : 'free';
  const ctx = clip(body.context, 12000);
  const user = (ctx ? ('Planify data snapshot:\n' + ctx + '\n\n') : '') + `style: ${style}\nbrief: ${brief}\nReturn JSON only.`;
  let raw = await gemini(SLIDE_SYS, [user]);
  try {
    return parseSlides(raw);
  } catch (e1) {
    raw = await gemini(SLIDE_SYS + '\nPrevious output was invalid. Fix and return JSON only.', [user, 'Invalid previous:\n' + clip(raw, 1500)]);
    return parseSlides(raw);
  }
}

const server = http.createServer(async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const u = new URL(req.url || '/', 'http://127.0.0.1');
  const path = u.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'GET' && (path === '/health' || path === '/api/ai/health')) {
    send(res, 200, { ok: true, model: MODEL, models: MODELS, configured: !!KEY });
    return;
  }

  const isChat = req.method === 'POST' && (path === '/chat' || path === '/api/ai/chat');
  const isSlides = req.method === 'POST' && (path === '/slides' || path === '/api/ai/slides');
  if (!isChat && !isSlides) {
    send(res, 404, { error: 'Not found' });
    return;
  }

  const ip = clientIp(req);
  if (!rateOk(ip)) {
    send(res, 429, { error: 'Too many AI requests — try again in a few minutes' });
    return;
  }

  try {
    const body = await readBody(req);
    const out = isChat ? await handleChat(body) : await handleSlides(body);
    send(res, 200, out);
  } catch (e) {
    const status = e.status || 500;
    send(res, status, { error: e.message || 'AI error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`planify-ai listening on 127.0.0.1:${PORT} model=${MODEL} key=${KEY ? 'set' : 'MISSING'}`);
});
