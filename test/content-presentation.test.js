import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {PHOTO_CHOICES,PRESENTATION_VERSION,validPresentation,presentationBaseline} from '../public/content-presentation-baseline.js';
import handler from '../api/content-draft.js';
const owner=crypto.randomUUID(),manager=crypto.randomUUID(),employee=crypto.randomUUID();
test('reviewed image choices exist; cannot inject an arbitrary image or change unrelated visibility',()=>{
 assert.equal(Object.keys(PHOTO_CHOICES).length,21);
 for(const page of ['faq','events','blog'])assert.equal(presentationBaseline(page),null);
 for(const [page,list] of Object.entries(PHOTO_CHOICES)){
  for(const [id,alt] of list){assert.ok(fs.existsSync('public/media/'+id));assert.ok(alt);assert.equal(validPresentation(page,id,page==='guided-tours'?true:null),true);}
  assert.equal(validPresentation(page,'https://invalid.example/x',null),false);
 }
 for(const page of Object.keys(PHOTO_CHOICES).filter(k=>!['home','lodging','cabins','camping-and-rv-sites','utv-rentals','guided-tours','about'].includes(k))){
  const html=fs.readFileSync('public/'+page+'/index.html','utf8');const header=html.split('<main')[1].split(/<\/section>|<section class="guest-section">/)[0];
  assert.ok(header.includes('/media/'+presentationBaseline(page).hero),page);
 }
 assert.equal(validPresentation('cabins','cabin.webp',false),false);
 assert.equal(validPresentation('guided-tours','trailhead-rides.webp',null),false);
 assert.equal(presentationBaseline('__proto__'),null);
 assert.equal(presentationBaseline('lodging').hero,'campground-overview.webp');
 assert.equal(presentationBaseline('cabins').hero,'deluxe-double-queen-example.webp');
 for(const [page,route] of [['lodging','lodging'],['cabins','cabins']]) { const html=fs.readFileSync('public/'+route+'/index.html','utf8'); const intro=html.split('class="guest-page-intro"')[1].split('<section')[0]; assert.ok(intro.includes('/media/'+presentationBaseline(page).hero)); }
});
test('owner-authenticated API uses exact draft fields only and validates receipt',async t=>{
 const old=process.env;
 process.env={...old,SUPABASE_URL:'https://db.example.invalid',SUPABASE_PUBLISHABLE_KEY:'dummy',SUPABASE_SERVICE_ROLE_KEY:'dummy',MCO_STAFF_HOST:'staff.example.invalid',TURNSTILE_SITE_KEY:'dummy',TURNSTILE_SECRET_KEY:'dummy',MCO_ENABLE_STAFF_READ:'true',MCO_ENABLE_CONTENT_DRAFTS:'true'};
 let role='manager',count=0,last;
 const revision=crypto.randomUUID(),draft={hero:'blue-loop.webp',toursVisible:false,sourceVersion:PRESENTATION_VERSION,revision};
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id:manager});
  if(url.includes('/mc_staff?'))return Response.json([{role}]);
  assert.ok(url.endsWith('/rpc/mc_presentation_draft_review'));count++;last=JSON.parse(opts.body);return Response.json(last.p_hero===null?null:draft);
 });
 const base={method:'POST',headers:{origin:'https://staff.example.invalid','content-type':'application/json',authorization:'Bearer fixture'},body:{scope:'presentation',page:'guided-tours',expectedRevision:null,hero:'blue-loop.webp',toursVisible:false}};
 const run=async(change={})=>{const r={setHeader(){},status(n){this.code=n;return this},json(b){this.body=b;return this}};await handler({...base,...change},r);return r;};
 try{
  assert.equal((await run({body:{...base.body,hero:'https://evil.example'}})).code,400);
  assert.equal((await run({body:{...base.body,publish:true}})).code,400);
  role='employee';assert.equal((await run()).code,401);assert.equal(count,0);
  role='manager';assert.equal((await run({method:'GET',query:{scope:'presentation',page:'guided-tours'}})).body.draft,null);
  assert.deepEqual((await run()).body.draft,draft);
  assert.deepEqual(last,{p_page:'guided-tours',p_staff:manager,p_version:PRESENTATION_VERSION,p_expected:null,p_hero:'blue-loop.webp',p_tours_visible:false});
 }finally{process.env=old;}
});
test('actual isolated database stores proposed visibility and photo only, preserves published fields; stale revision denied',async()=>{
 const db=new PGlite({extensions:{btree_gist}});
 try{
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema extensions; create schema auth; create table auth.users(id uuid primary key);set search_path=public,extensions;');
  for(const f of fs.readdirSync('supabase/migrations').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
  await db.exec(fs.readFileSync('docs/sql/content-presentation-draft-review.sql','utf8'));
  for(const [id,role] of [[owner,'owner'],[manager,'manager'],[employee,'employee']]){await db.query('insert into auth.users values($1)',[id]);await db.query('insert into mc_staff values($1,$2,true)',[id,role]);}
  const q=async(s,p=[])=>(await db.query(s,p)).rows[0];
  const call=async({page='guided-tours',staff=owner,version=PRESENTATION_VERSION,expected=null,hero=null,visible=null}={})=>(await q('select mc_presentation_draft_review($1,$2,$3,$4,$5,$6) d',[page,staff,version,expected,hero,visible])).d;
  for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(call(),/permission denied/);await db.exec('reset role');}
  await db.exec('set role service_role');
  assert.equal(await call(),null);
  await assert.rejects(call({staff:employee}),/staff permission/);
  await assert.rejects(call({hero:'evil.webp',visible:false}),/invalid photo/);
  await assert.rejects(call({page:'cabins',hero:'cabin.webp',visible:false}),/invalid photo/);
  const first=await call({hero:'blue-loop.webp',visible:false});
  assert.equal(first.toursVisible,false);
  await db.query("update mc_content set published=$1,published_at='2026-01-01T00:00:00Z' where slug='presentation:guided-tours'",[{hero:'trailhead-rides.webp',toursVisible:true}]);
  const before=await q("select published,published_at from mc_content where slug='presentation:guided-tours'");
  await assert.rejects(call({hero:'trailhead-rides.webp',visible:true}),/stale revision/);
  const second=await call({staff:manager,expected:first.revision,hero:'trailhead-rides.webp',visible:true});
  assert.equal(second.toursVisible,true);assert.notEqual(first.revision,second.revision);
  assert.deepEqual(await q("select published,published_at from mc_content where slug='presentation:guided-tours'"),before);
  assert.deepEqual(await call(),second);
  for(const [page,list] of Object.entries(PHOTO_CHOICES).filter(([key])=>key!=='guided-tours')){
   const saved=await call({page,hero:list[0][0]});assert.equal(saved.hero,list[0][0]);assert.equal(saved.toursVisible,null);
   assert.deepEqual(await call({page}),saved);
  }
  await assert.rejects(call({page:'faq',hero:'creek.webp'}),/unknown page/);
  for(const table of ['mc_bookings','mc_allocations','mc_payments','mc_outbox'])assert.equal((await q('select count(*)::int n from '+table)).n,0);
 }finally{await db.close();}
});
