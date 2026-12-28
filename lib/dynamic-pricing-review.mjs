/**
 * Offline review overlay only. The existing exact option/duration validator is
 * always authoritative. No network, database, provider, operational quote,
 * payment, or availability transition occurs.
 */
import {createHash} from 'node:crypto';
import {prepareExactOptionQuoteReview} from './exact-option-quote-review.mjs';

const TZ='America/Chicago', MONEY_CAP=9999999999, MAX_RULES=2000;
const order=['override','holiday','occupancy','weekday','seasonal'];
const precedence='override>holiday>occupancy>weekday>seasonal>base';
const metric='whole-option-blocked-exclusive-unit-ratio';
const termsPolicy='preserve-reviewed-tax-deposit-refund-payment-terms';
const ident=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const ref=v=>typeof v==='string'&&v.trim()===v&&v.length>=1&&v.length<=240;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const money=v=>int(v,0,MONEY_CAP);
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const fields=(v,keys)=>obj(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const blocked=reason=>Object.freeze({decision:'blocked',reason,reviewOnly:true,bookingAllowed:false,paymentAllowed:false,providerCalls:0,automaticWrites:false});
function canonical(v){
  if(v===null||typeof v==='string'||typeof v==='boolean'||Number.isSafeInteger(v))return JSON.stringify(v);
  if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
  if(obj(v))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
  throw new TypeError('Unsupported review data');
}
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
const clone=v=>JSON.parse(canonical(v));
function freeze(v){if(v&&typeof v==='object'){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
function date(v){
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
  const d=new Date(v+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;
}
function utc(v){
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{3})?Z$/.test(v)||!date(v.slice(0,10)))return null;
  const ms=Date.parse(v);return Number.isFinite(ms)?ms:null;
}
function localDate(v){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(v)).map(p=>[p.type,p.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
}
const dayOfWeek=v=>new Date(v+'T00:00:00Z').getUTCDay();
function add(a,b){const n=a+b;if(!money(n))throw new RangeError('Review amount out of range');return n;}
function multiply(a,b){const n=a*b;if(!money(n))throw new RangeError('Review amount out of range');return n;}
function halfUp(amount,rate){
  const n=Number((BigInt(amount)*BigInt(rate)+5000n)/10000n);
  if(!money(n))throw new RangeError('Review amount out of range');
  return n;
}

const planKeys=['version','revision','basePlanHash','sourceHash','currency','effectiveFrom','effectiveUntil','precedence','termsPolicy','scope','rules','approval'];
const bodyKeys=planKeys.filter(k=>k!=='approval');
export function fingerprintDynamicRatePlan(plan){
  if(!fields(plan,bodyKeys)&&!fields(plan,planKeys))throw new TypeError('Invalid dynamic plan envelope');
  return hash(Object.fromEntries(bodyKeys.map(k=>[k,plan[k]])));
}
// Inventory provenance is separately verified. Sort these read-only records
// before hashing so retrieval order does not affect review identity.
export function fingerprintDynamicInventory(inventory){
  if(!fields(inventory,['complete','reconciled','verifiedAt','resources','occupied'])||
    inventory.complete!==true||inventory.reconciled!==true||
    utc(inventory.verifiedAt)===null||!Array.isArray(inventory.resources)||!Array.isArray(inventory.occupied))
    throw new TypeError('Complete inventory required');
  return hash({complete:true,reconciled:true,verifiedAt:inventory.verifiedAt,
    resources:inventory.resources.map(x=>[canonical(x),x]).sort((a,b)=>cmp(a[0],b[0])).map(x=>x[1]),
    occupied:inventory.occupied.map(x=>[canonical(x),x]).sort((a,b)=>cmp(a[0],b[0])).map(x=>x[1])});
}
const scopeFields=['ruleId','dateBasis','minimumUnitCents','maximumUnitCents','boundsPolicy'];
const ruleFields=['id','ruleId','kind','priority','from','until','weekdays','occupancy','adjustment','reference'];
function validScope(s,baseRules){
  const base=baseRules.get(s?.ruleId);
  return fields(s,scopeFields)&&ident(s.ruleId)&&base?.role==='primary'&&base.contract==='reviewed-exclusive'&&
    ['option-start-local-date','uniform-service-dates'].includes(s.dateBasis)&&
    money(s.minimumUnitCents)&&money(s.maximumUnitCents)&&s.minimumUnitCents<=s.maximumUnitCents&&
    ['reject','clamp-adjustments'].includes(s.boundsPolicy);
}
function validRule(r,plan,scope,baseRules){
  if(!fields(r,ruleFields)||!ident(r.id)||!scope.has(r.ruleId)||!order.includes(r.kind)||!int(r.priority,0,100000)||
    !date(r.from)||!date(r.until)||r.from>=r.until||r.from<plan.effectiveFrom||r.until>plan.effectiveUntil||
    !ref(r.reference)||!fields(r.adjustment,['type','value']))return false;
  const a=r.adjustment;
  if(a.type==='fixed-unit-cents'){if(!money(a.value))return false;}
  else if(a.type==='basis-point-delta'){if(!int(a.value,-10000,100000)||r.kind==='override')return false;}
  else return false;
  if(r.kind==='weekday'){
    if(!Array.isArray(r.weekdays)||!r.weekdays.length||r.weekdays.length>7||!unique(r.weekdays)||!r.weekdays.every(v=>int(v,0,6)))return false;
  }else if(r.weekdays!==null)return false;
  if(r.kind==='occupancy'){
    const o=r.occupancy,requirements=baseRules.get(r.ruleId)?.requirements;
    if(!fields(o,['metric','group','kind','minimumBps','maximumExclusiveBps','minimumUnits'])||
      o.metric!==metric||!ident(o.group)||!int(o.minimumBps,0,10000)||!int(o.maximumExclusiveBps,1,10001)||
      o.maximumExclusiveBps<=o.minimumBps||!int(o.minimumUnits,1,10000)||
      !requirements?.some(q=>q.countGuests===true&&q.group===o.group&&q.kind===o.kind))return false;
  }else if(r.occupancy!==null)return false;
  return true;
}
function validatePlan(p,baseInput,base,now){
  if(!fields(p,planKeys)||!ident(p.version)||!int(p.revision,1,1000000)||p.currency!=='USD'||
      p.basePlanHash!==base.snapshot.planHash||p.sourceHash!==base.snapshot.sourceHash||
      !date(p.effectiveFrom)||!date(p.effectiveUntil)||p.effectiveFrom>=p.effectiveUntil||
      p.effectiveFrom<base.snapshot.effectiveFrom||p.effectiveUntil>base.snapshot.effectiveUntil||
      p.precedence!==precedence||p.termsPolicy!==termsPolicy||
      !fields(p.approval,['reference','approvedAt','planHash'])||!ref(p.approval.reference)||
      utc(p.approval.approvedAt)===null||utc(p.approval.approvedAt)>now||
      utc(p.approval.approvedAt)<utc(base.snapshot.approvedAt)||!hex(p.approval.planHash)||
      p.approval.planHash!==fingerprintDynamicRatePlan(p))return blocked('unapproved-or-drifted-dynamic-plan');
  const baseRules=new Map(baseInput.plan.rules.map(r=>[r.id,r]));
  if(!Array.isArray(p.scope)||!p.scope.length||p.scope.length>baseRules.size||
      !p.scope.every(s=>validScope(s,baseRules))||!unique(p.scope.map(s=>s.ruleId)))
    return blocked('invalid-scope-or-price-bounds');
  const scopes=new Map(p.scope.map(s=>[s.ruleId,s]));
  if(!Array.isArray(p.rules)||p.rules.length>MAX_RULES||!unique(p.rules.map(r=>r?.id))||
      !p.rules.every(r=>validRule(r,p,scopes,baseRules)))return blocked('invalid-dynamic-rule');
  return {decision:'dynamic-plan-review',scopes};
}
function datesFor(line){
  const a=localDate(line.startsAt),b=localDate(line.endsAt);
  if(line.durationSpec.unit==='minute')return [a];
  const dates=[];
  for(let ms=Date.parse(a+'T00:00:00Z'),last=Date.parse(b+'T00:00:00Z');ms<last;ms+=86400000){
    dates.push(new Date(ms).toISOString().slice(0,10));
    if(dates.length>366)throw new RangeError('Invalid option window');
  }
  if(dates.length!==line.durationSpec.count)throw new RangeError('Invalid option window');
  return dates;
}
function occupancyProof(evidence,inventory,now){
  if(!fields(evidence,['metric','reference','provenance','complete','sourceVerified','verifiedAt','inventoryHash'])||
      evidence.metric!==metric||!ref(evidence.reference)||evidence.provenance!=='reconciled-native-and-external-inventory'||
      evidence.complete!==true||evidence.sourceVerified!==true||evidence.verifiedAt!==inventory.verifiedAt||
      utc(evidence.verifiedAt)===null||utc(evidence.verifiedAt)>now||now-utc(evidence.verifiedAt)>15*60*1000||
      !hex(evidence.inventoryHash)||evidence.inventoryHash!==fingerprintDynamicInventory(inventory))return null;
  return clone(evidence);
}
const groupKey=(group,kind)=>JSON.stringify([group,kind]);
function utilizationIndex(inventory){
  const groups=new Map(),occupiedBy=new Map();
  for(const r of inventory.resources){
    if(!r.active||!r.identityVerified||!r.exclusive)continue;
    const k=groupKey(r.group,r.kind);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);
  }
  for(const p of inventory.occupied){
    if(!occupiedBy.has(p.resourceId))occupiedBy.set(p.resourceId,[]);
    occupiedBy.get(p.resourceId).push({start:utc(p.startsAt),end:utc(p.blockedUntil)});
  }
  return {groups,occupiedBy,cache:new Map()};
}
function utilization(line,o,index){
  // Count exclusive active units, not people, revenue, or unverified sales.
  // A unit counts once if any existing reconciled blocked interval overlaps the
  // full selected option + that unit's turnaround. Proposed allocations do
  // NOT count if they aren't already in the source snapshot.
  const k=groupKey(o.group,o.kind),units=index.groups.get(k)||[];
  if(units.length<o.minimumUnits)return null;
  const cacheKey=JSON.stringify([k,line.startsAt,line.endsAt]);
  let n=index.cache.get(cacheKey);
  if(n===undefined){
    const start=utc(line.startsAt),end=utc(line.endsAt);
    n=units.reduce((sum,r)=>sum+((index.occupiedBy.get(r.id)||[]).some(p=>start<p.end&&p.start<end+r.turnaroundMinutes*60000)?1:0),0);
    index.cache.set(cacheKey,n);
  }
  // Compare exact rational counts with tier boundaries; floor is display only.
  const scaled=BigInt(n)*10000n,denominator=BigInt(units.length);
  const matched=scaled>=BigInt(o.minimumBps)*denominator&&scaled<BigInt(o.maximumExclusiveBps)*denominator;
  return {matched,metric,group:o.group,kind:o.kind,activeExclusiveUnits:units.length,
    blockedExclusiveUnits:n,utilizationBpsFloor:Number(scaled/denominator),
    minimumBps:o.minimumBps,maximumExclusiveBps:o.maximumExclusiveBps,minimumUnits:o.minimumUnits};
}
function chooseRule(line,day,rules,index,proof){
  const candidates=[],checkedTiers=[];
  for(const r of rules){
    if(day<r.from||day>=r.until||r.kind==='weekday'&&!r.weekdays.includes(dayOfWeek(day)))continue;
    if(r.kind==='occupancy'){
      if(!proof)return blocked('verified-current-utilization-provenance-required');
      const stats=utilization(line,r.occupancy,index);
      if(!stats)return blocked('verified-occupancy-capacity-below-approved-minimum');
      checkedTiers.push({ruleId:r.id,...stats});
      if(!stats.matched)continue;
    }
    candidates.push(r);
  }
  checkedTiers.sort((a,b)=>cmp(a.ruleId,b.ruleId));
  candidates.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)||b.priority-a.priority||cmp(a.id,b.id));
  const selected=candidates[0]||null;
  if(selected&&candidates[1]?.kind===selected.kind&&candidates[1].priority===selected.priority)return blocked('ambiguous-dynamic-rule-priority');
  return {decision:'rule-selected',rule:selected,checkedTiers};
}
function applyPrice(line,s,rule){
  // The source is the approved WHOLE duration option unit price, not a daily
  // rate. For per-quantity options apply the modified unit exactly once per unit.
  const baseUnit=line.sourcePriceCents;
  if(baseUnit<s.minimumUnitCents||baseUnit>s.maximumUnitCents)return blocked('base-option-outside-approved-price-bounds');
  let raw=baseUnit;
  if(rule)raw=rule.adjustment.type==='fixed-unit-cents'?rule.adjustment.value:
    halfUp(baseUnit,10000+rule.adjustment.value);
  let applied=raw;
  if(raw<s.minimumUnitCents||raw>s.maximumUnitCents){
    if(s.boundsPolicy!=='clamp-adjustments')return blocked('dynamic-amount-outside-approved-price-bounds');
    applied=Math.min(s.maximumUnitCents,Math.max(s.minimumUnitCents,raw));
  }
  const price=multiply(applied,line.chargeBasis==='per-quantity'?line.quantity:1);
  const taxLines=line.taxLines.map(x=>({taxId:x.taxId,rateBps:x.rateBps,taxCents:halfUp(price,x.rateBps)}));
  const taxCents=taxLines.reduce((n,x)=>add(n,x.taxCents),0),total=add(price,taxCents);
  if(line.bookingDepositCents>total)return blocked('dynamic-price-below-reviewed-booking-deposit');
  return {decision:'price-review',rawUnitCents:raw,adjustedUnitCents:applied,clamped:raw!==applied,priceCents:price,taxLines,taxCents,totalCents:total};
}
function unchanged(line,reason){
  return {lineId:line.lineId,ruleId:line.ruleId,sourceId:line.sourceId,reason,
    selectedRule:null,baseUnitCents:line.sourcePriceCents,rawUnitCents:line.sourcePriceCents,adjustedUnitCents:line.sourcePriceCents,
    clamped:false,priceCents:line.priceCents,taxLines:clone(line.taxLines),taxCents:line.taxCents,totalCents:line.totalCents,
    displayedDepositCents:line.displayedDepositCents,bookingDepositCents:line.bookingDepositCents,securityDepositCents:line.securityDepositCents,
    reviewedServiceDates:[],reviewedDateBasis:null,utilizationChecks:[],priceBounds:null};
}

export function prepareDynamicOptionQuoteReview(input){
 try{
  // A future trusted adapter must prove these claims. This layer cannot
  // reprice an existing reservation, payment, hold, or accepted quote.
  if(!fields(input?.intent,['kind','existingBookingId','acceptedQuote','paymentExists'])||
      input.intent.kind!=='new-uncommitted-native-review'||input.intent.existingBookingId!==null||
      input.intent.acceptedQuote!==false||input.intent.paymentExists!==false)
    return blocked('existing-reservation-or-payment-price-protected');
  const base=prepareExactOptionQuoteReview(input.base);
  if(base.decision!=='exact-option-pricing-review')return base;
  const now=utc(input.base.now),p=input.dynamicPlan;
  const approved=validatePlan(p,input.base,base,now);if(approved.decision!=='dynamic-plan-review')return approved;
  const inv=input.base.inventory;
  const proof=occupancyProof(input.utilizationEvidence,inv,now);
  const lines=[],index=utilizationIndex(inv);let usedProof=false,work=0;
  for(const line of base.snapshot.lines){
    const s=approved.scopes.get(line.ruleId);
    if(line.role!=='primary'||!s){lines.push(unchanged(line,line.role==='addon'?'explicit-addon-unchanged':'outside-dynamic-scope'));continue;}
    const serviceDates=datesFor(line);
    if(!serviceDates.length||serviceDates.some(d=>d<p.effectiveFrom||d>=p.effectiveUntil))return blocked('dynamic-effective-window-mismatch');
    const toReview=s.dateBasis==='option-start-local-date'?[serviceDates[0]]:serviceDates;
    const rules=p.rules.filter(r=>r.ruleId===line.ruleId),choices=[];
    work+=toReview.length*Math.max(1,rules.length);if(work>1000000)return blocked('dynamic-review-complexity-limit');
    for(const d of toReview){
      const choice=chooseRule(line,d,rules,index,proof);
      if(choice.decision!=='rule-selected')return choice;
      if(choice.checkedTiers.length)usedProof=true;
      choices.push({date:d,...choice});
    }
    if(choices.some(x=>(x.rule?.id||null)!==(choices[0].rule?.id||null)))return blocked('mixed-service-date-rules-require-whole-option-review');
    const chosen=choices[0].rule,prices=applyPrice(line,s,chosen);
    if(prices.decision!=='price-review')return prices;
    lines.push({...unchanged(line,chosen?'single-owner-reviewed-dynamic-rule':'reviewed-source-base'),
      selectedRule:chosen?clone(chosen):null,rawUnitCents:prices.rawUnitCents,
      adjustedUnitCents:prices.adjustedUnitCents,clamped:prices.clamped,priceCents:prices.priceCents,
      taxLines:prices.taxLines,taxCents:prices.taxCents,totalCents:prices.totalCents,
      reviewedServiceDates:serviceDates,reviewedDateBasis:s.dateBasis,utilizationChecks:choices.filter(c=>c.checkedTiers.length).map(c=>({date:c.date,tiers:c.checkedTiers})),priceBounds:clone(s)});
  }
  const totals=lines.reduce((acc,l)=>Object.fromEntries(Object.keys(acc).map(k=>[k,add(acc[k],l[k])])),{
    priceCents:0,taxCents:0,totalCents:0,bookingDepositCents:0,securityDepositCents:0
  });
  const snapshot={baseQuoteHash:base.quoteHash,baseSnapshot:clone(base.snapshot),
    dynamicPlanHash:p.approval.planHash,dynamicPlanSnapshot:clone(p),
    utilizationProvenance:usedProof?proof:null,currency:'USD',reviewedTerms:clone(base.snapshot.reviewedTerms),lines,
    totals:{...totals,balanceAfterBookingDepositCents:totals.totalCents-totals.bookingDepositCents}};
  return freeze({decision:'dynamic-option-pricing-review',quoteHash:hash(snapshot),snapshot,
    reviewOnly:true,bookingAllowed:false,paymentAllowed:false,providerCalls:0,automaticWrites:false});
 }catch{return blocked('invalid-or-out-of-range-dynamic-evidence');}
}
export function verifyDynamicOptionQuoteReview(previous,input){
  try{
    if(previous?.decision!=='dynamic-option-pricing-review'||previous.reviewOnly!==true||
      previous.bookingAllowed!==false||previous.paymentAllowed!==false||previous.providerCalls!==0||
      previous.automaticWrites!==false||!hex(previous.quoteHash)||hash(previous.snapshot)!==previous.quoteHash)
      return blocked('immutable-dynamic-review-invalid');
    const next=prepareDynamicOptionQuoteReview(input);
    if(next.decision!=='dynamic-option-pricing-review')return next;
    if(previous.quoteHash!==next.quoteHash)return blocked('dynamic-quote-snapshot-drift-requires-review');
    return freeze({decision:'immutable-dynamic-quote-review-matches',quoteHash:next.quoteHash,
      reviewOnly:true,bookingAllowed:false,paymentAllowed:false,providerCalls:0,automaticWrites:false});
  }catch{return blocked('immutable-dynamic-review-invalid');}
}
