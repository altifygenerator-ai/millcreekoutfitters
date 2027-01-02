import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {ledgerRange,validateLedger,completeLedgerPeriods,validateLedgerComparison} from '../lib/ledger-review.js';
import handler from '../api/ledger-review.js';
import {ledgerTotals,ledgerCsv} from '../public/ledger-compare-view.js';
const owner=randomUUID(),manager=randomUUID(),employee=randomUUID(),inactive=randomUUID(),guest=randomUUID(),booking=randomUUID(),sale=randomUUID();
const empty=(start,end)=>({start,end,asOf:new Date().toISOString(),rows:['booking','pos'].flatMap(scope=>['cash','stripe'].map(provider=>({scope,provider,grossCents:0,refundCents:0,netCents:0,pendingCount:0,reviewCount:0})))});
test('inclusive Central Time date validation, 31 dates maximum, not future or malformed',()=>{
 const now=new Date('2026-12-31T04:00:00Z');
 assert.deepEqual(ledgerRange('2026-12-01','2026-12-30',now),{start:'2026-12-01',end:'2026-12-30'});
 for(const [s,e] of [['2026-11-29','2026-12-30'],['2026-12-01','2026-12-31'],['2026-02-30','2026-03-01'],['2026-12-30','2026-12-29'],['1999-12-31','1999-12-31']])assert.throws(()=>ledgerRange(s,e,now));
});
test('strict four-bucket payload, negative refund-only period, no extra fields or unsafe amounts',()=>{
 const d=empty('2026-01-01','2026-01-02'),range={start:d.start,end:d.end};
 d.rows[0].refundCents=500;d.rows[0].netCents=-500;assert.equal(validateLedger(d,range),d);
 for(const bad of [{...d,customer:'secret'},{...d,rows:d.rows.slice(1)},{...d,asOf:'bad'},{...d,rows:[d.rows[0],...d.rows.slice(0,3)]},{...d,rows:[{...d.rows[0],netCents:0},...d.rows.slice(1)]},{...d,rows:[{...d.rows[0],grossCents:2**53},...d.rows.slice(1)]}])assert.throws(()=>validateLedger(bad,range));
});
test('complete Central weeks and months are distinct across year, DST and leap day',()=>{
 const now=new Date('2027-01-02T04:00:00Z');
 assert.deepEqual(completeLedgerPeriods('month',now),{current:{start:'2026-12-01',end:'2026-12-31'},prior:{start:'2026-11-01',end:'2026-11-30'}});
 assert.deepEqual(completeLedgerPeriods('week',now),{current:{start:'2026-12-21',end:'2026-12-27'},prior:{start:'2026-12-14',end:'2026-12-20'}});
 assert.deepEqual(completeLedgerPeriods('month',new Date('2024-03-02T12:00:00Z')).current,{start:'2024-02-01',end:'2024-02-29'});
 assert.throws(()=>completeLedgerPeriods('year',now));
 const ranges=completeLedgerPeriods('month',now),d={period:'month',current:empty(ranges.current.start,ranges.current.end),prior:empty(ranges.prior.start,ranges.prior.end)};
 d.current.asOf=d.prior.asOf=now.toISOString();
 d.current.rows[0].refundCents=500;d.current.rows[0].netCents=-500;
 assert.deepEqual(validateLedgerComparison(d,'month',now),d);
 assert.equal(ledgerTotals(d.current).netCents,-500);
 const csv=ledgerCsv([d.prior,d.current]);assert.equal(csv.trim().split('\r\n').length,9);assert.match(csv,/"-500"/);
 assert.throws(()=>validateLedgerComparison({...d,prior:{...d.prior,asOf:new Date(+now-1000).toISOString()}},'month',now));
});
function response(){return {headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
test('actual ledger API denies disabled, unauthenticated, employee, invalid range and POST, and fails closed',async t=>{
 const old=process.env;process.env={...old,MCO_ENABLE_STAFF_READ:'true',MCO_ENABLE_LEDGER_REVIEW:'false',SUPABASE_URL:'https://fixture.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture'};
 let role='employee',reads=0,broken=false;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{if(url.endsWith('/auth/v1/user'))return Response.json({id:owner});if(url.includes('/mc_staff?'))return Response.json([{role}]);assert.ok(url.endsWith('/rpc/mc_staff_ledger_review'));assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');assert.deepEqual(JSON.parse(opts.body),{p_staff:owner,p_start:'2025-03-09',p_end:'2025-03-09'});reads++;return Response.json(broken?{}:empty('2025-03-09','2025-03-09'));});
 const req={method:'GET',headers:{authorization:'Bearer fixture'},query:{start:'2025-03-09',end:'2025-03-09'}};
 const run=async r=>{const out=response();await handler(r,out);assert.equal(out.headers['Cache-Control'],'no-store');return out;};
 try{assert.equal((await run(req)).code,503);process.env.MCO_ENABLE_LEDGER_REVIEW='true';assert.equal((await run({...req,headers:{}})).code,401);assert.equal((await run(req)).code,401);role='manager';assert.equal((await run({...req,method:'POST'})).code,405);assert.equal((await run({...req,query:{start:'2025-03-09',end:'2025-05-09'}})).code,400);assert.equal(reads,0);assert.equal((await run(req)).code,200);broken=true;assert.equal((await run(req)).code,503);assert.equal(reads,2);}finally{process.env=old;}
});
test('isolated actual SQL snapshot separates payment and refund event periods including DST; no writes or runtime grants',async()=>{
 const db=new PGlite({extensions:{btree_gist}});const q=async(s,p=[]) => (await db.query(s,p)).rows[0];
 const pay=async(scope,provider,amount,state,time)=>{const id=randomUUID();await db.query('insert into public.mc_payments(id,booking_id,sale_id,provider,amount_cents,state,created_at) values($1,$2,$3,$4,$5,$6,$7)',[id,scope==='booking'?booking:null,scope==='pos'?sale:null,provider,amount,state,time]);return id;};
 const refund=(id,amount,time)=>db.query("insert into public.mc_refunds(payment_id,request_key,amount_cents,reason,staff_id,created_at) values($1,$2,$3,'fixture',$4,$5)",[id,randomUUID(),amount,owner,time]);
 const read=(staff=owner,s='2025-03-09',e=s)=>q('select public.mc_staff_ledger_review($1,$2,$3) r',[staff,s,e]);
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;create schema auth;create table auth.users(id uuid primary key);set search_path=public,extensions;');
  for(const f of fs.readdirSync('supabase/migrations').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
  await db.exec(fs.readFileSync('docs/sql/staff-ledger-read-review.sql','utf8'));
  await db.query('insert into auth.users values($1),($2),($3),($4)',[owner,manager,employee,inactive]);await db.query("insert into public.mc_staff values($1,'owner',true),($2,'manager',true),($3,'employee',true),($4,'owner',false)",[owner,manager,employee,inactive]);
  await db.query("insert into public.mc_customers(id,name,email) values($1,'fixture','fixture@example.invalid')",[guest]);await db.query("insert into public.mc_bookings(id,customer_id,request_key,request_payload,state,source,hold_until) values($1,$2,$3,'{}','confirmed','website',now())",[booking,guest,randomUUID()]);await db.query("insert into public.mc_sales(id,state) values($1,'paid')",[sale]);
  // Spring-forward day: 06:00Z March 9 through 05:00Z March 10.
  const earlier=await pay('booking','cash',1000,'refunded','2025-03-09T05:59:59Z');
  await refund(earlier,1000,'2025-03-09T06:00:00Z');
  const cash=await pay('booking','cash',700,'succeeded','2025-03-09T06:00:00Z');await refund(cash,100,'2025-03-09T18:00:00Z');
  await pay('booking','stripe',500,'succeeded','2025-03-10T04:59:59Z');
  await pay('pos','cash',250,'succeeded','2025-03-09T18:00:00Z');
  await pay('pos','stripe',400,'pending','2025-03-09T18:00:00Z');
  await pay('pos','stripe',300,'review','2025-03-09T18:00:00Z');
  await pay('pos','stripe',100,'failed','2025-03-09T18:00:00Z');
  await pay('pos','cash',999,'succeeded','2025-03-10T05:00:00Z');
  const r=(await read(manager)).r;
  assert.deepEqual(r.rows.map(x=>[x.scope,x.provider,x.grossCents,x.refundCents,x.netCents,x.pendingCount,x.reviewCount]),[['booking','cash',700,1100,-400,0,0],['booking','stripe',500,0,500,0,0],['pos','cash',250,0,250,0,0],['pos','stripe',0,0,0,1,1]]);
  assert.equal((await read(owner,'2025-03-10')).r.rows[2].grossCents,999);
  assert.ok((await read(owner,'2025-03-11')).r.rows.every(x=>x.grossCents===0&&x.refundCents===0));
  for(const who of [employee,inactive])await assert.rejects(read(who),/staff permission/);
  await assert.rejects(read(owner,'2025-01-01','2025-03-01'),/invalid ledger review dates/);
  for(const role of ['anon','authenticated','service_role']){await db.exec('set role '+role);try{await assert.rejects(read(),/permission denied/);}finally{await db.exec('reset role');}}
  await db.exec('grant execute on function public.mc_staff_ledger_review(uuid,date,date) to service_role;set role service_role');
  try{assert.deepEqual((await read(manager)).r.rows,r.rows);await assert.rejects(read(employee),/staff permission/);}finally{await db.exec('reset role');}
  assert.equal(Number((await q('select count(*) n from public.mc_payments')).n),8);assert.equal(Number((await q('select count(*) n from public.mc_refunds')).n),2);assert.equal(Number((await q('select count(*) n from public.mc_outbox')).n),0);
  const periods=completeLedgerPeriods('month'),left=periods.prior.start,right=periods.current.start;
  await pay('booking','cash',111,'succeeded',left+'T12:00:00Z');
  await pay('pos','stripe',222,'succeeded',right+'T12:00:00Z');
  const cmp=(await q("select public.mc_staff_ledger_period_compare($1,'month') r",[manager])).r;
  assert.deepEqual(cmp.current.start,periods.current.start);assert.equal(cmp.current.asOf,cmp.prior.asOf);
  assert.equal(cmp.prior.rows[0].grossCents,111);assert.equal(cmp.current.rows[3].grossCents,222);
  await assert.rejects(q("select public.mc_staff_ledger_period_compare($1,'month') r",[employee]),/staff permission/);
  await db.exec('set role service_role');try{await assert.rejects(q("select public.mc_staff_ledger_period_compare($1,'month') r",[manager]),/permission denied/);}finally{await db.exec('reset role');}
    const failed=await pay('booking','cash',100,'failed','2025-03-09T18:00:00Z');await refund(failed,100,'2025-03-09T19:00:00Z');await assert.rejects(read(),/inconsistent refund record/);
 }finally{await db.close();}
});
