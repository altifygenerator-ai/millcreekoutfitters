import { serviceHeaders } from './supabase.js';
import { dayAdd, localMidnight } from './operations-calendar.js';
const kinds=['campsite','cabin','atv','activity'];
const states=['waiting','notified'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'});
const exact=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===fields;
const text=(v)=>typeof v==='string'&&v.trim().length>0&&v.length<=200&&!/[\x00-\x1f\x7f]/u.test(v);
function instant(v){if(typeof v!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(v)||!Number.isFinite(Date.parse(v)))throw Error('Invalid timestamp');return new Date(v).toISOString();}
export function waitlistRange(days,now=new Date()){
 if(![7,14,30].includes(days)||!Number.isFinite(+now))throw Error('Invalid period');
 const start=fmt.format(now),end=dayAdd(start,days);
 return {days,start,end,asOf:now.toISOString(),before:localMidnight(end)};
}
export function makeWaitlistReview(rows,range){
 if(!Array.isArray(rows)||rows.length>200)throw Error('Incomplete waitlist');
 const seen=new Set(),result=[];
 for(const r of rows){
  if(!exact(r,'created_at,customer_id,ends_at,id,kind,mc_customers,mc_resources,quantity,resource_id,starts_at,state')||!uuid.test(r.id)||seen.has(r.id)||!uuid.test(r.customer_id)||!kinds.includes(r.kind)||!states.includes(r.state)||!Number.isSafeInteger(r.quantity)||r.quantity<1||r.quantity>10000)throw Error('Invalid waitlist row');
  seen.add(r.id);
  const startsAt=instant(r.starts_at),endsAt=instant(r.ends_at),createdAt=instant(r.created_at);
  if(startsAt>=endsAt||startsAt>=range.before||endsAt<=range.asOf||createdAt>range.asOf)throw Error('Outside waitlist period');
  const c=r.mc_customers;if(!exact(c,'id,name')||c.id!==r.customer_id||!text(c.name))throw Error('Unknown guest');
  const x=r.mc_resources;let resource=null;
  if(r.resource_id!==null){if(!uuid.test(r.resource_id)||!exact(x,'active,id,kind,name')||x.id!==r.resource_id||x.kind!==r.kind||!text(x.name)||typeof x.active!=='boolean')throw Error('Invalid requested resource');resource={name:x.name,active:x.active};}
  else if(x!==null)throw Error('Unexpected requested resource');
  result.push({id:r.id,guest:c.name,kind:r.kind,resource,startsAt,endsAt,createdAt,quantity:r.quantity,state:r.state,startPassed:startsAt<=range.asOf});
 }
 result.sort((a,b)=>a.startsAt.localeCompare(b.startsAt)||a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
 return {asOf:range.asOf,days:range.days,start:range.start,end:range.end,rows:result};
}
export async function waitlistReview(cfg,range){
 const q=new URLSearchParams({select:'id,customer_id,kind,resource_id,starts_at,ends_at,quantity,state,created_at,mc_customers(id,name),mc_resources(id,name,kind,active)',state:'in.(waiting,notified)',starts_at:'lt.'+range.before,ends_at:'gt.'+range.asOf,order:'starts_at.asc,created_at.asc,id.asc',limit:'200'});
 const r=await fetch(cfg.url+'/rest/v1/mc_waitlist?'+q,{headers:{...serviceHeaders(cfg),Prefer:'count=exact'},signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!r.ok)throw Error('Waitlist unavailable');
 const rows=await r.json();if(!Array.isArray(rows)||rows.length>200||String(rows.length)!==r.headers.get('content-range')?.split('/').pop())throw Error('Incomplete waitlist');
 return makeWaitlistReview(rows,range);
}
