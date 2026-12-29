import { config,staffIdentity,serviceHeaders,respond } from '../lib/supabase.js';
import { challengeConfig } from '../lib/challenge.js';
import { validateCatalog } from '../public/pos-cart.js';

export function posEnabled(env=process.env){return env.MCO_ENABLE_STAFF_READ==='true'&&env.MCO_ENABLE_POS_REVIEW==='true';}
export default async function handler(req,res){
 if(req.method!=='GET'){res.setHeader('Allow','GET');return respond(res,405,{error:'Method not allowed'});}
 const cfg=config(),gate=challengeConfig();
 if(!cfg||!gate||!posEnabled())return respond(res,503,{error:'Store catalog review unavailable'});
 const token=(req.headers?.authorization||'').match(/^Bearer (\S+)$/i)?.[1];
 try{
  const staff=await staffIdentity(cfg,token);
  if(!staff)return respond(res,401,{error:'Unauthorized'});
  const r=await fetch(cfg.url+'/rest/v1/rpc/mc_staff_pos_catalog_review',{
   method:'POST',headers:{...serviceHeaders(cfg),'Content-Type':'application/json'},body:JSON.stringify({p_staff:staff.id}),
   signal:AbortSignal.timeout(8000),redirect:'error'});
  if(!r.ok)throw Error('catalog unavailable');
  const data=validateCatalog(await r.json()); if(!data)throw Error('invalid catalog');
  return respond(res,200,data);
 }catch{return respond(res,503,{error:'Verified store catalog unavailable; no amounts were recorded'});}
}
