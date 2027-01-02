-- Isolated, rollback-only demonstration. Not in the production migrations.
do $$
begin
 if current_setting('mco.disposable_peek_review',true) is distinct from 'isolated-fixture-only'
 or exists(select 1 from public.mc_import_records)
 or exists(select 1 from public.mc_resources)
 or exists(select 1 from public.mc_allocations)
 or exists(select 1 from public.mc_bookings)
 or exists(select 1 from public.mc_customers)
 or exists(select 1 from public.mc_staff)
 or exists(select 1 from public.mc_payments)
 then raise exception 'empty disposable Peek fixture required'; end if;
end $$;

-- Separate external ownership, never a guest booking or cash ledger row.
create temporary table mc_peek_review_batches(
 batch_id uuid primary key, reviewed_by uuid not null, captured_at timestamptz not null,
 expected_rows integer not null check(expected_rows>0), source_digest text not null
) on commit drop;
create temporary table mc_peek_review_owned_blocks(
 allocation_id uuid primary key, external_line text not null unique,
 batch_id uuid not null references mc_peek_review_batches(batch_id), evidence jsonb not null
) on commit drop;

create function pg_temp.mc_peek_review_import(
 p_batch uuid,p_actor uuid,p_captured timestamptz,p_expected integer,p_digest text,
 p_rows jsonb,p_complete boolean
) returns integer language plpgsql security invoker set search_path='' as $$
declare rec jsonb; r public.mc_resources%rowtype; a public.mc_allocations%rowtype;
 prior pg_temp.mc_peek_review_owned_blocks%rowtype; old pg_temp.mc_peek_review_batches%rowtype;
 s timestamptz; e timestamptz; n integer:=0; line text; unit text;
begin
 if p_batch is null or p_actor is null or p_complete is distinct from true or p_captured is null
 or p_captured>clock_timestamp() or p_captured<clock_timestamp()-interval '6 hours'
 or p_expected is null or p_expected not between 1 and 1000
 or jsonb_typeof(p_rows) is distinct from 'array'
 then raise exception 'complete fresh reviewed source required'; end if;
 if jsonb_array_length(p_rows)<>p_expected
 or p_digest is distinct from encode(sha256(convert_to(p_rows::text,'UTF8')),'hex')
 then raise exception 'batch count or digest mismatch'; end if;
 perform pg_advisory_xact_lock(104729,1024);
 perform 1 from public.mc_staff where user_id=p_actor and active and role in ('owner','manager') for share;
 if not found then raise exception 'reviewer permission required'; end if;
 -- Match the existing global allocation lock; nothing expires, releases, or cancels.
 select * into old from pg_temp.mc_peek_review_batches where batch_id=p_batch;
 if found then
  if old.reviewed_by<>p_actor or old.captured_at<>p_captured or old.expected_rows<>p_expected or old.source_digest<>p_digest
  then raise exception 'batch key conflict'; end if;
 else
  insert into pg_temp.mc_peek_review_batches values(p_batch,p_actor,p_captured,p_expected,p_digest);
 end if;
 if (select count(distinct v->>'external_line') from jsonb_array_elements(p_rows) v)<>p_expected
 then raise exception 'duplicate or missing external line'; end if;
 for rec in select value from jsonb_array_elements(p_rows) loop
  if jsonb_typeof(rec) is distinct from 'object' or
     rec - array['external_line','unit_key','status','starts_at','ends_at','named_assignment_verified'] <> '{}'::jsonb
     or rec->>'status' is distinct from 'confirmed'
     or rec->'named_assignment_verified' is distinct from 'true'::jsonb
     or coalesce(rec->>'external_line','') !~ '^[A-Za-z0-9_-]{1,100}$'
     or coalesce(rec->>'unit_key','') !~ '^[A-Za-z0-9_-]{1,100}$'
     or coalesce(rec->>'starts_at','') !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(Z|[+-]\d\d:\d\d)$'
     or coalesce(rec->>'ends_at','') !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(Z|[+-]\d\d:\d\d)$'
  then raise exception 'exact confirmed named source line required'; end if;
  line:=rec->>'external_line'; unit:=rec->>'unit_key';
  s:=(rec->>'starts_at')::timestamptz; e:=(rec->>'ends_at')::timestamptz;
  if e<=s or e<=clock_timestamp() or e>s+interval '366 days' then raise exception 'invalid external interval'; end if;
  -- Do not map by category, display name or rate. Require one exact reviewed resource.
  select * into strict r from public.mc_resources
   where active and kind in ('campsite','cabin')
   and external_refs->>'peek_named_unit'=unit
   and external_refs->'peek_named_unit_verified'='true'::jsonb for share;
  select * into prior from pg_temp.mc_peek_review_owned_blocks where external_line=line;
  if found then
   select * into strict a from public.mc_allocations where id=prior.allocation_id for update;
   if prior.evidence<>rec or not a.active or a.purpose<>'external' or a.booking_id is not null or
      a.resource_id<>r.id or a.starts_at<>s or a.ends_at<>e or a.blocked_until<>e+make_interval(mins=>r.turnaround_minutes)
   then raise exception 'existing external block drift requires review'; end if;
  else
   insert into public.mc_allocations(resource_id,starts_at,ends_at,blocked_until,purpose)
    values(r.id,s,e,e+make_interval(mins=>r.turnaround_minutes),'external') returning * into a;
   insert into pg_temp.mc_peek_review_owned_blocks values(a.id,line,p_batch,rec);
   n:=n+1;
  end if;
 end loop;
 -- A later complete batch may add exact blocks but cannot implicitly release old ones.
 return n;
end $$;
revoke all on function pg_temp.mc_peek_review_import(uuid,uuid,timestamptz,integer,text,jsonb,boolean) from public,anon,authenticated,service_role;
revoke all on pg_temp.mc_peek_review_batches,pg_temp.mc_peek_review_owned_blocks from public,anon,authenticated,service_role;
