// Pure review planner for the observed vQuip assignment event schema.
// No side effects: never clear insurance, change reservations, or write to Peek.
const ASSIGNED = 'manifest.manifest-product.product.assigned';
const UNASSIGNED = 'manifest.manifest-product.product.unassigned';
const native = new Set(['website','phone','walk_in']);
const positiveId = v => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const eventKey = v => typeof v === 'string' && v.length > 0 && v.length <= 200 && v.trim() === v;
const review = reason => ({action:'review',reason});
const none = reason => ({action:'none',reason});
export function planVquipInboundReview({event, verifiedLinks, priorEventIds, currentProviderSnapshot} = {}) {
  if (!event || ![ASSIGNED, UNASSIGNED].includes(event.eventType)) return review('event_contract_unverified');
  if (!eventKey(event.eventId) || ![event.reservationId,event.manifestId,event.productId].every(positiveId))
    return review('invalid_event_identity');
  // Deduplicate by provider event ID, not batch digest. Call with a durable read of
  // previously reviewed IDs; the current diagnostic receiver does not yet supply this.
  if (!(priorEventIds instanceof Set)) return review('event_history_unverified');
  if (priorEventIds.has(event.eventId)) return none('already_reviewed');
  if (!Array.isArray(verifiedLinks)) return review('link_snapshot_unverified');
  const matches=verifiedLinks.filter(link=>link.reservationId===event.reservationId && link.manifestId===event.manifestId);
  if (!matches.length) return review('unmatched_vendor_reservation');
  if (matches.length!==1) return review('ambiguous_vendor_reservation');
  const link=matches[0];
  if (!native.has(link.source) || link.ownershipVerified!==true) return review('external_or_unverified_owner');
  if (link.mappingVerified!==true || !positiveId(link.productId) || link.productId!==event.productId) return review('product_mapping_mismatch');
  if (typeof link.allocationId!=='string'||!link.allocationId.trim() || link.state!=='confirmed') return review('local_state_requires_review');
  // An event signals a possible change but not present truth: the vendor's
  // current read-only reservation lookup must independently confirm identity/state.
  const current=currentProviderSnapshot;
  if (!current || current.verified!==true || current.reservationId!==event.reservationId ||
      current.manifestId!==event.manifestId || current.productId!==event.productId ||
      current.state!=='open' || typeof current.assigned!=='boolean') return review('provider_snapshot_unverified');
  if (current.assigned!==(event.eventType===ASSIGNED)) return review('out_of_order_or_conflicting_event');
  return {action:'assignment_review',allocationId:link.allocationId,eventId:event.eventId,assigned:current.assigned};
}
