create extension if not exists btree_gist with schema extensions;
create table public.mc_staff (
 user_id uuid primary key references auth.users(id), role text not null check(role in ('owner','manager','employee')), active boolean not null default true
);
create table public.mc_resources (
 id uuid primary key default gen_random_uuid(), name text not null, kind text not null check(kind in ('campsite','cabin','atv','activity')),
 active boolean not null default true, capacity integer not null default 1 check(capacity>0),
 rate_cents integer not null check(rate_cents>=0), billing text not null check(billing in ('night','hour')),
 minimum_units integer not null default 1 check(minimum_units>0), turnaround_minutes integer not null default 0 check(turnaround_minutes between 0 and 1440),
 check ((kind in ('campsite','cabin') and billing='night') or (kind in ('atv','activity') and billing='hour')),
 map_data jsonb, external_refs jsonb not null default '{}', unique(name)
);
create table public.mc_rate_rules (
 id uuid primary key default gen_random_uuid(), resource_id uuid references public.mc_resources(id), start_date date not null, end_date date not null,
 weekdays integer[] not null default '{0,1,2,3,4,5,6}', priority integer not null default 0,
 rate_cents integer not null check(rate_cents>=0), active boolean not null default true,
 check(end_date>start_date), check(weekdays <@ array[0,1,2,3,4,5,6])
);
create table public.mc_customers (
 id uuid primary key default gen_random_uuid(), name text not null, email text not null, phone text, marketing_opt_in boolean not null default false, created_at timestamptz not null default now()
);
create table public.mc_bookings (
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.mc_customers(id),
 request_key uuid unique not null, request_payload jsonb not null,
 state text not null default 'held' check(state in ('held','confirmed','expired','cancelled','completed')),
 source text not null check(source in ('website','phone','walk_in','peek','airbnb','vrbo','other')),
 attribution jsonb not null default '{}', subtotal_cents bigint not null default 0 check(subtotal_cents>=0),
 tax_cents bigint check(tax_cents>=0), deposit_cents bigint check(deposit_cents>=0),
 hold_until timestamptz not null, created_at timestamptz not null default now(), created_by uuid references public.mc_staff(user_id)
);
create table public.mc_allocations (
 id uuid primary key default gen_random_uuid(), booking_id uuid references public.mc_bookings(id), resource_id uuid not null references public.mc_resources(id),
 starts_at timestamptz not null, ends_at timestamptz not null, blocked_until timestamptz not null,
 active boolean not null default true, purpose text not null check(purpose in ('reservation','maintenance','external')),
 price_cents bigint not null default 0 check(price_cents>=0), rate_snapshot jsonb not null default '[]',
 check(starts_at<ends_at and ends_at<=blocked_until), check((purpose='reservation')=(booking_id is not null)),
 exclude using gist (resource_id with =, tstzrange(starts_at,blocked_until,'[)') with &&) where (active)
);
create index mc_alloc_booking on public.mc_allocations(booking_id);
create index mc_booking_expiry on public.mc_bookings(hold_until) where state='held';
create table public.mc_group_guests (id uuid primary key default gen_random_uuid(), booking_id uuid not null references public.mc_bookings(id), allocation_id uuid references public.mc_allocations(id), name text not null, email text, waiver_state text not null default 'pending');
create table public.mc_waitlist (id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.mc_customers(id), kind text not null check(kind in ('campsite','cabin','atv','activity')), resource_id uuid references public.mc_resources(id), starts_at timestamptz not null, ends_at timestamptz not null, quantity integer not null check(quantity>0), state text not null default 'waiting' check(state in ('waiting','notified','converted','cancelled','expired')), created_at timestamptz not null default now(), check(ends_at>starts_at));
create table public.mc_products (id uuid primary key default gen_random_uuid(), sku text unique not null, name text not null, price_cents integer not null check(price_cents>=0), stock integer not null default 0 check(stock>=0), active boolean not null default true, tax_category text);
create table public.mc_sales (id uuid primary key default gen_random_uuid(), booking_id uuid references public.mc_bookings(id), staff_id uuid references public.mc_staff(user_id), state text not null default 'draft' check(state in ('draft','paid','void','refunded')), subtotal_cents bigint not null default 0, tax_cents bigint, created_at timestamptz not null default now());
create table public.mc_sale_items (id uuid primary key default gen_random_uuid(), sale_id uuid not null references public.mc_sales(id), product_id uuid not null references public.mc_products(id), quantity integer not null check(quantity>0), unit_cents integer not null check(unit_cents>=0));
create table public.mc_payments (id uuid primary key default gen_random_uuid(), booking_id uuid references public.mc_bookings(id), sale_id uuid references public.mc_sales(id), provider text not null check(provider in ('stripe','cash')), external_id text, amount_cents bigint not null check(amount_cents>0), state text not null check(state in ('pending','succeeded','failed','refunded','review')), created_at timestamptz not null default now(), check(num_nonnulls(booking_id,sale_id)=1), unique(provider,external_id));
create table public.mc_payment_events (provider text not null, event_id text not null, event_type text not null, received_at timestamptz not null default now(), primary key(provider,event_id));
create table public.mc_insurance (allocation_id uuid primary key references public.mc_allocations(id), provider text not null default 'vquip', external_id text unique, state text not null default 'not_submitted' check(state in ('not_submitted','pending','verified','failed','cancelled','review')), verified_at timestamptz, last_error text);
create table public.mc_outbox (id uuid primary key default gen_random_uuid(), dedupe_key text unique not null, topic text not null, booking_id uuid references public.mc_bookings(id), payload jsonb not null default '{}', run_after timestamptz not null default now(), state text not null default 'pending' check(state in ('pending','processing','sent','failed','cancelled')), attempts integer not null default 0, last_error text);
create index mc_outbox_due on public.mc_outbox(run_after) where state='pending';
create table public.mc_audit (id bigint generated always as identity primary key, staff_id uuid references public.mc_staff(user_id), action text not null, subject_id uuid, details jsonb not null default '{}', created_at timestamptz not null default now());
create table public.mc_content (slug text primary key, draft jsonb not null default '{}', published jsonb, updated_at timestamptz not null default now(), published_at timestamptz);
create table public.mc_calendar_feeds (id uuid primary key default gen_random_uuid(), resource_id uuid not null references public.mc_resources(id), provider text not null, secret_reference text not null, last_synced_at timestamptz, last_error text, active boolean not null default false);
do $$ declare t record; begin for t in select tablename from pg_tables where schemaname='public' and left(tablename,3)='mc_' loop
 execute format('alter table public.%I enable row level security',t.tablename);
 execute format('revoke all on public.%I from public, anon, authenticated',t.tablename);
 execute format('grant select, insert, update, delete on public.%I to service_role',t.tablename);
 end loop; end $$;
revoke all on sequence public.mc_audit_id_seq from public,anon,authenticated;
grant usage, select on sequence public.mc_audit_id_seq to service_role;
create function public.mc_expire_holds() returns integer language plpgsql security invoker set search_path='' as $$
declare n integer; begin
 perform pg_advisory_xact_lock(104729,1024);
 with expired as (update public.mc_bookings set state='expired' where state='held' and hold_until<=clock_timestamp() returning id)
 update public.mc_allocations set active=false where booking_id in (select id from expired);
 get diagnostics n=row_count;
 return n;
end $$;
create function public.mc_quote(p_resource uuid,p_start timestamptz,p_end timestamptz) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare r public.mc_resources%rowtype; units integer; i integer; d date; amount integer; total bigint:=0; lines jsonb:='[]'; local_start timestamp; local_end timestamp; begin
 select * into strict r from public.mc_resources where id=p_resource and active;
 if p_end<=p_start or p_end>p_start+interval '366 days' then raise exception 'invalid dates' using errcode='22023'; end if;
 local_start:=p_start at time zone 'America/Chicago'; local_end:=p_end at time zone 'America/Chicago';
 if r.billing='night' then units:=local_end::date-local_start::date; else
 if extract(epoch from p_end-p_start)::numeric % 3600<>0 then raise exception 'hourly rentals require whole-hour duration' using errcode='22023'; end if;
 units:=extract(epoch from p_end-p_start)/3600; end if;
 if units<r.minimum_units or units>366 then raise exception 'invalid duration' using errcode='22023'; end if;
 for i in 0..units-1 loop
 if r.billing='night' then d:=local_start::date+i; else d:=((p_start+make_interval(hours=>i)) at time zone 'America/Chicago')::date; end if;
 select rr.rate_cents into amount from public.mc_rate_rules rr where rr.active and (rr.resource_id=r.id or rr.resource_id is null) and d>=rr.start_date and d<rr.end_date and extract(dow from d)::integer=any(rr.weekdays) order by rr.priority desc, (rr.resource_id is not null) desc, rr.id limit 1;
 amount:=coalesce(amount,r.rate_cents); total:=total+amount; lines:=lines||jsonb_build_array(jsonb_build_object('date',d,'cents',amount));
 end loop;
 return jsonb_build_object('total_cents',total,'units',units,'lines',lines);
end $$;
create function public.mc_create_hold(p_key uuid,p_customer uuid,p_items jsonb,p_source text,p_staff uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare b uuid; old_payload jsonb; req jsonb; item jsonb; rid uuid; s timestamptz; e timestamptz; r public.mc_resources%rowtype; q jsonb; a uuid; total bigint:=0; begin
 if p_key is null or p_customer is null or p_staff is null or p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'invalid request' using errcode='22023'; end if;
 if jsonb_array_length(p_items) not between 1 and 30 then raise exception 'invalid item count' using errcode='22023'; end if;
 if not exists(select 1 from public.mc_staff where user_id=p_staff and active) then raise exception 'staff access denied' using errcode='42501'; end if;
 req:=jsonb_build_object('customer',p_customer,'items',p_items,'source',p_source,'staff',p_staff);
 perform pg_advisory_xact_lock(104729,1024); perform public.mc_expire_holds();
 select id,request_payload into b,old_payload from public.mc_bookings where request_key=p_key;
 if found then if old_payload<>req then raise exception 'idempotency key conflict' using errcode='23505'; end if; return b; end if;
 insert into public.mc_bookings(customer_id,request_key,request_payload,source,hold_until,created_by) values(p_customer,p_key,req,p_source,clock_timestamp()+interval '15 minutes',p_staff) returning id into b;
 for item in select value from jsonb_array_elements(p_items) loop
 rid:=(item->>'resource_id')::uuid; s:=(item->>'starts_at')::timestamptz; e:=(item->>'ends_at')::timestamptz;
 if rid is null or s is null or e is null or s<clock_timestamp() then raise exception 'invalid reservation interval' using errcode='22023'; end if;
 select * into strict r from public.mc_resources where id=rid and active for share;
 q:=public.mc_quote(rid,s,e);
 insert into public.mc_allocations(booking_id,resource_id,starts_at,ends_at,blocked_until,purpose,price_cents,rate_snapshot) values(b,rid,s,e,e+make_interval(mins=>r.turnaround_minutes),'reservation',(q->>'total_cents')::bigint,q->'lines') returning id into a;
 if r.kind='atv' then insert into public.mc_insurance(allocation_id) values(a); end if;
 total:=total+(q->>'total_cents')::bigint;
 end loop;
 update public.mc_bookings set subtotal_cents=total where id=b;
 insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'booking.hold',b);
 return b;
end $$;
create function public.mc_availability(p_start timestamptz,p_end timestamptz,p_kind text default null) returns table(id uuid,name text,kind text,capacity integer,map_data jsonb,available boolean) language plpgsql stable security invoker set search_path='' as $$ begin
 if p_start is null or p_end is null or p_end<=p_start or p_end>p_start+interval '366 days' then raise exception 'invalid date range' using errcode='22023'; end if;
 return query select r.id,r.name,r.kind,r.capacity,r.map_data,not exists(select 1 from public.mc_allocations a left join public.mc_bookings b on b.id=a.booking_id where a.resource_id=r.id and a.active and (b.id is null or b.state<>'held' or b.hold_until>now()) and tstzrange(a.starts_at,a.blocked_until,'[)') && tstzrange(p_start,p_end+make_interval(mins=>r.turnaround_minutes),'[)')) from public.mc_resources r where r.active and (p_kind is null or r.kind=p_kind) order by r.name;
end $$;
create function public.mc_block(p_resource uuid,p_start timestamptz,p_end timestamptz,p_staff uuid) returns uuid language plpgsql security invoker set search_path='' as $$ declare a uuid; begin
 if not exists(select 1 from public.mc_staff where user_id=p_staff and active and role in ('owner','manager')) then raise exception 'manager required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(104729,1024); perform public.mc_expire_holds();
 insert into public.mc_allocations(resource_id,starts_at,ends_at,blocked_until,purpose) values(p_resource,p_start,p_end,p_end,'maintenance') returning id into a;
 insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'inventory.block',a); return a;
end $$;
revoke all on function public.mc_expire_holds(),public.mc_quote(uuid,timestamptz,timestamptz),public.mc_create_hold(uuid,uuid,jsonb,text,uuid),public.mc_availability(timestamptz,timestamptz,text),public.mc_block(uuid,timestamptz,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.mc_expire_holds(),public.mc_quote(uuid,timestamptz,timestamptz),public.mc_create_hold(uuid,uuid,jsonb,text,uuid),public.mc_availability(timestamptz,timestamptz,text),public.mc_block(uuid,timestamptz,timestamptz,uuid) to service_role;