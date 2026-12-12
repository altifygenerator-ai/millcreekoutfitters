import test from 'node:test';
import assert from 'node:assert/strict';
import { units } from '../public/catalog.js';
import {
  localTimestamp,
  buildMapAvailability,
  validFutureRange,
  policyHour,
} from '../lib/availability.js';
import handler from '../api/availability.js';
const rows = units.map((u) => ({
  kind: u.kind === 'rv' ? 'campsite' : 'cabin',
  map_data: { unit_key: u.key },
  available: u.key !== 'rv-1',
}));
test('all named resources required and exact types checked', () => {
  const result = buildMapAvailability(rows);
  assert.equal(Object.keys(result).length, 20);
  assert.equal(result['rv-1'], false);
  assert.equal(result['cabin-a'], true);
  assert.throws(() => buildMapAvailability(rows.slice(1)));
  assert.throws(() => buildMapAvailability([...rows, rows[0]]));
  assert.throws(() => buildMapAvailability([{ ...rows[0], kind: 'cabin' }, ...rows.slice(1)]));
});
test('local times use Arkansas standard and daylight time', () => {
  assert.equal(localTimestamp('2027-01-15', 15), '2027-01-15T21:00:00.000Z');
  assert.equal(localTimestamp('2027-07-15', 15), '2027-07-15T20:00:00.000Z');
  assert.throws(() => localTimestamp('2027-03-14', 2));
  assert.throws(() => policyHour('H', {}));
  assert.equal(policyHour('H', { H: '15' }), 15);
});
test('past days rejected according to Arkansas time', () => {
  const now = new Date('2027-01-02T03:00:00Z');
  assert.equal(validFutureRange('2027-01-01', '2027-01-02', now), true);
  assert.equal(validFutureRange('2026-12-31', '2027-01-02', now), false);
});
test('public availability disabled before reconciliation', async () => {
  delete process.env.MCO_ENABLE_PUBLIC_AVAILABILITY;
  const res = {
    setHeader() {},
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  await handler({ method: 'GET', query: {} }, res);
  assert.equal(res.code, 503);
});
test('all supported hours survive both Arkansas clock changes', () => {
  for (const [date, offset] of [
    ['2027-03-14', '-05:00'],
    ['2027-11-07', '-06:00'],
  ]) {
    for (let h = 4; h <= 23; h++)
      assert.equal(
        localTimestamp(date, h),
        new Date(date + 'T' + String(h).padStart(2, '0') + ':00:00' + offset).toISOString(),
      );
  }
});
