// The cart is a review only. No sale, funds, inventory or records are changed.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const label=v=>typeof v==='string'&&v.trim()&&v.length<=200;
export function validateCatalog(d){
 if(!d||!uuid.test(d.version||'')||!Array.isArray(d.products)||d.products.length>1000)return null;
 const products=[],seen=new Set();
 for(const p of d.products){
  if(!p||!uuid.test(p.productId||'')||seen.has(p.productId)||!label(p.sku)||!label(p.name)||
   !integer(p.unitCents,1,99999999)||!integer(p.stock,0,999999)||!integer(p.taxBps,0,10000))return null;
  seen.add(p.productId);products.push({productId:p.productId,sku:p.sku,name:p.name,unitCents:p.unitCents,stock:p.stock,taxBps:p.taxBps});
 }
 return {version:d.version,products};
}
export function reviewCart(catalog,cart){
 const c=validateCatalog(catalog);
 if(!c||!Array.isArray(cart)||!cart.length||cart.length>100)return null;
 let subtotalCents=0,taxCents=0; const lines=[],seen=new Set();
 for(const x of cart){
  const p=c.products.find(v=>v.productId===x?.productId);
  if(!p||seen.has(p.productId)||!integer(x.quantity,1,Math.min(p.stock,1000)))return null;
  seen.add(p.productId);const line=p.unitCents*x.quantity;
  const tax=Number((BigInt(line)*BigInt(p.taxBps)+5000n)/10000n);
  subtotalCents+=line;taxCents+=tax;
  if(!integer(subtotalCents+taxCents,1,99999999))return null;
  lines.push({productId:p.productId,quantity:x.quantity,unitCents:p.unitCents});
 }
 return {version:c.version,lines,subtotalCents,taxCents,totalCents:subtotalCents+taxCents};
}

// Cash calculator only: no amount is captured or sent to a server.
// Parse decimal currency directly to integer cents, not floating point rounding.
export function reviewCashTender(quote,value){
 if(!quote||!integer(quote.totalCents,1,99999999)||typeof value!=='string')return null;
 const match=/^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(value.trim());
 if(!match)return null;
 const receivedCents=Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
 if(!integer(receivedCents,0,99999999))return null;
 return {receivedCents,changeCents:Math.max(0,receivedCents-quote.totalCents),shortfallCents:Math.max(0,quote.totalCents-receivedCents)};
}
