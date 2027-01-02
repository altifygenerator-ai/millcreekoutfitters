-- Candidate-only read proof. No host installation, runtime grants or receipt delivery.
-- A stable statement snapshot prevents mixing new returns with old sale totals.
create function public.mc_review_pos_cash_receipt(p_staff uuid,p_sale uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare sale public.mc_sales%rowtype; pay public.mc_payments%rowtype;
 evidence public.mc_pos_receipt_review%rowtype; refunded bigint; received bigint;
begin
 perform public.mc_require_staff(p_staff,true);
 select * into strict sale from public.mc_sales where id=p_sale;
 if sale.booking_id is not null or sale.state not in ('paid','refunded')
 or (select count(*) from public.mc_payments where sale_id=p_sale)<>1
 then raise exception 'reviewed standalone receipt unavailable'; end if;
 select * into strict pay from public.mc_payments where sale_id=p_sale;
 select * into strict evidence from public.mc_pos_receipt_review where sale_id=p_sale;
 if evidence.payment_id is distinct from pay.id
 or evidence.request_payload is distinct from sale.request_payload->'pos_review'
 or evidence.receipt_lines is distinct from sale.request_payload->'pos_receipt_lines'
 or evidence.request_payload->>'staff' is distinct from sale.staff_id::text
 or pay.staff_id is distinct from sale.staff_id
 or pay.provider<>'cash' or pay.external_id is distinct from 'pos:'||sale.request_key
 or pay.amount_cents is distinct from sale.subtotal_cents+sale.tax_cents
 or (evidence.request_payload->>'total')::bigint is distinct from pay.amount_cents
 or pay.state not in ('succeeded','refunded')
 or jsonb_typeof(evidence.receipt_lines) is distinct from 'array'
 then raise exception 'original receipt or cash ledger mismatch'; end if;
 received:=(evidence.request_payload->>'received')::bigint;
 if received is null or received<pay.amount_cents or received>99999999
 then raise exception 'original tender mismatch'; end if;
 if jsonb_array_length(evidence.receipt_lines) not between 1 and 100
 or (select count(*) from public.mc_sale_items where sale_id=p_sale)<>jsonb_array_length(evidence.receipt_lines)
 or (select count(distinct x."productId") from jsonb_to_recordset(evidence.receipt_lines) x("productId" uuid))<>jsonb_array_length(evidence.receipt_lines)
 or exists(
 select 1 from (select * from jsonb_to_recordset(evidence.receipt_lines) x("productId" uuid,quantity integer,"unitCents" integer,"taxBps" integer,"taxCents" bigint,sku text,name text)) s
 full join (select * from public.mc_sale_items where sale_id=p_sale) l on l.product_id=s."productId"
 where l.id is null or s."productId" is null or s.quantity is distinct from l.quantity
 or s."unitCents" is distinct from l.unit_cents or s.quantity not between 1 and 1000 or s."unitCents"<=0
 or s."taxBps" is null or s."taxBps" not between 0 and 10000
 or s."taxCents" is distinct from (s.quantity::bigint*s."unitCents"*s."taxBps"+5000)/10000
 or s.sku is null or (length(btrim(s.sku))<1 or length(s.sku)>200) or s.sku ~ '[[:cntrl:]]'
 or s.name is null or (length(btrim(s.name))<1 or length(s.name)>200) or s.name ~ '[[:cntrl:]]')
 or (select coalesce(sum(x."taxCents"),0) from jsonb_to_recordset(evidence.receipt_lines) x("taxCents" bigint)) is distinct from sale.tax_cents
 or (select coalesce(sum(quantity::bigint*unit_cents),0) from public.mc_sale_items where sale_id=p_sale) is distinct from sale.subtotal_cents
 then raise exception 'original item evidence mismatch'; end if;
 if exists(select 1 from public.mc_refunds r left join public.mc_pos_return_review v on v.refund_id=r.id
 where r.payment_id=pay.id and (v.refund_id is null or v.sale_id<>p_sale or v.amount_cents<>r.amount_cents or v.request_key<>r.request_key))
 or exists(select 1 from public.mc_pos_return_review v join public.mc_refunds r on r.id=v.refund_id where v.sale_id=p_sale and r.payment_id<>pay.id)
 then raise exception 'unreconciled native refund'; end if;
 select coalesce(sum(amount_cents),0) into refunded from public.mc_refunds where payment_id=pay.id;
 if refunded>pay.amount_cents or (refunded=pay.amount_cents) is distinct from (pay.state='refunded')
 or (pay.state='refunded') is distinct from (sale.state='refunded')
 then raise exception 'cash refund ledger mismatch'; end if;
 return jsonb_build_object('saleId',sale.id,'createdAt',sale.created_at,'currency','USD',
 'state',sale.state,'lines',evidence.receipt_lines,'subtotalCents',sale.subtotal_cents,
 'taxCents',sale.tax_cents,'totalCents',pay.amount_cents,'receivedCents',received,
 'changeCents',received-pay.amount_cents,'refundedCents',refunded,'netCents',pay.amount_cents-refunded);
end $$;
revoke all on function public.mc_review_pos_cash_receipt(uuid,uuid) from public,anon,authenticated,service_role;
