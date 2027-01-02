import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { StorageClient } from '@supabase/storage-js';
import {normalizePhoto,stageContentPhoto,photoStageConfig,verifiedStagedBytes} from '../lib/content-photo-stage.js';
const bucket='mco-content-review-private';
const owner={id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',role:'owner'};
const options={design:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',source:'a'.repeat(40),bucket,isolatedProject:'https://isolated-fixture.supabase.co'};
const env={VERCEL_ENV:'preview',MCO_ENABLE_STAFF_READ:'true',MCO_ENABLE_CONTENT_DRAFTS:'true',MCO_ENABLE_CONTENT_RELEASE_REVIEW:'true',MCO_ENABLE_CONTENT_PHOTO_STAGE_REVIEW:'true',MCO_CONTENT_STAGE_BUCKET:bucket,MCO_CONTENT_STAGE_PROJECT_URL:options.isolatedProject,MCO_CONTENT_RELEASE_REVIEW_ID:options.design,MCO_CONTENT_RELEASE_SOURCE_TREE:options.source};
const goodPhoto=await sharp({create:{width:2100,height:1200,channels:3,background:'#91431d'}}).jpeg().withMetadata({orientation:6}).toBuffer();
const input={alt:'Mill Creek cabin interior',base64:goodPhoto.toString('base64'),rightsConfirmed:true,slot:'cabins:deluxe-double-queen'};
// Use a reviewed page hero slot, which is stable independent of the section naming.
input.slot='photo:cabins';
function fixture({publicBucket=false,wrongMime=false,corrupt=false}={}){
 const objects=new Map(),calls=[];
 const storage=new StorageClient(options.isolatedProject+'/storage/v1',{Authorization:'Bearer fixture-only'},async(url,init={})=>{
  const u=new URL(url),method=init.method||'GET';calls.push({path:u.pathname,method,headers:new Headers(init.headers)});
  assert.equal(u.origin,options.isolatedProject);
  if(u.pathname===`/storage/v1/bucket/${bucket}`)return Response.json({id:bucket,name:bucket,public:publicBucket,file_size_limit:1_000_000,allowed_mime_types:wrongMime?['image/*']:['image/webp']});
  if(method==='POST'&&u.pathname.startsWith(`/storage/v1/object/${bucket}/`)){
   const key=u.pathname.split(`/object/${bucket}/`)[1];
   assert.equal(new Headers(init.headers).get('x-upsert'),'false');
   if(objects.has(key))return Response.json({message:'Duplicate',statusCode:'409'},{status:409});
   objects.set(key,Buffer.from(init.body));return Response.json({Key:bucket+'/'+key,Id:'synthetic'});
  }
  if(method==='GET'&&u.pathname.includes(`/object/${bucket}/`)){
   const key=u.pathname.split(`/object/${bucket}/`)[1],data=objects.get(key);
   return data?new Response(corrupt?Buffer.alloc(data.length):data,{headers:{'Content-Type':'image/webp'}}):Response.json({message:'missing'},{status:404});
  }
  if(method==='GET'&&u.pathname.includes(`/object/authenticated/${bucket}/`)){
   const key=u.pathname.split(`/object/authenticated/${bucket}/`)[1],data=objects.get(key);
   return data?new Response(corrupt?Buffer.alloc(data.length):data,{headers:{'Content-Type':'image/webp'}}):Response.json({message:'missing'},{status:404});
  }
  throw Error('Unexpected storage request');
 });return {storage,objects,calls};
}
test('private photo staging configuration refuses production or missing exact preview gate',()=>{
 assert.deepEqual(photoStageConfig(env),options);
 for(const field of Object.keys(env))assert.equal(photoStageConfig({...env,[field]:undefined}),null,field);
 assert.equal(photoStageConfig({...env,VERCEL_ENV:'production'}),null);
 assert.equal(photoStageConfig({...env,MCO_CONTENT_STAGE_BUCKET:'public-assets'}),null);
});
test('actual image decode, orientation and resize strips embedded metadata and normalizes',async()=>{
 const a=await normalizePhoto(input.base64),b=await normalizePhoto(input.base64);
 assert.equal(a.sha256,b.sha256);assert.equal(a.width,914);assert.equal(a.height,1600);
 const m=await sharp(a.data).metadata();assert.equal(m.format,'webp');assert.equal(m.exif,undefined);assert.equal(m.icc,undefined);
 assert.equal(createHash('sha256').update(a.data).digest('hex'),a.sha256);
});
test('reject invalid base64, unsupported magic, corrupted, tiny or excessive payload',async()=>{
 for(const value of ['not base64',Buffer.from('<svg>evil</svg>').toString('base64'),goodPhoto.subarray(0,20).toString('base64'),Buffer.alloc(3_000_001).toString('base64'),(await sharp({create:{width:10,height:10,channels:3,background:'red'}}).png().toBuffer()).toString('base64')])await assert.rejects(normalizePhoto(value));
});
test('actual SDK transport verifies immutable review storage readback; exact retry returns same receipt',async()=>{
 const f=fixture();const a=await stageContentPhoto(input,owner,options,f.storage);const b=await stageContentPhoto(input,owner,options,f.storage);
 assert.deepEqual(a,b);assert.equal(a.status,'staged-review-only');assert.equal(f.objects.size,1);assert.equal(f.calls.filter(x=>x.method==='POST').length,2);
 assert.equal(a.url,undefined);assert.equal(a.design,options.design);assert.equal(a.slot,input.slot);assert.equal(a.alt,input.alt);
 assert.equal(a.size,[...f.objects.values()][0].length);assert.match(a.assetId,/^[0-9a-f]{64}$/);
 assert.equal(f.calls.some(x=>['PUT','DELETE','PATCH'].includes(x.method)),false);
});
test('reject unknown slot, staff manager, missing rights, public or permissive bucket and corrupt readback',async()=>{
 const f=fixture();for(const i of [{...input,slot:'../../test'},{...input,rightsConfirmed:false},{...input,alt:'<script>'}])await assert.rejects(stageContentPhoto(i,owner,options,f.storage));
 await assert.rejects(stageContentPhoto(input,{...owner,role:'manager'},options,f.storage));assert.equal(f.calls.length,0);
 for(const opts of [{publicBucket:true},{wrongMime:true}]){const f=fixture(opts);await assert.rejects(stageContentPhoto(input,owner,options,f.storage));assert.equal(f.calls.some(x=>x.method==='POST'),false);}
 const bad=fixture({corrupt:true});await assert.rejects(stageContentPhoto(input,owner,options,bad.storage),/stage not verified/);
});

test('private attachment preview revalidates binding and reads exact normalized bytes, rejecting corrupt or cross-slot data',async()=>{
 const f=fixture(),receipt=await stageContentPhoto(input,owner,options,f.storage);
 const bytes=await verifiedStagedBytes(receipt,options,input.slot,f.storage);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),receipt.sha256);
 await assert.rejects(verifiedStagedBytes(receipt,options,'photo:home',f.storage));
 await assert.rejects(verifiedStagedBytes({...receipt,alt:'Different description'},options,input.slot,f.storage));
 await assert.rejects(verifiedStagedBytes({...receipt,width:receipt.width-1},options,input.slot,f.storage));
 const key=[...f.objects.keys()][0];f.objects.set(key,Buffer.alloc(bytes.length));
 await assert.rejects(verifiedStagedBytes(receipt,options,input.slot,f.storage),/candidate mismatch/);
 assert.equal(f.calls.filter(x=>x.method==='POST').length,1);
});
