-- Candidate only. Native booked charges, not cash, earned revenue or profit.
create function public.mc_staff_booking_value_review(p_staff uuid,p_start date,p_end date)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare lo timestamptz; hi timestamptz; snap timestamptz:=statement_timestamp(); b record; a record;
 bad integer:=0; booked integer:=0; tax_unknown integer:=0; tax_total numeric:=0;
 valid boolean; n integer; total numeric; units numeric; actual_count integer; actual_sum numeric;
 sources jsonb; rows jsonb; allocations jsonb:='[]'; amount_total numeric:=0;
begin
 perform public.mc_require_staff(p_staff,true);
 if p_start is null or p_end is null or p_start<'2000-01-01'::date or p_end<p_start or p_end-p_start>30
 or p_end>(snap at time zone 'America/Chicago')::date then raise exception 'invalid booking value review dates' using errcode='22023';end if;
 lo:=p_start::timestamp at time zone 'America/Chicago';hi:=least((p_end+1)::timestamp at time zone 'America/Chicago',snap);
 select jsonb_agg(jsonb_build_object('source',s.src,'count',s.n) order by s.src) into sources
 from (select src,count(bk.id) n from unnest(array['website','phone','walk_in','peek','airbnb','vrbo','other']) src
 left join public.mc_bookings bk on bk.source=src and bk.created_at>=lo and bk.created_at<hi group by src) s;
 -- All-or-nothing for monetary rows. Only original native quote evidence (date/cents lines)
 -- can be included. Unknown/missing/imported/mixed option snapshots block summary.
 for b in select * from public.mc_bookings where created_at>=lo and created_at<hi and state in ('confirmed','completed') loop
  booked:=booked+1;valid:=true;n:=0;total:=0;
  if b.tax_cents is null then tax_unknown:=tax_unknown+1; else tax_total:=tax_total+b.tax_cents;end if;
  if b.source not in ('phone','walk_in','website')
   or b.created_by is null or b.request_payload->>'customer' is distinct from b.customer_id::text
   or b.request_payload->>'staff' is distinct from b.created_by::text or b.request_payload->>'source' is distinct from b.source
   or jsonb_typeof(b.request_payload->'items') is distinct from 'array'
   or exists(select 1 from public.mc_import_records where entity_kind='booking' and local_id=b.id)
  then valid:=false;end if;
  for a in select al.*,r.name,r.kind,r.billing from public.mc_allocations al join public.mc_resources r on r.id=al.resource_id where al.booking_id=b.id loop
   n:=n+1;total:=total+a.price_cents;
   if not a.active or a.purpose<>'reservation' or jsonb_typeof(a.rate_snapshot) is distinct from 'array' then valid:=false;continue;end if;
   units:=public.mc_duration(a.billing,a.starts_at,a.ends_at);
   if units not between 1 and 366 or units%1<>0 or jsonb_array_length(a.rate_snapshot)<>units then valid:=false;continue;end if;
   select count(*),sum((line->>'cents')::numeric) into actual_count,actual_sum
   from jsonb_array_elements(a.rate_snapshot) with ordinality as x(line,i)
   where jsonb_typeof(line)='object' and line=jsonb_build_object('date',line->'date','cents',line->'cents') and jsonb_typeof(line->'cents')='number'
   and (line->>'cents') ~ '^([0-9]{1,10})$'
   and line->>'date'=case when a.billing='night' then to_char((a.starts_at at time zone 'America/Chicago')::date+(i-1)::integer,'YYYY-MM-DD')
       else to_char((a.starts_at+make_interval(hours=>(i-1)::integer)) at time zone 'America/Chicago','YYYY-MM-DD') end;
   if actual_count<>units or actual_sum is distinct from a.price_cents::numeric then valid:=false;end if;
   -- Tie allocation identity and timestamps to original native hold request.
   begin
    if (select count(*) from jsonb_array_elements(case when jsonb_typeof(b.request_payload->'items')='array' then b.request_payload->'items' else '[]'::jsonb end) item
      where item->>'resource_id'=a.resource_id::text and (item->>'starts_at')::timestamptz=a.starts_at and (item->>'ends_at')::timestamptz=a.ends_at)<>1
    then valid:=false;end if;
   exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then valid:=false;
   end;
   allocations:=allocations||jsonb_build_array(jsonb_build_object('resource',a.resource_id,'name',a.name,'kind',a.kind,'cents',a.price_cents));
  end loop;
  if n<1 or n>30 or total<>b.subtotal_cents then valid:=false;end if;
  if jsonb_typeof(b.request_payload->'items')='array' then if jsonb_array_length(b.request_payload->'items')<>n then valid:=false;end if;end if;
  if not valid then bad:=bad+1;else amount_total:=amount_total+total;end if;
 end loop;
 if bad>0 or booked=0 then rows:=null;amount_total:=null;
 else
  select jsonb_agg(jsonb_build_object('scope',scope,'key',key,'name',name,'kind',kind,'cents',cents) order by scope,kind,key) into rows
  from (select 'category' scope,item->>'kind' key,null::text name,item->>'kind' kind,sum((item->>'cents')::numeric) cents from jsonb_array_elements(allocations) item group by 2,4
    union all select 'resource',item->>'resource',item->>'name',item->>'kind',sum((item->>'cents')::numeric) from jsonb_array_elements(allocations) item group by 2,3,4) groups;
 end if;
 return jsonb_build_object('start',p_start,'end',p_end,'asOf',snap,'sources',sources,'booked',booked,'unverified',bad,
 'subtotalCents',amount_total,'taxUnknown',tax_unknown,'bookingTaxCents',case when bad=0 and booked>0 and tax_unknown=0 then tax_total else null end,'rows',rows);
end $$;
revoke all on function public.mc_staff_booking_value_review(uuid,date,date) from public,anon,authenticated,service_role;
