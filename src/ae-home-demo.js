/* AE-HOME-DEMO-20261222 (Owner 2026-12-22 06:28 台北「1馬上改 上正式站」)
   Public homepage = DEMO teaser of the 盛明 Eternal Sun light & sound.
   Any homepage playback (opening with sound, ♫ music, first-gesture start) is capped at DEMO=20 s
   from the cue; then the sound fades out gently, the painting settles into its calm ambient glow,
   and a subtle 「試看結束 · ↻」 pill offers a replay of the same 20 s. The track never loops and
   never continues past the demo window. The 盛明聲光展演系統 entry pill replays the demo instead of
   opening the full exhibition player. */
(()=>{
  const DEMO=20, FADE=1.6, VOL=.55;
  const hero=document.querySelector('.hero'), audio=document.getElementById('ae-home-audio');
  const player=window.aeHomePlayer; if(!hero||!audio||!player)return;
  const CUE=player.CUE, END=CUE+DEMO;
  // Never loop on the public homepage.
  try{audio.loop=false;audio.removeAttribute('loop');Object.defineProperty(audio,'loop',{configurable:true,get(){return false},set(){}});}catch(e){audio.loop=false;}

  const zh=()=>/^zh/i.test(document.documentElement.lang);
  const badge=document.createElement('div');badge.id='aeDemoBadge';badge.className='ae-demo-badge';badge.setAttribute('aria-hidden','true');
  const pill=document.createElement('button');pill.type='button';pill.id='aeDemoReplay';pill.className='ae-demo-pill';pill.hidden=true;
  hero.appendChild(badge);hero.appendChild(pill);
  let ended=false, fading=false, heardAudio=false, timer=0;
  function text(){
    badge.textContent=zh()?'DEMO 試看':'DEMO PREVIEW';
    pill.innerHTML='<span class="ae-demo-pill-t">'+(zh()?'試看結束':'Preview ended')+'</span><span class="ae-demo-pill-r" aria-hidden="true">↻</span>';
    pill.setAttribute('aria-label',zh()?'試看結束，再看一次 20 秒試看':'Preview ended, replay the 20-second preview');
  }
  text();
  function place(){
    const hr=hero.getBoundingClientRect();
    const snd=document.querySelector('.ae-sound-dock');const sr=snd&&snd.getBoundingClientRect();
    const top=sr&&sr.height?sr.bottom-hr.top+10:120;
    const right=sr&&sr.width?Math.max(10,hr.right-sr.right):16;
    badge.style.top=pill.style.top=Math.round(top)+'px';
    badge.style.right=pill.style.right=Math.round(right)+'px';
  }
  place();addEventListener('resize',place,{passive:true});
  if('ResizeObserver' in window)new ResizeObserver(place).observe(hero);

  const audioLive=()=>!audio.paused&&!audio.ended;
  let played=0, lastWall=0, lastT=-1;
  function finish(why){
    if(ended)return;ended=true;fading=false;
    try{player.pauseMusic('demo-end');}catch(e){}
    try{audio.pause();}catch(e){}
    try{audio.volume=VOL;}catch(e){}
    hero.dataset.demo='ended:'+(why||'');
    pill.hidden=false;badge.classList.add('is-quiet');
    requestAnimationFrame(()=>pill.classList.add('is-in'));
  }
  function tick(){
    timer=0;
    if(ended)return;
    const now=performance.now();
    if(audioLive()){
      heardAudio=true;
      const t=audio.currentTime;
      if(lastWall&&lastT>=0){const d=t-lastT;played+=d>0&&d<1?d:Math.min(1,(now-lastWall)/1000);}
      lastWall=now;lastT=t;
      hero.dataset.demoPlayed=played.toFixed(1);
      if(played>=DEMO){finish('cap');return;}
      if(played>=DEMO-FADE){fading=true;try{audio.volume=Math.max(0,VOL*(DEMO-played)/FADE);}catch(e){}}
      else if(fading){fading=false;try{audio.volume=VOL;}catch(e){}}
    } else {lastWall=0;lastT=-1;}
    schedule();
  }
  function schedule(){if(!timer&&!ended)timer=setTimeout(tick,80);}
  audio.addEventListener('playing',()=>{if(ended){try{audio.pause();}catch(e){}return;}schedule();});
  audio.addEventListener('ended',()=>{if(heardAudio)finish('track-ended');});
  // Light-only opening (sound blocked / muted): when it completes, the teaser is over too.
  player.subscribe((phase,sound,reason)=>{
    if(ended)return;
    if(phase==='ended'&&!heardAudio&&reason==='complete')finish('light-opening');
    if(phase==='opening'||phase==='music')schedule();
  });
  // Hard guard: nothing on the homepage may play beyond the demo window.
  audio.addEventListener('timeupdate',()=>{if(!ended&&played>=DEMO+1)finish('guard');});

  function replay(){
    ended=false;fading=false;heardAudio=false;played=0;lastWall=0;lastT=-1;
    pill.classList.remove('is-in');setTimeout(()=>{if(!ended)pill.hidden=true;},350);badge.classList.remove('is-quiet');
    hero.dataset.demo='replay';
    try{audio.volume=VOL;}catch(e){}
    try{audio.currentTime=CUE;}catch(e){}
    // startOpening runs play() synchronously inside this tap (user activation → sound allowed).
    try{player.startOpening('demo-replay');}catch(e){}
    schedule();
  }
  pill.addEventListener('click',e=>{e.stopPropagation();replay();});
  // After the teaser ends, ♫ replays the 20 s demo instead of resuming the full track.
  const snd=document.getElementById('aeSoundButton');
  if(snd)snd.addEventListener('click',e=>{if(ended){e.stopImmediatePropagation();e.preventDefault();replay();}},true);
  // The 盛明聲光展演系統 entry on the homepage replays the demo (full exhibition not given away free).
  const entry=document.querySelector('a.ae-premium-entry');
  if(entry){
    entry.dataset.demoEntry='1';entry.setAttribute('href','#top');entry.setAttribute('role','button');
    const sync=()=>entry.setAttribute('aria-label',zh()?'盛明聲光展演 · DEMO 試看（再看一次）':'Eternal Sun Light & Sound · DEMO preview (replay)');
    sync();new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
    entry.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();
      if(ended){replay();return;}
      if(!audioLive()){try{audio.currentTime=CUE;}catch(_){ }try{player.startOpening('demo-entry');}catch(_){ }schedule();}
    });
  }
  new MutationObserver(text).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  hero.dataset.demo='playing';
  window.__aeHomeDemo={DEMO,CUE,END,replay,state:()=>({ended,fading,heardAudio,played:+played.toFixed(2),paused:audio.paused,t:+audio.currentTime.toFixed(2),loop:audio.loop,volume:+audio.volume.toFixed(2)})};
})();
