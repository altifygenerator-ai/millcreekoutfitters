import { config, staffIdentity, respond } from '../lib/supabase.js';
import { migrationReview } from '../lib/migration-review.js';
export default async function handler(req,res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow','GET');
    return respond(res,405,{error:'Method not allowed'});
  }
  const cfg = config();
  if (!cfg) return respond(res,503,{error:'Staff access disabled'});
  const token = (req.headers.authorization || '').match(/^Bearer (\S+)$/i)?.[1];
  try {
    if (!await staffIdentity(cfg,token)) return respond(res,401,{error:'Unauthorized'});
    return respond(res,200,await migrationReview(cfg));
  } catch {
    return respond(res,503,{error:'Import review unavailable'});
  }
}
