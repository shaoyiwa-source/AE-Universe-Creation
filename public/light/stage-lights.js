/* AE 點亮 · stageLights module boundary
 *
 * The full stage lighting (lasers, haze, backlight synced to music) is built
 * separately from Super Man's 「AE 展間打燈桌布產生器」. It plugs in here.
 * This file only ships a minimal placeholder: a warm backlight halo and a
 * gold frame shimmer that fade in during the finale.
 *
 * Contract (all methods optional except draw*):
 *   init(env)                env = { audio: { ctx, bus } | null }   called once after the start tap
 *   drawBehind(g, rect, s)   draw before the painting (backlight, haze behind)
 *   drawFront(g, rect, s)    draw after painting + particles (frame, lasers, haze in front)
 *   onEvent(name, s)         'start' | 'lit' (goal reached) | 'finale' | 'reward' | 'reset'
 *   dispose()
 *
 *   g     CanvasRenderingContext2D of the target (screen canvas OR the 1080×1920 recorder),
 *         so whatever is drawn here is automatically part of the reward capture.
 *   rect  { x, y, w, h } painting rectangle in target pixels.
 *   s     frame state, read-only:
 *         { t, dt (s), phase: 'intro'|'play'|'finale'|'replay'|'reward',
 *           progress 0..1 (lit / goal), full 0..1 (finale bloom), frame 0..1 (framed layout),
 *           energy 0..1 (recent touch intensity), width, height (target px),
 *           palette: [[r,g,b], ...] dominant painting colours }
 *
 * Register a replacement with:  AELight.registerStageLights(myImpl)
 */
(function () {
  'use strict';
  const GOLD = [201, 162, 39];

  const placeholder = {
    name: 'placeholder-glow',
    init() {},
    drawBehind(g, r, s) {
      const a = s.full * 0.75 * (0.86 + 0.14 * Math.sin(s.t * 1.7));
      if (a < 0.01) return;
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      // elliptical halo that fades out before the target edge (no visible box)
      const sx = Math.min(r.w * 0.64, s.width / 2 - 2), sy = Math.min(r.h * 0.6, s.height / 2 - 2);
      const grd = g.createRadialGradient(0, 0, 0.55, 0, 0, 1);
      grd.addColorStop(0, 'rgba(255,214,140,' + (0.5 * a).toFixed(3) + ')');
      grd.addColorStop(0.35, 'rgba(201,162,39,' + (0.26 * a).toFixed(3) + ')');
      grd.addColorStop(1, 'rgba(201,162,39,0)');
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.translate(cx, cy); g.scale(sx, sy);
      g.fillStyle = grd;
      g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill();
      g.restore();
    },
    drawFront(g, r, s) {
      const a = Math.min(1, s.full * 1.2) * s.frame;
      if (a < 0.01) return;
      const lw = Math.max(1.5, r.w * 0.012);
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      let stroke;
      if (g.createConicGradient) {
        stroke = g.createConicGradient(s.t * 0.9, cx, cy);
        stroke.addColorStop(0, 'rgba(255,240,200,1)');
        stroke.addColorStop(0.08, 'rgba(201,162,39,0.95)');
        stroke.addColorStop(0.5, 'rgba(150,112,24,0.9)');
        stroke.addColorStop(0.92, 'rgba(201,162,39,0.95)');
        stroke.addColorStop(1, 'rgba(255,240,200,1)');
      } else {
        const k = (Math.sin(s.t * 0.9) + 1) / 2;
        stroke = g.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
        stroke.addColorStop(0, 'rgb(150,112,24)');
        stroke.addColorStop(Math.max(0.01, Math.min(0.99, k)), 'rgb(255,236,190)');
        stroke.addColorStop(1, 'rgb(150,112,24)');
      }
      g.save();
      g.globalAlpha = a;
      g.strokeStyle = stroke;
      g.lineWidth = lw;
      g.strokeRect(r.x - lw / 2, r.y - lw / 2, r.w + lw, r.h + lw);
      g.globalAlpha = a * 0.5;
      g.lineWidth = Math.max(1, lw * 0.18);
      g.strokeStyle = 'rgba(' + GOLD.join(',') + ',0.9)';
      const o = lw * 2.2;
      g.strokeRect(r.x - o, r.y - o, r.w + o * 2, r.h + o * 2);
      g.restore();
    },
    onEvent() {},
    dispose() {}
  };

  window.AELight = window.AELight || {};
  window.AELight.stageLights = placeholder;
  window.AELight.registerStageLights = function (impl) {
    const prev = window.AELight.stageLights;
    if (prev && prev.dispose) try { prev.dispose(); } catch (e) {}
    window.AELight.stageLights = Object.assign({}, placeholder, impl);
    if (window.AELight._env && window.AELight.stageLights.init) window.AELight.stageLights.init(window.AELight._env);
  };
})();
