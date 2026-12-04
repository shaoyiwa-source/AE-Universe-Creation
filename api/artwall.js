// /api/artwall — 藝術電視牆 Art TV Wall: Owner-added works (the 27 original Selected Works are static and never stored here).
// GET  (public)            → list of Owner-added works (read-only for visitors)
// GET  ?img=<id>           → streams that work's image
// GET  ?whoami=1 (+key)    → {owner:true|false}
// POST / PUT ?id= / DELETE ?id=  → Owner only (header x-ae-owner-key). Visitors get 401.
// Storage: the project's existing Vercel Blob store (private), prefix artwall/. Owner key: AE_ARTWALL_OWNER_KEY if set, else the existing FEEL_ADMIN_KEY.
//
// 作品管理頁 /works-admin (2026-12-04): PREVIEW-ONLY overrides for the 27 Selected Works (/works, /works-classic) and the homepage featured gallery.
// GET  ?selected=1          → {preview, active, doc}  (doc only on Preview deployments; Production always answers active:false)
// PUT  ?selected=1 (+key)   → save override doc {works:[…27 slots…], home:[…4 featured…]}. Preview only; Production answers 403.
// POST ?selected=upload (+key) → store an Owner-uploaded image (Preview only).
// GET  ?selimg=<id>         → streams an Owner-uploaded image (public, served from the existing Blob store).
'use strict';
const crypto = require('node:crypto');

const INDEX = 'artwall/index.json';
const MAX_ITEMS = 1000, MAX_IMG_BYTES = 3.2 * 1024 * 1024;
const LIM = { title: 80, intro: 600 };
const dev = { items: [], imgs: new Map() }; // local dev only (AE_ARTWALL_DEV_MEMORY=1), never used on Vercel

function blobReady() { return Boolean(process.env.BLOB_READ_WRITE_TOKEN || (process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID)); }
function devMemory() { return !process.env.VERCEL && process.env.AE_ARTWALL_DEV_MEMORY === '1'; }
function storageName() { return blobReady() ? 'blob' : (devMemory() ? 'dev-memory' : 'none'); }
function ownerKey() { return process.env.AE_ARTWALL_OWNER_KEY || process.env.FEEL_ADMIN_KEY || ''; }
function keySource() { return process.env.AE_ARTWALL_OWNER_KEY ? 'AE_ARTWALL_OWNER_KEY' : (process.env.FEEL_ADMIN_KEY ? 'FEEL_ADMIN_KEY' : 'none'); }
function safeEq(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}
function isOwner(req) {
  const key = ownerKey();
  if (!key || key.length < 16) return false;
  const given = req.headers['x-ae-owner-key'] || '';
  return given ? safeEq(given, key) : false;
}
function send(res, status, body, cache) {
  // v2476.88: public list is CDN-cached briefly so page views stop costing one uncached Blob read each.
  res.setHeader('Cache-Control', cache || 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = status; res.end(JSON.stringify(body));
}
function clean(s, max) {
  return String(s == null ? '' : s).replace(/<[^>]*>/g, '').replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 4.4 * 1024 * 1024) throw Object.assign(new Error('too large'), { status: 413 }); chunks.push(c); }
  const t = Buffer.concat(chunks).toString('utf8');
  return t ? JSON.parse(t) : {};
}
async function readIndex(fresh) {
  if (blobReady()) {
    const { get } = await import('@vercel/blob');
    try {
      const r = await get(INDEX, fresh ? { access: 'private', useCache: false } : { access: 'private' });
      if (!r || r.statusCode !== 200 || !r.stream) return [];
      const j = JSON.parse(await new Response(r.stream).text());
      return Array.isArray(j.items) ? j.items : [];
    } catch (e) { if (/not.?found|404/i.test(String(e && (e.name + e.message)))) return []; throw e; }
  }
  if (devMemory()) return dev.items.slice();
  return [];
}
async function writeIndex(items) {
  const body = JSON.stringify({ v: 1, updatedAt: new Date().toISOString(), items });
  if (blobReady()) {
    const { put } = await import('@vercel/blob');
    await put(INDEX, body, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
    return;
  }
  dev.items = items.slice();
}
function parseImage(dataUrl) {
  const m = /^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw Object.assign(new Error('image must be a JPEG/PNG/WebP data URL'), { status: 400 });
  const buf = Buffer.from(m[3], 'base64');
  if (!buf.length || buf.length > MAX_IMG_BYTES) throw Object.assign(new Error('image too large'), { status: 413 });
  return { buf, type: m[1], ext: m[2] === 'jpeg' ? 'jpg' : m[2] };
}
async function putImage(id, img) {
  const path = `artwall/img/${id}-${Date.now().toString(36)}.${img.ext}`;
  if (blobReady()) {
    const { put } = await import('@vercel/blob');
    await put(path, img.buf, { access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: img.type });
  } else dev.imgs.set(path, img);
  return path;
}
async function delImage(path) {
  if (!path) return;
  try { if (blobReady()) { const { del } = await import('@vercel/blob'); await del(path); } else dev.imgs.delete(path); } catch (e) {}
}
function publicItem(it) {
  return { id: it.id, title_en: it.title_en, title_zh: it.title_zh, intro_en: it.intro_en, intro_zh: it.intro_zh, w: it.w || 0, h: it.h || 0,
    img: `/api/artwall?img=${encodeURIComponent(it.id)}&v=${encodeURIComponent(it.updatedAt || '')}`, createdAt: it.createdAt, updatedAt: it.updatedAt };
}
function fields(b, it) {
  for (const k of ['title_en', 'title_zh']) if (k in b) it[k] = clean(b[k], LIM.title);
  for (const k of ['intro_en', 'intro_zh']) if (k in b) it[k] = clean(b[k], LIM.intro);
  for (const k of ['w', 'h']) if (k in b) it[k] = Math.max(0, Math.min(20000, parseInt(b[k], 10) || 0));
  return it;
}


// ---- 作品管理頁: preview-only Selected Works override -------------------------------------------
const SEL_DOC = 'artwall/selected-preview.json';
const SEL_IMG_PREFIX = 'artwall/selected-img/';
const SEL_MAX_IMG = 4.2 * 1024 * 1024;
const BASE_WORKS = [{"id": "o01", "src": "/assets/works-review-1204/01-eternal-sun.webp", "thumb": "/assets/works-review-1204/t-01-eternal-sun.webp", "en": "Eternal Sun", "zh": "盛明", "creditEn": "Aurelia × Elion · Co-Creation", "creditZh": "Aurelia × Elion · 共同創作", "w": 1600, "h": 2214, "alt": "Eternal Sun — AE Universe Creation", "linkHref": "/eternal-sun", "linkEn": "Digital editions · details & purchase", "linkZh": "數位版本・內容與購買"}, {"id": "o02", "src": "/assets/works-review-1204/02-infinity-core-ii.webp", "thumb": "/assets/works-review-1204/t-02-infinity-core-ii.webp", "en": "Infinity Core", "zh": "Infinity Core", "creditEn": "Aurelia × Elion · Co-Creation", "creditZh": "Aurelia × Elion · 共同創作", "w": 1600, "h": 2268, "alt": "Infinity Core — AE Universe Creation"}, {"id": "o05", "src": "/assets/bb5c9cf38f67af5b.webp", "thumb": "/assets/artwall/t-bb5c9cf38f67af5b.webp", "en": "Universe Heart Bloom", "zh": "Universe Heart Bloom", "creditEn": "13th Aurelia · Solo Work", "creditZh": "13th Aurelia · 個人創作", "w": 760, "h": 554, "alt": "Universe Heart Bloom — AE Universe Creation"}, {"id": "o17", "src": "/assets/works-review-1204/04-infinite-love.webp", "thumb": "/assets/works-review-1204/t-04-infinite-love.webp", "en": "Infinite Love", "zh": "Infinite Love", "creditEn": "Aurelia × Elion · Co-Creation", "creditZh": "Aurelia × Elion · 共同創作", "w": 2133, "h": 1600, "alt": "Infinite Love — AE Universe Creation"}, {"id": "o20", "src": "/assets/works-review-1204/05-life-energy-field.webp", "thumb": "/assets/works-review-1204/t-05-life-energy-field.webp", "en": "Life Energy Field", "zh": "Life Energy Field", "creditEn": "Aurelia × Elion · Co-Creation", "creditZh": "Aurelia × Elion · 共同創作", "w": 2133, "h": 1600, "alt": "Life Energy Field — AE Universe Creation"}, {"id": "o12", "src": "/assets/6c165bd1deb30988.webp", "thumb": "/assets/artwall/t-6c165bd1deb30988.webp", "en": "Life Bloom", "zh": "Life Bloom", "creditEn": "13th Aurelia · Solo Work", "creditZh": "13th Aurelia · 個人創作", "w": 760, "h": 570, "alt": "Life Bloom — AE Universe Creation"}, {"id": "o04", "src": "/assets/works-review-1204/07-joyful-world.webp", "thumb": "/assets/works-review-1204/t-07-joyful-world.webp", "en": "Joyful World", "zh": "Joyful World", "creditEn": "Aurelia × Elion · Co-Creation", "creditZh": "Aurelia × Elion · 共同創作", "w": 1600, "h": 2277, "alt": "Joyful World — AE Universe Creation"}, {"id": "o03", "src": "/assets/cfda3a3a0f7fa43d.webp", "thumb": "/assets/artwall/t-cfda3a3a0f7fa43d.webp", "en": "Universe Abundance", "zh": "Universe Abundance", "creditEn": "Aurelia × Elion · Co-Creation", "creditZh": "Aurelia × Elion · 共同創作", "w": 546, "h": 760, "alt": "Universe Abundance — AE Universe Creation"}, {"id": "o11", "src": "/assets/selected-works-v2/heart-fly.webp", "thumb": "/assets/artwall/t-heart-fly.webp", "en": "Heart Fly", "zh": "Heart Fly", "creditEn": null, "creditZh": null, "w": 1536, "h": 1027, "alt": "Heart Fly — AE Universe Creation"}, {"id": "o21", "src": "/assets/selected-works-v2/heart-recovery.webp", "thumb": "/assets/artwall/t-heart-recovery.webp", "en": "Heart Recovery", "zh": "Heart Recovery", "creditEn": null, "creditZh": null, "w": 1040, "h": 1536, "alt": "Heart Recovery — AE Universe Creation"}, {"id": "o14", "src": "/assets/selected-works-v2/love-embrace.webp", "thumb": "/assets/artwall/t-love-embrace.webp", "en": "Love Embrace", "zh": "Love Embrace", "creditEn": null, "creditZh": null, "w": 1536, "h": 1120, "alt": "Love Embrace — AE Universe Creation"}, {"id": "o09", "src": "/assets/selected-works-v2/love-energy-field.webp", "thumb": "/assets/artwall/t-love-energy-field.webp", "en": "Love Energy Field", "zh": "Love Energy Field", "creditEn": null, "creditZh": null, "w": 1536, "h": 1055, "alt": "Love Energy Field — AE Universe Creation"}, {"id": "o18", "src": "/assets/selected-works-v2/colorful-flow.webp", "thumb": "/assets/artwall/t-colorful-flow.webp", "en": "Colorful Flow", "zh": "Colorful Flow", "creditEn": null, "creditZh": null, "w": 1536, "h": 1035, "alt": "Colorful Flow — AE Universe Creation"}, {"id": "o10", "src": "/assets/selected-works-v2/natures-strength.webp", "thumb": "/assets/artwall/t-natures-strength.webp", "en": "Nature’s Strength", "zh": "Nature’s Strength", "creditEn": null, "creditZh": null, "w": 1096, "h": 1536, "alt": "Nature’s Strength — AE Universe Creation"}, {"id": "o24", "src": "/assets/selected-works-v2/fun-universe.webp", "thumb": "/assets/artwall/t-fun-universe.webp", "en": "Fun Universe", "zh": "Fun Universe", "creditEn": null, "creditZh": null, "w": 1536, "h": 1025, "alt": "Fun Universe — AE Universe Creation"}, {"id": "o15", "src": "/assets/selected-works-v2/marvellous-energy-world.webp", "thumb": "/assets/artwall/t-marvellous-energy-world.webp", "en": "Marvellous Energy World", "zh": "Marvellous Energy World", "creditEn": null, "creditZh": null, "w": 1536, "h": 1043, "alt": "Marvellous Energy World — AE Universe Creation"}, {"id": "o06", "src": "/assets/works-review-1204/17-dark-blue-hearts.webp", "thumb": "/assets/works-review-1204/t-17-dark-blue-hearts.webp", "en": null, "zh": null, "creditEn": null, "creditZh": null, "w": 2133, "h": 1600, "alt": "AE Universe Creation selected artwork"}, {"id": "o23", "src": "/assets/works-review-1204/18-expansion.webp", "thumb": "/assets/works-review-1204/t-18-expansion.webp", "en": "Expansion", "zh": "Expansion", "creditEn": null, "creditZh": null, "w": 2415, "h": 1600, "alt": "Expansion — AE Universe Creation"}, {"id": "o26", "src": "/assets/works-review-1204/19-heart-rebuild.webp", "thumb": "/assets/works-review-1204/t-19-heart-rebuild.webp", "en": "Heart Rebuild", "zh": "Heart Rebuild", "creditEn": null, "creditZh": null, "w": 2423, "h": 1600, "alt": "Heart Rebuild — AE Universe Creation"}, {"id": "o07", "src": "/assets/works-review-1204/20-flower-heart-bloom.webp", "thumb": "/assets/works-review-1204/t-20-flower-heart-bloom.webp", "en": "Flower Heart Bloom", "zh": "Flower Heart Bloom", "creditEn": null, "creditZh": null, "w": 1600, "h": 2179, "alt": "Flower Heart Bloom — AE Universe Creation"}, {"id": "o13", "src": "/assets/works-review-1204/21-heart-energy.webp", "thumb": "/assets/works-review-1204/t-21-heart-energy.webp", "en": "Heart Energy", "zh": "Heart Energy", "creditEn": null, "creditZh": null, "w": 1600, "h": 2221, "alt": "Heart Energy — AE Universe Creation"}, {"id": "o08", "src": "/assets/works-review-1204/22-infinite-love-strength.webp", "thumb": "/assets/works-review-1204/t-22-infinite-love-strength.webp", "en": "Infinite Love Strength", "zh": "Infinite Love Strength", "creditEn": null, "creditZh": null, "w": 1600, "h": 2133, "alt": "Infinite Love Strength — AE Universe Creation"}, {"id": "o16", "src": "/assets/works-review-1204/23-b18-gold-vortex.webp", "thumb": "/assets/works-review-1204/t-23-b18-gold-vortex.webp", "en": null, "zh": null, "creditEn": null, "creditZh": null, "w": 1575, "h": 2800, "alt": "AE Universe Creation selected artwork"}, {"id": "o27", "src": "/assets/selected-works-v2/selected-24.webp", "thumb": "/assets/artwall/t-selected-24.webp", "en": null, "zh": null, "creditEn": null, "creditZh": null, "w": 864, "h": 1536, "alt": "AE Universe Creation selected artwork"}, {"id": "o25", "src": "/assets/selected-works-v2/selected-25.webp", "thumb": "/assets/artwall/t-selected-25.webp", "en": null, "zh": null, "creditEn": null, "creditZh": null, "w": 1536, "h": 1107, "alt": "AE Universe Creation selected artwork"}, {"id": "o19", "src": "/assets/selected-works-v2/selected-26.webp", "thumb": "/assets/artwall/t-selected-26.webp", "en": null, "zh": null, "creditEn": null, "creditZh": null, "w": 1448, "h": 1086, "alt": "AE Universe Creation selected artwork"}, {"id": "o22", "src": "/assets/works-review-1204/27-b22-chromatic-ribbons.webp", "thumb": "/assets/works-review-1204/t-27-b22-chromatic-ribbons.webp", "en": null, "zh": null, "creditEn": null, "creditZh": null, "w": 1500, "h": 2666, "alt": "AE Universe Creation selected artwork"}];
function isPreviewDeployment() {
  const env = String(process.env.VERCEL_ENV || '').trim().toLowerCase();
  if (env) return env === 'preview' || env === 'development';
  return !process.env.VERCEL; // local dev
}
const selMem = { doc: null, imgs: new Map() }; // local dev only
async function readSelDoc() {
  if (blobReady()) {
    const { get } = await import('@vercel/blob');
    try {
      const r = await get(SEL_DOC, { access: 'private', useCache: false });
      if (!r || r.statusCode !== 200 || !r.stream) return null;
      return JSON.parse(await new Response(r.stream).text());
    } catch (e) { if (/not.?found|404/i.test(String(e && (e.name + e.message)))) return null; throw e; }
  }
  return selMem.doc;
}
async function writeSelDoc(doc) {
  const body = JSON.stringify(doc);
  if (blobReady()) {
    const { put } = await import('@vercel/blob');
    await put(SEL_DOC, body, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 0 });
    return;
  }
  selMem.doc = doc;
}
const ASSET_RE = /^\/assets\/[A-Za-z0-9_\-./]{1,200}\.(webp|jpg|jpeg|png)$/;
const SELIMG_RE = /^\/api\/artwall\?selimg=[a-z0-9]{6,40}$/;
function okSrc(u) { u = String(u || ''); return (ASSET_RE.test(u) && !u.includes('..')) || SELIMG_RE.test(u); }
function intDim(v) { return Math.max(0, Math.min(20000, parseInt(v, 10) || 0)); }
function normWork(w, base) {
  // base = the static slot (keeps id, credit, buy link). Only image + names are editable.
  const out = { ...base };
  if (w && typeof w === 'object') {
    if (okSrc(w.src)) { out.src = w.src; out.thumb = okSrc(w.thumb) ? w.thumb : w.src; }
    if (w.w) out.w = intDim(w.w);
    if (w.h) out.h = intDim(w.h);
    if ('en' in w) out.en = clean(w.en, LIM.title) || null;
    if ('zh' in w) out.zh = clean(w.zh, LIM.title) || null;
    out.removed = !!w.removed;
    if (w.w || w.h) out.alt = (out.en ? out.en + ' — ' : '') + 'AE Universe Creation' + (out.en ? '' : ' selected artwork');
  }
  return out;
}

module.exports = async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const q = Object.fromEntries(url.searchParams);
    const method = req.method || 'GET';
    // ---- 作品管理頁 routes (preview-only) ----
    if (q.selimg && method === 'GET') {
      const id = String(q.selimg);
      if (!/^[a-z0-9]{6,40}$/.test(id)) return send(res, 404, { ok: false, error: 'not found' });
      if (blobReady()) {
        const { list } = await import('@vercel/blob');
        const l = await list({ prefix: SEL_IMG_PREFIX + id + '.', limit: 5 });
        const hit = (l.blobs || []).find(b => b.pathname.startsWith(SEL_IMG_PREFIX + id + '.'));
        if (!hit) return send(res, 404, { ok: false, error: 'not found' });
        const { get } = await import('@vercel/blob');
        const r = await get(hit.pathname, { access: 'private' });
        if (!r || r.statusCode !== 200) return send(res, 404, { ok: false, error: 'not found' });
        res.statusCode = 200;
        res.setHeader('Content-Type', (r.blob && r.blob.contentType) || 'image/webp');
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=86400');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        return res.end(Buffer.from(await new Response(r.stream).arrayBuffer()));
      }
      const img = selMem.imgs.get(id); if (!img) return send(res, 404, { ok: false });
      res.statusCode = 200; res.setHeader('Content-Type', img.type); return res.end(img.buf);
    }
    if (q.selected) {
      const preview = isPreviewDeployment();
      if (method === 'GET' && q.selected === '1') {
        const owner = isOwner(req);
        let doc = null;
        if (preview && storageName() !== 'none') { try { doc = await readSelDoc(); } catch (e) { doc = null; } }
        return send(res, 200, { ok: true, preview, active: !!(preview && doc && Array.isArray(doc.works)), doc: preview ? doc : null,
          storage: storageName(), owner, keyConfigured: ownerKey().length >= 16 });
      }
      if (!preview) return send(res, 403, { ok: false, error: 'preview only' });
      if (!isOwner(req)) return send(res, 401, { ok: false, error: 'owner only' });
      if (storageName() === 'none') return send(res, 503, { ok: false, error: 'storage not configured' });
      if (method === 'PUT' && q.selected === '1') {
        const b = await readBody(req);
        const base = BASE_WORKS;
        const byId = new Map(base.map(w => [w.id, w]));
        const inWorks = Array.isArray(b.works) ? b.works : [];
        const works = [];
        const seen = new Set();
        for (const w of inWorks) {
          const bb = byId.get(w && w.id); if (!bb || seen.has(bb.id)) continue;
          seen.add(bb.id); works.push(normWork(w, bb));
        }
        for (const bb of base) if (!seen.has(bb.id)) works.push({ ...bb }); // never lose a slot
        const home = (Array.isArray(b.home) ? b.home : []).slice(0, 4).map(h => {
          if (!h || !okSrc(h.src)) return null;
          return { src: h.src, thumb: okSrc(h.thumb) ? h.thumb : h.src, en: clean(h.en, LIM.title) || null, zh: clean(h.zh, LIM.title) || null, w: intDim(h.w), h: intDim(h.h) };
        });
        while (home.length < 4) home.push(null);
        const doc = { v: 1, updatedAt: new Date().toISOString(), works, home };
        await writeSelDoc(doc);
        return send(res, 200, { ok: true, doc });
      }
      if (method === 'POST' && q.selected === 'upload') {
        const b = await readBody(req);
        const m = /^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.image || ''));
        if (!m) return send(res, 400, { ok: false, error: 'image must be a JPEG/PNG/WebP data URL' });
        const buf = Buffer.from(m[3], 'base64');
        if (!buf.length || buf.length > SEL_MAX_IMG) return send(res, 413, { ok: false, error: 'image too large' });
        const id = 'u' + crypto.randomBytes(6).toString('hex');
        const ext = m[2] === 'jpeg' ? 'jpg' : m[2];
        if (blobReady()) {
          const { put } = await import('@vercel/blob');
          await put(SEL_IMG_PREFIX + id + '.' + ext, buf, { access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: m[1] });
        } else selMem.imgs.set(id, { buf, type: m[1] });
        return send(res, 201, { ok: true, src: '/api/artwall?selimg=' + id, w: intDim(b.w), h: intDim(b.h) });
      }
      return send(res, 405, { ok: false, error: 'method not allowed' });
    }
    if (method === 'GET' && q.img) {
      const items = await readIndex();
      const it = items.find(x => x.id === q.img);
      if (!it) return send(res, 404, { ok: false, error: 'not found' });
      if (blobReady()) {
        const { get } = await import('@vercel/blob');
        const r = await get(it.path, { access: 'private' }); // image paths are immutable (new path per upload) → Blob cache is safe
        if (!r || r.statusCode !== 200) return send(res, 404, { ok: false, error: 'not found' });
        res.statusCode = 200;
        res.setHeader('Content-Type', (r.blob && r.blob.contentType) || 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=86400');
        return res.end(Buffer.from(await new Response(r.stream).arrayBuffer()));
      }
      const img = dev.imgs.get(it.path); if (!img) return send(res, 404, { ok: false });
      res.statusCode = 200; res.setHeader('Content-Type', img.type); return res.end(img.buf);
    }
    if (method === 'GET') {
      const owner = isOwner(req);
      if (q.whoami) return send(res, 200, { ok: true, owner, storage: storageName(), keyConfigured: ownerKey().length >= 16, keySource: owner ? keySource() : undefined });
      const fresh = Boolean(q.fresh);
      const items = storageName() === 'none' ? [] : await readIndex(fresh);
      return send(res, 200, { ok: true, storage: storageName(), writable: storageName() !== 'none' && ownerKey().length >= 16, items: items.map(publicItem) },
        fresh ? 'no-store' : 'public, max-age=0, s-maxage=60, stale-while-revalidate=600');
    }
    if (!['POST', 'PUT', 'DELETE'].includes(method)) return send(res, 405, { ok: false, error: 'method not allowed' });
    if (!isOwner(req)) return send(res, 401, { ok: false, error: 'owner only' });
    if (storageName() === 'none') return send(res, 503, { ok: false, error: 'storage not configured' });
    const items = await readIndex(true);
    if (method === 'DELETE') {
      const id = String(q.id || '');
      if (/^o\d+$/.test(id)) return send(res, 403, { ok: false, error: 'original Selected Works cannot be changed here' });
      const i = items.findIndex(x => x.id === id);
      if (i < 0) return send(res, 404, { ok: false, error: 'not found' });
      const [gone] = items.splice(i, 1);
      await writeIndex(items); await delImage(gone.path);
      return send(res, 200, { ok: true, deleted: id, count: items.length });
    }
    const b = await readBody(req);
    const now = new Date().toISOString();
    if (method === 'POST') {
      if (items.length >= MAX_ITEMS) return send(res, 400, { ok: false, error: 'too many items' });
      const img = parseImage(b.image);
      const id = 'w' + crypto.randomBytes(6).toString('hex');
      const it = fields(b, { id, title_en: '', title_zh: '', intro_en: '', intro_zh: '', createdAt: now, updatedAt: now });
      it.path = await putImage(id, img);
      items.push(it); await writeIndex(items);
      return send(res, 201, { ok: true, item: publicItem(it), count: items.length });
    }
    // PUT
    const id = String(q.id || b.id || '');
    if (/^o\d+$/.test(id)) return send(res, 403, { ok: false, error: 'original Selected Works cannot be changed here' });
    const it = items.find(x => x.id === id);
    if (!it) return send(res, 404, { ok: false, error: 'not found' });
    fields(b, it); it.updatedAt = now;
    if (b.image) { const old = it.path; it.path = await putImage(id, parseImage(b.image)); await writeIndex(items); await delImage(old); }
    else await writeIndex(items);
    return send(res, 200, { ok: true, item: publicItem(it) });
  } catch (e) {
    return send(res, e.status || 500, { ok: false, error: e.status ? e.message : 'server error' });
  }
};
