const byId=id=>document.getElementById(id);
const panel=byId('calendar-panel'),form=byId('calendar-form'),loadButton=byId('calendar-load'),
  content=byId('calendar-content'),message=byId('calendar-message'),table=byId('calendar-table'),
  kind=byId('calendar-kind'),find=byId('calendar-find'),detail=byId('calendar-detail');
const arrival=byId('calendar-arrive'),completion=byId('calendar-complete'),arrivalStatus=byId('calendar-arrival-status');
let token=null,controller=null,generation=0,data=null,selected=null,arrivalPending=false;
function clearArrival(){selected=null;arrival.hidden=true;arrival.disabled=false;completion.hidden=true;completion.disabled=false;arrivalStatus.textContent='';}
const zone='America/Chicago';
const date=value=>new Date(value+'T18:00:00Z').toLocaleDateString('en-US',{timeZone:zone,weekday:'short',month:'short',day:'numeric'});
const dateTime=value=>new Date(value).toLocaleString('en-US',{timeZone:zone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const statusClass=state=>({'Confirmed':'confirmed','Active hold':'hold','Maintenance block':'block','External block':'block',
  'Turnaround':'turnaround','Checked in':'in-progress','Returned':'complete','Completed':'complete'}[state]||'block');
function clear(){
  data=null;content.hidden=true;table.tHead.rows[0].replaceChildren();table.tBodies[0].replaceChildren();detail.textContent='';clearArrival();
}
function draw(){
  if(!data)return;
  const header=table.tHead.rows[0],body=table.tBodies[0];header.replaceChildren();body.replaceChildren();detail.textContent='';clearArrival();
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
        button.onclick=()=>{if(arrivalPending)return;clearArrival();detail.textContent=r.name+' · '+a.state+' · '+dateTime(a.start)+' – '+dateTime(a.end)+' CT'+
          (a.blockedUntil!==a.end?' · blocked through '+dateTime(a.blockedUntil)+' CT':'')+
          (a.bookingId?' · booking '+a.bookingId:'')+(a.source?' · '+a.source:'');
          if(data.arrivalEnabled===true&&data.inventoryReconciled===true&&['cabin','campsite'].includes(r.kind)&&
            a.state==='Confirmed'&&['website','phone','walk_in'].includes(a.source)&&a.bookingId&&
            Date.now()>=Date.parse(a.start)&&Date.now()<Date.parse(a.end)){
            selected={bookingId:a.bookingId,allocationId:a.allocationId,name:r.name,action:'arrival'};arrival.hidden=false;
          }else if(data.completionEnabled===true&&data.inventoryReconciled===true&&['cabin','campsite'].includes(r.kind)&&
            a.state==='Checked in'&&['website','phone','walk_in'].includes(a.source)&&a.bookingId&&Date.now()>=Date.parse(a.end)){
            selected={bookingId:a.bookingId,allocationId:a.allocationId,name:r.name,action:'completion'};completion.hidden=false;
          }
        };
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
  generation++;controller?.abort();controller=null;token=null;arrivalPending=false;clear();message.textContent='';
  form.reset();form.elements.start.value=new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date());
  kind.value='';find.value='';loadButton.disabled=true;panel.open=false;
}
export function setCalendarSession(accessToken){resetOperationsCalendar();token=accessToken;loadButton.disabled=!token;}
form.addEventListener('submit',async event=>{
  event.preventDefault();if(!token||controller||arrivalPending)return;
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
async function recordLifecycle(action){
  if(!selected||selected.action!==action||!token||arrivalPending||controller)return;
  const checkingIn=action==='arrival',label=checkingIn?'Check-in':'Check-out';
  const prompt=checkingIn?'Record check-in for '+selected.name+'? This does not collect payment or change the reservation dates.':
    'Complete the entire lodging reservation for '+selected.name+'? All lodging units must have been checked in, all services ended and the balance settled. This does not collect payment or release inventory early.';
  if(!window.confirm(prompt))return;
  const epoch=generation,{bookingId,allocationId}=selected;
  arrivalPending=true;arrival.disabled=true;completion.disabled=true;loadButton.disabled=true;arrivalStatus.textContent='Recording '+label.toLowerCase()+'…';
  try{
    const result=await fetch(checkingIn?'/api/lodging-arrival':'/api/lodging-completion',{method:'POST',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({bookingId,allocationId}),signal:AbortSignal.timeout(20000)});
    if(epoch!==generation)return;
    if(!result.ok)throw new Error();
    const receipt=await result.json();
    if(epoch!==generation)return;
    const timestamp=checkingIn?receipt.arrivedAt:receipt.completedAt;
    if(receipt.bookingId!==bookingId||receipt.allocationId!==allocationId||!Number.isFinite(Date.parse(timestamp)))throw new Error();
    data.arrivalEnabled=false;data.completionEnabled=false;arrival.hidden=true;completion.hidden=true;selected=null;
    arrivalStatus.textContent=label+' recorded at '+dateTime(timestamp)+' CT. Reload the calendar for current status.';
  }catch{
    if(epoch!==generation)return;
    data.arrivalEnabled=false;data.completionEnabled=false;arrival.hidden=true;completion.hidden=true;selected=null;
    arrivalStatus.textContent=label+' status uncertain. '+(checkingIn?'':'Review all services and balance. ')+'Reload the calendar before acting.';
  }finally{if(epoch===generation){arrivalPending=false;loadButton.disabled=!token;}}
}
arrival.onclick=()=>recordLifecycle('arrival');
completion.onclick=()=>recordLifecycle('completion');
for(const control of [kind,find])control.oninput=()=>{if(!arrivalPending)draw();};
resetOperationsCalendar();
