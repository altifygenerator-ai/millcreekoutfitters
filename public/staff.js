const login = document.querySelector('#login'),
  status = document.querySelector('#status'),
  overview = document.querySelector('#overview'),
  logout = document.querySelector('#logout'),
  counts = document.querySelector('#counts'),
  button = login.querySelector('button');
let token = '',
  widget,
  busy = false;
function clear() {
  token = '';
  button.disabled = true;
}
function reset() {
  clear();
  login.reset();
  overview.hidden = true;
  logout.hidden = true;
  login.hidden = false;
  counts.replaceChildren();
  if (widget !== undefined) window.turnstile.reset(widget);
}
logout.onclick = () => {
  reset();
  status.textContent = 'Signed out of this preview.';
};
window.addEventListener('pageshow', (event) => {
  if (event.persisted) reset();
});
async function setup() {
  try {
    const res = await fetch('/api/challenge', { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error();
    const { sitekey } = await res.json();
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onerror = () => {
      status.textContent = 'Verification unavailable. Reload to try again.';
    };
    script.onload = () => {
      widget = window.turnstile.render('#challenge', {
        sitekey,
        action: 'staff_login',
        size: 'flexible',
        callback: (value) => {
          token = value;
          button.disabled = busy;
        },
        'expired-callback': clear,
        'error-callback': () => {
          clear();
          status.textContent = 'Verification failed. Reload to try again.';
        },
      });
    };
    document.head.append(script);
  } catch {
    status.textContent = 'Staff sign-in is unavailable in this preview.';
  }
}
login.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!token || busy) return;
  const data = new FormData(login);
  busy = true;
  button.disabled = true;
  status.textContent = 'Signing in…';
  try {
    const res = await fetch('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: data.get('email'),
        password: data.get('password'),
        challenge: token,
      }),
      signal: AbortSignal.timeout(35000),
    });
    login.reset();
    clear();
    if (!res.ok) throw new Error();
    const { accessToken } = await res.json();
    const result = await fetch('/api/staff', {
      headers: { Authorization: 'Bearer ' + accessToken },
      signal: AbortSignal.timeout(26000),
    });
    if (!result.ok) throw new Error();
    const info = await result.json();
    for (const [label, count] of Object.entries(info.counts)) {
      const article = document.createElement('article'),
        h = document.createElement('h3'),
        p = document.createElement('p');
      h.textContent = String(count);
      p.textContent = label;
      article.append(h, p);
      counts.append(article);
    }
    overview.hidden = false;
    login.hidden = true;
    logout.hidden = false;
    status.textContent = 'Signed in · ' + info.role;
  } catch {
    reset();
    status.textContent = 'Sign-in failed. Check your details and try again.';
  } finally {
    busy = false;
    button.disabled = !token;
  }
});
setup();
