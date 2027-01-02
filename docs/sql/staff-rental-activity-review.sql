-- Candidate only; no runtime grants or hosted installation.
create function public.mc_staff_rental_activity_review(p_staff uuid,p_start date,p_end date)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare lo timestamptz; hi timestamptz; snap timestamptz:=statement_timestamp(); result jsonb;
begin
 perform public.mc_require_staff(p_staff,true);
 if p_start is null or p_end is null or p_start<'2000-01-01'::date or p_end<p_start
 or p_end-p_start>30 or p_end>(snap at time zone 'America/Chicago')::date
 then raise exception 'invalid rental review dates' using errcode='22023'; end if;
 lo:=p_start::timestamp at time zone 'America/Chicago';
 hi:=(p_end+1)::timestamp at time zone 'America/Chicago';
 -- A cancellation or expired hold must not leave an active reservation.
 if exists(select 1 from public.mc_allocations a join public.mc_bookings b on b.id=a.booking_id
 where a.starts_at<hi and a.ends_at>lo and a.active and b.state in ('cancelled','expired'))
 then raise exception 'inconsistent reservation allocation' using errcode='22023'; end if;
 with evidence as (
 select a.id aid,b.id bid,r.id rid,r.kind,r.name,
   case when b.state='held' and b.hold_until<=snap then 'expired' else b.state end state,
   a.active, a.arrived_at,
   case when r.billing='night' then greatest(0,least((a.ends_at at time zone 'America/Chicago')::date,p_end+1)
       -greatest((a.starts_at at time zone 'America/Chicago')::date,p_start)) else 0 end nights,
   case when r.billing='hour' then floor(extract(epoch from least(a.ends_at,hi)-greatest(a.starts_at,lo)))::bigint else 0 end seconds
 from public.mc_allocations a join public.mc_resources r on r.id=a.resource_id join public.mc_bookings b on b.id=a.booking_id
 where a.purpose='reservation' and a.starts_at<hi and a.ends_at>lo
 ), groups as (
 select 'category' scope,kind key,kind,null::text name,
 count(distinct bid) filter(where active and state='confirmed') confirmed,
 count(distinct bid) filter(where state='completed') completed,
 count(distinct bid) filter(where active and state='held') held,
 count(distinct bid) filter(where state='cancelled') cancelled,
 count(distinct bid) filter(where state='expired') expired,
 count(distinct aid) filter(where state='completed' or (active and state='confirmed')) booked_allocations,
 coalesce(sum(nights) filter(where state='completed' or (active and state='confirmed')),0) booked_nights,
 coalesce(sum(seconds) filter(where state='completed' or (active and state='confirmed')),0) booked_seconds
 from evidence group by kind
 union all
 select 'resource',rid::text,kind,name,
 count(distinct bid) filter(where active and state='confirmed'),count(distinct bid) filter(where state='completed'),
 count(distinct bid) filter(where active and state='held'),count(distinct bid) filter(where state='cancelled'),
 count(distinct bid) filter(where state='expired'),count(distinct aid) filter(where state='completed' or (active and state='confirmed')),
 coalesce(sum(nights) filter(where state='completed' or (active and state='confirmed')),0),
 coalesce(sum(seconds) filter(where state='completed' or (active and state='confirmed')),0)
 from evidence group by rid,kind,name
 ), relevant as (select distinct bid from evidence where state='completed' or (active and state='confirmed')),
 payment_flags as (
 select rel.bid,exists(select 1 from public.mc_payments p where p.booking_id=rel.bid and p.state in ('succeeded','refunded') and p.created_at<=snap) recorded,
 exists(select 1 from public.mc_payments p where p.booking_id=rel.bid and p.state in ('pending','review') and p.created_at<=snap) unresolved
 from relevant rel
 )
 select jsonb_build_object('start',p_start,'end',p_end,'asOf',snap,
 'nativeResources',(select count(*) from public.mc_resources),
 'unimportedPeekBookingRecords',(select count(*) from public.mc_import_records where lower(provider)='peek' and entity_kind='booking' and state<>'imported'),
 'bookedReservations',(select count(*) from relevant),
 'withRecordedPayment',(select count(*) from payment_flags where recorded),
 'withPendingOrReview',(select count(*) from payment_flags where unresolved),
 'rows',coalesce((select jsonb_agg(jsonb_build_object('scope',scope,'key',key,'kind',kind,'name',name,
 'confirmed',confirmed,'completed',completed,'held',held,'cancelled',cancelled,'expired',expired,
 'bookedAllocations',booked_allocations,'bookedNights',booked_nights,'bookedSeconds',booked_seconds) order by scope,kind,name,key) from groups),'[]'::jsonb))
 into result;
 return result;
end $$;
revoke all on function public.mc_staff_rental_activity_review(uuid,date,date) from public,anon,authenticated,service_role;
