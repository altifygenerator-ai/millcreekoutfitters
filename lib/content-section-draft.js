import {sectionBaseline,validSection} from '../public/content-section-baseline.js';
import {serviceHeaders,respond} from './supabase.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
export async function sectionDraft(req,res,cfg,staff){
 const save=req.method==='POST',input=save?req.body:req.query;
 if(!exact(input,save?'body,expectedRevision,photo,scope,slot,title':'scope,slot')||input.scope!=='section')
  return respond(res,400,{error:'Select a supported section'});
 const base=sectionBaseline(input.slot);
 if(!base||save&&(!(input.expectedRevision===null||typeof input.expectedRevision==='string'&&uuid.test(input.expectedRevision))||!validSection(input.slot,input.title,input.body,input.photo)))
  return respond(res,400,{error:'Enter valid plain text and choose a reviewed local photo'});
 const r=await fetch(cfg.url+'/rest/v1/rpc/mc_section_draft_review',{
  method:'POST',headers:{...serviceHeaders(cfg),'Content-Type':'application/json'},
  body:JSON.stringify({p_slot:input.slot,p_staff:staff.id,p_version:base.sourceVersion,p_expected:save?input.expectedRevision:null,p_title:save?input.title:null,p_body:save?input.body:null,p_photo:save?input.photo:null}),
  signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!r.ok)return respond(res,409,{error:'Section draft not confirmed. Reload before editing.'});
 const d=await r.json();
 if(d!==null&&(!exact(d,'body,photo,revision,sourceVersion,title')||typeof d.revision!=='string'||!uuid.test(d.revision)||d.sourceVersion!==base.sourceVersion||!validSection(input.slot,d.title,d.body,d.photo)))throw Error('Unexpected section draft');
 if(save&&(!d||d.title!==input.title||d.body!==input.body||d.photo!==input.photo||d.revision===input.expectedRevision))throw Error('Unexpected section receipt');
 return respond(res,200,{slot:input.slot,baseline:{title:base.title,body:base.body,photo:base.photo,sourceVersion:base.sourceVersion},draft:d});
}
