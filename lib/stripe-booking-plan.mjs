/**
 * OFFLINE review planner only. No Stripe SDK, credentials, network, env reads, SQL,
 * payment writes, reservations, refunds, or communication. Inputs are synthetic or
 * complete trusted SERVER snapshots, never request bodies. See STRIPE-BOOKING-REVIEW.md.
 */
import { createHash } from 'node:crypto';

const uuid = x => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const id = (x, prefix) => typeof x === 'string' && x.startsWith(prefix) && /^[A-Za-z0-9_]+$/.test(x) && x.length > prefix.length && x.length <= 200;
const cents = n => Number.isSafeInteger(n) && n >= 0;
const seconds = n => Number.isSafeInteger(n) && n >= 0;
const hex = x => typeof x==='string' && /^[0-9a-f]{64}$/.test(x);
const nativeSources = new Set(['website','phone','walk_in']);
const eventTypes = new Set(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired']);
const review = reason => ({decision:'review-only',reason,providerCalls:0,automaticWrites:false});
const reject = reason => ({decision:'blocked',reason,providerCalls:0,automaticWrites:false});
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const base = (context, snapshot, purpose) => {
  if (context?.mode !== 'sandbox' || context.livemode !== false || !id(context.accountId,'acct_'))
    return reject('isolated-sandbox-context-required');
  if (!snapshot || snapshot.complete !== true || snapshot.nativeOwnershipVerified !== true ||
      snapshot.importMatches !== 0 || snapshot.paymentLedgerComplete !== true ||
      snapshot.attemptLedgerComplete !== true || snapshot.otherActiveAttempts !== 0 ||
      snapshot.unresolvedPayments !== 0 || snapshot.inventoryReconciled !== true ||
      snapshot.paymentTermsApproved !== true || snapshot.activeReservationAllocations !== true ||
      !hex(snapshot.allocationHash) || !hex(snapshot.termsHash))
    return reject('incomplete-or-conflicting-server-evidence');
  const {booking:b,balance:l} = snapshot;
  if (!uuid(b?.id) || !nativeSources.has(b.source))
    return reject('native-booking-required');
  if (purpose !== 'deposit' && purpose !== 'balance') return reject('unsupported-payment-purpose');
  if ((purpose==='deposit' && (b.state !== 'held' || snapshot.activeReservationAllocations !== true)) ||
      (purpose==='balance' && b.state !== 'confirmed'))
    return reject('booking-state-not-eligible');
  if (![b.subtotal_cents,b.tax_cents,b.deposit_cents,l?.store_cents,l?.total_cents,
    l?.paid_cents,l?.refunded_cents,l?.net_paid_cents,l?.balance_cents].every(cents))
    return reject('missing-or-invalid-money');
  const total=b.subtotal_cents+b.tax_cents+l.store_cents;
  if (!cents(total) || total!==l.total_cents || b.deposit_cents>b.subtotal_cents+b.tax_cents ||
      l.refunded_cents>l.paid_cents || l.net_paid_cents!==l.paid_cents-l.refunded_cents ||
      l.balance_cents!==total-l.net_paid_cents ||
      (purpose==='deposit' && l.store_cents!==0))
    return reject('ledger-mismatch');
  const amount=purpose==='deposit'?Math.max(0,b.deposit_cents-l.net_paid_cents):l.balance_cents;
  // USD minimum charge = $0.50; enforce integer cents and conservative 8-digit maximum.
  if (!cents(amount) || amount<50 || amount>99999999 || amount>l.balance_cents)
    return reject('no-eligible-amount');
  if (purpose==='deposit' && !seconds(b.hold_until_epoch))return reject('invalid-hold');
  return {decision:'eligible',booking:b,amount,terms:[b.subtotal_cents,b.tax_cents,b.deposit_cents,
    l.store_cents,l.total_cents,l.paid_cents,l.refunded_cents,l.net_paid_cents,l.balance_cents,
    b.state,purpose==='deposit'?b.hold_until_epoch:null,snapshot.allocationHash,snapshot.termsHash]};
};

function candidate({context,snapshot,purpose,attemptId,createdAt,expiresAt,integrationIdentifier}) {
  const b=base(context,snapshot,purpose);
  if (b.decision!=='eligible')return b;
  if (!uuid(attemptId)||!seconds(createdAt)||!seconds(expiresAt)||
      expiresAt-createdAt<1800||expiresAt-createdAt>86400)
    return reject('valid-checkout-expiration-required');
  // Require extra minute of local hold beyond Checkout expiration; current 15m
  // hold is intentionally incompatible with a hosted Checkout Session.
  if (purpose==='deposit' && b.booking.hold_until_epoch<expiresAt+60)
    return reject('hold-shorter-than-checkout-window');
  if (typeof integrationIdentifier!=='string'||!/^mco-booking-sandbox-[a-zA-Z]{8}$/.test(integrationIdentifier))
    return reject('stable-integration-identifier-required');
  const attempt={
    id:attemptId,accountId:context.accountId,livemode:false,bookingId:b.booking.id,purpose,
    amount_cents:b.amount,currency:'usd',createdAt,expiresAt,integrationIdentifier,
    terms:b.terms,
  };
  attempt.requestHash=hash([attempt.id,attempt.accountId,attempt.livemode,attempt.bookingId,
    attempt.purpose,attempt.amount_cents,attempt.currency,attempt.createdAt,attempt.expiresAt,
    attempt.integrationIdentifier,attempt.terms]);
  return {decision:'prepare-attempt-review',attempt:{...attempt,status:'prepared'},providerCalls:0,automaticWrites:false};
}

// Recompute the immutable attempt from the current complete snapshot.
function compareAttempt(context,snapshot,attempt) {
  if (!attempt || attempt.accountId!==context?.accountId || attempt.livemode!==false)
    return reject('attempt-account-mismatch');
  const result=candidate({context,snapshot,purpose:attempt.purpose,attemptId:attempt.id,
    createdAt:attempt.createdAt,expiresAt:attempt.expiresAt,integrationIdentifier:attempt.integrationIdentifier});
  if (result.decision!=='prepare-attempt-review')return result;
  const expected=result.attempt;
  if (attempt.requestHash!==expected.requestHash || attempt.bookingId!==expected.bookingId ||
      attempt.amount_cents!==expected.amount_cents || attempt.currency!==expected.currency ||
      JSON.stringify(attempt.terms)!==JSON.stringify(expected.terms))
    return reject('attempt-snapshot-mismatch');
  return result;
}

export function prepareStripeBookingAttempt(input) {
  if (!seconds(input?.now) || input.createdAt!==input.now)
    return reject('fresh-server-clock-required');
  return candidate(input);
}

const metadata = attempt => ({
  mco_attempt_id:attempt.id,mco_booking_id:attempt.bookingId,mco_snapshot:attempt.requestHash
});
const sameMeta=(m,attempt)=> {
  const expected=metadata(attempt);
  return m && Object.keys(expected).every(k=>m[k]===expected[k]);
};

// The adapter must first durably reserve the unique attempt under a DB lock,
// then re-read. Never make an actual request using this incomplete draft.
export function planStripeBookingCheckout({context,snapshot,attempt,now}={}) {
  const checked=compareAttempt(context,snapshot,attempt);
  if (checked.decision!=='prepare-attempt-review')return checked;
  if (!seconds(now)||now<attempt.createdAt||attempt.expiresAt<=now||attempt.expiresAt-now<1800)
    return reject('checkout-expiry-window-closed');
  if (attempt.status==='creating')return review('creation-result-unknown-reconcile-before-retry');
  if (attempt.status==='open')return review('existing-session-retrieve-never-create-second');
  if (attempt.status!=='prepared'||attempt.sessionId!=null)
    return reject('attempt-not-new');
  const md=metadata(attempt);
  return {
    decision:'sandbox-checkout-review',
    providerCalls:0,automaticWrites:false,
    // NOT a callable request. Success/cancel URLs and all adapter gates absent.
    incompleteCandidate:{
      mode:'payment',client_reference_id:attempt.bookingId,metadata:md,
      payment_intent_data:{metadata:md},integration_identifier:attempt.integrationIdentifier,
      expires_at:attempt.expiresAt,allow_promotion_codes:false,automatic_tax:{enabled:false},
      line_items:[{quantity:1,price_data:{currency:'usd',unit_amount:attempt.amount_cents,
        product_data:{name:attempt.purpose==='deposit'?'Mill Creek booking deposit':'Mill Creek booking balance'}}}]
    },
    idempotencyKey:'mco-booking-checkout-v1:'+attempt.accountId+':'+attempt.id,
    missing:['approved-sandbox-return-urls','transactional-attempt-reservation','sandbox-provider-adapter']
  };
}

const reference = x => typeof x==='string'?x:x?.id;
const sessionMatches=(s,a)=>s && id(s.id,'cs_test_') && s.id===a.sessionId &&
  s.object==='checkout.session' && s.livemode===false && s.mode==='payment' &&
  s.client_reference_id===a.bookingId && sameMeta(s.metadata,a) &&
  s.currency==='usd' && s.amount_total===a.amount_cents && s.expires_at===a.expiresAt;

/**
 * Signature verified over raw bytes, account context, current session/intent reads,
 * event receipt and payment lookup must come from a future server adapter.
 * The planner cannot verify those claims itself. No booking or finance mutation.
 */
export function planStripeBookingEvent({context,snapshot,attempt,now,event,verified,
  currentSession,currentIntent,currentCharge,seenEvent,existingPayment,lookupsComplete}={}) {
  if (context?.mode!=='sandbox'||context.livemode!==false||!id(context.accountId,'acct_')||
      verified?.rawSignature!==true||verified.accountId!==context.accountId||lookupsComplete!==true)
    return reject('verified-sandbox-event-context-required');
  if (!event || !id(event.id,'evt_') || event.livemode!==false ||
      (event.account!=null&&event.account!==context.accountId) || !seconds(event.created) ||
      !seconds(now) || event.created>now+300)
    return reject('invalid-event-envelope');
  if (!eventTypes.has(event.type))
    return review('unsupported-event-requires-separate-reconciliation');
  const eventSession=event.data?.object;
  if (!attempt || attempt.accountId!==context.accountId || attempt.livemode!==false ||
      !uuid(attempt.id)||!uuid(attempt.bookingId)||!id(attempt.sessionId,'cs_test_')||
      !['open','settled'].includes(attempt.status)||!cents(attempt.amount_cents)||
      attempt.amount_cents<50||attempt.amount_cents>99999999||attempt.currency!=='usd'||
      !seconds(attempt.createdAt)||!seconds(attempt.expiresAt)||
      !/^[0-9a-f]{64}$/.test(attempt.requestHash||'') ||
      event.created<attempt.createdAt-60 || !sessionMatches(eventSession,attempt) ||
      !sessionMatches(currentSession,attempt))
    return review('session-or-attempt-identity-mismatch');
  // Check ownership even on replays; never accept an external/Peek row.
  if (snapshot?.complete!==true||snapshot.nativeOwnershipVerified!==true||snapshot.importMatches!==0||
      snapshot.paymentLedgerComplete!==true||snapshot.attemptLedgerComplete!==true||
      snapshot.booking?.id!==attempt.bookingId||!nativeSources.has(snapshot.booking.source))
    return review('native-ownership-not-proven');
  if (seenEvent!==null) {
    if (seenEvent && seenEvent.id===event.id && seenEvent.type===event.type &&
      seenEvent.accountId===context.accountId && seenEvent.sessionId===attempt.sessionId)
      return {decision:'duplicate-event-no-op',providerCalls:0,automaticWrites:false};
    return review('event-ledger-conflict-or-unknown');
  }
  if (event.type==='checkout.session.async_payment_failed'||event.type==='checkout.session.expired')
    return review('failed-or-expired-event-reconcile-current-provider-state');
  if (currentSession.status!=='complete'||currentSession.payment_status!=='paid')
    return review('payment-not-confirmed-paid');
  // A completed-but-unpaid event is not sufficient. Even if a current read sees a
  // paid state, wait for the actual async success event rather than accept stale event.
  if(eventSession.status!=='complete'||eventSession.payment_status!=='paid')
    return review('event-does-not-prove-paid-state');
  const pi=reference(currentSession.payment_intent);
  if (!id(pi,'pi_')||reference(eventSession.payment_intent)!==pi||
      currentIntent?.id!==pi||currentIntent.object!=='payment_intent'||
      currentIntent.livemode!==false||currentIntent.status!=='succeeded'||
      currentIntent.currency!=='usd'||currentIntent.amount!==attempt.amount_cents||
      currentIntent.amount_received!==attempt.amount_cents||!sameMeta(currentIntent.metadata,attempt)||currentIntent.review!==null)
    return review('payment-intent-identity-or-amount-mismatch');
  const chargeId=reference(currentIntent.latest_charge);
  if(!id(chargeId,'ch_')||currentCharge?.id!==chargeId||currentCharge.object!=='charge'||
      currentCharge.livemode!==false||reference(currentCharge.payment_intent)!==pi||
      currentCharge.status!=='succeeded'||currentCharge.paid!==true||currentCharge.captured!==true||
      currentCharge.amount!==attempt.amount_cents||currentCharge.amount_captured!==attempt.amount_cents||
      currentCharge.currency!=='usd'||currentCharge.amount_refunded!==0||currentCharge.refunded!==false||
      currentCharge.disputed!==false||currentCharge.review!==null)
    return review('charge-capture-refund-dispute-or-review-unresolved');
  if(existingPayment!==null){
    if(existingPayment && existingPayment.provider==='stripe'&&existingPayment.external_id===pi&&
       existingPayment.booking_id===attempt.bookingId&&existingPayment.amount_cents===attempt.amount_cents&&
       existingPayment.state==='succeeded')
      return {decision:'duplicate-payment-no-op',providerCalls:0,automaticWrites:false};
    return review('payment-ledger-conflict-or-unknown');
  }
  if(attempt.status==='settled')return review('settled-attempt-without-payment-record');
  const checked=compareAttempt(context,snapshot,attempt);
  if(checked.decision!=='prepare-attempt-review')return review('booking-or-ledger-changed');
  if(now<attempt.createdAt||event.created>attempt.expiresAt||
      (attempt.purpose==='deposit'&&snapshot.booking.hold_until_epoch<=now))
    return review('payment-after-hold-or-session-expiry');
  return {
    decision:'sandbox-settlement-review',
    paymentCandidate:{provider:'stripe',external_id:pi,booking_id:attempt.bookingId,amount_cents:attempt.amount_cents},
    eventId:event.id,attemptId:attempt.id,purpose:attempt.purpose,
    requiresAtomicRecheck:true,providerCalls:0,automaticWrites:false
  };
}
