import {initSetupReview} from './pos-setup-review.js';
import {validateCatalog,reviewCart,reviewCashTender} from './pos-cart.js';
const panel=document.querySelector('#pos-panel'),load=document.querySelector('#pos-load'),
 status=document.querySelector('#pos-status'),table=document.querySelector('#pos-table tbody'),
 total=document.querySelector('#pos-total');
const setupReview=initSetupReview(document);
const tenderPanel=document.createElement('div');tenderPanel.hidden=true;tenderPanel.id='pos-cash-preview';
const tenderLabel=document.createElement('label');tenderLabel.textContent='Cash tender (review only) ';
const tender=document.createElement('input');tender.type='text';tender.inputMode='decimal';tender.maxLength=9;
tender.id='pos-cash-tender';tender.autocomplete='off';tender.placeholder='0.00';
tenderLabel.append(tender);tenderPanel.append(tenderLabel);
const tenderResult=document.createElement('p');tenderResult.id='pos-cash-result';tenderResult.setAttribute('role','status');
tender.setAttribute('aria-describedby','pos-cash-result');tenderPanel.append(tenderResult);total.after(tenderPanel);
let token='',catalog=null,generation=0,currentQuote=null;
const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
function clearTender(){currentQuote=null;tender.value='';tenderResult.textContent='';tenderPanel.hidden=true;}
function clear(){generation++;catalog=null;clearTender();table.replaceChildren();total.textContent='';status.textContent='';load.disabled=!token;}
export function resetPosReview(){token='';clear();setupReview.reset();panel.open=false;}
export function setPosSession(accessToken){token=accessToken;clear();setupReview.setSession(accessToken);}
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
function showTender(){
 const result=reviewCashTender(currentQuote,tender.value);
 if(!tender.value.trim()){tenderResult.textContent='Calculator only. No payment is recorded.';return;}
 tenderResult.textContent=!result?'Enter a dollar amount with no more than two decimal places.':(result.shortfallCents?'Amount still due '+money(result.shortfallCents):'Change '+money(result.changeCents))+'. Calculator only. No payment is recorded.';
}
tender.addEventListener('input',showTender);
function calculate(){
 const inputs=[...table.querySelectorAll('input')];
 if(inputs.some(x=>!x.validity.valid||!Number.isInteger(Number(x.value)))){clearTender();total.textContent='Enter valid quantities within stock.';return;}
 const cart=inputs.map(x=>({productId:x.dataset.productId,quantity:Number(x.value)})).filter(x=>x.quantity>0);
 if(!cart.length){clearTender();total.textContent='';return;}
 const quote=reviewCart(catalog,cart);
 if(quote){currentQuote=quote;tenderPanel.hidden=false;showTender();}else{clearTender();}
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
