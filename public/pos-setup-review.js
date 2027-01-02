// No database writes or payment calls. All entries are transient worksheets.
const bounded=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const label=v=>typeof v==='string'&&v.length>0&&v.length<=200&&!/[\r\n\0]/.test(v);
export function validateSetupCatalog(d){
 if(!d||!label(d.source)||!label(d.revision)||!Array.isArray(d.items)||d.items.length!==16)return null;
 const seen=new Set(),items=[];
 for(const i of d.items){
  if(!i||!/^[-A-Z0-9]{1,40}$/.test(i.sku||'')||seen.has(i.sku)||!label(i.name)||!label(i.category)||
     !bounded(i.unitCents,1,99999999)||!['each','gallon'].includes(i.unit))return null;
  seen.add(i.sku);items.push({sku:i.sku,name:i.name,category:i.category,unitCents:i.unitCents,unit:i.unit});
 }
 if(items.filter(i=>i.unit==='gallon').length!==2)return null;
 return {source:d.source,revision:d.revision,items};
}
export function quantityMilli(value,unit){
 if(typeof value!=='string'||!['each','gallon'].includes(unit))return null;
 const m=(unit==='each'?/^(\d{1,6})$/:/^(\d{1,6})(?:\.(\d{1,3}))?$/).exec(value.trim());
 if(!m)return null;
 const n=Number(m[1])*1000+Number((m[2]||'').padEnd(3,'0'));
 return bounded(n,0,999999000)?n:null;
}
export function estimateFuelSubtotal(unitCents,value){
 const milli=quantityMilli(value,'gallon');
 if(!bounded(unitCents,1,99999999)||milli===null||milli<=0)return null;
 const cents=Number((BigInt(unitCents)*BigInt(milli)+500n)/1000n);
 return bounded(cents,0,99999999)?cents:null;
}
const csvCell=v=>'"'+String(v).replace(/"/g,'""')+'"';
export function buildCountWorksheet(catalog,counts){
 const c=validateSetupCatalog(catalog);
 if(!c||!counts||typeof counts!=='object'||Array.isArray(counts))return null;
 const rows=[['source_revision','proposed_sku','category','name','price_cents_per_unit','unit','opening_quantity','tax_review','status']];
 for(const item of c.items){
  const value=counts[item.sku]??'';
  if(typeof value!=='string'||(value!==''&&quantityMilli(value,item.unit)===null))return null;
  rows.push([c.revision,item.sku,item.category,item.name,item.unitCents,item.unit,value,'UNCONFIRMED','HOLD']);
 }
 return rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
export function initSetupReview(root){
 const panel=root.querySelector('#pos-setup-panel'),load=panel.querySelector('#pos-setup-load'),
  status=panel.querySelector('#pos-setup-status'),table=panel.querySelector('tbody'),
  exportButton=panel.querySelector('#pos-setup-export');
 let token='',generation=0,catalog=null;
 const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
 function clear(){generation++;catalog=null;table.replaceChildren();status.textContent='';load.disabled=!token;exportButton.disabled=true;}
 function render(){
  for(const item of catalog.items){
   const tr=table.insertRow();
   for(const value of [item.category,item.name,money(item.unitCents)+' / '+item.unit])tr.insertCell().textContent=value;
   const count=document.createElement('input');count.type='text';count.inputMode=item.unit==='gallon'?'decimal':'numeric';count.maxLength=10;count.dataset.sku=item.sku;
   count.placeholder='Not counted';count.setAttribute('aria-label','Opening quantity for '+item.name);
   count.addEventListener('input',()=>{exportButton.disabled=[...table.querySelectorAll('[data-sku]')].some(x=>x.value!==''&&quantityMilli(x.value,catalog.items.find(i=>i.sku===x.dataset.sku).unit)===null);});
   tr.insertCell().append(count);const fuel=tr.insertCell();
   if(item.unit==='gallon'){
    const amount=document.createElement('input');amount.type='text';amount.inputMode='decimal';amount.maxLength=10;amount.placeholder='Gallons';amount.setAttribute('aria-label','Estimate gallons for '+item.name);
    const result=document.createElement('span');result.setAttribute('role','status');
    amount.addEventListener('input',()=>{const cents=estimateFuelSubtotal(item.unitCents,amount.value);result.textContent=amount.value===''?'':cents===null?' Enter valid gallons.':' '+money(cents)+' before tax (estimate only).';});
    fuel.append(amount,result);
   }else fuel.textContent='—';
  }
  status.textContent='16 source prices loaded. Stock counts and tax treatment are not confirmed. Nothing can be sold from this worksheet.';
  exportButton.disabled=false;
 }
 load.addEventListener('click',async()=>{
  if(!token)return;clear();const seq=generation;load.disabled=true;status.textContent='Loading source price list…';
  try{const r=await fetch('/api/pos-setup-review',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('unavailable');const data=validateSetupCatalog(await r.json());if(!data)throw Error('invalid');
   if(seq!==generation)return;catalog=data;render();
  }catch{if(seq===generation)status.textContent='Source price list unavailable. No changes were made.';}
  finally{if(seq===generation)load.disabled=!token;}
 });
 exportButton.addEventListener('click',()=>{
  const counts=Object.fromEntries([...table.querySelectorAll('[data-sku]')].map(x=>[x.dataset.sku,x.value]));
  const csv=buildCountWorksheet(catalog,counts);
  if(!csv){status.textContent='Check opening quantities before downloading.';return;}
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
  a.href=url;a.download='mill-creek-stock-review.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  status.textContent='Worksheet downloaded for owner review. No stock, price, or payment records changed.';
 });
 return {setSession(value){token=value;clear();},reset(){token='';clear();panel.open=false;}};
}
