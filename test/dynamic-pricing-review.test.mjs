import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectExactRateSource, fingerprintExactRatePlan, prepareExactOptionQuoteReview, verifyExactOptionQuoteReview } from '../lib/exact-option-quote-review.mjs';

const NOW='2032-01-01T18:00:00Z', CAPTURED='2032-01-01T17:00:00Z', DAY='2032-01-01';
const START='2032-01-10T21:00:00Z', END='2032-01-12T17:00:00Z';
const TSTART='2032-01-10T15:00:00Z', TEND='2032-01-10T19:00:00Z';
const labels={
 room:['Fixture Lodging','2 Nights','Synthetic room'],
 permit:['Fixture Lodging','2 Nights','Synthetic permit'],
 ride:['Fixture Vehicle','Half Day (4 hours)','Synthetic vehicle']
};
const price=(id,k,amount,deposit)=>({provider:'peek',entity_kind:'rate',state:'staged',external_id:id,
 payload:{snapshot_date:DAY,source_file:'live-price-matrix.csv',raw:{product:k[0],duration:k[1],option:k[2],price_usd:amount,deposit_usd_as_displayed:deposit}}});
const nightSpec={unit:'night',count:2,startTimes:['15:00'],endTimes:['11:00']};
const rideSpec={unit:'minute',count:240,startTimes:['09:00'],endTimes:['13:00']};
const keyFields=k=>({product:k[0],duration:k[1],option:k[2]});
function rule(id,k,over={}){return {id,...keyFields(k),role:'primary',contract:'reviewed-exclusive',durationSpec:structuredClone(nightSpec),
 chargeBasis:'per-quantity',depositBasis:'whole-option',depositMode:'booking-payment',taxIds:['tax-a','tax-b'],
 minimumQuantity:1,maximumQuantity:3,requirements:[{group:'fixture-cabin',kind:'cabin',perQuantity:1,countGuests:true,minGuests:1,maxGuests:4}],
 allowedAddons:['permit'],requiredAddons:[],quantityMode:'primary-units',...over};}
function resource(id,kind,group,cap=4,mins=60){return {id,kind,group,capacity:cap,turnaroundMinutes:mins,active:true,identityVerified:true,exclusive:true};}
function sel(id,ruleId,k,over={}){return {lineId:id,ruleId,...keyFields(k),quantity:1,parentLineId:null,startsAt:START,endsAt:END,
 participants:2,allocations:[{resourceId:'res-a',requirementIndex:0,guests:2}],...over};}
function approve(f,bindSource=true){
 if(bindSource){const src=inspectExactRateSource(f.source,f.now);assert.equal(src.decision,'source-review');f.plan.sourceHash=src.sourceHash;}
 delete f.plan.approval;
 f.plan.approval={reference:'fixture-owner-approval',approvedAt:'2032-01-01T17:30:00Z',planHash:fingerprintExactRatePlan(f.plan)};
 return f;
}
function fixture(){
 const f={
  context:{mode:'isolated-review',nativeOwnershipVerified:true,importMatches:0},now:NOW,
  source:{manifest:{complete:true,expectedRows:3,snapshotDate:DAY,capturedAt:CAPTURED},
    rows:[price('src-room',labels.room,'123.45','30.10'),price('src-permit',labels.permit,'9.88','0.00'),price('src-ride',labels.ride,'88.03','50.00')]},
  plan:{version:'fixture-plan',revision:1,sourceHash:'',currency:'USD',effectiveFrom:'2032-01-02',effectiveUntil:'2032-02-01',
    terms:{reference:'fixture-terms',feePolicy:'all-fees-are-explicit-options',feePolicyReference:'fixture-fees',
      taxPolicyReference:'fixture-tax',depositPolicy:'fixture-deposit',refundPolicy:'fixture-refund',
      paymentPolicy:'fixture-payment',securityPolicy:'fixture-security',capacityPolicy:'fixture-capacity',durationPolicy:'fixture-duration',
      taxes:[{id:'tax-a',rateBps:750,rounding:'half-up-per-line'},{id:'tax-b',rateBps:125,rounding:'half-up-per-line'}]},
    rules:[rule('room',labels.room),
      rule('permit',labels.permit,{role:'addon',depositMode:'none',taxIds:[],requirements:[],allowedAddons:[],quantityMode:'per-parent-unit'}),
      rule('ride',labels.ride,{durationSpec:structuredClone(rideSpec),depositMode:'security-only',taxIds:['tax-a'],requirements:[
        {group:'fixture-vehicle',kind:'atv',perQuantity:1,countGuests:true,minGuests:1,maxGuests:2}],allowedAddons:[]})]},
  inventory:{complete:true,reconciled:true,verifiedAt:'2032-01-01T17:55:00Z',resources:[
    resource('res-a','cabin','fixture-cabin'),resource('res-b','cabin','fixture-cabin'),
    resource('ride-a','atv','fixture-vehicle',2,30),resource('support-a','activity','fixture-support',1,0)],occupied:[]},
  selections:[sel('line-a','room',labels.room)]
 };
 return approve(f);
}
import {fingerprintDynamicRatePlan,fingerprintDynamicInventory,prepareDynamicOptionQuoteReview,verifyDynamicOptionQuoteReview} from '../lib/dynamic-pricing-review.mjs';

const metric='whole-option-blocked-exclusive-unit-ratio';
const precedence='override>holiday>occupancy>weekday>seasonal>base';
function dynamicRule(id,kind,over={}){
 return {id,ruleId:'room',kind,priority:1,from:'2032-01-02',until:'2032-02-01',
  weekdays:kind==='weekday'?[0,6]:null,occupancy:kind==='occupancy'?{
    metric,group:'fixture-cabin',kind:'cabin',minimumBps:5000,maximumExclusiveBps:10001,minimumUnits:2}:null,
  adjustment:{type:'fixed-unit-cents',value:14000},reference:'fixture-rule-'+id,...over};
}
function approveDynamic(d,bind=true){
 if(bind){
   d.dynamicPlan.basePlanHash=d.base.plan.approval.planHash;
   d.dynamicPlan.sourceHash=d.base.plan.sourceHash;
 }
 delete d.dynamicPlan.approval;
 d.dynamicPlan.approval={reference:'fixture-dynamic-approval',approvedAt:'2032-01-01T17:45:00Z',
  planHash:fingerprintDynamicRatePlan(d.dynamicPlan)};
 return d;
}
function df(){
 const d={base:fixture(),intent:{kind:'new-uncommitted-native-review',existingBookingId:null,acceptedQuote:false,paymentExists:false},
  utilizationEvidence:null,
  dynamicPlan:{version:'fixture-dynamic-v1',revision:1,basePlanHash:'',sourceHash:'',currency:'USD',
   effectiveFrom:'2032-01-02',effectiveUntil:'2032-02-01',precedence,
   termsPolicy:'preserve-reviewed-tax-deposit-refund-payment-terms',
   scope:[{ruleId:'room',dateBasis:'option-start-local-date',minimumUnitCents:5000,maximumUnitCents:20000,boundsPolicy:'reject'}],
   rules:[]}};
 return approveDynamic(d);
}
function verifyInventory(d){
 const inv=d.base.inventory;
 d.utilizationEvidence={metric,reference:'fixture-reconciled-inventory',provenance:'reconciled-native-and-external-inventory',
  complete:true,sourceVerified:true,verifiedAt:inv.verifiedAt,inventoryHash:fingerprintDynamicInventory(inv)};
 return d;
}
function busy(d){d.base.inventory.occupied.push({resourceId:'res-b',startsAt:START,blockedUntil:END});return verifyInventory(d);}
function review(d){const q=prepareDynamicOptionQuoteReview(d);assert.equal(q.decision,'dynamic-option-pricing-review',JSON.stringify(q));
 assert.equal(q.reviewOnly,true);assert.equal(q.bookingAllowed,false);assert.equal(q.paymentAllowed,false);
 assert.equal(q.providerCalls,0);assert.equal(q.automaticWrites,false);return q;}
function blocked(d,reason){const q=prepareDynamicOptionQuoteReview(d);assert.equal(q.decision,'blocked',JSON.stringify(q));
 if(reason)assert.equal(q.reason,reason);assert.equal(q.bookingAllowed,false);assert.equal(q.paymentAllowed,false);
 assert.equal(q.providerCalls,0);assert.equal(q.automaticWrites,false);return q;}
const line=d=>review(d).snapshot.lines.find(l=>l.lineId==='line-a');

test('exact reviewed whole-option price and terms remain unchanged without any dynamic match',()=>{
 const d=df(),b=prepareExactOptionQuoteReview(d.base),q=review(d);
 assert.equal(q.snapshot.baseQuoteHash,b.quoteHash);assert.deepEqual(q.snapshot.totals,b.snapshot.totals);
 assert.deepEqual(q.snapshot.baseSnapshot,b.snapshot);assert.deepEqual(q.snapshot.reviewedTerms,b.snapshot.reviewedTerms);
 const l=q.snapshot.lines[0];assert.equal(l.reason,'reviewed-source-base');assert.equal(l.selectedRule,null);
 assert.equal(l.adjustedUnitCents,12345);assert.equal(l.bookingDepositCents,3010);
});
test('seasonal increase uses integer cents, half-up unit rounding and recomputes separate approved taxes',()=>{
 const d=df();d.dynamicPlan.rules=[dynamicRule('summer','seasonal',{adjustment:{type:'basis-point-delta',value:1000}})];approveDynamic(d);
 const l=line(d);
 assert.equal(l.adjustedUnitCents,13580);assert.equal(l.priceCents,13580);assert.equal(l.taxCents,1189);
 assert.deepEqual(l.taxLines.map(t=>t.taxCents),[1019,170]);assert.equal(l.totalCents,14769);
 assert.equal(l.displayedDepositCents,3010);assert.equal(l.bookingDepositCents,3010);
 assert.equal(review(d).snapshot.totals.balanceAfterBookingDepositCents,11759);
});
test('precedence is override > holiday > verified blocked utilization > weekday > seasonal > base; no stacking',()=>{
 const d=busy(df());
 d.dynamicPlan.rules=[dynamicRule('seasonal','seasonal',{adjustment:{type:'fixed-unit-cents',value:13000}}),
  dynamicRule('weekend','weekday',{adjustment:{type:'fixed-unit-cents',value:14000}}),
  dynamicRule('tier','occupancy',{adjustment:{type:'fixed-unit-cents',value:15000}}),
  dynamicRule('holiday','holiday',{from:'2032-01-10',until:'2032-01-11',adjustment:{type:'fixed-unit-cents',value:16000}}),
  dynamicRule('override','override',{adjustment:{type:'fixed-unit-cents',value:17000}})];
 for(const [id,price] of [['override',17000],['holiday',16000],['tier',15000],['weekend',14000],['seasonal',13000]]){
  approveDynamic(d);const l=line(d);assert.equal(l.selectedRule.id,id);assert.equal(l.adjustedUnitCents,price);
  d.dynamicPlan.rules=d.dynamicPlan.rules.filter(r=>r.id!==id);
 }
 approveDynamic(d);assert.equal(line(d).adjustedUnitCents,12345);
});
test('same category uses owner priority; equal top priorities are ambiguous, not silently ordered',()=>{
 const d=df();d.dynamicPlan.rules=[dynamicRule('one','seasonal',{priority:1}),dynamicRule('two','seasonal',{priority:2,adjustment:{type:'fixed-unit-cents',value:16000}})];
 approveDynamic(d);assert.equal(line(d).selectedRule.id,'two');
 d.dynamicPlan.rules[0].priority=2;approveDynamic(d);blocked(d,'ambiguous-dynamic-rule-priority');
});
test('weekday/weekend uses Arkansas local dates, and weekday lists are explicit',()=>{
 const d=df();d.dynamicPlan.rules=[dynamicRule('weekend','weekday'),dynamicRule('weekday','weekday',{weekdays:[1,2,3,4,5],adjustment:{type:'fixed-unit-cents',value:11000}})];approveDynamic(d);
 assert.equal(line(d).selectedRule.id,'weekend');
 d.base.selections[0].startsAt='2032-01-12T21:00:00Z';d.base.selections[0].endsAt='2032-01-14T17:00:00Z';
 assert.equal(line(d).selectedRule.id,'weekday');
 d.dynamicPlan.rules[1].weekdays=[1,1];approveDynamic(d);blocked(d,'invalid-dynamic-rule');
});
test('uniform multi-night pricing refuses mixed applicable days; explicit start-date policy covers whole option',()=>{
 const d=df();d.dynamicPlan.scope[0].dateBasis='uniform-service-dates';
 d.dynamicPlan.rules=[dynamicRule('weekend','weekday')];approveDynamic(d);
 const l=line(d);assert.deepEqual(l.reviewedServiceDates,['2032-01-10','2032-01-11']);assert.equal(l.selectedRule.id,'weekend');
 d.base.selections[0].startsAt='2032-01-11T21:00:00Z';d.base.selections[0].endsAt='2032-01-13T17:00:00Z';
 blocked(d,'mixed-service-date-rules-require-whole-option-review');
 d.dynamicPlan.scope[0].dateBasis='option-start-local-date';approveDynamic(d);
 assert.equal(line(d).adjustedUnitCents,14000);
});
test('holiday date is explicit and checkout day is excluded from the service dates',()=>{
 const d=df();d.dynamicPlan.scope[0].dateBasis='uniform-service-dates';
 d.dynamicPlan.rules=[dynamicRule('holiday','holiday',{from:'2032-01-12',until:'2032-01-13'})];approveDynamic(d);
 assert.equal(line(d).selectedRule,null);
 d.dynamicPlan.rules[0].from='2032-01-11';d.dynamicPlan.rules[0].until='2032-01-12';approveDynamic(d);
 blocked(d,'mixed-service-date-rules-require-whole-option-review');
});
test('owner chooses reject or clamp-adjustments; an out-of-bounds source base is never silently adjusted',()=>{
 const d=df();d.dynamicPlan.rules=[dynamicRule('override','override',{adjustment:{type:'fixed-unit-cents',value:25000}})];
 approveDynamic(d);blocked(d,'dynamic-amount-outside-approved-price-bounds');
 d.dynamicPlan.scope[0].boundsPolicy='clamp-adjustments';approveDynamic(d);
 const l=line(d);assert.equal(l.rawUnitCents,25000);assert.equal(l.adjustedUnitCents,20000);assert.equal(l.clamped,true);
 d.dynamicPlan.scope[0].minimumUnitCents=15000;approveDynamic(d);blocked(d,'base-option-outside-approved-price-bounds');
});
test('discount below approved booking deposit is rejected; no deposit-policy or tax shortcut',()=>{
 const d=df();d.dynamicPlan.scope[0].minimumUnitCents=1000;
 d.dynamicPlan.rules=[dynamicRule('discount','seasonal',{adjustment:{type:'basis-point-delta',value:-8500}})];approveDynamic(d);
 blocked(d,'dynamic-price-below-reviewed-booking-deposit');
 d.dynamicPlan.rules[0].adjustment={type:'basis-point-delta',value:-2500};approveDynamic(d);
 const l=line(d);assert.equal(l.adjustedUnitCents,9259);assert.equal(l.bookingDepositCents,3010);
 d.dynamicPlan.termsPolicy='change-deposit';approveDynamic(d);blocked(d,'unapproved-or-drifted-dynamic-plan');
});
test('per quantity still multiplies modified source option, explicit add-ons and security deposits stay unchanged',()=>{
 const d=df();d.base.selections[0].quantity=2;d.base.selections[0].participants=4;
 d.base.selections[0].allocations.push({resourceId:'res-b',requirementIndex:0,guests:2});
 d.base.selections.push(sel('line-z','permit',labels.permit,{quantity:2,parentLineId:'line-a',participants:0,allocations:[]}));
 d.base.selections.push(sel('line-j','ride',labels.ride,{startsAt:TSTART,endsAt:TEND,participants:2,
  allocations:[{resourceId:'ride-a',requirementIndex:0,guests:2}]}));
 d.dynamicPlan.rules=[dynamicRule('weekend','weekday')];approveDynamic(d);
 const q=review(d),a=q.snapshot.lines.find(l=>l.lineId==='line-a'),z=q.snapshot.lines.find(l=>l.lineId==='line-z'),j=q.snapshot.lines.find(l=>l.lineId==='line-j');
 assert.equal(a.priceCents,28000);assert.equal(a.bookingDepositCents,3010);
 assert.equal(z.priceCents,1976);assert.equal(z.reason,'explicit-addon-unchanged');
 assert.equal(j.priceCents,8803);assert.equal(j.securityDepositCents,5000);
 assert.equal(q.snapshot.totals.bookingDepositCents,3010);assert.equal(q.snapshot.totals.securityDepositCents,5000);
 d.dynamicPlan.scope.push({...d.dynamicPlan.scope[0],ruleId:'permit'});approveDynamic(d);blocked(d,'invalid-scope-or-price-bounds');
});
test('occupancy tiers need complete current reconciled evidence; absent or changed provenance is blocked',()=>{
 const d=busy(df());d.dynamicPlan.rules=[dynamicRule('tier','occupancy')];approveDynamic(d);
 const l=line(d),stats=l.utilizationChecks[0].tiers[0];assert.equal(l.selectedRule.id,'tier');
 assert.equal(stats.activeExclusiveUnits,2);assert.equal(stats.blockedExclusiveUnits,1);assert.equal(stats.utilizationBpsFloor,5000);
 assert.equal(review(d).snapshot.utilizationProvenance.inventoryHash,d.utilizationEvidence.inventoryHash);
 for(const patch of [{sourceVerified:false},{complete:false},{provenance:'unknown'},{verifiedAt:'2032-01-01T16:00:00Z'},{inventoryHash:'0'.repeat(64)}]){
  const v=structuredClone(d);Object.assign(v.utilizationEvidence,patch);blocked(v,'verified-current-utilization-provenance-required');
 }
 const absent=structuredClone(d);absent.utilizationEvidence=null;blocked(absent,'verified-current-utilization-provenance-required');
 d.base.inventory.occupied=[];blocked(d,'verified-current-utilization-provenance-required');
 verifyInventory(d);assert.equal(line(d).selectedRule,null);
});
test('utilization is exact rational blocked-unit count with explicit lower inclusive upper exclusive tier',()=>{
 const d=busy(df());d.base.inventory.resources.push(resource('res-c','cabin','fixture-cabin'));
 verifyInventory(d);
 const o={metric,group:'fixture-cabin',kind:'cabin',minimumBps:3333,maximumExclusiveBps:3334,minimumUnits:3};
 d.dynamicPlan.rules=[dynamicRule('third','occupancy',{occupancy:o})];approveDynamic(d);
 assert.equal(line(d).selectedRule.id,'third');assert.equal(line(d).utilizationChecks[0].tiers[0].utilizationBpsFloor,3333);
 d.dynamicPlan.rules[0].occupancy.maximumExclusiveBps=3333;approveDynamic(d);blocked(d,'invalid-dynamic-rule');
});
test('verified group capacity threshold and group/kind match cannot be invented',()=>{
 const d=busy(df());d.dynamicPlan.rules=[dynamicRule('tier','occupancy')];
 d.dynamicPlan.rules[0].occupancy.minimumUnits=3;approveDynamic(d);
 blocked(d,'verified-occupancy-capacity-below-approved-minimum');
 d.dynamicPlan.rules[0].occupancy.minimumUnits=2;d.dynamicPlan.rules[0].occupancy.group='fixture-vehicle';approveDynamic(d);blocked(d,'invalid-dynamic-rule');
 d.dynamicPlan.rules[0].occupancy.group='fixture-cabin';d.dynamicPlan.rules[0].occupancy.metric='sales-demand';approveDynamic(d);blocked(d,'invalid-dynamic-rule');
});
test('base or owner plan drift and unknown source deposits remain blocked before dynamic adjustments',()=>{
 let d=df();d.dynamicPlan.rules=[dynamicRule('override','override')];blocked(d,'unapproved-or-drifted-dynamic-plan');
 d=df();d.base.plan.revision=2;approve(d.base);blocked(d,'unapproved-or-drifted-dynamic-plan');
 d=df();d.base.source.rows[0].payload.raw.deposit_usd_as_displayed='unknown';approve(d.base);approveDynamic(d);blocked(d,'unknown-selected-source-deposit');
 d=df();d.base.inventory.reconciled=false;blocked(d,'complete-current-reconciled-inventory-required');
 d=df();d.base.context.importMatches=1;blocked(d,'isolated-native-review-context-required');
});
test('scoped option must be wholly within both reviewed effective windows and preserve exact duration',()=>{
 const d=df();d.dynamicPlan.effectiveUntil='2032-01-11';approveDynamic(d);blocked(d,'dynamic-effective-window-mismatch');
 d.dynamicPlan.effectiveUntil='2032-01-12';approveDynamic(d);review(d);
 d.base.selections[0].endsAt='2032-01-13T17:00:00Z';blocked(d,'duration-label-window-or-time-contract-mismatch');
});
test('existing reservation accepted quote and payment cannot be repriced even with an approved dynamic plan',()=>{
 for(const patch of [{existingBookingId:'booking-fixture'},{acceptedQuote:true},{paymentExists:true},{kind:'reservation-edit'}]){
  const d=df();Object.assign(d.intent,patch);blocked(d,'existing-reservation-or-payment-price-protected');
 }
 const d=df();delete d.intent;blocked(d,'existing-reservation-or-payment-price-protected');
});
test('snapshot is deeply immutable, preserves original exact source and detects plan, quote, utilization drift',()=>{
 const d=busy(df());d.dynamicPlan.rules=[dynamicRule('tier','occupancy')];approveDynamic(d);
 const q=review(d);
 assert.ok(Object.isFrozen(q.snapshot)&&Object.isFrozen(q.snapshot.baseSnapshot)&&Object.isFrozen(q.snapshot.dynamicPlanSnapshot.rules[0]));
 assert.equal(Object.isFrozen(d.dynamicPlan),false);
 assert.equal(verifyDynamicOptionQuoteReview(q,d).decision,'immutable-dynamic-quote-review-matches');
 const forged=structuredClone(q);forged.snapshot.totals.priceCents++;assert.equal(verifyDynamicOptionQuoteReview(forged,d).reason,'immutable-dynamic-review-invalid');
 const paid=structuredClone(q);paid.paymentAllowed=true;assert.equal(verifyDynamicOptionQuoteReview(paid,d).reason,'immutable-dynamic-review-invalid');
 d.dynamicPlan.revision=2;approveDynamic(d);assert.equal(verifyDynamicOptionQuoteReview(q,d).reason,'dynamic-quote-snapshot-drift-requires-review');
 const next=busy(df());next.dynamicPlan.rules=[dynamicRule('tier','occupancy')];approveDynamic(next);
 next.base.inventory.occupied=[];verifyInventory(next);
 assert.equal(verifyDynamicOptionQuoteReview(q,next).reason,'dynamic-quote-snapshot-drift-requires-review');
});
test('inventory fingerprint is independent of record order but not actual resource or interval changes',()=>{
 const d=busy(df()),a=fingerprintDynamicInventory(d.base.inventory);
 d.base.inventory.resources.reverse();assert.equal(fingerprintDynamicInventory(d.base.inventory),a);
 d.base.inventory.occupied[0].blockedUntil='2032-01-12T18:00:00Z';assert.notEqual(fingerprintDynamicInventory(d.base.inventory),a);
});
test('invalid rule adjustment or precedence cannot silently apply',()=>{
 const d=df();d.dynamicPlan.rules=[dynamicRule('override','override',{adjustment:{type:'basis-point-delta',value:500}})];approveDynamic(d);
 blocked(d,'invalid-dynamic-rule');
 d.dynamicPlan.rules=[dynamicRule('seasonal','seasonal',{adjustment:{type:'basis-point-delta',value:1.5}})];
 assert.throws(()=>approveDynamic(d),/Unsupported review data/);blocked(d);
 d.dynamicPlan.rules=[];d.dynamicPlan.precedence='stack-all';approveDynamic(d);blocked(d,'unapproved-or-drifted-dynamic-plan');
});

test('exact minute-duration UTV price is adjusted once per whole approved option, not multiplied by hours',()=>{
 const d=df();
 d.base.selections=[sel('line-a','ride',labels.ride,{startsAt:TSTART,endsAt:TEND,participants:2,
  allocations:[{resourceId:'ride-a',requirementIndex:0,guests:2}]})];
 d.dynamicPlan.scope=[{...d.dynamicPlan.scope[0],ruleId:'ride'}];
 d.dynamicPlan.rules=[dynamicRule('rental-weekend','weekday',{ruleId:'ride',adjustment:{type:'fixed-unit-cents',value:10000}})];approveDynamic(d);
 const l=line(d);assert.equal(l.baseUnitCents,8803);assert.equal(l.priceCents,10000);
 assert.equal(l.taxCents,750);assert.equal(l.totalCents,10750);assert.equal(l.securityDepositCents,5000);
 assert.equal(l.bookingDepositCents,0);assert.deepEqual(l.reviewedServiceDates,['2032-01-10']);
});
test('Arkansas local night dates through DST preserve the exact sold duration',()=>{
 const d=df();d.base.plan.effectiveFrom='2032-03-01';d.base.plan.effectiveUntil='2032-04-01';
 d.base.selections[0].startsAt='2032-03-13T21:00:00Z';d.base.selections[0].endsAt='2032-03-15T16:00:00Z';approve(d.base);
 d.dynamicPlan.effectiveFrom='2032-03-01';d.dynamicPlan.effectiveUntil='2032-04-01';
 d.dynamicPlan.scope[0].dateBasis='uniform-service-dates';
 d.dynamicPlan.rules=[dynamicRule('spring','seasonal',{from:'2032-03-01',until:'2032-04-01'})];approveDynamic(d);
 const l=line(d);assert.deepEqual(l.reviewedServiceDates,['2032-03-13','2032-03-14']);assert.equal(l.adjustedUnitCents,14000);
});
