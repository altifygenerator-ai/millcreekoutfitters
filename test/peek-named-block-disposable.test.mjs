import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';

test('Named Peek external allocation transaction (disposable only)',async t=>{
 const db=new PGlite({extensions:{btree_gist}});
 const exec=s=>db.exec(s);
 const q=async(s,p=[]) => (await db.query(s,p)).rows[0];
 const sql=fs.readFileSync('docs/sql/peek-named-block-disposable.sql','utf8');
 const owner=randomUUID(),employee=randomUUID(),customer=randomUUID(),r1=randomUUID(),r2=randomUUID(),r3=randomUUID();
 let captured;
 const line=(tag,unit='fixture-a',changes={})=>({external_line:tag,unit_key:unit,status:'confirmed',named_assignment_verified:true,starts_at:'2090-06-01T15:00:00-05:00',ends_at:'2090-06-03T11:00:00-05:00',...changes});
 async function run(rows,opts={}){
  const payload=JSON.stringify(rows);
  const digest=(await q("select encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') d",[payload])).d;
  const a={batch:randomUUID(),actor:owner,captured,count:rows.length,digest,complete:true,...opts};
  return Number((await q('select pg_temp.mc_peek_review_import($1,$2,$3,$4,$5,$6,$7) n',[a.batch,a.actor,a.captured,a.count,a.digest,payload,a.complete])).n);
 }
 async function fails(fn,re){
  await exec('savepoint expected_failure');
  try{await assert.rejects(fn,re);}
  finally{await exec('rollback to savepoint expected_failure; release savepoint expected_failure');}
 }
 const count=async(table)=>Number((await q('select count(*) n from '+table)).n);
 try{
  await exec('create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;create schema auth;create table auth.users(id uuid primary key);set search_path=public,extensions;');
  for(const f of fs.readdirSync('supabase/migrations').sort()) await exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
  await t.test('guard rejects outside isolated transaction',async()=>{await assert.rejects(exec(sql),/empty disposable Peek fixture required/);});
  await exec("begin;set local mco.disposable_peek_review='isolated-fixture-only'");
  await exec(sql);
  await db.query("insert into auth.users(id) values($1),($2)",[owner,employee]);
  await db.query("insert into mc_staff values($1,'owner',true),($2,'employee',true)",[owner,employee]);
  await db.query("insert into mc_customers(id,name,email) values($1,'Fixture','fixture@example.invalid')",[customer]);
  for(const [id,key,name] of [[r1,'fixture-a','A'],[r2,'fixture-b','B'],[r3,'fixture-f','F']])
   await db.query("insert into mc_resources(id,name,kind,billing,rate_cents,turnaround_minutes,external_refs) values($1,$2,'cabin','night',10000,60,$3)",[id,'Synthetic '+name,JSON.stringify({peek_named_unit:key,peek_named_unit_verified:true})]);
  captured=(await q("select clock_timestamp()::text t")).t;
  await t.test('freshness count digest explicit reviewer and exact assignment required',async()=>{
   for(const [opts,regex] of [[{complete:false},/complete fresh/],[{captured:'2000-01-01Z'},/complete fresh/],[{captured:'2091-01-01Z'},/complete fresh/],[{count:2},/count or digest/],[{digest:'bad'},/count or digest/],[{actor:employee},/reviewer permission/]]) await fails(()=>run([line('one')],opts),regex);
   for(const changes of [{named_assignment_verified:false},{status:'pending'},{status:'cancelled'},{starts_at:'2090-06-01 15:00'},{guest_name:'not allowed'}]) await fails(()=>run([line('one','fixture-a',changes)]),/exact confirmed named/);
   await fails(()=>run([line('one','unknown')]),/no rows/);
   await fails(()=>run([line('one'),line('one','fixture-b')]),/duplicate/);
   assert.equal(await count('mc_allocations'),0);
   assert.equal(await count('pg_temp.mc_peek_review_batches'),0);
  });
  const batch=randomUUID();
  await t.test('exact import protects actual availability and remains separate from payments',async()=>{
   assert.equal(await run([line('one')],{batch}),1);
   assert.equal(await run([line('one')],{batch}),0);
   assert.equal(await run([line('one')]),0);
   const a=await q('select purpose,booking_id,price_cents,active from mc_allocations');
   assert.equal(a.purpose,'external');assert.equal(a.booking_id,null);assert.equal(Number(a.price_cents),0);assert.equal(a.active,true);
   const available=await q("select available from mc_availability('2090-06-01T15:00:00-05:00','2090-06-03T11:00:00-05:00','cabin') where id=$1",[r1]);
   assert.equal(available.available,false);
   await fails(()=>q('select mc_create_hold($1,$2,$3,$4,$5)',[randomUUID(),customer,JSON.stringify([{resource_id:r1,starts_at:'2090-06-01T15:00:00-05:00',ends_at:'2090-06-03T11:00:00-05:00'}]),'website',owner]),/exclusion constraint/);
   for(const table of ['mc_bookings','mc_payments','mc_insurance','mc_outbox','mc_import_records']) assert.equal(await count(table),0);
  });
  await t.test('conflicting source changes, native overlap, and partial batches cannot release or insert',async()=>{
   await fails(()=>run([line('one','fixture-b')]),/drift requires review/);
   await fails(()=>run([line('one','fixture-b')],{batch}),/batch key conflict/);
   await fails(()=>run([line('two','fixture-b'),line('another','fixture-a')]),/exclusion constraint/);
   assert.equal(await count('mc_allocations'),1);
   assert.equal(await count('pg_temp.mc_peek_review_owned_blocks'),1);
   await q('select mc_create_hold($1,$2,$3,$4,$5)',[randomUUID(),customer,JSON.stringify([{resource_id:r3,starts_at:'2090-06-01T15:00:00-05:00',ends_at:'2090-06-03T11:00:00-05:00'}]),'website',owner]);
   await fails(()=>run([line('three','fixture-f')]),/exclusion constraint/);
   assert.equal(await run([line('two','fixture-b')]),1);
   assert.equal(await count('pg_temp.mc_peek_review_owned_blocks'),2);
   assert.equal(Number((await q("select count(*) n from mc_allocations where purpose='external' and active")).n),2);
  });
  await t.test('turnaround and drift cannot be bypassed',async()=>{
   await fails(()=>run([line('back','fixture-b',{starts_at:'2090-06-03T11:30:00-05:00',ends_at:'2090-06-04T11:00:00-05:00'})]),/exclusion constraint/);
   await db.query('update mc_resources set turnaround_minutes=90 where id=$1',[r1]);
   await fails(()=>run([line('one')]),/drift requires review/);
   assert.equal(Number((await q("select count(*) n from mc_allocations where purpose='external' and active")).n),2);
  });
  await t.test('no browser or runtime grants',async()=>{
   for(const role of ['anon','authenticated','service_role']){
    await exec('set role '+role);
    try{await fails(()=>q('select * from pg_temp.mc_peek_review_owned_blocks'),/permission denied/);await fails(()=>q("select pg_temp.mc_peek_review_import(null,null,null,null,null,null,null)"),/permission denied/);}
    finally{await exec('reset role');}
   }
  });
  await exec('rollback');
  assert.equal(await count('mc_allocations'),0);
  assert.equal(await count('mc_resources'),0);
  assert.equal(await count('mc_bookings'),0);
  assert.equal(await count('mc_payments'),0);
 }finally{await db.close();}
});
