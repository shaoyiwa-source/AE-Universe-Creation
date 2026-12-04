/* 作品管理頁 (preview-only) — applies the Owner's saved Preview override to the static pages
   /works-classic (27 Selected Works figures) and the homepage featured gallery (4 figures).
   The API answers active:false on Production, so Production pages stay exactly as deployed. */
(()=>{
'use strict';
const classicGrid=document.querySelector('.selected-grid');
const homeGrid=document.querySelector('.home-work-gallery');
if(!classicGrid&&!homeGrid)return;
const zh=()=>document.documentElement.lang==='zh-Hant';
const nameOf=w=>zh()?(w.zh||w.en||''):(w.en||w.zh||'');
let baseIds=null;
async function baseOrder(){
  if(baseIds)return baseIds;
  try{const r=await fetch('/assets/artwall/works-v2476.47.json');const d=await r.json();baseIds=d.map(w=>w.id)}catch(e){baseIds=[]}
  return baseIds;
}
function applyClassic(works,order){
  const figs=[...classicGrid.querySelectorAll('figure.selected-art')];
  const byId=new Map();
  order.forEach((id,i)=>{if(figs[i])byId.set(id,figs[i])});
  for(const w of works){
    const f=byId.get(w.id);if(!f)continue;
    f.hidden=!!w.removed;
    const img=f.querySelector('img');
    const src=w.src.startsWith('/api/')?w.src:w.src.replace(/^\//,'');
    if(img.getAttribute('src')!==src)img.setAttribute('src',src);
    const nm=nameOf(w);
    img.alt=nm?nm+' — AE Universe Creation':'AE Universe Creation selected artwork';
    let cap=f.querySelector('.cap');
    if(nm){
      if(!cap){cap=document.createElement('div');cap.className='cap';f.append(cap)}
      let st=cap.querySelector('strong');
      if(!st){st=document.createElement('strong');cap.prepend(st)}
      if(w.en)st.dataset.en=w.en;else delete st.dataset.en;
      if(w.zh)st.dataset.zh=w.zh;else delete st.dataset.zh;
      st.textContent=nm;
    }else if(cap){const st=cap.querySelector('strong');if(st)st.remove();if(!cap.children.length)cap.remove()}
    classicGrid.append(f); // reorder into override order
  }
  const n=works.filter(w=>!w.removed).length;
  const c=document.querySelector('.selected-count');if(c){c.textContent=String(n);c.setAttribute('aria-label',n+' selected works')}
}
function applyHome(home){
  const figs=[...homeGrid.querySelectorAll('figure')];
  home.forEach((h,i)=>{
    const f=figs[i];if(!f||!h||!h.src)return;
    const img=f.querySelector('img');
    const src=h.src.startsWith('/api/')?h.src:h.src.replace(/^\//,'');
    img.setAttribute('src',src);
    const t=f.querySelector('.wk-title');
    const nm=nameOf(h);
    if(t){
      // the homepage dictionary translates data-i18n keys; drop the key so the Owner's name is not overwritten
      if(t.hasAttribute('data-i18n'))t.removeAttribute('data-i18n');
      t.textContent=nm;
    }
    img.alt=nm?nm+' original artwork':'AE Universe Creation original artwork';
  });
}
let last=null;
async function run(){
  try{
    const r=await fetch('/api/artwall?selected=1&t='+Date.now(),{cache:'no-store'});
    if(!r.ok)return;
    const j=await r.json();
    if(!(j&&j.preview&&j.active&&j.doc))return;
    last=j.doc;
    if(classicGrid&&Array.isArray(j.doc.works))applyClassic(j.doc.works,await baseOrder());
    if(homeGrid&&Array.isArray(j.doc.home))applyHome(j.doc.home);
  }catch(e){}
}
new MutationObserver(()=>{if(!last)return;if(classicGrid&&Array.isArray(last.works)&&baseIds)applyClassic(last.works,baseIds);if(homeGrid&&Array.isArray(last.home))applyHome(last.home)}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
run();
})();
