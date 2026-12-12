export function config(gate = 'MCO_ENABLE_STAFF_READ') {
  if (process.env[gate] !== 'true') return null;
  const {
    SUPABASE_URL: url,
    SUPABASE_PUBLISHABLE_KEY: anon,
    SUPABASE_SERVICE_ROLE_KEY: service,
  } = process.env;
  if (!url || !anon || !service) return null;
  try {
    if (new URL(url).protocol !== 'https:') return null;
  } catch {
    return null;
  }
  return { url: url.replace(/\/$/, ''), anon, service };
}
export async function staffIdentity(cfg, token) {
  if (typeof token !== 'string' || !token || token.length > 8192) return null;
  const auth = await fetch(cfg.url + '/auth/v1/user', {
    headers: { apikey: cfg.anon, Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(8000),
  });
  if (!auth.ok) return null;
  const { id } = await auth.json();
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) return null;
  const q = new URLSearchParams({ select: 'role', user_id: 'eq.' + id, active: 'eq.true', limit: '1' });
  const r = await fetch(cfg.url + '/rest/v1/mc_staff?' + q, {
    headers: serviceHeaders(cfg),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error('staff lookup failed');
  const [staff] = await r.json();
  return staff && ['owner', 'manager'].includes(staff.role) ? { id, role: staff.role } : null;
}
export function serviceHeaders(cfg) {
  return { apikey: cfg.service, Authorization: 'Bearer ' + cfg.service };
}
export async function countRows(cfg, table, filter = {}) {
  const allowed = [
    'mc_resources',
    'mc_bookings',
    'mc_customers',
    'mc_sales',
    'mc_waitlist',
    'mc_import_records',
  ];
  if (!allowed.includes(table)) throw new Error('invalid table');
  const r = await fetch(
    cfg.url + '/rest/v1/' + table + '?' + new URLSearchParams({ select: 'id', ...filter }),
    {
      method: 'HEAD',
      headers: { ...serviceHeaders(cfg), Prefer: 'count=exact' },
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!r.ok) throw new Error('count failed');
  const raw = r.headers.get('content-range')?.split('/').at(-1);
  if (!raw || !/^\d+$/.test(raw)) throw new Error('count unavailable');
  return Number(raw);
}
export function respond(res, code, body) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(code).json(body);
}
