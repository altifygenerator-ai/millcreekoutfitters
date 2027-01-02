/**
 * Exact staged-option pricing review, never an operational quote. This module
 * accepts trusted server evidence / synthetic fixtures only and has no network,
 * persistence, provider, API, or availability side effects.
 */
import { createHash } from 'node:crypto';

const TZ='America/Chicago', RATE_MAX_AGE=6*60*60*1000, INVENTORY_MAX_AGE=15*60*1000;
const kinds=new Set(['campsite','cabin','atv','activity']);
const cents=n=>Number.isSafeInteger(n)&&n>=0;
const positive=(n,max=100)=>Number.isSafeInteger(n)&&n>=1&&n<=max;
const ident=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const label=v=>typeof v==='string'&&v.trim()&&v.trim().length<=240?v.trim():null;
const ref=v=>label(v)!==null;
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const fields=(v,keys)=>obj(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const same=(a,b)=>canonical(a)===canonical(b);
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const blocked=reason=>Object.freeze({decision:'blocked',reason,reviewOnly:true,bookingAllowed:false,paymentAllowed:false,providerCalls:0,automaticWrites:false});
function canonical(v){
  if(v===null||typeof v==='string'||typeof v==='boolean')return JSON.stringify(v);
  if(Number.isSafeInteger(v))return JSON.stringify(v);
  if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
  if(obj(v))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
  throw new TypeError('Unsupported canonical data');
}
function deepFreeze(v){if(v&&typeof v==='object'){for(const x of Object.values(v))deepFreeze(x);Object.freeze(v);}return v;}
function dateValid(v){
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
  const d=new Date(v+'T00:00:00Z');
  return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;
}
function utc(v){
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{3})?Z$/.test(v)||!dateValid(v.slice(0,10)))return null;
  const ms=Date.parse(v);return Number.isFinite(ms)?ms:null;
}
function local(ms){
  const f=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
    .formatToParts(new Date(ms)).map(p=>[p.type,p.value]));
  return {date:f.year+'-'+f.month+'-'+f.day,time:f.hour+':'+f.minute,second:f.second};
}
const localMinutes=v=>Number(v.slice(0,2))*60+Number(v.slice(3));
const dateDistance=(a,b)=>(Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000;
function freshAt(verified,now,maxAge){const t=utc(verified);return t!==null&&t<=now&&now-t<=maxAge;}
function usd(v){
  if(typeof v!=='string'||!/^\d{1,7}(?:\.\d{1,2})?$/.test(v.trim()))return null;
  const [a,b='']=v.trim().split('.');return Number(a)*100+Number(b.padEnd(2,'0'));
}
const exactKey=r=>[label(r?.product),label(r?.duration),label(r?.option)];
const key=k=>JSON.stringify(k);
const folded=k=>JSON.stringify(k.map(v=>v.toLowerCase()));
const moneyCap=9999999999;
const safeMoney=n=>cents(n)&&n<=moneyCap;
const compareText=(a,b)=>a<b?-1:a>b?1:0;
function add(a,b){const n=a+b;if(!safeMoney(n))throw new RangeError('Amount outside review limits');return n;}
function multiply(a,b){const n=a*b;if(!safeMoney(n))throw new RangeError('Amount outside review limits');return n;}
function bps(base,rate){const n=Number((BigInt(base)*BigInt(rate)+5000n)/10000n);if(!safeMoney(n))throw new RangeError('Tax outside review limits');return n;}

function sourceReview(source,now) {
  const rows=source?.rows,manifest=source?.manifest;
  if(!Array.isArray(rows)||rows.length<1||rows.length>10000||
      !fields(manifest,['complete','expectedRows','snapshotDate','capturedAt'])||manifest.complete!==true||
      manifest.expectedRows!==rows.length||!dateValid(manifest.snapshotDate)||
      !freshAt(manifest.capturedAt,now,RATE_MAX_AGE)||local(utc(manifest.capturedAt)).date!==manifest.snapshotDate)
    return blocked('current-complete-rate-export-required');
  const entries=[],ids=new Set(),keys=new Set();
  for(const row of rows){
    const p=row?.payload;
    if(row?.provider!=='peek'||row.entity_kind!=='rate'||row.state!=='staged'||label(row.external_id)!==row.external_id||
      p?.snapshot_date!==manifest.snapshotDate||p.source_file!=='live-price-matrix.csv'||p.record_subtype!=null||!obj(p.raw))
      return blocked('mixed-or-unverified-rate-source');
    const labels=exactKey(p.raw),unitPrice=usd(p.raw.price_usd),deposit=usd(p.raw.deposit_usd_as_displayed);
    if(p.raw.deposit_usd_as_displayed!=null&&(typeof p.raw.deposit_usd_as_displayed!=='string'||p.raw.deposit_usd_as_displayed.length>240))
      return blocked('invalid-source-deposit-display');
    if(labels.some(x=>x===null)||unitPrice===null)return blocked('invalid-source-option-key-or-price');
    if(ids.has(row.external_id)||keys.has(folded(labels)))return blocked('ambiguous-source-option');
    ids.add(row.external_id);keys.add(folded(labels));
    // Retain unknown display values in the source fingerprint. They are never zero.
    entries.push({sourceId:row.external_id,labels,priceCents:unitPrice,depositCents:deposit,
      depositDisplay:typeof p.raw.deposit_usd_as_displayed==='string'?p.raw.deposit_usd_as_displayed.trim():null});
  }
  entries.sort((a,b)=>compareText(key(a.labels),key(b.labels)));
  const sourceHash=hash({provider:'peek',manifest,entries});
  return {decision:'source-review',sourceHash,manifest,entries,unknownDeposits:entries.filter(r=>r.depositCents===null).length};
}
// Owner review fingerprint only, not an approval or public price. Do not log source rows.
export function inspectExactRateSource(source,nowIso) {
  const now=utc(nowIso);if(now===null)return blocked('fresh-review-clock-required');
  const r=sourceReview(source,now);
  if(r.decision!=='source-review')return r;
  return Object.freeze({decision:r.decision,sourceHash:r.sourceHash,rowCount:r.entries.length,unknownDeposits:r.unknownDeposits,
    reviewOnly:true,bookingAllowed:false,paymentAllowed:false,providerCalls:0,automaticWrites:false});
}

const planKeys=['version','revision','sourceHash','currency','effectiveFrom','effectiveUntil','terms','rules','approval'];
const bodyKeys=planKeys.filter(k=>k!=='approval');
export function fingerprintExactRatePlan(plan){
  if(!fields(plan,bodyKeys)&&!fields(plan,planKeys))throw new TypeError('Invalid plan envelope');
  return hash(Object.fromEntries(bodyKeys.map(k=>[k,plan[k]])));
}
function validTimes(v){return Array.isArray(v)&&v.length>0&&v.length<=50&&unique(v)&&v.every(x=>typeof x==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x));}
function validDuration(v){
  return fields(v,['unit','count','startTimes','endTimes'])&&['night','minute'].includes(v.unit)&&
    positive(v.count,v.unit==='night'?366:1440)&&validTimes(v.startTimes)&&validTimes(v.endTimes);
}
function validTax(t){return fields(t,['id','rateBps','rounding'])&&ident(t.id)&&Number.isInteger(t.rateBps)&&t.rateBps>=0&&t.rateBps<=10000&&t.rounding==='half-up-per-line';}
const ruleKeys=['id','product','duration','option','role','contract','durationSpec','chargeBasis','depositBasis','depositMode','taxIds',
  'minimumQuantity','maximumQuantity','requirements','allowedAddons','requiredAddons','quantityMode'];
function validRule(r,taxIds){
  if(!fields(r,ruleKeys)||!ident(r.id)||exactKey(r).some(v=>v===null)||!['primary','addon'].includes(r.role)||
      !['reviewed-exclusive','unverified-package','unverified-shared-capacity','unverified-insurance','unverified-special-occupancy'].includes(r.contract)||
      !['per-quantity','whole-option'].includes(r.chargeBasis)||!['per-quantity','whole-option'].includes(r.depositBasis)||!['none','booking-payment','security-only'].includes(r.depositMode)||
      !unique(r.taxIds)||!r.taxIds.every(x=>taxIds.has(x))||!positive(r.minimumQuantity)||!positive(r.maximumQuantity)||r.minimumQuantity>r.maximumQuantity||
      !Array.isArray(r.requirements)||r.requirements.length>8||!unique(r.allowedAddons)||!unique(r.requiredAddons)||
      !r.allowedAddons.every(ident)||!r.requiredAddons.every(x=>r.allowedAddons.includes(x)))return false;
  if(r.contract!=='reviewed-exclusive')return r.requirements.length===0&&r.allowedAddons.length===0&&r.requiredAddons.length===0&&r.durationSpec===null&&r.quantityMode===null;
  if(!validDuration(r.durationSpec))return false;
  if(r.role==='addon')return r.requirements.length===0&&r.allowedAddons.length===0&&r.requiredAddons.length===0&&
    ['once','per-parent-unit','explicit-reviewed-count'].includes(r.quantityMode);
  return r.quantityMode==='primary-units'&&r.requirements.length>0&&
    r.requirements.filter(q=>q.countGuests===true).length===1&&
    unique(r.requirements.map(q=>q.group))&&r.requirements.every(q=>fields(q,['group','kind','perQuantity','countGuests','minGuests','maxGuests'])&&
      ident(q.group)&&kinds.has(q.kind)&&positive(q.perQuantity,8)&&
      (q.countGuests===true?positive(q.minGuests,100)&&positive(q.maxGuests,100)&&q.minGuests<=q.maxGuests:q.countGuests===false&&q.minGuests===0&&q.maxGuests===0));
}
function validatePlan(p,source,now){
  if(!fields(p,planKeys)||!ident(p.version)||!positive(p.revision,1000000)||p.currency!=='USD'||p.sourceHash!==source.sourceHash||
      !dateValid(p.effectiveFrom)||!dateValid(p.effectiveUntil)||p.effectiveFrom>=p.effectiveUntil||
      !fields(p.approval,['reference','approvedAt','planHash'])||!ref(p.approval.reference)||utc(p.approval.approvedAt)===null||
      utc(p.approval.approvedAt)>now||!hex(p.approval.planHash)||p.approval.planHash!==fingerprintExactRatePlan(p))
    return blocked('unapproved-or-drifted-rate-version');
  const t=p.terms;
  if(!fields(t,['reference','feePolicy','feePolicyReference','taxPolicyReference','taxes','depositPolicy','refundPolicy','paymentPolicy','securityPolicy','capacityPolicy','durationPolicy'])||
      ![t.reference,t.feePolicyReference,t.taxPolicyReference,t.depositPolicy,t.refundPolicy,t.paymentPolicy,t.securityPolicy,t.capacityPolicy,t.durationPolicy].every(ref)||
      !['no-additional-fees','all-fees-are-explicit-options'].includes(t.feePolicy)||!Array.isArray(t.taxes)||t.taxes.length>20||
      !t.taxes.every(validTax)||!unique(t.taxes.map(x=>x.id)))
    return blocked('unapproved-tax-deposit-fee-refund-payment-or-capacity-terms');
  const taxes=new Map(t.taxes.map(x=>[x.id,x]));
  if(!Array.isArray(p.rules)||p.rules.length<1||p.rules.length>source.entries.length||
     !p.rules.every(r=>validRule(r,new Set(taxes.keys())))||!unique(p.rules.map(r=>r.id))||
     !unique(p.rules.map(r=>folded(exactKey(r)))))return blocked('ambiguous-or-invalid-approved-option-rules');
  const rates=new Map(source.entries.map(r=>[key(r.labels),r])), rules=new Map(p.rules.map(r=>[r.id,r]));
  for(const r of p.rules){
    if(!rates.has(key(exactKey(r))))return blocked('approved-option-not-exactly-in-source');
    if(r.allowedAddons.some(id=>rules.get(id)?.role!=='addon')||
      (t.feePolicy==='no-additional-fees'&&(r.role==='addon'||r.allowedAddons.length)))return blocked('unapproved-addon-contract');
  }
  return {decision:'plan-review',taxes,rates,rules};
}
function deriveMoney(rule,entry,qty,taxes){
  if(entry.depositCents===null)return blocked('unknown-selected-source-deposit');
  const multiplier=rule.chargeBasis==='whole-option'?1:qty;
  const depositMultiplier=rule.depositBasis==='whole-option'?1:qty;
  if(rule.chargeBasis==='whole-option'&&qty!==1)return blocked('whole-option-price-requires-one-unit');
  if((entry.depositCents===0&&rule.depositMode!=='none')||(entry.depositCents>0&&rule.depositMode==='none'))
    return blocked('deposit-purpose-not-resolved');
  const priceCents=multiply(entry.priceCents,multiplier),displayedDepositCents=multiply(entry.depositCents,depositMultiplier);
  const taxLines=[...rule.taxIds].sort().map(t=>({taxId:t,rateBps:taxes.get(t).rateBps,taxCents:bps(priceCents,taxes.get(t).rateBps)}));
  const totalTax=taxLines.reduce((sum,t)=>add(sum,t.taxCents),0),total=add(priceCents,totalTax);
  const bookingDepositCents=rule.depositMode==='booking-payment'?displayedDepositCents:0;
  if(bookingDepositCents>total)return blocked('booking-deposit-exceeds-option-total');
  return {decision:'money-review',priceCents,taxLines,taxCents:totalTax,totalCents:total,
    displayedDepositCents,bookingDepositCents,securityDepositCents:rule.depositMode==='security-only'?displayedDepositCents:0};
}
// Parse only unambiguous duration labels as a consistency check; never use
// the text alone to establish owner-approved terms, price or capacity.
function literalDuration(v){
  let m=label(v)?.match(/^(\d+) Nights?$/i);if(m)return {unit:'night',count:Number(m[1])};
  m=label(v)?.match(/^(\d+) Hours?(?: - .+)?$/i)||label(v)?.match(/^[A-Za-z]+ Day \((\d+) Hours?\)$/i);
  return m?{unit:'minute',count:Number(m[1])*60}:null;
}
function sourceContractCompatible(r){
  const [product,duration,option]=exactKey(r);
  // These source families require separate package, age/guest, guide, vendor
  // or coverage semantics. Do not let a generic owner rate rule guess them.
  if(/combo|package|bundle|tour/i.test(product)||/insurance|child seat|5th seat|5 seater|extra guest|age\s*\d|guided tour/i.test(option))return false;
  const d=literalDuration(duration);
  return d!==null&&d.unit===r.durationSpec.unit&&d.count===r.durationSpec.count;
}
function checkInterval(start,end,spec,plan,now){
  const s=utc(start),e=utc(end);
  if(s===null||e===null||s<now||s>=e)return false;
  const a=local(s),b=local(e);
  if(a.second!=='00'||b.second!=='00'||s%60000!==0||e%60000!==0||!spec.startTimes.includes(a.time)||!spec.endTimes.includes(b.time)||
    a.date<plan.effectiveFrom||a.date>=plan.effectiveUntil)return false;
  if(spec.unit==='night')return dateDistance(a.date,b.date)===spec.count&&b.date<=plan.effectiveUntil;
  // Exact elapsed and local wall-clock duration must agree. Time transitions
  // require a separately reviewed adapter rather than DST guessing.
  return (e-s)/60000===spec.count&&a.date===b.date&&b.date<plan.effectiveUntil&&
    localMinutes(b.time)-localMinutes(a.time)===spec.count;
}
function inventoryReview(inv,now) {
  if(!fields(inv,['complete','reconciled','verifiedAt','resources','occupied'])||inv.complete!==true||inv.reconciled!==true||
    !freshAt(inv.verifiedAt,now,INVENTORY_MAX_AGE)||!Array.isArray(inv.resources)||inv.resources.length<1||inv.resources.length>10000||
    !Array.isArray(inv.occupied)||inv.occupied.length>50000)return blocked('complete-current-reconciled-inventory-required');
  const byId=new Map();
  for(const r of inv.resources){
    if(!fields(r,['id','kind','group','capacity','turnaroundMinutes','active','identityVerified','exclusive'])||
      !ident(r.id)||byId.has(r.id)||!kinds.has(r.kind)||!ident(r.group)||!positive(r.capacity,100)||
      !Number.isSafeInteger(r.turnaroundMinutes)||r.turnaroundMinutes<0||r.turnaroundMinutes>1440||
      typeof r.active!=='boolean'||r.identityVerified!==true||r.exclusive!==true)
      return blocked('ambiguous-resource-identity-capacity-or-sharing');
    byId.set(r.id,r);
  }
  const occupiedBy=new Map();
  for(const p of inv.occupied){
    if(!fields(p,['resourceId','startsAt','blockedUntil'])||!byId.has(p.resourceId)||utc(p.startsAt)===null||
      utc(p.blockedUntil)===null||utc(p.startsAt)>=utc(p.blockedUntil))return blocked('unverified-existing-allocation');
    const entries=occupiedBy.get(p.resourceId)||[];entries.push({start:utc(p.startsAt),end:utc(p.blockedUntil)});occupiedBy.set(p.resourceId,entries);
  }
  for(const entries of occupiedBy.values()){
    entries.sort((a,b)=>a.start-b.start);let end=-Infinity;
    for(const p of entries){if(p.start<end)return blocked('conflicting-existing-resource-intervals');end=p.end;}
  }
  return {decision:'inventory-review',byId,occupiedBy};
}
const selectionKeys=['lineId','ruleId','product','duration','option','quantity','parentLineId','startsAt','endsAt','participants','allocations'];
function allocationsFor(sel,rule,inventory,used) {
  if(!positive(sel.participants,10000)||!Array.isArray(sel.allocations)||sel.allocations.length>800||
      sel.allocations.some(a=>!fields(a,['resourceId','requirementIndex','guests'])||!ident(a.resourceId)||
      !Number.isInteger(a.requirementIndex)||a.requirementIndex<0||a.requirementIndex>=rule.requirements.length||
      !Number.isInteger(a.guests)||a.guests<0))return blocked('explicit-exclusive-allocations-required');
  const output=[];
  for(let i=0;i<rule.requirements.length;i++){
    const q=rule.requirements[i],items=sel.allocations.filter(a=>a.requirementIndex===i);
    if(items.length!==sel.quantity*q.perQuantity)return blocked('allocation-count-mismatch');
    if(q.countGuests&&items.reduce((sum,a)=>sum+a.guests,0)!==sel.participants)return blocked('participant-count-mismatch');
    for(const a of items){
      const r=inventory.byId.get(a.resourceId);
      if(!r||!r.active||r.group!==q.group||r.kind!==q.kind||
        (q.countGuests?(a.guests<q.minGuests||a.guests>r.capacity||a.guests>q.maxGuests):a.guests!==0))
        return blocked('allocation-group-kind-or-guest-capacity-mismatch');
      const start=utc(sel.startsAt),end=utc(sel.endsAt)+r.turnaroundMinutes*60000;
      const own=used.get(r.id)||[];
      if([...(inventory.occupiedBy.get(r.id)||[]),...own].some(p=>start<p.end&&p.start<end))return blocked('known-resource-overlap');
      own.push({start,end});used.set(r.id,own);
      output.push({resourceId:r.id,requirementIndex:i,guests:a.guests,
        startAt:sel.startsAt,endAt:sel.endsAt,blockedUntil:new Date(end).toISOString(),group:r.group,capacity:r.capacity,turnaroundMinutes:r.turnaroundMinutes});
    }
  }
  return {decision:'allocation-review',allocations:output.sort((a,b)=>a.requirementIndex-b.requirementIndex||compareText(a.resourceId,b.resourceId))};
}

export function prepareExactOptionQuoteReview(input){
 try{
  if(input?.context?.mode!=='isolated-review'||input.context.nativeOwnershipVerified!==true||input.context.importMatches!==0)
    return blocked('isolated-native-review-context-required');
  const now=utc(input.now);if(now===null)return blocked('fresh-review-clock-required');
  const source=sourceReview(input.source,now);if(source.decision!=='source-review')return source;
  const approved=validatePlan(input.plan,source,now);if(approved.decision!=='plan-review')return approved;
  const inventory=inventoryReview(input.inventory,now);if(inventory.decision!=='inventory-review')return inventory;
  const sels=input.selections;
  if(!Array.isArray(sels)||sels.length<1||sels.length>100||!sels.every(s=>fields(s,selectionKeys)&&ident(s.lineId)&&ident(s.ruleId))||
     !unique(sels.map(s=>s.lineId)))return blocked('invalid-selection-identities');
  const selectionMap=new Map(sels.map(s=>[s.lineId,s])),prepared=[],used=new Map(),selectedRules=new Map();
  if(sels.reduce((n,s)=>n+(Array.isArray(s.allocations)?s.allocations.length:0),0)>1000)return blocked('too-many-concurrent-review-allocations');
  for(const s of sels){
    const r=approved.rules.get(s.ruleId);
    if(!r||!same(exactKey(s),exactKey(r))||!positive(s.quantity)||s.quantity<r.minimumQuantity||s.quantity>r.maximumQuantity)
      return blocked('exact-option-duration-or-quantity-not-approved');
    if(r.contract!=='reviewed-exclusive'||!sourceContractCompatible(r))return blocked('mixed-package-shared-capacity-insurance-or-special-occupancy-needs-review');
    if(!checkInterval(s.startsAt,s.endsAt,r.durationSpec,input.plan,now))return blocked('duration-label-window-or-time-contract-mismatch');
    const entry=approved.rates.get(key(exactKey(r))),money=deriveMoney(r,entry,s.quantity,approved.taxes);
    if(money.decision!=='money-review')return money;
    selectedRules.set(s.lineId,r);
    prepared.push({lineId:s.lineId,ruleId:s.ruleId,selected:exactKey(s),sourceId:entry.sourceId,
      startsAt:s.startsAt,endsAt:s.endsAt,quantity:s.quantity,participants:s.participants,parentLineId:s.parentLineId,
      sourcePriceCents:entry.priceCents,sourceDepositCents:entry.depositCents,chargeBasis:r.chargeBasis,depositBasis:r.depositBasis,
      depositMode:r.depositMode,role:r.role,durationSpec:JSON.parse(canonical(r.durationSpec)),requirements:JSON.parse(canonical(r.requirements)),
      priceCents:money.priceCents,taxLines:money.taxLines,taxCents:money.taxCents,totalCents:money.totalCents,
      displayedDepositCents:money.displayedDepositCents,bookingDepositCents:money.bookingDepositCents,securityDepositCents:money.securityDepositCents,allocations:[]});
  }
  for(const s of sels){
    const r=selectedRules.get(s.lineId),out=prepared.find(p=>p.lineId===s.lineId);
    if(r.role==='primary'){
      if(s.parentLineId!==null)return blocked('primary-line-cannot-have-parent');
      const a=allocationsFor(s,r,inventory,used);if(a.decision!=='allocation-review')return a;
      out.allocations=a.allocations;
      const child=sels.filter(x=>x.parentLineId===s.lineId);
      if(!unique(child.map(x=>x.ruleId))||r.requiredAddons.some(id=>!child.some(x=>x.ruleId===id)))
        return blocked('duplicate-or-missing-required-option');
    }else{
      const parent=selectionMap.get(s.parentLineId),pr=parent&&selectedRules.get(parent.lineId);
      if(!parent||pr?.role!=='primary'||!pr.allowedAddons.includes(s.ruleId)||
        key(exactKey(s).slice(0,2))!==key(exactKey(parent).slice(0,2))||
        utc(parent.startsAt)!==utc(s.startsAt)||utc(parent.endsAt)!==utc(s.endsAt)||
        s.participants!==0||!Array.isArray(s.allocations)||s.allocations.length!==0||
        (r.quantityMode==='once'&&s.quantity!==1)||(r.quantityMode==='per-parent-unit'&&s.quantity!==parent.quantity))
        return blocked('addon-parent-duration-quantity-or-allocation-mismatch');
    }
  }
  const totals=prepared.reduce((acc,l)=>Object.fromEntries(Object.keys(acc).map(k=>[k,add(acc[k],l[k])])),{
    priceCents:0,taxCents:0,totalCents:0,bookingDepositCents:0,securityDepositCents:0
  });
  const snapshot={version:input.plan.version,revision:input.plan.revision,sourceHash:source.sourceHash,
    sourceSnapshotDate:source.manifest.snapshotDate,sourceCapturedAt:source.manifest.capturedAt,
    planHash:input.plan.approval.planHash,approvalReference:input.plan.approval.reference,approvedAt:input.plan.approval.approvedAt,
    currency:'USD',effectiveFrom:input.plan.effectiveFrom,effectiveUntil:input.plan.effectiveUntil,
    reviewedTerms:JSON.parse(canonical(input.plan.terms)),lines:prepared.sort((a,b)=>compareText(a.lineId,b.lineId)),
    totals:{...totals,balanceAfterBookingDepositCents:totals.totalCents-totals.bookingDepositCents}};
  const quoteHash=hash(snapshot);
  return deepFreeze({decision:'exact-option-pricing-review',reviewOnly:true,bookingAllowed:false,paymentAllowed:false,
    providerCalls:0,automaticWrites:false,quoteHash,snapshot});
 }catch{return blocked('invalid-or-out-of-range-review-evidence');}
}
export function verifyExactOptionQuoteReview(previous,input) {
  try{
    if(previous?.decision!=='exact-option-pricing-review'||previous.reviewOnly!==true||previous.bookingAllowed!==false||previous.paymentAllowed!==false||
        previous.providerCalls!==0||previous.automaticWrites!==false||!hex(previous.quoteHash)||hash(previous.snapshot)!==previous.quoteHash)
      return blocked('immutable-quote-snapshot-invalid');
    const next=prepareExactOptionQuoteReview(input);
    if(next.decision!=='exact-option-pricing-review')return next;
    if(previous.quoteHash!==next.quoteHash)return blocked('quote-snapshot-drift-requires-review');
    return deepFreeze({decision:'immutable-quote-review-matches',quoteHash:next.quoteHash,reviewOnly:true,bookingAllowed:false,
      paymentAllowed:false,providerCalls:0,automaticWrites:false});
  }catch{return blocked('immutable-quote-snapshot-invalid');}
}
