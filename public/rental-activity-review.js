const panel=document.querySelector('#rental-panel'),form=panel.querySelector('form'),start=form.elements.start,end=form.elements.end,load=panel.querySelector('button'),status=panel.querySelector('[role=status]'),result=panel.querySelector('#rental-results'),body=result.querySelector('tbody'),summary=result.querySelector('p');
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'});
const names={campsite:'Campsites / RV',cabin:'Cabins',atv:'UTVs',activity:'Tours / activities'};
let token='',epoch=0,busy=false;
function clear(){result.hidden=true;body.replaceChildren();summary.textContent='';}
function controls(){for(const e of [start,end,load])e.disabled=!token||busy;}
export function resetRentalReview(){epoch++;token='';busy=false;clear();start.value=end.value=fmt.format(new Date());start.max=end.max=end.value;status.textContent='';panel.open=false;controls();}
export function setRentalSession(value){resetRentalReview();token=value;controls();}
form.oninput=()=>{clear();status.textContent='Load the selected dates.';};
form.onsubmit=async e=>{
 e.preventDefault();if(!token||busy)return;const s=start.value,t=end.value,ep=epoch;clear();busy=true;controls();status.textContent='Loading native rental activity…';
 try{
  const response=await fetch('/api/rental-activity-review?'+new URLSearchParams({start:s,end:t}),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)});
  if(response.status===400){if(ep===epoch)status.textContent='Choose up to 31 dates through today.';return;}
  if(!response.ok)throw Error();const d=await response.json();if(ep!==epoch)return;
  const numbers=['confirmed','completed','held','cancelled','expired','bookedAllocations','bookedNights','bookedSeconds'];
  if(d.start!==s||d.end!==t||!Number.isFinite(Date.parse(d.asOf))||!Array.isArray(d.rows)||d.rows.length>5000||!['nativeResources','unimportedPeekBookingRecords','bookedReservations','withRecordedPayment','withPendingOrReview'].every(k=>Number.isSafeInteger(d[k])&&d[k]>=0)||d.rows.some(r=>!names[r.kind]||!['category','resource'].includes(r.scope)||!numbers.every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)))throw Error();
  summary.textContent='Native bookings overlapping selected dates: '+d.bookedReservations+' confirmed/completed, '+d.withRecordedPayment+' with recorded successful/refunded payment entries, '+d.withPendingOrReview+' with pending/review payment entries. These do not establish current balances or settled revenue. '+d.nativeResources+' native resources; '+d.unimportedPeekBookingRecords+' Peek booking records not marked imported (all dates).';
  for(const r of d.rows){const tr=body.insertRow();for(const value of [names[r.kind],r.scope==='category'?'Category total':r.name,r.confirmed,r.completed,r.held,r.cancelled,r.expired,r.bookedAllocations,r.bookedNights,(r.bookedSeconds/3600).toFixed(2)])tr.insertCell().textContent=value;}
  status.textContent=d.rows.length?'Native rental activity '+s+' through '+t+'.':'No native matching allocation records. This does not prove no rentals or complete import coverage.';
  result.hidden=false;
 }catch{if(ep===epoch){clear();status.textContent='Rental review unavailable. No activity totals can be inferred.';}}
 finally{if(ep===epoch){busy=false;controls();}}
};
resetRentalReview();
