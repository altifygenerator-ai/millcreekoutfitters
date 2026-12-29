-- Candidate for isolated empty-database review only; NOT a migration.
-- Private persisted state is exercised across commits in disposable PGlite.
do $$
begin
 if current_setting('mco.disposable_exact_hold',true) is distinct from 'isolated-fixture-only'
 or exists(select 1 from public.mc_bookings) or exists(select 1 from public.mc_resources)
 or exists(select 1 from public.mc_customers) or exists(select 1 from public.mc_staff)
 or exists(select 1 from public.mc_import_records) or exists(select 1 from public.mc_payments)
 then raise exception 'empty disposable quote fixture required'; end if;
end $$;
create schema mco_quote_review;
revoke all on schema mco_quote_review from public,anon,authenticated,service_role;
-- Only trusted database fixture owner can seed evidence; this is not an
-- approval API. A future authenticated adapter must validate the full source.
create table mco_quote_review.plan(
 plan_hash text primary key check(plan_hash ~ '^[a-f0-9]{64}$'),
 source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),
 version text not null, revision integer not null check(revision>0),
 approval_reference text not null, approved_by uuid not null references public.mc_staff(user_id),
 active boolean not null default false, unique(version,revision)
);
create unique index one_review_plan on mco_quote_review.plan((active)) where active;
create table mco_quote_review.named_resource(
 resource_id uuid primary key references public.mc_resources(id), verified_group text not null
);
create table mco_quote_review.quote(
 id uuid primary key, quote_hash text not null check(quote_hash ~ '^[a-f0-9]{64}$'),
 plan_hash text not null references mco_quote_review.plan(plan_hash),
 customer_id uuid not null references public.mc_customers(id),
 snapshot jsonb not null, verified_at timestamptz not null, inventory_verified_at timestamptz not null
);
create table mco_quote_review.binding(
 quote_id uuid primary key references mco_quote_review.quote(id),
 booking_id uuid not null unique references public.mc_bookings(id),
 allocation_id uuid not null unique references public.mc_allocations(id),
 actor_id uuid not null references public.mc_staff(user_id),
 exact_snapshot jsonb not null, quote_hash text not null, expires_at timestamptz not null
);
alter table mco_quote_review.plan enable row level security;
alter table mco_quote_review.named_resource enable row level security;
alter table mco_quote_review.quote enable row level security;
alter table mco_quote_review.binding enable row level security;
revoke all on all tables in schema mco_quote_review from public,anon,authenticated,service_role;

-- Deliberately limited to one approved lodging option and one physical unit.
-- No derived nightly rates, addons, security holds, UTVs, payment or email.
create function mco_quote_review.bind_hold(p_quote uuid,p_staff uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare q mco_quote_review.quote%rowtype; p mco_quote_review.plan%rowtype;
 r public.mc_resources%rowtype; binding mco_quote_review.binding%rowtype;
 b public.mc_bookings%rowtype; a public.mc_allocations%rowtype;
 line jsonb; slot jsonb; total jsonb; ts timestamptz;
 start_at timestamptz; end_at timestamptz; blocked_at timestamptz;
 subtotal bigint; tax bigint; deposit bigint; new_b uuid; new_a uuid; expiry timestamptz;
begin
 if current_setting('mco.disposable_exact_hold',true) is distinct from 'isolated-fixture-only' then
 raise exception 'isolated fixture only'; end if;
 perform pg_advisory_xact_lock(104729,1024);
 perform 1 from public.mc_staff where user_id=p_staff and active and role in ('owner','manager') for share;
 if not found then raise exception 'manager required'; end if;
 select * into strict q from mco_quote_review.quote where id=p_quote for share;
 select * into binding from mco_quote_review.binding where quote_id=q.id for share;
 if found then
  select * into strict b from public.mc_bookings where id=binding.booking_id for update;
  select * into strict a from public.mc_allocations where id=binding.allocation_id for update;
  if binding.actor_id<>p_staff or binding.exact_snapshot<>q.snapshot or binding.quote_hash<>q.quote_hash
    or b.state<>'held' or b.hold_until<=clock_timestamp() or b.hold_until<>binding.expires_at
    or b.customer_id<>q.customer_id or b.request_key<>q.id or b.source<>'phone'
    or b.subtotal_cents is distinct from (q.snapshot#>>'{totals,priceCents}')::bigint
    or b.tax_cents is distinct from (q.snapshot#>>'{totals,taxCents}')::bigint
    or b.deposit_cents is distinct from (q.snapshot#>>'{totals,bookingDepositCents}')::bigint
    or a.booking_id<>b.id or not a.active or a.purpose<>'reservation'
    or a.resource_id is distinct from (q.snapshot#>>'{lines,0,allocations,0,resourceId}')::uuid
    or a.starts_at is distinct from (q.snapshot#>>'{lines,0,allocations,0,startAt}')::timestamptz
    or a.ends_at is distinct from (q.snapshot#>>'{lines,0,allocations,0,endAt}')::timestamptz
    or a.blocked_until is distinct from (q.snapshot#>>'{lines,0,allocations,0,blockedUntil}')::timestamptz
    or a.price_cents<>b.subtotal_cents or a.rate_snapshot<>q.snapshot
    or (select count(*) from public.mc_allocations where booking_id=b.id)<>1
    or exists(select 1 from public.mc_import_records where entity_kind='booking' and local_id=b.id)
    or exists(select 1 from public.mc_payments where booking_id=b.id)
  then raise exception 'bound hold requires review'; end if;
  -- Only return the existing hold, never extend or reprice it.
  return b.id;
 end if;
 select * into strict p from mco_quote_review.plan where plan_hash=q.plan_hash and active for share;
 perform 1 from public.mc_staff where user_id=p.approved_by and active and role='owner' for share;
 if not found then raise exception 'active owner approval required'; end if;
 ts:=clock_timestamp();
 if q.verified_at>ts or q.verified_at<ts-interval '10 minutes' or q.inventory_verified_at>ts
 or q.inventory_verified_at<ts-interval '15 minutes'
 or (q.snapshot->>'sourceCapturedAt')::timestamptz not between ts-interval '6 hours' and ts
 or q.snapshot->>'sourceSnapshotDate' is distinct from (ts at time zone 'America/Chicago')::date::text
 or q.snapshot->>'planHash' is distinct from p.plan_hash or q.snapshot->>'sourceHash' is distinct from p.source_hash
 or q.snapshot->>'version' is distinct from p.version or (q.snapshot->>'revision')::integer is distinct from p.revision
 or q.snapshot->>'approvalReference' is distinct from p.approval_reference
 or q.snapshot->>'currency' is distinct from 'USD'
 then raise exception 'stale or drifted approval evidence'; end if;
 if jsonb_array_length(q.snapshot->'lines') is distinct from 1 then raise exception 'one lodging line required'; end if;
 line:=q.snapshot#>'{lines,0}'; total:=q.snapshot->'totals';
 if line->>'role' is distinct from 'primary' or (line->>'quantity')::integer is distinct from 1
 or line#>>'{durationSpec,unit}' is distinct from 'night'
 or jsonb_array_length(line->'allocations') is distinct from 1
 or jsonb_array_length(line->'requirements') is distinct from 1
 or line#>>'{requirements,0,kind}' not in ('cabin','campsite')
 or (total->>'securityDepositCents')::bigint is distinct from 0
 then raise exception 'single lodging option only'; end if;
 slot:=line#>'{allocations,0}';
 subtotal:=(line->>'priceCents')::bigint; tax:=(line->>'taxCents')::bigint;
 deposit:=(line->>'bookingDepositCents')::bigint;
 if subtotal is null or tax is null or deposit is null or subtotal<0 or tax<0 or deposit<0
 or deposit>subtotal+tax or (total->>'priceCents')::bigint is distinct from subtotal
 or (total->>'taxCents')::bigint is distinct from tax or (total->>'totalCents')::bigint is distinct from subtotal+tax
 or (total->>'bookingDepositCents')::bigint is distinct from deposit
 or (total->>'balanceAfterBookingDepositCents')::bigint is distinct from subtotal+tax-deposit
 then raise exception 'inconsistent quote totals'; end if;
 select * into strict r from public.mc_resources where id=(slot->>'resourceId')::uuid and active for share;
 perform 1 from mco_quote_review.named_resource where resource_id=r.id and verified_group=slot->>'group' for share;
 if not found or r.kind is distinct from line#>>'{requirements,0,kind}'
 or r.capacity is distinct from (slot->>'capacity')::integer or r.turnaround_minutes is distinct from (slot->>'turnaroundMinutes')::integer
 or (slot->>'guests')::integer not between 1 and r.capacity
 or (slot->>'guests')::integer is distinct from (line->>'participants')::integer
 then raise exception 'named resource evidence drift'; end if;
 start_at:=(slot->>'startAt')::timestamptz; end_at:=(slot->>'endAt')::timestamptz; blocked_at:=(slot->>'blockedUntil')::timestamptz;
 expiry:=ts+interval '15 minutes';
 if start_at is null or end_at is null or blocked_at is null or start_at<=expiry or end_at<=start_at
 or start_at is distinct from (line->>'startsAt')::timestamptz or end_at is distinct from (line->>'endsAt')::timestamptz
 or blocked_at is distinct from end_at+make_interval(mins=>r.turnaround_minutes)
 or public.mc_duration(r.billing,start_at,end_at) is distinct from (line#>>'{durationSpec,count}')::numeric
 or public.mc_duration(r.billing,start_at,end_at)<r.minimum_units
 then raise exception 'invalid exact allocation window'; end if;
 perform public.mc_expire_holds();
 -- Retain existing exclusion constraint as the decisive final overlap guard.
 -- Request ID is unique even if another workflow tries to use it.
 insert into public.mc_bookings(customer_id,request_key,request_payload,source,subtotal_cents,tax_cents,deposit_cents,hold_until,created_by)
 values(q.customer_id,q.id,jsonb_build_object('fixture_exact_quote',q.id,'quote_hash',q.quote_hash),'phone',subtotal,tax,deposit,expiry,p_staff)
 returning id into new_b;
 insert into public.mc_allocations(booking_id,resource_id,starts_at,ends_at,blocked_until,purpose,price_cents,rate_snapshot)
 values(new_b,r.id,start_at,end_at,blocked_at,'reservation',subtotal,q.snapshot) returning id into new_a;
 insert into mco_quote_review.binding values(q.id,new_b,new_a,p_staff,q.snapshot,q.quote_hash,expiry);
 insert into public.mc_audit(staff_id,action,subject_id,details) values(p_staff,'fixture.exact_quote_hold',new_b,jsonb_build_object('quote',q.id,'hash',q.quote_hash));
 return new_b;
end $$;
revoke all on function mco_quote_review.bind_hold(uuid,uuid) from public,anon,authenticated,service_role;
