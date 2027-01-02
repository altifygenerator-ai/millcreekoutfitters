const panel=document.querySelector('#waitlist-panel'),load=document.querySelector('#waitlist-load'),days=document.querySelector('#waitlist-days'),kind=document.querySelector('#waitlist-kind'),status=document.querySelector('#waitlist-message'),body=document.querySelector('#waitlist-table tbody'),results=document.querySelector('#waitlist-results');
let token='',epoch=0,snapshot=null,busy=false;
const kinds={campsite:'Campsite',cabin:'Cabin',atv:'UTV',activity:'Tour / activity'};
const states={waiting:'Waiting',notified:'Marked notified'};
const date=new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Chicago'});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validTime=v=>typeof v==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v));
function clear(){snapshot=null;body.replaceChildren();results.hidden=true;kind.value='';}
function controls(){load.disabled=!token||busy;days.disabled=!token||busy;kind.disabled=!snapshot||busy;}
export function resetWaitlistReview(){epoch++;token='';busy=false;clear();days.value='7';status.textContent='';panel.open=false;controls();}
export function setWaitlistSession(value){resetWaitlistReview();token=value;controls();}
function validate(d,requested){
 if(!d||d.days!==requested||!validTime(d.asOf)||!Array.isArray(d.rows)||d.rows.length>200||typeof d.start!=='string'||typeof d.end!=='string')return false;
 const seen=new Set();for(const r of d.rows){if(!r||!uuid.test(r.id)||seen.has(r.id)||typeof r.guest!=='string'||r.guest.length>200||!Object.hasOwn(kinds,r.kind)||!Object.hasOwn(states,r.state)||!validTime(r.startsAt)||!validTime(r.endsAt)||!validTime(r.createdAt)||Date.parse(r.startsAt)>=Date.parse(r.endsAt)||typeof r.startPassed!=='boolean'||!Number.isInteger(r.quantity)||r.quantity<1||r.resource!==null&&(!r.resource||typeof r.resource.name!=='string'||typeof r.resource.active!=='boolean'))return false;seen.add(r.id);}
 return true;
}
function draw(){body.replaceChildren();if(!snapshot)return;
 const rows=snapshot.rows.filter(r=>!kind.value||r.kind===kind.value);
 for(const r of rows){const tr=body.insertRow();const resource=r.resource?(r.resource.name+(r.resource.active?'':' (inactive)')):'Any '+kinds[r.kind].toLowerCase();
  const values=[r.guest,kinds[r.kind],resource,date.format(new Date(r.startsAt)),date.format(new Date(r.endsAt)),String(r.quantity),date.format(new Date(r.createdAt)),states[r.state]+(r.startPassed?' · Start passed':'')];
  for(const v of values)tr.insertCell().textContent=v;if(r.startPassed||r.resource?.active===false)tr.classList.add('review');}
 status.textContent=rows.length+' matching request'+(rows.length===1?'':'s')+' · Snapshot '+date.format(new Date(snapshot.asOf))+' CT. Availability is not checked.';
 results.hidden=false;
}
kind.onchange=draw;days.onchange=()=>{clear();status.textContent='Load the selected period.';controls();};
load.onclick=async()=>{if(!token||busy)return;const e=epoch,requested=Number(days.value);busy=true;clear();controls();status.textContent='Loading waitlist requests…';
 try{const r=await fetch('/api/waitlist-review?'+new URLSearchParams({days:String(requested)}),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error();const d=await r.json();if(e!==epoch)return;if(!validate(d,requested))throw Error();snapshot=d;draw();}
 catch{if(e===epoch){clear();status.textContent='Waitlist review unavailable. No requests can be inferred.';}}
 finally{if(e===epoch){busy=false;controls();}}
};resetWaitlistReview();
