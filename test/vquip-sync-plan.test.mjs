import test from 'node:test';
import assert from 'node:assert/strict';
import { planVquipReservation as plan } from '../lib/vquip-sync-plan.mjs';
const base = () => ({
  booking: { id: 'b1', source: 'website', state: 'confirmed' },
  allocation: { id: 'a1', booking_id: 'b1', resource_id: 'r1', purpose: 'reservation', active: true,
    starts_at: '2027-01-10T15:00:00Z', ends_at: '2027-01-10T17:00:00Z', price_cents: 10000 },
  resource: { id: 'r1', kind: 'atv', active: true },
  mapping: { resourceId: 'r1', productId: 'synthetic-p1', verified: true },
  lookup: { complete: true, matches: [] }, ownershipVerified: true
});
const link = () => ({ reservationId:'synthetic-res-1', allocationId:'a1', ownershipVerified:true, state:'open',
  productId:'synthetic-p1', start:'2027-01-10T15:00:00Z', end:'2027-01-10T17:00:00Z', priceCents:10000 });
test('confirmed native booking is eligible for create review, not submission', () => {
  const result = plan(base()); assert.equal(result.action, 'create_review'); assert.equal(result.desired.allocationId, 'a1');
});
test('matching existing record does not create a duplicate', () => {
  const b=base(); b.lookup.matches=[link()]; assert.equal(plan(b).reason,'already_matches');
});
test('amend existing verified reservation rather than creating another', () => {
  const b=base(); b.lookup.matches=[{...link(), end:'2027-01-10T18:00:00Z'}]; assert.equal(plan(b).action,'amend_review');
});
test('cancellation only reviews an exact existing match', () => {
  const b=base(); b.booking.state='cancelled'; b.allocation.active=false; b.lookup.matches=[link()];
  assert.equal(plan(b).action,'cancel_review'); b.lookup.matches=[]; assert.equal(plan(b).reason,'already_absent_or_cancelled');
});
test('do not submit Peek bookings, holds, nonvehicle or unverified booking ownership', () => {
  let b=base(); b.booking.source='peek'; assert.equal(plan(b).reason,'external_booking_owner');
  b=base(); b.booking.state='held'; assert.equal(plan(b).action,'none');
  b=base(); b.resource.kind='cabin'; assert.equal(plan(b).action,'none');
  b=base(); b.ownershipVerified=false; assert.equal(plan(b).reason,'booking_ownership_unverified');
});
test('unknown or duplicate lookup and mismatched ownership fail closed', () => {
  let b=base(); b.lookup.complete=false; assert.equal(plan(b).reason,'provider_lookup_unverified');
  b=base(); b.lookup.matches=[link(),link()]; assert.equal(plan(b).reason,'duplicate_provider_matches');
  b=base(); b.lookup.matches=[{...link(), allocationId:'wrong'}]; assert.equal(plan(b).reason,'provider_identity_unverified');
});
test('unknown mappings, incompatible states and actual rentals fail closed', () => {
  let b=base(); b.mapping.verified=false; assert.equal(plan(b).reason,'inventory_mapping_unverified');
  b=base(); b.lookup.matches=[{...link(),state:'cancelled'}]; assert.equal(plan(b).reason,'remote_cancelled_local_confirmed');
  b=base(); b.allocation.arrived_at='2027-01-10T15:01:00Z'; assert.equal(plan(b).reason,'rental_already_started_or_completed');
  b=base(); b.lookup.matches=[{...link(),state:'launched'}]; assert.equal(plan(b).reason,'provider_lifecycle_requires_review');
});
test('invalid terms and cross-booking records fail closed', () => {
  let b=base(); b.allocation.ends_at=b.allocation.starts_at; assert.equal(plan(b).reason,'invalid_allocation_terms');
  b=base(); b.allocation.booking_id='wrong'; assert.equal(plan(b).reason,'inconsistent_local_snapshot');
});
