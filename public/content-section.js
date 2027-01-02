import {SECTION_SLOTS,sectionBaseline,validSection,EXTRA_SECTION_PAGES} from './content-section-baseline.js';
import {INTRO_PAGES} from './content-intro-baseline.js';
const el=(tag,id,text)=>{const n=document.createElement(tag);if(id)n.id=id;if(text)n.textContent=text;return n;};
const section=el('section','content-section-panel'), h=el('h3',null,'Page sections & card drafts');
const instructions=el('p',null,'Edit selected headings, descriptions and verified photos. Review only: the website, booking buttons and SEO are unchanged.');
const page=el('select','section-page'), slot=el('select','section-slot'), load=el('button','section-load','Load section draft');
const status=el('p','section-status'), editor=el('div','section-editor');
const title=el('input','section-title'), body=el('textarea','section-body'), photo=el('select','section-photo'), save=el('button','section-save','Save section draft');
const baseline=el('div','section-baseline'), currentHeading=el('h4','section-baseline-title'),currentBody=el('p','section-baseline-body'),currentPhoto=el('img','section-baseline-photo');
const card=el('article','section-preview'),previewPhoto=el('img','section-preview-photo'), previewTitle=el('h4','section-preview-title'),previewBody=el('p','section-preview-body');
const label=(text,node)=>{const n=el('label',null,text+' ');n.htmlFor=node.id;n.append(node);return n;};
const titleLabel=label('Section heading',title),bodyLabel=label('Section copy',body),photoLabel=label('Proposed section photo',photo);
title.maxLength=180;body.maxLength=1200;body.rows=5;title.required=body.required=true;
photo.setAttribute('aria-describedby','section-photo-help');
const photoHelp=el('p','section-photo-help','Only images verified for the selected section are offered. A single choice means no alternative is verified yet.');
save.type=load.type='button';status.setAttribute('role','status');
const sectionPages=new Set(Object.values(SECTION_SLOTS).map(s=>s.page));
for(const [key,p] of Object.entries(INTRO_PAGES))if(sectionPages.has(key))page.add(new Option(p.label,key));
for(const [key,label] of Object.entries(EXTRA_SECTION_PAGES))if(!Object.hasOwn(INTRO_PAGES,key)&&sectionPages.has(key))page.add(new Option(label,key));
baseline.append(currentPhoto,currentHeading,currentBody);
card.append(previewPhoto,previewTitle,previewBody);
editor.append(el('h4',null,'Current website section'),baseline,titleLabel,bodyLabel,photoLabel,photoHelp,el('h4',null,'Draft card preview (not public)'),card,save);
section.append(h,instructions,label('Website page',page),label('Section',slot),load,status,editor);
document.getElementById('content-panel').append(section);
let token='',epoch=0,record=null,busy=false,dirty=false;
function choices(){
 slot.replaceChildren(...Object.entries(SECTION_SLOTS).filter(([,s])=>s.page===page.value).map(([id,s])=>new Option(s.title,id)));
}
function values(){return {title:title.value.trim(),body:body.value.trim(),photo:sectionBaseline(slot.value)?.photo===null?null:photo.value};}
function controls(){
 page.disabled=slot.disabled=!token||busy||dirty;load.disabled=!token||busy||!slot.value;
 title.disabled=body.disabled=photo.disabled=busy;
 const v=values();
 save.disabled=!token||busy||!record||!dirty||!validSection(slot.value,v.title,v.body,v.photo);
}
function showPhoto(node,base,id){
 const hit=base?.choices.find(([name])=>name===id);
 node.hidden=!hit;
 if(hit){node.src='/media/'+hit[0];node.alt=hit[1];}
 else{node.removeAttribute('src');node.alt='';}
}
function preview(){
 const v=values(),b=sectionBaseline(slot.value);
 previewTitle.textContent=v.title;previewBody.textContent=v.body;showPhoto(previewPhoto,b,v.photo);
 if(b?.kind==='gallery')previewPhoto.alt=v.title;
}
function clear(){record=null;dirty=false;editor.hidden=true;title.value=body.value='';photo.replaceChildren();currentHeading.textContent=currentBody.textContent='';showPhoto(currentPhoto,null,null);preview();controls();}
export function resetSectionDrafts(){token='';epoch++;busy=false;page.selectedIndex=0;choices();clear();status.textContent='';}
export function setSectionSession(value){resetSectionDrafts();token=value;controls();}
function render(result){
 const b=sectionBaseline(slot.value),d=result?.draft;
 if(!b||result?.slot!==slot.value||!('draft' in result)||result.baseline?.sourceVersion!==b.sourceVersion||result.baseline?.title!==b.title||result.baseline?.body!==b.body||result.baseline?.photo!==b.photo)throw Error('Baseline mismatch');
 if(d&&(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(d.revision)||d.sourceVersion!==b.sourceVersion||!validSection(slot.value,d.title,d.body,d.photo)))throw Error('Invalid draft');
 record={slot:slot.value,revision:d?.revision??null,title:d?.title??b.title,body:d?.body??b.body,photo:d?.photo??b.photo};
 title.value=record.title;body.value=record.body;
 photo.replaceChildren(...b.choices.map(([id,alt])=>new Option(alt,id)));
 photo.value=record.photo??'';photoLabel.hidden=photoHelp.hidden=b.photo===null;
 titleLabel.firstChild.textContent=(b.kind==='gallery'?'Image description (alt text)':b.kind==='faq'?'Question':'Section heading')+' ';
 bodyLabel.firstChild.textContent=(b.kind==='gallery'?'Image caption':b.kind==='faq'?'Answer':'Section copy')+' ';
 photoLabel.firstChild.textContent=(b.kind==='gallery'?'Gallery photo':'Proposed section photo')+' ';
 currentHeading.textContent=b.title;currentBody.textContent=b.body;showPhoto(currentPhoto,b,b.photo);
 editor.classList.toggle('gallery-review',b.kind==='gallery');editor.hidden=false;dirty=false;preview();
}
function changed(){if(!record)return;const v=values();dirty=v.title!==record.title||v.body!==record.body||v.photo!==record.photo;preview();controls();}
title.oninput=body.oninput=changed;
photo.onchange=()=>{const b=sectionBaseline(slot.value);if(b?.kind==='gallery'){const next=b.choices.find(([id])=>id===photo.value);if(next){title.value=next[1];body.value=next[1];}}changed();};
page.onchange=()=>{choices();clear();status.textContent='Load a section to edit.';};
slot.onchange=()=>{clear();status.textContent='Load a section to edit.';};
load.onclick=async()=>{
 if(!token||busy||!slot.value||dirty&&!confirm('Discard unsaved section edits and reload?'))return;
 const generation=epoch;busy=true;clear();controls();status.textContent='Loading section…';
 try{
  const r=await fetch('/api/content-draft?'+new URLSearchParams({scope:'section',slot:slot.value}),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('Unavailable');const result=await r.json();if(generation!==epoch)return;
  render(result);status.textContent=result.draft?'Saved section draft loaded.':'Original section loaded. No draft saved.';
 }catch{if(generation===epoch)status.textContent='Section draft unavailable. Reload to retry.';}
 finally{if(generation===epoch){busy=false;controls();}}
};
save.onclick=async()=>{
 if(!token||busy||!record||!dirty)return;
 const v=values();if(!validSection(record.slot,v.title,v.body,v.photo))return;
 const generation=epoch,request={scope:'section',slot:record.slot,expectedRevision:record.revision,...v};
 busy=true;controls();status.textContent='Saving section draft…';
 try{
  const r=await fetch('/api/content-draft',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(request),signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('Not confirmed');const result=await r.json();if(generation!==epoch)return;
  const d=result.draft;
  if(!d||d.title!==request.title||d.body!==request.body||d.photo!==request.photo||d.revision===request.expectedRevision)throw Error('Receipt mismatch');
  render(result);status.textContent='Section draft saved. Guest website unchanged.';
 }catch{if(generation===epoch){record=null;dirty=true;status.textContent='Save not confirmed. Copy edits if needed, then reload before trying again.';}}
 finally{if(generation===epoch){busy=false;controls();}}
};
resetSectionDrafts();
