import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {SECTION_SLOTS,sectionBaseline,validSection} from '../public/content-section-baseline.js';
import handler from '../api/content-draft.js';
const owner=crypto.randomUUID(),manager=crypto.randomUUID(),employee=crypto.randomUUID();
const id='home:guided-tours',base=sectionBaseline(id);
const keys=Object.keys(SECTION_SLOTS);
test('65 scoped section drafts cover twelve pages; exact source versions and local photo choices',()=>{
 assert.equal(keys.length,65);
 assert.equal(new Set(keys.map(k=>SECTION_SLOTS[k].page)).size,12);
 for(const [slot,v] of Object.entries(SECTION_SLOTS)){
  const {sourceVersion,...manifest}=v;
  assert.equal(createHash('sha256').update(JSON.stringify(manifest)).digest('hex'),sourceVersion);
  assert.equal(validSection(slot,v.title,v.body,v.photo),true);
  assert.equal(validSection(slot,'<img onerror=x>',v.body,v.photo),false);
  assert.equal(validSection(slot,v.title,v.body,'https://evil.example/x'),false);
  assert.equal(validSection(slot,v.title,'',v.photo),false);
  for(const [photo,alt] of v.choices){assert.ok(fs.existsSync('public/media/'+photo));assert.ok(alt);assert.ok(validSection(slot,v.title,v.body,photo));}
 }
 assert.equal(sectionBaseline('__proto__'),null);
 assert.equal(keys.filter(k=>k.startsWith('faq:')).length,14);assert.equal(keys.filter(k=>k.startsWith('gallery:')).length,12);
 assert.equal(keys.some(k=>/cancellation-policy|pets-allowed/.test(k)),false);
 assert.equal(validSection('gallery:photo-1','Alt','Caption','campground-overview.webp'),true);
 assert.equal(validSection('cabins:deluxe-double','Cabin title','Body','bunk-cabin-example.webp'),false);
 assert.equal(validSection('about:weekend','About title','Body','campground-overview.webp'),false);
});
test('API verifies role, same-origin, allowed section fields, versioned exact receipt; no publish method',async t=>{
 const old=process.env;
 process.env={...old,SUPABASE_URL:'https://db.example.invalid',SUPABASE_PUBLISHABLE_KEY:'dummy',SUPABASE_SERVICE_ROLE_KEY:'dummy',MCO_STAFF_HOST:'staff.example.invalid',TURNSTILE_SITE_KEY:'dummy',TURNSTILE_SECRET_KEY:'dummy',MCO_ENABLE_STAFF_READ:'true',MCO_ENABLE_CONTENT_DRAFTS:'true'};
 let role='manager',calls=0,last,wrong=false;
 const revision=crypto.randomUUID(),draft={title:'Ride the trails',body:'Meet in Combs.',photo:'blue-loop.webp',sourceVersion:base.sourceVersion,revision};
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id:manager});
  if(url.includes('/mc_staff?'))return Response.json([{role}]);
  assert.ok(url.endsWith('/rpc/mc_section_draft_review'));calls++;last=JSON.parse(opts.body);
  return Response.json(last.p_title===null?null:wrong?{...draft,title:'wrong receipt'}:draft);
 });
 const req={method:'POST',headers:{origin:'https://staff.example.invalid','content-type':'application/json',authorization:'Bearer fixture'},body:{scope:'section',slot:id,expectedRevision:null,title:draft.title,body:draft.body,photo:draft.photo}};
 const run=async(change={})=>{const r={setHeader(){},status(n){this.code=n;return this},json(b){this.body=b;return this}};await handler({...req,...change},r);return r;};
 try{
  assert.equal((await run({body:{...req.body,photo:'evil.webp'}})).code,400);
  assert.equal((await run({body:{...req.body,publish:true}})).code,400);
  assert.equal((await run({body:{...req.body,title:'<script>'}})).code,400);
  assert.equal((await run({headers:{...req.headers,origin:'https://evil.example'}})).code,403);
  assert.equal((await run({method:'DELETE'})).code,405);
  role='employee';assert.equal((await run()).code,401);assert.equal(calls,0);
  role='manager';assert.equal((await run({method:'GET',query:{scope:'section',slot:id}})).body.draft,null);
  assert.deepEqual((await run()).body.draft,draft);
  assert.deepEqual(last,{p_slot:id,p_staff:manager,p_version:base.sourceVersion,p_expected:null,p_title:draft.title,p_body:draft.body,p_photo:draft.photo});
  wrong=true;assert.equal((await run()).code,503);
  process.env.MCO_ENABLE_CONTENT_DRAFTS='false';assert.equal((await run()).code,503);
 }finally{process.env=old;}
});
test('isolated database validates every section and version, role, stale edit, text-only, and published-state preservation',async()=>{
 const db=new PGlite({extensions:{btree_gist}});
 try{
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema extensions; create schema auth; create table auth.users(id uuid primary key);set search_path=public,extensions;');
  for(const f of fs.readdirSync('supabase/migrations').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
  await db.exec(fs.readFileSync('docs/sql/content-section-draft-review.sql','utf8'));
  for(const [who,role] of [[owner,'owner'],[manager,'manager'],[employee,'employee']]){
   await db.query('insert into auth.users values($1)',[who]);await db.query('insert into mc_staff values($1,$2,true)',[who,role]);
  }
  const q=async(s,p=[])=>(await db.query(s,p)).rows[0];
  const call=async({slot=id,staff=owner,version=SECTION_SLOTS[slot]?.sourceVersion,expected=null,title=null,body=null,photo=null}={})=>(await q('select mc_section_draft_review($1,$2,$3,$4,$5,$6,$7) d',[slot,staff,version,expected,title,body,photo])).d;
  for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(call(),/permission denied/);await db.exec('reset role');}
  await db.exec('set role service_role');
  await assert.rejects(call({staff:employee}),/staff permission/);
  await assert.rejects(call({version:'wrong'}),/unknown source version/);
  await assert.rejects(call({slot:'bogus',version:'bogus'}),/unknown slot/);
  await assert.rejects(call({title:'<html>',body:'Good',photo:'creek.webp'}),/invalid section/);
  await assert.rejects(call({title:'Good',body:'Bad\u0007',photo:'creek.webp'}),/invalid section/);
  await assert.rejects(call({title:'Good',body:'Good',photo:'evil.webp'}),/invalid section/);
  await assert.rejects(call({slot:'about:weekend',title:'Good',body:'Good',photo:'creek.webp'}),/invalid section/);
  const saved=new Map();
  for(const [slot,v] of Object.entries(SECTION_SLOTS)){
   assert.equal(await call({slot}),null);
   const d=await call({slot,title:v.title,body:v.body,photo:v.photo});
   assert.equal(d.sourceVersion,v.sourceVersion);assert.deepEqual(await call({slot}),d);saved.set(slot,d);
  }
  const first=saved.get(id);
  await db.query("update mc_content set published=$1,published_at='2026-01-01T00:00:00Z' where slug=$2",[{title:'live',photo:'original'},'section:'+id]);
  const before=await q("select published,published_at from mc_content where slug=$1",['section:'+id]);
  await assert.rejects(call({title:'New',body:'Copy',photo:'blue-loop.webp'}),/stale revision/);
  const changed=await call({staff:manager,expected:first.revision,title:'New',body:'Copy',photo:'blue-loop.webp'});
  assert.notEqual(changed.revision,first.revision);
  assert.deepEqual(await q("select published,published_at from mc_content where slug=$1",['section:'+id]),before);
  assert.equal((await q("select count(*)::int n from mc_audit where action='content.section.draft'")).n,keys.length+1);
  // A malformed existing draft must fail closed instead of being silently overwritten.
  await db.query("update mc_content set draft='[]'::jsonb where slug=$1",['section:'+id]);
  await assert.rejects(call(),/existing section draft requires review/);
  for(const table of ['mc_bookings','mc_allocations','mc_payments','mc_sales','mc_outbox'])assert.equal((await q('select count(*)::int n from '+table)).n,0);
 }finally{await db.close();}
});
