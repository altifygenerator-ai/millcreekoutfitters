// Local visual-only footage. Mobile/data-saving/reduced-motion users get the
// still frame until they choose Play. Desktop playback pauses offscreen.
const video=document.querySelector('#hero-video'),toggle=document.querySelector('#hero-video-toggle');
if(video&&toggle){
 const media=video.closest('.hero-media');
 const desktop=matchMedia('(min-width: 761px)'),reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let manual=null,inView=true,attempt=0,failed=false;
 const automatic=()=>desktop.matches&&!reduced.matches&&!navigator.connection?.saveData;
 const wants=()=>manual===null?automatic():manual;
 const syncLabel=()=>{
  toggle.textContent=video.paused?'Play video':'Pause video';
  toggle.setAttribute('aria-label',(video.paused?'Play':'Pause')+' Mill Creek video');
 };
 const render=async()=>{
  const seq=++attempt;
  if(failed)return;
  if(!wants()||!inView||document.hidden){video.pause();syncLabel();return;}
  if(!video.getAttribute('src')){video.muted=true;video.src=video.dataset.src;}
  try{await video.play();if(seq!==attempt&&(!wants()||!inView||document.hidden))video.pause();}
  catch{if(seq===attempt)syncLabel();}
 };
 video.addEventListener('playing',()=>{media.classList.add('video-visible');syncLabel();});
 video.addEventListener('pause',syncLabel);
 video.addEventListener('error',()=>{failed=true;media.classList.remove('video-visible');toggle.hidden=true;});
 toggle.addEventListener('click',()=>{manual=video.paused;void render();});
 for(const query of [desktop,reduced])query.addEventListener('change',()=>{if(manual===null)void render();});
 document.addEventListener('visibilitychange',()=>void render());
 if('IntersectionObserver' in window){
  new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;void render();},{threshold:0.1}).observe(media);
 }
 toggle.hidden=false;syncLabel();void render();
}
