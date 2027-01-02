import {ledgerTotals,ledgerCsv} from './ledger-compare-view.js';
const panel=document.querySelector('#ledger-panel'),form=document.querySelector('#ledger-form'),start=form.elements.start,end=form.elements.end,load=document.querySelector('#ledger-load'),status=document.querySelector('#ledger-message'),results=document.querySelector('#ledger-results'),body=results.querySelector('tbody');
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}),stamp=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',dateStyle:'medium',timeStyle:'short'});
const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const week=document.querySelector('#ledger-week'),month=document.querySelector('#ledger-month'),comparison=document.querySelector('#ledger-comparison'),exportButton=document.querySelector('#ledger-export');
let token='',epoch=0,busy=false,exportParts=[];
function clear(){results.hidden=true;body.replaceChildren();comparison.textContent='';exportParts=[];}
function controls(){for(const el of [start,end,load,week,month])el.disabled=!token||busy;}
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
  status.textContent='Recorded activity '+s+' through '+t+' · Snapshot '+stamp.format(new Date(d.asOf))+' CT';exportParts=[d];results.hidden=false;
 }catch{if(ep===epoch){clear();status.textContent='Ledger review unavailable. No totals can be inferred.';}}
 finally{if(ep===epoch){busy=false;controls();}}
};
async function compare(period){
 if(!token||busy)return;const ep=epoch;clear();busy=true;controls();status.textContent='Loading completed periods…';
 try{
  const r=await fetch('/api/ledger-review?'+new URLSearchParams({period}),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error();const d=await r.json();if(ep!==epoch)return;
  if(d.period!==period||!valid(d.current,d.current?.start,d.current?.end)||!valid(d.prior,d.prior?.start,d.prior?.end)||d.current.asOf!==d.prior.asOf)throw Error();
  const current=ledgerTotals(d.current),prior=ledgerTotals(d.prior);if(!current||!prior||!Number.isSafeInteger(current.netCents-prior.netCents))throw Error();
  const money=n=>currency.format(n/100);
  // The ordinary table shows latest complete period; comparison and CSV include both.
  for(const x of d.current.rows){const tr=body.insertRow();for(const v of [x.scope==='booking'?'Reservations':'POS sales',x.provider==='cash'?'Cash':'Stripe',money(x.grossCents),money(x.refundCents),money(x.netCents),String(x.pendingCount),String(x.reviewCount)])tr.insertCell().textContent=v;}
  const delta=current.netCents-prior.netCents;
  comparison.textContent='Previous '+d.prior.start+' – '+d.prior.end+': gross '+money(prior.grossCents)+', refunds '+money(prior.refundCents)+', net '+money(prior.netCents)+'. Latest '+d.current.start+' – '+d.current.end+': gross '+money(current.grossCents)+', refunds '+money(current.refundCents)+', net '+money(current.netCents)+'. Net change '+money(delta)+'. Recorded amounts, not profit or payouts.';
  status.textContent='Latest complete '+period+' shown below. Same ledger snapshot for both periods.';
  exportParts=[d.prior,d.current];results.hidden=false;
 }catch{if(ep===epoch){clear();status.textContent='Ledger comparison unavailable. No totals can be inferred.';}}
 finally{if(ep===epoch){busy=false;controls();}}
}
week.onclick=()=>compare('week');month.onclick=()=>compare('month');
exportButton.onclick=()=>{const csv=ledgerCsv(exportParts);if(!csv||!exportParts.length)return;const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='mill-creek-recorded-ledger.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
resetLedgerReview();
