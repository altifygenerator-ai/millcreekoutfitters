import test from 'node:test';
import assert from 'node:assert/strict';
import { units, tours, validateDates } from '../public/catalog.js';
test('unique actual map identifiers and quantities', () => {
  assert.equal(units.length, 20);
  assert.equal(new Set(units.map((x) => x.key)).size, 20);
  assert.equal(units.filter((x) => x.type === 'Full hookup').length, 9);
  assert.equal(units.filter((x) => x.type === 'Water & electric').length, 5);
  assert.equal(units.filter((x) => x.kind === 'cabin').length, 6);
  assert.equal(tours.length, 5);
});
test('date validation rejects impossible and reversed dates', () => {
  for (const [a, b] of [
    ['2027-02-30', '2027-03-05'],
    ['2027-05-05', '2027-05-05'],
    ['2027-05-06', '2027-05-05'],
    ['2027-01-01', '2029-01-01'],
    ['bad', '2027-01-01'],
  ])
    assert.equal(validateDates(a, b), false);
  assert.equal(validateDates('2027-05-01', '2027-05-02'), true);
  assert.equal(validateDates('2028-02-29', '2028-03-01'), true);
});
