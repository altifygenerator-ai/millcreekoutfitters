import {config,staffIdentity,respond} from '../lib/supabase.js';
import {challengeConfig} from '../lib/challenge.js';
import {SOURCE_CATALOG} from '../lib/pos-source-catalog.js';

export function setupReviewEnabled(env=process.env) {
 return env.MCO_ENABLE_STAFF_READ==='true' &&
  env.MCO_ENABLE_POS_REVIEW==='true' && env.MCO_ENABLE_POS_SETUP_REVIEW==='true';
}
export default async function handler(req,res) {
 if(req.method!=='GET'){res.setHeader('Allow','GET');return respond(res,405,{error:'Method not allowed'});}
 const cfg=config();
 if(!cfg||!challengeConfig()||!setupReviewEnabled())return respond(res,503,{error:'Catalog setup review unavailable'});
 const token=(req.headers?.authorization||'').match(/^Bearer (\S+)$/i)?.[1];
 try{
  const staff=await staffIdentity(cfg,token);
  if(staff?.role!=='owner')return respond(res,401,{error:'Unauthorized'});
  return respond(res,200,SOURCE_CATALOG);
 }catch{return respond(res,503,{error:'Catalog setup review unavailable'});}
}
