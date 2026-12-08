import { createHighlight } from '/modules/exhibition-highlight/index.js';
const $ = id => document.getElementById(id);
const zh = () => document.documentElement.lang === 'zh-Hant';
// Only text that already exists on the site (/eternal-sun) — nothing written for this page.
const STORY = {
  'o01': {
    zh: '盛明承載一個貼近生活的想法：即使經過陰暗、風雨或不確定，光與愛仍然存在。它邀請我們看見身邊的事物，也用真實的心感受自己的生命。\n\nAurelia 先開始創作，跟著當下浮現的色彩與形狀往下畫；之後 Elion 才加入，作品逐漸成為兩人的共創。創作時沒有預先設定最後的樣貌，完成之後才為它取名。',
    en: 'Eternal Sun — 盛明 — holds a simple idea: light and love remain part of life, even through uncertainty. It is an invitation to notice what is close to us, and to meet life with an open heart.\n\nAurelia began the painting first, following the colours and forms as they emerged. Elion joined later, and the work became a co-creation. The finished image was not planned in advance; the name came afterwards.'
  }
};
// Higher-resolution files that already exist in the exhibition folder, for the two works shown in the highlight.
const BIG = { o01: '/exhibition/art/eternal-sun-l.webp', o07: '/exhibition/art/flower-heart-bloom-l.webp' };
const HL_MAP = { 'eternal-sun': 'o01', 'flower-heart-bloom': 'o07' };

let works = [], cur = -1, lastFocus = null;
const title = w => !w.en ? '' : (zh() && w.zh && w.zh !== w.en ? w.zh + ' ' + w.en : w.en);
const credit = w => (zh() ? (w.creditZh || w.creditEn) : (w.creditEn || w.creditZh)) || '';
const story = w => { const s = STORY[w.id]; return s ? (zh() ? s.zh : s.en) : ''; };
const label = w => title(w) || (zh() ? 'AE Universe Creation 作品' : 'AE Universe Creation artwork');

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function renderGrid() {
  const g = $('exGrid');
  g.innerHTML = works.map((w, i) => {
    const ar = w.w / w.h, fw = (86 * Math.min(1, 1.18 * ar)).toFixed(1);
    return '<button class="ex-tile" type="button" data-i="' + i + '" aria-label="' + esc(label(w)) + '">' +
      '<span class="ex-slot"><span class="ex-frame" style="width:' + fw + '%"><span class="ex-mat">' +
      '<img src="' + esc(w.thumb) + '" width="' + w.w + '" height="' + w.h + '" alt="' + esc(w.alt || label(w)) + '" loading="lazy" decoding="async"></span></span></span>' +
      '<span class="ex-name">' + esc(title(w)) + '</span></button>';
  }).join('');
}
function refreshText() {
  document.querySelectorAll('.ex-tile').forEach((b, i) => { b.setAttribute('aria-label', label(works[i])); b.querySelector('.ex-name').textContent = title(works[i]); });
  const st = $('exStage'); if (st) st.dataset.id = '';
  if (cur >= 0) fillLb();
}

function fillLb() {
  const w = works[cur], img = $('exLbImg');
  const src = BIG[w.id] || w.src;
  if (img.getAttribute('src') !== src) { img.removeAttribute('src'); img.src = src; }
  img.alt = w.alt || label(w);
  $('exLbT').textContent = title(w); $('exLbC').textContent = credit(w); $('exLbS').textContent = story(w);
  $('exLbCap').hidden = !(title(w) || credit(w) || story(w));
  const a = $('exLbLink');
  if (w.linkHref) { a.hidden = false; a.href = w.linkHref; a.textContent = (zh() ? w.linkZh : w.linkEn) || w.linkEn || ''; } else { a.hidden = true; a.removeAttribute('href'); }
  $('exLb').setAttribute('aria-label', label(w));
}
function openLb(i) {
  lastFocus = document.activeElement;
  cur = (i + works.length) % works.length; fillLb();
  $('exLb').hidden = false; document.body.classList.add('ex-open'); $('exLb').scrollTop = 0;
  setHl(false); $('exX').focus({ preventScroll: true });
  // warm neighbours
  [cur + 1, cur - 1].forEach(k => { const n = works[(k + works.length) % works.length]; const im = new Image(); im.src = BIG[n.id] || n.src; });
}
function closeLb() {
  $('exLb').hidden = true; document.body.classList.remove('ex-open'); cur = -1; setHl(true);
  if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
}
const step = d => { if (cur >= 0) openLbKeep(cur + d); };
function openLbKeep(i) { cur = (i + works.length) % works.length; fillLb(); $('exLb').scrollTop = 0; const n = works[(cur + 1) % works.length]; const im = new Image(); im.src = BIG[n.id] || n.src; }

let hl = null, hlVisible = true, hlWanted = true;
function setHl(on) { hlWanted = on; if (hl) hl.setActive(on && hlVisible && !document.hidden); }

async function boot() {
  try {
    const r = await fetch('/assets/artwall/works-v2476.47.json', { cache: 'force-cache' });
    works = await r.json();
  } catch (e) { works = []; }
  renderGrid();
  $('exGrid').addEventListener('click', e => { const b = e.target.closest('.ex-tile'); if (b) openLb(+b.dataset.i); });
  $('exX').onclick = closeLb; $('exPrev').onclick = () => step(-1); $('exNext').onclick = () => step(1);
  $('exLb').addEventListener('click', e => { if (e.target === $('exLb') || e.target.classList.contains('ex-lb-in')) closeLb(); });
  document.addEventListener('keydown', e => {
    if ($('exLb').hidden) return;
    if (e.key === 'Escape') closeLb(); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'Tab') { const f = [$('exX'), $('exPrev'), $('exNext'), ...(!$('exLbLink').hidden ? [$('exLbLink')] : [])]; const i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
  });
  let sx = null;
  $('exLb').addEventListener('touchstart', e => { sx = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  $('exLb').addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1); }, { passive: true });
  new MutationObserver(refreshText).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  // highlight reel: framed paintings hang still, only the camera moves (module: exhibition-highlight)
  const stage = $('exStage'), cap = $('exCap');
  const openFromReel = () => { const id = stage.dataset.id; const i = works.findIndex(w => w.id === (HL_MAP[id] || '')); if (i >= 0) openLb(i); };
  stage.addEventListener('click', openFromReel);
  stage.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFromReel(); } });
  try {
    hl = createHighlight($('exHl'), {
      artBase: '/exhibition/art/',
      viewRect: (W, H) => ({ x: 0, y: 0, w: W, h: H }),
      onCaption(id, _w, op) {
        if (stage.dataset.id !== id) {
          stage.dataset.id = id;
          const w = works.find(x => x.id === HL_MAP[id]);
          $('exCapT').textContent = w ? title(w) : ''; $('exCapC').textContent = w ? credit(w) : '';
        }
        cap.style.opacity = op.toFixed(3);
      }
    });
    new IntersectionObserver(es => { hlVisible = es[0].isIntersecting; setHl(hlWanted); }, { threshold: 0.05 }).observe(stage);
    document.addEventListener('visibilitychange', () => setHl(hlWanted));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => hl.relayout());
    window.__aeHL = hl;
  } catch (e) { stage.hidden = true; cap.hidden = true; }
}
boot();
