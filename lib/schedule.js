import { serviceHeaders } from './supabase.js';
const zone = 'America/Chicago';
const date = new Intl.DateTimeFormat('sv-SE', { timeZone: zone });
export function makeSchedule(rows, now = new Date()) {
  const today = date.format(now);
  const days = [0, 1, 2].map((n) =>
    date.format(new Date(Date.parse(today + 'T18:00:00Z') + n * 86400000)),
  );
  const events = [];
  for (const row of rows) {
    const { name, kind } = row.mc_resources;
    const vehicle = kind === 'atv',
      tour = kind === 'activity';
    for (const start of [true, false]) {
      const time = new Date(start ? row.starts_at : row.ends_at);
      const day = days.indexOf(date.format(time));
      if (day < 0) continue;
      const action = vehicle
        ? start
          ? 'Pickup'
          : 'Return'
        : tour
          ? start
            ? 'Tour starts'
            : 'Tour ends'
          : start
            ? 'Arrival'
            : 'Departure';
      const status = start
        ? row.arrived_at
          ? 'Checked in'
          : vehicle
            ? 'Verify clearance'
            : 'Expected'
        : vehicle
          ? row.returned_at
            ? 'Returned'
            : 'Return due'
          : 'Scheduled';
      events.push({
        day,
        time: time.toISOString(),
        name,
        action,
        status,
        category: vehicle || tour ? 'Rides' : 'Lodging',
      });
    }
  }
  return { days, events: events.sort((a, b) => a.time.localeCompare(b.time)), asOf: now.toISOString() };
}
export async function schedule(cfg) {
  const now = new Date();
  const q = new URLSearchParams({
    select:
      'starts_at,ends_at,arrived_at,returned_at,mc_resources!inner(name,kind),mc_bookings!inner(state)',
    active: 'eq.true',
    'mc_bookings.state': 'eq.confirmed',
    starts_at: 'lt.' + new Date(+now + 4 * 86400000).toISOString(),
    ends_at: 'gte.' + new Date(+now - 2 * 86400000).toISOString(),
  });
  const r = await fetch(cfg.url + '/rest/v1/mc_allocations?' + q, {
    headers: { ...serviceHeaders(cfg), Prefer: 'count=exact' },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error('schedule unavailable');
  const rows = await r.json();
  if (!Array.isArray(rows) || String(rows.length) !== r.headers.get('content-range')?.split('/').pop())
    throw new Error('incomplete schedule');
  return makeSchedule(rows, now);
}
