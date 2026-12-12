import {units,tours,validateDates} from './catalog.js';
const detail=document.querySelector('#unit-detail');
function addUnit(parent,unit){const button=document.createElement('button');button.type='button';button.className='unit '+(unit.kind==='cabin'?'cabin':unit.type==='Full hookup'?'full':'water');button.textContent=unit.label;button.title=unit.type+' · '+unit.detail;button.setAttribute('aria-pressed','false');button.onclick=()=>{document.querySelectorAll('.unit').forEach(b=>b.setAttribute('aria-pressed','false'));button.setAttribute('aria-pressed','true');detail.textContent=unit.label+' — '+unit.type+' · '+unit.detail+' · Availability not connected';};parent.append(button);}
const top=document.querySelector('#map-top'),bottom=document.querySelector('#map-bottom');
[12,13,14].forEach(n=>addUnit(top,units.find(u=>u.key==='rv-'+n)));
[...'FEDCBA'].forEach(l=>addUnit(top,units.find(u=>u.key==='cabin-'+l.toLowerCase())));
for(let n=11;n>=1;n--)addUnit(bottom,units.find(u=>u.key==='rv-'+n));
for(const tour of tours){const article=document.createElement('article');const h=document.createElement('h3'),p=document.createElement('p'),d=document.createElement('span');h.textContent=tour.name;p.textContent=tour.summary;d.className='eyebrow';d.textContent=tour.duration;article.append(d,h,p);document.querySelector('#tour-list').append(article);}
document.querySelector('#dates').addEventListener('submit',event=>{event.preventDefault();const form=new FormData(event.currentTarget);document.querySelector('#date-status').textContent=validateDates(form.get('start'),form.get('end'))?'Dates selected. Live inventory is not yet connected; no availability or reservation is confirmed.':'Select a valid arrival and departure within 366 days.';});
