import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareStripeBookingAttempt,planStripeBookingCheckout,planStripeBookingEvent} from '../lib/stripe-booking-plan.mjs';

const now=1799000000;
const bookingId='11111111-1111-4111-8111-111111111111';
const attemptId='22222222-2222-4222-8222-222222222222';
const context={mode:'sandbox',livemode:false,accountId:'acct_fixture'};
const snapshot={
  complete:true,nativeOwnershipVerified:true,importMatches:0,paymentLedgerComplete:true,
  attemptLedgerComplete:true,otherActiveAttempts:0,unresolvedPayments:0,activeReservationAllocations:true,
  inventoryReconciled:true,paymentTermsApproved:true,allocationHash:'a'.repeat(64),termsHash:'b'.repeat(64),
  booking:{id:bookingId,source:'website',state:'held',subtotal_cents:10000,tax_cents:1000,
    deposit_cents:5000,hold_until_epoch:now+1900},
  balance:{store_cents:0,total_cents:11000,paid_cents:0,refunded_cents:0,net_paid_cents:0,balance_cents:11000}
};
const input={context,snapshot,purpose:'deposit',attemptId,createdAt:now,expiresAt:now+1800,
  integrationIdentifier:'mco-booking-sandbox-AbCdEfGh',now};
const prep=()=>prepareStripeBookingAttempt(structuredClone(input));
const ready=()=>({context,snapshot:structuredClone(snapshot),attempt:prep().attempt,now});
function webhook(){
  const attempt={...prep().attempt,status:'open',sessionId:'cs_test_fixture'};
  const metadata={mco_attempt_id:attempt.id,mco_booking_id:attempt.bookingId,mco_snapshot:attempt.requestHash};
  const session={id:attempt.sessionId,object:'checkout.session',livemode:false,mode:'payment',
    client_reference_id:bookingId,metadata,currency:'usd',amount_total:5000,
    expires_at:attempt.expiresAt,status:'complete',payment_status:'paid',payment_intent:'pi_fixture'};
  return {context,snapshot:structuredClone(snapshot),attempt,now:now+30,lookupsComplete:true,
    verified:{rawSignature:true,accountId:context.accountId},seenEvent:null,existingPayment:null,
    event:{id:'evt_fixture',type:'checkout.session.completed',livemode:false,created:now+20,data:{object:structuredClone(session)}},
    currentSession:structuredClone(session),
    currentIntent:{id:'pi_fixture',object:'payment_intent',livemode:false,status:'succeeded',
      currency:'usd',amount:5000,amount_received:5000,metadata:structuredClone(metadata),review:null,latest_charge:'ch_fixture'},
    currentCharge:{id:'ch_fixture',object:'charge',livemode:false,payment_intent:'pi_fixture',status:'succeeded',
      paid:true,captured:true,amount:5000,amount_captured:5000,currency:'usd',amount_refunded:0,
      refunded:false,disputed:false,review:null}};
}
const assertBlocked=(r)=>{assert.equal(r.decision,'blocked');assert.equal(r.providerCalls,0);assert.equal(r.automaticWrites,false);};
const assertReview=(r)=>{assert.equal(r.decision,'review-only');assert.equal(r.providerCalls,0);assert.equal(r.automaticWrites,false);assert.equal(r.paymentCandidate,undefined);};

test('only isolated sandbox context with complete native ownership and ledgers',()=>{
  for(const change of [{mode:'live',livemode:true},{mode:'sandbox',livemode:true},{accountId:null}]){
    assertBlocked(prepareStripeBookingAttempt({...input,context:{...context,...change}}));
  }
  for(const change of [{complete:false},{nativeOwnershipVerified:false},{importMatches:1},{importMatches:undefined},
    {paymentLedgerComplete:false},{attemptLedgerComplete:false},{otherActiveAttempts:1},{unresolvedPayments:1},
    {activeReservationAllocations:false},{inventoryReconciled:false},{paymentTermsApproved:false},
    {allocationHash:null},{termsHash:'unverified'}]){
    assertBlocked(prepareStripeBookingAttempt({...input,snapshot:{...snapshot,...change}}));
  }
});
test('Peek and all external or ambiguous booking origins never prepare charges',()=>{
  for(const source of ['peek','airbnb','vrbo','other',null]){
    assertBlocked(prepareStripeBookingAttempt({...input,snapshot:{...snapshot,booking:{...snapshot.booking,source}}}));
  }
});
test('current 15m holds cannot cover Stripe Checkout 30m minimum and buffer',()=>{
  for(const hold of [900,1800,1859]){
    const r=prepareStripeBookingAttempt({...input,snapshot:{...snapshot,booking:{...snapshot.booking,hold_until_epoch:now+hold}}});
    assert.equal(r.reason,'hold-shorter-than-checkout-window');
  }
  assertBlocked(prepareStripeBookingAttempt({...input,expiresAt:now+1799}));
  assertBlocked(prepareStripeBookingAttempt({...input,expiresAt:now+86401}));
});
test('deposit is authoritative difference between approved deposit and net paid',()=>{
  const s={...snapshot,balance:{...snapshot.balance,paid_cents:2000,refunded_cents:500,net_paid_cents:1500,balance_cents:9500}};
  const r=prepareStripeBookingAttempt({...input,snapshot:s});
  assert.equal(r.attempt.amount_cents,3500);
  assert.equal(r.attempt.currency,'usd');assert.equal(r.automaticWrites,false);
  const paid={...s,balance:{...s.balance,paid_cents:5000,refunded_cents:0,net_paid_cents:5000,balance_cents:6000}};
  assertBlocked(prepareStripeBookingAttempt({...input,snapshot:paid}));
});
test('only confirmed native booking can collect balance including posted store amount',()=>{
  assertBlocked(prepareStripeBookingAttempt({...input,purpose:'balance'}));
  const s={...snapshot,booking:{...snapshot.booking,state:'confirmed'},balance:{
    store_cents:300,total_cents:11300,paid_cents:5000,refunded_cents:1000,net_paid_cents:4000,balance_cents:7300
  }};
  const r=prepareStripeBookingAttempt({...input,snapshot:s,purpose:'balance'});
  assert.equal(r.attempt.amount_cents,7300);
  assertBlocked(prepareStripeBookingAttempt({...input,snapshot:s}));
});
test('unknown/negative/fractional terms, overpayment and tampered ledger fail closed',()=>{
  for(const tax_cents of [null,-1,1.2,Number.NaN,Number.MAX_SAFE_INTEGER]){
    assertBlocked(prepareStripeBookingAttempt({...input,snapshot:{...snapshot,booking:{...snapshot.booking,tax_cents}}}));
  }
  for(const change of [{balance_cents:999},{net_paid_cents:1},{refunded_cents:1},{store_cents:1},{total_cents:10000}]){
    assertBlocked(prepareStripeBookingAttempt({...input,snapshot:{...snapshot,balance:{...snapshot.balance,...change}}}));
  }
  assertBlocked(prepareStripeBookingAttempt({...input,snapshot:{...snapshot,booking:{...snapshot.booking,deposit_cents:49}}}));
});
test('sandbox checkout preview has immutable integer cents, safe references, and no callable return URLs',()=>{
  const r=planStripeBookingCheckout(ready());assert.equal(r.decision,'sandbox-checkout-review');
  assert.equal(r.providerCalls,0);assert.equal(r.automaticWrites,false);
  assert.equal(r.incompleteCandidate.line_items[0].price_data.unit_amount,5000);
  assert.equal(r.incompleteCandidate.metadata.mco_booking_id,bookingId);
  assert.equal(r.incompleteCandidate.metadata.mco_snapshot,prep().attempt.requestHash);
  assert.equal(r.incompleteCandidate.payment_method_types,undefined);
  assert.equal(r.incompleteCandidate.success_url,undefined);
  assert.equal(r.incompleteCandidate.cancel_url,undefined);
  assert.equal(r.incompleteCandidate.automatic_tax.enabled,false);
  assert.deepEqual(r,planStripeBookingCheckout(ready()));
});
test('attempt tampering and changing current terms blocked, no creation retry on ambiguity',()=>{
  const a=ready();a.attempt.amount_cents=1;assertBlocked(planStripeBookingCheckout(a));
  const b=ready();b.snapshot.booking.deposit_cents=4000;assertBlocked(planStripeBookingCheckout(b));
  const changed=ready();changed.snapshot.allocationHash='c'.repeat(64);assertBlocked(planStripeBookingCheckout(changed));
  for(const status of ['creating','open']){
    const c=ready();c.attempt.status=status;assertReview(planStripeBookingCheckout(c));
  }
  const d=ready();d.attempt.sessionId='cs_test_existing';assertBlocked(planStripeBookingCheckout(d));
  const e=ready();e.now++;assertBlocked(planStripeBookingCheckout(e));
});
test('fresh attempt identifiers, current clock and expiry validation',()=>{
  for(const change of [{attemptId:'x'},{integrationIdentifier:'unset'},{createdAt:now-1},{now:undefined}]){
    assertBlocked(prepareStripeBookingAttempt({...input,...change}));
  }
});
test('signed current exact paid checkout and PaymentIntent recommend only atomic settlement review',()=>{
  const r=planStripeBookingEvent(webhook());
  assert.equal(r.decision,'sandbox-settlement-review');assert.equal(r.providerCalls,0);
  assert.equal(r.automaticWrites,false);assert.equal(r.requiresAtomicRecheck,true);
  assert.deepEqual(r.paymentCandidate,{provider:'stripe',external_id:'pi_fixture',booking_id:bookingId,amount_cents:5000});
  const a=webhook();a.event.type='checkout.session.async_payment_succeeded';
  assert.equal(planStripeBookingEvent(a).decision,'sandbox-settlement-review');
});
test('unverified event signatures, mode or account and incomplete reads reject',()=>{
  for(const change of [{verified:{rawSignature:false,accountId:context.accountId}},{verified:{rawSignature:true,accountId:'acct_other'}},
    {lookupsComplete:false},{context:{...context,livemode:true}}]){
    assertBlocked(planStripeBookingEvent({...webhook(),...change}));
  }
  const a=webhook();a.event.livemode=true;assertBlocked(planStripeBookingEvent(a));
  const b=webhook();b.event.account='acct_other';assertBlocked(planStripeBookingEvent(b));
});
test('exact session binding, reference, currency, amount, expiry, metadata and stage required',()=>{
  for(const patch of [{id:'cs_test_other'},{currency:'eur'},{amount_total:4999},{expires_at:now+1801},
    {livemode:true},{client_reference_id:attemptId},{metadata:{}},{mode:'subscription'}]){
    const a=webhook();Object.assign(a.currentSession,patch);assertReview(planStripeBookingEvent(a));
    const b=webhook();Object.assign(b.event.data.object,patch);assertReview(planStripeBookingEvent(b));
  }
  const a=webhook();a.attempt.sessionId=null;assertReview(planStripeBookingEvent(a));
  const b=webhook();b.attempt.status='creating';assertReview(planStripeBookingEvent(b));
});
test('payment intent exact succeeded captured amount, currency, identity and metadata required',()=>{
  for(const patch of [{id:'pi_other'},{status:'requires_action'},{amount_received:4999},{amount:6000},
    {currency:'eur'},{livemode:true},{metadata:{}},{review:'pr_fixture'}]){
    const a=webhook();Object.assign(a.currentIntent,patch);assertReview(planStripeBookingEvent(a));
  }
  const a=webhook();a.currentSession.payment_intent='pi_other';assertReview(planStripeBookingEvent(a));
});
test('latest captured charge proof is mandatory and no refunded/disputed/reviewed charge can settle',()=>{
  for(const patch of [{id:'ch_other'},{payment_intent:'pi_other'},{paid:false},{captured:false},
    {amount_captured:4000},{amount_refunded:100},{refunded:true},{disputed:true},{review:'pr_fixture'},
    {currency:'eur'},{livemode:true}]){
    const a=webhook();Object.assign(a.currentCharge,patch);assertReview(planStripeBookingEvent(a));
  }
  const a=webhook();delete a.currentCharge;assertReview(planStripeBookingEvent(a));
});
test('unpaid completion or failure/expiration/dispute cannot recommend settlement',()=>{
  const a=webhook();a.currentSession.payment_status='unpaid';assertReview(planStripeBookingEvent(a));
  const b=webhook();b.event.data.object.payment_status='unpaid';assertReview(planStripeBookingEvent(b));
  for(const type of ['checkout.session.async_payment_failed','checkout.session.expired','charge.dispute.created','charge.refunded']){
    const c=webhook();c.event.type=type;assertReview(planStripeBookingEvent(c));
  }
});
test('expired/cancelled hold or changed amount/ownership stays review only, never reclaims allocation',()=>{
  const late=webhook();late.now=now+1900;assertReview(planStripeBookingEvent(late));
  const latePaid=webhook();latePaid.now=now+1900;latePaid.event.created=now+1801;assertReview(planStripeBookingEvent(latePaid));
  const cancelled=webhook();cancelled.snapshot.booking.state='cancelled';assertReview(planStripeBookingEvent(cancelled));
  const unavailable=webhook();unavailable.snapshot.activeReservationAllocations=false;assertReview(planStripeBookingEvent(unavailable));
  const imported=webhook();imported.snapshot.booking.source='peek';assertReview(planStripeBookingEvent(imported));
  const changed=webhook();changed.snapshot.booking.deposit_cents=4000;assertReview(planStripeBookingEvent(changed));
});
test('idempotent event replay requires exact durable event identity',()=>{
  const a=webhook();a.seenEvent={id:a.event.id,type:a.event.type,accountId:context.accountId,sessionId:a.attempt.sessionId};
  assert.equal(planStripeBookingEvent(a).decision,'duplicate-event-no-op');
  a.seenEvent.sessionId='cs_test_other';assertReview(planStripeBookingEvent(a));
  const b=webhook();delete b.seenEvent;assertReview(planStripeBookingEvent(b));
});
test('separate paid event types cannot duplicate posted payment intent; mismatches stay review',()=>{
  const a=webhook();a.event.type='checkout.session.async_payment_succeeded';a.existingPayment={
    provider:'stripe',external_id:'pi_fixture',booking_id:bookingId,amount_cents:5000,state:'succeeded'
  };
  a.snapshot.balance={...a.snapshot.balance,paid_cents:5000,net_paid_cents:5000,balance_cents:6000};
  assert.equal(planStripeBookingEvent(a).decision,'duplicate-payment-no-op');
  a.existingPayment.state='refunded';assertReview(planStripeBookingEvent(a));
  a.existingPayment.booking_id=attemptId;assertReview(planStripeBookingEvent(a));
  const b=webhook();delete b.existingPayment;assertReview(planStripeBookingEvent(b));
  const c=webhook();c.attempt.status='settled';assertReview(planStripeBookingEvent(c));
});
