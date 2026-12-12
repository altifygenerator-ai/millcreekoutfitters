
create table public.mc_import_records (
 id uuid primary key default gen_random_uuid(), provider text not null, entity_kind text not null check(entity_kind in ('customer','booking','resource','product','rate','payment')), external_id text not null, payload jsonb not null, state text not null default 'staged' check(state in ('staged','validated','imported','rejected','review')), local_id uuid, last_error text, received_at timestamptz not null default now(), unique(provider,entity_kind,external_id)
);
alter table public.mc_import_records enable row level security;
revoke all on public.mc_import_records from public,anon,authenticated;
grant select,insert,update,delete on public.mc_import_records to service_role;
create or replace function public.mc_expire_holds() returns integer language plpgsql security invoker set search_path='' as $$
declare ids uuid[]; n integer; begin
 perform pg_advisory_xact_lock(104729,1024);
 with expired as (update public.mc_bookings set state='expired' where state='held' and hold_until<=clock_timestamp() returning id)
 select coalesce(array_agg(id),'{}'::uuid[]) into ids from expired;
 update public.mc_allocations set active=false where booking_id=any(ids);
 get diagnostics n=row_count;
 insert into public.mc_outbox(dedupe_key,topic,booking_id)
 select 'payment.expired_hold.review:'||b.id,'payment.expired_hold.review',b.id
 from public.mc_bookings b where b.id=any(ids) and exists(select 1 from public.mc_payments p where p.booking_id=b.id and p.state in ('pending','succeeded','review','refunded'))
 on conflict(dedupe_key) do nothing;
 return n;
end $$;
create function public.mc_cash_confirm(p_booking uuid,p_staff uuid,p_key uuid,p_amount bigint) returns uuid language plpgsql security invoker set search_path='' as $$
declare payment_id uuid; begin
 perform pg_advisory_xact_lock(104729,1024);
 payment_id:=public.mc_record_booking_cash(p_booking,p_staff,p_key,p_amount);
 perform public.mc_confirm_booking(p_booking,p_staff);
 return payment_id;
end $$;
revoke all on function public.mc_cash_confirm(uuid,uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.mc_cash_confirm(uuid,uuid,uuid,bigint) to service_role;
