import {test} from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import {prepareStripeBookingAttempt} from '../lib/stripe-booking-plan.mjs';
import {sandboxSettings,sandboxAdapter} from '../lib/stripe-sandbox-adapter.mjs';

const now=1799000000, bookingId='11111111-1111-4111-8111-111111111111',attemptId='22222222-2222-4222-8222-222222222222';
const accountId='acct_fixture';
const env={MCO_STRIPE_SANDBOX_REVIEW:'true',VERCEL_ENV:'preview',MCO_STRIPE_MODE:'sandbox',MCO_STRIPE_SANDBOX_ACCOUNT:accountId,
 MCO_STRIPE_SANDBOX_KEY:'rk_test_'+'Fixture'.repeat(4),MCO_STRIPE_SANDBOX_WEBHOOK_SECRET:'whsec_'+'Fixture'.repeat(4),
 MCO_STRIPE_SANDBOX_RETURN_ORIGIN:'https://millcreekoutfitters-test-hometown-webs-projects.vercel.app'};
const real=new Stripe(env.MCO_STRIPE_SANDBOX_KEY,{apiVersion:'2026-12-16.endive',maxNetworkRetries:0});
const snapshot={complete:true,nativeOwnershipVerified:true,importMatches:0,paymentLedgerComplete:true,
 attemptLedgerComplete:true,otherActiveAttempts:0,unresolvedPayments:0,activeReservationAllocations:true,
 inventoryReconciled:true,paymentTermsApproved:true,allocationHash:'a'.repeat(64),termsHash:'b'.repeat(64),
 booking:{id:bookingId,source:'website',state:'held',subtotal_cents:10000,tax_cents:1000,deposit_cents:5000,hold_until_epoch:now+2000},
 balance:{store_cents:0,total_cents:11000,paid_cents:0,refunded_cents:0,net_paid_cents:0,balance_cents:11000}};
const attempt=prepareStripeBookingAttempt({context:{mode:'sandbox',livemode:false,accountId},snapshot,purpose:'deposit',attemptId,createdAt:now,expiresAt:now+1900,integrationIdentifier:'mco-booking-sandbox-AbCdEfGh',now}).attempt;
const metadata={mco_attempt_id:attemptId,mco_booking_id:bookingId,mco_snapshot:attempt.requestHash};
const session={id:'cs_test_fixture',object:'checkout.session',livemode:false,mode:'payment',client_reference_id:bookingId,
 metadata,currency:'usd',amount_total:5000,expires_at:attempt.expiresAt,status:'complete',payment_status:'paid',payment_intent:'pi_fixture'};
const intent={id:'pi_fixture',object:'payment_intent',livemode:false,status:'succeeded',currency:'usd',amount:5000,amount_received:5000,metadata,review:null,latest_charge:'ch_fixture'};
const charge={id:'ch_fixture',object:'charge',livemode:false,payment_intent:'pi_fixture',status:'succeeded',paid:true,captured:true,
 amount:5000,amount_captured:5000,currency:'usd',amount_refunded:0,refunded:false,disputed:false,review:null};
const event={id:'evt_fixture',type:'checkout.session.completed',livemode:false,created:now,data:{object:session}};
function signature(e=event,time=now){const raw=Buffer.from(JSON.stringify(e));return {raw,signature:real.webhooks.generateTestHeaderString({payload:raw.toString(),secret:env.MCO_STRIPE_SANDBOX_WEBHOOK_SECRET,timestamp:time})};}
function fixture(overrides={}){
 const calls=[]; const f={...structuredClone({snapshot,attempt,session,intent,charge,event}),account:{object:'account',id:accountId},
  local:true,reserved:true,bound:true,saved:true,...overrides};
 let reserved=false;
 const store={
 reserveCreate:async x=>{calls.push(['reserve',x]);if(reserved||!f.reserved)return null;reserved=true;return {status:'creating',attempt:f.attempt,snapshot:f.snapshot,requestHash:f.attempt.requestHash};},
 bindSession:async x=>{calls.push(['bind',x]);return f.bound?{...x,status:'open'}:null;},
 loadEventReview:async x=>{calls.push(['load',x]);return f.local?{snapshot:f.snapshot,attempt:{...f.attempt,status:'open',sessionId:session.id},lookupsComplete:true,seenEvent:f.seenEvent??null,existingPayment:f.existingPayment??null}:null;},
 recordReview:async x=>{calls.push(['record',x]);return f.saved?{eventId:x.eventId,attemptId:x.attemptId,persisted:true}:null;}
 };
 const client={webhooks:real.webhooks,accounts:{retrieve:async()=>{calls.push(['account']);return f.account;}},
 checkout:{sessions:{create:async(p,o)=>{calls.push(['create',p,o]);if(f.throws)throw Error('network');return {...f.session,status:'open',payment_status:'unpaid',url:'https://checkout.stripe.com/c/pay/cs_test_fixture',...f.created};},
 retrieve:async id=>{calls.push(['session',id]);return f.session;}}},
 paymentIntents:{retrieve:async id=>{calls.push(['intent',id]);return f.intent;}},
 charges:{retrieve:async id=>{calls.push(['charge',id]);return f.charge;}}};
 const clientFactory=(key,opts)=>{assert.equal(key,env.MCO_STRIPE_SANDBOX_KEY);assert.equal(opts.maxNetworkRetries,0);assert.equal(opts.apiVersion,'2026-12-16.endive');return client;};
 return {f,calls,store,adapter:sandboxAdapter({env,store,clientFactory,clock:()=>now})};
}
test('isolated sandbox only, restricted test key, fixed preview host, complete store',()=>{
 for(const delta of [{VERCEL_ENV:'production'},{VERCEL_ENV:undefined},{MCO_STRIPE_SANDBOX_REVIEW:'false'},{MCO_STRIPE_MODE:'live'},
 {MCO_STRIPE_SANDBOX_KEY:'rk_live_'+'x'.repeat(20)},{MCO_STRIPE_SANDBOX_KEY:'sk_test_'+'x'.repeat(20)},
 {MCO_STRIPE_SANDBOX_RETURN_ORIGIN:'https://evil.example'},{MCO_STRIPE_SANDBOX_RETURN_ORIGIN:env.MCO_STRIPE_SANDBOX_RETURN_ORIGIN+'/bad'}])
 assert.equal(sandboxSettings({...env,...delta}),null);
 assert.equal(sandboxAdapter({env,store:{}}),null);
 assert.ok(sandboxSettings(env));
});
test('stripe checkout reserves once, binds exact response before returning URL, stable idem',async()=>{
 const {adapter,calls}=fixture();
 const r=await adapter.createCheckout(attemptId);
 assert.equal(r.decision,'sandbox-session-bound');
 assert.deepEqual(calls.map(x=>x[0]),['account','reserve','create','bind']);
 const [,params,opts]=calls[2];assert.equal(params.line_items[0].price_data.unit_amount,5000);
 assert.equal(params.automatic_tax.enabled,false);assert.equal(params.payment_method_types,undefined);
 assert.equal(params.success_url,env.MCO_STRIPE_SANDBOX_RETURN_ORIGIN+'/stripe-sandbox-result.html?session_id={CHECKOUT_SESSION_ID}');
 assert.equal(opts.idempotencyKey,'mco-booking-checkout-v1:'+accountId+':'+attemptId);
 assert.equal((await adapter.createCheckout(attemptId)).decision,'review-only');
 assert.equal(calls.filter(x=>x[0]==='create').length,1);
});
test('wrong account, invalid snapshot, missing durable binding, network timeout never return checkout or retry POST',async()=>{
 for(const f of [{account:{object:'account',id:'acct_other'}},{reserved:false},{snapshot:{...snapshot,nativeOwnershipVerified:false}},{created:{livemode:true}},{created:{amount_total:4999}},{created:{url:'https://evil.example/c/pay/fake'}},{bound:false},{throws:true}]){
  const {adapter,calls}=fixture(f);const r=await adapter.createCheckout(attemptId);assert.equal(r.url,undefined);
  await adapter.createCheckout(attemptId);assert.ok(calls.filter(x=>x[0]==='create').length<=1);
 }
});
test('authentic SDK HMAC and current provider objects precede redacted durable review',async()=>{
 const {adapter,calls}=fixture();const s=signature();const r=await adapter.reviewWebhook(s.raw,s.signature);
 assert.equal(r.decision,'sandbox-settlement-review');assert.equal(r.paymentCandidate.amount_cents,5000);
 assert.deepEqual(calls.map(x=>x[0]),['account','load','session','intent','charge','record']);
 assert.equal(calls[5][1].raw,undefined);assert.equal(calls[5][1].eventId,event.id);
});
test('tampered/stale/live/unbound/wrong-account webhooks fail closed before provider evidence read',async()=>{
 const {adapter,calls}=fixture();
 const s=signature();assert.equal((await adapter.reviewWebhook(Buffer.concat([s.raw,Buffer.from(' ')]),s.signature)).decision,'blocked');
 const stale=signature(event,now-301);assert.equal((await adapter.reviewWebhook(stale.raw,stale.signature)).decision,'blocked');
 for(const e of [{...event,livemode:true},{...event,account:'acct_other'},{...event,data:{object:{...session,id:'cs_live_wrong'}}}]){
  const t=signature(e);assert.equal((await adapter.reviewWebhook(t.raw,t.signature)).decision,'blocked');
 }assert.equal(calls.length,0);
 for(const f of [{local:false},{account:{object:'account',id:'acct_other'}}]){
  const t=fixture(f);const r=await t.adapter.reviewWebhook(s.raw,s.signature);assert.notEqual(r.decision,'sandbox-settlement-review');assert.ok(!t.calls.some(c=>c[0]==='session'));
 }
});
test('unpaid/changed/refunded evidence and receipt failure cannot produce a settlement candidate',async()=>{
 for(const f of [{session:{...session,payment_status:'unpaid'}},{charge:{...charge,refunded:true,amount_refunded:5000}},{snapshot:{...snapshot,importMatches:1}},{saved:false}]){
  const {adapter}=fixture(f);const s=signature();const r=await adapter.reviewWebhook(s.raw,s.signature);
  assert.notEqual(r.decision,'sandbox-settlement-review');assert.equal(r.paymentCandidate,undefined);
 }
});
test('failure and expired events record review, never collect more money',async()=>{
 for(const type of ['checkout.session.expired','checkout.session.async_payment_failed']){
  const {adapter,calls}=fixture();const s=signature({...event,type});const r=await adapter.reviewWebhook(s.raw,s.signature);
  assert.equal(r.decision,'review-only');assert.ok(!calls.some(c=>c[0]==='create'||c[0]==='intent'||c[0]==='charge'));
  assert.equal(calls.at(-1)[0],'record');
 }
});
