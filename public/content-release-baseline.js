// Private release review manifest is derived from the exact current candidate, not a design approval.
import {INTRO_PAGES} from './content-intro-baseline.js';
import {PRESENTATION_VERSION,presentationBaseline,validPresentation} from './content-presentation-baseline.js';
import {SECTION_SLOTS,validSection} from './content-section-baseline.js';
export const RELEASE_MANIFEST_VERSION='368a0a5df99dd620f3bc3f98dfbc73af7413c96cef3f4088d7488c03e4c31711';
const entries={};
for(const [page,p] of Object.entries(INTRO_PAGES)){
 entries['intro:'+page]={kind:'intro',page,sourceVersion:p.sourceVersion,baseline:{headline:p.headline,intro:p.intro},photos:[]};
 const s=presentationBaseline(page);if(s)entries['presentation:'+page]={kind:'presentation',page,sourceVersion:PRESENTATION_VERSION,baseline:{hero:s.hero,toursVisible:s.toursVisible},photos:s.choices};
}
for(const [id,s] of Object.entries(SECTION_SLOTS))entries['section:'+id]={kind:'section',page:s.page,sourceVersion:s.sourceVersion,baseline:{title:s.title,body:s.body,photo:s.photo},photos:s.choices};
export const RELEASE_ENTRIES=Object.freeze(Object.fromEntries(Object.entries(entries).sort(([a],[b])=>a<b?-1:a>b?1:0)));
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tree=/^[0-9a-f]{40}$/;
const same=(a,b)=>Object.keys(a).every(k=>a[k]===b[k]);
const plain=(v,n)=>typeof v==='string'&&v===v.trim()&&Array.from(v).length>=1&&Array.from(v).length<=n&&!/[<>\x00-\x1f\x7f]/u.test(v);
export function validReleasePreview(p,{designId,sourceTree}={}){
 if(!exact(p,'currentRelease,designId,entries,manifestVersion,sourceTree')||typeof p.designId!=='string'||!uuid.test(p.designId)||
 typeof p.sourceTree!=='string'||!tree.test(p.sourceTree)||p.manifestVersion!==RELEASE_MANIFEST_VERSION||
 designId!==undefined&&p.designId!==designId||sourceTree!==undefined&&p.sourceTree!==sourceTree||
 !(p.currentRelease===null||typeof p.currentRelease==='string'&&uuid.test(p.currentRelease))||
 !exact(p.entries,Object.keys(RELEASE_ENTRIES).sort().join(',')))return false;
 for(const [key,e] of Object.entries(RELEASE_ENTRIES)){
  const d=p.entries[key];
  if(!exact(d,'revision,sourceVersion,values')||d.sourceVersion!==e.sourceVersion||
   !(d.revision===null||typeof d.revision==='string'&&uuid.test(d.revision)))return false;
  const v=d.values;
  if(e.kind==='intro'){
   if(!exact(v,'headline,intro')||!plain(v.headline,180)||!plain(v.intro,1200))return false;
  }else if(e.kind==='presentation'){
   if(!exact(v,'hero,toursVisible')||!validPresentation(e.page,v.hero,v.toursVisible))return false;
  }else if(!exact(v,'body,photo,title')||!validSection(key.slice('section:'.length),v.title,v.body,v.photo))return false;
  if(d.revision===null&&!same(e.baseline,v))return false;
 }
 return true;
}
