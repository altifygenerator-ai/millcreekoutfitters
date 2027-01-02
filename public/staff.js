import {setBookingValueSession,resetBookingValue} from './booking-value-review.js';
import {setRentalSession,resetRentalReview} from './rental-activity-review.js';
import {setLedgerSession,resetLedgerReview} from './ledger-review.js';
import {setWaitlistSession,resetWaitlistReview} from './waitlist-review.js';
import {setPosSession,resetPosReview} from './staff-pos.js';
import { setContentSession, resetContentDrafts } from './content-draft.js';
import { setCalendarSession, resetOperationsCalendar } from './operations-calendar.js';
import { setMigrationSession, resetMigrationReview } from './migration-review.js';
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
  clearSchedule();
  resetMigrationReview();
  resetOperationsCalendar();
  resetContentDrafts();
  resetPosReview();
  resetWaitlistReview();
  resetLedgerReview();
  resetRentalReview();
  resetBookingValue();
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
    showSchedule(info.schedule);
    setMigrationSession(accessToken);
    setCalendarSession(accessToken);
    setContentSession(accessToken);
    setPosSession(accessToken);
    setWaitlistSession(accessToken);
    setLedgerSession(accessToken);
    setRentalSession(accessToken);
    setBookingValueSession(accessToken);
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
const day = document.querySelector('#day'),
  type = document.querySelector('#type'),
  search = document.querySelector('#find'),
  events = document.querySelector('#events'),
  message = document.querySelector('#message'),
  updated = document.querySelector('#updated');
const clock = (value) =>
  new Date(value).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Chicago',
  });
let data = null;
function clearSchedule() {
  data = null;
  events.replaceChildren();
  day.replaceChildren();
  type.selectedIndex = 0;
  search.value = '';
  message.textContent = '';
  updated.textContent = '';
  document.querySelector('#totals-panel').open = false;
}
function showSchedule(schedule) {
  clearSchedule();
  data = schedule;
  for (const control of [day, type, search]) control.disabled = !data;
  if (!data) {
    message.textContent = 'Schedule unavailable. Sign in again to retry.';
    return;
  }
  updated.textContent = 'Snapshot at ' + clock(data.asOf) + ' CT · Read only';
  data.days.forEach((d, i) =>
    day.add(
      new Option(
        (i === 0 ? 'Today · ' : '') +
          new Date(d + 'T18:00:00Z').toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            weekday: 'short',
            timeZone: 'America/Chicago',
          }),
        i,
      ),
    ),
  );
  draw();
}
function draw() {
  if (!data) return;
  events.replaceChildren();
  const rows = data.events.filter(
    (e) =>
      e.day === Number(day.value) &&
      (!type.selectedIndex || type.value === e.category) &&
      e.name.toLowerCase().includes(search.value.trim().toLowerCase()),
  );
  for (const e of rows) {
    const row = events.insertRow();
    for (const value of [clock(e.time), e.action, e.name, e.status])
      row.insertCell().textContent = value;
    if (e.status === 'Verify clearance') row.className = 'review';
  }
  message.textContent = rows.length
    ? rows.length + ' scheduled ' + (rows.length === 1 ? 'event' : 'events')
    : 'No matching events in this snapshot.';
}
for (const control of [day, type, search]) control.oninput = draw;
