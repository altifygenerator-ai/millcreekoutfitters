-- Review candidate only; not a production migration.
create function public.mc_staff_lodging_complete(p_booking uuid,p_allocation uuid,p_staff uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare b public.mc_bookings%rowtype; a public.mc_allocations%rowtype; completion timestamptz;
begin
  perform 1 from public.mc_staff where user_id=p_staff and active and role in ('owner','manager') for share;
  if not found then raise exception 'staff permission required' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(104729,1024);
  select * into strict b from public.mc_bookings where id=p_booking for update;
  if b.state not in ('confirmed','completed') or b.source not in ('website','phone','walk_in')
    or b.created_by is null or (b.request_payload->>'source') is distinct from b.source
    then raise exception 'native confirmed lodging booking required' using errcode='22023'; end if;
  -- Exact selected allocation belongs to this booking; never infer by name or date.
  select * into strict a from public.mc_allocations where id=p_allocation and booking_id=b.id and active and purpose='reservation' for update;
  perform 1 from public.mc_resources where id=a.resource_id and active and kind in ('cabin','campsite') for share;
  if not found then raise exception 'native lodging allocation required' using errcode='22023'; end if;
  -- Serialize and inspect every allocation, including any non-lodging component outside the viewed calendar.
  perform 1 from public.mc_allocations where booking_id=b.id order by id for update;
  perform 1 from public.mc_resources r where exists(select 1 from public.mc_allocations x where x.booking_id=b.id and x.resource_id=r.id) order by id for share;
  if exists(select 1 from public.mc_allocations x join public.mc_resources r on r.id=x.resource_id
    where x.booking_id=b.id and (not x.active or x.purpose<>'reservation' or not r.active or r.kind not in ('cabin','campsite')))
    then raise exception 'mixed, inactive or non-lodging booking requires review' using errcode='22023'; end if;
  if b.state='completed' then
    if b.completed_at is null or not exists(select 1 from public.mc_audit where action='booking.complete' and subject_id=b.id)
      then raise exception 'completion requires review' using errcode='22023'; end if;
    return jsonb_build_object('bookingId',b.id,'allocationId',a.id,'completedAt',b.completed_at);
  end if;
  if b.tax_cents is null or b.deposit_cents is null then raise exception 'booking terms require review' using errcode='22023'; end if;
  -- Existing lifecycle checks every arrival, end time, settled balance, and pending/review payments.
  perform public.mc_complete_booking(b.id,p_staff);
  select completed_at into strict completion from public.mc_bookings where id=b.id and state='completed';
  if completion is null then raise exception 'completion not recorded'; end if;
  return jsonb_build_object('bookingId',b.id,'allocationId',a.id,'completedAt',completion);
end $$;
revoke all on function public.mc_staff_lodging_complete(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.mc_staff_lodging_complete(uuid,uuid,uuid) to service_role;
