import {units,tours,validateDates} from './catalog.js';
const detail=document.querySelector('#unit-detail'),status=document.querySelector('#date-status'),form=document.querySelector('#dates');
const buttons=new Map();let chosen=null,availability=null,revision=0;
function unitStatus(key){return availability&&typeof availability[key]==='boolean'?(availability[key]?'Available for selected dates':'Unavailable for selected dates'):'Availability unknown';}
function render(){for(const unit of units){const b=buttons.get(unit.key);b.dataset.status=availability?availability[unit.key]?'available':'unavailable':'unknown';b.title=unit.type+' · '+unit.detail+' · '+unitStatus(unit.key);b.setAttribute('aria-label',unit.label+' · '+unitStatus(unit.key));b.setAttribute('aria-pressed',String(chosen?.key===unit.key));}
 if(chosen)detail.textContent=chosen.label+' — '+chosen.type+' · '+chosen.detail+' · '+unitStatus(chosen.key);}
function addUnit(parent,unit){const button=document.createElement('button');button.type='button';button.className='unit '+(unit.kind==='cabin'?'cabin':unit.type==='Full hookup'?'full':'water');button.textContent=unit.label;button.onclick=()=>{chosen=unit;render();};parent.append(button);buttons.set(unit.key,button);}
const top=document.querySelector('#map-top'),bottom=document.querySelector('#map-bottom');
[12,13,14].forEach(n=>addUnit(top,units.find(u=>u.key==='rv-'+n)));
[...'FEDCBA'].forEach(l=>addUnit(top,units.find(u=>u.key==='cabin-'+l.toLowerCase())));
for(let n=11;n>=1;n--)addUnit(bottom,units.find(u=>u.key==='rv-'+n));
for(const tour of tours){const article=document.createElement('article');const h=document.createElement('h3'),p=document.createElement('p'),d=document.createElement('span');h.textContent=tour.name;p.textContent=tour.summary;d.className='eyebrow';d.textContent=tour.duration;article.append(d,h,p);document.querySelector('#tour-list').append(article);}
form.addEventListener('input',()=>{revision++;availability=null;render();status.textContent='Select dates and check availability.';});
form.addEventListener('submit',async event=>{event.preventDefault();const rev=++revision;availability=null;render();const data=new FormData(form),start=data.get('start'),end=data.get('end');
 if(!validateDates(start,end)){status.textContent='Select a valid arrival and departure within 366 days.';return;}
 status.textContent='Checking availability…';
 try{const response=await fetch('/api/availability?'+new URLSearchParams({start,end}),{signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error('unavailable');const result=await response.json();
  if(result.start!==start||result.end!==end||!units.every(u=>typeof result.units?.[u.key]==='boolean'))throw new Error('incomplete');
  if(rev!==revision)return;availability=result.units;status.textContent='Availability for selected dates. No reservation is confirmed.';render();
 }catch{if(rev!==revision)return;availability=null;render();status.textContent='Live availability could not be verified. No unit is represented as available.';}
});
render();
