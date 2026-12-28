-- Review-only candidate. Do not apply to production until native inventory and staff activation are approved.
-- Keep the existing arrival logic authoritative; restrict first native staff action to lodging.
create function public.mc_staff_lodging_arrive(p_booking uuid,p_allocation uuid,p_staff uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare b public.mc_bookings%rowtype; a public.mc_allocations%rowtype; arrival timestamptz;
begin
  perform 1 from public.mc_staff where user_id=p_staff and active and role in ('owner','manager') for share;
  if not found then raise exception 'staff permission required' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(104729,1024);
  select * into strict b from public.mc_bookings where id=p_booking for update;
  if b.state <> 'confirmed' or b.source not in ('website','phone','walk_in')
    or b.created_by is null or (b.request_payload->>'source') is distinct from b.source
    then raise exception 'native confirmed booking required' using errcode='22023'; end if;
  select * into strict a from public.mc_allocations where id=p_allocation and booking_id=b.id and active and purpose='reservation' for update;
  perform 1 from public.mc_resources where id=a.resource_id and active and kind in ('cabin','campsite') for share;
  if not found then raise exception 'native lodging allocation required' using errcode='22023'; end if;
  perform public.mc_arrive(b.id,p_staff,a.id);
  select arrived_at into strict arrival from public.mc_allocations where id=a.id;
  if arrival is null then raise exception 'arrival not recorded'; end if;
  return jsonb_build_object('bookingId',b.id,'allocationId',a.id,'arrivedAt',arrival);
end $$;
revoke all on function public.mc_staff_lodging_arrive(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.mc_staff_lodging_arrive(uuid,uuid,uuid) to service_role;
