import {PHOTO_CHOICES,presentationBaseline,validPresentation} from './content-presentation-baseline.js';
import {INTRO_PAGES} from './content-intro-baseline.js';
const panel=document.getElementById('content-panel');
const el=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
const section=el('section'), heading=el('h3','Photo & tour visibility drafts'), note=el('p','Review only. The public website, navigation, bookings and SEO remain unchanged.');
const select=el('select'), photo=el('select'), load=el('button','Load presentation draft'), save=el('button','Save presentation draft'), status=el('p'), editor=el('div'), preview=el('img'), visibility=el('select');
const label=(name,input)=>{const n=el('label',name+' ');n.append(input);return n;};
for(const key of Object.keys(PHOTO_CHOICES))select.add(new Option(INTRO_PAGES[key].label,key));
visibility.add(new Option('Show tours in a future approved release','true'));
visibility.add(new Option('Hide tours in a future approved release','false'));
const visibilityLabel=label('Proposed tours visibility',visibility);
const photoLabel=label('Proposed main photo',photo);
preview.style.maxWidth='100%';preview.style.maxHeight='280px';preview.alt='';
status.setAttribute('role','status');load.type=save.type='button';
editor.append(photoLabel,preview,visibilityLabel,save);
section.append(heading,note,label('Page',select),load,status,editor);
panel.append(section);
let token='',epoch=0,record=null,busy=false,dirty=false;
function controls(){select.disabled=!token||busy||dirty;load.disabled=!token||busy;photo.disabled=visibility.disabled=busy;save.disabled=!token||busy||!record||!dirty;}
function renderPhoto(){const b=presentationBaseline(select.value),found=b?.choices.find(([id])=>id===photo.value);preview.src=found?'/media/'+found[0]:'';preview.alt=found?.[1]??'';}
function clear(){record=null;dirty=false;editor.hidden=true;photo.replaceChildren();preview.removeAttribute('src');controls();}
export function resetPresentationDrafts(){token='';epoch++;busy=false;clear();status.textContent='';select.selectedIndex=0;controls();}
export function setPresentationSession(value){resetPresentationDrafts();token=value;controls();}
function values(){return {hero:photo.value,toursVisible:select.value==='guided-tours'?visibility.value==='true':null};}
function render(result){
 const base=presentationBaseline(select.value);
 if(result?.page!==select.value||result.baseline?.hero!==base.hero||result.baseline?.toursVisible!==base.toursVisible||!('draft' in result))throw Error('Unexpected baseline');
 const d=result.draft;
 if(d&&!validPresentation(select.value,d.hero,d.toursVisible))throw Error('Unexpected draft');
 record={page:select.value,revision:d?.revision??null,hero:d?.hero??base.hero,toursVisible:d?d.toursVisible:base.toursVisible};
 photo.replaceChildren(...base.choices.map(([id,alt])=>new Option(alt,id)));
 photo.value=record.hero;visibility.value=String(record.toursVisible);visibilityLabel.hidden=select.value!=='guided-tours';
 editor.hidden=false;renderPhoto();dirty=false;
}
select.onchange=()=>{clear();status.textContent='Load the page to review its presentation.';};
load.onclick=async()=>{
 if(!token||busy||dirty&&!confirm('Discard unsaved presentation changes?'))return;
 const generation=epoch;busy=true;clear();controls();status.textContent='Loading presentation…';
 try{
  const r=await fetch('/api/content-draft?'+new URLSearchParams({page:select.value,scope:'presentation'}),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('Unavailable');const result=await r.json();if(generation!==epoch)return;
  render(result);status.textContent=result.draft?'Saved presentation draft loaded.':'Original presentation loaded. No draft saved.';
 }catch{if(generation===epoch)status.textContent='Presentation unavailable; reload to retry.';}
 finally{if(generation===epoch){busy=false;controls();}}
};
function changed(){if(!record)return;const v=values();dirty=v.hero!==record.hero||v.toursVisible!==record.toursVisible;renderPhoto();controls();}
photo.onchange=visibility.onchange=changed;
save.onclick=async()=>{
 if(!token||busy||!record||!dirty)return;
 const generation=epoch,body={scope:'presentation',page:record.page,expectedRevision:record.revision,...values()};
 busy=true;controls();
 try{
  const r=await fetch('/api/content-draft',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('Not confirmed');const result=await r.json();if(generation!==epoch)return;
  if(!result.draft||result.draft.hero!==body.hero||result.draft.toursVisible!==body.toursVisible)throw Error('Receipt mismatch');
  render(result);status.textContent='Presentation draft saved. Guest website unchanged.';
 }catch{
  if(generation===epoch){record=null;dirty=true;status.textContent='Save not confirmed. Reload before editing again.';}
 }finally{if(generation===epoch){busy=false;controls();}}
};
resetPresentationDrafts();
