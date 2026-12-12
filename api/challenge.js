import { config, respond } from '../lib/supabase.js';
import { challengeConfig } from '../lib/challenge.js';
export default function handler(req, res) {
  if (req.method !== 'GET') return respond(res, 405, { error: 'Method not allowed' });
  const cfg = challengeConfig();
  if (!config() || !cfg) return respond(res, 503, { error: 'Staff access disabled' });
  return respond(res, 200, { sitekey: cfg.sitekey });
}
