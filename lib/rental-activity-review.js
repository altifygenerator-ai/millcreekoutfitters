import {ledgerRange} from './ledger-review.js';
import {serviceHeaders} from './supabase.js';
export {ledgerRange as rentalRange};
const K=['campsite','cabin','atv','activity'];
const N=['confirmed','completed','held','cancelled','expired','bookedAllocations','bookedNights','bookedSeconds'];
const safe=v=>Number.isSafeInteger(v)&&v>=0;
export function validateRentalReview(d,range,now=new Date()){
 if(!d||Object.keys(d).sort().join(',')!=='asOf,bookedReservations,end,nativeResources,rows,start,unimportedPeekBookingRecords,withPendingOrReview,withRecordedPayment'||d.start!==range.start||d.end!==range.end||typeof d.asOf!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(d.asOf)||!Number.isFinite(Date.parse(d.asOf))||Math.abs(Date.parse(d.asOf)-+now)>120000||
 !['nativeResources','unimportedPeekBookingRecords','bookedReservations','withPendingOrReview','withRecordedPayment'].every(k=>safe(d[k]))||d.withPendingOrReview>d.bookedReservations||d.withRecordedPayment>d.bookedReservations||!Array.isArray(d.rows)||d.rows.length>5000)throw Error('Invalid rental review');
 const seen=new Set(),categories=new Map(),resources=new Map();
 for(const r of d.rows){
  if(!r||Object.keys(r).sort().join(',')!=='bookedAllocations,bookedNights,bookedSeconds,cancelled,completed,confirmed,expired,held,key,kind,name,scope'||!K.includes(r.kind)||!N.every(k=>safe(r[k]))||r.bookedAllocations<r.confirmed+r.completed||seen.has(r.scope+':'+r.key)||(r.kind==='campsite'||r.kind==='cabin'?r.bookedSeconds!==0:r.bookedNights!==0))throw Error('Invalid rental row');
  if(r.scope==='category'&&r.key===r.kind&&r.name===null)categories.set(r.kind,r);
  else if(r.scope==='resource'&&/^[0-9a-f-]{36}$/i.test(r.key)&&typeof r.name==='string'&&r.name.trim()&&r.name.length<=250&&!/[\r\n\0]/.test(r.name))resources.set(r.key,r);
  else throw Error('Invalid rental row');
  seen.add(r.scope+':'+r.key);
 }
 if(resources.size>d.nativeResources)throw Error('Invalid resource count');
 for(const r of resources.values())if(!categories.has(r.kind))throw Error('Missing category');
 for(const [kind,c] of categories){const rr=[...resources.values()].filter(r=>r.kind===kind);if(!rr.length||['bookedAllocations','bookedNights','bookedSeconds'].some(k=>rr.reduce((s,r)=>s+r[k],0)!==c[k])||['confirmed','completed','held','cancelled','expired'].some(k=>c[k]>rr.reduce((s,r)=>s+r[k],0)||rr.some(r=>r[k]>c[k])))throw Error('Inconsistent category');}
 const sum=[...categories.values()].reduce((s,r)=>s+r.confirmed+r.completed,0);
 if(d.bookedReservations>sum||[...categories.values()].some(r=>d.bookedReservations<r.confirmed+r.completed))throw Error('Inconsistent reservation total');
 return d;
}
export async function rentalReview(cfg,staff,range){
 const res=await fetch(cfg.url+'/rest/v1/rpc/mc_staff_rental_activity_review',{method:'POST',headers:{...serviceHeaders(cfg),'Content-Type':'application/json'},body:JSON.stringify({p_staff:staff.id,p_start:range.start,p_end:range.end}),signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!res.ok)throw Error('Rental review unavailable');
 return validateRentalReview(await res.json(),range);
}
