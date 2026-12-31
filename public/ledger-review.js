const panel=document.querySelector('#ledger-panel'),form=document.querySelector('#ledger-form'),start=form.elements.start,end=form.elements.end,load=document.querySelector('#ledger-load'),status=document.querySelector('#ledger-message'),results=document.querySelector('#ledger-results'),body=results.querySelector('tbody');
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}),stamp=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',dateStyle:'medium',timeStyle:'short'});
const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
let token='',epoch=0,busy=false;
function clear(){results.hidden=true;body.replaceChildren();}
function controls(){for(const el of [start,end,load])el.disabled=!token||busy;}
export function resetLedgerReview(){epoch++;token='';busy=false;clear();start.value=end.value=fmt.format(new Date());start.max=end.max=end.value;status.textContent='';panel.open=false;controls();}
export function setLedgerSession(value){resetLedgerReview();token=value;controls();}
function valid(d,s,e){
 if(!d||d.start!==s||d.end!==e||!Number.isFinite(Date.parse(d.asOf))||!Array.isArray(d.rows)||d.rows.length!==4)return false;
 const seen=new Set();
 for(const r of d.rows){if(!r||!['booking','pos'].includes(r.scope)||!['cash','stripe'].includes(r.provider)||seen.has(r.scope+r.provider)||!['grossCents','refundCents','pendingCount','reviewCount'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)||!Number.isSafeInteger(r.netCents)||r.netCents!==r.grossCents-r.refundCents)return false;seen.add(r.scope+r.provider);}
 return true;
}
form.oninput=()=>{clear();status.textContent='Load the selected dates.';};
form.onsubmit=async e=>{
 e.preventDefault();if(!token||busy)return;const s=start.value,t=end.value,ep=epoch;clear();busy=true;controls();status.textContent='Loading recorded ledger…';
 try{
  const r=await fetch('/api/ledger-review?'+new URLSearchParams({start:s,end:t}),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)});
  if(r.status===400){if(ep===epoch)status.textContent='Choose a valid range of up to 31 days through today.';return;}
  if(!r.ok)throw Error();const d=await r.json();if(ep!==epoch)return;if(!valid(d,s,t))throw Error();
  for(const x of d.rows){const tr=body.insertRow();for(const v of [x.scope==='booking'?'Reservations':'POS sales',x.provider==='cash'?'Cash':'Stripe',currency.format(x.grossCents/100),currency.format(x.refundCents/100),currency.format(x.netCents/100),String(x.pendingCount),String(x.reviewCount)])tr.insertCell().textContent=v;}
  status.textContent='Recorded activity '+s+' through '+t+' · Snapshot '+stamp.format(new Date(d.asOf))+' CT';results.hidden=false;
 }catch{if(ep===epoch){clear();status.textContent='Ledger review unavailable. No totals can be inferred.';}}
 finally{if(ep===epoch){busy=false;controls();}}
};
resetLedgerReview();
