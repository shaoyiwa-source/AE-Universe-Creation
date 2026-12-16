/* AE 畫框桌布產生器 — frame recipes and canvas renderer (v1) */
(function (global) {
  'use strict';

  const TOP_UI = 0.30;
  const BOT_UI = 0.16;

  const NORMAL = [
    { id: 'gold', tier: 'normal', zh: '香檳金細框', en: 'Champagne Gold',
      moulding: 0.011, mat: 0, fillet: 0,
      metal: ['#E8D5A8', '#C4A46A', '#8C6E3A', '#F3E6C2'],
      grain: false },
    { id: 'ink', tier: 'normal', zh: '墨黑細框', en: 'Ink Black',
      moulding: 0.011, mat: 0, fillet: 0,
      metal: ['#3A3A40', '#1A1A1E', '#0A0A0C', '#5A5A62'],
      grain: false },
    { id: 'ivory', tier: 'normal', zh: '暖白細框', en: 'Warm White',
      moulding: 0.011, mat: 0, fillet: 0,
      metal: ['#F4EFE4', '#E4D9C6', '#C8B79A', '#FFFBF3'],
      grain: false }
  ];

  const ADVANCED = [
    { id: 'museum', tier: 'advanced', zh: '館藏金框', en: 'Museum Gold',
      moulding: 0.028, mat: 0.038, fillet: 0.0045, mats: 1,
      matColor: '#F3EBDA', matColor2: null,
      metal: ['#E8D5A8', '#C4A46A', '#7A5C2C', '#F6E7C0'],
      grain: false, carved: false },
    { id: 'walnut', tier: 'advanced', zh: '胡桃木亞麻', en: 'Walnut & Linen',
      moulding: 0.032, mat: 0.042, fillet: 0.0038, mats: 1,
      matColor: '#EFE6D2', matColor2: null,
      metal: ['#6A4A32', '#3D2A1C', '#24160E', '#8B6848'],
      grain: 'walnut', filletMetal: ['#D4B475', '#A8884A', '#6E5528', '#E8D5A8'] },
    { id: 'carved', tier: 'advanced', zh: '雕花金框', en: 'Carved Gilt',
      moulding: 0.038, mat: 0.034, fillet: 0.004, mats: 1,
      matColor: '#F6EFE0', matColor2: null,
      metal: ['#E4C984', '#B8924A', '#6E4E1E', '#F3E0A8'],
      grain: false, carved: true, liner: '#2A2116' },
    { id: 'lacquer', tier: 'advanced', zh: '黑漆金邊', en: 'Lacquer & Fillet',
      moulding: 0.026, mat: 0.028, fillet: 0.0042, mats: 2,
      matColor: '#EFE8D6', matColor2: '#D8D0BE',
      metal: ['#2C2C32', '#111114', '#000000', '#5A5A62'],
      grain: false, gloss: true,
      filletMetal: ['#E8D5A8', '#C4A46A', '#8C6E3A', '#F3E6C2'] }
  ];

  const ALL = NORMAL.concat(ADVANCED);
  const byId = Object.create(null);
  ALL.forEach(function (p) { byId[p.id] = p; });

  function wallFill(ctx, w, h, wall) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    if (wall === 'paper') {
      g.addColorStop(0, '#F4EFE4');
      g.addColorStop(1, '#E6DCC8');
    } else {
      g.addColorStop(0, '#16161A');
      g.addColorStop(1, '#0A0A0C');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  function grainPattern(kind, size) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = kind === 'walnut' ? '#3D2A1C' : '#B59267';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const yy = Math.random() * 256;
      const alpha = 0.04 + Math.random() * 0.09;
      x.strokeStyle = Math.random() > 0.5 ? 'rgba(255,220,180,' + alpha + ')' : 'rgba(20,10,4,' + (alpha + 0.04) + ')';
      x.lineWidth = 0.6 + Math.random() * 1.4;
      x.beginPath();
      x.moveTo(0, yy);
      x.bezierCurveTo(80, yy + (Math.random() * 8 - 4), 160, yy + (Math.random() * 10 - 5), 256, yy + (Math.random() * 6 - 3));
      x.stroke();
    }
    return c;
  }

  function bevelSides(ctx, x, y, w, h, t, colors) {
    // colors: [hi, mid, lo, glint]
    const [hi, mid, lo, glint] = colors;
    // top
    let g = ctx.createLinearGradient(0, y, 0, y + t);
    g.addColorStop(0, glint); g.addColorStop(0.35, hi); g.addColorStop(1, mid);
    ctx.fillStyle = g; ctx.fillRect(x, y, w, t);
    // bottom
    g = ctx.createLinearGradient(0, y + h - t, 0, y + h);
    g.addColorStop(0, mid); g.addColorStop(0.55, lo); g.addColorStop(1, lo);
    ctx.fillStyle = g; ctx.fillRect(x, y + h - t, w, t);
    // left
    g = ctx.createLinearGradient(x, 0, x + t, 0);
    g.addColorStop(0, hi); g.addColorStop(1, mid);
    ctx.fillStyle = g; ctx.fillRect(x, y, t, h);
    // right
    g = ctx.createLinearGradient(x + w - t, 0, x + w, 0);
    g.addColorStop(0, mid); g.addColorStop(1, lo);
    ctx.fillStyle = g; ctx.fillRect(x + w - t, y, t, h);
    // miters: cover corners with triangles so joints read as 45°
    ctx.fillStyle = mid;
    // already painted; darken inner edge
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = Math.max(1, t * 0.06);
    ctx.strokeRect(x + t, y + t, w - 2 * t, h - 2 * t);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  function applyGrain(ctx, x, y, w, h, t, kind) {
    const pat = ctx.createPattern(grainPattern(kind), 'repeat');
    if (!pat) return;
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = pat;
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.rect(x + t, y + t, w - 2 * t, h - 2 * t);
    ctx.clip('evenodd');
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  function drawCarvedCorners(ctx, x, y, w, h, t, color) {
    const r = t * 0.9;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, t * 0.08);
    ctx.globalAlpha = 0.85;
    function leaf(cx, cy, rot) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(r * 0.6, -r * 0.25, r * 1.15, 0);
      ctx.quadraticCurveTo(r * 0.6, r * 0.25, 0, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-r * 0.25, r * 0.6, 0, r * 1.15);
      ctx.stroke();
      ctx.restore();
    }
    leaf(x + t * 0.55, y + t * 0.55, 0);
    leaf(x + w - t * 0.55, y + t * 0.55, Math.PI / 2);
    leaf(x + w - t * 0.55, y + h - t * 0.55, Math.PI);
    leaf(x + t * 0.55, y + h - t * 0.55, -Math.PI / 2);
    // inner bead
    ctx.globalAlpha = 0.55;
    ctx.strokeRect(x + t * 0.38, y + t * 0.38, w - t * 0.76, h - t * 0.76);
    ctx.restore();
  }

  function containRect(imgW, imgH, boxX, boxY, boxW, boxH) {
    const r = Math.min(boxW / imgW, boxH / imgH);
    const dw = imgW * r, dh = imgH * r;
    return { x: boxX + (boxW - dw) / 2, y: boxY + (boxH - dh) / 2, w: dw, h: dh, scale: r };
  }

  function frameRectForCanvas(W, H, framed) {
    const safeTop = H * TOP_UI;
    const safeBot = H * (1 - BOT_UI);
    if (!framed) return { x: 0, y: 0, w: W, h: H, safeTop: safeTop, safeBot: safeBot };
    const padX = W * 0.08;
    const top = safeTop + H * 0.02;
    const bot = safeBot - H * 0.02;
    return { x: padX, y: top, w: W - padX * 2, h: bot - top, safeTop: safeTop, safeBot: safeBot };
  }

  function drawPainting(ctx, img, x, y, w, h) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const dest = containRect(srcW, srcH, x, y, w, h);
    // If the destination is larger than the source, do not upscale — letterbox with the already-clipped area
    // and draw at 1:1 centered (or scale down only).
    const scale = Math.min(1, dest.w / srcW, dest.h / srcH);
    const dw = srcW * (dest.w / srcW <= 1 && dest.h / srcH <= 1 ? Math.min(dest.w / srcW, dest.h / srcH) : scale);
    // always downscale or 1:1: use contain, but if contain would upscale, draw at native size centered
    if (srcW < w || srcH < h) {
      const dww = Math.min(srcW, w);
      const dhh = Math.min(srcH, h);
      // contain without upscale
      const r = Math.min(w / srcW, h / srcH, 1);
      const dw2 = srcW * r, dh2 = srcH * r;
      ctx.drawImage(img, 0, 0, srcW, srcH, x + (w - dw2) / 2, y + (h - dh2) / 2, dw2, dh2);
    } else {
      ctx.drawImage(img, 0, 0, srcW, srcH, dest.x, dest.y, dest.w, dest.h);
    }
    ctx.restore();
  }

  function drawFramed(ctx, img, W, H, preset, wall) {
    const box = frameRectForCanvas(W, H, true);
    wallFill(ctx, W, H, wall);
    const t = Math.max(6, Math.round(W * preset.moulding));
    const matT = preset.mat ? Math.max(8, Math.round(W * preset.mat)) : 0;
    const filT = preset.fillet ? Math.max(1, Math.round(W * preset.fillet)) : 0;
    const innerMat2 = (preset.mats === 2) ? Math.max(6, Math.round(matT * 0.38)) : 0;
    const linerT = preset.liner ? Math.max(2, Math.round(t * 0.22)) : 0;
    const chrome = t + linerT + matT + innerMat2 + filT;
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const maxInnerW = box.w - 2 * chrome;
    const maxInnerH = box.h - 2 * chrome;
    const r = Math.min(maxInnerW / srcW, maxInnerH / srcH, 1); // never upscale
    const artW = srcW * r, artH = srcH * r;
    const fw = artW + 2 * chrome, fh = artH + 2 * chrome;
    const fx = box.x + (box.w - fw) / 2;
    const fy = box.y + (box.h - fh) / 2;

    // drop shadow of the frame on the wall
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = Math.round(W * 0.035);
    ctx.shadowOffsetY = Math.round(H * 0.008);
    ctx.fillStyle = '#000';
    ctx.fillRect(fx, fy, fw, fh);
    ctx.restore();

    const metal = preset.metal;
    bevelSides(ctx, fx, fy, fw, fh, t, metal);
    if (preset.grain) applyGrain(ctx, fx, fy, fw, fh, t, preset.grain);
    if (preset.gloss) {
      ctx.save();
      const sheen = ctx.createLinearGradient(fx, fy, fx + fw, fy + t);
      sheen.addColorStop(0, 'rgba(255,255,255,0.0)');
      sheen.addColorStop(0.45, 'rgba(255,255,255,0.16)');
      sheen.addColorStop(1, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(fx, fy, fw, t * 0.7);
      ctx.restore();
    }
    if (preset.carved) drawCarvedCorners(ctx, fx, fy, fw, fh, t, metal[3] || metal[0]);

    let ix = fx + t, iy = fy + t, iw = fw - 2 * t, ih = fh - 2 * t;
    if (preset.liner) {
      const lin = Math.max(2, Math.round(t * 0.22));
      ctx.fillStyle = preset.liner;
      ctx.fillRect(ix, iy, iw, ih);
      ix += lin; iy += lin; iw -= 2 * lin; ih -= 2 * lin;
    }
    if (matT) {
      ctx.fillStyle = preset.matColor || '#F3EBDA';
      ctx.fillRect(ix, iy, iw, ih);
      // soft mat inner shade
      ctx.strokeStyle = 'rgba(80,60,30,0.18)';
      ctx.lineWidth = 1;
      ctx.strokeRect(ix + 0.5, iy + 0.5, iw - 1, ih - 1);
      ix += matT; iy += matT; iw -= 2 * matT; ih -= 2 * matT;
    }
    if (innerMat2) {
      ctx.fillStyle = preset.matColor2 || '#D8D0BE';
      ctx.fillRect(ix, iy, iw, ih);
      ix += innerMat2; iy += innerMat2; iw -= 2 * innerMat2; ih -= 2 * innerMat2;
    }
    if (filT) {
      const fm = preset.filletMetal || metal;
      bevelSides(ctx, ix, iy, iw, ih, filT, fm);
      ix += filT; iy += filT; iw -= 2 * filT; ih -= 2 * filT;
    }
    // painting well — slight inner shadow
    ctx.save();
    ctx.beginPath();
    ctx.rect(ix, iy, iw, ih);
    ctx.clip();
    ctx.fillStyle = '#111';
    ctx.fillRect(ix, iy, iw, ih);
    drawPainting(ctx, img, ix, iy, iw, ih);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ix + 0.5, iy + 0.5, iw - 1, ih - 1);

    return { frame: [fx, fy, fx + fw, fy + fh], art: [ix, iy, ix + iw, iy + ih], safeTop: box.safeTop, safeBot: box.safeBot };
  }

  function drawFullBleed(ctx, img, W, H, wall) {
    wallFill(ctx, W, H, wall);
    // cover the canvas, center-crop (lock-screen full bleed). Source is never upscaled.
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const cover = Math.max(W / srcW, H / srcH);
    if (cover > 1) {
      // would upscale — contain instead, letterbox with wall
      const r = Math.min(W / srcW, H / srcH, 1);
      const dw = srcW * r, dh = srcH * r;
      ctx.drawImage(img, 0, 0, srcW, srcH, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      const dw = srcW * cover, dh = srcH * cover;
      ctx.drawImage(img, 0, 0, srcW, srcH, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }
    const box = frameRectForCanvas(W, H, false);
    return { frame: [0, 0, W, H], art: [0, 0, W, H], safeTop: box.safeTop, safeBot: box.safeBot };
  }

  function render(ctx, opts) {
    const W = opts.width, H = opts.height;
    const img = opts.image;
    const wall = opts.wall || 'graphite';
    if (opts.fullBleed || opts.frameId === 'none' || !opts.frameId) {
      return drawFullBleed(ctx, img, W, H, wall);
    }
    const preset = byId[opts.frameId] || byId.gold;
    return drawFramed(ctx, img, W, H, preset, wall);
  }

  global.AEFrame = {
    TOP_UI: TOP_UI,
    BOT_UI: BOT_UI,
    NORMAL: NORMAL,
    ADVANCED: ADVANCED,
    ALL: ALL,
    byId: byId,
    render: render,
    frameRectForCanvas: frameRectForCanvas
  };
})(typeof window !== 'undefined' ? window : globalThis);
