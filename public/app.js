import { units, tours, validateDates } from './catalog.js';
import { mapArtwork, regions, regionStatus, regionLink, spotLink, completeMapAvailability } from './map-data.js';
import { createUnitLocator } from './map-locator.js';
const detail = document.querySelector('#unit-detail'),
  status = document.querySelector('#date-status'),
  form = document.querySelector('#dates');
const picker = document.querySelector('#picker'),
  link = document.querySelector('#unit-link');
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' }).format(new Date());
form.elements.start.min = today();
function choose(key, persist = true) {
  chosen = regions.find((u) => u.key === key) || null;
  if (persist) {
    const url = new URL(location.href);
    if (chosen) url.searchParams.set('unit', key);
    else url.searchParams.delete('unit');
    const [start,end]=currentDates();
    if(start&&end){url.searchParams.set('start',start);url.searchParams.set('end',end);}else{url.searchParams.delete('start');url.searchParams.delete('end');}
    url.hash = 'stay';
    history.replaceState(null, '', url);
  }
  render();
}
picker.onchange = () => choose(picker.value);
const buttons = new Map();
let chosen = null,
  availability = null,
  revision = 0;
function unitStatus(key) {
  const r = regions.find(x=>x.key===key);
  return {facility:'Property facility — not a lodging reservation',available:'Available for selected dates',unavailable:'Blocked — unavailable for selected dates',unknown:'Availability not verified'}[regionStatus(r,availability)];
}
const hover = document.querySelector('#map-hover');
let hovering = null;
function currentDates(){
  const start=form.elements.start.value,end=form.elements.end.value;
  return validateDates(start,end)&&start>=today()?[start,end]:[];
}
function fillCard(parent,region,interactive=false){
  parent.replaceChildren();
  const img=document.createElement('img');
  img.alt=region.caption; img.loading='eager'; img.src=region.photo;
  img.addEventListener('error',()=>{img.hidden=true;});
  const body=document.createElement('div');
  const title=document.createElement('strong'); title.textContent=region.label+(region.type?' — '+region.type:'');
  const description=document.createElement('p'); description.textContent=region.detail+(region.kind==='area'?'':(region.kind==='cabin'?' · Picnic table · Fire ring · Bring bedding and towels':' · Picnic table · Fire ring'));
  const state=document.createElement('p'); state.className='map-state '+regionStatus(region,availability); state.textContent=unitStatus(region.key);
  const caption=document.createElement('small'); caption.textContent=region.caption;
  body.append(title,description,state,caption);
  if(interactive){
    const a=document.createElement('a'); a.href=spotLink(region.key,...currentDates()); a.textContent=region.kind==='area'?'More information':'View accommodation details';
    body.append(document.createElement('br'),a);
    if(region.kind!=='area'){
      const book=document.createElement('a');book.href='https://book.peek.com/s/30e24e44-8db0-4700-8b3c-3335150a776c/zlBBM';book.textContent=regionStatus(region,availability)==='unavailable'?'Check other dates or sites in Peek':'Check Availability in Peek';body.append(document.createElement('br'),book);
    }
  }
  const visuals=document.createElement('div');visuals.className='map-card-visuals';
  const picture=document.createElement('figure');picture.append(img);
  if(region.kind!=='area'){
    const note=document.createElement('figcaption');note.textContent='Photo example';picture.append(note);
  }
  visuals.append(picture);
  const locator=createUnitLocator(region);
  if(locator){
    const location=document.createElement('figure');location.append(locator);
    const label=document.createElement('figcaption');label.textContent=region.label+' on map';location.append(label);
    visuals.append(location);visuals.classList.add('with-location');
  }
  parent.append(visuals,body);
}
function hideHover(){hovering=null;hover.hidden=true;}
function showHover(region,anchor){
  hovering=region;fillCard(hover,region);hover.hidden=false;
  const r=anchor.getBoundingClientRect(), w=hover.offsetWidth,h=hover.offsetHeight;
  hover.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2))+'px';
  hover.style.top=Math.max(8,r.top-h-10>=8?r.top-h-10:Math.min(innerHeight-h-8,r.bottom+10))+'px';
}
window.addEventListener('scroll',hideHover,true);
window.addEventListener('resize',hideHover);
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideHover();});
function render() {
  for (const unit of regions) {
    const b = buttons.get(unit.key);
    b.dataset.status = regionStatus(unit,availability);
    b.setAttribute('aria-label',unit.label+' · '+(unit.type||unit.detail)+' · '+unitStatus(unit.key));
    b.setAttribute('aria-pressed',String(chosen?.key===unit.key));
  }
  const count = units.filter((u) => availability?.[u.key]===true).length;
  document.querySelector('#summary').textContent = availability
    ? count + ' of ' + units.length + ' available · ' + (units.length-count) + ' blocked'
    : 'Availability not verified';
  picker.replaceChildren(new Option('Choose a spot', ''));
  for (const unit of [...regions].sort(
    (a, b) => Number(availability?.[b.key] || 0) - Number(availability?.[a.key] || 0),
  )) {
    picker.add(new Option(unit.label + ' · ' + (unit.type || 'Facility') + ' · ' + unitStatus(unit.key), unit.key));
  }
  picker.value = chosen?.key || '';
  link.hidden = !chosen;
  if (chosen) {
    link.href = regionLink(chosen.key,...currentDates());
    link.textContent = 'Link to ' + chosen.label;
  } else detail.textContent = 'Select a site, cabin or facility for details.';
  if(chosen) fillCard(detail,chosen,true);
  if(hovering) fillCard(hover,hovering);
}
const overlay=document.querySelector('#map-overlay');
const svgNode=(tag,attributes)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value] of Object.entries(attributes))n.setAttribute(key,value);return n;};
// A red hatch distinguishes blocked units even without relying on colour alone.
const defs=svgNode('defs',{}), blocked=svgNode('pattern',{id:'map-blocked-pattern',width:'12',height:'12',patternUnits:'userSpaceOnUse',patternTransform:'rotate(45)'});
blocked.append(svgNode('rect',{width:'12',height:'12',fill:'#c52c2c','fill-opacity':'.65'}),svgNode('rect',{x:'1.25',width:'3.5',height:'12',fill:'#770f13'}));
defs.append(blocked);overlay.append(defs);
document.querySelector('#summary').setAttribute('aria-live','polite');
document.querySelector('.unavailable-key').textContent='▧ Blocked / unavailable';
const art=document.querySelector('#camp-art');
art.addEventListener('error',()=>{overlay.hidden=true;status.textContent='Map image could not load. Choose a spot from the list.';});
art.src=mapArtwork;
for(const region of regions){
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d',region.shape);
  path.setAttribute('tabindex','0');
  path.setAttribute('role','button');
  path.setAttribute('class','map-region');
  path.dataset.unit=region.key;
  path.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'||e.pointerType==='pen')showHover(region,path);});
  path.addEventListener('pointerleave',hideHover);
  path.addEventListener('focus',()=>{if(path.matches(':focus-visible'))showHover(region,path);});
  path.addEventListener('blur',hideHover);
  const activate=()=>{hideHover();choose(region.key);if(matchMedia('(hover: none)').matches)detail.scrollIntoView({block:'nearest'});};
  path.addEventListener('click',activate);
  path.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}});
  overlay.append(path);buttons.set(region.key,path);
}
const menu = document.querySelector('#menu'),
  nav = document.querySelector('#nav');
function toggle(open) {
  menu.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('open', open);
}
menu.onclick = () => toggle(!nav.classList.contains('open'));
nav.onclick = () => toggle(false);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.classList.contains('open')) {
    toggle(false);
    menu.focus();
  }
});
const routes = [
  [
    'creek',
    'activity/blue-loop-scenic-tour',
    'A scenic ride through the north end of the trail system, including 3-2-1 Falls, 30-Foot Falls, and Flat Rock overlook.',
  ],
  ['frog', 'activity/frog-bayou-falls-tour', 'Ride to Frog Bayou Falls, with creek crossings and scenic stops along the forest trails.'],
  [
    'mountain',
    'activity/60-foot-mountain-fork-creek-falls-tour',
    'About five hours with stops at 60 Foot Falls, Mountain Fork Creek Falls and Hanging Rock overlook.',
  ],
  [
    'oark',
    'activity/oark-loop-full-day-tour',
    'Take the backroads to the historic Oark General Store for a lunch stop.',
  ],
  [
    'overlook',
    'bigfoot-tracks-and-ozark-heritage-tour',
    'About seven to eight hours from Oark General Store, or twelve hours when renting and starting from Mill Creek. Waterfalls depend on recent rain.',
  ],
];
const list = document.querySelector('#tour-list');
tours.forEach((tour, i) => {
  const b = document.createElement('button'),
    duration = document.createElement('span');
  b.textContent = tour.name;
  duration.textContent = tour.duration;
  b.append(duration);
  b.onclick = () => {
    for (const item of list.children) item.setAttribute('aria-pressed', String(item === b));
    const [photo, path, summary] = routes[i];
    document.querySelector('#ride-photo').src = '/media/' + photo + '.webp';
    document.querySelector('#ride-photo').alt = tour.name + ' route photo';
    document.querySelector('#description').textContent = summary;
    const link = document.querySelector('#route');
    link.href = '/' + path;
    link.textContent = tour.name + ' details';
  };
  list.append(b);
});
document.querySelector('figcaption').setAttribute('aria-live', 'polite');
list.firstChild.click();
form.addEventListener('input', () => {
  revision++;
  availability = null;
  render();
  status.textContent = 'Select dates and check availability.';
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const rev = ++revision;
  availability = null;
  render();
  const data = new FormData(form),
    start = data.get('start'),
    end = data.get('end');
  if (start < today()) {
    status.textContent = 'Choose today or a later arrival.';
    return;
  }
  if (!validateDates(start, end)) {
    status.textContent = 'Select a valid arrival and departure within 366 days.';
    return;
  }
  status.textContent = 'Checking availability…';
  try {
    const response = await fetch('/api/availability?' + new URLSearchParams({ start, end }), {
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('unavailable');
    const result = await response.json();
    const verified=completeMapAvailability(result,start,end);
    if(!verified)throw new Error('incomplete');
    if (rev !== revision) return;
    availability = verified;
    status.textContent = 'Showing ' + start + ' to ' + end + '. No reservation is confirmed.';
    const share=new URL(location.href);share.searchParams.set('start',start);share.searchParams.set('end',end);history.replaceState(null,'',share);
    render();
  } catch {
    if (rev !== revision) return;
    availability = null;
    render();
    status.textContent =
      'We couldn’t check these dates. Use the Peek link above for current availability.';
  }
});
const initial = new URLSearchParams(location.search);
if(validateDates(initial.get('start')||'',initial.get('end')||'') && initial.get('start')>=today()){
  form.elements.start.value=initial.get('start');form.elements.end.value=initial.get('end');
}
choose(initial.get('unit'),false);
if(form.elements.start.value&&form.elements.end.value)form.requestSubmit();
