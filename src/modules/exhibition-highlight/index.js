// AE exhibition highlight · 光的流動 Flow of Light
// The paintings hang still in their frames; only the camera moves (push in / pull back),
// with slow crossfades between three shots. One 20 s loop, drawn on a <canvas>.
// Nothing is drawn over the artwork itself: light and shadow stay on the wall and frame.
// Plain ES module, no build step. The page owns all DOM text and styling.

export const WORKS = {
  'eternal-sun':        { aspect: 1946 / 2600, xlLong: 3600, zh: '盛明', en: 'Eternal Sun', credit: 'Aurelia × Elion' },
  'flower-heart-bloom': { aspect: 2600 / 1778, xlLong: 3754, zh: '心花綻放', en: 'Flower Heart Bloom', credit: '13th Aurelia' }
};

// u,v = point of the painting (0..1) held at the anchor; z = zoom over the full framed view (1).
export const REEL = {
  loop: 20,
  fade: 1.8,
  shots: [
    { work: 'eternal-sun',        t0: 0,    t1: 8.2,  from: { u: .5,  v: .5,  z: 1 },   to: { u: .5,  v: .47, z: 2.6 } },
    { work: 'flower-heart-bloom', t0: 6.4,  t1: 14.4, from: { u: .505, v: .43, z: 2.5 }, to: { u: .5,  v: .5,  z: 1 } },
    { work: 'eternal-sun',        t0: 12.6, t1: 20,   from: { u: .3,  v: .3,  z: 2.4 },  to: { u: .5,  v: .5,  z: 1 } }
  ]
};

const PIXEL_BUDGET = 8.3e6;

function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoother(t) { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }
function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

function loadImage(src) {
  return new Promise(function (res) {
    const im = new Image();
    im.decoding = 'async';
    im.onload = function () { (im.decode ? im.decode() : Promise.resolve()).catch(function () {}).then(function () { res(im); }); };
    im.onerror = function () { res(null); };
    im.src = src;
  });
}

/**
 * createHighlight(canvas, {
 *   artBase: '/exhibition/art/',          // folder with <id>-m.webp, -l.webp, -xl.webp
 *   viewRect(W, H) -> {x,y,w,h},          // where the full framed view sits (CSS px)
 *   onShot(i, work),                      // caption hook, fired when the leading shot changes
 *   reducedMotion: bool                   // default: prefers-reduced-motion
 * })
 */
export function createHighlight(canvas, opts) {
  opts = opts || {};
  const reel = opts.reel || REEL;
  const works = opts.works || WORKS;
  const base = opts.artBase || '/exhibition/art/';
  const reduce = opts.reducedMotion != null ? !!opts.reducedMotion : matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ctx = canvas.getContext('2d', { alpha: false });
  const img = {};            // id -> {base, baseLong, xl}
  const geo = {};            // id -> layout per work
  let W = 0, H = 0, D = 1, raf = 0, active = true, started = false, t0 = 0, appear = 0, lastShot = -1, timer = 0;
  const shadow = document.createElement('canvas');
  (function () {
    shadow.width = shadow.height = 220;
    const c = shadow.getContext('2d');
    c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 26; c.shadowOffsetX = 400;
    c.fillStyle = '#000'; c.fillRect(50 - 400, 50, 120, 120);   // only the shadow lands on the sprite
  })();
  const stats = { frames: 0, minRatio: Infinity, ratioLog: [], drawMs: 0 };
  let forcedT = null;

  function size() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    D = Math.min(window.devicePixelRatio || 1, 3);
    if (W * H * D * D > PIXEL_BUDGET) D = Math.sqrt(PIXEL_BUDGET / (W * H));
    canvas.width = Math.round(W * D); canvas.height = Math.round(H * D);
    const vr = opts.viewRect ? opts.viewRect(W, H) : { x: 0, y: 0, w: W, h: H };
    for (const id in works) {
      const a = works[id].aspect;
      // fit painting + frame + mat inside 94% of the view rect
      let pw = vr.w * .94, ph = pw / a;
      const fr = function (s) { return clamp(s * .018, 5, 11) + clamp(s * .06, 12, 36); };
      for (let k = 0; k < 3; k++) {
        const f = fr(Math.min(pw, ph));
        pw = vr.w * .94 - 2 * f; ph = pw / a;
        if (ph + 2 * f > vr.h * .94) { ph = vr.h * .94 - 2 * f; pw = ph * a; }
      }
      const s = Math.min(pw, ph);
      const g = { pw: pw, ph: ph, e: clamp(s * .018, 5, 11), m: clamp(s * .06, 12, 36),
        vc: { x: vr.x + vr.w / 2, y: vr.y + vr.h / 2 } };
      // close-ups settle between the screen centre and the view centre (keeps detail clear of side text)
      g.sc = { x: (W / 2 + g.vc.x) / 2, y: (H / 2 + g.vc.y) / 2 };
      const longDev = Math.max(pw, ph) * D;
      g.baseSrc = base + id + (1600 / longDev >= 1.05 ? '-m' : '-l') + '.webp';
      g.baseLong = g.baseSrc.indexOf('-m.') > 0 ? 1600 : 2600;
      // never zoom past the sharpest file: >= 1 source pixel per device pixel
      g.zMax = works[id].xlLong / longDev;
      geo[id] = g;
    }
    // per-shot poses, clamped so a close-up never zooms past the pixels we have,
    // and a close-up that is wider/taller than the screen keeps the frame edge off-screen
    reel.shots.forEach(function (s) {
      const g = geo[s.work];
      s._from = fixPose(g, s.from); s._to = fixPose(g, s.to);
    });
  }
  function anchor(g, z) {
    const k = smooth((z - 1) / 1.2);
    return { x: lerp(g.vc.x, g.sc.x, k), y: lerp(g.vc.y, g.sc.y, k) };
  }
  function fixPose(g, p) {
    const z = Math.min(p.z, Math.max(1, g.zMax));
    let u = p.u, v = p.v;
    if (z > 1.01) {
      const A = anchor(g, z), sw = g.pw * z, sh = g.ph * z;
      if (sw >= W) u = clamp(u, A.x / sw, 1 - (W - A.x) / sw); else u = .5 + (A.x - W / 2) / sw;
      if (sh >= H) v = clamp(v, A.y / sh, 1 - (H - A.y) / sh); else v = .5 + (A.y - H / 2) / sh;
    }
    return { u: u, v: v, z: z };
  }
  function poseAt(s, t) {
    const e = smoother((t - s.t0) / (s.t1 - s.t0));
    return { u: lerp(s._from.u, s._to.u, e), v: lerp(s._from.v, s._to.v, e),
      z: Math.exp(lerp(Math.log(s._from.z), Math.log(s._to.z), e)) };
  }
  function drawClipped(im, dx, dy, dw, dh) {
    const cw = canvas.width, ch = canvas.height;
    const x0 = Math.max(0, dx), y0 = Math.max(0, dy), x1 = Math.min(cw, dx + dw), y1 = Math.min(ch, dy + dh);
    if (x1 <= x0 || y1 <= y0) return;
    const sx = im.naturalWidth / dw, sy = im.naturalHeight / dh;
    ctx.drawImage(im, (x0 - dx) * sx, (y0 - dy) * sy, (x1 - x0) * sx, (y1 - y0) * sy, x0, y0, x1 - x0, y1 - y0);
  }
  function drawWork(id, p, alpha) {
    const g = geo[id], I = img[id] || {};
    const z = p.z, A = anchor(g, z);
    const pw = g.pw * z, ph = g.ph * z, e = g.e * z, m = g.m * z;
    const X = A.x - p.u * pw, Y = A.y - p.v * ph;           // painting top-left, CSS px
    ctx.globalAlpha = alpha;
    const dx = X * D, dy = Y * D, dw = pw * D, dh = ph * D, longDev = Math.max(dw, dh);
    // close-ups: when the painting fills the whole screen, wall, frame and mat are hidden; skip them
    const covers = dx <= 0 && dy <= 0 && dx + dw >= canvas.width && dy + dh >= canvas.height;
    if (!covers) {
      // wall
      const lx = (X + pw / 2) * D, ly = (Y - ph * .12) * D, lr = Math.max(pw, ph) * 1.25 * D;
      let gr = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
      gr.addColorStop(0, '#312e2a'); gr.addColorStop(.45, '#1a1712'); gr.addColorStop(1, '#0c0a08');   // opaque: one fill paints the whole wall
      ctx.fillStyle = gr; ctx.fillRect(0, 0, canvas.width, canvas.height);
      // frame with soft drop shadow
      const fx = (X - m - e) * D, fy = (Y - m - e) * D, fw = (pw + 2 * (m + e)) * D, fh = (ph + 2 * (m + e)) * D;
      // soft drop shadow: a pre-blurred sprite, scaled (cheap on every device)
      const sk = fw / 120, skh = fh / 120;
      ctx.drawImage(shadow, fx - 50 * sk, fy - 50 * skh + fh * .035, 220 * sk, 220 * skh);
      gr = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh);
      gr.addColorStop(0, '#2d2822'); gr.addColorStop(.28, '#14120f'); gr.addColorStop(.46, '#3b3429');
      gr.addColorStop(.62, '#17140f'); gr.addColorStop(.82, '#2e2921'); gr.addColorStop(1, '#121010');
      ctx.fillStyle = gr; ctx.fillRect(fx, fy, fw, fh);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = 'rgba(216,195,155,.5)'; ctx.lineWidth = Math.max(1, D * .9);
      ctx.strokeRect(fx + .5, fy + .5, fw - 1, fh - 1);
      // mat
      const mx = (X - m) * D, my = (Y - m) * D, mw = (pw + 2 * m) * D, mh = (ph + 2 * m) * D;
      gr = ctx.createLinearGradient(0, my, 0, my + mh);
      gr.addColorStop(0, '#f6f2ea'); gr.addColorStop(1, '#ede6da');
      ctx.fillStyle = gr; ctx.fillRect(mx, my, mw, mh);
    }
    // painting: the sharpest file that is loaded, never below 1 source px per device px when avoidable
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    let ratio = 0;
    if (I.base) {
      const rb = I.baseLong / longDev;
      const xlA = I.xl ? smooth((1.12 - rb) / .14) : 0;   // blend to xl as base nears 1:1
      if (xlA < 1) { drawClipped(I.base, dx, dy, dw, dh); ratio = rb; }
      if (xlA > 0) { const a0 = ctx.globalAlpha; ctx.globalAlpha = a0 * xlA; drawClipped(I.xl, dx, dy, dw, dh); ctx.globalAlpha = a0; if (xlA > .5) ratio = works[id].xlLong / longDev; }
    } else {
      ctx.fillStyle = '#e9e3d7'; ctx.fillRect(dx, dy, dw, dh);
    }
    // thin inner edge around the painting
    ctx.strokeStyle = 'rgba(11,10,8,.18)'; ctx.lineWidth = Math.max(1, D * .8);
    ctx.strokeRect(dx - .5, dy - .5, dw + 1, dh + 1);
    ctx.globalAlpha = 1;
    return ratio;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!active) return;
    const c0 = performance.now();
    if (!started) t0 = now;
    const L = reel.loop, F = reel.fade;
    let t = forcedT != null ? forcedT : (now - t0) / 1000;
    t = ((t % L) + L) % L;            // rAF time can precede t0 by a frame
    let lead = 0, minR = Infinity;
    if (reduce) {
      // gentle fallback: no camera move, two full framed views, slow crossfade every 10 s
      const a = smooth(((t % 10) - 7.5) / 2.5), cur = Math.floor(t / 10) % 2;
      const ids = [reel.shots[0].work, reel.shots[1].work];
      const r0 = drawWork(ids[cur], { u: .5, v: .5, z: 1 }, 1);
      if (a > 0) drawWork(ids[1 - cur], { u: .5, v: .5, z: 1 }, a);
      lead = a > .5 ? 1 - cur : cur; minR = r0;
    } else {
      // shot 3 wraps across the loop seam; shot 1 continues from its last pose (same work, same framing)
      let drawn = 0;
      for (let i = 0; i < reel.shots.length; i++) {
        const s = reel.shots[i];
        if (t < s.t0 || t > s.t1) continue;
        const fadeIn = i === 0 ? 1 : smooth((t - s.t0) / F);
        const r = drawWork(s.work, poseAt(s, t), drawn ? fadeIn : 1);
        if (!drawn || fadeIn >= .5) { lead = i; }
        if (!drawn || fadeIn > .98) minR = r; else minR = Math.min(minR, r);
        drawn = 1;
      }
    }
    if (appear < 1) { appear = Math.min(1, appear + 1 / 60); ctx.globalAlpha = 1 - smooth(appear); ctx.fillStyle = '#0b0a08'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.globalAlpha = 1; }
    if (lead !== lastShot) { lastShot = lead; if (opts.onShot) opts.onShot(lead, works[reel.shots[lead].work], reel.shots[lead].work); }
    if (started) {
      stats.frames++;
      if (minR > 0 && minR < stats.minRatio) stats.minRatio = minR;
      stats.drawMs = stats.drawMs * .95 + (performance.now() - c0) * .05;
    }
  }
  function onResize() { clearTimeout(timer); timer = setTimeout(size, 100); }

  size();
  addEventListener('resize', onResize);
  const ids = Object.keys(works);
  const first = reel.shots[0].work;
  const loads = [];
  ids.forEach(function (id) {
    img[id] = { baseLong: geo[id].baseLong };
    loads.push(loadImage(geo[id].baseSrc).then(function (im) { img[id].base = im; }));
    loads.push(loadImage(base + id + '-xl.webp').then(function (im) { img[id].xl = im; }));
  });
  raf = requestAnimationFrame(frame);
  const ready = Promise.all(loads).then(function () { started = true; t0 = performance.now(); });
  // do not hold the room hostage to a slow network: start after 9 s with whatever arrived
  setTimeout(function () { if (!started && img[first].base) { started = true; t0 = performance.now(); } }, 9000);

  return {
    ready: ready,
    setActive: function (on) { active = !!on; },
    relayout: size,
    stats: function () { return { frames: stats.frames, minRatio: +stats.minRatio.toFixed(3), drawMs: +stats.drawMs.toFixed(2), D: +D.toFixed(3), W: W, H: H, started: started, reduce: reduce,
      t: started ? (((performance.now() - t0) / 1000) % reel.loop + reel.loop) % reel.loop : 0, lead: lastShot,
      bases: ids.map(function (id) { return geo[id].baseSrc.split('/').pop(); }), zMax: ids.map(function (id) { return +geo[id].zMax.toFixed(2); }),
      poses: reel.shots.map(function (s) { return [s._from, s._to].map(function (p) { return [+p.u.toFixed(3), +p.v.toFixed(3), +p.z.toFixed(2)]; }); }) }; },
    resetStats: function () { stats.frames = 0; stats.minRatio = Infinity; },
    // QA only: freeze the clock at t seconds (null = live)
    seek: function (t) { forcedT = t; appear = 1; },
    destroy: function () { cancelAnimationFrame(raf); removeEventListener('resize', onResize); }
  };
}
