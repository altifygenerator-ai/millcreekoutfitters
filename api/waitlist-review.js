import { config, staffIdentity, respond } from '../lib/supabase.js';
import { waitlistRange,waitlistReview } from '../lib/waitlist-review.js';
export default async function handler(req,res){
 if(req.method!=='GET'){res.setHeader('Allow','GET');return respond(res,405,{error:'Read-only review'});}
 const cfg=config();if(!cfg||process.env.MCO_ENABLE_WAITLIST_REVIEW!=='true')return respond(res,503,{error:'Waitlist review disabled'});
 const token=(req.headers?.authorization||'').match(/^Bearer (\S+)$/i)?.[1];
 try{
  if(!await staffIdentity(cfg,token))return respond(res,401,{error:'Unauthorized'});
  const q=req.query||{};if(Object.keys(q).some(k=>k!=='days')||q.days!==undefined&&!['7','14','30'].includes(q.days))return respond(res,400,{error:'Select a valid period'});
  return respond(res,200,await waitlistReview(cfg,waitlistRange(Number(q.days||7))));
 }catch{return respond(res,503,{error:'Waitlist review unavailable'});}
}
