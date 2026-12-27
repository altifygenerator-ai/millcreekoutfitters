import { serviceHeaders } from './supabase.js';
const zone='America/Chicago';
const dateFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:zone});
const KIND=['campsite','cabin','atv','activity'];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS=86400000;
function dateValue(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new Error('Invalid date');
  const ms=Date.parse(value+'T00:00:00Z');
  if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==value)throw new Error('Invalid date');
  return ms;
}
export const dayAdd=(day,n)=>new Date(dateValue(day)+n*DAY_MS).toISOString().slice(0,10);
export function localMidnight(day) {
  dateValue(day);
  const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const possible=['-05:00','-06:00'].map(offset=>new Date(day+'T00:00:00'+offset)).filter(date=>fmt.format(date)===day+' 00:00');
  if(possible.length!==1)throw new Error('Could not resolve local midnight');
  return possible[0].toISOString();
}
export function calendarRange(start,days=7,now=new Date()) {
  if(![7,14].includes(days))throw new Error('Invalid duration');
  const first=start===undefined?dateFormat.format(now):start;
  const dates=Array.from({length:days+1},(_,i)=>dayAdd(first,i));
  return {days:dates.slice(0,-1),bounds:dates.map(localMidnight),start:first,end:dates.at(-1)};
}
function instant(value){
  if(typeof value!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(value))throw new Error('Missing offset');
  const d=new Date(value);if(!Number.isFinite(+d))throw new Error('Invalid timestamp');return d.toISOString();
}
export function makeOperationsCalendar(resources,allocations,range,now=new Date(),reconciled=false){
  if(!Array.isArray(resources)||!Array.isArray(allocations))throw new Error('Invalid calendar');
  const ids=new Set(), rows=[];
  for(const r of resources){
    if(!UUID.test(r?.id||'')||ids.has(r.id)||typeof r.name!=='string'||!r.name.trim()||!KIND.includes(r.kind))throw new Error('Invalid resource');
    ids.add(r.id);rows.push({id:r.id,name:r.name,kind:r.kind,days:range.days.map(()=>[])});
  }
  const byId=new Map(rows.map(r=>[r.id,r]));
  const allocationIds=new Set();
  for(const a of allocations){
    if(!UUID.test(a?.id||'')||allocationIds.has(a.id)||!byId.has(a.resource_id)||a.active!==true)throw new Error('Inconsistent allocation');
    allocationIds.add(a.id);
    const start=instant(a.starts_at),end=instant(a.ends_at),blocked=instant(a.blocked_until);
    if(start>=end||end>blocked)throw new Error('Invalid allocation range');
    let state, source=null;
    if(a.purpose==='maintenance'||a.purpose==='external'){
      if(a.booking_id!==null)throw new Error('Invalid block');
      state=a.purpose==='maintenance'?'Maintenance block':'External block';
    }else if(a.purpose==='reservation'){
      const booking=a.mc_bookings;
      if(!UUID.test(a.booking_id||'')||!booking||!['held','confirmed','completed','cancelled','expired'].includes(booking.state))throw new Error('Missing booking relation');
      source=typeof booking.source==='string'?booking.source:null;
      if(['cancelled','expired'].includes(booking.state))throw new Error('Inactive booking retains active allocation');
      if(booking.state==='held'){
        if(instant(booking.hold_until)<=now.toISOString())continue;
        state='Active hold';
      }else if(booking.state==='completed')state='Completed';
      else state=a.returned_at?'Returned':a.arrived_at?'Checked in':'Confirmed';
    }else throw new Error('Unknown allocation purpose');
    for(const [i,day] of range.days.entries()){
      const from=range.bounds[i],to=range.bounds[i+1];
      if(start>=to||blocked<=from)continue;
      const turnaround=end<=from;
      byId.get(a.resource_id).days[i].push({allocationId:a.id,bookingId:a.booking_id, state:turnaround?'Turnaround':state,
        start,end,blockedUntil:blocked,source});
    }
  }
  for(const r of rows)for(const list of r.days)list.sort((a,b)=>a.start.localeCompare(b.start)||a.allocationId.localeCompare(b.allocationId));
  rows.sort((a,b)=>KIND.indexOf(a.kind)-KIND.indexOf(b.kind)||a.name.localeCompare(b.name,undefined,{numeric:true}));
  return {asOf:now.toISOString(),days:range.days,start:range.start,end:range.end,inventoryReconciled:reconciled===true,resources:rows};
}
async function fullRead(cfg,table,params){
  const r=await fetch(cfg.url+'/rest/v1/'+table+'?'+new URLSearchParams({...params,limit:'1000'}),{
    headers:{...serviceHeaders(cfg),Prefer:'count=exact'},signal:AbortSignal.timeout(8000)
  });
  if(!r.ok)throw new Error('Calendar unavailable');
  const rows=await r.json();
  if(!Array.isArray(rows)||String(rows.length)!==r.headers.get('content-range')?.split('/').pop())throw new Error('Incomplete calendar');
  return rows;
}
export async function operationsCalendar(cfg,range,now=new Date()){
  const [resources,allocations]=await Promise.all([
    fullRead(cfg,'mc_resources',{select:'id,name,kind',active:'eq.true',order:'name.asc'}),
    fullRead(cfg,'mc_allocations',{
      select:'id,resource_id,booking_id,starts_at,ends_at,blocked_until,active,purpose,arrived_at,returned_at,mc_bookings(state,hold_until,source),mc_resources!inner(active)',
      active:'eq.true','mc_resources.active':'eq.true',starts_at:'lt.'+range.bounds.at(-1),blocked_until:'gt.'+range.bounds[0],order:'starts_at.asc'
    })
  ]);
  return makeOperationsCalendar(resources,allocations,range,now,process.env.MCO_INVENTORY_RECONCILED==='true');
}
