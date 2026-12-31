// Read-only display of verified cash receipt evidence. No runtime route/printing/sending.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cents=(v,min=0,max=99999999)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const label=v=>typeof v==='string'&&v.trim().length>0&&v.length<=200&&!/[\u0000-\u001f\u007f]/u.test(v);
export function reviewCashReceipt(raw){
 if(!raw||!uuid.test(raw.saleId||'')||typeof raw.createdAt!=='string'||!Number.isFinite(Date.parse(raw.createdAt))||
 raw.currency!=='USD'||!['paid','refunded'].includes(raw.state)||!Array.isArray(raw.lines)||raw.lines.length<1||raw.lines.length>100)return null;
 for(const key of ['subtotalCents','taxCents','totalCents','receivedCents','changeCents','refundedCents','netCents'])if(!cents(raw[key]))return null;
 const lines=[],seen=new Set();let sub=0,tax=0;
 for(const p of raw.lines){
  if(!p||!uuid.test(p.productId||'')||seen.has(p.productId)||!label(p.sku)||!label(p.name)||
  !cents(p.quantity,1,1000)||!cents(p.unitCents,1)||!cents(p.taxBps,0,10000)||!cents(p.taxCents))return null;
  const line=p.quantity*p.unitCents;
  if(!cents(line,1)||Number((BigInt(line)*BigInt(p.taxBps)+5000n)/10000n)!==p.taxCents)return null;
  seen.add(p.productId);sub+=line;tax+=p.taxCents;
  lines.push({sku:p.sku,name:p.name,quantity:p.quantity,unitCents:p.unitCents,taxCents:p.taxCents,lineCents:line});
 }
 if(sub!==raw.subtotalCents||tax!==raw.taxCents||sub+tax!==raw.totalCents||
 raw.totalCents<=0||raw.receivedCents-raw.totalCents!==raw.changeCents||raw.totalCents-raw.refundedCents!==raw.netCents||
 ((raw.state==='refunded')!==(raw.netCents===0)))return null;
 return {saleId:raw.saleId,createdAt:raw.createdAt,currency:raw.currency,state:raw.state,lines,
 subtotalCents:sub,taxCents:tax,totalCents:raw.totalCents,receivedCents:raw.receivedCents,
 changeCents:raw.changeCents,refundedCents:raw.refundedCents,netCents:raw.netCents};
}
const money=c=>'$'+(c/100).toFixed(2);
export function cashReceiptReviewText(raw){
 const r=reviewCashReceipt(raw);if(!r)return null;
 return ['Mill Creek Outfitters','REVIEW COPY — NOT A CUSTOMER RECEIPT','Sale '+r.saleId,
 'Recorded '+new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',dateStyle:'medium',timeStyle:'short'}).format(new Date(r.createdAt))+' CT',
 ...r.lines.map(x=>x.quantity+' × '+x.name+' ('+x.sku+') @ '+money(x.unitCents)+' = '+money(x.lineCents)),
 'Subtotal '+money(r.subtotalCents),'Tax '+money(r.taxCents),'Original cash sale '+money(r.totalCents),
 'Cash tender '+money(r.receivedCents),'Change '+money(r.changeCents),
 'Refunded '+money(r.refundedCents),'Net cash '+money(r.netCents),'Status: '+(r.state==='refunded'?'Fully refunded':r.refundedCents?'Partially refunded':'Paid')].join('\n');
}
