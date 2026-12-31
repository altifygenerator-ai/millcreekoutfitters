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
