import {PHOTO_CHOICES} from './content-presentation-baseline.js';
import {SECTION_SLOTS} from './content-section-baseline.js';
import {INTRO_PAGES} from './content-intro-baseline.js';
const node=(tag,id,text)=>{const n=document.createElement(tag);if(id)n.id=id;if(text)n.textContent=text;return n;};
const label=(title,control)=>{const l=node('label',null,title+' ');l.htmlFor=control.id;l.append(control);return l;};
const section=node('section','photo-stage-panel'),status=node('p','photo-stage-status'),check=node('button','photo-stage-check','Check private photo staging');
const form=node('form','photo-stage-form'),slot=node('select','photo-stage-slot'),file=node('input','photo-stage-file'),alt=node('input','photo-stage-alt'),rights=node('input','photo-stage-rights'),submit=node('button','photo-stage-submit','Stage photo for review');
const output=node('p','photo-stage-receipt');
const attachmentPanel=node('div','photo-attachment-panel'),attachmentStatus=node('p','photo-attachment-status');
const loadAttachment=node('button','photo-attachment-load','Load saved draft photo review'),attach=node('button','photo-attachment-attach','Attach staged photo for private draft review'),detach=node('button','photo-attachment-detach','Remove private draft attachment');
const canvas=node('canvas','photo-attachment-preview');canvas.hidden=true;canvas.setAttribute('role','img');
for(const button of [loadAttachment,attach,detach])button.type='button';
attachmentStatus.setAttribute('role','status');
attachmentPanel.append(node('h4',null,'Private saved-draft photo review'),node('p',null,'First save the chosen page or section draft, then load this review. A private attachment is not included in public releases. Remove it or complete approved promotion before release publication.'),loadAttachment,attach,detach,attachmentStatus,canvas);
status.setAttribute('role','status');output.setAttribute('role','status');
check.type='button';submit.type='submit';file.type='file';file.accept='image/jpeg,image/png,image/webp';file.required=true;alt.maxLength=180;alt.required=true;rights.type='checkbox';rights.required=true;
for(const page of Object.keys(PHOTO_CHOICES))slot.add(new Option((INTRO_PAGES[page]?.label||page)+' – main photo','photo:'+page));
for(const [key,s] of Object.entries(SECTION_SLOTS))if(s.photo)slot.add(new Option((INTRO_PAGES[s.page]?.label||s.page)+' – '+s.title,key));
form.append(label('Photo location',slot),label('Choose JPEG, PNG or WebP (max 3 MB)',file),label('Describe the real photo',alt),label('I am authorized to use this photo and it accurately depicts the selected location',rights),submit,output);
section.append(node('h3',null,'New photo candidate'),node('p',null,'Owner review only. Staging prepares a private copy; it does not replace any image in the website or saved content draft.'),check,status,form,attachmentPanel);
document.getElementById('content-panel').append(section);
let token='',epoch=0,approved=null,busy=false,staged=null,record=null;
const validId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
function clearAttachment(){record=null;canvas.hidden=true;canvas.width=1;canvas.height=1;attachmentStatus.textContent='';}
function controls(){check.disabled=!token||busy;form.hidden=attachmentPanel.hidden=!approved;for(const x of [slot,file,alt,rights,submit])x.disabled=busy||!approved;
 loadAttachment.disabled=!approved||busy;attach.disabled=!approved||busy||!record?.draftRevision||staged?.slot!==slot.value||record?.slot!==slot.value;detach.disabled=!approved||busy||!record?.attachment||record?.slot!==slot.value;}
slot.onchange=()=>{clearAttachment();controls();};

export function resetPhotoStage(){epoch++;token='';approved=null;busy=false;staged=null;clearAttachment();form.reset();status.textContent=output.textContent='';controls();}
export function setPhotoStageSession(value){resetPhotoStage();token=value;controls();}
check.onclick=async()=>{if(!token||busy)return;const e=epoch;busy=true;approved=null;staged=null;clearAttachment();form.reset();output.textContent='';controls();status.textContent='Checking staging…';try{
 const r=await fetch('/api/content-draft?scope=photo-stage',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const d=await r.json();if(e!==epoch)return;
 if(d?.enabled!==true||!validId(d.design)||!/^[0-9a-f]{40}$/.test(d.source))throw Error();approved=d;status.textContent='Private staging available for review.';
 }catch{if(e===epoch)status.textContent='Photo staging is not enabled for this session.';}finally{if(e===epoch){busy=false;controls();}}};
function readFile(f){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>{if(typeof reader.result!=='string')return reject();const i=reader.result.indexOf(',');if(i<0)return reject();resolve(reader.result.slice(i+1));};reader.readAsDataURL(f);});}
form.onsubmit=async ev=>{ev.preventDefault();if(!token||!approved||busy)return;const f=file.files[0],description=alt.value.trim();if(!f||f.size<1||f.size>3_000_000||!rights.checked||description.length<3||description.length>180||/[<>\x00-\x1f\x7f]/u.test(description)){output.textContent='Choose a supported photo under 3 MB and add an accurate description.';return;}
 const e=epoch,design=approved.design,source=approved.source,location=slot.value;busy=true;controls();output.textContent='Preparing private review copy…';
 try{const base64=await readFile(f);if(e!==epoch)return;const r=await fetch('/api/content-draft',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({scope:'photo-stage',slot:location,alt:description,rightsConfirmed:true,base64}),signal:AbortSignal.timeout(45000)});if(!r.ok)throw Error();const d=await r.json();if(e!==epoch)return;
 if(d.status!=='staged-review-only'||d.design!==design||d.source!==source||d.slot!==location||d.alt!==description||!/^[0-9a-f]{64}$/.test(d.assetId)||!/^[0-9a-f]{64}$/.test(d.sha256)||!Number.isInteger(d.width)||!Number.isInteger(d.height)||d.width<1||d.height<1||d.width>1600||d.height>1600||!Number.isInteger(d.size)||d.size<1||d.size>1_000_000)throw Error();
 staged=d;clearAttachment();output.textContent='Private photo verified ('+d.width+' × '+d.height+'). Review reference: '+d.assetId+'. Not assigned to a draft or published.';file.value='';rights.checked=false;
 }catch{if(e===epoch)output.textContent='Staging not confirmed. The website and saved drafts are unchanged.';}finally{if(e===epoch){busy=false;controls();}}};
async function attachmentRequest(action){
 if(!token||!approved||busy)return;
 const e=epoch,location=slot.value,previous=record;busy=true;clearAttachment();controls();attachmentStatus.textContent='Checking private draft attachment…';
 try{
  const payload=action==='read'?null:{scope:'photo-attachment',slot:location,action,expectedRevision:previous?.attachment?.revision??null,...(action==='attach'?{draftRevision:previous.draftRevision,asset:staged}:{})};
  const r=await fetch('/api/content-draft'+(payload?'':'?'+new URLSearchParams({scope:'photo-attachment',slot:location})),{method:payload?'POST':'GET',headers:{Authorization:'Bearer '+token,...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(45000)});
  if(!r.ok)throw Error();const d=await r.json();if(e!==epoch)return;
  if(d.reviewOnly!==true||d.slot!==location||!(d.draftRevision===null||validId(d.draftRevision)))throw Error();
  if(d.attachment){
   const a=d.attachment;if(!validId(a.revision)||!validId(a.draftRevision)||typeof a.stale!=='boolean'||a.asset?.slot!==location||a.asset?.design!==approved.design||a.asset?.source!==approved.source)throw Error();
   if(!a.stale){
    if(typeof d.preview!=='string'||d.preview.length>1333336||a.draftRevision!==d.draftRevision)throw Error();
    const bytes=Uint8Array.from(atob(d.preview),x=>x.charCodeAt(0));
    const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/webp'}));
    if(e!==epoch){bitmap.close();return;}
    if(bitmap.width!==a.asset.width||bitmap.height!==a.asset.height){bitmap.close();throw Error();}
    const scale=Math.min(1,240/bitmap.width,240/bitmap.height);canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.setAttribute('aria-label',a.asset.alt);canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();canvas.hidden=false;
   }
  }else if(d.preview!==null)throw Error();
  record=d;
  attachmentStatus.textContent=d.attachment?(d.attachment.stale?'Attachment no longer matches the current saved draft/release. Remove or reattach after review.':'Private draft attachment verified. Not public or publishable.'):(d.draftRevision?'Saved draft ready for a private photo attachment.':'No saved draft. Save the chosen section or main photo draft first.');
 }catch{if(e===epoch){clearAttachment();attachmentStatus.textContent='Private draft photo review unavailable. Reload before editing.';}}
 finally{if(e===epoch){busy=false;controls();}}
}
loadAttachment.onclick=()=>attachmentRequest('read');
attach.onclick=()=>{if(record?.draftRevision&&staged?.slot===slot.value)attachmentRequest('attach');};
detach.onclick=()=>{if(record?.attachment&&confirm('Remove this private draft attachment? The staged file and published website stay unchanged.'))attachmentRequest('detach');};
resetPhotoStage();
