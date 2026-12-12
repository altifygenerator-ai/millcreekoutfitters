import test from 'node:test';
import assert from 'node:assert/strict';
import staff from '../api/staff.js';
import session from '../api/session.js';
function response() {
  return {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(n) {
      this.code = n;
      return this;
    },
    json(v) {
      this.body = v;
      return this;
    },
  };
}
test('disabled by default; no calls to Supabase', async () => {
  delete process.env.MCO_ENABLE_STAFF_READ;
  for (const [handler, method] of [
    [staff, 'GET'],
    [session, 'POST'],
  ]) {
    const res = response();
    await handler({ method, headers: {} }, res);
    assert.equal(res.code, 503);
    assert.equal(res.headers['Cache-Control'], 'no-store');
  }
});
test('wrong methods are rejected', async () => {
  const res = response();
  await staff({ method: 'POST' }, res);
  assert.equal(res.code, 405);
  assert.equal(res.headers.Allow, 'GET');
});
test('staff verification fails closed before sending credentials', async (t) => {
  const { verifyLogin } = await import('../lib/challenge.js');
  const gate = { secret: 'synthetic', hostname: 'staff.example.invalid' };
  const valid = { hostname: gate.hostname, success: true, action: 'staff_login' };
  for (const data of [
    { ...valid, hostname: 'invalid' },
    { ...valid, action: 'other' },
    { ...valid, success: false },
    valid,
  ]) {
    const mock = t.mock.method(globalThis, 'fetch', async () => Response.json(data));
    assert.equal(await verifyLogin(gate, ''), false);
    assert.equal(await verifyLogin(gate, 'sample'), data === valid);
    assert.equal(mock.mock.callCount(), 1);
    mock.mock.restore();
  }
});
test('staff sign-in refuses foreign origins and rejected challenges before password auth', async (t) => {
  const old = process.env;
  process.env = {
    ...old,
    MCO_ENABLE_STAFF_READ: 'true',
    SUPABASE_URL: 'https://db.example.invalid',
    SUPABASE_PUBLISHABLE_KEY: 'example',
    SUPABASE_SERVICE_ROLE_KEY: 'example',
    MCO_STAFF_HOST: 'staff.example.invalid',
    TURNSTILE_SITE_KEY: 'test',
    TURNSTILE_SECRET_KEY: 'test',
  };
  try {
    const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ success: false }));
    for (const origin of ['https://wrong.example.invalid', 'https://staff.example.invalid']) {
      const res = response();
      await session(
        {
          method: 'POST',
          headers: { origin, 'content-type': 'application/json' },
          body: { email: 'user@example.invalid', password: 'synthetic', challenge: 'test' },
        },
        res,
      );
      assert.equal(res.code, 403);
    }
    assert.equal(mock.mock.callCount(), 1);
    assert.equal(
      mock.mock.calls[0].arguments[0],
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    );
  } finally {
    process.env = old;
  }
});
