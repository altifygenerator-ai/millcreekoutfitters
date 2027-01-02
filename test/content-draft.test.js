import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import handler,{cmsEnabled} from '../api/content-draft.js';
import {INTRO_PAGES} from '../public/content-intro-baseline.js';
const base=INTRO_PAGES.home, owner=crypto.randomUUID(), manager=crypto.randomUUID(), employee=crypto.randomUUID(), inactive=crypto.randomUUID(), rev=crypto.randomUUID();
const decode=s=>s.replaceAll('&amp;','&').replaceAll('&#39;',"'").replaceAll('&quot;','"');
test('24 exact static page introductions, no guest-side draft loader',()=>{
  assert.equal(Object.keys(INTRO_PAGES).length,24);
  for(const p of Object.values(INTRO_PAGES)){
    const src=fs.readFileSync('public'+(p.path==='/'?'/index.html':p.path+'/index.html'),'utf8');
    const [,h,i]=src.match(/<h1>(.*?)<\/h1>\s*(?:<p class="area-date">.*?<\/p>\s*)?<p(?: [^>]*)?>(.*?)<\/p>/s);
    assert.equal(p.headline,decode(h));assert.equal(p.intro,decode(i));
    assert.equal(p.sourceVersion,createHash('sha256').update(p.headline+'\n'+p.intro).digest('hex'));
    assert.ok(!src.includes('content-draft'));
  }
});
test('feature gate, API role, origin, strict page and fields, receipt',async t=>{
  const old=process.env;
  process.env={...old,SUPABASE_URL:'https://db.example.invalid',SUPABASE_PUBLISHABLE_KEY:'dummy',SUPABASE_SERVICE_ROLE_KEY:'dummy',
    MCO_STAFF_HOST:'staff.example.invalid',TURNSTILE_SITE_KEY:'dummy',TURNSTILE_SECRET_KEY:'dummy',MCO_ENABLE_STAFF_READ:'true',MCO_ENABLE_CONTENT_DRAFTS:'false'};
  let role='owner',calls=0,mode='ok',last;
  const doc={headline:'A new heading',intro:'Opening copy.',sourceVersion:base.sourceVersion,revision:rev};
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    if(url.endsWith('/auth/v1/user'))return Response.json({id:owner});
    if(url.includes('/mc_staff?'))return Response.json([{role}]);
    assert.ok(url.endsWith('/rpc/mc_intro_draft_review'));
    calls++;last=JSON.parse(opts.body);
    return mode==='conflict'?Response.json({private:'secret'}, {status:409}):Response.json(mode==='invalid'?{...doc,more:'secret'}:last.p_headline===null?null:doc);
  });
  const req={method:'POST',headers:{origin:'https://staff.example.invalid','content-type':'application/json',authorization:'Bearer fixture'},body:{page:'home',expectedRevision:null,headline:doc.headline,intro:doc.intro}};
  async function run(change={}){const res={setHeader(k,v){assert.equal(k,'Cache-Control');assert.equal(v,'no-store')},status(n){this.code=n;return this},json(v){this.body=v;return this}}; await handler({...req,...change},res);return res;}
  try{
    assert.equal(cmsEnabled(),false);assert.equal((await run()).code,503);assert.equal(calls,0);
    process.env.MCO_ENABLE_CONTENT_DRAFTS='true';assert.equal(cmsEnabled(),true);
    assert.equal((await run({headers:{...req.headers,origin:'https://wrong.invalid'}})).code,403);
    role='employee';assert.equal((await run()).code,401);
    role='manager';assert.equal((await run({body:{...req.body,staff:owner}})).code,400);
    assert.equal((await run({body:{...req.body,page:'__proto__'}})).code,400);
    assert.equal((await run({body:{...req.body,intro:'<script>bad</script>'}})).code,400);
    assert.equal((await run({body:{...req.body,expectedRevision:'bad'}})).code,400);assert.equal(calls,0);
    assert.equal((await run({method:'GET',query:{page:'home'}})).body.draft,null);
    const ok=await run();assert.equal(ok.code,200);assert.deepEqual(ok.body.draft,doc);
    assert.deepEqual(last,{p_page:'home',p_staff:owner,p_version:base.sourceVersion,p_expected:null,p_headline:doc.headline,p_intro:doc.intro});
    mode='conflict';const bad=await run();assert.equal(bad.code,409);assert.ok(!JSON.stringify(bad).includes('secret'));
    mode='invalid';assert.equal((await run()).code,503);
  }finally{process.env=old;}
});
test('disposable actual private schema: draft creation, revision conflicts, role and published safeguards',async()=>{
  const db=new PGlite({extensions:{btree_gist}});
  try{
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema extensions; create schema auth; create table auth.users(id uuid primary key);set search_path=public,extensions;');
    for(const f of fs.readdirSync('supabase/migrations').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
    await db.exec(fs.readFileSync('docs/sql/content-intro-draft-review.sql','utf8'));
    for(const [id,role,active] of [[owner,'owner',true],[manager,'manager',true],[employee,'employee',true],[inactive,'manager',false]]){
      await db.query('insert into auth.users values($1)',[id]);await db.query('insert into mc_staff values($1,$2,$3)',[id,role,active]);
    }
    const query=async(sql,params=[])=>(await db.query(sql,params)).rows[0];
    const call=async(opts={})=>(await query('select mc_intro_draft_review($1,$2,$3,$4,$5,$6) as draft',[opts.page??'home',opts.staff??owner,opts.version??base.sourceVersion,opts.expected??null,opts.headline??null,opts.intro??null])).draft;
    for(const role of ['anon','authenticated']){
      await db.exec('set role '+role);await assert.rejects(call(),/permission denied/);await db.exec('reset role');
    }
    await db.exec('set role service_role');
    assert.equal(await call(),null);
    await assert.rejects(call({staff:employee}),/staff permission/);await assert.rejects(call({staff:inactive}),/staff permission/);
    await assert.rejects(call({version:'wrong'}),/source version/);await assert.rejects(call({page:'rates'}),/unknown page/);
    await assert.rejects(call({headline:'<div>',intro:'text'}),/invalid plain text/);
    const first=await call({headline:'Trail weekends',intro:'Come ride with us.'});assert.match(first.revision,/^[a-f0-9-]{36}$/);
    assert.deepEqual(await call(),first);
    await db.query("update mc_content set published=$1,published_at='2026-01-01T00:00:00Z' where slug='intro:home'",[{headline:'Live copy'}]);
    const before=await query("select published,published_at from mc_content where slug='intro:home'");
    await assert.rejects(call({headline:'stale',intro:'No overwrite'}),/stale revision/);
    const second=await call({staff:manager,expected:first.revision,headline:'New copy',intro:'Original details preserved.'});assert.notEqual(first.revision,second.revision);
    assert.deepEqual(await query("select published,published_at from mc_content where slug='intro:home'"),before);
    await assert.rejects(call({expected:first.revision,headline:'stale again',intro:'Retried'}),/stale revision/);
    assert.deepEqual(await call(),second);
    await db.query("insert into mc_content (slug,draft) values('intro:cabins','{}')");
    await assert.rejects(call({page:'cabins',version:INTRO_PAGES.cabins.sourceVersion}),/existing draft requires review/);
    assert.equal((await query("select count(*)::int n from mc_audit where action='content.intro.draft'")).n,2);
    for(const [page,p] of Object.entries(INTRO_PAGES).filter(([key])=>!['home','cabins'].includes(key))){
      const draft=await call({page,version:p.sourceVersion,headline:p.headline,intro:p.intro});
      assert.equal(draft.headline,p.headline);assert.equal(draft.intro,p.intro);
      assert.deepEqual(await call({page,version:p.sourceVersion}),draft);
      assert.equal((await query("select published from mc_content where slug=$1",['intro:'+page])).published,null);
    }
    for(const table of ['mc_bookings','mc_allocations','mc_payments','mc_outbox'])assert.equal((await query('select count(*)::int n from '+table)).n,0);
  }finally{await db.close();}
});
