import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSchedule } from '../lib/schedule.js';
test('Local days span fall clock change and disclose only operational fields', () => {
  const row = {
    starts_at: '2027-11-07T04:30Z',
    ends_at: '2027-11-07T09:30Z',
    mc_resources: { kind: 'atv', name: 'UTV 1' },
    customer: 'private',
  };
  const schedule = makeSchedule([row], new Date('2027-11-07T03:00Z'));
  assert.deepEqual(schedule.days, ['2027-11-06', '2027-11-07', '2027-11-08']);
  assert.deepEqual(
    schedule.events.map((e) => [e.day, e.action]),
    [
      [0, 'Pickup'],
      [1, 'Return'],
    ],
  );
  assert.ok(!JSON.stringify(schedule).includes('private'));
  assert.deepEqual(makeSchedule([], new Date()).events, []);
});
