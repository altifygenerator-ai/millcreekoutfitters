import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { StorageClient } from '@supabase/storage-js';
import { serviceHeaders, respond } from './supabase.js';
import { sectionBaseline } from '../public/content-section-baseline.js';
import { PHOTO_CHOICES } from '../public/content-presentation-baseline.js';

// Deliberately preview-only. No public upload, URL, CMS draft or release mutation.
const BUCKET='mco-content-review-private';
const MAX_INPUT=3_000_000, MAX_OUTPUT=1_000_000, MAX_PIXELS=24_000_000;
const hex=(bytes)=>createHash('sha256').update(bytes).digest('hex');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tree=/^[0-9a-f]{40}$/;
const b64=/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const altValid=(v)=>typeof v==='string'&&v===v.trim()&&v.length>=3&&v.length<=180&&!/[<>\x00-\x1f\x7f]/u.test(v);
const validSlot=(slot)=>typeof slot==='string'&&((slot.startsWith('photo:')&&Object.hasOwn(PHOTO_CHOICES,slot.slice(6)))||!!sectionBaseline(slot)?.photo);
export function photoStageConfig(env=process.env){
 const design=env.MCO_CONTENT_RELEASE_REVIEW_ID,source=env.MCO_CONTENT_RELEASE_SOURCE_TREE,isolatedProject=env.MCO_CONTENT_STAGE_PROJECT_URL;
 if(env.VERCEL_ENV!=='preview'||env.MCO_ENABLE_STAFF_READ!=='true'||env.MCO_ENABLE_CONTENT_DRAFTS!=='true'||env.MCO_ENABLE_CONTENT_RELEASE_REVIEW!=='true'||env.MCO_ENABLE_CONTENT_PHOTO_STAGE_REVIEW!=='true'||env.MCO_CONTENT_STAGE_BUCKET!==BUCKET||!uuid.test(design||'')||!tree.test(source||'')||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(isolatedProject||''))return null;
 return {design,source,bucket:BUCKET,isolatedProject};
}
function formatOf(bytes){
 if(bytes.length>=8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'jpeg';
 if(bytes.length>=12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'webp';
 return null;
}
// Reject APNG/animated WebP containers explicitly, even if a decoder reads only the first frame.
function singleFrameContainer(bytes,format){
 if(format==='png'){
  let at=8;while(at+12<=bytes.length){const n=bytes.readUInt32BE(at),type=bytes.toString('ascii',at+4,at+8);if(n>bytes.length-at-12||['acTL','fcTL','fdAT'].includes(type))return false;at+=n+12;if(type==='IEND')return at===bytes.length;}return false;
 }
 if(format==='webp'){
  if(bytes.readUInt32LE(4)+8!==bytes.length)return false;let at=12;while(at+8<=bytes.length){const type=bytes.toString('ascii',at,at+4),n=bytes.readUInt32LE(at+4);if(n>bytes.length-at-8||['ANIM','ANMF'].includes(type)||(type==='VP8X'&&(n<1||(bytes[at+8]&2))))return false;at+=8+n+(n%2);}return at===bytes.length;
 }
 return true;
}
export async function normalizePhoto(base64){
 if(typeof base64!=='string'||!base64||base64.length>4*Math.ceil(MAX_INPUT/3)||!b64.test(base64))throw Error('invalid encoded file');
 const input=Buffer.from(base64,'base64');
 if(input.length>MAX_INPUT||input.toString('base64')!==base64)throw Error('invalid file');
 const format=formatOf(input);if(!format||!singleFrameContainer(input,format))throw Error('unsupported file type');
 const processor=sharp(input,{limitInputPixels:MAX_PIXELS,failOn:'warning',animated:false,sequentialRead:true});
 const meta=await processor.metadata();
 if(meta.format!==format||!Number.isInteger(meta.width)||!Number.isInteger(meta.height)||meta.width<200||meta.height<200||meta.width*meta.height>MAX_PIXELS||(meta.pages??1)!==1)throw Error('unsupported image geometry');
 const {data,info}=await processor.autoOrient().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).webp({quality:82,effort:3}).timeout({seconds:8}).toBuffer({resolveWithObject:true});
 if(info.format!=='webp'||data.length>MAX_OUTPUT||info.width<1||info.height<1)throw Error('output limit exceeded');
 return {data,sha256:hex(data),width:info.width,height:info.height,size:data.length};
}
export async function stageContentPhoto(input,staff,options,storage){
 if(!staff||staff.role!=='owner'||!uuid.test(staff.id||''))throw Error('owner required');
 if(!options||!uuid.test(options.design)||!tree.test(options.source)||options.bucket!==BUCKET)throw Error('review disabled');
 if(!exact(input,'alt,base64,rightsConfirmed,slot')||input.rightsConfirmed!==true||!altValid(input.alt)||!validSlot(input.slot))throw Error('invalid photo review request');
 // Check private bucket and its actual restrictions before attempting any write.
 const {data:bucket,error:bucketError}=await storage.getBucket(BUCKET);
 if(bucketError||bucket?.id!==BUCKET||bucket.public!==false||!Number.isInteger(bucket.file_size_limit)||bucket.file_size_limit>MAX_OUTPUT||bucket.file_size_limit<1||JSON.stringify(bucket.allowed_mime_types)!=='["image/webp"]')throw Error('private restricted bucket unavailable');
 const photo=await normalizePhoto(input.base64);
 if(photo.size>bucket.file_size_limit)throw Error('bucket output limit exceeded');
 const binding=hex(JSON.stringify({design:options.design,source:options.source,slot:input.slot,alt:input.alt,sha256:photo.sha256}));
 const path=`${options.design}/${options.source}/${input.slot.replace(':','-')}/${binding}.webp`;
 const files=storage.from(BUCKET);
 // Immutable create, never update/delete. A duplicate or uncertain upload can only be confirmed by byte-identical readback.
 try{await files.upload(path,photo.data,{contentType:'image/webp',upsert:false,cacheControl:'0'});}catch{/* readback resolves only exact matches */}
 const {data:download,error}=await files.download(path,{}, {cache:'no-store'});
 if(error||!download||download.size!==photo.size||download.type!=='image/webp'||hex(Buffer.from(await download.arrayBuffer()))!==photo.sha256)throw Error('stage not verified');
 // No public URL or provider secret. This is only candidate evidence, not an approved draft asset.
 return {status:'staged-review-only',design:options.design,source:options.source,slot:input.slot,alt:input.alt,sha256:photo.sha256,assetId:binding,width:photo.width,height:photo.height,size:photo.size};
}
export async function contentPhotoStage(req,res,cfg,staff){
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return respond(res,405,{error:'Method not allowed'});}
 const options=photoStageConfig();if(!options||cfg.url!==options.isolatedProject)return respond(res,503,{error:'Private photo staging unavailable'});
 if(staff?.role!=='owner')return respond(res,403,{error:'Owner access required'});
 if(req.method==='GET'){if(!exact(req.query,'scope')||req.query.scope!=='photo-stage')return respond(res,400,{error:'Invalid photo review request'});return respond(res,200,{enabled:true,design:options.design,source:options.source});}
 const {scope,...input}=req.body||{};if(scope!=='photo-stage')return respond(res,400,{error:'Invalid photo review request'});
 try{
 const storage=new StorageClient(cfg.url+'/storage/v1',serviceHeaders(cfg),(url,init)=>fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(12000)}));
 return respond(res,200,await stageContentPhoto(input,staff,options,storage));
 }catch{return respond(res,409,{error:'Photo not staged or verified. Existing website remains unchanged.'});}
}

const hex64=/^[a-f0-9]{64}$/;
function validReceipt(a,options,slot){
 if(!exact(a,'alt,assetId,design,height,sha256,size,slot,source,status,width')||a.status!=='staged-review-only'||a.design!==options.design||a.source!==options.source||a.slot!==slot||!validSlot(slot)||!altValid(a.alt)||!hex64.test(a.assetId)||!hex64.test(a.sha256)||!Number.isInteger(a.width)||a.width<1||a.width>1600||!Number.isInteger(a.height)||a.height<1||a.height>1600||!Number.isInteger(a.size)||a.size<1||a.size>MAX_OUTPUT)return false;
 return a.assetId===hex(JSON.stringify({design:a.design,source:a.source,slot:a.slot,alt:a.alt,sha256:a.sha256}));
}
export async function verifiedStagedBytes(a,options,slot,storage){
 if(!validReceipt(a,options,slot))throw Error('invalid candidate');
 const {data:bucket,error:bErr}=await storage.getBucket(BUCKET);
 if(bErr||bucket?.id!==BUCKET||bucket.public!==false||!Number.isInteger(bucket.file_size_limit)||bucket.file_size_limit>MAX_OUTPUT||bucket.file_size_limit<a.size||JSON.stringify(bucket.allowed_mime_types)!=='["image/webp"]')throw Error('private bucket unavailable');
 const path=options.design+'/'+options.source+'/'+slot.replace(':','-')+'/'+a.assetId+'.webp';
 const {data,error}=await storage.from(BUCKET).download(path,{}, {cache:'no-store'});
 if(error||!data||data.size!==a.size||data.type!=='image/webp')throw Error('private candidate unavailable');
 const bytes=Buffer.from(await data.arrayBuffer());
 if(hex(bytes)!==a.sha256||formatOf(bytes)!=='webp'||!singleFrameContainer(bytes,'webp'))throw Error('private candidate mismatch');
 const meta=await sharp(bytes,{limitInputPixels:2560000,failOn:'warning',animated:false}).metadata();
 if(meta.width!==a.width||meta.height!==a.height||(meta.pages??1)!==1)throw Error('private candidate geometry mismatch');
 return bytes;
}
export async function photoAttachment(req,res,cfg,staff){
 const options=photoStageConfig();
 if(!options||cfg.url!==options.isolatedProject)return respond(res,503,{error:'Private attachment review unavailable'});
 if(staff?.role!=='owner')return respond(res,403,{error:'Owner access required'});
 const save=req.method==='POST',input=save?req.body:req.query;
 if(!input||input.scope!=='photo-attachment'||!validSlot(input.slot)||
  (save?(!['attach','detach'].includes(input.action)||!exact(input,input.action==='attach'?'action,asset,draftRevision,expectedRevision,scope,slot':'action,expectedRevision,scope,slot')||!(input.expectedRevision===null||uuid.test(input.expectedRevision||''))||input.action==='attach'&&!uuid.test(input.draftRevision||'')):!exact(input,'scope,slot')))
 return respond(res,400,{error:'Invalid private attachment request'});
 try{
 const storage=new StorageClient(cfg.url+'/storage/v1',serviceHeaders(cfg),(url,init)=>fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(12000)}));
 const action=save?input.action:'read';
 if(action==='attach')await verifiedStagedBytes(input.asset,options,input.slot,storage);
 const r=await fetch(cfg.url+'/rest/v1/rpc/mc_photo_attachment_review',{method:'POST',headers:{...serviceHeaders(cfg),'Content-Type':'application/json'},body:JSON.stringify({p_design:options.design,p_source:options.source,p_staff:staff.id,p_slot:input.slot,p_action:action,p_expected:save?input.expectedRevision:null,p_draft:action==='attach'?input.draftRevision:null,p_asset:action==='attach'?input.asset:null}),signal:AbortSignal.timeout(10000),redirect:'error'});
 if(!r.ok)throw Error('attachment not confirmed');
 const d=await r.json();
 if(!exact(d,'attachment,draftRevision,slot')||d.slot!==input.slot||!(d.draftRevision===null||uuid.test(d.draftRevision||'')))throw Error('attachment receipt mismatch');
 const a=d.attachment;
 if(a!==null&&(!exact(a,'asset,draftRevision,revision,stale')||!uuid.test(a.draftRevision||'')||!uuid.test(a.revision||'')||typeof a.stale!=='boolean'||!validReceipt(a.asset,options,input.slot)||(!a.stale&&a.draftRevision!==d.draftRevision)))throw Error('invalid attachment metadata');
 if(action==='attach'&&(!a||a.stale||a.asset.assetId!==input.asset.assetId||a.revision===input.expectedRevision||a.draftRevision!==input.draftRevision))throw Error('attach receipt mismatch');
 if(action==='detach'&&a!==null)throw Error('detach receipt mismatch');
 const preview=a&&!a.stale?(await verifiedStagedBytes(a.asset,options,input.slot,storage)).toString('base64'):null;
 return respond(res,200,{...d,preview,reviewOnly:true});
 }catch{return respond(res,409,{error:'Private attachment not confirmed. Reload; published content remains unchanged.'});}
}
