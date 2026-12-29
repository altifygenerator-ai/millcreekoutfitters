import {validateCatalog,reviewCart} from './pos-cart.js';
const panel=document.querySelector('#pos-panel'),load=document.querySelector('#pos-load'),
 status=document.querySelector('#pos-status'),table=document.querySelector('#pos-table tbody'),
 total=document.querySelector('#pos-total');
let token='',catalog=null,generation=0;
const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
function clear(){generation++;catalog=null;table.replaceChildren();total.textContent='';status.textContent='';load.disabled=!token;}
export function resetPosReview(){token='';clear();panel.open=false;}
export function setPosSession(accessToken){token=accessToken;clear();}
function render(){
 table.replaceChildren();total.textContent='';
 for(const p of catalog.products){
  const tr=table.insertRow();
  for(const cell of [p.sku,p.name,money(p.unitCents),String(p.stock),String(p.taxBps/100)+'%'])tr.insertCell().textContent=cell;
  const qty=document.createElement('input');qty.type='number';qty.min='0';qty.max=String(Math.min(1000,p.stock));qty.step='1';qty.value='0';qty.dataset.productId=p.productId;
  qty.setAttribute('aria-label','Quantity for '+p.name);qty.disabled=p.stock===0;qty.addEventListener('input',calculate);
  tr.insertCell().append(qty);
 }
 status.textContent=catalog.products.length?'Reviewed catalog loaded. This is not a recorded sale.':'No currently verified store items.';
}
function calculate(){
 const inputs=[...table.querySelectorAll('input')];
 if(inputs.some(x=>!x.validity.valid||!Number.isInteger(Number(x.value)))){total.textContent='Enter valid quantities within stock.';return;}
 const cart=inputs.map(x=>({productId:x.dataset.productId,quantity:Number(x.value)})).filter(x=>x.quantity>0);
 if(!cart.length){total.textContent='';return;}
 const quote=reviewCart(catalog,cart);
 total.textContent=quote?'Subtotal '+money(quote.subtotalCents)+' · Tax '+money(quote.taxCents)+' · Total '+money(quote.totalCents):'Cart unavailable. Reload the catalog.';
}
load.addEventListener('click',async()=>{
 if(!token)return;clear();const seq=generation;load.disabled=true;status.textContent='Loading reviewed store catalog…';
 try{
  const r=await fetch('/api/pos-review',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000),cache:'no-store'});
  if(!r.ok)throw Error('unavailable');
  const data=validateCatalog(await r.json());if(!data)throw Error('invalid');
  if(seq!==generation)return;catalog=data;render();
 }catch{if(seq===generation)status.textContent='Verified catalog unavailable. No sale or payment has been recorded.';}
 finally{if(seq===generation)load.disabled=!token;}
});
