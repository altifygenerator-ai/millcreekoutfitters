import { challengeConfig, verifyLogin } from '../lib/challenge.js';
import { config, staffIdentity, respond } from '../lib/supabase.js';
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return respond(res, 405, { error: 'Method not allowed' });
  }
  const cfg = config();
  const gate = challengeConfig();
  if (!cfg || !gate) return respond(res, 503, { error: 'Staff access disabled' });
  if (
    req.headers?.origin !== 'https://' + gate.hostname ||
    req.headers?.['content-type']?.split(';')[0] !== 'application/json'
  )
    return respond(res, 403, { error: 'Sign-in unavailable' });
  const { email, password, challenge } = req.body || {};
  if (
    typeof email !== 'string' ||
    email.length > 254 ||
    typeof password !== 'string' ||
    !password ||
    password.length > 1024
  )
    return respond(res, 400, { error: 'Invalid input' });
  try {
    if (!(await verifyLogin(gate, challenge)))
      return respond(res, 403, { error: 'Verification required' });
    const r = await fetch(cfg.url + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: cfg.anon, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return respond(res, 401, { error: 'Unauthorized' });
    const { access_token: token } = await r.json();
    if (!(await staffIdentity(cfg, token))) return respond(res, 401, { error: 'Unauthorized' });
    return respond(res, 200, { accessToken: token });
  } catch {
    return respond(res, 503, { error: 'Staff access unavailable' });
  }
}
