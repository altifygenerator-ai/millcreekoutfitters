-- DISPOSABLE PGlite FIXTURE ONLY. Never a hosted migration or runtime RPC.
-- Execute in an explicit local transaction after the existing migrations,
-- before any synthetic fixture rows are inserted. The transaction is rolled back.
do $$
begin
 if current_setting('mco.disposable_stripe_review',true) is distinct from 'isolated-fixture-only'
    or exists(select 1 from public.mc_bookings)
    or exists(select 1 from public.mc_resources)
    or exists(select 1 from public.mc_customers)
    or exists(select 1 from public.mc_staff)
    or exists(select 1 from public.mc_import_records)
    or exists(select 1 from public.mc_payments)
 then raise exception 'empty disposable Stripe review fixture required'; end if;
end $$;

-- Session-private tables intentionally do not reference persistent production data
-- via foreign keys. Functions revalidate the synthetic booking under the actual
-- booking lock. This schema is NOT a durable production ledger.
create temporary table mc_stripe_review_attempts(
 id uuid primary key, booking_id uuid not null, actor_id uuid not null,
 account_id text not null check(account_id='acct_fixture'),
 livemode boolean not null check(not livemode),
 currency text not null check(currency='usd'), amount_cents bigint not null check(amount_cents between 50 and 99999999),
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null, reviewed_hold_until timestamptz not null,
 request_snapshot jsonb not null,
 idempotency_key text not null unique,
 status text not null default 'prepared' check(status in ('prepared','creating','bound','capture_review','manual_review')),
 session_id text unique,
 check(reviewed_hold_until>=expires_at+interval '1 minute')
) on commit drop;
-- Every state here is unresolved: even a captured candidate has not been posted
-- to the real ledger. No second charge attempt can supersede it.
create unique index mc_stripe_review_one_unresolved on mc_stripe_review_attempts(booking_id);

create temporary table mc_stripe_review_receipts(
 account_id text not null check(account_id='acct_fixture'),
 event_id text not null, evidence jsonb not null, decision text not null,
 received_at timestamptz not null default clock_timestamp(),
 primary key(account_id,event_id)
) on commit drop;
create temporary table mc_stripe_review_candidates(
 account_id text not null check(account_id='acct_fixture'),
 payment_intent text not null,
 charge_id text not null unique,
 attempt_id uuid not null unique,
 booking_id uuid not null,
 currency text not null check(currency='usd'),
 amount_cents bigint not null check(amount_cents between 50 and 99999999),
 disposition text not null check(disposition in ('eligible-ledger-review','late-capture-review','changed-booking-review')),
 primary key(account_id,payment_intent)
) on commit drop;

create function pg_temp.mc_stripe_fixture_guard(p_account text,p_livemode boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if current_setting('mco.disposable_stripe_review',true) is distinct from 'isolated-fixture-only'
    or p_account is distinct from 'acct_fixture' or p_livemode is distinct from false
 then raise exception 'isolated fixture account required'; end if;
end $$;

create function pg_temp.mc_stripe_review_snapshot(p_booking uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('booking_id',b.id,'source',b.source,'state',b.state,
  'subtotal_cents',b.subtotal_cents,'tax_cents',b.tax_cents,'deposit_cents',b.deposit_cents,
  'hold_until',b.hold_until,'balance',public.mc_booking_balance(b.id),
  'allocations',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'resource_id',a.resource_id,
   'starts_at',a.starts_at,'ends_at',a.ends_at,'blocked_until',a.blocked_until,'purpose',a.purpose,
   'active',a.active,'price_cents',a.price_cents,'rate_snapshot',a.rate_snapshot) order by a.id)
   from public.mc_allocations a where a.booking_id=b.id),'[]'::jsonb))
 from public.mc_bookings b where b.id=p_booking
$$;

create function pg_temp.mc_stripe_review_native(p_booking uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.mc_bookings b where b.id=p_booking
  and b.source in ('website','phone','walk_in')
  and not exists(select 1 from public.mc_import_records r where r.entity_kind='booking' and r.local_id=b.id))
$$;

create function pg_temp.mc_stripe_review_valid_hold(p_booking uuid)
returns boolean language sql volatile security invoker set search_path='' as $$
 select pg_temp.mc_stripe_review_native(p_booking)
 and exists(select 1 from public.mc_bookings b where b.id=p_booking and b.state='held'
    and b.hold_until>clock_timestamp() and b.tax_cents is not null
    and b.deposit_cents between 50 and 99999999
    and b.deposit_cents<=b.subtotal_cents+b.tax_cents)
 and exists(select 1 from public.mc_allocations a where a.booking_id=p_booking and a.active)
 and not exists(select 1 from public.mc_allocations a where a.booking_id=p_booking and
   (not a.active or a.purpose<>'reservation' or a.starts_at<=clock_timestamp()))
 and not exists(select 1 from public.mc_payments p where p.booking_id=p_booking)
 and not exists(select 1 from public.mc_sales s where s.booking_id=p_booking and s.state='posted')
$$;

-- Reserve exactly one synthetic attempt, before a hypothetical provider request.
-- 32m/35m in tests are reviewed fixture examples, not live policy changes.
-- Existing 15-minute holds are extended ONLY by this fixture function and ONLY
-- before the original hold expires, while the real availability lock is held.
create function pg_temp.mc_stripe_review_reserve(p_attempt uuid,p_booking uuid,p_staff uuid,
 p_account text,p_livemode boolean,p_reviewed boolean,p_expires_at timestamptz,p_reviewed_hold_until timestamptz)
returns uuid language plpgsql security invoker set search_path='' as $$
declare b public.mc_bookings%rowtype; prior pg_temp.mc_stripe_review_attempts%rowtype;
 ts timestamptz; snap jsonb;
begin
 perform pg_temp.mc_stripe_fixture_guard(p_account,p_livemode);
 perform public.mc_require_staff(p_staff,true);
 if p_attempt is null or p_booking is null or p_reviewed is distinct from true
    or p_expires_at is null or p_reviewed_hold_until is null
 then raise exception 'explicit reviewed attempt required'; end if;
 perform pg_advisory_xact_lock(104729,1024);
 select * into prior from pg_temp.mc_stripe_review_attempts where id=p_attempt for update;
 if found then
  if prior.booking_id is distinct from p_booking or prior.actor_id is distinct from p_staff
     or prior.expires_at is distinct from p_expires_at or prior.reviewed_hold_until is distinct from p_reviewed_hold_until
  then raise exception 'attempt key conflict'; end if;
  -- Identifies an existing attempt only; never authorizes another provider create.
  return prior.id;
 end if;
 perform public.mc_expire_holds();
 select * into strict b from public.mc_bookings where id=p_booking for update;
 if exists(select 1 from pg_temp.mc_stripe_review_attempts where booking_id=b.id)
 then raise exception 'unresolved booking payment attempt'; end if;
 if not pg_temp.mc_stripe_review_valid_hold(b.id) then raise exception 'native held deposit not eligible'; end if;
 ts:=clock_timestamp();
 if p_expires_at<ts+interval '30 minutes' or p_expires_at>ts+interval '40 minutes'
    or p_reviewed_hold_until<p_expires_at+interval '1 minute'
    or p_reviewed_hold_until>ts+interval '45 minutes'
    or p_reviewed_hold_until<=b.hold_until
    or exists(select 1 from public.mc_allocations a where a.booking_id=b.id and a.starts_at<=p_reviewed_hold_until)
 then raise exception 'reviewed hold does not cover Checkout window'; end if;
 -- There are no real funds or provider calls here. This particular fixture
 -- requires a first deposit; all existing payments and posted store are refused.
 if (public.mc_booking_balance(b.id)->>'balance_cents')::bigint is distinct from b.subtotal_cents+b.tax_cents
 then raise exception 'deposit balance mismatch'; end if;
 update public.mc_bookings set hold_until=p_reviewed_hold_until where id=b.id;
 snap:=pg_temp.mc_stripe_review_snapshot(b.id);
 insert into pg_temp.mc_stripe_review_attempts(id,booking_id,actor_id,account_id,livemode,currency,
  amount_cents,expires_at,reviewed_hold_until,request_snapshot,idempotency_key)
 values(p_attempt,b.id,p_staff,p_account,p_livemode,'usd',b.deposit_cents,p_expires_at,p_reviewed_hold_until,
  snap,'mco-fixture-checkout-v1:'||p_account||':'||p_attempt::text);
 return p_attempt;
end $$;

-- A real worker must durably commit its attempt before making a request.
-- This simulation intentionally never sends one.
create function pg_temp.mc_stripe_review_begin(p_attempt uuid,p_account text,p_livemode boolean)
returns text language plpgsql security invoker set search_path='' as $$
declare a pg_temp.mc_stripe_review_attempts%rowtype;
begin
 perform pg_temp.mc_stripe_fixture_guard(p_account,p_livemode);
 perform pg_advisory_xact_lock(104729,1024);
 perform public.mc_expire_holds();
 select * into strict a from pg_temp.mc_stripe_review_attempts where id=p_attempt for update;
 if a.status<>'prepared' then return 'reconcile-existing-attempt'; end if;
 perform 1 from public.mc_bookings where id=a.booking_id for update;
 if not pg_temp.mc_stripe_review_valid_hold(a.booking_id)
    or pg_temp.mc_stripe_review_snapshot(a.booking_id) is distinct from a.request_snapshot
    or a.expires_at<clock_timestamp()+interval '30 minutes'
 then
  update pg_temp.mc_stripe_review_attempts set status='manual_review' where id=a.id;
  return 'manual-review-no-create';
 end if;
 update pg_temp.mc_stripe_review_attempts set status='creating' where id=a.id;
 return 'fixture-create-review';
end $$;

-- Bind a simulated provider ID, even if a late creation result needs review.
-- Never replace a previously bound ID or bind it to another local attempt.
create function pg_temp.mc_stripe_review_bind(p_attempt uuid,p_account text,p_livemode boolean,p_session text)
returns text language plpgsql security invoker set search_path='' as $$
declare a pg_temp.mc_stripe_review_attempts%rowtype;
begin
 perform pg_temp.mc_stripe_fixture_guard(p_account,p_livemode);
 if p_session is null or p_session !~ '^cs_test_[A-Za-z0-9_]{1,150}$'
 then raise exception 'invalid fixture session'; end if;
 perform pg_advisory_xact_lock(104729,1024);
 perform public.mc_expire_holds();
 select * into strict a from pg_temp.mc_stripe_review_attempts where id=p_attempt for update;
 if a.session_id is not null then
  if a.session_id<>p_session then raise exception 'session binding conflict'; end if;
  return 'existing-session-no-op';
 end if;
 if a.status<>'creating' then raise exception 'attempt not creating'; end if;
 perform 1 from public.mc_bookings where id=a.booking_id for update;
 if not pg_temp.mc_stripe_review_valid_hold(a.booking_id)
    or pg_temp.mc_stripe_review_snapshot(a.booking_id) is distinct from a.request_snapshot
    or a.expires_at<=clock_timestamp()
 then
  update pg_temp.mc_stripe_review_attempts set session_id=p_session,status='manual_review' where id=a.id;
  return 'late-session-manual-review';
 end if;
 update pg_temp.mc_stripe_review_attempts set session_id=p_session,status='bound' where id=a.id;
 return 'fixture-session-bound';
end $$;

-- One event receipt plus at most one captured-funds review candidate per known
-- attempt and provider intent. All evidence is synthetic: p_verified and
-- p_capture_verified do NOT substitute for signature/Stripe retrieval in a
-- future real server adapter. No payment, booking confirmation, rebooking,
-- provider call, outbox communication or refund is performed here.
create function pg_temp.mc_stripe_review_receive(p_account text,p_livemode boolean,p_event text,p_type text,
 p_attempt uuid,p_session text,p_payment_intent text,p_charge text,p_amount bigint,p_currency text,
 p_event_at timestamptz,p_verified boolean,p_capture_verified boolean)
returns text language plpgsql security invoker set search_path='' as $$
declare a pg_temp.mc_stripe_review_attempts%rowtype; b public.mc_bookings%rowtype;
 r pg_temp.mc_stripe_review_receipts%rowtype; c pg_temp.mc_stripe_review_candidates%rowtype;
 evidence jsonb; outcome text;
begin
 perform pg_temp.mc_stripe_fixture_guard(p_account,p_livemode);
 if p_verified is distinct from true or p_event is null or p_event !~ '^evt_[A-Za-z0-9_]{1,150}$'
    or p_type is null or length(p_type)>100 or p_event_at is null
    or p_event_at>clock_timestamp()+interval '5 minutes'
    or (p_session is not null and length(p_session)>160)
    or (p_payment_intent is not null and length(p_payment_intent)>160)
    or (p_charge is not null and length(p_charge)>160)
    or (p_currency is not null and length(p_currency)>3)
 then raise exception 'verified fixture event required'; end if;
 evidence:=jsonb_build_object('type',p_type,'attempt',p_attempt,'session',p_session,
  'intent',p_payment_intent,'charge',p_charge,'amount',p_amount,'currency',p_currency,
  'event_at',p_event_at,'capture_verified',p_capture_verified);
 perform pg_advisory_xact_lock(104729,1024);
 select * into r from pg_temp.mc_stripe_review_receipts where account_id=p_account and event_id=p_event for update;
 if found then
  if r.evidence is distinct from evidence then raise exception 'event receipt conflict'; end if;
  return 'duplicate-event-no-op';
 end if;
 perform public.mc_expire_holds();
 select * into a from pg_temp.mc_stripe_review_attempts where id=p_attempt for update;
 if not found or a.session_id is null or a.session_id is distinct from p_session then
  outcome:='unbound-event-review';
 elsif p_type not in ('checkout.session.completed','checkout.session.async_payment_succeeded') then
  outcome:='nonpaid-or-unsupported-event-review';
  -- A previously captured candidate cannot be cleared by an older failure.
  if a.status<>'capture_review' then
   update pg_temp.mc_stripe_review_attempts set status='manual_review' where id=a.id;
  end if;
 elsif p_capture_verified is distinct from true
    or p_payment_intent is null or p_payment_intent !~ '^pi_[A-Za-z0-9_]{1,150}$'
    or p_charge is null or p_charge !~ '^ch_[A-Za-z0-9_]{1,150}$'
    or p_event_at<a.created_at-interval '1 minute'
    or p_amount is distinct from a.amount_cents or p_currency is distinct from a.currency
 then
  outcome:='payment-evidence-mismatch-review';
  if a.status<>'capture_review' then
   update pg_temp.mc_stripe_review_attempts set status='manual_review' where id=a.id;
  end if;
 else
  select * into c from pg_temp.mc_stripe_review_candidates where attempt_id=a.id;
  if found then
   if c.account_id=p_account and c.payment_intent=p_payment_intent and c.charge_id=p_charge
      and c.booking_id=a.booking_id and c.amount_cents=p_amount and c.currency=p_currency
   then outcome:='duplicate-capture-no-op';
   else outcome:='conflicting-capture-review'; end if;
  elsif exists(select 1 from pg_temp.mc_stripe_review_candidates where account_id=p_account
      and (payment_intent=p_payment_intent or charge_id=p_charge)) then
   outcome:='provider-payment-already-bound-review';
   update pg_temp.mc_stripe_review_attempts set status='manual_review' where id=a.id;
  else
   select * into strict b from public.mc_bookings where id=a.booking_id for update;
   -- Snapshot and amount must still agree. If expired or inventory released,
   -- keep factual candidate evidence for a human; never re-claim the resource.
   if b.state='expired' or b.hold_until<=clock_timestamp()
      or p_event_at>a.expires_at then
    outcome:='late-capture-review';
   elsif a.status<>'bound' or not pg_temp.mc_stripe_review_valid_hold(b.id)
      or pg_temp.mc_stripe_review_snapshot(b.id) is distinct from a.request_snapshot then
    outcome:='changed-booking-review';
   else
    outcome:='eligible-ledger-review';
   end if;
   insert into pg_temp.mc_stripe_review_candidates(account_id,payment_intent,charge_id,
    attempt_id,booking_id,currency,amount_cents,disposition)
   values(p_account,p_payment_intent,p_charge,a.id,b.id,p_currency,p_amount,outcome);
   update pg_temp.mc_stripe_review_attempts set status='capture_review' where id=a.id;
  end if;
 end if;
 -- Same transaction: failure before receipt insertion also rolls back candidate.
 insert into pg_temp.mc_stripe_review_receipts(account_id,event_id,evidence,decision)
 values(p_account,p_event,evidence,outcome);
 return outcome;
end $$;

-- No app/guest/service-role grants, even in this disposable session.
revoke all on function pg_temp.mc_stripe_fixture_guard(text,boolean),
 pg_temp.mc_stripe_review_snapshot(uuid),pg_temp.mc_stripe_review_native(uuid),
 pg_temp.mc_stripe_review_valid_hold(uuid),
 pg_temp.mc_stripe_review_reserve(uuid,uuid,uuid,text,boolean,boolean,timestamptz,timestamptz),
 pg_temp.mc_stripe_review_begin(uuid,text,boolean),pg_temp.mc_stripe_review_bind(uuid,text,boolean,text),
 pg_temp.mc_stripe_review_receive(text,boolean,text,text,uuid,text,text,text,bigint,text,timestamptz,boolean,boolean)
 from public,anon,authenticated,service_role;
