import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {RELEASE_ENTRIES,RELEASE_MANIFEST_VERSION,validReleasePreview} from '../public/content-release-baseline.js';
import handler from '../api/content-draft.js';
const owner=crypto.randomUUID(),manager=crypto.randomUUID(),employee=crypto.randomUUID();
const design=crypto.randomUUID(),tree='a'.repeat(40);
const design2=crypto.randomUUID(),tree2='b'.repeat(40);
const fixture=()=>({designId:design,sourceTree:tree,manifestVersion:RELEASE_MANIFEST_VERSION,currentRelease:null,entries:Object.fromEntries(Object.entries(RELEASE_ENTRIES).map(([k,e])=>[k,{revision:null,sourceVersion:e.sourceVersion,values:{...e.baseline}}]))});
test('release manifest binds all 110 literal slots and refuses missing, extra, unsafe, mixed or unversioned data',()=>{
 assert.equal(Object.keys(RELEASE_ENTRIES).length,110);
 assert.equal(createHash('sha256').update(JSON.stringify(RELEASE_ENTRIES)).digest('hex'),RELEASE_MANIFEST_VERSION);
 assert.ok(RELEASE_ENTRIES['intro:faq']);assert.equal(RELEASE_ENTRIES['presentation:faq'],undefined);assert.ok(RELEASE_ENTRIES['presentation:group-tours']);
 const f=fixture();assert.ok(validReleasePreview(f,{designId:design,sourceTree:tree}));
 const copy=()=>structuredClone(f);
 const missing=copy();delete missing.entries['intro:home'];assert.equal(validReleasePreview(missing),false);
 const extra=copy();extra.entries.extra={};assert.equal(validReleasePreview(extra),false);
 const changed=copy();changed.entries['intro:home'].values.headline='Changed without revision';assert.equal(validReleasePreview(changed),false);
 const unsafe=copy();unsafe.entries['intro:home'].revision=crypto.randomUUID();unsafe.entries['intro:home'].values.headline='<img>';assert.equal(validReleasePreview(unsafe),false);
 const malicious=copy();malicious.entries['section:home:guided-tours'].revision=crypto.randomUUID();malicious.entries['section:home:guided-tours'].values.photo='https://evil.example/x';assert.equal(validReleasePreview(malicious),false);
 const badVersion=copy();badVersion.entries['presentation:home'].sourceVersion='wrong';assert.equal(validReleasePreview(badVersion),false);
 assert.equal(validReleasePreview(f,{designId:design2,sourceTree:tree}),false);
 assert.equal(validReleasePreview(f,{designId:design,sourceTree:tree2}),false);
});
test('staff preview API is separately disabled by default, exact design bound and GET only',async t=>{
 const old=process.env;
 process.env={...old,SUPABASE_URL:'https://db.example.invalid',SUPABASE_PUBLISHABLE_KEY:'dummy',SUPABASE_SERVICE_ROLE_KEY:'dummy',MCO_STAFF_HOST:'staff.example.invalid',TURNSTILE_SITE_KEY:'dummy',TURNSTILE_SECRET_KEY:'dummy',MCO_ENABLE_STAFF_READ:'true',MCO_ENABLE_CONTENT_DRAFTS:'true'};
 let calls=0,role='manager',bad=false,last;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id:manager});
  if(url.includes('/mc_staff?'))return Response.json([{role}]);
  assert.ok(url.endsWith('/rpc/mc_content_release_review'));calls++;last=JSON.parse(opts.body);
  return Response.json(bad?{...fixture(),sourceTree:tree2}:fixture());
 });
 const req={method:'GET',headers:{authorization:'Bearer fixture'},query:{scope:'release-preview'}};
 const run=async(change={})=>{const r={setHeader(){},status(n){this.code=n;return this},json(b){this.body=b;return this}};await handler({...req,...change},r);return r;};
 try{
  assert.equal((await run()).code,503);assert.equal(calls,0);
  process.env.MCO_ENABLE_CONTENT_RELEASE_REVIEW='true';process.env.MCO_CONTENT_RELEASE_REVIEW_ID=design;process.env.MCO_CONTENT_RELEASE_SOURCE_TREE=tree;
  role='employee';assert.equal((await run()).code,401);assert.equal(calls,0);role='manager';
  assert.equal((await run({query:{scope:'release-preview',publish:'true'}})).code,400);assert.equal(calls,0);
  assert.equal((await run({method:'POST',headers:{...req.headers,origin:'https://staff.example.invalid','content-type':'application/json'},body:{scope:'release-preview',publish:true}})).code,405);assert.equal(calls,0);
  assert.deepEqual((await run()).body,fixture());
  assert.deepEqual(last,{p_design:design,p_staff:manager,p_action:'preview',p_expected_current:null,p_preview:null,p_target:null});
  bad=true;assert.equal((await run()).code,409);
 }finally{process.env=old;}
});
test('actual disposable release preview, exact revision-bound publish and rollback; immutable old snapshots and no live content/payment mutations',async()=>{
 const db=new PGlite({extensions:{btree_gist}});
 try{
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema extensions; create schema auth; create table auth.users(id uuid primary key);set search_path=public,extensions;');
  for(const f of fs.readdirSync('supabase/migrations').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
  for(const f of ['content-intro-draft-review.sql','content-presentation-draft-review.sql','content-section-draft-review.sql','content-release-manifest-review.sql','content-release-review.sql'])await db.exec(fs.readFileSync('docs/sql/'+f,'utf8'));
  for(const [who,role] of [[owner,'owner'],[manager,'manager'],[employee,'employee']]){
   await db.query('insert into auth.users values($1)',[who]);await db.query('insert into mc_staff values($1,$2,true)',[who,role]);
  }
  const q=async(s,p=[])=>(await db.query(s,p)).rows[0];
  const call=async({who=manager,which=design,action='preview',current=null,preview=null,target=null}={})=>(await q('select mc_content_release_review($1,$2,$3,$4,$5,$6) d',[which,who,action,current,preview,target])).d;
  const register=async(id,source,version,who=owner)=>db.query('insert into mc_content_release_design_review(id,source_tree,manifest_version,approved_by,approved_at) values($1,$2,$3,$4,now())',[id,source,version,who]);
  assert.deepEqual((await q('select mc_content_release_manifest_review() m')).m,{version:RELEASE_MANIFEST_VERSION,entries:RELEASE_ENTRIES});
  for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(call(),/permission denied/);await db.exec('reset role');}
  await db.exec('set role service_role');await assert.rejects(call(),/approved design required/);await db.exec('reset role');
  await register(design,tree,RELEASE_MANIFEST_VERSION);await register(design2,tree2,RELEASE_MANIFEST_VERSION);
  const wrong=crypto.randomUUID();await register(wrong,'c'.repeat(40),'d'.repeat(64));
  const wrongOwner=crypto.randomUUID();await register(wrongOwner,'e'.repeat(40),RELEASE_MANIFEST_VERSION,manager);
  await db.exec('set role service_role');
  await assert.rejects(call({which:wrong}),/design manifest mismatch/);
  await assert.rejects(call({which:wrongOwner}),/approval no longer active/);
  await assert.rejects(call({who:employee}),/staff permission/);
  const original=await call();assert.deepEqual(original,fixture());assert.ok(validReleasePreview(original,{designId:design,sourceTree:tree}));
  const intro=RELEASE_ENTRIES['intro:home'],section=RELEASE_ENTRIES['section:home:guided-tours'];
  const edit=async(expected,title)=>(await q('select mc_intro_draft_review($1,$2,$3,$4,$5,$6) d',['home',manager,intro.sourceVersion,expected,title,'Weekend copy.'])).d;
  const first=await edit(null,'Weekend rides');
  await q("select mc_section_draft_review($1,$2,$3,null,$4,$5,$6)",['home:guided-tours',manager,section.sourceVersion,'Local trail tours','Enjoy the trails.','blue-loop.webp']);
  await db.query("update mc_content set published=$1,published_at='2026-01-01T00:00:00Z' where slug='intro:home'",[{headline:'original live'}]);
  const liveBefore=await q("select published,published_at from mc_content where slug='intro:home'");
  const preview=await call();assert.ok(validReleasePreview(preview));assert.equal(preview.entries['intro:home'].values.headline,'Weekend rides');
  assert.equal(preview.entries['section:home:guided-tours'].values.photo,'blue-loop.webp');
  await assert.rejects(call({who:manager,action:'publish',preview}),/owner release approval/);
  await assert.rejects(call({who:owner,action:'publish',preview:original}),/stale or altered preview/);
  const tampered=structuredClone(preview);tampered.entries['intro:home'].values.headline='Different';await assert.rejects(call({who:owner,action:'publish',preview:tampered}),/stale or altered preview/);
  const second=await edit(first.revision,'Updated rides');await assert.rejects(call({who:owner,action:'publish',preview}),/stale or altered preview/);
  const p1=await call(),r1=await call({who:owner,action:'publish',preview:p1});assert.equal(r1.reviewOnly,true);assert.equal(r1.previousRelease,null);
  const s1=(await q('select snapshot from mc_content_release_snapshot_review where id=$1',[r1.activeRelease])).snapshot;assert.deepEqual(s1,p1);
  await assert.rejects(call({who:owner,action:'publish',preview:p1}),/stale release pointer/);
  await assert.rejects(call({who:owner,action:'publish',current:r1.activeRelease,preview:await call()}),/no revised content/);
  await edit(second.revision,'Latest rides');
  const p2=await call(),r2=await call({who:owner,action:'publish',current:r1.activeRelease,preview:p2});assert.equal(r2.previousRelease,r1.activeRelease);
  await assert.rejects(call({who:manager,action:'rollback',current:r2.activeRelease,target:r1.activeRelease,preview:s1}),/owner release approval/);
  await assert.rejects(call({who:owner,action:'rollback',current:r1.activeRelease,target:r1.activeRelease,preview:s1}),/stale release pointer/);
  await assert.rejects(call({who:owner,action:'rollback',current:r2.activeRelease,target:r1.activeRelease,preview:p2}),/rollback snapshot mismatch/);
  const pOther=await call({which:design2}),rOther=await call({who:owner,which:design2,action:'publish',preview:pOther});
  await assert.rejects(call({who:owner,action:'rollback',current:r2.activeRelease,target:rOther.activeRelease,preview:pOther}),/rollback snapshot mismatch/);
  const rolled=await call({who:owner,action:'rollback',current:r2.activeRelease,target:r1.activeRelease,preview:s1});assert.equal(rolled.activeRelease,r1.activeRelease);
  assert.deepEqual((await q('select snapshot from mc_content_release_snapshot_review where id=$1',[r1.activeRelease])).snapshot,p1);
  assert.equal((await call()).entries['intro:home'].values.headline,'Latest rides'); // drafts unchanged
  await assert.rejects(db.query('update mc_content_release_snapshot_review set snapshot=$1 where id=$2',[{},r1.activeRelease]),/permission denied/);
  await assert.rejects(db.query('update mc_content_release_design_review set approved_by=$1 where id=$2',[manager,design]),/permission denied/);
  const originalPointer=await call({who:owner,action:'rollback',current:r1.activeRelease,target:null,preview:null});assert.equal(originalPointer.activeRelease,null);
  assert.deepEqual(await q("select published,published_at from mc_content where slug='intro:home'"),liveBefore);
  assert.equal((await q("select count(*)::int n from mc_content_release_snapshot_review")).n,3);
  assert.equal((await q("select count(*)::int n from mc_audit where action='content.release.review.publish'")).n,3);
  assert.equal((await q("select count(*)::int n from mc_audit where action='content.release.review.rollback'")).n,2);
  for(const table of ['mc_bookings','mc_allocations','mc_payments','mc_sales','mc_outbox'])assert.equal((await q('select count(*)::int n from '+table)).n,0);
 }finally{await db.close();}
});
