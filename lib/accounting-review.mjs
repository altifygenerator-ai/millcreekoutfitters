/** Deterministic review only: no Stripe/QuickBooks calls, taxes guessed or postings. */
import {createHash} from 'node:crypto';
import {verifyExactOptionQuoteReview} from './exact-option-quote-review.mjs';
const categories={cabin:'Cabins',rv:'RV Sites',utv_rental:'UTV Rentals',utv_tour:'UTV Tours',retail:'Retail',addon:'Add-ons'};
const kinds={cabin:'cabin',rv:'campsite',utv_rental:'atv',utv_tour:'activity'};
const taxKinds={sales:'Sales Tax',lodging:'Lodging Tax'};
const ident=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const label=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=160&&!/[<>\x00-\x1f\x7f]/.test(x);
const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=99999999;
const sum=x=>x.reduce((a,b)=>{const n=a+b;if(!money(n))throw Error('amount');return n;},0);
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===keys;
const unique=x=>new Set(x).size===x.length;
const canonical=x=>x===null||typeof x==='string'||typeof x==='boolean'||Number.isSafeInteger(x)?JSON.stringify(x):
 Array.isArray(x)?'['+x.map(canonical).join(',')+']':
 x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':(()=>{throw Error('bad snapshot')})();
const hash=x=>createHash('sha256').update(canonical(x)).digest('hex');
const block=reason=>({decision:'blocked',reason,reviewOnly:true,providerCalls:0,automaticWrites:false});
const taxAmount=(base,rate)=>Number((BigInt(base)*BigInt(rate)+5000n)/10000n);

/**
 * Revalidate actual immutable exact quote before preparing accounting data.
 * Mapping is explicitly approved for the exact rate version/merchant/company,
 * never inferred from product names or synthetic category guesses.
 */
export function accountingMappingHash(mapping){
 const {approval,...body}=mapping;return hash(body);
}
export function prepareAccountingReview({quote,quoteInput,mapping,payment}={}){
 try{
  if(verifyExactOptionQuoteReview(quote,quoteInput).decision!=='immutable-quote-review-matches')return block('immutable-quote-required');
  const q=quote.snapshot;
  if(!exact(mapping,'approval,companyId,currency,merchantId,planHash,products,taxes,version')||
    !exact(mapping.approval,'mappingHash,reference')||!label(mapping.approval.reference)||
    mapping.approval.mappingHash!==accountingMappingHash(mapping)||!ident(mapping.version)||
    !ident(mapping.companyId)||!/^acct_[A-Za-z0-9_]+$/.test(mapping.merchantId)||mapping.currency!=='USD'||
    mapping.planHash!==q.planHash||!Array.isArray(mapping.products)||!Array.isArray(mapping.taxes)||
    !unique(mapping.products.map(p=>p.ruleId))||!unique(mapping.taxes.map(t=>t.taxId)))return block('exact-approved-bookkeeping-mapping-required');
  if(!mapping.products.every(p=>exact(p,'category,itemName,qboItemId,ruleId')&&ident(p.ruleId)&&Object.hasOwn(categories,p.category)&&
    label(p.itemName)&&ident(p.qboItemId))||
    !mapping.taxes.every(t=>exact(t,'kind,qboTaxCode,rateBps,stripeRateId,taxId')&&ident(t.taxId)&&Object.hasOwn(taxKinds,t.kind)&&
     Number.isInteger(t.rateBps)&&t.rateBps>=0&&t.rateBps<=10000&&ident(t.qboTaxCode)&&/^txr_[A-Za-z0-9_]+$/.test(t.stripeRateId))||
    !unique(mapping.taxes.map(t=>t.stripeRateId)))return block('invalid-or-ambiguous-product-tax-mapping');
  const pMap=new Map(mapping.products.map(p=>[p.ruleId,p])),tMap=new Map(mapping.taxes.map(t=>[t.taxId,t]));
  const lines=[];
  for(const l of q.lines){
   const p=pMap.get(l.ruleId);
   if(!p||l.role==='addon'&&p.category!=='addon'||l.role==='primary'&&
    (!Object.hasOwn(kinds,p.category)||!l.requirements.some(r=>r.kind===kinds[p.category])))return block('unmapped-or-conflicting-quote-product');
   const taxes=[];
   for(const t of l.taxLines){
    const m=tMap.get(t.taxId);
    if(!m||m.rateBps!==t.rateBps||t.taxCents!==taxAmount(l.priceCents,m.rateBps)||
      m.kind==='lodging'&&!(p.category==='cabin'||p.category==='rv'||p.category==='addon'))
      return block('unmapped-or-conflicting-tax');
    taxes.push({taxId:t.taxId,kind:m.kind,name:taxKinds[m.kind],rateBps:t.rateBps,cents:t.taxCents,
     qboTaxCode:m.qboTaxCode,stripeRateId:m.stripeRateId});
   }
   if(sum(taxes.map(t=>t.cents))!==l.taxCents||sum([l.priceCents,l.taxCents])!==l.totalCents)return block('quote-line-arithmetic-mismatch');
   lines.push({lineId:l.lineId,ruleId:l.ruleId,category:p.category,categoryName:categories[p.category],
     itemName:p.itemName,qboItemId:p.qboItemId,amountCents:l.priceCents,taxes,totalCents:l.totalCents,
     bookingDepositCents:l.bookingDepositCents,securityDepositCents:l.securityDepositCents});
  }
  const totals={subtotalCents:sum(lines.map(l=>l.amountCents)),salesTaxCents:sum(lines.flatMap(l=>l.taxes).filter(t=>t.kind==='sales').map(t=>t.cents)),
   lodgingTaxCents:sum(lines.flatMap(l=>l.taxes).filter(t=>t.kind==='lodging').map(t=>t.cents)),
   totalCents:sum(lines.map(l=>l.totalCents)),bookingDepositCents:sum(lines.map(l=>l.bookingDepositCents)),
   securityDepositCents:sum(lines.map(l=>l.securityDepositCents))};
  if(totals.subtotalCents!==q.totals.priceCents||sum([totals.salesTaxCents,totals.lodgingTaxCents])!==q.totals.taxCents||
    totals.totalCents!==q.totals.totalCents||totals.bookingDepositCents!==q.totals.bookingDepositCents||
    totals.securityDepositCents!==q.totals.securityDepositCents)return block('invoice-does-not-reconcile');
  const invoice={quoteHash:quote.quoteHash,planHash:q.planHash,mappingHash:mapping.approval.mappingHash,
   merchantId:mapping.merchantId,companyId:mapping.companyId,currency:'USD',lines,totals};
  const invoiceHash=hash(invoice);
  if(!exact(payment,'amountCents,netPaidCents,purpose')||!money(payment.amountCents)||payment.amountCents<50||!money(payment.netPaidCents)||
    payment.netPaidCents>totals.totalCents||payment.amountCents>totals.totalCents-payment.netPaidCents)
    return block('invalid-payment-ledger-or-amount');
  // A full first payment may use explicit named products and mapped provider tax
  // rates, but provider must still verify each rate's active/exclusive metadata and
  // actual tax total. No tax line is disguised as a revenue product.
  let checkout=null,reviewReason=null;
  if(payment.purpose==='full'&&payment.netPaidCents===0&&payment.amountCents===totals.totalCents){
   checkout={category:'full-invoice',line_items:lines.filter(l=>l.amountCents>0).map(l=>({quantity:1,
    price_data:{currency:'usd',unit_amount:l.amountCents,product_data:{name:l.itemName,metadata:{mco_category:l.category,mco_rule:l.ruleId}}},
    tax_rates:l.taxes.map(t=>t.stripeRateId)})),expectedTotalCents:totals.totalCents,expectedTaxCents:sum([totals.salesTaxCents,totals.lodgingTaxCents]),
    expectedTaxByKind:{sales:totals.salesTaxCents,lodging:totals.lodgingTaxCents},requiresProviderRateAndTaxVerification:true};
  }else if(payment.purpose==='deposit'&&payment.netPaidCents===0&&payment.amountCents===totals.bookingDepositCents){
   // Deposit recognition/tax timing is an accountant/owner decision, not a guess;
   // preserve invoice detail regardless of whether the connector can split it.
   reviewReason='deposit-recognition-and-tax-allocation-require-approved-policy';
  }else if(payment.purpose==='balance'&&payment.amountCents===totals.totalCents-payment.netPaidCents&&payment.netPaidCents>0){
   reviewReason='balance-allocation-requires-prior-deposit-and-tax-reconciliation';
  }else return block('payment-purpose-or-amount-mismatch');
  return {decision:'accounting-review',reviewOnly:true,invoice,invoiceHash,checkout,reviewReason,
    providerCalls:0,automaticWrites:false};
 }catch{return block('invalid-or-unverified-accounting-evidence');}
}

/** Review a refund against exact retained original invoice allocations, not a
 * guessed percentage or current price. Earlier refunds must be reconciled. */
export function reviewRefundAllocation({invoice,invoiceHash,refund,priorRefunds,capturedCents}={}){
 try{
  if(hash(invoice)!==invoiceHash||!Array.isArray(invoice.lines)||!Array.isArray(priorRefunds)||!exact(refund,'amountCents,id,lines')||
    !ident(refund.id)||!money(refund.amountCents)||refund.amountCents===0||!Array.isArray(refund.lines)||!money(capturedCents)||capturedCents>invoice.totals.totalCents)return block('exact-original-invoice-and-refund-evidence-required');
  const map=new Map(invoice.lines.map(l=>[l.lineId,{base:l.amountCents,taxes:new Map(l.taxes.map(t=>[t.taxId,t.cents]))}]));
  const receipts=[...priorRefunds,refund];
  if(!unique(receipts.map(r=>r.id)))return block('duplicate-refund-identity');
  if(receipts.some(r=>!money(r.amountCents))||sum(receipts.map(r=>r.amountCents))>capturedCents)return block('refund-exceeds-captured-funds');
  for(const r of receipts){
   if(!exact(r,'amountCents,id,lines')||!ident(r.id)||!money(r.amountCents)||!Array.isArray(r.lines)||!r.lines.length||!unique(r.lines.map(l=>l.lineId)))return block('invalid-refund-allocations');
   let total=0;
   for(const l of r.lines){
    if(!exact(l,'baseCents,lineId,taxes')||!money(l.baseCents)||!Array.isArray(l.taxes)||!unique(l.taxes.map(t=>t.taxId)))return block('invalid-refund-line');
    const remaining=map.get(l.lineId);if(!remaining||l.baseCents>remaining.base)return block('refund-exceeds-original-line');
    remaining.base-=l.baseCents;total=sum([total,l.baseCents]);
    for(const t of l.taxes){
     if(!exact(t,'cents,taxId')||!money(t.cents)||!remaining.taxes.has(t.taxId)||t.cents>remaining.taxes.get(t.taxId))return block('refund-exceeds-original-tax');
     remaining.taxes.set(t.taxId,remaining.taxes.get(t.taxId)-t.cents);total=sum([total,t.cents]);
    }
   }
   if(total!==r.amountCents)return block('refund-amount-does-not-match-explicit-allocations');
  }
  return {decision:'refund-allocation-review',invoiceHash,refundId:refund.id,amountCents:refund.amountCents,lines:refund.lines,providerCalls:0,automaticWrites:false};
 }catch{return block('invalid-refund-evidence');}
}
