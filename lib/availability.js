import { units, validateDates } from '../public/catalog.js';
const zone = 'America/Chicago';
export function localTimestamp(date, hour) {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new Error('Invalid local date/hour');
  // Daylight-saving transitions are confined to early morning; do not accept ambiguous policy hours.
  if (hour < 4) throw new Error('Unsupported policy hour');
  const naive = date + 'T' + String(hour).padStart(2, '0') + ':00:00';
  const offset = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
    .formatToParts(new Date(date + 'T18:00:00Z'))
    .find((x) => x.type === 'timeZoneName')
    .value.replace('GMT', '');
  if (!/^[+-]\d{2}:\d{2}$/.test(offset)) throw new Error('Invalid zone offset');
  const utc = new Date(naive + offset);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(utc);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  if (get('year') + '-' + get('month') + '-' + get('day') !== date || Number(get('hour')) !== hour)
    throw new Error('Local time mismatch');
  return utc.toISOString();
}
export function policyHour(key, env = process.env) {
  const raw = env[key];
  if (typeof raw !== 'string' || !/^\d{1,2}$/.test(raw)) throw new Error('Missing policy hour');
  const hour = Number(raw);
  if (hour < 4 || hour > 23) throw new Error('Unsupported policy hour');
  return hour;
}
export function buildMapAvailability(rows) {
  if (!Array.isArray(rows)) throw new Error('Invalid inventory response');
  const expected = new Map(units.map((x) => [x.key, x.kind === 'rv' ? 'campsite' : 'cabin'])),
    seen = new Map();
  for (const row of rows) {
    const key = row?.map_data?.unit_key;
    if (!expected.has(key)) continue;
    if (seen.has(key) || row.kind !== expected.get(key) || typeof row.available !== 'boolean')
      throw new Error('Invalid mapped inventory');
    seen.set(key, row.available);
  }
  if (seen.size !== expected.size) throw new Error('Incomplete mapped inventory');
  return Object.fromEntries(seen);
}
export function validFutureRange(start, end, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return (
    typeof start === 'string' &&
    typeof end === 'string' &&
    validateDates(start, end) &&
    start >= get('year') + '-' + get('month') + '-' + get('day')
  );
}
