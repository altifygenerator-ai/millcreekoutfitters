import { units, tours, validateDates } from './catalog.js';
const detail = document.querySelector('#unit-detail'),
  status = document.querySelector('#date-status'),
  form = document.querySelector('#dates');
const picker = document.querySelector('#picker'),
  link = document.querySelector('#unit-link');
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' }).format(new Date());
form.elements.start.min = today();
function choose(key, persist = true) {
  chosen = units.find((u) => u.key === key) || null;
  if (persist) {
    const url = new URL(location.href);
    if (chosen) url.searchParams.set('unit', key);
    else url.searchParams.delete('unit');
    url.hash = 'stay';
    history.replaceState(null, '', url);
  }
  render();
}
picker.onchange = () => choose(picker.value);
const buttons = new Map();
let chosen = null,
  availability = null,
  revision = 0;
function unitStatus(key) {
  return availability && typeof availability[key] === 'boolean'
    ? availability[key]
      ? 'Available for selected dates'
      : 'Unavailable for selected dates'
    : 'Availability unknown';
}
function render() {
  for (const unit of units) {
    const b = buttons.get(unit.key);
    b.dataset.status = availability ? (availability[unit.key] ? 'available' : 'unavailable') : 'unknown';
    b.title = unit.type + ' · ' + unit.detail + ' · ' + unitStatus(unit.key);
    b.setAttribute('aria-label', unit.label + ' · ' + unitStatus(unit.key));
    b.setAttribute('aria-pressed', String(chosen?.key === unit.key));
  }
  const count = units.filter((u) => availability?.[u.key]).length;
  document.querySelector('#summary').textContent = availability
    ? count + ' of ' + units.length + ' available'
    : 'Availability unknown';
  picker.replaceChildren(new Option('Choose a spot', ''));
  for (const unit of [...units].sort(
    (a, b) => Number(availability?.[b.key] || 0) - Number(availability?.[a.key] || 0),
  )) {
    picker.add(new Option(unit.label + ' · ' + unit.type + ' · ' + unitStatus(unit.key), unit.key));
  }
  picker.value = chosen?.key || '';
  link.hidden = !chosen;
  if (chosen) {
    link.href = '/?unit=' + chosen.key + '#stay';
    link.textContent = 'Link to ' + chosen.label;
  } else detail.textContent = 'Select a site or cabin for details.';
  if (chosen)
    detail.textContent =
      chosen.label + ' — ' + chosen.type + ' · ' + chosen.detail + ' · ' + unitStatus(chosen.key);
}
function addUnit(parent, unit) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className =
    'unit ' + (unit.kind === 'cabin' ? 'cabin' : unit.type === 'Full hookup' ? 'full' : 'water');
  button.textContent = unit.label;
  button.onclick = () => choose(unit.key);
  parent.append(button);
  buttons.set(unit.key, button);
}
const top = document.querySelector('#map-top'),
  bottom = document.querySelector('#map-bottom');
[12, 13, 14].forEach((n) =>
  addUnit(
    top,
    units.find((u) => u.key === 'rv-' + n),
  ),
);
[...'FEDCBA'].forEach((l) =>
  addUnit(
    top,
    units.find((u) => u.key === 'cabin-' + l.toLowerCase()),
  ),
);
for (let n = 11; n >= 1; n--)
  addUnit(
    bottom,
    units.find((u) => u.key === 'rv-' + n),
  );
const menu = document.querySelector('#menu'),
  nav = document.querySelector('#nav');
function toggle(open) {
  menu.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('open', open);
}
menu.onclick = () => toggle(!nav.classList.contains('open'));
nav.onclick = () => toggle(false);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.classList.contains('open')) {
    toggle(false);
    menu.focus();
  }
});
const routes = [
  [
    'creek',
    'activity/blue-loop-scenic-tour',
    'Take a shorter loop past waterfalls and overlooks. A good first ride for families.',
  ],
  ['frog', 'activity/frog-bayou-falls-tour', 'Follow the forest trails to Frog Bayou Falls.'],
  [
    'mountain',
    'activity/60-foot-mountain-fork-creek-falls-tour',
    'Allow five hours for both 60 Foot Falls and Mountain Fork Creek Falls.',
  ],
  [
    'oark',
    'activity/oark-loop-full-day-tour',
    'Take the backroads to the historic Oark General Store for a lunch stop.',
  ],
  [
    'overlook',
    'bigfoot-tracks-and-ozark-heritage-tour',
    'Set aside a full day for the long route through the Ozarks and its historic stops.',
  ],
];
const list = document.querySelector('#tour-list');
tours.forEach((tour, i) => {
  const b = document.createElement('button'),
    duration = document.createElement('span');
  b.textContent = tour.name;
  duration.textContent = tour.duration;
  b.append(duration);
  b.onclick = () => {
    for (const item of list.children) item.setAttribute('aria-pressed', String(item === b));
    const [photo, path, summary] = routes[i];
    document.querySelector('#ride-photo').src = '/media/' + photo + '.webp';
    document.querySelector('#description').textContent = summary;
    const link = document.querySelector('#route');
    link.href = 'https://www.millcreekoutfitters.com/' + path;
    link.textContent = tour.name + ' details ↗';
  };
  list.append(b);
});
document.querySelector('figcaption').setAttribute('aria-live', 'polite');
list.firstChild.click();
form.addEventListener('input', () => {
  revision++;
  availability = null;
  render();
  status.textContent = 'Select dates and check availability.';
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const rev = ++revision;
  availability = null;
  render();
  const data = new FormData(form),
    start = data.get('start'),
    end = data.get('end');
  if (start < today()) {
    status.textContent = 'Choose today or a later arrival.';
    return;
  }
  if (!validateDates(start, end)) {
    status.textContent = 'Select a valid arrival and departure within 366 days.';
    return;
  }
  status.textContent = 'Checking availability…';
  try {
    const response = await fetch('/api/availability?' + new URLSearchParams({ start, end }), {
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error('unavailable');
    const result = await response.json();
    if (
      result.start !== start ||
      result.end !== end ||
      !units.every((u) => typeof result.units?.[u.key] === 'boolean')
    )
      throw new Error('incomplete');
    if (rev !== revision) return;
    availability = result.units;
    status.textContent = 'Showing ' + start + ' to ' + end + '. No reservation is confirmed.';
    render();
  } catch {
    if (rev !== revision) return;
    availability = null;
    render();
    status.textContent =
      'We couldn’t check these dates. Use the Peek link above for current availability.';
  }
});
choose(new URLSearchParams(location.search).get('unit'), false);
