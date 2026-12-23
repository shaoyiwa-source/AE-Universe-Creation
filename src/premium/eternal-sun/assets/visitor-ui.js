/* Visitor-facing entry for /premium/eternal-sun/ — adapter for the shared /assets/ae-visitor-entry.js.
   2026-11-19: cover with title only, tap starts the music; faint 「輕觸畫面」; gold dots; mode row under
   the art ending in 「說明」. The 11/17 ? button and first-visit intro are gone. Engine untouched. */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const Q = new URLSearchParams(location.search);
  const MODES = [
    { id: 'home', zh: '聲光', en: 'Show' },
    { id: 'pulse', zh: '脈衝', en: 'Pulse' },
    { id: 'club', zh: '夜店', en: 'Club' },
    { id: 'breath', zh: '柔光', en: 'Soft' },
    { id: 'gem', zh: '寶石', en: 'Gem' },
    { id: 'calm', zh: '原畫', en: 'Art' }
  ]; /* 11/28 Owner: Show (聲光) first, Art last; others shift. Labels unchanged. */
  const HELP = {
    zh: [
      '這是可以互動的聲光畫作：碰畫面會發光，並播放音樂。',
      '下面這排可以切換光效模式。',
      '跟著節拍點畫面，光會更亮。',
      '雙指可以放大。',
      '右下角 ⚙ 可以調整更多設定。',
      '請打開聲音或戴上耳機。'
    ],
    en: [
      'An interactive light-and-sound painting: touching it makes light and plays music.',
      'Use the row below to switch light modes.',
      'Tap on the beat for stronger light.',
      'Pinch to zoom.',
      'The ⚙ button (bottom right) has more settings.',
      'Turn the sound on or use headphones.'
    ]
  };
  const isEn = () => {
    const S = window.__premium && window.__premium.S;
    if (S && S.lang) return S.lang === 'en';
    return document.documentElement.lang === 'en';
  };

  function hideOldChrome() {
    document.documentElement.classList.add('ae-intro-seen');
    const intro = $('#aeIntro');
    if (intro) { intro.setAttribute('hidden', ''); intro.setAttribute('aria-hidden', 'true'); intro.classList.remove('on'); }
    const hint = $('#hint'); if (hint) hint.setAttribute('hidden', '');
    const oh = $('#openhint'); if (oh) oh.setAttribute('hidden', '');
    const old = $('#aeHelp'); if (old) old.remove();
  }

  function waitPremium(fn) {
    if (window.__premium && window.__premium.applyPreset && window.__premium.L) { fn(); return; }
    let n = 0;
    const t = setInterval(() => {
      n++;
      if ((window.__premium && window.__premium.applyPreset && window.__premium.L) || n > 120) { clearInterval(t); fn(); }
    }, 50);
  }

  if (Q.get('exhibitor') === '1') {
    document.documentElement.classList.add('ae-intro-seen');
    const intro = $('#aeIntro'); if (intro) intro.remove();
    return;
  }
  hideOldChrome();

  let ve = null;
  /* 2026-12-22: page loaded with the address bar hidden, then the bar appears (viewport ~745/720): the bottom dock rises into the mode row.
     Keep them apart without moving the painting or the mode row: first tuck away the small song name above the dock buttons, then, only if still tight,
     lower the dock toward the bottom edge and shrink the play button just enough (never below 44px). Restored as soon as there is room again. */
  function keepDockClear1222(row) {
    const dock = document.getElementById('dock'); if (!dock || !row.offsetHeight) return;
    const root = document.documentElement, body = document.body;
    const coarse = matchMedia('(pointer: coarse)').matches || matchMedia('(hover: none)').matches;
    const sb = parseFloat(getComputedStyle(root).getPropertyValue('--sab')) || 0, base = Math.max(14, sb), GAP = 6;
    const rowB = row.getBoundingClientRect().bottom;
    let noname = false, db = null, play = null;
    if (coarse && innerWidth <= 1024 && innerHeight < (parseFloat(getComputedStyle(root).getPropertyValue('--ae-sh')) || innerHeight)) {
      if (innerHeight - base - 89 < rowB + GAP) noname = true;
      if (noname && innerHeight - base - 66 < rowB + GAP) {
        db = 4;
        play = Math.max(44, Math.min(66, Math.floor(innerHeight - db - (rowB + GAP))));
      }
    }
    body.classList.toggle('ae-bar-noname', noname);
    body.classList.toggle('ae-bar-tight', db !== null);
    if (db !== null) { root.style.setProperty('--ae-dock-b', db + 'px'); root.style.setProperty('--ae-play', play + 'px'); }
  }
  /* 2026-12-22 enlarged phone painting: with the address bar shown (~745/720) the dock rises over the mode row.
     The painting and the heading stay put; the mode row moves up into the free band between the painting switcher and the painting,
     so the mode row and the dock stay apart and tappable. It returns under the painting as soon as there is room again. */
  function liftRowForBar1222(row) {
    if (!document.body.classList.contains('ae-phone-big') || innerWidth >= innerHeight) return;
    const dock = document.getElementById('dock'), sw = document.getElementById('artsw'), p = (window.__premium || {}).L && window.__premium.L.p;
    if (!dock || !sw || !p || !p.w || !row.offsetHeight) return;
    const st = document.getElementById('stage'), top0 = st ? st.getBoundingClientRect().top : 0;
    const rr = row.getBoundingClientRect(), dr = dock.getBoundingClientRect(), sr = sw.getBoundingClientRect(), GAP = 6;
    const artTop = top0 + p.y;
    row.classList.remove('ae-row-lifted');
    if (!(dr.top < rr.bottom + GAP && dr.bottom > rr.top)) return;
    if (artTop - sr.bottom >= rr.height + 2 * GAP) {
      const top = Math.round(sr.bottom + (artTop - sr.bottom - rr.height) / 2);
      row.style.top = top + 'px'; row.classList.add('ae-row-lifted');
    } else if (dr.top - GAP - rr.height >= artTop) {
      row.style.top = Math.round(dr.top - GAP - rr.height) + 'px'; row.classList.add('ae-row-lifted');
    }
  }
  /* 2026-12-23 Owner: on a real phone the play circle's top cut into the painting's bottom edge. On portrait phones the bottom controls now form one
     stack that follows the live bottom edge (song name, player row), with the mode row just above it, always >= 12px below the painting frame.
     When the bars leave too little room under the painting, the mode row rests in the free band between the switcher and the painting instead. */
  function stackPortrait1223(row) {
    if (!document.body.classList.contains('ae-phone-big') || innerWidth >= innerHeight) return;
    const dock = document.getElementById('dock'), sw = document.getElementById('artsw'), P = window.__premium || {}, p = P.L && P.L.p;
    if (!dock || !sw || !p || !p.w || !row.offsetHeight) return;
    const st = document.getElementById('stage'), top0 = st ? st.getBoundingClientRect().top : 0, F = 5, GAP = 12;
    const root = document.documentElement, sb = parseFloat(getComputedStyle(root).getPropertyValue('--sab')) || 0;
    const short = innerHeight <= 700;
    document.body.classList.toggle('ae-short-noname', short);
    const play = short ? 52 : 66;
    root.style.setProperty('--ae-play2', play + 'px');
    document.body.classList.toggle('ae-short-play', short);
    const base = Math.max(short ? 10 : 14, sb);
    const dockH = (short ? 0 : 23) + play;
    const dockTop = innerHeight - base - dockH;
    const tn = document.getElementById('trackname');
    const rh = row.offsetHeight;
    /* 2026-12-23 v6: address bar shown on a tall phone (e.g. 390x740): if the rising player row would reach the mode row resting under the painting,
       tuck the small song name away first, then shrink the play circle just enough (never below 44px). The painting itself never moves. */
    if (!short) {
      const frameB0 = top0 + p.y + p.h + F;
      const need = frameB0 + 18 + rh + 10;
      if (dockTop < need) {
        document.body.classList.add('ae-short-noname');
        let dt = innerHeight - base - play;
        if (dt < need) {
          const pl = Math.max(44, Math.min(play, Math.floor(play - (need - dt))));
          root.style.setProperty('--ae-play2', pl + 'px'); document.body.classList.add('ae-short-play');
        }
      }
    }
    const dockTop2 = document.getElementById('dock').getBoundingClientRect().top;
    const belowTop = Math.min(dockTop, dockTop2) - 10 - rh;
    const frameB = top0 + p.y + p.h + F, frameT = top0 + p.y - F;
    const sr = sw.getBoundingClientRect();
    row.classList.remove('ae-row-lifted');
    /* 2026-12-23 v6: the mode row rests ~18px under the painting's gold frame (as on the Production page) instead of dropping to the song name */
    const nearTop = Math.round(frameB + 18);
    if (nearTop <= belowTop && nearTop >= frameB + GAP) {
      row.style.top = nearTop + 'px';
    } else if (belowTop >= frameB + GAP) {
      row.style.top = Math.round(belowTop) + 'px';
    } else {
      const top = Math.round(sr.bottom + Math.max(6, (frameT - GAP - rh - sr.bottom) / 2));
      row.style.top = top + 'px'; row.classList.add('ae-row-lifted');
    }
    row.style.bottom = 'auto';
  }
  /* 2026-12-23: the ~3 s opening note keeps clear of the heading; on landscape phones it overlapped "Hand-painted art". If it touches the heading or a control,
     it moves to the free spot inside the painting nearest its place, keeping >= 10px from the frame. */
  function placeToastClear1223() {
    const t = document.getElementById('aeToast'); if (!t || t.classList.contains('gone') || !document.body.classList.contains('ae-phone-big')) return;
    const P = window.__premium || {}, p = P.L && P.L.p; if (!p || !p.w) return;
    const st = document.getElementById('stage'), sr = st ? st.getBoundingClientRect() : { left: 0, top: 0 };
    const copy = document.querySelector('#hp89 .hp89-copy');
    const obs = [];
    if (copy && document.body.classList.contains('home-mode')) { for (const e of copy.querySelectorAll('h1,.kicker')) { const r = e.getBoundingClientRect(); if (r.height > 2 && getComputedStyle(e).display !== 'none') obs.push(r); } }
    for (const e of document.querySelectorAll('#artsw,#aeModes,#dock,#open,#hp89 .ae-fx-dock')) { const r = e.getBoundingClientRect(); if (r.width > 2) obs.push(r); }
    const host = t.offsetParent || t.parentNode, hr = host.getBoundingClientRect();
    const tr = t.getBoundingClientRect(), G = 10;
    const hit = T => obs.some(o => o.right + 6 > tr.left && o.left - 6 < tr.right && o.bottom + 6 > T && o.top - 6 < T + tr.height);
    if (!hit(tr.top)) return;
    const top0 = sr.top + p.y + 5 + G, bot0 = sr.top + p.y + p.h - 5 - G - tr.height;
    let best = null;
    for (let T = top0; T <= bot0; T += 3) { if (!hit(T) && (best === null || Math.abs(T - tr.top) < Math.abs(best - tr.top))) best = T; }
    if (best !== null) t.style.top = Math.round(best - hr.top) + 'px';
  }
  setInterval(placeToastClear1223, 60);
  /* 2026-12-23: the About sheet title follows the interface language (English showed the Chinese title) */
  setInterval(() => { const h = document.getElementById('aeHelpTitle'); if (!h) return; const want = isEn() ? 'Eternal Sun Light & Sound Exhibition System' : '盛明聲光展演系統'; if (h.textContent !== want) h.textContent = want; }, 150);
  function rowFloorTop(row) {
    /* lowest allowed top = the 11/17 fixed slot above the transport controls */
    const sb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0;
    const SH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ae-sh')) || innerHeight; /* 2026-12-22: follow the steady stage height so the mode row stays with the painting when the address bar moves */
    return SH - Math.max(14, sb) - 108 - row.offsetHeight;
  }
  function boot() {
    const P = window.__premium || {};
    ve = window.AEVisitorEntry.create({
      title: '盛明聲光展演系統',
      noCover: true,
      toast: '盛明聲光展演系統：可以互動的聲光畫作',
      toastEn: 'Eternal Sun Light & Sound Exhibition System: An interactive light-and-sound painting',
      artSrc: '/assets/eternal-sun-canonical-1110x1536.jpg',
      isEn,
      modes: MODES,
      help: HELP,
      hintY: 0.845,
      current: () => (P.S && P.S.preset) || 'home',
      setMode: id => { if (typeof P.applyPreset === 'function') P.applyPreset(id); },
      start: () => {
        /* same path as a real tap on the painting: starts the music in this gesture and shows a burst */
        const p = P.L && P.L.p;
        if (p && p.w && typeof P.artTap === 'function') P.artTap(p.x + p.w * 0.515, p.y + p.h * 0.5);
        else if (P.audio && P.audio.paused) { const r = P.audio.play(); if (r && r.catch) r.catch(() => {}); }
      },
      cueHost: () => document.getElementById('stage') || document.body,
      artRect: () => { const p = P.L && P.L.p; return p && p.w ? { x: p.x, y: p.y, w: p.w, h: p.h } : null; },
      mountRow: row => document.body.appendChild(row),
      placeRow: row => {
        const p = P.L && P.L.p;
        if (!p || !p.w) return;
        const st = document.getElementById('stage');
        const top0 = st ? st.getBoundingClientRect().top : 0;
        const want = top0 + p.y + p.h + 8;
        const top = Math.round(Math.min(want, rowFloorTop(row)));
        if (row.style.top !== top + 'px') { row.style.top = top + 'px'; row.style.bottom = 'auto'; }
        keepDockClear1222(row);
        liftRowForBar1222(row);
        stackPortrait1223(row);
        if (document.body.classList.contains('ae-phone-big') && p) { const rs = document.documentElement.style; const sl = (st ? st.getBoundingClientRect().left : 0); rs.setProperty('--ae-side-l', Math.round(sl + p.x) + 'px'); rs.setProperty('--ae-art-r', Math.round(sl + p.x + p.w) + 'px'); }
        /* Owner 11/19 14:55: 經典首頁 "Hand-painted art" sat too high — anchor it (and ✦) just above the painting's bottom edge / the mode row */
        const copy = document.querySelector('#hp89 .hp89-copy'), dock = document.querySelector('#hp89 .ae-fx-dock');
        if (copy && document.body.classList.contains('home-mode')) {
          /* landscape phone: the painting is small, so size the copy to the painting instead of the screen */
          const land = innerWidth > innerHeight && innerHeight <= 520, h1 = copy.querySelector('h1'), kk = copy.querySelector('.kicker');
          const want = land ? [Math.round((st ? st.getBoundingClientRect().left : 0) + p.x + 12) + 'px', Math.round(p.w - 24) + 'px', Math.round(p.w * 0.105) + 'px', Math.max(9, Math.round(p.w * 0.042)) + 'px'] : ['', '', '', ''];
          if (copy.style.width !== want[1] || copy.style.left !== want[0]) { copy.style.left = want[0]; copy.style.width = want[1]; if (h1) h1.style.fontSize = want[2]; if (kk) kk.style.display = land ? 'none' : ''; }
          if (dock && land) { /* 2026-12-23: the fx button rests in the left band under the settings button, clear of the player row on the right */ const op = document.getElementById('open').getBoundingClientRect(), l = Math.round(op.left + op.width / 2 - 22) + 'px', t2 = Math.round(op.bottom + 12) + 'px'; if (dock.style.left !== l || dock.style.top !== t2) { dock.style.left = l; dock.style.top = t2; dock.style.right = 'auto'; dock.style.bottom = 'auto'; } }
          else if (dock && dock.style.left) { dock.style.left = ''; dock.style.top = ''; dock.style.right = ''; dock.style.bottom = ''; }
          /* 2026-12-23 v6: on landscape phones `top` is the side mode pill's vertical centre band, which pulled the heading up across the core; anchor to the painting bottom there */
          const edge = (land ? top0 + p.y + p.h : Math.min(top0 + p.y + p.h, top)) - (land ? 8 : 6), cr = copy.getBoundingClientRect();
          if (cr.height && Math.abs(cr.bottom - edge) > 1) {
            const b = Math.max(12, Math.round(parseFloat(getComputedStyle(copy).bottom) + (cr.bottom - edge))) + 'px';
            copy.style.bottom = b; if (dock && innerWidth <= 520 && !land) { dock.style.bottom = b; dock.style.top = 'auto'; }
          }
        }
      }
    });
    document.addEventListener('ae-premium-tap', e => {
      const st = document.getElementById('stage'), r = st ? st.getBoundingClientRect() : { left: 0, top: 0 };
      if (e.detail && performance.now() - ve.state.coverTapAt > 350) ve.tapAt(r.left + e.detail.x, r.top + e.detail.y);
      /* the real tap already went through premium's own artTap (music + burst); only clear the hint here */
      ve.firstTap(true);
    });
    const lang = $('#lang');
    if (lang) lang.addEventListener('click', () => setTimeout(() => ve.relang(), 0));
    const _ap = P.applyPreset;
    if (typeof _ap === 'function') P.applyPreset = function (k) { const r = _ap.apply(this, arguments); ve.syncModes(); return r; };
    document.body.setAttribute('data-ae-preset', (P.S && P.S.preset) || 'calm');
  }
  waitPremium(boot);

  /* 2026-12-22 22:36 Owner: on phones, a few seconds after the music starts with no tool use, the tools fade away gently so only the painting stays;
     one light tap brings them back with a soft fade. A drag only plays the light. Tools stay while paused, before playback, while zoomed,
     while settings / panels / help / glow drawing / overview are open, and come back when a tool receives keyboard focus. */
  (function toolsFade1222() {
    const IDLE = 4200;
    const TOOLS = '#artsw,#aeModes,#dock,#open,#openhint,#hp89 .ae-fx-dock,#hint,.ae-site-version-footer';
    const PANELS = '#panel,#aeHelpSheet,#glowbar,#cardview,#grid83,#ringbar,#ringedit,#aeIntro';
    const audio = document.getElementById('music');
    let timer = 0, g = null, lastReveal = -1e9;
    const phone = () => document.body.classList.contains('ae-phone-big');
    const hidden = () => document.body.classList.contains('ae-tools-hidden');
    const shown = el => { if (!el || el.hidden) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05; };
    const busy = () => {
      const P = window.__premium || {};
      if (!audio || audio.paused || audio.ended) return true;
      if (document.body.classList.contains('ui') || document.body.classList.contains('glow-on') || document.body.classList.contains('grid83-open') || document.body.classList.contains('ringedit')) return true;
      const z = document.getElementById('zreset'); if (z && !z.hidden) return true;
      if (P.Z && P.Z.s > 1.01) return true;
      for (const el of document.querySelectorAll(PANELS)) if (shown(el)) return true;
      const tray = document.getElementById('aeFxTray'); if (tray && !tray.hidden && shown(tray)) return true;
      return false;
    };
    function arm() { clearTimeout(timer); timer = setTimeout(maybeHide, IDLE); }
    function maybeHide() { if (!phone() || busy()) { document.body.classList.remove('ae-tools-hidden'); if (phone()) arm(); return; } document.body.classList.add('ae-tools-hidden'); }
    /* only a tap that really brought hidden tools back arms the click guard; focus / keyboard reveals must leave the tool's own click working */
    function reveal(byTap) { document.body.classList.remove('ae-tools-hidden'); if (byTap) lastReveal = performance.now(); arm(); }
    document.addEventListener('pointerdown', e => {
      if (!e.isPrimary) { g = null; return; }
      const onTool = !!(e.target && e.target.closest && e.target.closest(TOOLS + ',' + PANELS + ',#zreset,#hp89 .ae-fx-tray'));
      g = { x: e.clientX, y: e.clientY, t: performance.now(), wasHidden: hidden(), onTool, multi: false, moved: false };
    }, true);
    document.addEventListener('pointermove', e => { if (g && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 10) g.moved = true; }, true);
    document.addEventListener('pointerup', e => {
      const k = g; g = null; if (!k || !phone()) return;
      const tap = !k.moved && Math.hypot(e.clientX - k.x, e.clientY - k.y) <= 10 && performance.now() - k.t < 450;
      if (k.wasHidden) { if (window.__aeTools1222) window.__aeTools1222.swallowTap = true; if (tap) reveal(true); setTimeout(() => { if (window.__aeTools1222) window.__aeTools1222.swallowTap = false; }, 0); return; }   // the revealing tap only brings the tools back
      if (k.onTool || !tap) { arm(); return; }          // tool use / drags: keep tools, restart the idle timer
      arm();
    }, true);
    document.addEventListener('pointercancel', () => { g = null; }, true);
    /* 2026-12-23 v9b: the full-screen × is always a deliberate way out. While the phone tools rest hidden, the tap on × also brings them back,
       and that reveal used to swallow the very same click for 700 ms, so the first tap on × did nothing. The × now always receives its click. */
    document.addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('#aeFsClose')) return; if (performance.now() - lastReveal < 700 && phone()) { e.stopPropagation(); e.preventDefault(); } }, true);
    document.addEventListener('focusin', e => { if (phone() && e.target && e.target.closest && e.target.closest(TOOLS + ',' + PANELS)) reveal(); });
    document.addEventListener('keydown', () => { if (phone()) reveal(); });
    if (audio) { audio.addEventListener('play', () => { if (phone()) arm(); }); audio.addEventListener('pause', () => { document.body.classList.remove('ae-tools-hidden'); clearTimeout(timer); }); }
    window.addEventListener('resize', () => { if (!phone()) document.body.classList.remove('ae-tools-hidden'); });
    setInterval(() => { if (hidden() && (!phone() || busy())) document.body.classList.remove('ae-tools-hidden'); }, 300);
    window.__aeTools1222 = { reveal, hidden, get revealedAt() { return lastReveal; }, swallowTap: false };
  })();

  /* 2026-12-23 v6: before the first start the controls rest hidden and untappable (they used to be tappable over the opening painting). */
  (function prestart1223() {
    const audio = document.getElementById('music');
    document.body.classList.add('ae-prestart');
    const done = () => { document.body.classList.remove('ae-prestart'); };
    if (audio) audio.addEventListener('play', done);
    document.addEventListener('ae-premium-tap', done);
    setInterval(() => { if (document.body.classList.contains('ae-prestart') && ((audio && !audio.paused) || document.body.classList.contains('ui'))) done(); }, 400);
  })();

  /* 2026-12-23 v6 Owner: one-tap full-screen playback. The button hides every control and shows only the painting with its sound and light.
     Desktop / Android / iPad also enter real full screen; iPhone Safari (no element full screen) uses the same in-page full-bleed view.
     v9: only the × button, Esc or leaving real full screen brings the controls back; taps and drags on the painting only play the light. */
  (function fullscreen1223() {
    const btn = document.createElement('button');
    btn.id = 'aeFsBtn'; btn.type = 'button';
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
    document.body.appendChild(btn);
    const label = () => { const en = isEn(); btn.setAttribute('aria-label', en ? 'Fullscreen' : '全螢幕'); btn.title = en ? 'Fullscreen' : '全螢幕'; };
    label(); setInterval(label, 500);
    const on = () => document.body.classList.contains('ae-fs');
    const relayout = () => { try { dispatchEvent(new Event('resize')); } catch (e) {} };
    /* 2026-12-23 v8: Owner — on shorter portrait phones (address bar shown, iPhone SE) the full-screen button resting above the gear
       reached up into the right end of the mode row. The button now keeps its familiar place above the gear whenever that place has a clear
       12px berth on every side; when the mode row comes close, it glides to the top-right corner beside the painting switcher, and on the
       narrowest phones the switcher glides left just enough to keep that 12px berth. Every placement respects the safe-area insets. */
    const FS_S = 40, FS_GAP = 12;
    function safeIns() {
      let d = document.getElementById('aeFsSafe');
      if (!d) { d = document.createElement('div'); d.id = 'aeFsSafe'; d.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(d); }
      const cs = getComputedStyle(d);
      return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
    }
    const shown = e => { let n = e; while (n && n.nodeType === 1) { const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; n = n.parentElement; } const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    function obstacles() {
      const out = [];
      const add = e => { if (e && shown(e)) { const r = e.getBoundingClientRect(); out.push([r.left, r.top, r.right, r.bottom]); } };
      const art = document.getElementById('art');
      if (art) { const r = art.getBoundingClientRect(); if (r.width > 0 && r.height > 0) out.push([r.left, r.top, r.right, r.bottom]); }
      ['#open', '#aeModes', '#artsw', '#aeTop', '#trackname', '#drep84', '#dprev', '#dplay', '#dnext', '#hp89 .hp89-copy', '#hp89 .hp89-logo', '.ae-site-version-footer', '#aeFxButton', '#openhint', '#hint', '#zreset', '#brand', '#glowbar'].forEach(s => document.querySelectorAll(s).forEach(add));
      return out;
    }
    function place() {
      if (on()) return;
      const open = document.getElementById('open'); if (!open) return;
      const swEl = document.getElementById('artsw');
      if (swEl && swEl.style.translate) swEl.style.removeProperty('translate');
      const si = safeIns();
      const mT = Math.max(FS_GAP, si.t), mR = Math.max(FS_GAP, si.r), mB = Math.max(FS_GAP, si.b), mL = Math.max(FS_GAP, si.l);
      const obs = obstacles();
      const clear = (l, t) => {
        if (l < mL - 0.5 || t < mT - 0.5 || l + FS_S > innerWidth - mR + 0.5 || t + FS_S > innerHeight - mB + 0.5) return false;
        for (const [L, T, R, B] of obs) {
          if (!(R <= l || L >= l + FS_S || B <= t || T >= t + FS_S)) return false;
          const gx = Math.max(l - R, L - (l + FS_S), 0), gy = Math.max(t - B, T - (t + FS_S), 0);
          if (Math.hypot(gx, gy) < FS_GAP - 0.5) return false;
        }
        return true;
      };
      const land = innerWidth > innerHeight && document.body.classList.contains('ae-phone-big');
      let l, t, slot = 'default';
      if (land && swEl) { /* landscape phones: centred in the left band above the painting switcher, clear of the mode pill on the right */
        const sw = swEl.getBoundingClientRect(); l = sw.left + sw.width / 2 - 20; t = Math.max(mT, Math.round((sw.top - FS_S) / 2));
      } else {
        const o = open.getBoundingClientRect();
        l = o.left + o.width / 2 - 20; t = o.top - FS_GAP - FS_S;
        const bad = !(o.width > 0 && o.height > 0 && o.top > 0 && o.top < innerHeight) || !clear(l, t);
        if (bad && swEl) {
          const sw = swEl.getBoundingClientRect();
          const tl = innerWidth - mR - FS_S, tt = Math.max(mT, Math.round(sw.top + sw.height / 2 - FS_S / 2));
          if (sw.width > 0 && clear(tl, tt)) { l = tl; t = tt; slot = 'top-right'; }
          else if (sw.width > 0 && clear(mL, tt)) { l = mL; t = tt; slot = 'top-left'; }
          else if (sw.width > 0) {
            const need = Math.ceil(sw.right - (tl - FS_GAP));
            const room = Math.max(0, Math.floor(sw.left - mL - FS_GAP));
            const shift = Math.max(0, Math.min(need, room));
            if (shift > 0) swEl.style.setProperty('translate', (-shift) + 'px 0');
            l = tl; t = tt; slot = 'top-right';
          }
        }
      }
      l = Math.max(mL, Math.min(l, innerWidth - mR - FS_S));
      t = Math.max(mT, Math.min(t, innerHeight - mB - FS_S));
      btn.style.left = Math.round(l) + 'px'; btn.style.top = Math.round(t) + 'px'; btn.style.right = 'auto'; btn.style.bottom = 'auto';
      btn.dataset.slot = slot;
    }
    const placeSoon = () => { place(); requestAnimationFrame(place); };
    window.addEventListener('resize', placeSoon);
    window.addEventListener('orientationchange', () => { placeSoon(); setTimeout(place, 350); });
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', placeSoon); window.visualViewport.addEventListener('scroll', placeSoon); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeSoon).catch(() => {});
    window.addEventListener('load', placeSoon);
    document.addEventListener('click', () => setTimeout(place, 60), true);
    setInterval(place, 250);
    function enter() {
      document.body.classList.add('ae-fs');
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req && !/iPhone|iPod/.test(navigator.userAgent)) { try { const r = req.call(el, { navigationUI: 'hide' }); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
      relayout();
    }
    function exit() {
      if (!on()) return;
      document.body.classList.remove('ae-fs');
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {} }
      relayout();
      if (window.__aeTools1222) window.__aeTools1222.reveal();
    }
    /* 2026-12-23 v9 Owner: full screen stays until he chooses to leave, so he can tap the painting and enjoy the light there.
       A small translucent × rests in the top-right corner (inside the safe area) and is the way out, together with Esc. */
    const close = document.createElement('button');
    close.id = 'aeFsClose'; close.type = 'button';
    close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
    document.body.appendChild(close);
    const labelX = () => { const en = isEn(); close.setAttribute('aria-label', en ? 'Leave full screen' : '離開全螢幕'); close.title = en ? 'Leave full screen' : '離開全螢幕'; };
    labelX(); setInterval(labelX, 500);
    btn.addEventListener('click', e => { e.stopPropagation(); if (!on()) enter(); });
    close.addEventListener('pointerdown', e => { e.stopPropagation(); }, true);
    close.addEventListener('pointerup', e => { e.stopPropagation(); }, true);
    close.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); exit(); });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && on()) exit(); });
    document.addEventListener('webkitfullscreenchange', () => { if (!document.webkitFullscreenElement && on()) exit(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && on()) exit(); });
    let g = null;
    document.addEventListener('pointerdown', e => { if (on()) g = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; }, true);
    document.addEventListener('pointermove', e => { if (g && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 10) g.moved = true; }, true);
    document.addEventListener('pointerup', e => {
      const k = g; g = null; if (!k || !on()) return;
      /* v9: a tap or drag on the painting in full screen only plays the light; full screen stays open until × or Esc. */
    }, true);
    document.addEventListener('pointercancel', () => { g = null; }, true);
  })();
})();
