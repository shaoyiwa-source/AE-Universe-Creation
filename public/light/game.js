/* AE 點亮 · level 1 */
(function () {
  'use strict';
  let SEED = 1;
  function rnd() { SEED = (SEED + 0x6D2B79F5) | 0; let t = SEED; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const CFG = {
    src: 'painting.jpg',
    heart: { x: 0.58, y: 0.55 },   // centre of the full circle (whole painting, v3)
    ar: 2833 / 4016,      // whole painting Infinity Core II, full circle visible
    goal: 0.8,
    gw: 36, gh: 64,
    maskW: 270, maskH: 480,
    step: 0.028,           // stamp spacing, fraction of painting width
    replay: 3.4, finale: 2.2, hold: 1.6,
    recW: 1080, recH: 1920
  };
  const $ = (s) => document.querySelector(s);
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (p) => 1 - Math.pow(1 - p, 3);
  const easeIO = (p) => p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  const lerp = (a, b, k) => a + (b - a) * k;
  const stage = () => (window.AELight && window.AELight.stageLights) || null;
  const emit = (name, s) => { const L = stage(); if (L && L.onEvent) try { L.onEvent(name, s); } catch (e) {} };

  /* soft sprites: white, feathered, organic (several variants) */
  const DOT = (() => {
    const c = mk(128, 128), g = c.getContext('2d');
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.3, 'rgba(255,255,255,0.8)');
    r.addColorStop(0.62, 'rgba(255,255,255,0.28)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128); return c;
  })();
  const BLOBS = Array.from({ length: 7 }, () => {
    const c = mk(128, 128), g = c.getContext('2d');
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.55; g.drawImage(DOT, 16, 16, 96, 96);
    const n = 5 + (Math.random() * 5 | 0);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, d = 10 + Math.random() * 22, s = 26 + Math.random() * 40;
      g.globalAlpha = 0.18 + Math.random() * 0.3;
      g.drawImage(DOT, 64 + Math.cos(a) * d - s / 2, 64 + Math.sin(a) * d - s / 2, s, s);
    }
    return c;
  });
  const tintCache = new Map();
  function tinted(rgb) {
    const key = (rgb[0] >> 4) + ',' + (rgb[1] >> 4) + ',' + (rgb[2] >> 4);
    let c = tintCache.get(key);
    if (c) return c;
    c = mk(48, 48); const g = c.getContext('2d');
    const r = g.createRadialGradient(24, 24, 0, 24, 24, 24);
    const col = rgb.map((v) => Math.round(v)).join(',');
    r.addColorStop(0, 'rgba(255,255,245,1)');
    r.addColorStop(0.18, 'rgba(' + col + ',0.95)');
    r.addColorStop(0.5, 'rgba(' + col + ',0.3)');
    r.addColorStop(1, 'rgba(' + col + ',0)');
    g.fillStyle = r; g.fillRect(0, 0, 48, 48);
    tintCache.set(key, c); return c;
  }

  /* ---------- painting & palette ---------- */
  let IMG, SAMPLE, PALETTE = [];
  function sampleColor(nx, ny) {
    const x = clamp(Math.floor(nx * SAMPLE.w), 0, SAMPLE.w - 1), y = clamp(Math.floor(ny * SAMPLE.h), 0, SAMPLE.h - 1);
    const i = (y * SAMPLE.w + x) * 4, d = SAMPLE.d;
    let r = d[i], g = d[i + 1], b = d[i + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn < 40) { const p = PALETTE[(Math.random() * PALETTE.length) | 0] || [255, 214, 150]; r = p[0]; g = p[1]; b = p[2]; }
    const k = 255 / Math.max(1, Math.max(r, g, b));        // push to full brightness: light, not pigment
    return [Math.min(255, r * k * 0.9 + 25), Math.min(255, g * k * 0.9 + 25), Math.min(255, b * k * 0.9 + 25)];
  }
  function buildSample() {
    const c = mk(54, 96), g = c.getContext('2d');
    g.drawImage(IMG, 0, 0, 54, 96);
    const d = g.getImageData(0, 0, 54, 96).data;
    SAMPLE = { w: 54, h: 96, d };
    const buckets = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      if (mx - mn < 60) continue;
      const k = (r >> 6) + '' + (gg >> 6) + (b >> 6);
      const e = buckets.get(k) || { n: 0, r: 0, g: 0, b: 0 };
      e.n++; e.r += r; e.g += gg; e.b += b; buckets.set(k, e);
    }
    PALETTE = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, 6).map((e) => [e.r / e.n, e.g / e.n, e.b / e.n]);
  }

  /* ---------- Scene: resolution-independent renderer ---------- */
  class Scene {
    constructor(W, H) {
      this.W = Math.round(W); this.H = Math.round(H);
      this.paint = mk(W, H); this.paint.getContext('2d').drawImage(IMG, 0, 0, this.W, this.H);
      this.dark = mk(W, H);
      let g = this.dark.getContext('2d');
      g.fillStyle = '#04050b'; g.fillRect(0, 0, W, H);
      g.globalAlpha = 0.06; g.drawImage(this.paint, 0, 0);
      g.globalAlpha = 1;
      // heart: a faint, breathing glow of the painting at its centre
      this.heart = mk(W, H); g = this.heart.getContext('2d');
      g.drawImage(this.paint, 0, 0);
      g.globalCompositeOperation = 'destination-in';
      const hx = CFG.heart.x * W, hy = CFG.heart.y * H, hr = W * 0.3;
      const rg = g.createRadialGradient(hx, hy, 0, hx, hy, hr);
      rg.addColorStop(0, 'rgba(0,0,0,0.9)'); rg.addColorStop(0.45, 'rgba(0,0,0,0.35)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
      this.mask = mk(CFG.maskW, CFG.maskH);
      this.mg = this.mask.getContext('2d');
      this.lit = mk(W, H); this.lg = this.lit.getContext('2d');
      // softened reveal: the mask is blurred once, so edges spread like a brush instead of ending in bands
      this.soft = mk(CFG.maskW, CFG.maskH); this.sg = this.soft.getContext('2d');
      this.canBlur = typeof this.sg.filter === 'string';
      const bw = Math.round(W / 10), bh = Math.round(H / 10);
      const tmp = mk(W / 4, H / 4); tmp.getContext('2d').drawImage(this.paint, 0, 0, tmp.width, tmp.height);
      this.bloomSrc = mk(bw, bh); this.bloomSrc.getContext('2d').drawImage(tmp, 0, 0, bw, bh);
      this.bloom = mk(bw, bh); this.bg = this.bloom.getContext('2d');
      this.vig = null;
      this.reset();
    }
    reset() {
      this.mg.clearRect(0, 0, CFG.maskW, CFG.maskH);
      this.blooms = []; this.parts = []; this.full = 0; this.dirty = true;
      this.grid = new Float32Array(CFG.gw * CFG.gh);
    }
    addLight(nx, ny, s, quiet, seed) {
      if (seed !== undefined) SEED = seed; else seed = (Math.random() * 4294967296) >>> 0;
      const r = (0.115 + rnd() * 0.04) * (s || 1);
      const sa = rnd() * 6.283, sd = rnd() * 0.02;
      nx += Math.cos(sa) * sd; ny += Math.sin(sa) * sd * CFG.ar;
      this.blooms.push({ x: nx, y: ny, r, age: 0, life: 0.75 + rnd() * 0.45, col: sampleColor(nx, ny), v: BLOBS[(rnd() * BLOBS.length) | 0], a: 0.85 + rnd() * 0.4 });
      this.lastSeed = seed;
      // grid (coverage), in painting-width units
      const gw = CFG.gw, gh = CFG.gh, aspect = CFG.maskH / CFG.maskW;
      const cx = nx * gw, cy = ny * gh, rr = r * gw * 1.05;
      for (let y = Math.max(0, Math.floor(cy - rr)); y <= Math.min(gh - 1, Math.ceil(cy + rr)); y++)
        for (let x = Math.max(0, Math.floor(cx - rr)); x <= Math.min(gw - 1, Math.ceil(cx + rr)); x++) {
          const dx = (x + 0.5 - cx), dy = (y + 0.5 - cy) * (aspect * gw / gh);
          const d = Math.sqrt(dx * dx + dy * dy) / rr;
          if (d < 1) this.grid[y * gw + x] += (1 - d) * 0.5;
        }
      if (!quiet && this.parts.length < 420) {
        const n = 2 + (rnd() * 2 | 0);
        for (let i = 0; i < n; i++) {
          const a = rnd() * Math.PI * 2, v = 0.02 + rnd() * 0.05;
          this.parts.push({ x: nx, y: ny, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - 0.035, age: 0,
            life: 1.1 + rnd() * 1.4, size: 0.008 + rnd() * 0.016, col: this.blooms[this.blooms.length - 1].col, ph: rnd() * 6.28 });
        }
      }
    }
    coverage(vis) { // vis: {x0,x1,y0,y1} normalized visible window
      const gw = CFG.gw, gh = CFG.gh;
      const x0 = Math.floor(vis.x0 * gw), x1 = Math.ceil(vis.x1 * gw), y0 = Math.floor(vis.y0 * gh), y1 = Math.ceil(vis.y1 * gh);
      let n = 0, lit = 0;
      for (let y = Math.max(0, y0); y < Math.min(gh, y1); y++) for (let x = Math.max(0, x0); x < Math.min(gw, x1); x++) { n++; if (this.grid[y * gw + x] >= 0.55) lit++; }
      return n ? lit / n : 0;
    }
    step(dt) {
      const mg = this.mg, MW = CFG.maskW, MH = CFG.maskH, k = Math.min(3, dt * 60);
      if (this.blooms.length) {
        mg.globalCompositeOperation = 'lighter';
        for (let i = this.blooms.length - 1; i >= 0; i--) {
          const b = this.blooms[i]; b.age += dt;
          const p = Math.min(1, b.age / b.life);
          const rad = b.r * MW * (0.3 + 0.7 * ease(p));
          mg.globalAlpha = Math.min(1, (0.16 * (1 - p) + 0.02) * k * b.a);
          mg.drawImage(b.v, b.x * MW - rad, b.y * MH - rad, rad * 2, rad * 2);
          if (p >= 1) this.blooms.splice(i, 1);
        }
        mg.globalAlpha = 1; mg.globalCompositeOperation = 'source-over';
        this.dirty = true;
      }
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const q = this.parts[i]; q.age += dt;
        q.x += (q.vx + Math.sin(q.ph + q.age * 2.2) * 0.012) * dt; q.y += q.vy * dt; q.vy -= 0.004 * dt;
        if (q.age > q.life) this.parts.splice(i, 1);
      }
    }
    softMask() {
      const sg = this.sg;
      sg.globalCompositeOperation = 'source-over'; sg.globalAlpha = 1;
      sg.clearRect(0, 0, CFG.maskW, CFG.maskH);
      if (this.canBlur) {
        sg.filter = 'blur(2.2px)';
        sg.drawImage(this.mask, 0, 0);
        // second pass lifts the feathered fringe so the body of a stroke stays full
        sg.globalCompositeOperation = 'lighter';
        sg.drawImage(this.mask, 0, 0);
        sg.globalCompositeOperation = 'source-over';
        sg.filter = 'none';
      } else {
        sg.drawImage(this.mask, 0, 0);
      }
      return this.soft;
    }
    compose() {
      if (!this.dirty) return;
      const m = this.softMask();
      const lg = this.lg, W = this.W, H = this.H;
      lg.globalCompositeOperation = 'source-over'; lg.globalAlpha = 1;
      lg.clearRect(0, 0, W, H);
      lg.drawImage(this.paint, 0, 0);
      lg.globalCompositeOperation = 'destination-in';
      lg.drawImage(m, 0, 0, W, H);
      if (this.full > 0) { lg.globalCompositeOperation = 'source-over'; lg.globalAlpha = this.full; lg.drawImage(this.paint, 0, 0); lg.globalAlpha = 1; }
      const bg = this.bg, bw = this.bloom.width, bh = this.bloom.height;
      bg.globalCompositeOperation = 'source-over'; bg.clearRect(0, 0, bw, bh);
      bg.drawImage(this.bloomSrc, 0, 0);
      bg.globalCompositeOperation = 'destination-in'; bg.drawImage(m, 0, 0, bw, bh);
      if (this.full > 0) { bg.globalCompositeOperation = 'source-over'; bg.globalAlpha = this.full; bg.drawImage(this.bloomSrc, 0, 0); bg.globalAlpha = 1; }
      lg.globalCompositeOperation = 'source-over';
      this.dirty = false;
    }
    render(g, rect, s, clip) {
      const L = stage();
      if (L && L.drawBehind) try { L.drawBehind(g, rect, s); } catch (e) {}
      this.compose();
      g.save();
      if (clip) { g.beginPath(); g.rect(rect.x, rect.y, rect.w, rect.h); g.clip(); }
      g.drawImage(this.dark, rect.x, rect.y, rect.w, rect.h);
      const breath = 0.5 + 0.5 * Math.sin(s.t * 1.25);
      g.globalAlpha = (0.2 + 0.22 * breath) * (1 - this.full);
      g.drawImage(this.heart, rect.x, rect.y, rect.w, rect.h);
      g.globalAlpha = 1;
      g.drawImage(this.lit, rect.x, rect.y, rect.w, rect.h);
      g.restore();
      // bloom (soft light spilling from what is lit)
      g.save();
      g.globalCompositeOperation = 'screen';
      g.globalAlpha = 0.3 * (1 - this.full) + 0.16 * this.full * (0.8 + 0.2 * breath) + 0.1 * (s.energy || 0);
      if (clip) { g.beginPath(); g.rect(rect.x, rect.y, rect.w, rect.h); g.clip(); }
      const sp = clip ? 0 : rect.w * 0.03;
      g.drawImage(this.bloom, rect.x - sp, rect.y - sp, rect.w + sp * 2, rect.h + sp * 2);
      g.restore(); g.save();
      if (clip) { g.beginPath(); g.rect(rect.x, rect.y, rect.w, rect.h); g.clip(); }
      g.globalCompositeOperation = 'lighter';
      const em = Math.min(1, 40 / Math.max(1, this.blooms.length));
      // fresh light: a warm emission where paint is just blooming
      for (const b of this.blooms) {
        const p = b.age / b.life; if (p > 0.7) continue;
        const rad = b.r * rect.w * (0.35 + 0.9 * ease(p));
        g.globalAlpha = 0.24 * em * (1 - p / 0.7);
        g.drawImage(tinted(b.col), rect.x + b.x * rect.w - rad, rect.y + b.y * rect.h - rad, rad * 2, rad * 2);
      }
      for (const q of this.parts) {
        const p = q.age / q.life, a = Math.sin(Math.PI * Math.min(1, p)) * (0.75 + 0.25 * Math.sin(q.age * 9 + q.ph));
        const sz = q.size * rect.w * (1.3 - 0.5 * p);
        g.globalAlpha = clamp(a, 0, 1);
        g.drawImage(tinted(q.col), rect.x + q.x * rect.w - sz, rect.y + q.y * rect.h - sz, sz * 2, sz * 2);
      }
      g.restore();
      if (L && L.drawFront) try { L.drawFront(g, rect, s); } catch (e) {}
    }
  }

  /* ---------- sound (WebAudio, synthesized, subtle) ---------- */
  const Sound = {
    ctx: null, bus: null, out: null, rec: null, muted: false, last: 0,
    init() {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { return; }
      const c = this.ctx;
      this.bus = c.createGain(); this.bus.gain.value = 0.9;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
      const dl = c.createDelay(1.5); dl.delayTime.value = 0.34;
      const fb = c.createGain(); fb.gain.value = 0.38;
      const wet = c.createGain(); wet.gain.value = 0.42;
      this.bus.connect(lp); lp.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet);
      this.out = c.createGain(); this.out.gain.value = 1;
      lp.connect(this.out); wet.connect(this.out);
      this.out.connect(c.destination);
      if (c.createMediaStreamDestination) { this.rec = c.createMediaStreamDestination(); lp.connect(this.rec); wet.connect(this.rec); }
      // ambient pad
      const pad = c.createGain(); pad.gain.value = 0; pad.connect(this.bus); this.pad = pad;
      [110, 164.81, 220.5].forEach((f, i) => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.detune.value = (i - 1) * 6; o.connect(pad); o.start(); });
      pad.gain.setTargetAtTime(0.022, c.currentTime, 2.5);
      if (c.state === 'suspended') c.resume();
    },
    note(freq, vol, len) {
      const c = this.ctx; if (!c) return;
      const t = c.currentTime, g = c.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      g.connect(this.bus);
      [[1, 'sine', 1], [2.01, 'sine', 0.22], [3, 'triangle', 0.06]].forEach(([m, type, a]) => {
        const o = c.createOscillator(), og = c.createGain(); o.type = type; o.frequency.value = freq * m; og.gain.value = a;
        o.connect(og); og.connect(g); o.start(t); o.stop(t + len + 0.05);
      });
    },
    chime(ny) {
      if (!this.ctx) return;
      const now = performance.now(); if (now - this.last < 110) return; this.last = now;
      const scale = [440, 493.88, 554.37, 659.25, 739.99, 880, 987.77, 1108.73, 1318.5];
      const i = clamp(Math.round((1 - ny) * (scale.length - 1) + (Math.random() - 0.5) * 2), 0, scale.length - 1);
      this.note(scale[i], 0.05 + Math.random() * 0.02, 1.8);
    },
    swell() {
      const c = this.ctx; if (!c) return;
      const t = c.currentTime;
      [220, 277.18, 329.63, 493.88, 659.25].forEach((f, i) => {
        const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035 - i * 0.004, t + 1.4 + i * 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 6.5);
        o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 6.6);
      });
      [880, 1108.73, 1318.5, 1760].forEach((f, i) => setTimeout(() => this.note(f, 0.04, 2.4), 300 + i * 260));
    },
    setMuted(m) { this.muted = m; if (this.out) this.out.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05); }
  };

  /* ---------- app ---------- */
  const cv = $('#stage'), g = cv.getContext('2d');
  let DPR = 1, VW = 0, VH = 0, scene = null, rect = null, cover = null, framed = null, vis = null;
  const S = { t: 0, dt: 0, phase: 'intro', progress: 0, full: 0, frame: 0, energy: 0, width: 0, height: 0, palette: [] };
  const log = []; let playT0 = 0, lastPt = null, pointerId = null, finaleT = 0, covTimer = 0;

  function layout() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    VW = window.innerWidth; VH = window.innerHeight;
    cv.width = Math.round(VW * DPR); cv.height = Math.round(VH * DPR);
    cv.style.width = VW + 'px'; cv.style.height = VH + 'px';
    const W = cv.width, H = cv.height, ar = CFG.ar;
    const portraitPhone = W / H < 0.75;
    let w, h;
    if (portraitPhone) { if (W / H > ar) { h = H; w = H * ar; } else { w = W; h = W / ar; } }
    else { h = H * 0.92; w = h * ar; }
    cover = { x: (W - w) / 2, y: (H - h) / 2, w, h };
    let fh = H * 0.8, fw = fh * ar; if (fw > W * 0.84) { fw = W * 0.84; fh = fw / ar; }
    framed = { x: (W - fw) / 2, y: (H - fh) / 2 - H * 0.02, w: fw, h: fh };
    vis = { x0: clamp(-cover.x / cover.w, 0, 1), x1: clamp((W - cover.x) / cover.w, 0, 1), y0: clamp(-cover.y / cover.h, 0, 1), y1: clamp((H - cover.y) / cover.h, 0, 1) };
    S.width = W; S.height = H;
    if (!scene || Math.abs(scene.W - Math.min(cover.w, 1080)) > 40) {
      const old = scene;
      const lw = Math.min(cover.w, 1080);
      scene = new Scene(lw, lw / ar);
      if (old) { scene.mg.drawImage(old.mask, 0, 0); scene.grid = old.grid; scene.full = old.full; }
    }
  }
  function curRect() {
    const k = easeIO(S.frame);
    return { x: lerp(cover.x, framed.x, k), y: lerp(cover.y, framed.y, k), w: lerp(cover.w, framed.w, k), h: lerp(cover.h, framed.h, k) };
  }

  function toNorm(e) {
    const r = rect; const px = e.clientX * DPR, py = e.clientY * DPR;
    return { x: (px - r.x) / r.w, y: (py - r.y) / r.h };
  }
  function lightAt(p, ts) {
    if (p.x < -0.05 || p.x > 1.05 || p.y < -0.05 || p.y > 1.05) return;
    const t = (ts - playT0) / 1000;
    scene.addLight(p.x, p.y);
    log.push([p.x, p.y, t, scene.lastSeed]);
    S.energy = Math.min(1, S.energy + 0.06);
  }
  function trace(p, ts) {
    if (!lastPt) { lightAt(p, ts); lastPt = p; Sound.chime(p.y); return; }
    const dx = p.x - lastPt.x, dy = (p.y - lastPt.y) / CFG.ar, d = Math.hypot(dx, dy);
    if (d < CFG.step) return;
    const n = Math.min(40, Math.floor(d / CFG.step));
    for (let i = 1; i <= n; i++) lightAt({ x: lastPt.x + (p.x - lastPt.x) * i / n, y: lastPt.y + (p.y - lastPt.y) * i / n }, ts);
    lastPt = p; Sound.chime(p.y);
  }
  cv.addEventListener('pointerdown', (e) => {
    if (S.phase !== 'play') return;
    e.preventDefault(); pointerId = e.pointerId; try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    lastPt = null; trace(toNorm(e), performance.now());
  });
  cv.addEventListener('pointermove', (e) => {
    if (S.phase !== 'play' || e.pointerId !== pointerId) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) trace(toNorm(ev), performance.now());
  });
  const up = (e) => { if (e.pointerId === pointerId) { pointerId = null; lastPt = null; } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  ['touchstart', 'touchmove', 'gesturestart'].forEach((n) => cv.addEventListener(n, (e) => e.preventDefault(), { passive: false }));

  function setProgress(p) { $('#progress').style.transform = 'scaleX(' + p.toFixed(3) + ')'; }

  function startPlay() {
    if (S.phase !== 'intro') return;
    Sound.init();
    window.AELight._env = { audio: Sound.ctx ? { ctx: Sound.ctx, bus: Sound.bus } : null };
    const L = stage(); if (L && L.init) try { L.init(window.AELight._env); } catch (e) {}
    document.body.classList.add('playing');
    S.phase = 'play'; playT0 = performance.now(); emit('start', S);
  }
  function startFinale() {
    S.phase = 'finale'; finaleT = 0; emit('lit', S); emit('finale', S);
    document.body.classList.add('finale');
    Sound.swell();
    if (navigator.vibrate) try { navigator.vibrate(18); } catch (e) {}
  }

  let lastTs = performance.now(), loopRunning = true;
  function frame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000); lastTs = ts;
    S.t += dt; S.dt = dt; S.energy = Math.max(0, S.energy - dt * 0.8);
    if (S.phase === 'play') {
      covTimer += dt;
      if (covTimer > 0.25) { covTimer = 0; const c = scene.coverage(vis); S.progress = Math.min(1, c / CFG.goal); setProgress(S.progress); if (c >= CFG.goal) startFinale(); }
    } else if (S.phase === 'finale') {
      finaleT += dt;
      scene.full = clamp(finaleT / CFG.finale, 0, 1); scene.dirty = true;
      S.frame = clamp((finaleT - 0.4) / 1.8, 0, 1);
      if (finaleT > CFG.finale + 1.6) beginReward();
    }
    S.full = scene.full;
    if (S.phase !== 'replay' && S.phase !== 'reward') {
      scene.step(dt);
      rect = curRect();
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      g.fillStyle = '#030308'; g.fillRect(0, 0, cv.width, cv.height);
      scene.render(g, rect, S, S.frame > 0);
    }
    if (S.phase === 'replay' || S.phase === 'reward') { loopRunning = false; return; }
    requestAnimationFrame(frame);
  }

  /* ---------- reward: replay the player's own scene at 1080×1920 and capture it ---------- */
  const rec = { canvas: null, video: null, png: null, mime: '', ext: '', audio: false };
  function pickMime() {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null;
    const list = [['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4'], ['video/mp4;codecs=avc1', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm;codecs=vp8,opus', 'webm'], ['video/webm', 'webm']];
    for (const [m, ext] of list) { try { if (MediaRecorder.isTypeSupported(m)) return { m, ext, aac: /mp4a/.test(m) }; } catch (e) {} }
    return null;
  }
  // 「存下靜態版」: the whole painting in a museum frame, hung on a quiet graphite wall,
  // using the AE 畫框桌布產生器 engine (frame-engine.js). Kept inside the 30–84% band so the
  // iOS clock and the bottom buttons never cover the frame. No text.
  function wallPaper() {
    return new Promise((resolve) => {
      try {
        const c = mk(CFG.recW, CFG.recH), cx = c.getContext('2d');
        if (!window.AEFrame) { $('#reward-canvas').toBlob((b) => resolve(b), 'image/png'); return; }
        window.AEFrame.render(cx, { width: c.width, height: c.height, image: IMG, frameId: 'museum', wall: 'graphite' });
        c.toBlob((b) => resolve(b), 'image/png');
      } catch (e) { $('#reward-canvas').toBlob((b) => resolve(b), 'image/png'); }
    });
  }

  function beginReward() {
    S.phase = 'replay'; emit('reward', S);
    document.body.classList.add('reward');
    const RW = CFG.recW, RH = CFG.recH;
    const rc = $('#reward-canvas'); rc.width = RW; rc.height = RH; rec.canvas = rc;
    const rg = rc.getContext('2d');
    const ar = CFG.ar;
    let fw = RW * 0.84, fh = fw / ar;
    if (fh > RH * 0.8) { fh = RH * 0.8; fw = fh * ar; }
    const R = { x: (RW - fw) / 2, y: (RH - fh) / 2, w: fw, h: fh };
    const rs = new Scene(fw, fh);
    const st = { t: 0, dt: 0, phase: 'replay', progress: 0, full: 0, frame: 1, energy: 0, width: RW, height: RH, palette: PALETTE };
    const tEnd = log.length ? log[log.length - 1][2] : 1;
    const total = CFG.replay + CFG.finale + CFG.hold;
    let li = 0, t = 0, chimeGate = 0, swelled = false, recorder = null, chunks = [];
    const mm = pickMime();
    if (mm) {
      try {
        const stream = rc.captureStream(30);
        const wantAudio = mm.ext === 'webm' || mm.aac;
        rec.audio = false;
        if (wantAudio && Sound.rec) Sound.rec.stream.getAudioTracks().forEach((tr) => { stream.addTrack(tr); rec.audio = true; });
        recorder = new MediaRecorder(stream, { mimeType: mm.m, videoBitsPerSecond: 8000000 });
        recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        recorder.onstop = () => {
          const type = (recorder.mimeType || mm.m).split(';')[0];
          rec.video = new Blob(chunks, { type }); rec.ext = type.indexOf('mp4') >= 0 ? 'mp4' : 'webm'; rec.mime = type;
          ready();
        };
        recorder.start(250);
      } catch (e) { recorder = null; }
    }
    let prev = performance.now();
    function tick(now) {
      const dt = Math.min(0.05, (now - prev) / 1000); prev = now; t += dt; st.t += dt; st.dt = dt;
      const target = Math.min(1, t / CFG.replay) * tEnd;
      let added = 0;
      while (li < log.length && log[li][2] <= target) { rs.addLight(log[li][0], log[li][1], 1, (li & 1) === 1, log[li][3]); li++; added++; }
      if (added) { st.energy = Math.min(1, st.energy + 0.05 * added); chimeGate += dt; if (chimeGate > 0.14) { chimeGate = 0; Sound.chime(log[li - 1][1]); } }
      st.energy = Math.max(0, st.energy - dt * 0.8);
      st.progress = li / Math.max(1, log.length);
      if (t > CFG.replay) { if (!swelled) { swelled = true; Sound.swell(); } rs.full = clamp((t - CFG.replay) / CFG.finale, 0, 1); rs.dirty = true; }
      st.full = rs.full;
      rs.step(dt);
      rg.globalCompositeOperation = 'source-over'; rg.globalAlpha = 1;
      rg.fillStyle = '#030308'; rg.fillRect(0, 0, RW, RH);
      rs.render(rg, R, st, true);
      if (t < total || (rs.blooms.length && t < total + 0.9)) requestAnimationFrame(tick);
      else {
        S.phase = 'reward';
        if (recorder && recorder.state !== 'inactive') recorder.stop();
        wallPaper().then((b) => { rec.png = b; if (!recorder || rec.video) ready(); });
        // reward screen stays still: no idle redraw loop, so the phone can rest
      }
    }
    requestAnimationFrame(tick);
  }
  function ready() {
    if (!rec.png) return;
    document.body.classList.add('ready');
    $('#save-video').hidden = !rec.video;
  }
  async function save(blob, name) {
    if (!blob) return;
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  $('#save-video').addEventListener('click', () => save(rec.video, 'AE-Infinity-Core-light.' + rec.ext));
  $('#save-image').addEventListener('click', () => save(rec.png, 'AE-Infinity-Core-light.png'));
  $('#again').addEventListener('click', () => location.reload());
  $('#start').addEventListener('click', startPlay);
  $('#mute').addEventListener('click', () => { Sound.setMuted(!Sound.muted); $('#mute').classList.toggle('off', Sound.muted); });

  window.__aeLight = { state: () => ({ phase: S.phase, progress: S.progress, lights: log.length, video: rec.video ? { type: rec.video.type, size: rec.video.size } : null, png: rec.png ? rec.png.size : 0, mime: pickMime() }), blobs: () => rec };

  IMG = new Image();
  IMG.decoding = 'async';
  IMG.onerror = () => { document.body.classList.add('loaded'); const l = $('#loading'); if (l) l.remove(); };
  IMG.onload = () => {
    buildSample(); S.palette = PALETTE;
    layout();
    window.addEventListener('resize', () => { if (S.phase === 'intro' || S.phase === 'play' || S.phase === 'finale') layout(); });
    document.body.classList.add('loaded');
    const ld = $('#loading'); if (ld) setTimeout(() => ld.remove(), 1800);
    requestAnimationFrame((ts) => { lastTs = ts; frame(ts); });
  };
  IMG.src = CFG.src;
})();
