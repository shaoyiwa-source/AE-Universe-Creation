(function(){
'use strict';
var W=window.AE_WORKS,N=W.length,D=document,B=D.body;
var pieces=[D.getElementById('pieceA'),D.getElementById('pieceB')],front=0,idx=-1,busy=0,inRoom=false;
var cap=D.getElementById('caption'),dots=D.getElementById('dots'),prevB=D.getElementById('prev'),nextB=D.getElementById('next');
var intro=D.getElementById('intro'),outro=D.getElementById('outro');
var reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
var artRect={x:0,y:0,w:0,h:0};
function pad(n){return (n<10?'0':'')+n}
D.getElementById('cn').textContent=pad(N);
W.forEach(function(w,i){var b=D.createElement('button');b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-label',(i+1)+' '+w.en);b.onclick=function(){go(i)};dots.appendChild(b)});

function vw(){return D.documentElement.clientWidth}function vh(){return window.innerHeight}
function setCaption(w,i){
  D.getElementById('ci').textContent=pad(i+1);
  D.getElementById('ct').innerHTML=(w.zh?'<span class="z">'+w.zh+'</span>':'')+'<span class="e">'+w.en+'</span>';
  D.getElementById('cc').textContent=w.credit;
  D.getElementById('cl').textContent=w.line;
  D.getElementById('cle').textContent=w.lineEn;
  [].forEach.call(dots.children,function(b,j){b.setAttribute('aria-selected',j===i?'true':'false')});
}
function geom(w){
  var X=vw(),Y=vh(),mob=X<=820,mn=Math.min(X,Y);
  var side=mob?18:Math.max(96,X*0.08),top=mob?56:64,capH=cap.offsetHeight;
  var e=Math.round(Math.max(4,Math.min(9,mn*0.008))),m=Math.round(Math.max(10,Math.min(34,mn*0.03)));
  var aw=X-2*side-2*(e+m),ah=Y-top-capH-(mob?14:22)-2*(e+m);
  var r=w.w/w.h,iw=aw,ih=aw/r;if(ih>ah){ih=ah;iw=ah*r}
  iw=Math.floor(iw);ih=Math.floor(ih);
  var cy=top+(Y-top-capH-(mob?14:22))/2;
  return {iw:iw,ih:ih,e:e,m:m,cy:cy,mob:mob,X:X,Y:Y,capH:capH};
}
function pick(w,g){var dpr=Math.min(window.devicePixelRatio||1,3),need=Math.max(g.iw,g.ih)*dpr;return '/exhibition/art/'+w.id+(need>1500?'-l':'-m')+'.webp'}
function place(el,w,g){
  el.style.top=g.cy+'px';
  var f=el.querySelector('.frame');f.style.setProperty('--edge',g.e+'px');f.style.setProperty('--mat',g.m+'px');
  var im=el.querySelector('img');im.style.setProperty('--iw',g.iw+'px');im.style.setProperty('--ih',g.ih+'px');
  var tot=g.iw+2*(g.e+g.m),toth=g.ih+2*(g.e+g.m);
  artRect={x:(g.X-tot)/2,y:g.cy-toth/2,w:tot,h:toth};
  if(g.mob){prevB.style.top=nextB.style.top='';prevB.style.bottom=nextB.style.bottom='calc(10px + env(safe-area-inset-bottom))'}
  else{prevB.style.bottom=nextB.style.bottom='';prevB.style.top=nextB.style.top=(g.cy-24)+'px'}
}
function loadImg(im,src,w){
  return new Promise(function(res){
    if(im.getAttribute('src')===src&&im.complete&&im.naturalWidth){res();return}
    im.classList.remove('ok');im.alt=(w.zh?w.zh+' ':'')+w.en+' — AE Universe Creation';
    im.onload=function(){(im.decode?im.decode():Promise.resolve()).catch(function(){}).then(res)};im.onerror=res;im.src=src;
  });
}
function preload(i){if(i<0||i>=N)return;var w=W[i],g=geom(w),x=new Image();x.src=pick(w,g)}
function go(i){
  if(i===idx||busy)return;
  if(i>=N){showOutro();return}
  if(i<0)return;
  busy=1;var w=W[i],back=pieces[1-front],cur=pieces[front];
  cap.classList.add('fade');
  setTimeout(function(){
    setCaption(w,i);var g=geom(w),src=pick(w,g);place(back,w,g);
    var im=back.querySelector('img');
    loadImg(im,src,w).then(function(){
      im.classList.add('ok');cur.classList.remove('on');back.classList.add('on');cap.classList.remove('fade');
      front=1-front;idx=i;try{history.replaceState(null,'','#'+(i+1))}catch(e){}
      prevB.style.opacity=i===0?.35:1;
      setTimeout(function(){busy=0},reduce?200:700);preload(i+1);preload(i-1);
    });
  },idx<0?0:(reduce?100:450));
}
function relayout(){if(idx<0)return;var w=W[idx],g=geom(w),el=pieces[front];place(el,w,g);var im=el.querySelector('img'),s=pick(w,g);if(s.indexOf('-l')>0&&im.getAttribute('src')!==s)im.src=s}
addEventListener('resize',function(){clearTimeout(relayout.t);relayout.t=setTimeout(relayout,120)});
function enter(i){inRoom=true;intro.classList.remove('on');outro.classList.remove('on');B.classList.add('in');idx=-1;busy=0;go(i||0)}
function showOutro(){outro.classList.add('on')}
D.getElementById('enter').onclick=function(){enter(0)};
D.getElementById('again').onclick=function(){pieces.forEach(function(p){p.classList.remove('on')});enter(0)};
prevB.onclick=function(){go(idx-1)};nextB.onclick=function(){go(idx+1)};
addEventListener('keydown',function(e){
  if(!inRoom){if(e.key==='Enter'||e.key===' '||e.key==='ArrowRight'){e.preventDefault();enter(0)}return}
  if(outro.classList.contains('on')){if(e.key==='ArrowLeft'){outro.classList.remove('on')}return}
  if(e.key==='ArrowRight'||e.key==='PageDown'){e.preventDefault();go(idx+1)}
  else if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();go(idx-1)}
  else if(e.key==='Home'){go(0)}else if(e.key==='End'){go(N-1)}
});
// swipe
var sx=0,sy=0,st=0,down=false;
D.getElementById('room').addEventListener('pointerdown',function(e){if(e.target.closest('button'))return;down=true;sx=e.clientX;sy=e.clientY;st=Date.now()});
addEventListener('pointerup',function(e){if(!down)return;down=false;var dx=e.clientX-sx,dy=e.clientY-sy;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.2&&Date.now()-st<900){go(dx<0?idx+1:idx-1)}});
outro.addEventListener('pointerdown',function(e){sx=e.clientX;sy=e.clientY});
outro.addEventListener('pointerup',function(e){if(e.target.closest('button,a'))return;if(e.clientX-sx>40)outro.classList.remove('on')});
// parallax (fine pointers only)
if(!reduce&&matchMedia('(pointer: fine)').matches){
  addEventListener('pointermove',function(e){var x=e.clientX/vw()-.5,y=e.clientY/vh()-.5;
    pieces.forEach(function(p){var f=p.querySelector('.frame');f.style.setProperty('--ry',(x*2.2).toFixed(2)+'deg');f.style.setProperty('--rx',(-y*1.6).toFixed(2)+'deg');f.style.setProperty('--px',(x*6).toFixed(1)+'px');f.style.setProperty('--py',(y*4).toFixed(1)+'px')})});
}
// on the AE website itself, the website link stays in the same tab
if(/^ae-universe-creation/.test(location.hostname)){var hm=D.getElementById('home');hm.href='/';hm.removeAttribute('target')}
// deep link
var h=parseInt((location.hash||'').slice(1),10);if(h>=1&&h<=N){enter(h-1)}

// sound (off by default; WebAudio gain for smooth fades incl. iOS)
var snd=D.getElementById('sound'),bed=D.getElementById('bed'),ac=null,gain=null,on=false;
snd.onclick=function(){
  on=!on;snd.setAttribute('aria-pressed',on?'true':'false');snd.querySelector('.lbl').textContent=on?'聲音 開':'聲音 關';
  try{
    if(!ac){var C=window.AudioContext||window.webkitAudioContext;ac=new C();var s=ac.createMediaElementSource(bed);gain=ac.createGain();gain.gain.value=0;s.connect(gain);gain.connect(ac.destination)}
    if(ac.state==='suspended')ac.resume();
    var t=ac.currentTime;gain.gain.cancelScheduledValues(t);gain.gain.setValueAtTime(gain.gain.value,t);
    if(on){bed.play().catch(function(){});gain.gain.linearRampToValueAtTime(.38,t+2.5)}
    else{gain.gain.linearRampToValueAtTime(0,t+1.2);setTimeout(function(){if(!on)bed.pause()},1300)}
  }catch(e){if(on)bed.play();else bed.pause()}
};

// gold dust on the wall — drawn only outside the framed artwork
var cv=D.getElementById('dust'),cx=cv.getContext('2d'),dpr=1,CW=0,CH=0,P=[],last=0;
function rs(){dpr=Math.min(devicePixelRatio||1,2);CW=innerWidth;CH=innerHeight;cv.width=CW*dpr;cv.height=CH*dpr;cx.setTransform(dpr,0,0,dpr,0,0)}
function seed(){P=[];var n=Math.round(Math.min(46,CW*CH/26000));for(var i=0;i<n;i++)P.push({x:Math.random()*CW,y:Math.random()*CH,r:.5+Math.random()*1.3,v:3+Math.random()*8,a:.05+Math.random()*.11,p:Math.random()*6.28})}
rs();seed();addEventListener('resize',function(){rs();seed()});
function tick(t){
  requestAnimationFrame(tick);if(reduce||D.hidden)return;
  var dt=last?Math.min(.05,(t-last)/1000):.016;last=t;cx.clearRect(0,0,CW,CH);
  var R=artRect,m=6;
  for(var i=0;i<P.length;i++){var q=P[i];q.y-=q.v*dt;q.x+=Math.sin(t/1100+q.p)*5*dt;if(q.y<-4){q.y=CH+4;q.x=Math.random()*CW}
    if(inRoom&&q.x>R.x-m&&q.x<R.x+R.w+m&&q.y>R.y-m&&q.y<R.y+R.h+m)continue;
    var tw=.6+.4*Math.sin(t/1400+q.p*3);
    cx.beginPath();cx.fillStyle='rgba(227,203,152,'+(q.a*tw).toFixed(3)+')';cx.arc(q.x,q.y,q.r,0,6.283);cx.fill()}
}
requestAnimationFrame(tick);
addEventListener('contextmenu',function(e){if(e.target.tagName==='IMG')e.preventDefault()});
window.__aeEx=function(){var el=pieces[front],im=el.querySelector('img'),f=el.querySelector('.frame').getBoundingClientRect();return {idx:idx,src:im.currentSrc||im.src,nat:[im.naturalWidth,im.naturalHeight],disp:[im.clientWidth,im.clientHeight],frame:[f.left,f.top,f.width,f.height],sound:on,scrollW:D.documentElement.scrollWidth,vw:vw(),capRect:cap.getBoundingClientRect().top,outro:outro.classList.contains('on')}};
})();
