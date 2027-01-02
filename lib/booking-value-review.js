import {ledgerRange} from './ledger-review.js';
import {serviceHeaders} from './supabase.js';
export {ledgerRange as bookingValueRange};
const sources=['website','phone','walk_in','peek','airbnb','vrbo','other'];
const kinds=['cabin','campsite','atv','activity'];
const safe=x=>Number.isSafeInteger(x)&&x>=0;
export function validateBookingValue(d,range,now=new Date()){
 if(!d||Object.keys(d).sort().join(',')!=='asOf,booked,bookingTaxCents,end,rows,sources,start,subtotalCents,taxUnknown,unverified'||d.start!==range.start||d.end!==range.end||typeof d.asOf!=='string'||!Number.isFinite(Date.parse(d.asOf))||Math.abs(Date.parse(d.asOf)-+now)>120000||!['booked','unverified','taxUnknown'].every(k=>safe(d[k]))||d.unverified>d.booked||d.taxUnknown>d.booked||!Array.isArray(d.sources)||d.sources.length!==sources.length||new Set(d.sources.map(x=>x?.source)).size!==sources.length||d.sources.some(x=>!x||Object.keys(x).sort().join(',')!=='count,source'||!sources.includes(x.source)||!safe(x.count))||d.sources.reduce((s,r)=>s+r.count,0)<d.booked)throw Error('Invalid report');
 if(!d.booked||d.unverified){if(d.rows!==null||d.subtotalCents!==null||d.bookingTaxCents!==null)throw Error('Unsafe incomplete amounts');return d;}
 if(!safe(d.subtotalCents)||(d.taxUnknown?d.bookingTaxCents!==null:!safe(d.bookingTaxCents))||!Array.isArray(d.rows)||!d.rows.length||d.rows.length>5000)throw Error('Invalid amounts');
 const seen=new Set(),cats=new Map(),res=new Map();
 for(const r of d.rows){if(!r||Object.keys(r).sort().join(',')!=='cents,key,kind,name,scope'||!safe(r.cents)||!kinds.includes(r.kind)||seen.has(r.scope+':'+r.key))throw Error('Invalid amount row');seen.add(r.scope+':'+r.key);
  if(r.scope==='category'&&r.key===r.kind&&r.name===null)cats.set(r.kind,r.cents);
  else if(r.scope==='resource'&&/^[0-9a-f-]{36}$/i.test(r.key)&&typeof r.name==='string'&&r.name.trim()&&r.name.length<=250)res.set(r.key,r);
  else throw Error('Invalid amount key');
 }
 for(const r of res.values())if(!cats.has(r.kind))throw Error('Missing category');
 for(const [kind,cents] of cats)if([...res.values()].filter(r=>r.kind===kind).reduce((s,r)=>s+r.cents,0)!==cents)throw Error('Category mismatch');
 if([...cats.values()].reduce((s,c)=>s+c,0)!==d.subtotalCents)throw Error('Subtotal mismatch');
 return d;
}
export async function bookingValueReview(cfg,staff,range){
 const res=await fetch(cfg.url+'/rest/v1/rpc/mc_staff_booking_value_review',{method:'POST',headers:{...serviceHeaders(cfg),'Content-Type':'application/json'},body:JSON.stringify({p_staff:staff.id,p_start:range.start,p_end:range.end}),signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!res.ok)throw Error('Booking value review unavailable');return validateBookingValue(await res.json(),range);
}
