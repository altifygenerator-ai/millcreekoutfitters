import { config, serviceHeaders, respond } from '../lib/supabase.js';
import {
  localTimestamp,
  policyHour,
  buildMapAvailability,
  validFutureRange,
} from '../lib/availability.js';
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return respond(res, 405, { error: 'Method not allowed' });
  }
  const cfg = config('MCO_ENABLE_PUBLIC_AVAILABILITY');
  if (!cfg || process.env.MCO_INVENTORY_RECONCILED !== 'true')
    return respond(res, 503, { error: 'Availability not enabled' });
  const { start, end } = req.query || {};
  if (!validFutureRange(start, end)) return respond(res, 400, { error: 'Invalid date range' });
  try {
    const options = [
      ['campsite', 'MCO_RV_CHECKIN_HOUR', 'MCO_RV_CHECKOUT_HOUR'],
      ['cabin', 'MCO_CABIN_CHECKIN_HOUR', 'MCO_CABIN_CHECKOUT_HOUR'],
    ];
    const lists = await Promise.all(
      options.map(async ([kind, checkin, checkout]) => {
        const r = await fetch(cfg.url + '/rest/v1/rpc/mc_availability', {
          method: 'POST',
          headers: { ...serviceHeaders(cfg), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            p_start: localTimestamp(start, policyHour(checkin)),
            p_end: localTimestamp(end, policyHour(checkout)),
            p_kind: kind,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!r.ok) throw new Error('Availability request failed');
        const rows = await r.json();
        if (!Array.isArray(rows)) throw new Error('Invalid response');
        return rows;
      }),
    );
    return respond(res, 200, { start, end, units: buildMapAvailability(lists.flat()) });
  } catch {
    return respond(res, 503, { error: 'Availability could not be verified' });
  }
}
