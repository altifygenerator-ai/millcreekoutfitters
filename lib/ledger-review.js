import { dayAdd } from './operations-calendar.js';
import { serviceHeaders } from './supabase.js';
const localDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'});
export function ledgerRange(start,end,now=new Date()){
 if(typeof start!=='string'||typeof end!=='string'||start<'2000-01-01'||dayAdd(start,0)!==start||dayAdd(end,0)!==end
 ||start>end||end>dayAdd(start,30)||end>localDate.format(now))throw Error('Invalid report range');
 return {start,end};
}
export function validateLedger(d,range,now=new Date()){
 if(!d||Object.keys(d).sort().join(',')!=='asOf,end,rows,start'||d.start!==range.start||d.end!==range.end||
 typeof d.asOf!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(d.asOf)||!Number.isFinite(Date.parse(d.asOf))||Math.abs(Date.parse(d.asOf)-+now)>120000||
 !Array.isArray(d.rows)||d.rows.length!==4)throw Error('Invalid ledger response');
 const seen=new Set();
 for(const row of d.rows){
  if(!row||Object.keys(row).sort().join(',')!=='grossCents,netCents,pendingCount,provider,refundCents,reviewCount,scope'
   ||!['booking','pos'].includes(row.scope)||!['cash','stripe'].includes(row.provider)||seen.has(row.scope+row.provider)
   ||!['grossCents','refundCents','pendingCount','reviewCount'].every(k=>Number.isSafeInteger(row[k])&&row[k]>=0)
   ||!Number.isSafeInteger(row.netCents)||row.netCents!==row.grossCents-row.refundCents)throw Error('Invalid ledger bucket');
  seen.add(row.scope+row.provider);
 }
 return d;
}
export async function ledgerReview(cfg,staff,range){
 const res=await fetch(cfg.url+'/rest/v1/rpc/mc_staff_ledger_review',{method:'POST',headers:{...serviceHeaders(cfg),'Content-Type':'application/json'},body:JSON.stringify({p_staff:staff.id,p_start:range.start,p_end:range.end}),signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!res.ok)throw Error('Ledger unavailable');
 return validateLedger(await res.json(),range);
}

// Compute exact completed Central Time periods without the browser's local timezone.
export function completeLedgerPeriods(period,now=new Date()){
 const today=localDate.format(now),[year,month,day]=today.split('-').map(Number);
 if(period==='week'){
  const dow=new Date(Date.UTC(year,month-1,day)).getUTCDay(),boundary=dayAdd(today,-((dow+6)%7));
  return {current:{start:dayAdd(boundary,-7),end:dayAdd(boundary,-1)},prior:{start:dayAdd(boundary,-14),end:dayAdd(boundary,-8)}};
 }
 if(period==='month'){
  const first=(offset)=>new Date(Date.UTC(year,month-1+offset,1)).toISOString().slice(0,10);
  return {current:{start:first(-1),end:dayAdd(first(0),-1)},prior:{start:first(-2),end:dayAdd(first(-1),-1)}};
 }
 throw Error('Invalid ledger comparison period');
}
export function validateLedgerComparison(d,period,now=new Date()){
 const ranges=completeLedgerPeriods(period,now);
 if(!d||Object.keys(d).sort().join(',')!=='current,period,prior'||d.period!==period)throw Error('Invalid ledger comparison');
 validateLedger(d.current,ranges.current,now);validateLedger(d.prior,ranges.prior,now);
 if(d.current.asOf!==d.prior.asOf)throw Error('Mismatched ledger snapshot');
 for(const part of [d.current,d.prior])for(const key of ['grossCents','refundCents','netCents']){
  if(!Number.isSafeInteger(part.rows.reduce((sum,row)=>sum+row[key],0)))throw Error('Unsafe sum');
 }
 return d;
}
export async function ledgerComparison(cfg,staff,period){
 completeLedgerPeriods(period);
 const r=await fetch(cfg.url+'/rest/v1/rpc/mc_staff_ledger_period_compare',{method:'POST',headers:{...serviceHeaders(cfg),'Content-Type':'application/json'},body:JSON.stringify({p_staff:staff.id,p_period:period}),signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!r.ok)throw Error('Ledger comparison unavailable');
 return validateLedgerComparison(await r.json(),period);
}
