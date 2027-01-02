import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import Stripe from 'stripe';
import {sandboxAdapter} from '../lib/stripe-sandbox-adapter.mjs';
import {durableFixtureStore} from '../lib/stripe-durable-store-review.mjs';
import {nativeLodgingFixtureReader} from '../lib/stripe-native-snapshot-review.mjs';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {inspectExactRateSource,fingerprintExactRatePlan,prepareExactOptionQuoteReview,verifyExactOptionQuoteReview} from '../lib/exact-option-quote-review.mjs';

test('persist exact reviewed quote and isolated native lodging hold',async ctx=>{
 const db=new PGlite({extensions:{btree_gist}});
 const q=async(s,p=[]) => (await db.query(s,p)).rows[0];
 const fail=async(fn,re)=>{
  await db.exec('savepoint fail_test');
  try{await assert.rejects(fn,re);}
  finally{await db.exec('rollback to savepoint fail_test;release savepoint fail_test');}
 };
 const owner=randomUUID(), manager=randomUUID(), employee=randomUUID(), customer=randomUUID(), room=randomUUID();
 const id=randomUUID(), other=randomUUID(), stale=randomUUID(), drift=randomUUID();
 const iso=d=>new Date(d).toISOString();
 const day=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d));
 const now=Date.now(), captured=iso(now-1000), date=day(now);
 const startDay=day(now+20*86400000),endDay=day(now+22*86400000);
 const sql=fs.readFileSync('docs/sql/exact-quote-hold-review.sql','utf8');
 const bind=(key,actor=manager)=>q('select mco_quote_review.bind_hold($1,$2) id',[key,actor]);
 const count=async(table)=>Number((await q('select count(*) n from '+table)).n);
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;create schema auth;create table auth.users(id uuid primary key);set search_path=public,extensions;');
  for(const f of fs.readdirSync('supabase/migrations').sort()) await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
  await assert.rejects(db.exec(sql),/empty disposable quote fixture required/);
  await db.exec("begin;set local mco.disposable_exact_hold='isolated-fixture-only';");
  await db.exec(sql);
  await db.exec("set local mco.stripe_durable_fixture='isolated-db-only';");
  await db.exec(fs.readFileSync("docs/sql/stripe-durable-store-review.sql","utf8"));
  await db.query("insert into auth.users values($1),($2),($3)",[owner,manager,employee]);
  await db.query("insert into public.mc_staff values($1,'owner',true),($2,'manager',true),($3,'employee',true)",[owner,manager,employee]);
  await db.query("insert into public.mc_customers(id,name,email) values($1,'Fixture','fixture@example.invalid')",[customer]);
  await db.query("insert into public.mc_resources(id,name,kind,billing,rate_cents,capacity,turnaround_minutes) values($1,'Fixture cabin','cabin','night',9999,4,60)",[room]);
  await db.query("insert into mco_quote_review.named_resource values($1,'fixture-cabin')",[room]);
  const s=await q("select ($1::date+time '15:00') at time zone 'America/Chicago' s,($2::date+time '11:00') at time zone 'America/Chicago' e",[startDay,endDay]);
  const start=iso(s.s),end=iso(s.e);
  const input={context:{mode:'isolated-review',nativeOwnershipVerified:true,importMatches:0},now:iso(now),
   source:{manifest:{complete:true,expectedRows:1,snapshotDate:date,capturedAt:captured},rows:[{provider:'peek',entity_kind:'rate',state:'staged',external_id:'fixture-row',
    payload:{snapshot_date:date,source_file:'live-price-matrix.csv',raw:{product:'Fixture Lodging',duration:'2 Nights',option:'Synthetic cabin',price_usd:'123.45',deposit_usd_as_displayed:'30.10'}}}]},
   plan:{version:'fixture-version',revision:1,sourceHash:'',currency:'USD',effectiveFrom:startDay,effectiveUntil:endDay,
    terms:{reference:'terms-v1',feePolicy:'no-additional-fees',feePolicyReference:'fees-v1',taxPolicyReference:'tax-v1',depositPolicy:'deposit-v1',refundPolicy:'refund-v1',paymentPolicy:'payment-v1',securityPolicy:'security-v1',capacityPolicy:'capacity-v1',durationPolicy:'duration-v1',
     taxes:[{id:'tax-a',rateBps:750,rounding:'half-up-per-line'},{id:'tax-b',rateBps:125,rounding:'half-up-per-line'}]},
    rules:[{id:'room',product:'Fixture Lodging',duration:'2 Nights',option:'Synthetic cabin',role:'primary',contract:'reviewed-exclusive',
     durationSpec:{unit:'night',count:2,startTimes:['15:00'],endTimes:['11:00']},chargeBasis:'whole-option',depositBasis:'whole-option',depositMode:'booking-payment',taxIds:['tax-a','tax-b'],minimumQuantity:1,maximumQuantity:1,requirements:[{group:'fixture-cabin',kind:'cabin',perQuantity:1,countGuests:true,minGuests:1,maxGuests:4}],allowedAddons:[],requiredAddons:[],quantityMode:'primary-units'}]},
   inventory:{complete:true,reconciled:true,verifiedAt:captured,resources:[{id:room,kind:'cabin',group:'fixture-cabin',capacity:4,turnaroundMinutes:60,active:true,identityVerified:true,exclusive:true}],occupied:[]},
   selections:[{lineId:'room-a',ruleId:'room',product:'Fixture Lodging',duration:'2 Nights',option:'Synthetic cabin',quantity:1,parentLineId:null,startsAt:start,endsAt:end,participants:2,allocations:[{resourceId:room,requirementIndex:0,guests:2}]}]};
  input.plan.sourceHash=inspectExactRateSource(input.source,input.now).sourceHash;
  input.plan.approval={reference:'fixture-owner',approvedAt:captured,planHash:fingerprintExactRatePlan(input.plan)};
  const quote=prepareExactOptionQuoteReview(input);
  assert.equal(quote.decision,'exact-option-pricing-review',JSON.stringify(quote));
  assert.equal(verifyExactOptionQuoteReview(quote,input).decision,'immutable-quote-review-matches');
  assert.equal(quote.snapshot.totals.priceCents,12345);
  await db.query("insert into mco_quote_review.plan values($1,$2,$3,$4,$5,$6,true)",[input.plan.approval.planHash,input.plan.sourceHash,input.plan.version,1,'fixture-owner',owner]);
  for(const key of [id,other,stale,drift])
   await db.query("insert into mco_quote_review.quote values($1,$2,$3,$4,$5,$6,$7)",[key,quote.quoteHash,input.plan.approval.planHash,customer,JSON.stringify(quote.snapshot),key===stale?iso(now-20*60000):captured,captured]);
  await ctx.test('fixture denies browser/runtime and employee access, stale approval and inventory drift',async()=>{
   for(const role of ['anon','authenticated','service_role']){
    await db.exec('set role '+role);try{await fail(()=>bind(id),/permission denied/);}finally{await db.exec('reset role');}
   }
   await fail(()=>bind(id,employee),/manager required/);
   await fail(()=>bind(stale),/stale or drifted approval/);
   await db.exec("update mco_quote_review.plan set active=false");
   await fail(()=>bind(id),/query returned no rows/);
   await db.exec("update mco_quote_review.plan set active=true");
   await db.query("update public.mc_resources set turnaround_minutes=30 where id=$1",[room]);
   await fail(()=>bind(drift),/named resource evidence drift/);
   await db.query("update public.mc_resources set turnaround_minutes=60 where id=$1",[room]);
   assert.equal(await count('public.mc_bookings'),0);
  });
  let booking;
  await ctx.test('bound exact amount, separate taxes and deposit; not legacy nightly total',async()=>{
   booking=(await bind(id)).id;
   const b=await q('select * from public.mc_bookings where id=$1',[booking]);
   assert.equal(Number(b.subtotal_cents),12345);
   assert.equal(Number(b.tax_cents),quote.snapshot.totals.taxCents);
   assert.equal(Number(b.deposit_cents),3010);
   assert.equal(b.state,'held');
   const a=await q('select * from public.mc_allocations where booking_id=$1',[booking]);
   assert.equal(Number(a.price_cents),12345);
   assert.deepEqual(a.rate_snapshot,quote.snapshot);
   assert.equal(a.blocked_until.toISOString(),quote.snapshot.lines[0].allocations[0].blockedUntil);
   assert.equal((await bind(id)).id,booking);
   await fail(()=>bind(id,owner),/bound hold requires review/);
   await fail(()=>bind(other),/exclusion constraint/);
   assert.equal(await count('public.mc_bookings'),1);assert.equal(await count('mco_quote_review.binding'),1);
  });
  await db.exec('commit');
  await ctx.test('native SQL + durable attempt + signed Stripe SDK: complete isolated checkout review; 15m hold refuses Checkout',async()=>{
   const reader=nativeLodgingFixtureReader({fixtureOnly:true}),clock=()=>Math.floor(Date.now()/1000);
   const store=durableFixtureStore({db,loadSnapshot:reader,clock,fixtureOnly:true});
   const attemptId=randomUUID(),accountId='acct_fixture',expiresAt=clock()+1950;
   const request={bookingId:booking,attemptId,accountId,purpose:'deposit',expiresAt,integrationIdentifier:'mco-booking-sandbox-AbCdEfGh'};
   const read=()=>db.transaction(t=>reader(t,{bookingId:booking,attemptId}));
   const original=(await q('select hold_until from public.mc_bookings where id=$1',[booking])).hold_until;
   const snap=await read();
   assert.ok(snap);assert.equal(snap.termsHash,quote.quoteHash);assert.equal(snap.booking.deposit_cents,3010);
   assert.equal(await store.prepare(request),null);
   assert.equal(await count('mco_stripe_review.attempts'),0);
   // Explicit synthetic long-window scenario, NOT an approved operational policy.
   // No application code extends a hold. Restore the original test rows afterwards.
   const longer=new Date((expiresAt+120)*1000);
   await db.transaction(async t=>{
    await t.query('update public.mc_bookings set hold_until=$2 where id=$1',[booking,longer]);
    await t.query('update mco_quote_review.binding set expires_at=$2 where booking_id=$1',[booking,longer]);
   });
   const a=await store.prepare(request);assert.equal(a.amount_cents,3010);
   // Only cryptographic SDK operations are real; every provider network method
   // is a deterministic mock, and no live/sandbox account is accessed.
   const env={MCO_STRIPE_SANDBOX_REVIEW:'true',VERCEL_ENV:'preview',MCO_STRIPE_MODE:'sandbox',MCO_STRIPE_SANDBOX_ACCOUNT:accountId,
    MCO_STRIPE_SANDBOX_KEY:'rk_test_'+'Fixture'.repeat(4),MCO_STRIPE_SANDBOX_WEBHOOK_SECRET:'whsec_'+'Fixture'.repeat(4),
    MCO_STRIPE_SANDBOX_RETURN_ORIGIN:'https://millcreekoutfitters-test-hometown-webs-projects.vercel.app'};
   const sdk=new Stripe(env.MCO_STRIPE_SANDBOX_KEY,{apiVersion:'2026-12-16.endive',maxNetworkRetries:0});
   let createCalls=0, sessionReads=0, session, intent, charge;
   const client={
    webhooks:sdk.webhooks,accounts:{retrieve:async()=>({object:'account',id:accountId})},
    checkout:{sessions:{create:async(p,opts)=>{
     createCalls++;
     assert.equal(p.line_items[0].price_data.unit_amount,3010);
     assert.equal(p.client_reference_id,booking);
     assert.deepEqual(p.metadata,{mco_attempt_id:attemptId,mco_booking_id:booking,mco_snapshot:a.requestHash});
     assert.equal(opts.idempotencyKey,'mco-booking-checkout-v1:'+accountId+':'+attemptId);
     session={id:'cs_test_native_fixture',object:'checkout.session',livemode:false,mode:'payment',client_reference_id:p.client_reference_id,
      metadata:p.metadata,currency:'usd',amount_total:p.line_items[0].price_data.unit_amount,expires_at:p.expires_at,status:'open',payment_status:'unpaid',
      url:'https://checkout.stripe.com/c/pay/cs_test_native_fixture'};
     return session;
    },retrieve:async id=>{assert.equal(id,session.id);sessionReads++;return session;}}},
    paymentIntents:{retrieve:async id=>{assert.equal(id,intent.id);return intent;}},
    charges:{retrieve:async id=>{assert.equal(id,charge.id);return charge;}}
   };
   const adapter=sandboxAdapter({env,store,clock,clientFactory:()=>client});
   const outcomes=await Promise.all([adapter.createCheckout(attemptId),adapter.createCheckout(attemptId)]);
   assert.equal(outcomes.filter(x=>x.decision==='sandbox-session-bound').length,1,JSON.stringify(outcomes));
   assert.equal(createCalls,1);
   assert.equal((await q('select status,session_id from mco_stripe_review.attempts where id=$1',[attemptId])).status,'open');
   session={...session,status:'complete',payment_status:'paid',payment_intent:'pi_native'};
   intent={id:'pi_native',object:'payment_intent',livemode:false,status:'succeeded',currency:'usd',amount:3010,amount_received:3010,metadata:session.metadata,review:null,latest_charge:'ch_native'};
   charge={id:'ch_native',object:'charge',livemode:false,payment_intent:'pi_native',status:'succeeded',paid:true,captured:true,amount:3010,amount_captured:3010,currency:'usd',amount_refunded:0,refunded:false,disputed:false,review:null};
   const signed=(eventId)=>{
    const raw=Buffer.from(JSON.stringify({id:eventId,type:'checkout.session.completed',livemode:false,created:clock(),data:{object:session}}));
    const sig=sdk.webhooks.generateTestHeaderString({payload:raw.toString(),secret:env.MCO_STRIPE_SANDBOX_WEBHOOK_SECRET,timestamp:clock()});
    return {raw,sig};
   };
   const submit=async eventId=>{const {raw,sig}=signed(eventId);return adapter.reviewWebhook(raw,sig);};
   const tampered=signed('evt_tampered');
   assert.equal((await adapter.reviewWebhook(Buffer.concat([tampered.raw,Buffer.from(' ')]),tampered.sig)).decision,'blocked');
   assert.equal(sessionReads,0);
   // Any linked external provenance or actual local payment prevents eligibility.
   const importId=randomUUID();
   await db.query("insert into public.mc_import_records(id,provider,entity_kind,external_id,payload,local_id) values($1,'peek','booking','fixture-native-conflict','{}',$2)",[importId,booking]);
   assert.equal(await read(),null);
   await db.query('delete from public.mc_import_records where id=$1',[importId]);
   const paymentId=randomUUID();
   await db.query("insert into public.mc_payments(id,booking_id,provider,external_id,amount_cents,state) values($1,$2,'stripe','pi_native_conflict',3010,'pending')",[paymentId,booking]);
   assert.equal(await read(),null);
   await db.query('delete from public.mc_payments where id=$1',[paymentId]);
   await db.query('update public.mc_resources set active=false where id=$1',[room]);
   assert.equal(await read(),null);
   await db.query('update public.mc_resources set active=true where id=$1',[room]);
   await db.query('update public.mc_bookings set deposit_cents=7000 where id=$1',[booking]);
   assert.equal(await read(),null);
   await db.query('update public.mc_bookings set deposit_cents=3010 where id=$1',[booking]);
   assert.equal((await store.loadEventReview({accountId,attemptId,eventId:'evt_native',sessionId:'cs_test_native_fixture'})).snapshot.termsHash,quote.quoteHash);
   const saleId=(await q("insert into public.mc_sales(state) values('draft') returning id")).id;
   const unrelated=(await q("insert into public.mc_payments(sale_id,provider,external_id,amount_cents,state) values($1,'stripe','pi_native',3010,'pending') returning id",[saleId])).id;
   assert.notEqual((await submit('evt_conflicting_native')).decision,'sandbox-settlement-review');
   assert.equal(await count('mco_stripe_review.candidates'),0);
   await db.query('delete from public.mc_payments where id=$1',[unrelated]);
   await db.query('delete from public.mc_sales where id=$1',[saleId]);
   const saved=await submit('evt_native');
   assert.equal(saved.decision,'sandbox-settlement-review',JSON.stringify(saved));
   assert.equal(saved.paymentCandidate.amount_cents,3010);
   assert.equal((await submit('evt_native')).decision,'duplicate-event-no-op');
   assert.notEqual((await submit('evt_native_second')).decision,'sandbox-settlement-review');
   assert.equal(createCalls,1);
   assert.equal(await count('mco_stripe_review.receipts'),3);
   assert.equal(await count('mco_stripe_review.candidates'),1);
   assert.equal(await count('public.mc_payments'),0);
   assert.equal(await count('public.mc_outbox'),0);
   assert.equal((await q('select state from public.mc_bookings where id=$1',[booking])).state,'held');
   await db.transaction(async t=>{
    await t.query('delete from mco_stripe_review.candidates where attempt_id=$1',[attemptId]);
    await t.query('delete from mco_stripe_review.receipts where attempt_id=$1',[attemptId]);
    await t.query('delete from mco_stripe_review.attempts where id=$1',[attemptId]);
    await t.query('update public.mc_bookings set hold_until=$2 where id=$1',[booking,original]);
    await t.query('update mco_quote_review.binding set expires_at=$2 where booking_id=$1',[booking,original]);
   });
  });
  await ctx.test('persisted snapshot survives commit, exact retry cannot extend expiry',async()=>{
   await db.exec("begin;set local mco.disposable_exact_hold='isolated-fixture-only';");
   const stored=await q('select * from mco_quote_review.binding where quote_id=$1',[id]);
   assert.equal(stored.booking_id,booking);assert.equal(stored.quote_hash,quote.quoteHash);assert.deepEqual(stored.exact_snapshot,quote.snapshot);
   assert.equal((await bind(id)).id,booking);
   const retry=await q('select hold_until from public.mc_bookings where id=$1',[booking]);
   assert.equal(retry.hold_until.toISOString(),stored.expires_at.toISOString());
   await db.exec('savepoint change_terms');
   await db.query('select public.mc_set_booking_terms($1,$2,0,100)',[booking,manager]);
   await fail(()=>bind(id),/bound hold requires review/);
   await db.exec('rollback to savepoint change_terms;release savepoint change_terms');
   await db.query("update public.mc_bookings set hold_until=clock_timestamp()-interval '1 minute' where id=$1",[booking]);
   await fail(()=>bind(id),/bound hold requires review/);
   await db.query('select public.mc_expire_holds()');
   assert.equal((await q('select state from public.mc_bookings where id=$1',[booking])).state,'expired');
   assert.equal((await q('select active from public.mc_allocations where booking_id=$1',[booking])).active,false);
   const replacement=(await bind(other)).id;assert.notEqual(replacement,booking);
   await fail(()=>bind(id),/bound hold requires review/);
   assert.equal(await count('public.mc_payments'),0);assert.equal(await count('public.mc_outbox'),0);assert.equal(await count('public.mc_insurance'),0);
   await db.exec('rollback');
  });
 }finally{await db.close();}
});
