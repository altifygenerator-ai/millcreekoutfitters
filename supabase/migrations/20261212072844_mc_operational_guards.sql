-- Keep calendar, waitlist and quotes on the same duration policy.
create function public.mc_duration(billing text, first_at timestamptz, last_at timestamptz)
returns numeric language sql stable strict security invoker set search_path='' as $$
 select case when billing='night' then
 ((last_at at time zone 'America/Chicago')::date-(first_at at time zone 'America/Chicago')::date)::numeric
 else extract(epoch from last_at-first_at)/3600 end
$$;
create or replace function public.mc_quote(p_resource uuid,p_start timestamptz,p_end timestamptz) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare r public.mc_resources%rowtype; units integer; i integer; d date; amount integer; total bigint:=0; lines jsonb:='[]'; local_start timestamp; local_end timestamp; begin
 select * into strict r from public.mc_resources where id=p_resource and active;
 if p_end<=p_start or p_end>p_start+interval '366 days' then raise exception 'invalid dates' using errcode='22023'; end if;
 if p_start is null or p_end is null or public.mc_duration(r.billing,p_start,p_end)%1<>0 then
 raise exception 'invalid duration' using errcode='22023'; end if;
 local_start:=p_start at time zone 'America/Chicago';
 units:=public.mc_duration(r.billing,p_start,p_end);
 if units<r.minimum_units or units>366 then raise exception 'invalid duration' using errcode='22023'; end if;
 for i in 0..units-1 loop
 if r.billing='night' then d:=local_start::date+i; else d:=((p_start+make_interval(hours=>i)) at time zone 'America/Chicago')::date; end if;
 select rr.rate_cents into amount from public.mc_rate_rules rr where rr.active and (rr.resource_id=r.id or rr.resource_id is null) and d>=rr.start_date and d<rr.end_date and extract(dow from d)::integer=any(rr.weekdays) order by rr.priority desc, (rr.resource_id is not null) desc, rr.id limit 1;
 amount:=coalesce(amount,r.rate_cents); total:=total+amount; lines:=lines||jsonb_build_array(jsonb_build_object('date',d,'cents',amount));
 end loop;
 return jsonb_build_object('total_cents',total,'units',units,'lines',lines);
end $$;
create or replace function public.mc_availability(p_start timestamptz,p_end timestamptz,p_kind text default null) returns table(id uuid,name text,kind text,capacity integer,map_data jsonb,available boolean) language plpgsql stable security invoker set search_path='' as $$ begin
 if p_start is null or p_end is null or p_end<=p_start or p_end>p_start+interval '366 days' then raise exception 'invalid date range' using errcode='22023'; end if;
 return query select r.id,r.name,r.kind,r.capacity,r.map_data,
 p_start>=now() and public.mc_duration(r.billing,p_start,p_end) between r.minimum_units and 366
 and public.mc_duration(r.billing,p_start,p_end)%1=0 and not exists(select 1 from public.mc_allocations a left join public.mc_bookings b on b.id=a.booking_id where a.resource_id=r.id and a.active and (b.id is null or b.state<>'held' or b.hold_until>now()) and tstzrange(a.starts_at,a.blocked_until,'[)') && tstzrange(p_start,p_end+make_interval(mins=>r.turnaround_minutes),'[)')) from public.mc_resources r where r.active and (p_kind is null or r.kind=p_kind) order by r.name;
end $$;

alter table public.mc_allocations add column arrived_at timestamptz, add column returned_at timestamptz;
alter table public.mc_insurance add column driver_verified_at timestamptz, add column waiver_verified_at timestamptz;

create function public.mc_arrive(p_booking uuid,p_staff uuid,p_allocation uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare a public.mc_allocations%rowtype; k text; ts timestamptz;
begin
 perform public.mc_require_staff(p_staff);
 perform 1 from public.mc_bookings where id=p_booking and state='confirmed' for update;
 if not found then raise exception 'confirmed booking required'; end if;
 select * into strict a from public.mc_allocations where id=p_allocation and booking_id=p_booking and active for update;
 if a.arrived_at is not null then return; end if;
 select kind into strict k from public.mc_resources where id=a.resource_id and active for share;
 ts:=clock_timestamp();
 if ts<a.starts_at or ts>=a.ends_at then raise exception 'outside service window'; end if;
 if k='atv' then
  perform 1 from public.mc_insurance where allocation_id=a.id and provider='vquip'
   and state='verified' and nullif(btrim(external_id),'') is not null and verified_at<=ts
   and driver_verified_at<=ts and waiver_verified_at<=ts for update;
  if not found or exists(select 1 from public.mc_group_guests where booking_id=p_booking
    and (allocation_id=a.id or allocation_id is null) and waiver_state<>'signed')
  then raise exception 'vehicle clearance incomplete'; end if;
 end if;
 update public.mc_allocations set arrived_at=ts where id=a.id;
 update public.mc_bookings set checked_in_at=coalesce(checked_in_at,ts) where id=p_booking;
 insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'allocation.arrive',a.id);
end $$;

-- Legacy action is unambiguous only for one allocation. Groups select each unit.
create or replace function public.mc_check_in(p_booking uuid,p_staff uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare aid uuid;
begin
 perform public.mc_require_staff(p_staff);
 select id into strict aid from public.mc_allocations where booking_id=p_booking and active;
 perform public.mc_arrive(p_booking,p_staff,aid);
end $$;

create function public.mc_vehicle_return(p_booking uuid,p_staff uuid,p_allocation uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform public.mc_require_staff(p_staff);
 perform 1 from public.mc_bookings where id=p_booking and state='confirmed' for update;
 if not found then raise exception 'confirmed booking required'; end if;
 update public.mc_allocations a set returned_at=clock_timestamp() from public.mc_resources r
 where a.id=p_allocation and a.booking_id=p_booking and a.resource_id=r.id and r.kind='atv'
 and a.active and a.arrived_at is not null and a.returned_at is null;
 if not found then raise exception 'no open vehicle handoff'; end if;
 insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'vehicle.return',p_allocation);
end $$;

create or replace function public.mc_complete_booking(p_booking uuid,p_staff uuid) returns void language plpgsql security invoker set search_path='' as $$
declare b public.mc_bookings%rowtype; begin
 perform public.mc_require_staff(p_staff);
 perform pg_advisory_xact_lock(104729,1024);
 select * into strict b from public.mc_bookings where id=p_booking for update;
 if b.state='completed' then return; end if;
 if b.state<>'confirmed' or b.checked_in_at is null then raise exception 'checked-in booking required' using errcode='22023'; end if;
 if (public.mc_booking_balance(b.id)->>'balance_cents')::bigint is distinct from 0
 or exists(select 1 from public.mc_payments where booking_id=b.id and state in ('review','pending'))
 then raise exception 'resolve booking balance first'; end if;
 if not exists(select 1 from public.mc_allocations where booking_id=b.id and active)
 or exists(select 1 from public.mc_allocations a join public.mc_resources r on a.resource_id=r.id
  where a.booking_id=b.id and a.active and (a.arrived_at is null or
   (r.kind='atv' and a.returned_at is null) or (r.kind<>'atv' and a.ends_at>clock_timestamp())))
 then raise exception 'unfinished services'; end if;
 update public.mc_bookings set state='completed',completed_at=now() where id=b.id;
 insert into public.mc_outbox(dedupe_key,topic,booking_id) values('booking.completed:'||b.id,'booking.completed',b.id) on conflict(dedupe_key) do nothing;
 insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'booking.complete',b.id);
end $$;

alter table public.mc_sales drop constraint mc_sales_state_check,
 add constraint mc_sales_state_check check(state in ('draft','paid','void','refunded','posted')),
 add constraint mc_posted_booking check(state<>'posted' or booking_id is not null);
create index mc_posted_sales on public.mc_sales(booking_id) where state='posted';

create or replace function public.mc_store_sale(p_post boolean,p_staff uuid,p_key uuid,p_items jsonb,p_tax bigint,p_booking uuid default null) returns uuid language plpgsql security invoker set search_path='' as $$
declare sale public.mc_sales%rowtype; prod public.mc_products%rowtype; item record; total bigint:=0; req jsonb; begin
 perform public.mc_require_staff(p_staff);
 if p_post is null or (p_post and p_booking is null) or p_key is null or p_tax is null or p_tax<0 or p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'invalid sale' using errcode='22023'; end if;
 if jsonb_array_length(p_items) not between 1 and 100 then raise exception 'invalid cart' using errcode='22023'; end if;
 req:=jsonb_build_object('items',p_items,'tax',p_tax,'booking',p_booking);
 perform pg_advisory_xact_lock(104729,1024);
 select * into sale from public.mc_sales where request_key=p_key;
 if p_post then req:=req||'{"posted":true}'::jsonb; end if;
 if sale.id is not null then if sale.staff_id is distinct from p_staff or sale.request_payload<>req then raise exception 'sale key conflict' using errcode='23505'; end if; return sale.id; end if;
 if exists(select 1 from jsonb_to_recordset(p_items) as j(product_id uuid,quantity integer) where product_id is null or quantity is null or quantity not between 1 and 1000) then raise exception 'invalid item' using errcode='22023'; end if;
 if p_booking is not null and not exists(select 1 from public.mc_bookings where id=p_booking and (state='confirmed' or (not p_post and state='completed')) for update) then raise exception 'invalid linked booking' using errcode='22023'; end if;
 insert into public.mc_sales(booking_id,staff_id,request_key,request_payload,tax_cents) values(p_booking,p_staff,p_key,req,p_tax) returning * into sale;
 for item in select product_id,sum(quantity)::integer qty from jsonb_to_recordset(p_items) as j(product_id uuid,quantity integer) group by product_id order by product_id loop
 select * into strict prod from public.mc_products where id=item.product_id and active for update;
 if prod.stock<item.qty then raise exception 'insufficient merchandise stock' using errcode='22023'; end if;
 update public.mc_products set stock=stock-item.qty where id=prod.id;
 insert into public.mc_sale_items(sale_id,product_id,quantity,unit_cents) values(sale.id,prod.id,item.qty,prod.price_cents);
 total:=total+prod.price_cents::bigint*item.qty;
 end loop;
 if total+p_tax<=0 then raise exception 'zero-value sale not supported' using errcode='22023'; end if;
 if p_post then
  update public.mc_sales set subtotal_cents=total,state='posted' where id=sale.id;
  insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'pos.post',sale.id);
  return sale.id;
 end if;
 update public.mc_sales set subtotal_cents=total,state='paid' where id=sale.id;
 insert into public.mc_payments(sale_id,provider,external_id,amount_cents,state,staff_id) values(sale.id,'cash','pos:'||p_key,total+p_tax,'succeeded',p_staff);
 insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'pos.cash_sale',sale.id);
 return sale.id;
end $$;
create or replace function public.mc_cash_sale(p_staff uuid,p_key uuid,p_items jsonb,p_tax bigint,p_booking uuid default null)
 returns uuid language sql security invoker set search_path='' as $$
 select public.mc_store_sale(false,p_staff,p_key,p_items,p_tax,p_booking)
 $$;
create or replace function public.mc_post_sale(p_staff uuid,p_key uuid,p_items jsonb,p_tax bigint,p_booking uuid default null)
 returns uuid language sql security invoker set search_path='' as $$
 select public.mc_store_sale(true,p_staff,p_key,p_items,p_tax,p_booking)
 $$;
create or replace function public.mc_booking_balance(p_booking uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('store_cents',m.amount,'total_cents',b.subtotal_cents+b.tax_cents+m.amount,'paid_cents',p.paid,'refunded_cents',p.refunded,'net_paid_cents',p.paid-p.refunded,'balance_cents',b.subtotal_cents+b.tax_cents+m.amount-p.paid+p.refunded)
 from public.mc_bookings b
 cross join lateral (select coalesce(sum(subtotal_cents+tax_cents),0) amount from public.mc_sales
 where booking_id=b.id and state='posted') m cross join lateral (
 select coalesce(sum(pay.amount_cents) filter(where pay.state in ('succeeded','refunded')),0) paid,
 coalesce(sum((select coalesce(sum(r.amount_cents),0) from public.mc_refunds r where r.payment_id=pay.id)) filter(where pay.state in ('succeeded','refunded')),0) refunded
 from public.mc_payments pay where pay.booking_id=b.id) p where b.id=p_booking
$$;
create or replace function public.mc_cancel_booking(p_booking uuid,p_staff uuid,p_reason text) returns void language plpgsql security invoker set search_path='' as $$
declare b public.mc_bookings%rowtype; begin
 perform public.mc_require_staff(p_staff,true);
 if nullif(trim(p_reason),'') is null then raise exception 'reason required' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(104729,1024);
 select * into strict b from public.mc_bookings where id=p_booking for update;
 if b.state='cancelled' then return; end if;
 if b.state not in ('held','confirmed') or b.checked_in_at is not null then raise exception 'cannot cancel this booking' using errcode='22023'; end if;
 if exists(select 1 from public.mc_sales where booking_id=b.id and state='posted')
 then raise exception 'resolve posted merchandise first'; end if;
 update public.mc_bookings set state='cancelled',cancelled_at=now(),cancellation_reason=p_reason where id=b.id;
 update public.mc_allocations set active=false where booking_id=b.id;
 update public.mc_outbox set state='cancelled' where booking_id=b.id and state='pending';
 insert into public.mc_outbox(dedupe_key,topic,booking_id) values('booking.cancelled:'||b.id,'booking.cancelled',b.id),('refund.review:'||b.id,'refund.review',b.id) on conflict(dedupe_key) do nothing;
 insert into public.mc_outbox(dedupe_key,topic,booking_id,payload) select 'insurance.cancel.review:'||i.allocation_id,'insurance.cancel.review',b.id,jsonb_build_object('allocation_id',i.allocation_id) from public.mc_insurance i join public.mc_allocations a on a.id=i.allocation_id where a.booking_id=b.id on conflict(dedupe_key) do nothing;
 insert into public.mc_audit(staff_id,action,subject_id,details) values(p_staff,'booking.cancel',b.id,jsonb_build_object('reason',p_reason));
end $$;

-- Returns track physical merchandise separately from refunds.
create table public.mc_returns(
 request_key uuid primary key, item_id uuid not null references public.mc_sale_items(id),
 staff_id uuid not null references public.mc_staff(user_id), qty integer not null check(qty>0),
 restock boolean not null, reason text not null check(btrim(reason)<>''),
 created_at timestamptz not null default now()
);
alter table public.mc_returns enable row level security;
revoke all on public.mc_returns from public,anon,authenticated,service_role;
grant select,insert on public.mc_returns to service_role;
create index mc_return_item on public.mc_returns(item_id);

create function public.mc_return_item(p_staff uuid,p_key uuid,p_item uuid,p_qty integer,p_restock boolean,p_reason text)
returns void language plpgsql security invoker set search_path='' as $$
declare prior public.mc_returns%rowtype; line public.mc_sale_items%rowtype;
begin
 perform public.mc_require_staff(p_staff,true);
 perform pg_advisory_xact_lock(104729,1024);
 select * into prior from public.mc_returns where request_key=p_key;
 if found then
  if (prior.staff_id,prior.item_id,prior.qty,prior.restock,prior.reason) is distinct from
   (p_staff,p_item,p_qty,p_restock,p_reason) then raise exception 'return key conflict'; end if;
  return;
 end if;
 select i.* into strict line from public.mc_sale_items i join public.mc_sales s on s.id=i.sale_id
 where i.id=p_item and s.state in ('paid','refunded','posted','void') for update;
 if p_qty+(select coalesce(sum(qty),0) from public.mc_returns where item_id=p_item)>line.quantity
 then raise exception 'return exceeds purchase'; end if;
 insert into public.mc_returns(request_key,item_id,staff_id,qty,restock,reason)
 values(p_key,p_item,p_staff,p_qty,p_restock,p_reason);
 if p_restock then update public.mc_products set stock=stock+p_qty where id=line.product_id; end if;
 insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'pos.return',p_key);
end $$;

create function public.mc_reverse_post(p_staff uuid,p_sale uuid,p_reason text)
returns void language plpgsql security invoker set search_path='' as $$
declare bid uuid;
begin
 perform public.mc_require_staff(p_staff,true);
 perform pg_advisory_xact_lock(104729,1024);
 if nullif(btrim(p_reason),'') is null then raise exception 'reason required'; end if;
 select booking_id into strict bid from public.mc_sales where id=p_sale and state='posted' for update;
 perform 1 from public.mc_bookings where id=bid and state='confirmed' for update;
 if not found then raise exception 'booking closed'; end if;
 update public.mc_sales set state='void' where id=p_sale;
 if (public.mc_booking_balance(bid)->>'balance_cents')::bigint<0
 then raise exception 'resolve overpayment before reversal'; end if;
 insert into public.mc_audit(staff_id,action,subject_id,details)
 values(p_staff,'pos.reverse',p_sale,jsonb_build_object('reason',p_reason));
end $$;

do $$ declare f record; begin
 for f in select p.oid::regprocedure as sig from pg_proc p
 where p.pronamespace='public'::regnamespace and left(p.proname,3)='mc_' loop
 execute format('revoke all on function %s from public,anon,authenticated',f.sig);
 execute format('grant execute on function %s to service_role',f.sig);
 end loop;
end $$;
