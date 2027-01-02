import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';import {RELEASE_MANIFEST_VERSION,RELEASE_ENTRIES} from '../public/content-release-baseline.js';
const owner=crypto.randomUUID(),manager=crypto.randomUUID(),design=crypto.randomUUID(),source='a'.repeat(40),slot='home:guided-tours';
test('private attachment binds actual saved draft, stale CAS and source, blocks release while preserving published data',async()=>{
 const db=new PGlite({extensions:{btree_gist}});
 try{
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;create schema auth;create table auth.users(id uuid primary key);set search_path=public,extensions;');
 for(const f of fs.readdirSync('supabase/migrations').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
 for(const f of ['content-intro-draft-review.sql','content-presentation-draft-review.sql','content-section-draft-review.sql','content-release-manifest-review.sql','content-release-review.sql'])await db.exec(fs.readFileSync('docs/sql/'+f,'utf8'));
 for(const [id,role] of [[owner,'owner'],[manager,'manager']]){await db.query('insert into auth.users values($1)',[id]);await db.query('insert into mc_staff values($1,$2,true)',[id,role]);}
 await db.query("insert into mc_content_release_design_review(id,source_tree,manifest_version,approved_by,approved_at) values($1,$2,$3,$4,now())",[design,source,RELEASE_MANIFEST_VERSION,owner]);
 const q=async(s,p=[])=>(await db.query(s,p)).rows[0].d;
 const asset={status:'staged-review-only',design,source,slot,alt:'Cabin interior',sha256:'b'.repeat(64),assetId:'c'.repeat(64),width:400,height:300,size:500};
 const call=({action='read',staff=owner,expected=null,draft=null,payload=null,tree=source}={})=>q('select mc_photo_attachment_review($1,$2,$3,$4,$5,$6,$7,$8) d',[design,tree,staff,slot,action,expected,draft,payload]);
 const base=RELEASE_ENTRIES['section:'+slot];
 const edit=(expected)=>q('select mc_section_draft_review($1,$2,$3,$4,$5,$6,$7) d',[slot,owner,base.sourceVersion,expected,'A saved title','A saved sentence.',base.baseline.photo]);
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(call(),/permission denied/);await db.exec('reset role');}
 await db.exec('set role service_role');
 await assert.rejects(call({staff:manager}),/owner required/);
 await assert.rejects(call({tree:'9'.repeat(40)}),/approved source/);
 await assert.rejects(call({action:'attach',draft:crypto.randomUUID(),payload:asset}),/stale or missing/);
 const d=await edit(null);
 await assert.rejects(call({action:'attach',draft:d.revision,payload:{...asset,slot:'another:slot'}}),/invalid candidate/);
 const a=await call({action:'attach',draft:d.revision,payload:asset});
 assert.equal(a.attachment.stale,false);assert.deepEqual(a.attachment.asset,asset);assert.deepEqual(await call(),a);
 await assert.rejects(call({action:'attach',draft:d.revision,payload:asset}),/stale or missing/);
 const preview=await q('select mc_content_release_review($1,$2,$3,$4,$5,$6) d',[design,owner,'preview',null,null,null]);
 assert.equal(preview.entries['section:'+slot].values.photo,base.baseline.photo);
 await assert.rejects(q('select mc_content_release_review($1,$2,$3,$4,$5,$6) d',[design,owner,'publish',null,preview,null]),/private photo attachments/);
 await edit(d.revision);assert.equal((await call()).attachment.stale,true);
 await assert.rejects(call({action:'detach',expected:crypto.randomUUID()}),/stale or missing/);
 assert.equal((await call({action:'detach',expected:a.attachment.revision})).attachment,null);
 await db.exec('reset role');
 assert.equal(await q("select count(*)::int d from mc_content where published is not null"),0);
 assert.equal(await q("select count(*)::int d from mc_content_release_snapshot_review"),0);
 }finally{await db.close();}
});
