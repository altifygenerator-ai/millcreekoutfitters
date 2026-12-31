-- Candidate only, NOT a migration. No real data or payment calls.
-- Owner-reviewed versioned catalog prices/tax treatment. Actual approval and
-- product inventory must precede installation; no default or guessed tax.
create table public.mc_pos_catalog_review (
 version uuid not null, product_id uuid not null references public.mc_products(id),
 approved_by uuid not null references public.mc_staff(user_id),
 price_cents integer not null check(price_cents>0),
 tax_category text not null check(length(btrim(tax_category))>0),
 tax_bps integer not null check(tax_bps between 0 and 10000),
 active boolean not null default false,
 primary key(version,product_id)
);
alter table public.mc_pos_catalog_review enable row level security;
revoke all on public.mc_pos_catalog_review from public,anon,authenticated,service_role;
grant select on public.mc_pos_catalog_review to service_role;

-- Each visible amount is tied to the exact approved source price and category.
-- Missing or changed product data is excluded, not silently assigned zero tax.
create function public.mc_staff_pos_catalog_review(p_staff uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v uuid; result jsonb;
begin
 perform public.mc_require_staff(p_staff,true);
 if (select count(distinct version) from public.mc_pos_catalog_review where active)<>1 then
  raise exception 'exactly one approved catalog required'; end if;
 select version into v from public.mc_pos_catalog_review where active limit 1;
 if exists(select 1 from public.mc_pos_catalog_review c left join public.mc_staff s on s.user_id=c.approved_by
 where c.active and (s.user_id is null or not s.active or s.role<>'owner'))
 then raise exception 'owner catalog approval required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('productId',p.id,'sku',p.sku,'name',p.name,
    'unitCents',p.price_cents,'stock',p.stock,'taxBps',c.tax_bps) order by p.sku),'[]'::jsonb) into result
 from public.mc_products p join public.mc_pos_catalog_review c on c.product_id=p.id
 where c.version=v and c.active and p.active and p.price_cents=c.price_cents and p.tax_category=c.tax_category;
 return jsonb_build_object('version',v,'products',result);
end $$;
revoke all on function public.mc_staff_pos_catalog_review(uuid) from public,anon,authenticated;
grant execute on function public.mc_staff_pos_catalog_review(uuid) to service_role;

-- The originating receipt is inaccessible to runtime roles. This keeps the
-- fixture's reviewed prices, tax, actor and tender separate from mutable catalog data.
create table public.mc_pos_receipt_review (
 sale_id uuid primary key references public.mc_sales(id),
 payment_id uuid not null unique references public.mc_payments(id),
 request_payload jsonb not null,
 receipt_lines jsonb not null,
 created_at timestamptz not null default now()
);
alter table public.mc_pos_receipt_review enable row level security;
revoke all on public.mc_pos_receipt_review from public,anon,authenticated,service_role;

-- Offline cash-receipt transaction proof. Not callable by runtime service or
-- browser. Future enabling requires actual reviewed taxes, captured cash and
-- a receipt reconciliation flow. No linked bookings or Stripe.
create function public.mc_review_pos_cash_sale(p_staff uuid,p_key uuid,p_version uuid,p_cart jsonb,p_total bigint,p_received bigint)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare existing public.mc_sales%rowtype; prod public.mc_products%rowtype; cat public.mc_pos_catalog_review%rowtype;
 item record; lines jsonb:='[]'; receipt_lines jsonb:='[]'; subtotal bigint:=0; tax bigint:=0; n bigint; line_tax bigint; new_sale_id uuid; new_payment_id uuid; req jsonb;
begin
 perform pg_advisory_xact_lock(104729,1024);
 perform 1 from public.mc_staff where user_id=p_staff and active and role in ('owner','manager') for share;
 if not found then raise exception 'staff permission required'; end if;
 if p_key is null or p_version is null or p_total is null or p_received is null or p_total<=0
 or p_received<p_total or p_received>99999999 or jsonb_typeof(p_cart) is distinct from 'array'
 or jsonb_array_length(p_cart) not between 1 and 100 then raise exception 'invalid cash review'; end if;
 req:=jsonb_build_object('version',p_version,'cart',p_cart,'total',p_total,'received',p_received,'staff',p_staff);
 select * into existing from public.mc_sales where request_key=p_key for update;
 if found then
  if existing.staff_id is distinct from p_staff or existing.booking_id is not null or existing.state<>'paid'
   or existing.request_payload->'pos_review' is distinct from req
   or not exists(select 1 from public.mc_payments pay where pay.sale_id=existing.id and provider='cash'
      and external_id='pos:'||p_key and amount_cents=p_total and state='succeeded' and staff_id=p_staff)
   or not exists(select 1 from public.mc_pos_receipt_review e join public.mc_payments pay on pay.id=e.payment_id where e.sale_id=existing.id and pay.sale_id=existing.id and e.request_payload=req and e.receipt_lines=existing.request_payload->'pos_receipt_lines')
  then raise exception 'cash review key conflict'; end if;
  return jsonb_build_object('saleId',existing.id,'totalCents',p_total,'changeCents',p_received-p_total);
 end if;
 if (select count(distinct version) from public.mc_pos_catalog_review where active)<>1
 or not exists(select 1 from public.mc_pos_catalog_review where active and version=p_version)
 then raise exception 'catalog approval changed'; end if;
 if exists(select 1 from jsonb_array_elements(p_cart) t
 where jsonb_typeof(t)<>'object' or (select count(*) from jsonb_object_keys(t))<>3
 or not(t ?& array['productId','quantity','unitCents'])
 or jsonb_typeof(t->'productId') is distinct from 'string'
 or jsonb_typeof(t->'quantity') is distinct from 'number' or (t->>'quantity') !~ '^[0-9]+$'
 or jsonb_typeof(t->'unitCents') is distinct from 'number' or (t->>'unitCents') !~ '^[0-9]+$')
 then raise exception 'invalid cart fields'; end if;
 if (select count(distinct x."productId") from jsonb_to_recordset(p_cart) x("productId" uuid,quantity integer,"unitCents" integer))<>jsonb_array_length(p_cart)
 then raise exception 'duplicate or missing product'; end if;
 for item in select * from jsonb_to_recordset(p_cart) x("productId" uuid,quantity integer,"unitCents" integer) order by x."productId" loop
  if item.quantity is null or item.quantity not between 1 and 1000 or item."unitCents" is null then raise exception 'invalid cart quantity'; end if;
  select * into strict prod from public.mc_products where id=item."productId" and active for update;
  select * into strict cat from public.mc_pos_catalog_review where version=p_version and product_id=prod.id and active for share;
  perform 1 from public.mc_staff where user_id=cat.approved_by and role='owner' and active for share;
  if not found or prod.price_cents<>cat.price_cents or prod.price_cents<>item."unitCents"
    or prod.tax_category is distinct from cat.tax_category or prod.stock<item.quantity
    or (length(btrim(prod.sku))<1 or length(prod.sku)>200) or (length(btrim(prod.name))<1 or length(prod.name)>200)
    or prod.sku ~ '[[:cntrl:]]' or prod.name ~ '[[:cntrl:]]'
  then raise exception 'price, tax or stock changed'; end if;
  n:=prod.price_cents::bigint*item.quantity; subtotal:=subtotal+n;
  line_tax:=(n*cat.tax_bps::bigint+5000)/10000; tax:=tax+line_tax;
  receipt_lines:=receipt_lines||jsonb_build_array(jsonb_build_object('productId',prod.id,'quantity',item.quantity,'unitCents',prod.price_cents,'taxBps',cat.tax_bps,'taxCents',line_tax,'sku',prod.sku,'name',prod.name));
  lines:=lines||jsonb_build_array(jsonb_build_object('product_id',prod.id,'quantity',item.quantity));
 end loop;
 if subtotal+tax<>p_total then raise exception 'reviewed total changed'; end if;
 new_sale_id:=public.mc_cash_sale(p_staff,p_key,lines,tax,null);
 update public.mc_sales set request_payload=request_payload||jsonb_build_object('pos_review',req,'pos_receipt_lines',receipt_lines) where id=new_sale_id;
 select id into strict new_payment_id from public.mc_payments where sale_id=new_sale_id and provider='cash' and external_id='pos:'||p_key and state='succeeded' and amount_cents=p_total and staff_id=p_staff;
 insert into public.mc_pos_receipt_review(sale_id,payment_id,request_payload,receipt_lines) values(new_sale_id,new_payment_id,req,receipt_lines);
 insert into public.mc_audit(staff_id,action,subject_id,details) values(p_staff,'pos.cash_review',new_sale_id,jsonb_build_object('catalog',p_version,'received_cents',p_received,'change_cents',p_received-p_total));
 return jsonb_build_object('saleId',new_sale_id,'totalCents',p_total,'changeCents',p_received-p_total);
end $$;
revoke all on function public.mc_review_pos_cash_sale(uuid,uuid,uuid,jsonb,bigint,bigint) from public,anon,authenticated,service_role;
