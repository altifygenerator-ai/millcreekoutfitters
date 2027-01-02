-- Review-only; apply and grant only in an explicitly authorized environment.
-- All amounts are native records by creation time, not verified settlements or revenue.
create function public.mc_staff_ledger_review(p_staff uuid,p_start date,p_end date)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare from_at timestamptz; to_at timestamptz; snapshot_at timestamptz:=statement_timestamp(); result jsonb;
begin
 perform public.mc_require_staff(p_staff,true);
 if p_start is null or p_end is null or p_start<'2000-01-01'::date
 or p_end<p_start or p_end-p_start>30 or p_end>(snapshot_at at time zone 'America/Chicago')::date
 then raise exception 'invalid ledger review dates' using errcode='22023'; end if;
 from_at:=p_start::timestamp at time zone 'America/Chicago';
 to_at:=least((p_end+1)::timestamp at time zone 'America/Chicago',snapshot_at);
 if exists(
   select 1 from public.mc_refunds r join public.mc_payments p on p.id=r.payment_id
   where r.created_at>=from_at and r.created_at<to_at
   and (p.state not in ('succeeded','refunded') or r.created_at<p.created_at)
 ) then raise exception 'inconsistent refund record' using errcode='22023'; end if;
 with buckets as (
   select * from (values ('booking','cash'),('booking','stripe'),('pos','cash'),('pos','stripe')) b(scope,provider)
 ), receipt as (
   select case when booking_id is not null then 'booking' else 'pos' end scope,provider,
     sum(amount_cents) filter(where state in ('succeeded','refunded')) gross,
     count(*) filter(where state='pending') pending,
     count(*) filter(where state='review') review
   from public.mc_payments where created_at>=from_at and created_at<to_at group by 1,2
 ), returned as (
   select case when p.booking_id is not null then 'booking' else 'pos' end scope,p.provider,sum(r.amount_cents) refunds
   from public.mc_refunds r join public.mc_payments p on p.id=r.payment_id
   where r.created_at>=from_at and r.created_at<to_at group by 1,2
 ), totals as (
   select b.scope,b.provider,coalesce(receipt.gross,0) gross,coalesce(returned.refunds,0) refunds,
     coalesce(receipt.pending,0) pending,coalesce(receipt.review,0) review
   from buckets b left join receipt using(scope,provider) left join returned using(scope,provider)
 )
 select jsonb_build_object('start',p_start,'end',p_end,'asOf',snapshot_at,
   'rows',jsonb_agg(jsonb_build_object('scope',scope,'provider',provider,'grossCents',gross,'refundCents',refunds,
     'netCents',gross-refunds,'pendingCount',pending,'reviewCount',review) order by scope,provider))
 into result from totals;
 return result;
end $$;
revoke all on function public.mc_staff_ledger_review(uuid,date,date) from public,anon,authenticated,service_role;
-- Deliberately no runtime service_role grant. An authorized isolated installation must grant
-- execute to service_role only, after reviewing coverage. No grant to end-user roles.

-- Both complete reporting periods share one statement snapshot; no overlapping date ranges.
create function public.mc_staff_ledger_period_compare(p_staff uuid,p_period text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare local_day date:=(statement_timestamp() at time zone 'America/Chicago')::date;
 current_first date; current_last date; prior_first date; prior_last date; boundary date;
begin
 perform public.mc_require_staff(p_staff,true);
 if p_period='week' then
  boundary:=date_trunc('week',local_day::timestamp)::date;
  current_first:=boundary-7; current_last:=boundary-1; prior_first:=boundary-14; prior_last:=boundary-8;
 elsif p_period='month' then
  boundary:=date_trunc('month',local_day::timestamp)::date;
  current_first:=(boundary-interval '1 month')::date;current_last:=boundary-1;
  prior_first:=(boundary-interval '2 months')::date;prior_last:=current_first-1;
 else raise exception 'invalid period' using errcode='22023';end if;
 return jsonb_build_object('period',p_period,
 'current',public.mc_staff_ledger_review(p_staff,current_first,current_last),
 'prior',public.mc_staff_ledger_review(p_staff,prior_first,prior_last));
end $$;
revoke all on function public.mc_staff_ledger_period_compare(uuid,text) from public,anon,authenticated,service_role;
