// Local synthetic review harness only. NEVER import from an application route.
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readFile, readdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, randomInt } from 'node:crypto';
import assert from 'node:assert/strict';
import { inspectExactRateSource, fingerprintExactRatePlan, prepareExactOptionQuoteReview, verifyExactOptionQuoteReview } from './exact-option-quote-review.mjs';
import { durableFixtureStore, MILL_CREEK_TEST_ACCOUNT } from './stripe-durable-store-review.mjs';
import { nativeLodgingFixtureReader } from './stripe-native-snapshot-review.mjs';

const file=(path)=>new URL('../'+path,import.meta.url);
const clock=()=>Math.floor(Date.now()/1000);
const suffix=()=>Array.from({length:8},()=>String.fromCharCode(65+randomInt(26))).join('');
export async function createLocalStripeFixture({accountId, fixtureOnly}={}){
 if(fixtureOnly!==true||!['acct_fixture',MILL_CREEK_TEST_ACCOUNT].includes(accountId))throw Error('isolated test account required');
 // Always allocate our own empty private filesystem DB, never accept a URL/path.
 const dir=await mkdtemp(join(tmpdir(),'mco-stripe-local-'));
 const db=new PGlite(dir,{extensions:{btree_gist}});
 const q=async(s,p=[]) => (await db.query(s,p)).rows[0];
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;create schema auth;create table auth.users(id uuid primary key);set search_path=public,extensions;');
  for(const f of (await readdir(file('supabase/migrations'))).sort())await db.exec(await readFile(file('supabase/migrations/'+f),'utf8'));
  await db.exec("begin;set local mco.disposable_exact_hold='isolated-fixture-only';");
  await db.exec(await readFile(file('docs/sql/exact-quote-hold-review.sql'),'utf8'));
  await db.exec("set local mco.stripe_durable_fixture='isolated-db-only';");
  // Only the exact allowlisted sandbox identifier replaces the fixture literal.
  await db.exec((await readFile(file('docs/sql/stripe-durable-store-review.sql'),'utf8')).replaceAll("'acct_fixture'","'"+accountId+"'"));
  const owner=randomUUID(),manager=randomUUID(),customer=randomUUID(),room=randomUUID(),id=randomUUID();
  const iso=d=>new Date(d).toISOString();
  const day=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d));
  const now=Date.now(),captured=iso(now-1000),date=day(now),startDay=day(now+20*86400000),endDay=day(now+22*86400000);
  await db.query("insert into auth.users values($1),($2)",[owner,manager]);
  await db.query("insert into public.mc_staff values($1,'owner',true),($2,'manager',true)",[owner,manager]);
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
  for(const key of [id])
   await db.query("insert into mco_quote_review.quote values($1,$2,$3,$4,$5,$6,$7)",[key,quote.quoteHash,input.plan.approval.planHash,customer,JSON.stringify(quote.snapshot),captured,captured]);
  const bookingId=(await q('select mco_quote_review.bind_hold($1,$2) id',[id,manager])).id;
  await db.exec('commit');
  const store=durableFixtureStore({db,loadSnapshot:nativeLodgingFixtureReader({fixtureOnly:true}),clock,fixtureOnly:true,accountId});
  const attemptId=randomUUID(),expiresAt=clock()+1950;
  const request={bookingId,attemptId,accountId,purpose:'deposit',expiresAt,integrationIdentifier:'mco-booking-sandbox-'+suffix()};
  // The actual 15-minute business hold is incompatible with Hosted Checkout.
  assert.equal(await store.prepare(request),null);
  // Explicitly synthetic test window ONLY, not an operational policy change.
  const longer=new Date((expiresAt+120)*1000);
  await db.transaction(async t=>{
   await t.query('update public.mc_bookings set hold_until=$2 where id=$1',[bookingId,longer]);
   await t.query('update mco_quote_review.binding set expires_at=$2 where booking_id=$1',[bookingId,longer]);
  });
  const attempt=await store.prepare(request);assert.equal(attempt.amount_cents,3010);
  const evidence=()=>q(`select (select count(*)::int from mco_stripe_review.attempts) attempts,
   (select count(*)::int from mco_stripe_review.receipts) receipts,
   (select count(*)::int from mco_stripe_review.candidates) candidates,
   (select count(*)::int from public.mc_payments) booking_payments,
   (select count(*)::int from public.mc_outbox) outbox,
   (select state from public.mc_bookings where id=$1) booking_state`,[bookingId]);
  return {db,dir,store,attempt,bookingId,evidence,clock,close:()=>db.close()};
 }catch(err){await db.close();throw err;}
}
