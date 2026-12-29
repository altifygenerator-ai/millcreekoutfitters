import { config, staffIdentity, serviceHeaders, respond } from '../lib/supabase.js';
import { challengeConfig } from '../lib/challenge.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function completionEnabled(env=process.env){
  return env.MCO_ENABLE_STAFF_READ==='true' && env.MCO_INVENTORY_RECONCILED==='true' &&
    env.MCO_ENABLE_NATIVE_LODGING_COMPLETION==='true';
}
export default async function handler(req,res){
  if(req.method!=='POST'){res.setHeader('Allow','POST');return respond(res,405,{error:'Method not allowed'});}
  const cfg=config(),gate=challengeConfig();
  if(!cfg||!gate||!completionEnabled())return respond(res,503,{error:'Native lodging check-out disabled'});
  const headers=req.headers||{};
  if(headers.origin!=='https://'+gate.hostname || headers['content-type']?.split(';')[0]!=='application/json')
    return respond(res,403,{error:'Request not allowed'});
  const token=(headers.authorization||'').match(/^Bearer (\S+)$/i)?.[1];
  try{
    const staff=await staffIdentity(cfg,token);
    if(!staff)return respond(res,401,{error:'Unauthorized'});
    const body=req.body;
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join(',')!=='allocationId,bookingId'||
      typeof body.bookingId!=='string'||typeof body.allocationId!=='string'||!uuid.test(body.bookingId)||!uuid.test(body.allocationId))
      return respond(res,400,{error:'Select a reservation allocation'});
    const r=await fetch(cfg.url+'/rest/v1/rpc/mc_staff_lodging_complete',{
      method:'POST',headers:{...serviceHeaders(cfg),'Content-Type':'application/json'},
      body:JSON.stringify({p_booking:body.bookingId,p_allocation:body.allocationId,p_staff:staff.id}),
      signal:AbortSignal.timeout(8000),redirect:'error'
    });
    if(!r.ok)return respond(res,409,{error:'Check-out was not confirmed. Review all services and the balance, then refresh the calendar.'});
    const data=await r.json();
    if(data?.bookingId!==body.bookingId.toLowerCase()||data?.allocationId!==body.allocationId.toLowerCase()||
      typeof data.completedAt!=='string'||!Number.isFinite(Date.parse(data.completedAt)))
      throw new Error('Unexpected receipt');
    return respond(res,200,{bookingId:data.bookingId,allocationId:data.allocationId,completedAt:data.completedAt});
  }catch{return respond(res,503,{error:'Check-out status unavailable. Refresh the calendar before acting.'});}
}
