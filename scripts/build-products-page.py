#!/usr/bin/env python3
"""Builds src/products.html from experience-portal.html's header/footer + product data."""
import html, re, pathlib
SRC = pathlib.Path(__file__).resolve().parent.parent / 'src'
portal = (SRC/'experience-portal.html').read_text()
head_start = portal.index('<head>')
style_at = portal.index('<style id="ae-experience-portal">')
common_head = portal[head_start+6:style_at]
common_head = re.sub(r'<meta name="ae-version"[^>]*>', '<meta name="ae-version" content="v2476.90-products">', common_head)
common_head = re.sub(r'<title>.*?</title>', '<title>新品與試玩｜Products · AE Universe Creation</title>', common_head)
common_head = re.sub(r'<meta name="description"[^>]*>', '<meta name="description" content="AE Universe Creation：正在販售的數位作品、現在就能免費玩的光與聲體驗，以及即將上市、現在就能先試玩的三款新作。">', common_head)
body_start = portal.index('<body')
main_at = portal.index('<main id="main">')
header = portal[body_start:main_at]
# add nav item for this page in the menu
header = header.replace('<a data-en="Experience" data-zh="互動體驗" href="/experience" class="">Experience</a>',
  '<a data-en="New &amp; Playable" data-zh="新品與試玩" href="/products" aria-current="page">New &amp; Playable</a><a data-en="Experience" data-zh="互動體驗" href="/experience" class="">Experience</a>')
footer = portal[portal.index('</main>')+7:]

def t(zh, en, tag='span', cls=''):
    c = f' class="{cls}"' if cls else ''
    return f'<{tag}{c} data-zh="{html.escape(zh)}" data-en="{html.escape(en)}">{html.escape(en)}</{tag}>'

def media(m):
    kind = m[0]
    if kind == 'video':
        _, src, poster, alt = m
        return (f'<div class="pd-media" role="img" aria-label="{html.escape(alt)}">'
                f'<img class="pd-poster" src="{poster}" alt="" width="1080" height="1350" loading="lazy" decoding="async">'
                f'<video class="pd-video" muted loop playsinline preload="none" data-src="{src}" poster="{poster}" aria-hidden="true"></video>'
                f'<span class="pd-live" aria-hidden="true">{t("實際畫面","Real footage")}</span></div>')
    if kind == 'fade':
        _, a, b, alt = m
        return (f'<div class="pd-media pd-fade" role="img" aria-label="{html.escape(alt)}">'
                f'<img src="{a}" alt="" width="1080" height="1350" loading="lazy" decoding="async">'
                f'<img class="pd-fade-b" src="{b}" alt="" width="1080" height="1350" loading="lazy" decoding="async">'
                f'<span class="pd-live" aria-hidden="true">{t("實際畫面","Real screens")}</span></div>')
    if kind == 'phones':
        _, imgs, alt = m
        ph = ''.join(f'<span class="pd-phone"><img src="{s}" alt="" width="{w}" height="{h}" loading="lazy" decoding="async"></span>' for s, w, h in imgs)
        return f'<div class="pd-media pd-phones" role="img" aria-label="{html.escape(alt)}">{ph}</div>'

def card(p):
    status = p['status']
    badge = {'sale': ('正在販售', 'On sale now'), 'free': ('免費試玩', 'Free to play'), 'soon': ('即將上市', 'Coming soon')}[status]
    if status == 'soon' and not p.get('href'):
        cta = f'<span class="pd-cta pd-cta-soon" aria-disabled="true">{t(p["cta_zh"], p["cta_en"])}</span>'
        wrap_open, wrap_close = '<article class="pd-card pd-soon" id="%s">' % p['id'], '</article>'
    else:
        ext = ' target="_blank" rel="noopener"' if p['href'].startswith('http') else ''
        cta = f'<a class="pd-cta" href="{p["href"]}"{ext}>{t(p["cta_zh"], p["cta_en"])}<span aria-hidden="true"> →</span></a>'
        wrap_open, wrap_close = '<article class="pd-card pd-%s" id="%s">' % (status, p['id']), '</article>'
    return (wrap_open + media(p['media']) +
            '<div class="pd-body">' + t(badge[0], badge[1], 'span', 'pd-badge pd-badge-' + status) +
            f'<h3 class="pd-name">{html.escape(p["name"])}<small>{html.escape(p["name_en"])}</small></h3>' +
            t(p['zh'], p['en'], 'p', 'pd-desc') +
            (t(p['note_zh'], p['note_en'], 'p', 'pd-note') if p.get('note_zh') else '') +
            cta + '</div>' + wrap_close)

SALE = [
  dict(id='p-eternal-sun', status='sale', name='盛明 Eternal Sun', name_en='Digital edition · 4 formats',
       zh='Aurelia 與 Elion 的手繪原作《盛明》，數位收藏四種格式，手機、平板、電腦都能帶著它。',
       en='The hand-painted original Eternal Sun as a digital edition in four formats, for phone, tablet and desktop.',
       note_zh='價格與付款方式在商品頁顯示', note_en='Price and payment options are shown on the product page',
       href='/eternal-sun', cta_zh='看作品與版本', cta_en='See editions',
       media=('phones', [('/assets/launch/eternal-sun-phone.webp', 600, 1300)], '盛明 Eternal Sun 手機桌布實際畫面')),
  dict(id='p-wallpapers', status='sale', name='手繪手機桌布組', name_en='Hand-painted wallpaper packs',
       zh='11 款五張一組的手繪桌布，加上 AE 心宇宙、AE 色彩宇宙兩款九件組。把一幅畫放進每天的手機裡。',
       en='Eleven five-piece hand-painted wallpaper packs, plus the nine-piece AE Heart Universe and AE Color Universe sets.',
       note_zh='價格與付款方式在商店顯示', note_en='Price and payment options are shown in the shop',
       href='/shop/wallpapers', cta_zh='逛桌布商店', cta_en='Browse wallpapers',
       media=('phones', [('/assets/wallwall/verdant-garden-3-l.jpg', 562, 1000), ('/assets/wallwall/golden-meadow-2-l.jpg', 562, 1000)], '手繪手機桌布組實際畫面')),
]
FREE = [
  dict(id='p-soundlight', status='free', name='盛明聲光', name_en='Eternal Sun · Light & Sound',
       zh='戴上耳機，輕觸畫作。光從《盛明》裡流出來，隨音樂呼吸。', en='Put on headphones and touch the painting. Light flows out of Eternal Sun and breathes with the music.',
       href='/premium/eternal-sun/', cta_zh='開始試玩', cta_en='Play now',
       media=('video', '/assets/launch/soundlight.mp4', '/assets/launch/soundlight.webp', '盛明聲光實際畫面')),
  dict(id='p-shinity', status='free', name='AE 耀盛', name_en='Shinity · light & sound show',
       zh='輕點一下，看一場完整的光與聲展演；一幅幅原作在光裡亮起來。', en='One tap, then a complete show of light and sound, painting by painting.',
       href='/showcase', cta_zh='看展演', cta_en='Watch the show',
       media=('video', '/assets/launch/shinity.mp4', '/assets/launch/shinity.webp', 'AE 耀盛展演實際畫面')),
  dict(id='p-touch', status='free', name='觸動指尖', name_en='Touch Moment',
       zh='20 秒內點亮起的畫，點最多的那一幅，會變成送給你的卡片。', en='Twenty seconds: tap the painting that lights up. The one you tap most becomes your card.',
       href='/touch-moment', cta_zh='玩 20 秒', cta_en='Play 20 seconds',
       media=('fade', '/assets/launch/touch-a.webp', '/assets/launch/touch-b.webp', '觸動指尖實際遊戲畫面與結束卡片')),
  dict(id='p-heart', status='free', name='HEART LAYERS 層層心形', name_en='Free phone wallpaper',
       zh='送你一張手繪心形桌布，免費下載。', en='A hand-painted heart wallpaper, free to download.',
       href='/free-heart-layers', cta_zh='免費領取', cta_en='Get it free',
       media=('video', '/assets/launch/heartlayers.mp4', '/assets/launch/heartlayers.webp', 'HEART LAYERS 手機桌布實際畫面')),
]
SOON = [
  dict(id='p-wansheng', status='soon', name='萬盛花筒', name_en='AE Kaleidoscope',
       zh='用手指轉動的光之萬花筒。一動，花就變了；一路解開九階光之旅。', en='A kaleidoscope of light you turn with your finger. Move, and the flower changes, across a nine-stage journey of light.',
       href='https://ae-kaleidoscope.vercel.app/', cta_zh='先試玩', cta_en='Try it now',
       media=('video', '/assets/launch/wansheng.mp4', '/assets/launch/wansheng.webp', '萬盛花筒實際遊戲畫面')),
  dict(id='p-yisheng', status='soon', name='藝盛光廊', name_en='AE Yisheng · your own exhibition',
       zh='你的畫，值得一場展覽。放入作品，就能開一間自己的線上展間，分享給朋友。', en='Your art deserves an exhibition. Add your works, open your own online gallery and share it.',
       href='https://ae-shoot.vercel.app/', cta_zh='先試玩', cta_en='Try it now',
       media=('fade', '/assets/launch/shoot-a.webp', '/assets/launch/shoot-b.webp', '藝盛光廊實際畫面')),
  dict(id='p-orb', status='soon', name='盛明晶球', name_en='Eternal Sun Globe',
       zh='把《盛明》放進一顆水晶球。唱歌、傾斜、輕點，光會回應你，是一款療癒小遊戲。', en='Eternal Sun inside a crystal orb. Sing, tilt or tap and the light answers. A small, soothing game.',
       href='https://ae-eternal-sun.vercel.app/', cta_zh='先試玩', cta_en='Try it now',
       media=('fade', '/assets/launch/orb-a.webp', '/assets/launch/orb-b.webp', '盛明晶球實際畫面')),
]

def section(sid, kicker_zh, kicker_en, title_zh, title_en, lead_zh, lead_en, items):
    return (f'<section class="pd-section" id="{sid}" aria-labelledby="{sid}-h"><div class="wrap">'
            f'<div class="pd-head">{t(kicker_zh, kicker_en, "p", "pd-kicker")}'
            f'<h2 id="{sid}-h" data-zh="{html.escape(title_zh)}" data-en="{html.escape(title_en)}">{html.escape(title_en)}</h2>'
            f'{t(lead_zh, lead_en, "p", "pd-lead")}</div>'
            f'<div class="pd-grid pd-grid-{len(items)}">' + ''.join(card(p) for p in items) + '</div></div></section>')

CSS = r'''<style id="ae-products">
html[data-theme=dark] body.ae-products{--pd-bg:#0B0A08;--pd-card:#14120e;--pd-line:rgba(216,195,155,.18);--pd-ink:#f4efe4;--pd-muted:#b9b0a0;--pd-gold:#D8C39B}
body.ae-products{--pd-bg:#f7f3ea;--pd-card:#fffdf8;--pd-line:rgba(120,96,52,.2);--pd-ink:#1b1712;--pd-muted:#6c6253;--pd-gold:#8f7330;background:var(--pd-bg);color:var(--pd-ink)}
.pd-hero{padding:44px 0 18px}
.pd-hero .eyebrow{letter-spacing:.2em;font-size:12px;color:var(--pd-gold);margin:0 0 10px}
.pd-hero h1{margin:0 0 12px;font-size:clamp(32px,5vw,54px);line-height:1.15;font-weight:500;letter-spacing:.02em}
.pd-hero p.pd-intro{margin:0;max-width:38em;color:var(--pd-muted);font-size:16px;line-height:1.7}
.pd-jump{display:flex;flex-wrap:wrap;gap:8px;margin:22px 0 0;padding:0;list-style:none}
.pd-jump a{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px;border:1px solid var(--pd-line);border-radius:999px;color:inherit;text-decoration:none;font-size:14px}
.pd-jump a:hover,.pd-jump a:focus-visible{border-color:var(--pd-gold)}
.pd-dot{width:8px;height:8px;border-radius:50%;flex:none}
.pd-dot-sale{background:var(--pd-gold)}.pd-dot-free{background:transparent;border:1.5px solid var(--pd-gold)}.pd-dot-soon{background:#8d86a8}
.pd-section{padding:34px 0 10px;scroll-margin-top:72px}
.pd-head{margin:0 0 18px}
.pd-kicker{margin:0 0 6px;font-size:12px;letter-spacing:.18em;color:var(--pd-gold)}
.pd-head h2{margin:0 0 6px;font-size:clamp(24px,3vw,32px);font-weight:500;line-height:1.25}
.pd-lead{margin:0;color:var(--pd-muted);font-size:15px;line-height:1.6}
.pd-grid{display:grid;gap:18px;grid-template-columns:repeat(4,minmax(0,1fr))}
.pd-grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.pd-grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
@media(min-width:641px){.pd-grid-2 .pd-media{aspect-ratio:16/10}}
.pd-card{display:flex;flex-direction:column;background:var(--pd-card);border:1px solid var(--pd-line);border-radius:18px;overflow:hidden;min-width:0}
.pd-media{position:relative;aspect-ratio:4/5;background:#0B0A08;overflow:hidden}
.pd-media img,.pd-media video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.pd-video{opacity:0;transition:opacity .5s ease}.pd-video.is-on{opacity:1}
.pd-fade .pd-fade-b{animation:pdFade 9s ease-in-out infinite}
@keyframes pdFade{0%,38%{opacity:0}50%,88%{opacity:1}100%{opacity:0}}
.pd-live{position:absolute;left:10px;bottom:10px;padding:3px 9px;border-radius:999px;background:rgba(11,10,8,.62);color:#efe6d2;font-size:11px;letter-spacing:.08em;backdrop-filter:blur(4px)}
.pd-phones{display:flex;align-items:center;justify-content:center;gap:5%;background:radial-gradient(120% 80% at 50% 40%,#211c14 0%,#0B0A08 70%)}
.pd-phone{position:relative;display:block;height:84%;aspect-ratio:9/19.5;border-radius:12%/5.6%;padding:1.6%;background:linear-gradient(160deg,#5b5246,#1c1915 40%,#3b352c);box-shadow:0 18px 40px rgba(0,0,0,.5)}
.pd-phone img{position:static;width:100%;height:100%;object-fit:cover;border-radius:10.5%/4.9%}
.pd-phones .pd-phone:nth-child(2){height:76%}
.pd-body{display:flex;flex-direction:column;gap:8px;padding:16px 16px 18px;flex:1}
.pd-badge{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:12px;letter-spacing:.06em;font-weight:600}
.pd-badge-sale{background:var(--pd-gold);color:#0B0A08}
.pd-badge-free{border:1px solid var(--pd-gold);color:var(--pd-gold)}
.pd-badge-soon{background:rgba(141,134,168,.18);color:inherit;border:1px solid rgba(141,134,168,.5)}
.pd-name{margin:2px 0 0;font-size:20px;font-weight:500;line-height:1.3}
.pd-name small{display:block;margin-top:2px;font-family:"Cormorant Garamond",Georgia,serif;font-size:16px;color:var(--pd-muted);font-weight:500}
.pd-desc{margin:0;color:var(--pd-muted);font-size:14.5px;line-height:1.65}
.pd-note{margin:0;font-size:12.5px;color:var(--pd-muted);opacity:.85}
.pd-cta{margin-top:auto;align-self:stretch;display:flex;align-items:center;justify-content:center;min-height:46px;border-radius:999px;font-size:15px;letter-spacing:.04em;text-decoration:none;border:1px solid var(--pd-gold);color:inherit;transition:background .2s,color .2s}
.pd-body .pd-cta{margin-top:auto}
.pd-desc+.pd-cta,.pd-note+.pd-cta{margin-top:auto}
.pd-sale .pd-cta{background:var(--pd-gold);color:#0B0A08;border-color:var(--pd-gold)}
a.pd-cta:hover,a.pd-cta:focus-visible{background:var(--pd-gold);color:#0B0A08}
.pd-cta-soon{border-style:dashed;color:var(--pd-muted);cursor:default}
.pd-foot{padding:30px 0 70px;color:var(--pd-muted);font-size:13.5px;line-height:1.7}
.pd-foot a{color:inherit}
@media(max-width:1100px){.pd-grid,.pd-grid-3{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:640px){.pd-hero{padding:28px 0 6px}.pd-grid,.pd-grid-2,.pd-grid-3{grid-template-columns:1fr;gap:16px}.pd-section{padding:26px 0 6px}.pd-body{padding:15px 15px 17px}}
@media(prefers-reduced-motion:reduce){.pd-fade .pd-fade-b{animation:none;opacity:0}}
</style>'''

JS = r'''<script>
(function(){
  // zh-TW first for visitors who have not picked a language yet (same ae-language key as the rest of the site)
  try{ if(!localStorage.getItem('ae-language') && !/[?&]lang=/.test(location.search)) localStorage.setItem('ae-language','zh'); }catch(e){}
})();
</script>'''
JS_TAIL = r'''<script>
(function(){
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var vids = [].slice.call(document.querySelectorAll('video.pd-video'));
  if (reduce || !('IntersectionObserver' in window)) return;
  var io = new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      var v = en.target;
      if (en.isIntersecting) {
        if (!v.src) { v.src = v.getAttribute('data-src'); v.addEventListener('playing', function(){ v.classList.add('is-on'); }, {once:true}); }
        var p = v.play(); if (p && p.catch) p.catch(function(){});
      } else if (!v.paused) { v.pause(); }
    });
  }, {rootMargin:'120px 0px', threshold:0.25});
  vids.forEach(function(v){ io.observe(v); });
})();
</script>'''

hero = ('<div class="wrap pd-hero">' + t('AE UNIVERSE CREATION', 'AE UNIVERSE CREATION', 'p', 'eyebrow') +
        '<h1 data-zh="新品與試玩" data-en="New &amp; Playable">New &amp; Playable</h1>' +
        t('哪些現在就能帶走、哪些可以先免費玩、哪些這週五推出，一頁看清楚。每張圖都是作品的實際畫面。',
          'What you can take home today, what you can play for free, and what arrives this Friday, all on one page. Every image is real footage of the work.', 'p', 'pd-intro') +
        '<ul class="pd-jump">'
        f'<li><a href="#on-sale"><span class="pd-dot pd-dot-sale" aria-hidden="true"></span>{t("正在販售","On sale now")}</a></li>'
        f'<li><a href="#play-free"><span class="pd-dot pd-dot-free" aria-hidden="true"></span>{t("免費試玩","Free to play")}</a></li>'
        f'<li><a href="#coming-soon"><span class="pd-dot pd-dot-soon" aria-hidden="true"></span>{t("即將上市","Coming soon")}</a></li>'
        '</ul></div>')

main = ('<main id="main" class="pd-main">' + hero +
  section('on-sale', 'ON SALE NOW', 'ON SALE NOW', '正在販售', 'On sale now',
          '現在就能買的數位作品。', 'Digital works you can buy today.', SALE) +
  section('play-free', 'PLAY FOR FREE', 'PLAY FOR FREE', '現在就能玩', 'Play now, free',
          '不用註冊、不用付費，打開就能玩。', 'No sign-up, no payment. Open and play.', FREE) +
  section('coming-soon', 'COMING SOON', 'COMING SOON', '即將上市', 'Coming soon',
          '三款新作即將上市。現在就能先打開試玩，下面是實際畫面。', 'Three new works are about to launch. You can already open and try them; these are real screens.', SOON) +
  '<div class="wrap pd-foot">' + t('想先收到上線通知？加入 LINE 好友 @804pbgev，新作推出時第一個告訴你。',
      'Want to hear when they launch? Add us on LINE (@804pbgev) and we will tell you first.', 'p') + '</div></main>')

page = ('<!doctype html><html lang="zh-Hant"><head>' + common_head + CSS + JS + '</head>' +
        header.replace('<body class="ae-polish">', '<body class="ae-polish ae-products">') + main + footer.replace('</body>', JS_TAIL + '</body>'))
(SRC/'products.html').write_text(page)
print('ok', len(page))
