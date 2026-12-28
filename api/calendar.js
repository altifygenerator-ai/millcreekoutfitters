import { calendarRange, operationsCalendar } from '../lib/operations-calendar.js';
import { config, staffIdentity, respond } from '../lib/supabase.js';
import { arrivalEnabled } from './lodging-arrival.js';
import { completionEnabled } from './lodging-completion.js';
export default async function handler(req,res){
  if(req.method!=='GET'){res.setHeader('Allow','GET');return respond(res,405,{error:'Method not allowed'});}
  const cfg=config();
  if(!cfg)return respond(res,503,{error:'Staff access disabled'});
  const token=(req.headers.authorization||'').match(/^Bearer (\S+)$/i)?.[1];
  try{
    if(!await staffIdentity(cfg,token))return respond(res,401,{error:'Unauthorized'});
    let range;
    try{const q=req.query||{};range=calendarRange(q.start,q.days===undefined?7:q.days==='7'?7:q.days==='14'?14:0);}
    catch{return respond(res,400,{error:'Invalid calendar dates'});}
    return respond(res,200,{...await operationsCalendar(cfg,range),arrivalEnabled:arrivalEnabled(),completionEnabled:completionEnabled()});
  }catch{return respond(res,503,{error:'Calendar unavailable'});}
}
