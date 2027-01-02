import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {validateCatalog,reviewCart,reviewCashTender} from '../public/pos-cart.js';
import handler,{posEnabled} from '../api/pos-review.js';
import {reviewCashReceipt,cashReceiptReviewText} from '../lib/pos-receipt-review.js';

const [version,owner,manager,employee,a,b,unknown]=Array.from({length:7},()=>randomUUID());
const catalog={version,products:[{productId:a,sku:'A',name:'Fixture A',unitCents:105,stock:5,taxBps:850},
 {productId:b,sku:'B',name:'Fixture B',unitCents:230,stock:5,taxBps:0}]};
test('review cart exact cents and reviewed zero tax, validates quantity and never creates a sale',()=>{
 const c=reviewCart(catalog,[{productId:a,quantity:3},{productId:b,quantity:1}]);
 assert.deepEqual(c,{version,lines:[{productId:a,quantity:3,unitCents:105},{productId:b,quantity:1,unitCents:230}],subtotalCents:545,taxCents:27,totalCents:572});
 for(const bad of [[{productId:a,quantity:6}],[{productId:unknown,quantity:1}],[{productId:a,quantity:1},{productId:a,quantity:1}],[{productId:a,quantity:0.5}]])assert.equal(reviewCart(catalog,bad),null);
 assert.equal(validateCatalog({...catalog,products:[{...catalog.products[0],taxBps:null}]}),null);
 assert.equal(posEnabled({MCO_ENABLE_STAFF_READ:'true'}),false);
});
test('cash tender preview computes exact change and shortfall without rounding or posting',()=>{
 const quote=reviewCart(catalog,[{productId:a,quantity:3},{productId:b,quantity:1}]);
 assert.deepEqual(reviewCashTender(quote,'6'),{receivedCents:600,changeCents:28,shortfallCents:0});
 assert.deepEqual(reviewCashTender(quote,'5.70'),{receivedCents:570,changeCents:0,shortfallCents:2});
 assert.deepEqual(reviewCashTender(quote,'5.72'),{receivedCents:572,changeCents:0,shortfallCents:0});
 for(const bad of ['','-1','1e4','5.721','1000000.00','1,000','$5.72','.99'])assert.equal(reviewCashTender(quote,bad),null);
 assert.equal(reviewCashTender(null,'5.72'),null);
});
function response(){return{headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
test('store read API requires explicit gates and owner/manager, never accepts writes',async t=>{
 const old=process.env;process.env={...old,MCO_ENABLE_STAFF_READ:'true',MCO_ENABLE_POS_REVIEW:'false',SUPABASE_URL:'https://db.example.invalid',SUPABASE_PUBLISHABLE_KEY:'dummy',SUPABASE_SERVICE_ROLE_KEY:'dummy',MCO_STAFF_HOST:'staff.example.invalid',TURNSTILE_SITE_KEY:'dummy',TURNSTILE_SECRET_KEY:'dummy'};
 let role='owner',rpc=0;
 const call=async(method='GET')=>{const res=response();await handler({method,headers:{authorization:'Bearer synthetic'}},res);assert.equal(res.headers['Cache-Control'],'no-store');return res;};
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id:owner});
  if(url.includes('/mc_staff?'))return Response.json([{role}]);
  assert.ok(url.endsWith('/rpc/mc_staff_pos_catalog_review'));assert.deepEqual(JSON.parse(opts.body),{p_staff:owner});rpc++;
  return Response.json({...catalog,private:'do not expose'});
 });
 try{
  assert.equal((await call()).code,503);process.env.MCO_ENABLE_POS_REVIEW='true';
  assert.equal((await call('POST')).code,405);role='employee';assert.equal((await call()).code,401);assert.equal(rpc,0);
  role='manager';const r=await call();assert.equal(r.code,200);assert.deepEqual(r.body,catalog);assert.equal(rpc,1);
 }finally{process.env=old;}
});
test('isolated POS cash proof uses actual sale, inventory and payment transaction, no runtime write grant',async ctx=>{
 const db=new PGlite({extensions:{btree_gist}});
 const q=async(s,p=[]) => (await db.query(s,p)).rows[0];
 const cnt=async t=>Number((await q('select count(*) n from '+t)).n);
 const cart=reviewCart(catalog,[{productId:a,quantity:3},{productId:b,quantity:1}]);
 const key=randomUUID();
 let originalSale;
 const returnCash=(receipt,key,items,total,actor=manager,reason='Synthetic merchandise return')=>q('select public.mc_review_pos_cash_return($1,$2,$3,$4,$5,$6) receipt',[actor,key,receipt,JSON.stringify(items),total,reason]);
 const readReceipt=(id,actor=manager)=>q('select public.mc_review_pos_cash_receipt($1,$2) r',[actor,id]);
 const cash=(id=key,actor=manager,ver=version,total=572,received=600,lines=cart.lines)=>q('select public.mc_review_pos_cash_sale($1,$2,$3,$4,$5,$6) receipt',[actor,id,ver,JSON.stringify(lines),total,received]);
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;create schema auth;create table auth.users(id uuid primary key);set search_path=public,extensions;');
  for(const f of fs.readdirSync('supabase/migrations').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
  await db.exec(fs.readFileSync('docs/sql/staff-pos-review.sql','utf8'));
  await db.exec(fs.readFileSync('docs/sql/staff-pos-return-review.sql','utf8'));
  await db.exec(fs.readFileSync('docs/sql/staff-pos-receipt-read-review.sql','utf8'));
  await db.query("insert into auth.users values($1),($2),($3)",[owner,manager,employee]);
  await db.query("insert into public.mc_staff values($1,'owner',true),($2,'manager',true),($3,'employee',true)",[owner,manager,employee]);
  await db.query("insert into public.mc_products(id,sku,name,price_cents,stock,tax_category) values($1,'A','Fixture A',105,5,'taxable'),($2,'B','Fixture B',230,5,'exempt'),($3,'X','Unreviewed',100,9,null)",[a,b,unknown]);
  await db.query("insert into public.mc_pos_catalog_review values($1,$2,$3,105,'taxable',850,true),($1,$4,$3,230,'exempt',0,true)",[version,a,owner,b]);
  await ctx.test('only approved active prices exposed; role and write grants enforced',async()=>{
   for(const role of ['anon','authenticated','service_role']){
    await db.exec('set role '+role);
    try{await assert.rejects(cash(),/permission denied/);
      if(role==='service_role')assert.deepEqual((await q('select public.mc_staff_pos_catalog_review($1) r',[manager])).r,catalog);
    }finally{await db.exec('reset role');}
   }
   await assert.rejects(cash(key,employee),/staff permission/);
   await db.query("update public.mc_products set price_cents=106 where id=$1",[a]);
   assert.equal((await q('select public.mc_staff_pos_catalog_review($1) r',[manager])).r.products.length,1);
   await assert.rejects(cash(),/price, tax or stock changed/);
   await db.query("update public.mc_products set price_cents=105 where id=$1",[a]);
   await assert.rejects(cash(key,manager,version,573),/reviewed total changed/);
   await assert.rejects(cash(key,manager,version,572,500),/invalid cash review/);
   await assert.rejects(cash(key,manager,randomUUID()),/catalog approval changed/);
   await assert.rejects(cash(key,manager,version,572,600,[{productId:a,quantity:2.7,unitCents:105},cart.lines[1]]),/invalid cart fields/);
   assert.equal(await cnt('public.mc_sales'),0);
  });
  await ctx.test('actual synthetic cash ledger and stock atomically match cart; retry cannot charge twice',async()=>{
   const r=(await cash()).receipt;originalSale=r.saleId;assert.equal(r.totalCents,572);assert.equal(r.changeCents,28);
   const s=await q('select subtotal_cents,tax_cents,state,booking_id from public.mc_sales where id=$1',[r.saleId]);
   assert.equal(Number(s.subtotal_cents),545);assert.equal(Number(s.tax_cents),27);assert.equal(s.state,'paid');assert.equal(s.booking_id,null);
   assert.equal(Number((await q('select amount_cents from public.mc_payments where sale_id=$1',[r.saleId])).amount_cents),572);
   assert.equal((await q('select stock from public.mc_products where id=$1',[a])).stock,2);
   assert.deepEqual((await cash()).receipt,r);
   await assert.rejects(cash(key,owner),/cash review key conflict/);
   await assert.rejects(cash(key,manager,version,572,601),/cash review key conflict/);
   await assert.rejects(cash(randomUUID()),/price, tax or stock changed/);
   assert.equal(await cnt('public.mc_sales'),1);assert.equal(await cnt('public.mc_payments'),1);assert.equal(await cnt('public.mc_outbox'),0);
  });
  await ctx.test('read-only original cash receipt preserves labels and exact tender evidence',async()=>{
   const before=(await readReceipt(originalSale)).r;
   assert.equal(before.totalCents,572);assert.equal(before.receivedCents,600);assert.equal(before.changeCents,28);assert.equal(before.netCents,572);
   assert.equal(before.lines.find(x=>x.productId===a).name,'Fixture A');
   assert.ok(cashReceiptReviewText(before).includes('REVIEW COPY — NOT A CUSTOMER RECEIPT'));
   assert.ok(cashReceiptReviewText(before).includes('Net cash $5.72'));
   assert.equal(reviewCashReceipt({...before,netCents:571}),null);
   assert.equal(reviewCashReceipt({...before,lines:[{...before.lines[0],name:'bad\nname'},...before.lines.slice(1)]}),null);
   for(const role of ['anon','authenticated','service_role']){
    await db.exec('set role '+role);try{await assert.rejects(readReceipt(originalSale),/permission denied/);}finally{await db.exec('reset role');}
   }
   await assert.rejects(readReceipt(originalSale,employee),/staff permission/);
   await db.query("update public.mc_products set name='New product name',sku='NEW' where id=$1",[a]);
   assert.deepEqual((await readReceipt(originalSale)).r,before);
   await db.query("update public.mc_products set name='Fixture A',sku='A' where id=$1",[a]);
   assert.equal(await cnt('public.mc_outbox'),0);
  });
  await ctx.test('offline return does not grant runtime, and failed refund quote cannot alter stock',async()=>{
   const request=[{productId:a,quantity:1,restock:true}],id=randomUUID();
   for(const role of ['anon','authenticated','service_role']){
    await db.exec('set role '+role);
    try{await assert.rejects(returnCash(originalSale,id,request,114),/permission denied/);
       await assert.rejects(cnt('public.mc_pos_return_review'),/permission denied/);
       await assert.rejects(cnt('public.mc_pos_receipt_review'),/permission denied/);
    }finally{await db.exec('reset role');}
   }
   await assert.rejects(returnCash(originalSale,id,request,114,employee),/staff permission/);
   await assert.rejects(returnCash(originalSale,id,request,113),/reviewed refund total changed/);
   const priorReceipt=(await q('select request_payload from public.mc_sales where id=$1',[originalSale])).request_payload;
   await db.query("update public.mc_sales set request_payload=request_payload||jsonb_build_object('pos_receipt_lines','[]'::jsonb) where id=$1",[originalSale]);
   await assert.rejects(returnCash(originalSale,id,request,114),/original reviewed receipt mismatch/);
   await assert.rejects(readReceipt(originalSale),/original receipt or cash ledger mismatch/);
   await db.query('update public.mc_sales set request_payload=$2 where id=$1',[originalSale,JSON.stringify(priorReceipt)]);
   await assert.rejects(returnCash(originalSale,id,[{productId:a,quantity:1.1,restock:true}],114),/invalid return fields/);
   await assert.rejects(returnCash(originalSale,id,[...request,...request],228),/duplicate or missing return product/);
   await assert.rejects(returnCash(originalSale,id,[{productId:unknown,quantity:1,restock:false}],100),/product absent/);
   assert.equal((await q('select stock from public.mc_products where id=$1',[a])).stock,2);
   assert.equal(await cnt('public.mc_refunds'),0);assert.equal(await cnt('public.mc_pos_return_review'),0);
  });
  await ctx.test('original receipt prices govern partial/full returns and only saleable goods restore stock',async()=>{
   const id=randomUUID(),request=[{productId:a,quantity:1,restock:true}];
   await db.query('update public.mc_products set price_cents=999 where id=$1',[a]);
   await db.query('update public.mc_pos_catalog_review set tax_bps=99 where product_id=$1',[a]);
   const result=(await returnCash(originalSale,id,request,114)).receipt;
   assert.equal(result.refundCents,114);
   const partial=(await readReceipt(originalSale)).r;assert.equal(partial.refundedCents,114);assert.equal(partial.netCents,458);assert.ok(cashReceiptReviewText(partial).includes('Partially refunded'));
   assert.deepEqual((await returnCash(originalSale,id,request,114)).receipt,result);
   await assert.rejects(returnCash(originalSale,id,request,114,owner),/return key conflict/);
   await assert.rejects(returnCash(originalSale,id,request,114,manager,'Different reason'),/return key conflict/);
   await assert.rejects(returnCash(originalSale,id,[{...request[0],restock:false}],114),/return key conflict/);
   await assert.rejects(returnCash(originalSale,randomUUID(),[{productId:a,quantity:3,restock:true}],342),/return quantity exceeds receipt/);
   const second=randomUUID();await returnCash(originalSale,second,[{productId:a,quantity:1,restock:false}],114);
   assert.equal((await q('select stock from public.mc_products where id=$1',[a])).stock,3);
   assert.equal((await q('select state from public.mc_sales where id=$1',[originalSale])).state,'paid');
   assert.equal((await q('select state from public.mc_payments where sale_id=$1',[originalSale])).state,'succeeded');
   const finalId=randomUUID(),finalItems=[{productId:a,quantity:1,restock:true},{productId:b,quantity:1,restock:true}];
   const final=(await returnCash(originalSale,finalId,finalItems,344)).receipt;
   assert.deepEqual((await returnCash(originalSale,finalId,finalItems,344)).receipt,final);
   const full=(await readReceipt(originalSale)).r;assert.equal(full.refundedCents,572);assert.equal(full.netCents,0);assert.ok(cashReceiptReviewText(full).includes('Fully refunded'));
   assert.equal((await q('select state from public.mc_sales where id=$1',[originalSale])).state,'refunded');
   assert.equal((await q('select state from public.mc_payments where sale_id=$1',[originalSale])).state,'refunded');
   assert.equal((await q('select stock from public.mc_products where id=$1',[a])).stock,4);
   assert.equal((await q('select stock from public.mc_products where id=$1',[b])).stock,5);
   await assert.rejects(returnCash(originalSale,randomUUID(),request,114),/return unavailable/);
   assert.equal(await cnt('public.mc_sales'),1);assert.equal(await cnt('public.mc_payments'),1);
   assert.equal(await cnt('public.mc_refunds'),3);assert.equal(await cnt('public.mc_pos_return_review'),3);
   const total=await q('select sum(amount_cents) total from public.mc_refunds');assert.equal(Number(total.total),572);
   const report=(await q("select public.mc_financial_summary($1,'2000-01-01','2100-01-01') r",[manager])).r;
   assert.equal(report.pos_cash_received_cents,572);assert.equal(report.cash_refunded_cents,572);assert.equal(report.booking_cash_received_cents,0);assert.equal(report.stripe_received_cents,0);
   assert.equal(await cnt('public.mc_outbox'),0);
  });
  await ctx.test('split-return tax rounding reconciles to the cent and unmatched legacy refund fails closed',async()=>{
   await db.query("update public.mc_products set price_cents=199,tax_category='taxable' where id=$1",[a]);
   await db.query("update public.mc_pos_catalog_review set price_cents=199,tax_bps=725 where product_id=$1",[a]);
   const receipt=(await cash(randomUUID(),manager,version,640,700,[{productId:a,quantity:3,unitCents:199}])).receipt;
   let sum=0;for(const cents of [213,214,213]){
    await returnCash(receipt.saleId,randomUUID(),[{productId:a,quantity:1,restock:true}],cents);sum+=cents;
   }
   assert.equal(sum,640);assert.equal((await q('select state from public.mc_sales where id=$1',[receipt.saleId])).state,'refunded');
   const other=(await cash(randomUUID(),manager,version,213,300,[{productId:a,quantity:1,unitCents:199}])).receipt;
   const pay=(await q('select id from public.mc_payments where sale_id=$1',[other.saleId])).id;
   await q('select public.mc_record_cash_refund($1,$2,$3,1,$4)',[pay,manager,randomUUID(),'Synthetic legacy adjustment']);
   const before=(await q('select stock from public.mc_products where id=$1',[a])).stock;
   await assert.rejects(returnCash(other.saleId,randomUUID(),[{productId:a,quantity:1,restock:true}],213),/unreconciled native refund/);
   await assert.rejects(readReceipt(other.saleId),/unreconciled native refund/);
   assert.equal((await q('select stock from public.mc_products where id=$1',[a])).stock,before);
   assert.equal(await cnt('public.mc_outbox'),0);
  });
 }finally{await db.close();}
});
