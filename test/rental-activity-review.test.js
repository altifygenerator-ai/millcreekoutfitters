import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {rentalRange,validateRentalReview} from '../lib/rental-activity-review.js';
import handler from '../api/rental-activity-review.js';
const owner=randomUUID(),employee=randomUUID(),guest=randomUUID();
const empty=(start,end)=>({start,end,asOf:new Date().toISOString(),nativeResources:0,unimportedPeekBookingRecords:0,bookedReservations:0,withRecordedPayment:0,withPendingOrReview:0,rows:[]});
test('date limits and fail closed shape',()=>{
 const d=empty('2025-03-09','2025-03-09');assert.deepEqual(rentalRange(d.start,d.end),{start:d.start,end:d.end});assert.equal(validateRentalReview(d,d),d);
 assert.throws(()=>rentalRange('2025-01-01','2025-03-09'));
 assert.throws(()=>validateRentalReview({...d,bookedReservations:1},d));
 assert.throws(()=>validateRentalReview({...d,withRecordedPayment:1},d));
});
function response(){return {headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
test('actual API gate, method, role, date, invalid response',async t=>{
 const old=process.env;process.env={...old,MCO_ENABLE_STAFF_READ:'true',MCO_ENABLE_RENTAL_REVIEW:'false',SUPABASE_URL:'https://fixture.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture'};let role='employee',reads=0,broken=false;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{if(url.endsWith('/auth/v1/user'))return Response.json({id:owner});if(url.includes('/mc_staff?'))return Response.json([{role}]);assert.ok(url.endsWith('/rpc/mc_staff_rental_activity_review'));assert.equal(opts.method,'POST');reads++;return Response.json(broken?{}:empty('2025-03-09','2025-03-09'));});
 const req={method:'GET',headers:{authorization:'Bearer fixture'},query:{start:'2025-03-09',end:'2025-03-09'}};
 const run=async r=>{const out=response();await handler(r,out);assert.equal(out.headers['Cache-Control'],'no-store');return out;};
 try{assert.equal((await run(req)).code,503);process.env.MCO_ENABLE_RENTAL_REVIEW='true';assert.equal((await run(req)).code,401);role='owner';assert.equal((await run({...req,method:'POST'})).code,405);assert.equal((await run({...req,query:{start:'bad',end:'2025-03-09'}})).code,400);assert.equal(reads,0);assert.equal((await run(req)).code,200);broken=true;assert.equal((await run(req)).code,503);}finally{process.env=old;}
});
test('actual SQL DST, distinct reservations and resource counts, excluded blocks, cancellation and payments',async()=>{
 const db=new PGlite({extensions:{btree_gist}});const q=async(s,p=[]) => (await db.query(s,p)).rows[0];
 try{
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;create schema auth;create table auth.users(id uuid primary key);set search_path=public,extensions;');
 for(const f of fs.readdirSync('supabase/migrations').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
 await db.exec(fs.readFileSync('docs/sql/staff-rental-activity-review.sql','utf8'));
 await db.query("insert into auth.users values($1),($2)",[owner,employee]);await db.query("insert into public.mc_staff values($1,'owner',true),($2,'employee',true)",[owner,employee]);
 await db.query("insert into public.mc_customers(id,name,email) values($1,'Fixture','fixture@example.invalid')",[guest]);
 const resources=await Promise.all([['Cabin A','cabin','night'],['Cabin B','cabin','night'],['UTV A','atv','hour']].map(async([n,k,b])=>(await q("insert into public.mc_resources(name,kind,rate_cents,billing) values($1,$2,100,$3) returning id",[n,k,b])).id));
 const make=async state=>(await q("insert into public.mc_bookings(customer_id,request_key,request_payload,state,source,hold_until) values($1,$2,'{}',$3,'phone','2025-03-08') returning id",[guest,randomUUID(),state])).id;
 const alloc=(rid,bid,state,a,b)=>db.query("insert into public.mc_allocations(resource_id,booking_id,active,purpose,starts_at,ends_at,blocked_until) values($1,$2,$3,'reservation',$4,$5,$5)",[rid,bid,state,a,b]);
 const booking=await make('completed'),cancel=await make('cancelled'),held=await make('held');
 for(const rid of resources.slice(0,2))await alloc(rid,booking,true,'2025-03-08T21:00:00Z','2025-03-10T16:00:00Z');
 await alloc(resources[2],booking,true,'2025-03-09T07:00:00Z','2025-03-09T10:00:00Z');
 await alloc(resources[2],cancel,false,'2025-03-09T07:00:00Z','2025-03-09T10:00:00Z');
 await alloc(resources[2],held,false,'2025-03-09T12:00:00Z','2025-03-09T13:00:00Z');
 await db.query("insert into public.mc_payments(booking_id,provider,amount_cents,state) values($1,'cash',100,'succeeded')",[booking]);
 const read=who=>q("select public.mc_staff_rental_activity_review($1,'2025-03-09','2025-03-09') r",[who]);
 const d=(await read(owner)).r;validateRentalReview(d,d);
 assert.equal(d.bookedReservations,1);assert.equal(d.withRecordedPayment,1);
 const cabin=d.rows.find(r=>r.scope==='category'&&r.kind==='cabin'),atv=d.rows.find(r=>r.scope==='category'&&r.kind==='atv');
 assert.equal(cabin.completed,1);assert.equal(cabin.bookedAllocations,2);assert.equal(cabin.bookedNights,2);
 assert.equal(atv.bookedSeconds,10800);assert.equal(atv.cancelled,1);assert.equal(atv.expired,1);
 await assert.rejects(read(employee),/staff permission/);
 await db.exec('set role service_role');await assert.rejects(read(owner),/permission denied/);await db.exec('reset role');
 assert.equal(Number((await q('select count(*) n from public.mc_bookings')).n),3);
 }finally{await db.close();}
});
