export function challengeConfig(env = process.env) {
  const { TURNSTILE_SITE_KEY: sitekey, TURNSTILE_SECRET_KEY: secret, MCO_STAFF_HOST: hostname } = env;
  if (!sitekey || !secret || !hostname || !/^[a-z0-9.-]+$/.test(hostname)) return null;
  return { sitekey, secret, hostname };
}

export async function verifyLogin(cfg, token) {
  if (typeof token !== 'string' || !token.trim() || token.length > 2048) return false;
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: cfg.secret, response: token }),
    signal: AbortSignal.timeout(7000),
    redirect: 'error',
  });
  if (!res.ok) return false;
  const data = await res.json();
  return data.success === true && data.hostname === cfg.hostname && data.action === 'staff_login';
}
