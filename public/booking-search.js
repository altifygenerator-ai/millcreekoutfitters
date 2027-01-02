import { units,validateDates } from './catalog.js';
import { unitRegions,spotLink } from './map-data.js';
export function centralToday(now=new Date()){
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}).format(now);
}
export function validSearchDates(start,end,now=new Date()){
 return typeof start==='string'&&typeof end==='string'&&validateDates(start,end)&&start>=centralToday(now);
}
// A partial, stale, mistyped, or mismatched response is unknown, never available.
export function availableStays(data,start,end){
 if(!data||data.start!==start||data.end!==end||!data.units||typeof data.units!=='object'||Array.isArray(data.units))return null;
 const keys=Object.keys(data.units);
 if(keys.length!==units.length||!units.every(u=>Object.hasOwn(data.units,u.key)&&typeof data.units[u.key]==='boolean'))return null;
 return unitRegions.filter(u=>data.units[u.key]===true);
}
export function attachBookingSearch(root=document, request=fetch){
 const form=root.getElementById('booking-form');if(!form)return;
 const status=root.getElementById('booking-status'),results=root.getElementById('booking-results'),options=root.getElementById('booking-options'),map=root.getElementById('booking-map');
 const [startInput,endInput]=[form.elements.start,form.elements.end];
 let revision=0;
 const reset=()=>{results.hidden=true;options.replaceChildren();};
 const sync=()=>{const url=new URL(location.href);
 if(validSearchDates(startInput.value,endInput.value)){url.searchParams.set('start',startInput.value);url.searchParams.set('end',endInput.value);}
 else{url.searchParams.delete('start');url.searchParams.delete('end');}
 history.replaceState(null,'',url);};
 startInput.min=centralToday();
 function card(unit,start,end){
  const article=root.createElement('article');article.className='booking-card';
  const img=root.createElement('img');img.src=unit.photo;img.alt=unit.caption;img.loading='lazy';img.onerror=()=>{img.hidden=true;};
  const body=root.createElement('div');body.className='booking-card-body';
  const title=root.createElement('h3');title.textContent=unit.label;
  const detail=root.createElement('p');detail.textContent=unit.type+' · '+unit.detail;
  const caption=root.createElement('p');caption.className='booking-caption';caption.textContent=unit.caption;
  const link=root.createElement('a');link.href=spotLink(unit.key,start,end);link.textContent='View '+unit.label+' details';
  body.append(title,detail,caption,link);article.append(img,body);return article;
 }
 form.addEventListener('input',()=>{revision++;reset();sync();status.textContent='Check the updated dates to see available stays.';});
 form.addEventListener('submit',async event=>{
  event.preventDefault();const rev=++revision;reset();
  const start=startInput.value,end=endInput.value;
  if(!validSearchDates(start,end)){status.textContent='Choose a valid arrival and departure within 366 days.';return;}
  sync();status.textContent='Checking availability…';
  try{
   const r=await request('/api/availability?'+new URLSearchParams({start,end}),{signal:AbortSignal.timeout(12000),cache:'no-store'});
   if(!r.ok)throw Error('unavailable');const matches=availableStays(await r.json(),start,end);
   if(matches===null)throw Error('unknown');
   if(rev!==revision)return;
   if(!matches.length){status.textContent='No numbered cabins or RV sites available for these dates. Try other dates or contact Mill Creek for tent camping and other possibilities.';return;}
   map.href='/?'+new URLSearchParams({start,end})+'#stay';
   // Cabins first, then the numbered RV sites, each with its verified category photo.
   const sorted=[...matches].sort((a,b)=>Number(b.kind==='cabin')-Number(a.kind==='cabin'));
   options.append(...sorted.map(u=>card(u,start,end)));results.hidden=false;
   status.textContent=matches.length+' available lodging '+(matches.length===1?'option':'options')+' for '+start+' to '+end+'.';
  }catch{if(rev!==revision)return;reset();status.textContent='We couldn’t verify availability for these dates. Check current availability in Peek below.';}
 });
 const params=new URLSearchParams(location.search);
 if(validSearchDates(params.get('start'),params.get('end'))){startInput.value=params.get('start');endInput.value=params.get('end');form.requestSubmit();}
}
if(typeof document!=='undefined')attachBookingSearch();
