import {PRESENTATION_VERSION,presentationBaseline,validPresentation} from '../public/content-presentation-baseline.js';
import {serviceHeaders,respond} from '../lib/supabase.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
export async function presentationDraft(req,res,cfg,staff){
 const save=req.method==='POST',input=save?req.body:req.query;
 if(!exact(input,save?'expectedRevision,hero,page,scope,toursVisible':'page,scope')||input.scope!=='presentation'||typeof input.page!=='string')
  return respond(res,400,{error:'Select a supported review page'});
 const base=presentationBaseline(input.page);
 if(!base||save&&(!(input.expectedRevision===null||typeof input.expectedRevision==='string'&&uuid.test(input.expectedRevision))||!validPresentation(input.page,input.hero,input.toursVisible)))
  return respond(res,400,{error:'Choose a reviewed photo and visibility option'});
 const r=await fetch(cfg.url+'/rest/v1/rpc/mc_presentation_draft_review',{
  method:'POST',headers:{...serviceHeaders(cfg),'Content-Type':'application/json'},
  body:JSON.stringify({p_page:input.page,p_staff:staff.id,p_version:PRESENTATION_VERSION,p_expected:save?input.expectedRevision:null,p_hero:save?input.hero:null,p_tours_visible:save?input.toursVisible:null}),
  signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!r.ok)return respond(res,409,{error:'Presentation draft not confirmed; reload before editing.'});
 const d=await r.json();
 if(d!==null&&(!exact(d,'hero,revision,sourceVersion,toursVisible')||!uuid.test(d.revision)||d.sourceVersion!==PRESENTATION_VERSION||!validPresentation(input.page,d.hero,d.toursVisible)))throw Error('Unexpected presentation draft');
 if(save&&(!d||d.hero!==input.hero||d.toursVisible!==input.toursVisible||d.revision===input.expectedRevision))throw Error('Unexpected presentation receipt');
 return respond(res,200,{page:input.page,baseline:{hero:base.hero,toursVisible:base.toursVisible},draft:d});
}
