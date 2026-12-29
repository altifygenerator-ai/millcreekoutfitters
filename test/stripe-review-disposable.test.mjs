import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';

const sql=fs.readFileSync('docs/sql/stripe-review-disposable.sql','utf8');
test('Stripe hold and payment attempt transaction - disposable only',async ctx=>{
  const db=new PGlite({extensions:{btree_gist}});
  let rolledBack=false;
  const q=async(s,p=[]) => (await db.query(s,p)).rows[0];
  async function fails(fn,re){
    await db.exec('savepoint expect_failure');
    try{await assert.rejects(fn,re);}
    finally{await db.exec('rollback to savepoint expect_failure; release savepoint expect_failure');}
  }
  const account='acct_fixture',mode=false;
  const owner=randomUUID(),employee=randomUUID(),customer=randomUUID();
  const resources=Array.from({length:9},()=>randomUUID());
  const hold=async(resource,source='website')=>{
    const items=[{resource_id:resource,starts_at:'2090-06-01 15:00-05',ends_at:'2090-06-03 11:00-05'}];
    const row=await q('select public.mc_create_hold($1::uuid,$2::uuid,$3::jsonb,$4::text,$5::uuid) id',
      [randomUUID(),customer,JSON.stringify(items),source,owner]);
    await q('select public.mc_set_booking_terms($1::uuid,$2::uuid,0,5000)',[row.id,owner]);
    return row.id;
  };
  const reserve=(x,over={})=>{
    const a={attempt:x.attempt,booking:x.booking,actor:owner,account,mode,reviewed:true,
      expiry:x.expiry,localUntil:x.localUntil,...over};
    return q('select pg_temp.mc_stripe_review_reserve($1::uuid,$2::uuid,$3::uuid,$4::text,$5::boolean,$6::boolean,$7::timestamptz,$8::timestamptz) id',
      [a.attempt,a.booking,a.actor,a.account,a.mode,a.reviewed,a.expiry,a.localUntil]);
  };
  const begin=(attempt)=>q('select pg_temp.mc_stripe_review_begin($1::uuid,$2::text,$3::boolean) result',[attempt,account,mode]);
  const bind=(attempt,session)=>q('select pg_temp.mc_stripe_review_bind($1::uuid,$2::text,$3::boolean,$4::text) result',[attempt,account,mode,session]);
  const fresh=(booking,tag)=>({booking,attempt:randomUUID(),session:'cs_test_'+tag,pi:'pi_'+tag,charge:'ch_'+tag,
    event:'evt_'+tag,expiry:window.expiry,localUntil:window.local_until});
  let window;
  const receipt=(x,over={})=>{
    const a={account,mode,event:x.event,type:'checkout.session.completed',attempt:x.attempt,session:x.session,
      pi:x.pi,charge:x.charge,amount:5000,currency:'usd',eventAt:window.event_at,
      verified:true,capture:true,...over};
    return q('select pg_temp.mc_stripe_review_receive($1::text,$2::boolean,$3::text,$4::text,$5::uuid,$6::text,$7::text,$8::text,$9::bigint,$10::text,$11::timestamptz,$12::boolean,$13::boolean) result',
      [a.account,a.mode,a.event,a.type,a.attempt,a.session,a.pi,a.charge,a.amount,a.currency,a.eventAt,a.verified,a.capture]);
  };
  const count=async(table)=>Number((await q('select count(*) n from '+table)).n);
  const open=async x=>{
    await reserve(x);
    assert.equal((await begin(x.attempt)).result,'fixture-create-review');
    assert.equal((await bind(x.attempt,x.session)).result,'fixture-session-bound');
  };
  try{
    await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;create schema auth;create table auth.users(id uuid primary key);set search_path=public,extensions;');
    for(const f of fs.readdirSync('supabase/migrations').sort())
      await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
    await ctx.test('not executable without explicit empty disposable fixture marker',async()=>{
      await assert.rejects(db.exec(sql),/empty disposable Stripe review fixture required/);
      assert.equal((await q("select to_regclass('pg_temp.mc_stripe_review_attempts') rel")).rel,null);
    });
    await db.exec("begin;set local mco.disposable_stripe_review='isolated-fixture-only';");
    await db.exec(sql);
    await db.query('insert into auth.users values($1),($2)',[owner,employee]);
    await db.query("insert into public.mc_staff values($1,'owner',true),($2,'employee',true)",[owner,employee]);
    await db.query("insert into public.mc_customers(id,name,email) values($1,'Fixture','fixture@example.invalid')",[customer]);
    for(let i=0;i<resources.length;i++)
      await db.query("insert into public.mc_resources(id,name,kind,billing,rate_cents) values($1,$2,'cabin','night',10000)",[resources[i],'Synthetic cabin '+i]);
    window=await q("select (date_trunc('second',clock_timestamp())+interval '32 minutes')::text expiry,(date_trunc('second',clock_timestamp())+interval '35 minutes')::text local_until,date_trunc('second',clock_timestamp())::text event_at,(date_trunc('second',clock_timestamp())+interval '15 minutes')::text short_until");
    let x;

    await ctx.test('ordinary hold remains 15 minutes and fixture checkout needs an approved covering window',async()=>{
      const b=await hold(resources[0]);x=fresh(b,'first');
      const duration=await q('select extract(epoch from hold_until-clock_timestamp())::int seconds from public.mc_bookings where id=$1',[b]);
      assert.ok(Number(duration.seconds)>840&&Number(duration.seconds)<=900);
      await fails(()=>reserve(x,{reviewed:false}),/explicit reviewed attempt required/);
      await fails(()=>reserve(x,{actor:employee}),/staff permission required/);
      await fails(()=>reserve(x,{mode:true}),/isolated fixture account required/);
      await fails(()=>reserve(x,{account:'acct_other'}),/isolated fixture account required/);
      await fails(()=>reserve(x,{localUntil:window.short_until}),/reviewed hold does not cover Checkout window/);
      await fails(()=>reserve(x,{expiry:window.short_until}),/reviewed hold does not cover Checkout window/);
      assert.equal(await count('pg_temp.mc_stripe_review_attempts'),0);
      assert.equal((await reserve(x)).id,x.attempt);
      assert.equal((await reserve(x)).id,x.attempt);
      assert.equal((await q('select hold_until::text date from public.mc_bookings where id=$1',[b])).date,x.localUntil);
      const a=await q('select amount_cents,currency,status,idempotency_key from pg_temp.mc_stripe_review_attempts where id=$1',[x.attempt]);
      assert.equal(Number(a.amount_cents),5000);assert.equal(a.currency,'usd');assert.equal(a.status,'prepared');
      assert.ok(a.idempotency_key.endsWith(x.attempt));
      await fails(()=>reserve({...x,attempt:randomUUID()}),/unresolved booking payment attempt/);
      await fails(()=>reserve(x,{expiry:window.short_until}),/attempt key conflict/);
      // Actual original overlap exclusion rule remains active with the extended hold.
      await fails(()=>hold(resources[0]),/exclusion constraint/);
    });
    await ctx.test('no browser or runtime role was granted review functions',async()=>{
      for(const role of ['anon','authenticated','service_role']){
        await db.exec('set role '+role);
        try{
          await fails(()=>begin(x.attempt),/permission denied/);
        }finally{await db.exec('reset role');}
      }
    });
    await ctx.test('stable attempt and exact session binding reject second request and conflicts',async()=>{
      assert.equal((await begin(x.attempt)).result,'fixture-create-review');
      assert.equal((await begin(x.attempt)).result,'reconcile-existing-attempt');
      await fails(()=>bind(x.attempt,'cs_live_fixture'),/invalid fixture session/);
      assert.equal((await bind(x.attempt,x.session)).result,'fixture-session-bound');
      assert.equal((await bind(x.attempt,x.session)).result,'existing-session-no-op');
      await fails(()=>bind(x.attempt,'cs_test_replacement'),/session binding conflict/);
      assert.equal((await begin(x.attempt)).result,'reconcile-existing-attempt');
    });
    await ctx.test('capture and receipt are atomic and review-only, including rollback retry',async()=>{
      await fails(()=>receipt(x,{verified:false}),/verified fixture event required/);
      await fails(()=>receipt(x,{account:'acct_other'}),/isolated fixture account required/);
      await db.exec('savepoint review_atomic');
      assert.equal((await receipt(x)).result,'eligible-ledger-review');
      assert.equal(await count('pg_temp.mc_stripe_review_receipts'),1);
      assert.equal(await count('pg_temp.mc_stripe_review_candidates'),1);
      await db.exec('rollback to savepoint review_atomic; release savepoint review_atomic');
      assert.equal(await count('pg_temp.mc_stripe_review_receipts'),0);
      assert.equal(await count('pg_temp.mc_stripe_review_candidates'),0);
      assert.equal((await receipt(x)).result,'eligible-ledger-review');
      assert.equal((await q('select state from public.mc_bookings where id=$1',[x.booking])).state,'held');
      assert.equal(await count('public.mc_payments'),0);
      assert.equal(await count('public.mc_payment_events'),0);
      assert.equal(await count('public.mc_outbox'),0);
    });
    await ctx.test('one event ID plus one exact provider capture; older failure cannot clear it',async()=>{
      assert.equal((await receipt(x)).result,'duplicate-event-no-op');
      await fails(()=>receipt(x,{amount:6000}),/event receipt conflict/);
      assert.equal((await receipt(x,{event:'evt_async',type:'checkout.session.async_payment_succeeded'})).result,'duplicate-capture-no-op');
      assert.equal((await receipt(x,{event:'evt_oldfailure',type:'checkout.session.async_payment_failed',capture:false})).result,'nonpaid-or-unsupported-event-review');
      assert.equal(await count('pg_temp.mc_stripe_review_candidates'),1);
      assert.equal((await q('select status from pg_temp.mc_stripe_review_attempts where id=$1',[x.attempt])).status,'capture_review');
      assert.equal((await receipt(x,{event:'evt_conflict',pi:'pi_other',charge:'ch_other'})).result,'conflicting-capture-review');
      assert.equal(await count('pg_temp.mc_stripe_review_candidates'),1);
    });
    await ctx.test('provider capture cannot bind across attempts; no imported or ambiguous native booking charge',async()=>{
      const other=fresh(await hold(resources[1]),'other');await open(other);
      assert.equal((await receipt(other,{pi:x.pi,charge:x.charge})).result,'provider-payment-already-bound-review');
      assert.equal(await count('pg_temp.mc_stripe_review_candidates'),1);
      const peek=fresh(await hold(resources[2],'peek'),'peek');
      await fails(()=>reserve(peek),/native held deposit not eligible/);
      const imported=fresh(await hold(resources[3],'website'),'imported');
      await db.query("insert into public.mc_import_records(provider,entity_kind,external_id,payload,local_id) values('peek','booking','fixture-import','{}',$1)",[imported.booking]);
      await fails(()=>reserve(imported),/native held deposit not eligible/);
    });
    await ctx.test('late captured funds retain review without rebooking, refund or reclaiming replaced inventory',async()=>{
      const late=fresh(await hold(resources[4]),'late');await open(late);
      // Simulate elapsed time only inside this synthetic transaction.
      await db.query("update public.mc_bookings set hold_until=clock_timestamp()-interval '1 minute' where id=$1",[late.booking]);
      await q('select public.mc_expire_holds() n');
      const replacement=await hold(resources[4]);
      assert.equal((await receipt(late)).result,'late-capture-review');
      assert.equal((await q('select state from public.mc_bookings where id=$1',[late.booking])).state,'expired');
      assert.equal((await q('select state from public.mc_bookings where id=$1',[replacement])).state,'held');
      assert.equal((await q('select active from public.mc_allocations where booking_id=$1',[late.booking])).active,false);
      assert.equal((await q('select active from public.mc_allocations where booking_id=$1',[replacement])).active,true);
      assert.equal((await q('select disposition from pg_temp.mc_stripe_review_candidates where attempt_id=$1',[late.attempt])).disposition,'late-capture-review');
      assert.equal(await count('public.mc_payments'),0);
      assert.equal(await count('public.mc_refunds'),0);
      assert.equal(await count('public.mc_outbox'),0);
    });
    await ctx.test('changed terms and malformed evidence stay review-only, no second attempt',async()=>{
      const changed=fresh(await hold(resources[5]),'changed');
      await reserve(changed);
      // Current production terms function is unaware of this test-only ledger.
      // The future transaction must guard it; here the snapshot comparison stops creation.
      await q('select public.mc_set_booking_terms($1::uuid,$2::uuid,0,7000)',[changed.booking,owner]);
      assert.equal((await begin(changed.attempt)).result,'manual-review-no-create');
      await fails(()=>reserve({...changed,attempt:randomUUID()}),/unresolved booking payment attempt/);
      const mismatch=fresh(await hold(resources[6]),'mismatch');await open(mismatch);
      const prior=await count('pg_temp.mc_stripe_review_candidates');
      assert.equal((await receipt(mismatch,{amount:4999})).result,'payment-evidence-mismatch-review');
      assert.equal(await count('pg_temp.mc_stripe_review_candidates'),prior);
      assert.equal((await receipt(mismatch,{event:'evt_malformed',session:'cs_test_unbound'})).result,'unbound-event-review');
      assert.equal(await count('pg_temp.mc_stripe_review_candidates'),prior);
      // An exact later captured event remains manual review because prior evidence was conflicting.
      assert.equal((await receipt(mismatch,{event:'evt_mismatch_later'})).result,'changed-booking-review');
      assert.equal(await count('pg_temp.mc_stripe_review_candidates'),prior+1);
    });
    await ctx.test('entire synthetic transaction rolls back, including source rows, attempt/receipt/candidates',async()=>{
      await db.exec('rollback');rolledBack=true;
      for(const table of ['mc_bookings','mc_allocations','mc_staff','mc_resources','mc_customers','mc_payments','mc_payment_events','mc_refunds','mc_outbox','mc_import_records'])
        assert.equal(await count('public.'+table),0,table);
      for(const name of ['mc_stripe_review_attempts','mc_stripe_review_receipts','mc_stripe_review_candidates'])
        assert.equal((await q("select to_regclass('pg_temp.'||$1) rel",[name])).rel,null);
    });
  }finally{
    if(!rolledBack){try{await db.exec('rollback');}catch{}}
    await db.close();
  }
});
