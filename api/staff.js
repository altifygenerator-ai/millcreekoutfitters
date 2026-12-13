import { schedule } from '../lib/schedule.js';
import { config, staffIdentity, countRows, respond } from '../lib/supabase.js';
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return respond(res, 405, { error: 'Method not allowed' });
  }
  const cfg = config();
  if (!cfg) return respond(res, 503, { error: 'Staff access disabled' });
  const token = (req.headers.authorization || '').match(/^Bearer (\S+)$/i)?.[1];
  try {
    const staff = await staffIdentity(cfg, token);
    if (!staff) return respond(res, 401, { error: 'Unauthorized' });
    const tables = {
      'Active resources': ['mc_resources', { active: 'eq.true' }],
      'Confirmed reservations': ['mc_bookings', { state: 'eq.confirmed' }],
      'Active holds': [
        'mc_bookings',
        { state: 'eq.held', hold_until: 'gt.' + new Date().toISOString() },
      ],
      Customers: ['mc_customers'],
      'Paid counter sales': ['mc_sales', { state: 'eq.paid' }],
      'Waiting parties': ['mc_waitlist', { state: 'eq.waiting' }],
      'Staged imports': ['mc_import_records', { state: 'eq.staged' }],
      'Imports needing review': ['mc_import_records', { state: 'in.(review,rejected)' }],
    };
    const entries = await Promise.all(
      Object.entries(tables).map(async ([name, table]) => [name, await countRows(cfg, ...table)]),
    );
    return respond(res, 200, {
      role: staff.role,
      schedule: await schedule(cfg).catch(() => null),
      counts: Object.fromEntries(entries),
    });
  } catch {
    return respond(res, 503, { error: 'Overview unavailable' });
  }
}
