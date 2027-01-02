-- DISPOSABLE FIXTURE ONLY. Do not install in the hosted database or enable an API.
-- Return proof for newly recorded, standalone reviewed cash sales. Prior receipts
-- lacking original line-tax evidence require a separate manual reconciliation.
create table public.mc_pos_return_review (
 request_key uuid primary key,
 sale_id uuid not null references public.mc_sales(id),
 refund_id uuid not null unique references public.mc_refunds(id),
 request_payload jsonb not null,
 amount_cents bigint not null check(amount_cents>0),
 created_at timestamptz not null default now()
);
create index mc_pos_return_review_sale on public.mc_pos_return_review(sale_id);
alter table public.mc_pos_return_review enable row level security;
revoke all on public.mc_pos_return_review from public,anon,authenticated,service_role;

-- Only actual receipt quantities and original tax evidence determine refunds.
-- Cumulative rounding preserves every original penny across split returns.
-- A damaged item may be refunded without being restored to saleable stock.
create function public.mc_review_pos_cash_return(p_staff uuid,p_key uuid,p_sale uuid,p_items jsonb,p_total bigint,p_reason text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare sale public.mc_sales%rowtype; pay public.mc_payments%rowtype;
 previous public.mc_pos_return_review%rowtype; evidence public.mc_pos_receipt_review%rowtype; item record; receipt record;
 prior_qty bigint; old_tax bigint; new_tax bigint; amount bigint:=0; prior_refunds bigint;
 request jsonb; refund_id uuid;
begin
 perform pg_advisory_xact_lock(104729,1024);
 perform 1 from public.mc_staff where user_id=p_staff and active and role in ('owner','manager') for share;
 if not found then raise exception 'staff permission required'; end if;
 if p_key is null or p_sale is null or p_total is null or p_total<=0 or nullif(btrim(p_reason),'') is null
 or length(p_reason)>500 or jsonb_typeof(p_items) is distinct from 'array'
 then raise exception 'invalid return request'; end if;
 if jsonb_array_length(p_items) not between 1 and 100 then raise exception 'invalid return items'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) t
   where jsonb_typeof(t) is distinct from 'object') then raise exception 'invalid return fields'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) t
 where (select count(*) from jsonb_object_keys(t))<>3 or not(t ?& array['productId','quantity','restock'])
 or jsonb_typeof(t->'productId') is distinct from 'string'
 or jsonb_typeof(t->'quantity') is distinct from 'number' or (t->>'quantity') !~ '^[0-9]+$'
 or jsonb_typeof(t->'restock') is distinct from 'boolean') then raise exception 'invalid return fields'; end if;
 if (select count(distinct x."productId") from jsonb_to_recordset(p_items) x("productId" uuid,quantity integer,restock boolean))<>jsonb_array_length(p_items)
 then raise exception 'duplicate or missing return product'; end if;
 request:=jsonb_build_object('saleId',p_sale,'actor',p_staff,'items',p_items,'total',p_total,'reason',p_reason);
 select * into strict sale from public.mc_sales where id=p_sale for update;
 if sale.booking_id is not null or sale.state not in ('paid','refunded') or not(sale.request_payload ? 'pos_review')
 or jsonb_typeof(sale.request_payload->'pos_receipt_lines') is distinct from 'array'
 then raise exception 'original reviewed cash receipt required'; end if;
 if (select count(*) from public.mc_payments where sale_id=p_sale)<>1 then raise exception 'cash ledger mismatch'; end if;
 select * into strict pay from public.mc_payments where sale_id=p_sale for update;
 select * into evidence from public.mc_pos_receipt_review where sale_id=p_sale for share;
 if not found or evidence.payment_id is distinct from pay.id
 or evidence.request_payload is distinct from sale.request_payload->'pos_review'
 or evidence.receipt_lines is distinct from sale.request_payload->'pos_receipt_lines'
 or evidence.request_payload->>'staff' is distinct from sale.staff_id::text
 or (evidence.request_payload->>'total')::bigint is distinct from pay.amount_cents
 or pay.staff_id is distinct from sale.staff_id then raise exception 'original reviewed receipt mismatch'; end if;
 if pay.provider<>'cash' or pay.external_id is distinct from 'pos:'||sale.request_key
 or pay.amount_cents is distinct from sale.subtotal_cents+sale.tax_cents
 or pay.state not in ('succeeded','refunded') then raise exception 'cash ledger mismatch'; end if;
 -- Match every original line to the persisted item ledger, with no missing or extra items.
 if exists(
 select 1 from (select * from jsonb_to_recordset(sale.request_payload->'pos_receipt_lines') x("productId" uuid,quantity integer,"unitCents" integer,"taxBps" integer,"taxCents" bigint)) s
 full join (select * from public.mc_sale_items where sale_id=p_sale) l on l.product_id=s."productId"
 where l.id is null or s."productId" is null or s.quantity is distinct from l.quantity or s."unitCents" is distinct from l.unit_cents
 or s."taxBps" is null or s."taxBps" not between 0 and 10000 or s.quantity<1 or s."unitCents"<=0
 or s."taxCents" is distinct from (s.quantity::bigint*s."unitCents"*s."taxBps"+5000)/10000)
 or (select count(*) from public.mc_sale_items where sale_id=p_sale)<>jsonb_array_length(sale.request_payload->'pos_receipt_lines')
 or (select coalesce(sum(x."taxCents"),0) from jsonb_to_recordset(sale.request_payload->'pos_receipt_lines') x("taxCents" bigint)) is distinct from sale.tax_cents
 or (select coalesce(sum(quantity::bigint*unit_cents),0) from public.mc_sale_items where sale_id=p_sale) is distinct from sale.subtotal_cents
 then raise exception 'original receipt line mismatch'; end if;
 -- A native refund that was not linked to a recorded item return is not guessed.
 if exists(select 1 from public.mc_refunds r left join public.mc_pos_return_review v on v.refund_id=r.id
 where r.payment_id=pay.id and (v.refund_id is null or v.sale_id<>p_sale or v.amount_cents<>r.amount_cents or v.request_key<>r.request_key))
 or exists(select 1 from public.mc_pos_return_review v join public.mc_refunds r on r.id=v.refund_id where v.sale_id=p_sale and r.payment_id<>pay.id)
 then raise exception 'unreconciled native refund'; end if;
 select coalesce(sum(amount_cents),0) into prior_refunds from public.mc_refunds where payment_id=pay.id;
 if prior_refunds>pay.amount_cents or (prior_refunds=pay.amount_cents) is distinct from (pay.state='refunded')
 or (pay.state='refunded') is distinct from (sale.state='refunded') then raise exception 'cash refund ledger mismatch'; end if;
 select * into previous from public.mc_pos_return_review where request_key=p_key;
 if found then
  if previous.request_payload is distinct from request or previous.sale_id<>p_sale or previous.amount_cents<>p_total
  then raise exception 'return key conflict'; end if;
  return jsonb_build_object('saleId',p_sale,'refundId',previous.refund_id,'refundCents',previous.amount_cents);
 end if;
 if sale.state<>'paid' or pay.state<>'succeeded' or exists(select 1 from public.mc_refunds where request_key=p_key)
 then raise exception 'return unavailable or key conflict'; end if;
 for item in select * from jsonb_to_recordset(p_items) x("productId" uuid,quantity integer,restock boolean) order by x."productId" loop
  if item.quantity not between 1 and 1000 then raise exception 'invalid return quantity'; end if;
  select * into receipt from jsonb_to_recordset(sale.request_payload->'pos_receipt_lines') x("productId" uuid,quantity integer,"unitCents" integer,"taxBps" integer,"taxCents" bigint) where x."productId"=item."productId";
  if not found then raise exception 'product absent from original receipt'; end if;
  select coalesce(sum(x.quantity),0) into prior_qty from public.mc_pos_return_review v
    cross join lateral jsonb_to_recordset(v.request_payload->'items') x("productId" uuid,quantity integer) where v.sale_id=p_sale and x."productId"=item."productId";
  if prior_qty+item.quantity>receipt.quantity then raise exception 'return quantity exceeds receipt'; end if;
  old_tax:=(prior_qty*receipt."unitCents"*receipt."taxBps"+5000)/10000;
  new_tax:=((prior_qty+item.quantity)*receipt."unitCents"*receipt."taxBps"+5000)/10000;
  amount:=amount+item.quantity::bigint*receipt."unitCents"+new_tax-old_tax;
  if item.restock then update public.mc_products set stock=stock+item.quantity where id=item."productId"; end if;
 end loop;
 if amount<>p_total or prior_refunds+amount>pay.amount_cents then raise exception 'reviewed refund total changed'; end if;
 refund_id:=public.mc_record_cash_refund(pay.id,p_staff,p_key,amount,p_reason);
 insert into public.mc_pos_return_review(request_key,sale_id,refund_id,request_payload,amount_cents)
 values(p_key,p_sale,refund_id,request,amount);
 insert into public.mc_audit(staff_id,action,subject_id,details) values(p_staff,'pos.cash_return_review',p_sale,jsonb_build_object('refund_id',refund_id,'request',request));
 return jsonb_build_object('saleId',p_sale,'refundId',refund_id,'refundCents',amount);
end $$;
revoke all on function public.mc_review_pos_cash_return(uuid,uuid,uuid,jsonb,bigint,text) from public,anon,authenticated,service_role;
