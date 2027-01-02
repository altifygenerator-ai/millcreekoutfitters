import {config,staffIdentity,respond} from '../lib/supabase.js';
import {ledgerRange,ledgerReview,ledgerComparison} from '../lib/ledger-review.js';
export default async function handler(req,res){
 if(req.method!=='GET'){res.setHeader('Allow','GET');return respond(res,405,{error:'Read-only review'});}
 const cfg=config();if(!cfg||process.env.MCO_ENABLE_LEDGER_REVIEW!=='true')return respond(res,503,{error:'Ledger review disabled'});
 const token=(req.headers?.authorization||'').match(/^Bearer (\S+)$/i)?.[1];
 try{
  const staff=await staffIdentity(cfg,token);if(!staff)return respond(res,401,{error:'Unauthorized'});
  const query=req.query||{};
  if(Object.keys(query).join(',')==='period'){
   if(!['week','month'].includes(query.period))return respond(res,400,{error:'Choose week or month'});
   return respond(res,200,await ledgerComparison(cfg,staff,query.period));
  }
  let range;try{const q=query;if(Object.keys(q).sort().join(',')!=='end,start')throw Error();range=ledgerRange(q.start,q.end);}catch{return respond(res,400,{error:'Select up to 31 dates through today'});}
  return respond(res,200,await ledgerReview(cfg,staff,range));
 }catch{return respond(res,503,{error:'Ledger review unavailable'});}
}
