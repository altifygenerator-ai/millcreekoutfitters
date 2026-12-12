
alter table public.mc_bookings add column checked_in_at timestamptz, add column completed_at timestamptz, add column cancelled_at timestamptz, add column cancellation_reason text;
alter table public.mc_sales add column request_key uuid unique, add column request_payload jsonb;
alter table public.mc_payments add column staff_id uuid references public.mc_staff(user_id);
create table public.mc_refunds (
 id uuid primary key default gen_random_uuid(), payment_id uuid not null references public.mc_payments(id), request_key uuid not null unique, amount_cents bigint not null check(amount_cents>0), reason text not null, staff_id uuid not null references public.mc_staff(user_id), created_at timestamptz not null default now()
);
alter table public.mc_refunds enable row level security;
revoke all on public.mc_refunds from public,anon,authenticated;
grant select,insert,update,delete on public.mc_refunds to service_role;
create index mc_refunds_payment on public.mc_refunds(payment_id);
create index mc_payment_booking on public.mc_payments(booking_id);
create index mc_payment_sale on public.mc_payments(sale_id);
create index mc_sales_created on public.mc_sales(created_at);
create index mc_booking_created on public.mc_bookings(created_at);
create function public.mc_require_staff(p_staff uuid,p_manager boolean default false) returns void language plpgsql security invoker set search_path='' as $$ begin
 if not exists(select 1 from public.mc_staff where user_id=p_staff and active and (not p_manager or role in ('owner','manager'))) then raise exception 'staff permission required' using errcode='42501'; end if;
end $$;
create function public.mc_set_booking_terms(p_booking uuid,p_staff uuid,p_tax bigint,p_deposit bigint) returns void language plpgsql security invoker set search_path='' as $$
declare b public.mc_bookings%rowtype; begin
 perform public.mc_require_staff(p_staff,true);
 perform pg_advisory_xact_lock(104729,1024); perform public.mc_expire_holds();
 select * into strict b from public.mc_bookings where id=p_booking for update;
 if b.state<>'held' or b.hold_until<=clock_timestamp() or p_tax is null or p_tax<0 or p_deposit is null or p_deposit<0 or p_deposit>b.subtotal_cents+p_tax or exists(select 1 from public.mc_payments where booking_id=b.id) then raise exception 'invalid booking terms' using errcode='22023'; end if;
 update public.mc_bookings set tax_cents=p_tax,deposit_cents=p_deposit where id=b.id;
 insert into public.mc_audit(staff_id,action,subject_id,details) values(p_staff,'booking.terms',b.id,jsonb_build_object('tax',p_tax,'deposit',p_deposit));
end $$;
create function public.mc_booking_balance(p_booking uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('total_cents',b.subtotal_cents+b.tax_cents,'paid_cents',p.paid,'refunded_cents',p.refunded,'net_paid_cents',p.paid-p.refunded,'balance_cents',b.subtotal_cents+b.tax_cents-p.paid+p.refunded)
 from public.mc_bookings b cross join lateral (
 select coalesce(sum(pay.amount_cents) filter(where pay.state in ('succeeded','refunded')),0) paid,
 coalesce(sum((select coalesce(sum(r.amount_cents),0) from public.mc_refunds r where r.payment_id=pay.id)) filter(where pay.state in ('succeeded','refunded')),0) refunded
 from public.mc_payments pay where pay.booking_id=b.id) p where b.id=p_booking
$$;
create function public.mc_record_booking_cash(p_booking uuid,p_staff uuid,p_key uuid,p_amount bigint) returns uuid language plpgsql security invoker set search_path='' as $$
declare b public.mc_bookings%rowtype; pay public.mc_payments%rowtype; bal bigint; begin
 perform public.mc_require_staff(p_staff);
 if p_key is null or p_amount is null or p_amount<=0 then raise exception 'invalid cash payment' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(104729,1024); perform public.mc_expire_holds();
 select * into strict b from public.mc_bookings where id=p_booking for update;
 select * into pay from public.mc_payments where provider='cash' and external_id=p_key::text;
 if found then if pay.booking_id is distinct from p_booking or pay.amount_cents<>p_amount then raise exception 'payment key conflict' using errcode='23505'; end if; return pay.id; end if;
 bal:=(public.mc_booking_balance(b.id)->>'balance_cents')::bigint;
 if b.state not in ('held','confirmed','completed') or (b.state='held' and b.hold_until<=clock_timestamp()) or bal is null or p_amount>bal then raise exception 'payment not allowed' using errcode='22023'; end if;
 insert into public.mc_payments(booking_id,provider,external_id,amount_cents,state,staff_id) values(b.id,'cash',p_key::text,p_amount,'succeeded',p_staff) returning * into pay;
 insert into public.mc_audit(staff_id,action,subject_id,details) values(p_staff,'booking.cash',b.id,jsonb_build_object('payment_id',pay.id,'amount_cents',p_amount));
 return pay.id;
end $$;
create function public.mc_confirm_booking(p_booking uuid,p_staff uuid) returns void language plpgsql security invoker set search_path='' as $$
declare b public.mc_bookings%rowtype; net bigint; begin
 perform public.mc_require_staff(p_staff);
 perform pg_advisory_xact_lock(104729,1024); perform public.mc_expire_holds();
 select * into strict b from public.mc_bookings where id=p_booking for update;
 if b.state='confirmed' then return; end if;
 net:=(public.mc_booking_balance(b.id)->>'net_paid_cents')::bigint;
 if b.state<>'held' or b.hold_until<=clock_timestamp() or b.tax_cents is null or b.deposit_cents is null or net<b.deposit_cents or not exists(select 1 from public.mc_allocations where booking_id=b.id and active) then raise exception 'booking not ready for confirmation' using errcode='22023'; end if;
 update public.mc_bookings set state='confirmed' where id=b.id;
 insert into public.mc_outbox(dedupe_key,topic,booking_id) values('booking.confirmed:'||b.id,'booking.confirmed',b.id) on conflict(dedupe_key) do nothing;
 insert into public.mc_outbox(dedupe_key,topic,booking_id,payload) select 'insurance.review:'||i.allocation_id,'insurance.review',b.id,jsonb_build_object('allocation_id',i.allocation_id) from public.mc_insurance i join public.mc_allocations a on a.id=i.allocation_id where a.booking_id=b.id on conflict(dedupe_key) do nothing;
 insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'booking.confirm',b.id);
end $$;
create function public.mc_cancel_booking(p_booking uuid,p_staff uuid,p_reason text) returns void language plpgsql security invoker set search_path='' as $$
declare b public.mc_bookings%rowtype; begin
 perform public.mc_require_staff(p_staff,true);
 if nullif(trim(p_reason),'') is null then raise exception 'reason required' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(104729,1024);
 select * into strict b from public.mc_bookings where id=p_booking for update;
 if b.state='cancelled' then return; end if;
 if b.state not in ('held','confirmed') or b.checked_in_at is not null then raise exception 'cannot cancel this booking' using errcode='22023'; end if;
 update public.mc_bookings set state='cancelled',cancelled_at=now(),cancellation_reason=p_reason where id=b.id;
 update public.mc_allocations set active=false where booking_id=b.id;
 update public.mc_outbox set state='cancelled' where booking_id=b.id and state='pending';
 insert into public.mc_outbox(dedupe_key,topic,booking_id) values('booking.cancelled:'||b.id,'booking.cancelled',b.id),('refund.review:'||b.id,'refund.review',b.id) on conflict(dedupe_key) do nothing;
 insert into public.mc_outbox(dedupe_key,topic,booking_id,payload) select 'insurance.cancel.review:'||i.allocation_id,'insurance.cancel.review',b.id,jsonb_build_object('allocation_id',i.allocation_id) from public.mc_insurance i join public.mc_allocations a on a.id=i.allocation_id where a.booking_id=b.id on conflict(dedupe_key) do nothing;
 insert into public.mc_audit(staff_id,action,subject_id,details) values(p_staff,'booking.cancel',b.id,jsonb_build_object('reason',p_reason));
end $$;
create function public.mc_check_in(p_booking uuid,p_staff uuid) returns void language plpgsql security invoker set search_path='' as $$
declare b public.mc_bookings%rowtype; begin
 perform public.mc_require_staff(p_staff);
 select * into strict b from public.mc_bookings where id=p_booking for update;
 if b.state<>'confirmed' then raise exception 'confirmed booking required' using errcode='22023'; end if;
 if exists(select 1 from public.mc_insurance i join public.mc_allocations a on a.id=i.allocation_id where a.booking_id=b.id and i.state<>'verified') then raise exception 'ATV insurance not verified' using errcode='22023'; end if;
 if b.checked_in_at is not null then return; end if;
 update public.mc_bookings set checked_in_at=now() where id=b.id;
 insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'booking.check_in',b.id);
end $$;
create function public.mc_complete_booking(p_booking uuid,p_staff uuid) returns void language plpgsql security invoker set search_path='' as $$
declare b public.mc_bookings%rowtype; begin
 perform public.mc_require_staff(p_staff);
 select * into strict b from public.mc_bookings where id=p_booking for update;
 if b.state='completed' then return; end if;
 if b.state<>'confirmed' or b.checked_in_at is null then raise exception 'checked-in booking required' using errcode='22023'; end if;
 update public.mc_bookings set state='completed',completed_at=now() where id=b.id;
 insert into public.mc_outbox(dedupe_key,topic,booking_id) values('booking.completed:'||b.id,'booking.completed',b.id) on conflict(dedupe_key) do nothing;
 insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'booking.complete',b.id);
end $$;
create function public.mc_record_cash_refund(p_payment uuid,p_staff uuid,p_key uuid,p_amount bigint,p_reason text) returns uuid language plpgsql security invoker set search_path='' as $$
declare p public.mc_payments%rowtype; r public.mc_refunds%rowtype; prior bigint; begin
 perform public.mc_require_staff(p_staff,true);
 if p_key is null or p_amount is null or p_amount<=0 or nullif(trim(p_reason),'') is null then raise exception 'invalid refund' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(104729,1024);
 select * into strict p from public.mc_payments where id=p_payment for update;
 select * into r from public.mc_refunds where request_key=p_key;
 if found then if r.payment_id<>p_payment or r.amount_cents<>p_amount then raise exception 'refund key conflict' using errcode='23505'; end if; return r.id; end if;
 select coalesce(sum(amount_cents),0) into prior from public.mc_refunds where payment_id=p.id;
 if p.provider<>'cash' or p.state<>'succeeded' or prior+p_amount>p.amount_cents then raise exception 'refund not allowed' using errcode='22023'; end if;
 insert into public.mc_refunds(payment_id,request_key,amount_cents,reason,staff_id) values(p.id,p_key,p_amount,p_reason,p_staff) returning * into r;
 if prior+p_amount=p.amount_cents then update public.mc_payments set state='refunded' where id=p.id; end if;
 if p.sale_id is not null and prior+p_amount=p.amount_cents then update public.mc_sales set state='refunded' where id=p.sale_id; end if;
 insert into public.mc_audit(staff_id,action,subject_id,details) values(p_staff,'cash.refund',p.id,jsonb_build_object('refund_id',r.id,'amount_cents',p_amount));
 return r.id;
end $$;
create function public.mc_cash_sale(p_staff uuid,p_key uuid,p_items jsonb,p_tax bigint,p_booking uuid default null) returns uuid language plpgsql security invoker set search_path='' as $$
declare sale public.mc_sales%rowtype; prod public.mc_products%rowtype; item record; total bigint:=0; req jsonb; begin
 perform public.mc_require_staff(p_staff);
 if p_key is null or p_tax is null or p_tax<0 or p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'invalid sale' using errcode='22023'; end if;
 if jsonb_array_length(p_items) not between 1 and 100 then raise exception 'invalid cart' using errcode='22023'; end if;
 req:=jsonb_build_object('items',p_items,'tax',p_tax,'booking',p_booking);
 perform pg_advisory_xact_lock(104729,1024);
 select * into sale from public.mc_sales where request_key=p_key;
 if found then if sale.request_payload<>req then raise exception 'sale key conflict' using errcode='23505'; end if; return sale.id; end if;
 if exists(select 1 from jsonb_to_recordset(p_items) as j(product_id uuid,quantity integer) where product_id is null or quantity is null or quantity not between 1 and 1000) then raise exception 'invalid item' using errcode='22023'; end if;
 if p_booking is not null and not exists(select 1 from public.mc_bookings where id=p_booking and state in ('confirmed','completed')) then raise exception 'invalid linked booking' using errcode='22023'; end if;
 insert into public.mc_sales(booking_id,staff_id,request_key,request_payload,tax_cents) values(p_booking,p_staff,p_key,req,p_tax) returning * into sale;
 for item in select product_id,sum(quantity)::integer qty from jsonb_to_recordset(p_items) as j(product_id uuid,quantity integer) group by product_id order by product_id loop
 select * into strict prod from public.mc_products where id=item.product_id and active for update;
 if prod.stock<item.qty then raise exception 'insufficient merchandise stock' using errcode='22023'; end if;
 update public.mc_products set stock=stock-item.qty where id=prod.id;
 insert into public.mc_sale_items(sale_id,product_id,quantity,unit_cents) values(sale.id,prod.id,item.qty,prod.price_cents);
 total:=total+prod.price_cents::bigint*item.qty;
 end loop;
 if total+p_tax<=0 then raise exception 'zero-value sale not supported' using errcode='22023'; end if;
 update public.mc_sales set subtotal_cents=total,state='paid' where id=sale.id;
 insert into public.mc_payments(sale_id,provider,external_id,amount_cents,state,staff_id) values(sale.id,'cash','pos:'||p_key,total+p_tax,'succeeded',p_staff);
 insert into public.mc_audit(staff_id,action,subject_id) values(p_staff,'pos.cash_sale',sale.id);
 return sale.id;
end $$;
create function public.mc_financial_summary(p_staff uuid,p_start timestamptz,p_end timestamptz) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb; begin
 perform public.mc_require_staff(p_staff,true);
 if p_start is null or p_end is null or p_end<=p_start then raise exception 'invalid report range' using errcode='22023'; end if;
 select jsonb_build_object('booking_cash_received_cents',coalesce(sum(amount_cents) filter(where booking_id is not null and provider='cash'),0),'pos_cash_received_cents',coalesce(sum(amount_cents) filter(where sale_id is not null and provider='cash'),0),'stripe_received_cents',coalesce(sum(amount_cents) filter(where provider='stripe'),0),'cash_refunded_cents',(select coalesce(sum(amount_cents),0) from public.mc_refunds where created_at>=p_start and created_at<p_end),'booking_sources',(select coalesce(jsonb_object_agg(source,n),'{}') from (select source,count(*) n from public.mc_bookings where created_at>=p_start and created_at<p_end and state in ('confirmed','completed') group by source) s))
 into result from public.mc_payments where created_at>=p_start and created_at<p_end and state in ('succeeded','refunded');
 return result;
end $$;
create function public.mc_waitlist_candidates(p_staff uuid) returns table(waitlist_id uuid,available_count bigint) language plpgsql stable security invoker set search_path='' as $$ begin
 perform public.mc_require_staff(p_staff,true);
 return query select w.id,a.n from public.mc_waitlist w cross join lateral (select count(*) n from public.mc_availability(w.starts_at,w.ends_at,w.kind) v where v.available and (w.resource_id is null or v.id=w.resource_id)) a where w.state='waiting' and w.starts_at>now() and a.n>=w.quantity;
end $$;
do $$ declare f record; begin for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace='public'::regnamespace and left(p.proname,3)='mc_' loop
 execute format('revoke all on function %s from public,anon,authenticated',f.sig);
 execute format('grant execute on function %s to service_role',f.sig);
 end loop; end $$;
