const panel=document.querySelector('#booking-value-panel'),form=panel.querySelector('form'),start=form.elements.start,end=form.elements.end,load=panel.querySelector('button'),status=panel.querySelector('[role=status]'),result=panel.querySelector('#booking-value-results'),summary=result.querySelector('p'),sourceBody=result.querySelector('#booking-value-sources tbody'),body=result.querySelector('#booking-value-amounts tbody'),table=result.querySelector('#booking-value-amount-scroll');
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}),money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const names={campsite:'Campsites / RV',cabin:'Cabins',atv:'UTVs',activity:'Tours / activities'},sources={website:'Website',phone:'Phone',walk_in:'Walk-in',peek:'Peek',airbnb:'Airbnb',vrbo:'Vrbo',other:'Other / unspecified'};
const safe=x=>Number.isSafeInteger(x)&&x>=0;
let token='',epoch=0,busy=false;
function clear(){result.hidden=true;table.hidden=true;body.replaceChildren();sourceBody.replaceChildren();summary.textContent='';}
function controls(){for(const e of [start,end,load])e.disabled=!token||busy;}
export function resetBookingValue(){epoch++;token='';busy=false;clear();start.value=end.value=fmt.format(new Date());start.max=end.max=end.value;status.textContent='';panel.open=false;controls();}
export function setBookingValueSession(value){resetBookingValue();token=value;controls();}
form.oninput=()=>{clear();status.textContent='Load the selected dates.';};
form.onsubmit=async e=>{
 e.preventDefault();if(!token||busy)return;const s=start.value,t=end.value,ep=epoch;clear();busy=true;controls();status.textContent='Loading native booking values…';
 try{
 const response=await fetch('/api/booking-value-review?'+new URLSearchParams({start:s,end:t}),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)});
 if(response.status===400){if(ep===epoch)status.textContent='Choose up to 31 dates through today.';return;}
 if(!response.ok)throw Error();const d=await response.json();if(ep!==epoch)return;
 if(d.start!==s||d.end!==t||!Number.isFinite(Date.parse(d.asOf))||!['booked','unverified','taxUnknown'].every(k=>safe(d[k]))||!Array.isArray(d.sources)||d.sources.length!==7||new Set(d.sources.map(r=>r.source)).size!==7||d.sources.some(r=>!Object.hasOwn(sources,r.source)||!safe(r.count)))throw Error();
 for(const r of d.sources){const tr=sourceBody.insertRow();for(const v of [sources[r.source],r.count])tr.insertCell().textContent=v;}
 if(d.booked===0||d.unverified>0){
  if(d.rows!==null||d.subtotalCents!==null||d.bookingTaxCents!==null)throw Error();
  summary.textContent=d.booked===0?'No native confirmed/completed bookings created in this period. No booked charges can be inferred.':d.unverified+' of '+d.booked+' booked reservations lack exact supported native price evidence. Monetary breakdown unavailable; no partial estimate shown.';
 }else{
  if(!safe(d.subtotalCents)||!Array.isArray(d.rows)||!d.rows.length||d.rows.length>5000||d.rows.some(r=>!Object.hasOwn(names,r.kind)||!['category','resource'].includes(r.scope)||!safe(r.cents)))throw Error();
  summary.textContent='Recorded pre-tax booked charges: '+money.format(d.subtotalCents/100)+' across '+d.booked+' confirmed/completed bookings created in this period. Booking-level tax: '+(d.bookingTaxCents===null?'unavailable (tax not confirmed on every booking)':money.format(d.bookingTaxCents/100))+'; not allocated to sites or divided into sales/lodging tax. Not cash received; discounts and ancillary charges not separately evidenced.';
  for(const r of d.rows){const tr=body.insertRow();for(const v of [names[r.kind],r.scope==='category'?'Category total':r.name,money.format(r.cents/100)])tr.insertCell().textContent=v;}table.hidden=false;
 }
 status.textContent='Native booking records created '+s+' through '+t+'. Historical Peek coverage is unverified.';result.hidden=false;
 }catch{if(ep===epoch){clear();status.textContent='Booking value review unavailable. No amounts can be inferred.';}}
 finally{if(ep===epoch){busy=false;controls();}}
};
resetBookingValue();
