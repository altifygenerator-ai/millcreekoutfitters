import {RELEASE_ENTRIES,validReleasePreview} from './content-release-baseline.js';
import {INTRO_PAGES} from './content-intro-baseline.js';
import {EXTRA_SECTION_PAGES,SECTION_SLOTS} from './content-section-baseline.js';
const el=(tag,id,text)=>{const n=document.createElement(tag);if(id)n.id=id;if(text)n.textContent=text;return n;};
const section=el('section','content-release-panel'),headline=el('h3',null,'Saved website draft release preview');
const instructions=el('p',null,'Review the combined saved headline, hero and section drafts for one explicitly approved source design. This panel cannot publish or roll back the guest website.');
const load=el('button','release-preview-load','Load saved release preview'),status=el('p','release-preview-status');
const page=el('select','release-preview-page'), label=el('label',null,'Preview page '), summary=el('p','release-preview-summary'), view=el('div','release-preview-view');
load.type='button';status.setAttribute('role','status');view.hidden=label.hidden=true;label.htmlFor=page.id;label.append(page);
for(const [key,p] of Object.entries(INTRO_PAGES))page.add(new Option(p.label,key));
for(const [key,label] of Object.entries(EXTRA_SECTION_PAGES))if(!Object.hasOwn(INTRO_PAGES,key))page.add(new Option(label,key));
section.append(headline,instructions,load,status,summary,label,view);
document.getElementById('content-panel').append(section);
let token='',epoch=0,busy=false,record=null;
function controls(){load.disabled=!token||busy;page.disabled=!record||busy;}
function resetView(){record=null;view.replaceChildren();view.hidden=label.hidden=true;summary.textContent='';controls();}
export function resetReleasePreview(){token='';epoch++;busy=false;resetView();page.selectedIndex=0;status.textContent='';controls();}
export function setReleasePreviewSession(value){resetReleasePreview();token=value;controls();}
function img(choices,id){
 const n=el('img'),choice=choices.find(([name])=>name===id);
 if(!choice)throw Error('Unverified local image');
 n.src='/media/'+choice[0];n.alt=choice[1];return n;
}
function render(){
 if(!record)return;
 const p=page.value,h=record.entries['intro:'+p],hero=record.entries['presentation:'+p];
 const stage=el('article',null);
 if(h){
 const h2=el('h4',null,h.values.headline),intro=el('p',null,h.values.intro);
 if(hero)stage.append(img(RELEASE_ENTRIES['presentation:'+p].photos,hero.values.hero));
 stage.append(h2,intro);
 stage.append(el('p',null,'Headline: '+(h.revision?'Saved draft':'Original copy')+(hero?' · Main photo: '+(hero.revision?'Saved draft':'Original photo'):' · No main photo on source page')));
 if(p==='guided-tours'&&hero&&hero.values.toursVisible===false)stage.append(el('p',null,'Proposed tour visibility: hidden in a future approved release. No navigation or booking access has changed.'));
 }else{stage.append(el('h4',null,EXTRA_SECTION_PAGES[p]),el('p',null,'Section drafts only. The current page header and hero photo are unchanged.'));}
 const list=el('div',null);
 for(const [slot,source] of Object.entries(SECTION_SLOTS).filter(([,v])=>v.page===p)){
  const id='section:'+slot,base=RELEASE_ENTRIES[id],d=record.entries[id],card=el('article',null);
  if(source.kind==='gallery'){const photo=img(base.photos,d.values.photo);photo.alt=d.values.title;const figure=el('figure');figure.append(photo,el('figcaption',null,d.values.body));card.append(figure);}
  else{if(d.values.photo!==null)card.append(img(base.photos,d.values.photo));card.append(el('h4',null,d.values.title),el('p',null,d.values.body));}
  card.append(el('p',null,d.revision?'Saved section draft':'Original section'));
  list.append(card);
 }
 if(p==='faq')list.append(el('p',null,'Pet and cancellation policy answers are held for owner policy review and are not editable here.'));
 view.replaceChildren(stage,list);view.hidden=label.hidden=false;
}
page.onchange=render;
load.onclick=async()=>{
 if(!token||busy)return;
 const generation=epoch;busy=true;resetView();controls();status.textContent='Checking saved drafts and approved design…';
 try{
  const r=await fetch('/api/content-draft?scope=release-preview',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(16000)});
  if(!r.ok)throw Error('Unavailable');const result=await r.json();if(generation!==epoch)return;
  if(!validReleasePreview(result))throw Error('Invalid preview');
  record=result;const count=Object.values(record.entries).filter(x=>x.revision!==null).length;
  summary.textContent=count+' saved draft slots · '+Object.keys(record.entries).length+' reviewed slots. Source '+record.sourceTree.slice(0,12)+'. No public changes.';
  render();status.textContent='Combined saved draft preview loaded.';
 }catch{if(generation===epoch){resetView();status.textContent='No approved preview is available. Reload after the exact design and saved drafts are confirmed.';}}
 finally{if(generation===epoch){busy=false;controls();}}
};
resetReleasePreview();
