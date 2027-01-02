import { config, staffIdentity, serviceHeaders, respond } from '../lib/supabase.js';
import { challengeConfig } from '../lib/challenge.js';
import { presentationDraft } from '../lib/content-presentation-draft.js';
import { sectionDraft } from '../lib/content-section-draft.js';
import { releasePreview } from '../lib/content-release-preview.js';
import { INTRO_PAGES } from '../public/content-intro-baseline.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const plain=(v,n)=>typeof v==='string'&&v===v.trim()&&Array.from(v).length>0&&Array.from(v).length<=n&&!/[<>\x00-\x1f\x7f]/u.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
export function cmsEnabled(env=process.env){return env.MCO_ENABLE_STAFF_READ==='true'&&env.MCO_ENABLE_CONTENT_DRAFTS==='true';}
export default async function handler(req,res){
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return respond(res,405,{error:'Method not allowed'});}
  const cfg=config(),gate=challengeConfig();
  if(!cfg||!gate||!cmsEnabled())return respond(res,503,{error:'Website draft editor disabled'});
  const headers=req.headers||{},token=(headers.authorization||'').match(/^Bearer (\S+)$/i)?.[1];
  if(req.method==='POST'&&(headers.origin!=='https://'+gate.hostname||headers['content-type']?.split(';')[0]!=='application/json'))
    return respond(res,403,{error:'Request not allowed'});
  try {
    const staff=await staffIdentity(cfg,token);
    if(!staff)return respond(res,401,{error:'Unauthorized'});
    const input=req.method==='GET'?req.query:req.body;
    if(input?.scope==='presentation')return await presentationDraft(req,res,cfg,staff);
    if(input?.scope==='section')return await sectionDraft(req,res,cfg,staff);
    if(input?.scope==='release-preview')return await releasePreview(req,res,cfg,staff);
    if(input?.scope==='photo-attachment')return await (await import('../lib/content-photo-stage.js')).photoAttachment(req,res,cfg,staff);
    if(input?.scope==='photo-stage')return await (await import('../lib/content-photo-stage.js')).contentPhotoStage(req,res,cfg,staff);
    if(!exact(input,req.method==='GET'?'page':'expectedRevision,headline,intro,page')||typeof input.page!=='string'||!Object.hasOwn(INTRO_PAGES,input.page))
      return respond(res,400,{error:'Select a supported website page'});
    const base=INTRO_PAGES[input.page];
    const save=req.method==='POST';
    if(save&&(!(input.expectedRevision===null||typeof input.expectedRevision==='string'&&uuid.test(input.expectedRevision))||
      !plain(input.headline,180)||!plain(input.intro,1200)))return respond(res,400,{error:'Enter a valid plain-text headline and introduction'});
    const r=await fetch(cfg.url+'/rest/v1/rpc/mc_intro_draft_review',{
      method:'POST',headers:{...serviceHeaders(cfg),'Content-Type':'application/json'},
      body:JSON.stringify({p_page:input.page,p_staff:staff.id,p_version:base.sourceVersion,
        p_expected:save?input.expectedRevision:null,p_headline:save?input.headline:null,p_intro:save?input.intro:null}),
      signal:AbortSignal.timeout(8000),redirect:'error'
    });
    if(!r.ok)return respond(res,409,{error:'Draft not confirmed. Reload before editing; the guest website has not changed.'});
    const d=await r.json();
    if(d!==null&&(!exact(d,'headline,intro,revision,sourceVersion')||!uuid.test(d.revision)||d.sourceVersion!==base.sourceVersion||!plain(d.headline,180)||!plain(d.intro,1200)))throw Error('Unexpected draft');
    if(save&&(!d||d.headline!==input.headline||d.intro!==input.intro||d.revision===input.expectedRevision))throw Error('Unexpected save receipt');
    return respond(res,200,{page:input.page,baseline:{headline:base.headline,intro:base.intro},draft:d});
  }catch{return respond(res,503,{error:'Draft status unavailable. Reload before editing.'});}
}
