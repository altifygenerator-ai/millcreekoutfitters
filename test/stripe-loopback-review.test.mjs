import test from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import {rm} from 'node:fs/promises';
import {createLocalStripeFixture} from '../lib/stripe-local-fixture-review.mjs';
import {MILL_CREEK_TEST_ACCOUNT} from '../lib/stripe-durable-store-review.mjs';
import {sandboxAdapter} from '../lib/stripe-sandbox-adapter.mjs';
import {startStripeLoopbackReview} from '../lib/stripe-loopback-review.mjs';

test('local receiver binds only loopback, rejects wrong path/method/signature/size and never acknowledges unpersisted input',async()=>{
 let calls=0;
 const server=await startStripeLoopbackReview({adapter:{reviewWebhook:async()=>{calls++;return {decision:'review-only'};}}});
 try{
  assert.equal(new URL(server.url).hostname,'127.0.0.1');
  assert.equal((await fetch(server.url)).status,404);
  assert.equal((await fetch(server.url,{method:'POST',body:'{}'})).status,400);
  assert.equal((await fetch(server.url,{method:'POST',headers:{'stripe-signature':'fixture'},body:'x'.repeat(262145)})).status,413);
  assert.equal(calls,0);
  assert.equal((await fetch(server.url,{method:'POST',headers:{'stripe-signature':'fixture'},body:'{}'})).status,503);
  assert.equal(calls,1);
 }finally{await server.close();}
});
test('exact merchant fixture + native lodging SQL + signed HTTP: one durable candidate and zero booking payment/outbox writes',async()=>{
 await assert.rejects(createLocalStripeFixture({accountId:'acct_wrong',fixtureOnly:true}),/isolated test account/);
 const f=await createLocalStripeFixture({accountId:MILL_CREEK_TEST_ACCOUNT,fixtureOnly:true});
 const env={MCO_STRIPE_SANDBOX_REVIEW:'true',VERCEL_ENV:'development',MCO_STRIPE_MODE:'sandbox',MCO_STRIPE_SANDBOX_ACCOUNT:MILL_CREEK_TEST_ACCOUNT,
  MCO_STRIPE_SANDBOX_KEY:'rk_test_'+'Fixture'.repeat(4),MCO_STRIPE_SANDBOX_WEBHOOK_SECRET:'whsec_'+'Fixture'.repeat(4),
  MCO_STRIPE_SANDBOX_RETURN_ORIGIN:'https://millcreekoutfitters-test-hometown-webs-projects.vercel.app'};
 const sdk=new Stripe(env.MCO_STRIPE_SANDBOX_KEY,{apiVersion:'2026-12-16.endive'});
 let session, intent, charge, createCalls=0, readCalls=0;
 const client={webhooks:sdk.webhooks,accounts:{retrieve:async()=>({object:'account',id:MILL_CREEK_TEST_ACCOUNT})},
 checkout:{sessions:{create:async(p,o)=>{
  createCalls++;assert.ok(o.idempotencyKey.includes(MILL_CREEK_TEST_ACCOUNT));assert.equal(p.line_items[0].price_data.unit_amount,3010);
  return session={id:'cs_test_loopback',object:'checkout.session',livemode:false,mode:'payment',client_reference_id:p.client_reference_id,
   metadata:p.metadata,currency:'usd',amount_total:3010,expires_at:p.expires_at,status:'open',payment_status:'unpaid',url:'https://checkout.stripe.com/c/pay/cs_test_loopback'};
 },retrieve:async()=>{readCalls++;return session;}}},
 paymentIntents:{retrieve:async()=>intent},charges:{retrieve:async()=>charge}};
 const adapter=sandboxAdapter({env,store:f.store,clock:f.clock,clientFactory:()=>client});
 const server=await startStripeLoopbackReview({adapter});
 try{
  assert.equal((await adapter.createCheckout(f.attempt.id)).decision,'sandbox-session-bound');
  assert.notEqual((await adapter.createCheckout(f.attempt.id)).decision,'sandbox-session-bound');assert.equal(createCalls,1);
  session={...session,status:'complete',payment_status:'paid',payment_intent:'pi_loopback'};
  intent={id:'pi_loopback',object:'payment_intent',livemode:false,status:'succeeded',currency:'usd',amount:3010,amount_received:3010,metadata:session.metadata,review:null,latest_charge:'ch_loopback'};
  charge={id:'ch_loopback',object:'charge',livemode:false,payment_intent:'pi_loopback',status:'succeeded',paid:true,captured:true,amount:3010,amount_captured:3010,currency:'usd',amount_refunded:0,refunded:false,disputed:false,review:null};
  const event={id:'evt_loopback',type:'checkout.session.completed',livemode:false,created:f.clock(),data:{object:session}};
  const raw=JSON.stringify(event), signature=sdk.webhooks.generateTestHeaderString({payload:raw,secret:env.MCO_STRIPE_SANDBOX_WEBHOOK_SECRET,timestamp:f.clock()});
  const send=body=>fetch(server.url,{method:'POST',headers:{'stripe-signature':signature,'content-type':'application/json'},body});
  assert.equal((await send(raw+' ')).status,400);assert.equal(readCalls,0);
  let r=await send(raw);assert.equal(r.status,200);assert.equal((await r.json()).decision,'sandbox-settlement-review');
  r=await send(raw);assert.equal(r.status,200);assert.equal((await r.json()).decision,'duplicate-event-no-op');
  assert.deepEqual(await f.evidence(),{attempts:1,receipts:1,candidates:1,booking_payments:0,outbox:0,booking_state:'held'});
 }finally{await server.close();await f.close();await rm(f.dir,{recursive:true,force:true});}
});
