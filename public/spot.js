import { regions, regionLink, spotLink } from './map-data.js';
import { validateDates } from './catalog.js';
import { createUnitLocator } from './map-locator.js';
const get = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const region = regions.find(r=>r.key===params.get('unit'));
const today = ()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}).format(new Date());
if(!region) get('spot-missing').hidden=false;
else {
  document.title=region.label+' | Mill Creek Outfitters';
  get('spot-content').hidden=false;
  get('spot-title').textContent=region.label;
  get('spot-type').textContent=region.type||'Campground facility';
  get('spot-detail').textContent=region.detail;
  const photo=get('spot-photo');
  photo.alt=region.caption;photo.src=region.photo;
  photo.onerror=()=>{photo.hidden=true;get('spot-caption').textContent='Photo unavailable.';};
  get('spot-caption').textContent=region.caption;
  const locator=createUnitLocator(region);
  if(locator){
    const panel=get('spot-location');
    const h=document.createElement('h2');h.textContent=region.label+' on the map';
    panel.append(h,locator);
    const note=document.createElement('p');note.className='muted';
    note.textContent='The highlighted location is your selected spot. The photo above shows the accommodation type or campground, rather than a confirmed individual-unit photo.';
    panel.append(note);panel.hidden=false;
  }
  get('original-details').href=region.page;
  const form=get('spot-dates'), status=get('spot-status');
  const dateValues=()=> {
    const start=form.elements.start.value,end=form.elements.end.value;
    return start>=today()&&validateDates(start,end)?[start,end]:[];
  };
  const syncLinks=()=>{
    const dates=dateValues();
    for(const id of ['back-map','map-preview-link'])get(id).href=regionLink(region.key,...dates);
    history.replaceState(null,'',spotLink(region.key,...dates));
  };
  // Dates are retained even for shared facilities so returning to the map preserves trip context.
  form.elements.start.min=today();
  if(params.get('start')>=today()&&validateDates(params.get('start')||'',params.get('end')||'')){
    form.elements.start.value=params.get('start');form.elements.end.value=params.get('end');
  }
  syncLinks();
  if(region.kind==='area'){
    get('facility-info').hidden=false;get('ride-book').hidden=region.key!=='rentals';
  } else{
    get('spot-reservation').hidden=false;get('spot-amenities').hidden=false;
    if(region.kind==='cabin'){ const item=document.createElement('li');item.textContent='Bring your own bedding and towels';get('spot-amenities').append(item); }
    let version=0;
    form.addEventListener('input',()=>{
      version++; status.textContent='Select your dates to check availability.';status.className='';syncLinks();
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const current=++version,[start,end]=dateValues();
      status.className='';
      if(!start||!end){status.textContent='Choose valid arrival and departure dates.';return;}
      syncLinks();status.textContent='Checking availability…';
      try{
        const response=await fetch('/api/availability?'+new URLSearchParams({start,end}),{signal:AbortSignal.timeout(12000)});
        if(!response.ok)throw new Error();
        const info=await response.json();
        if(info.start!==start||info.end!==end||typeof info.units?.[region.key]!=='boolean')throw new Error();
        if(current!==version)return;
        const available=info.units[region.key];
        status.textContent=available?'Available for selected dates. No reservation is confirmed.':'Unavailable for selected dates. Return to the map to choose another site.';
        status.className='map-state '+(available?'available':'unavailable');
      }catch{
        if(current!==version)return;
        status.textContent='Availability not verified. Check current availability in Peek.';
      }
    });
    if(dateValues().length)form.requestSubmit();
  }
}
