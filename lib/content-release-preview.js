import {validReleasePreview} from '../public/content-release-baseline.js';
import {serviceHeaders,respond} from './supabase.js';
export async function releasePreview(req,res,cfg,staff){
 if(req.method!=='GET'){res.setHeader('Allow','GET');return respond(res,405,{error:'Release review preview is read-only.'});}
 if(!req.query||Object.keys(req.query).join(',')!=='scope'||req.query.scope!=='release-preview')return respond(res,400,{error:'Unexpected preview request'});
 const designId=process.env.MCO_CONTENT_RELEASE_REVIEW_ID,sourceTree=process.env.MCO_CONTENT_RELEASE_SOURCE_TREE;
 if(process.env.MCO_ENABLE_CONTENT_RELEASE_REVIEW!=='true'||!designId||!sourceTree||
 !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(designId)||!/^[0-9a-f]{40}$/.test(sourceTree))
  return respond(res,503,{error:'No exact approved CMS design available.'});
 const r=await fetch(cfg.url+'/rest/v1/rpc/mc_content_release_review',{
  method:'POST',headers:{...serviceHeaders(cfg),'Content-Type':'application/json'},
  body:JSON.stringify({p_design:designId,p_staff:staff.id,p_action:'preview',p_expected_current:null,p_preview:null,p_target:null}),
  signal:AbortSignal.timeout(12000),redirect:'error'
 });
 if(!r.ok)return respond(res,409,{error:'Saved drafts or design approval could not be verified; no release is available.'});
 const result=await r.json();
 if(!validReleasePreview(result,{designId,sourceTree}))return respond(res,409,{error:'Preview does not match the exact approved source.'});
 return respond(res,200,result);
}
