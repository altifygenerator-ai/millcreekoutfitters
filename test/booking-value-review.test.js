import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {validateBookingValue} from '../lib/booking-value-review.js';
import handler from '../api/booking-value-review.js';
const empty=()=>({start:'2025-03-09',end:'2025-03-09',asOf:new Date().toISOString(),sources:['website','phone','walk_in','peek','airbnb','vrbo','other'].map(source=>({source,count:0})),booked:0,unverified:0,subtotalCents:null,taxUnknown:0,bookingTaxCents:null,rows:null});
test('empty and incomplete amount breakdown cannot display zeros',()=>{const d=empty();assert.equal(validateBookingValue(d,d),d);assert.throws(()=>validateBookingValue({...d,subtotalCents:0},d));assert.throws(()=>validateBookingValue({...d,booked:1,unverified:1},d));});
function response(){return {headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
test('API gates, owner/manager authorization and unavailable response',async t=>{
 const old=process.env;process.env={...old,MCO_ENABLE_STAFF_READ:'true',MCO_ENABLE_BOOKING_VALUE_REVIEW:'false',SUPABASE_URL:'https://fixture.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture'};let role='employee',reads=0,broken=false;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{if(url.endsWith('/auth/v1/user'))return Response.json({id:randomUUID()});if(url.includes('/mc_staff?'))return Response.json([{role}]);assert.ok(url.endsWith('/rpc/mc_staff_booking_value_review'));assert.equal(opts.method,'POST');reads++;return Response.json(broken?{}:empty());});
 const req={method:'GET',headers:{authorization:'Bearer fixture'},query:{start:'2025-03-09',end:'2025-03-09'}};const run=async r=>{const out=response();await handler(r,out);assert.equal(out.headers['Cache-Control'],'no-store');return out;};
 try{assert.equal((await run(req)).code,503);process.env.MCO_ENABLE_BOOKING_VALUE_REVIEW='true';assert.equal((await run(req)).code,401);role='manager';assert.equal((await run({...req,method:'POST'})).code,405);assert.equal(reads,0);assert.equal((await run(req)).code,200);broken=true;assert.equal((await run(req)).code,503);}finally{process.env=old;}
});
test('native exact resource totals and source counts, missing price evidence suppresses all amounts',async()=>{
 const db=new PGlite({extensions:{btree_gist}});const q=async(s,p=[]) => (await db.query(s,p)).rows[0],owner=randomUUID(),guest=randomUUID();
 try{
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;create schema auth;create table auth.users(id uuid primary key);set search_path=public,extensions;');
 for(const f of fs.readdirSync('supabase/migrations').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
 await db.exec(fs.readFileSync('docs/sql/staff-booking-value-review.sql','utf8'));
 await db.query('insert into auth.users values($1)',[owner]);await db.query("insert into public.mc_staff values($1,'owner',true)",[owner]);await db.query("insert into public.mc_customers(id,name,email) values($1,'Fixture','fixture@example.invalid')",[guest]);
 const c=(await q("insert into public.mc_resources(name,kind,rate_cents,billing) values('Cabin','cabin',12000,'night') returning id")).id,u=(await q("insert into public.mc_resources(name,kind,rate_cents,billing) values('UTV','atv',5000,'hour') returning id")).id;
 const first='2099-03-09T21:00:00Z',last='2099-03-10T16:00:00Z',uth='2099-03-10T11:00:00Z',ute='2099-03-10T13:00:00Z';
 const items=[{resource_id:c,starts_at:first,ends_at:last},{resource_id:u,starts_at:uth,ends_at:ute}];
 const b=(await q("select public.mc_create_hold($1,$2,$3,'phone',$4) id",[randomUUID(),guest,JSON.stringify(items),owner])).id;
 await db.query("update public.mc_bookings set state='confirmed',created_at='2025-03-09T08:00:00Z',tax_cents=500 where id=$1",[b]);
 const read=()=>q("select public.mc_staff_booking_value_review($1,'2025-03-09','2025-03-09') r",[owner]);
 let d=(await read()).r;validateBookingValue(d,d);
 assert.equal(d.subtotalCents,22000);assert.equal(d.bookingTaxCents,500);assert.equal(d.rows.find(r=>r.scope==='resource'&&r.name==='Cabin').cents,12000);assert.equal(d.rows.find(r=>r.scope==='resource'&&r.name==='UTV').cents,10000);assert.equal(d.sources.find(s=>s.source==='phone').count,1);
 await db.query("update public.mc_bookings set tax_cents=null where id=$1",[b]);d=(await read()).r;assert.equal(d.bookingTaxCents,null);assert.equal(d.taxUnknown,1);assert.equal(d.subtotalCents,22000);
 await db.query("update public.mc_allocations set rate_snapshot='[]' where resource_id=$1",[u]);d=(await read()).r;assert.equal(d.unverified,1);assert.equal(d.rows,null);assert.equal(d.subtotalCents,null);validateBookingValue(d,d);
 await db.exec('set role service_role');await assert.rejects(read(),/permission denied/);await db.exec('reset role');
 }finally{await db.close();}
});
