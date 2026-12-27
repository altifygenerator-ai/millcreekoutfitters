// Internal dry-run decision rules only. NOT a vQuip wire format or client.
// Call only with fresh server-side snapshots and a verified provider lookup.
const NATIVE = new Set(['website', 'phone', 'walk_in']);
const review = reason => ({ action: 'review', reason });
const ignore = reason => ({ action: 'none', reason });
const nonempty = v => typeof v === 'string' && v.trim().length > 0;
const timestamp = v => typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null;

export function planVquipReservation({ booking, allocation, resource, mapping, lookup, ownershipVerified = false } = {}) {
  if (!booking || !allocation || !resource || allocation.booking_id !== booking.id ||
      allocation.resource_id !== resource.id || !nonempty(allocation.id)) return review('inconsistent_local_snapshot');
  if (resource.kind !== 'atv' || allocation.purpose !== 'reservation') return ignore('not_a_vehicle_reservation');
  if (!NATIVE.has(booking.source)) return review('external_booking_owner');
  // A native-looking record may still be a migration or duplicate. Require explicit
  // proof of ownership and reconciliation before any outward operation is planned.
  if (ownershipVerified !== true) return review('booking_ownership_unverified');
  if (['held', 'expired'].includes(booking.state)) return ignore('no_confirmed_reservation');
  if (booking.state === 'completed' || allocation.arrived_at || allocation.returned_at) return review('rental_already_started_or_completed');
  if (!['confirmed', 'cancelled'].includes(booking.state)) return review('unsupported_booking_state');
  if (!lookup || lookup.complete !== true || !Array.isArray(lookup.matches)) return review('provider_lookup_unverified');
  if (lookup.matches.length > 1) return review('duplicate_provider_matches');
  const remote = lookup.matches[0];
  if (remote && (!nonempty(remote.reservationId) || remote.ownershipVerified !== true ||
      remote.allocationId !== allocation.id)) return review('provider_identity_unverified');
  if (remote && !['open', 'cancelled'].includes(remote.state)) return review('provider_lifecycle_requires_review');
  if (booking.state === 'cancelled') {
    if (!remote || remote.state === 'cancelled') return ignore('already_absent_or_cancelled');
    return { action: 'cancel_review', allocationId: allocation.id, reservationId: remote.reservationId };
  }
  if (allocation.active !== true || resource.active !== true) return review('inactive_allocation_or_resource');
  if (!mapping || mapping.verified !== true || mapping.resourceId !== resource.id || !nonempty(mapping.productId)) return review('inventory_mapping_unverified');
  const start = timestamp(allocation.starts_at), end = timestamp(allocation.ends_at);
  if (!start || !end || start >= end || !Number.isSafeInteger(allocation.price_cents) || allocation.price_cents < 0) return review('invalid_allocation_terms');
  // Internal shape; do not send as a vendor payload. The actual external ID
  // scheme, field names, amount semantics and API URLs must be contract-tested.
  const desired = { allocationId: allocation.id, productId: mapping.productId, start, end, priceCents: allocation.price_cents };
  if (!remote) return { action: 'create_review', desired };
  if (remote.state === 'cancelled') return review('remote_cancelled_local_confirmed');
  if (!nonempty(remote.productId) || !timestamp(remote.start) || !timestamp(remote.end) ||
      !Number.isSafeInteger(remote.priceCents)) return review('provider_terms_unverified');
  if (remote.productId !== desired.productId || timestamp(remote.start) !== start ||
      timestamp(remote.end) !== end || remote.priceCents !== desired.priceCents) {
    return { action: 'amend_review', reservationId: remote.reservationId, desired };
  }
  return ignore('already_matches');
}
