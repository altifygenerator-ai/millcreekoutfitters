const byId=id=>document.getElementById(id);
const panel=byId('calendar-panel'),form=byId('calendar-form'),loadButton=byId('calendar-load'),
  content=byId('calendar-content'),message=byId('calendar-message'),table=byId('calendar-table'),
  kind=byId('calendar-kind'),find=byId('calendar-find'),detail=byId('calendar-detail');
let token=null,controller=null,generation=0,data=null;
const zone='America/Chicago';
const date=value=>new Date(value+'T18:00:00Z').toLocaleDateString('en-US',{timeZone:zone,weekday:'short',month:'short',day:'numeric'});
const dateTime=value=>new Date(value).toLocaleString('en-US',{timeZone:zone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const statusClass=state=>({'Confirmed':'confirmed','Active hold':'hold','Maintenance block':'block','External block':'block',
  'Turnaround':'turnaround','Checked in':'in-progress','Returned':'complete','Completed':'complete'}[state]||'block');
function clear(){
  data=null;content.hidden=true;table.tHead.rows[0].replaceChildren();table.tBodies[0].replaceChildren();detail.textContent='';
}
function draw(){
  if(!data)return;
  const header=table.tHead.rows[0],body=table.tBodies[0];header.replaceChildren();body.replaceChildren();detail.textContent='';
  for(const label of ['Resource',...data.days.map(date)]){
    const th=document.createElement('th');th.scope='col';th.textContent=label;header.append(th);
  }
  const query=find.value.toLowerCase().trim();
  const rows=data.resources.filter(r=>(!kind.value||kind.value===r.kind)&&r.name.toLowerCase().includes(query));
  for(const r of rows){
    const tr=body.insertRow(),name=document.createElement('th');name.scope='row';name.textContent=r.name;tr.append(name);
    for(const blocks of r.days){
      const td=tr.insertCell();
      if(!blocks.length){td.textContent='—';td.setAttribute('aria-label','No recorded allocation');continue;}
      for(const a of blocks){
        const button=document.createElement('button');button.type='button';button.className='calendar-allocation '+statusClass(a.state);
        button.textContent=a.state;
        button.setAttribute('aria-label',r.name+' '+a.state+' '+dateTime(a.start)+' to '+dateTime(a.end)+' CT');
        button.onclick=()=>{detail.textContent=r.name+' · '+a.state+' · '+dateTime(a.start)+' – '+dateTime(a.end)+' CT'+
          (a.blockedUntil!==a.end?' · blocked through '+dateTime(a.blockedUntil)+' CT':'')+
          (a.bookingId?' · booking '+a.bookingId:'')+(a.source?' · '+a.source:'');};
        td.append(button);
      }
    }
  }
  if(!rows.length){
    const td=body.insertRow().insertCell();td.colSpan=data.days.length+1;
    td.textContent=data.resources.length?'No matching resources.':'No active resources in the new system. Peek inventory is not shown.';
  }
}
export function resetOperationsCalendar(){
  generation++;controller?.abort();controller=null;token=null;clear();message.textContent='';
  form.reset();form.elements.start.value=new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date());
  kind.value='';find.value='';loadButton.disabled=true;panel.open=false;
}
export function setCalendarSession(accessToken){resetOperationsCalendar();token=accessToken;loadButton.disabled=!token;}
form.addEventListener('submit',async event=>{
  event.preventDefault();if(!token||controller)return;
  const epoch=++generation; clear(); controller=new AbortController();loadButton.disabled=true;message.textContent='Loading calendar…';
  try{
    const response=await fetch('/api/calendar?'+new URLSearchParams(new FormData(form)),{
      headers:{Authorization:'Bearer '+token},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])
    });
    if(!response.ok)throw new Error();
    const result=await response.json();if(epoch!==generation)return;
    data=result;draw();content.hidden=false;
    message.textContent=(data.inventoryReconciled?'Native inventory snapshot. ':'Inventory has not been reconciled with Peek. ')+
      'Blank cells are not a guarantee of availability. Snapshot '+dateTime(data.asOf)+' CT.';
  }catch{
    if(epoch!==generation)return;clear();message.textContent='Calendar unavailable. Retry or sign in again.';
  }finally{if(epoch===generation){controller=null;loadButton.disabled=!token;}}
});
for(const control of [kind,find])control.oninput=draw;
resetOperationsCalendar();
