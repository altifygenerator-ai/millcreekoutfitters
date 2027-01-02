import {config,staffIdentity,respond} from '../lib/supabase.js';
import {bookingValueRange,bookingValueReview} from '../lib/booking-value-review.js';
export default async function handler(req,res){
 if(req.method!=='GET'){res.setHeader('Allow','GET');return respond(res,405,{error:'Read-only review'});}
 const cfg=config();if(!cfg||process.env.MCO_ENABLE_BOOKING_VALUE_REVIEW!=='true')return respond(res,503,{error:'Booking value review disabled'});
 const token=(req.headers?.authorization||'').match(/^Bearer (\S+)$/i)?.[1];
 try{
  const staff=await staffIdentity(cfg,token);if(!staff)return respond(res,401,{error:'Unauthorized'});
  let range;try{const q=req.query||{};if(Object.keys(q).sort().join(',')!=='end,start')throw Error();range=bookingValueRange(q.start,q.end);}catch{return respond(res,400,{error:'Select up to 31 dates through today'});}
  return respond(res,200,await bookingValueReview(cfg,staff,range));
 }catch{return respond(res,503,{error:'Booking value review unavailable'});}
}
