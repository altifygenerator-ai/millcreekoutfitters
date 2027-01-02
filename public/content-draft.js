import { resetPhotoStage,setPhotoStageSession } from './content-photo-stage.js';
import { resetReleasePreview,setReleasePreviewSession } from './content-release-preview.js';
import { resetSectionDrafts,setSectionSession } from './content-section.js';
import { resetPresentationDrafts,setPresentationSession } from './content-presentation.js';
import { INTRO_PAGES } from './content-intro-baseline.js';
const by=id=>document.getElementById(id);
const panel=by('content-panel'), selector=by('content-page'), load=by('content-load'), status=by('content-status'),
  editor=by('content-editor'), form=by('content-form'), save=by('content-save'),
  headline=form.elements.headline, intro=form.elements.intro;
let token='',epoch=0,record=null,busy=false,dirty=false;
for(const [key,p] of Object.entries(INTRO_PAGES))selector.add(new Option(p.label,key));
const preview=()=>{by('content-preview-heading').textContent=headline.value;by('content-preview-intro').textContent=intro.value;};
function buttons(){
  load.disabled=!token||busy;
  selector.disabled=!token||busy||dirty;
  headline.disabled=busy;intro.disabled=busy;
  save.disabled=!token||busy||!record||!dirty;
}
function clearEditor(){
  record=null;dirty=false;editor.hidden=true;form.reset();
  by('content-baseline-headline').textContent='';by('content-baseline-intro').textContent='';preview();buttons();
}
export function resetContentDrafts(){
  resetPresentationDrafts();resetSectionDrafts();resetReleasePreview();resetPhotoStage();epoch++;token='';busy=false;clearEditor();status.textContent='';selector.selectedIndex=0;panel.open=false;buttons();
}
export function setContentSession(value){resetContentDrafts();token=value;setPresentationSession(value);setSectionSession(value);setReleasePreviewSession(value);setPhotoStageSession(value);buttons();}
function render(result){
  if(result?.page!==selector.value||typeof result.baseline?.headline!=='string'||typeof result.baseline?.intro!=='string'||!('draft' in result))throw Error('Unexpected page');
  record={page:result.page,revision:result.draft?.revision??null,headline:result.draft?.headline??result.baseline.headline,intro:result.draft?.intro??result.baseline.intro};
  by('content-baseline-headline').textContent=result.baseline.headline;
  by('content-baseline-intro').textContent=result.baseline.intro;
  headline.value=record.headline;intro.value=record.intro;
  editor.hidden=false;dirty=false;preview();
}
selector.onchange=()=>{clearEditor();status.textContent='Load this page to edit its draft.';};
load.onclick=async()=>{
  if(!token||busy)return;
  if(dirty&&!confirm('Discard your unsaved edits and reload the saved draft?'))return;
  const thisEpoch=epoch, page=selector.value;busy=true;clearEditor();buttons();status.textContent='Loading copy…';
  try{
    const r=await fetch('/api/content-draft?'+new URLSearchParams({page}),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)});
    if(!r.ok)throw Error('Load failed');
    const result=await r.json();if(thisEpoch!==epoch)return;
    render(result);status.textContent=result.draft?'Saved draft loaded.':'Original copy loaded. No draft saved.';
  }catch{if(thisEpoch===epoch)status.textContent='Draft unavailable. Reload or contact the manager.';}
  finally{if(thisEpoch===epoch){busy=false;buttons();}}
};
form.oninput=()=>{if(!record)return;dirty=headline.value!==record.headline||intro.value!==record.intro;preview();buttons();};
form.onsubmit=async e=>{
  e.preventDefault();if(!token||busy||!record||!dirty)return;
  const thisEpoch=epoch, body={page:record.page,expectedRevision:record.revision,headline:headline.value.trim(),intro:intro.value.trim()};
  busy=true;buttons();status.textContent='Saving review draft…';
  try{
    const r=await fetch('/api/content-draft',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
    if(!r.ok)throw Error('Save not confirmed');
    const result=await r.json();if(thisEpoch!==epoch)return;
    if(!result.draft||result.draft.headline!==body.headline||result.draft.intro!==body.intro)throw Error('Receipt mismatch');
    render(result);status.textContent='Draft saved for review. Guest website unchanged.';
  }catch{
    if(thisEpoch===epoch){
      // Preserve the unsaved edits visibly, but disable retry until a fresh read.
      record=null;dirty=true;status.textContent='Save not confirmed. Copy your edits if needed, then reload before trying again.';
    }
  }finally{if(thisEpoch===epoch){busy=false;buttons();}}
};
resetContentDrafts();
