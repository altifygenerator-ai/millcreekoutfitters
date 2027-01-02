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
function expectBlocked(f,reason){const r=prepareExactOptionQuoteReview(f);assert.equal(r.decision,'blocked');if(reason)assert.equal(r.reason,reason);assert.equal(r.bookingAllowed,false);assert.equal(r.paymentAllowed,false);assert.equal(r.providerCalls,0);assert.equal(r.automaticWrites,false);return r;}
function reviewed(f){const r=prepareExactOptionQuoteReview(f);assert.equal(r.decision,'exact-option-pricing-review',JSON.stringify(r));assert.equal(r.bookingAllowed,false);assert.equal(r.paymentAllowed,false);assert.equal(r.providerCalls,0);assert.equal(r.automaticWrites,false);return r;}
test('exact option whole-duration amount is multiplied only by approved quantity, never nights; separate tax and deposit basis',()=>{
 const f=fixture();f.selections[0].quantity=2;f.selections[0].participants=4;f.selections[0].allocations.push({resourceId:'res-b',requirementIndex:0,guests:2});
 const q=reviewed(f),tot=q.snapshot.totals;
 assert.equal(tot.priceCents,24690);assert.equal(tot.taxCents,2161);assert.equal(tot.totalCents,26851);
 assert.equal(q.snapshot.lines[0].sourcePriceCents,12345);assert.equal(q.snapshot.lines[0].sourceDepositCents,3010);
 assert.equal(q.snapshot.lines[0].chargeBasis,'per-quantity');assert.equal(q.snapshot.lines[0].depositBasis,'whole-option');
 assert.equal(q.snapshot.lines[0].displayedDepositCents,3010);assert.equal(tot.bookingDepositCents,3010);
 assert.equal(tot.balanceAfterBookingDepositCents,23841);assert.equal(tot.securityDepositCents,0);
 assert.deepEqual(q.snapshot.lines[0].taxLines.map(x=>x.taxCents),[1852,309]);
 f.plan.rules[0].depositBasis='per-quantity';approve(f);
 assert.equal(reviewed(f).snapshot.totals.bookingDepositCents,6020);
});
test('whole-option approval means one exact source option, not a guessed price for multiple units',()=>{
 const f=fixture();f.plan.rules[0].chargeBasis='whole-option';approve(f);
 assert.equal(reviewed(f).snapshot.totals.priceCents,12345);
 f.selections[0].quantity=2;f.selections[0].allocations.push({resourceId:'res-b',requirementIndex:0,guests:1});f.selections[0].participants=3;
 expectBlocked(f,'whole-option-price-requires-one-unit');
});
test('unknown selected source deposit blocks, even if caller asserts a zero deposit or approved rule',()=>{
 const f=fixture();f.source.rows[0].payload.raw.deposit_usd_as_displayed='Not displayed';approve(f);
 expectBlocked(f,'unknown-selected-source-deposit');
 f.plan.rules[0].depositMode='none';approve(f);expectBlocked(f,'unknown-selected-source-deposit');
});
test('unknown unselected deposits remain a source review count and do not create a default rate',()=>{
 const f=fixture();f.source.rows[2].payload.raw.deposit_usd_as_displayed='Unknown';approve(f);
 assert.equal(inspectExactRateSource(f.source,f.now).unknownDeposits,1);
 assert.equal(reviewed(f).snapshot.lines.length,1);
});
test('incomplete, stale, mixed, malformed price and duplicate source keys fail before quote',()=>{
 for(const mutate of [
  f=>f.source.manifest.complete=false,
  f=>f.source.manifest.expectedRows=4,
  f=>f.source.manifest.capturedAt='2032-01-01T10:00:00Z',
  f=>f.source.manifest.capturedAt='2032-01-01T19:00:00Z',
  f=>f.source.rows[0].payload.snapshot_date='2031-12-30',
  f=>f.source.rows[0].payload.raw.price_usd='12.345',
  f=>f.source.rows[1].payload.raw={...f.source.rows[0].payload.raw,option:'SYNTHETIC ROOM'},
  f=>f.source.rows[1].external_id=f.source.rows[0].external_id
 ]){const f=fixture();mutate(f);assert.equal(inspectExactRateSource(f.source,f.now).decision,'blocked');expectBlocked(f);}
});
test('currency, owner plan hash, exact current source and reviewed terms cannot silently drift',()=>{
 for(const mutate of [f=>f.plan.currency='EUR',f=>f.plan.rules[0].taxIds=[],f=>f.plan.terms.refundPolicy='other',
    f=>f.plan.approval.planHash='0'.repeat(64),f=>f.source.rows[0].payload.raw.price_usd='90.00']){
   const f=fixture();mutate(f);expectBlocked(f,'unapproved-or-drifted-rate-version');
 }
 const f=fixture();f.plan.terms.depositPolicy='';approve(f);expectBlocked(f,'unapproved-tax-deposit-fee-refund-payment-or-capacity-terms');
});
test('approved rules still require exact source label and unambiguous duration contract',()=>{
 let f=fixture();f.selections[0].option='Synthetic Room';expectBlocked(f,'exact-option-duration-or-quantity-not-approved');
 f=fixture();f.plan.rules[0].option='Unknown room';approve(f);expectBlocked(f,'approved-option-not-exactly-in-source');
 f=fixture();f.plan.rules[0].durationSpec.count=3;approve(f);expectBlocked(f,'mixed-package-shared-capacity-insurance-or-special-occupancy-needs-review');
 f=fixture();f.selections[0].endsAt='2032-01-13T17:00:00Z';expectBlocked(f,'duration-label-window-or-time-contract-mismatch');
});
test('effective interval includes last lodging night but never beyond exclusive end window',()=>{
 const f=fixture();f.plan.effectiveUntil='2032-01-12';approve(f);reviewed(f);
 f.plan.effectiveUntil='2032-01-11';approve(f);expectBlocked(f,'duration-label-window-or-time-contract-mismatch');
});
test('Arkansas local nights remain consistent across DST; ambiguous minute transition is not inferred',()=>{
 let f=fixture();f.plan.effectiveFrom='2032-03-01';f.plan.effectiveUntil='2032-03-31';
 f.selections[0].startsAt='2032-03-13T21:00:00Z';f.selections[0].endsAt='2032-03-15T16:00:00Z';approve(f);reviewed(f);
 f=fixture();f.plan.effectiveFrom='2032-03-01';f.plan.effectiveUntil='2032-03-31';
 f.plan.rules[2].durationSpec.startTimes=['00:00'];f.plan.rules[2].durationSpec.endTimes=['05:00'];approve(f);
 f.selections=[sel('line-t','ride',labels.ride,{startsAt:'2032-03-14T06:00:00Z',endsAt:'2032-03-14T10:00:00Z',participants:2,
  allocations:[{resourceId:'ride-a',requirementIndex:0,guests:2}]})];
 expectBlocked(f,'duration-label-window-or-time-contract-mismatch');
});
test('approved additive option must match exact parent product, duration, intervals and quantity',()=>{
 const f=fixture();f.plan.rules[0].requiredAddons=['permit'];approve(f);
 expectBlocked(f,'duplicate-or-missing-required-option');
 const addon=sel('line-z','permit',labels.permit,{parentLineId:'line-a',participants:0,allocations:[]});
 f.selections.push(addon);assert.equal(reviewed(f).snapshot.totals.priceCents,13333);
 addon.quantity=2;expectBlocked(f,'addon-parent-duration-quantity-or-allocation-mismatch');
 addon.quantity=1;addon.parentLineId='nonexistent';expectBlocked(f,'duplicate-or-missing-required-option');
 addon.parentLineId='line-a';addon.allocations=[{resourceId:'res-a',requirementIndex:0,guests:0}];
 expectBlocked(f,'addon-parent-duration-quantity-or-allocation-mismatch');
});
test('duplicate addon, unapproved fee path, insurance and combo assumptions fail closed',()=>{
 let f=fixture();const addon=sel('line-z','permit',labels.permit,{parentLineId:'line-a',participants:0,allocations:[]});
 f.selections.push(addon,{...addon,lineId:'line-zz'});expectBlocked(f,'duplicate-or-missing-required-option');
 f=fixture();f.plan.terms.feePolicy='no-additional-fees';approve(f);expectBlocked(f,'unapproved-addon-contract');
 for(const [k,reason] of [
  [['Fixture Combo Package','2 Nights','Synthetic room'],'mixed-package-shared-capacity-insurance-or-special-occupancy-needs-review'],
  [['Fixture Lodging','2 Nights','Synthetic Damage Insurance'],'mixed-package-shared-capacity-insurance-or-special-occupancy-needs-review'],
  [['Fixture Lodging','2 Nights','5 Seater with child seat'],'mixed-package-shared-capacity-insurance-or-special-occupancy-needs-review'],
  [['Fixture Lodging','2 Nights','Extra Guest Age 13+'],'mixed-package-shared-capacity-insurance-or-special-occupancy-needs-review']
 ]){
   f=fixture();Object.assign(f.source.rows[0].payload.raw,keyFields(k));Object.assign(f.plan.rules[0],keyFields(k));Object.assign(f.selections[0],keyFields(k));approve(f);expectBlocked(f,reason);
 }
});
test('independent lodging and rental selections remain separate; security deposit not counted as booking payment',()=>{
 const f=fixture();f.selections.push(sel('line-j','ride',labels.ride,{startsAt:TSTART,endsAt:TEND,participants:2,
 allocations:[{resourceId:'ride-a',requirementIndex:0,guests:2}]}));
 const q=reviewed(f);
 assert.equal(q.snapshot.lines.length,2);assert.equal(q.snapshot.lines[1].securityDepositCents,5000);
 assert.equal(q.snapshot.totals.securityDepositCents,5000);assert.equal(q.snapshot.totals.bookingDepositCents,3010);
 assert.equal(q.snapshot.totals.priceCents,21148);
});
test('resource identity, guest count, min/max capacity and allocation count checked per approved requirement',()=>{
 for(const [mutate,reason] of [
  [f=>f.selections[0].allocations[0].resourceId='unknown','allocation-group-kind-or-guest-capacity-mismatch'],
  [f=>f.selections[0].allocations[0].resourceId='ride-a','allocation-group-kind-or-guest-capacity-mismatch'],
  [f=>{f.selections[0].participants=5;f.selections[0].allocations[0].guests=5;},'allocation-group-kind-or-guest-capacity-mismatch'],
  [f=>f.selections[0].participants=4,'participant-count-mismatch'],
  [f=>f.selections[0].quantity=2,'allocation-count-mismatch'],
  [f=>{f.plan.rules[0].requirements[0].minGuests=3;approve(f);},'allocation-group-kind-or-guest-capacity-mismatch'],
  [f=>f.inventory.resources[0].identityVerified=false,'ambiguous-resource-identity-capacity-or-sharing'],
  [f=>f.inventory.resources[0].exclusive=false,'ambiguous-resource-identity-capacity-or-sharing']
 ]){const f=fixture();mutate(f);expectBlocked(f,reason);}
});
test('verified exclusive supporting resource can be required, unknown shared capacity cannot be guessed',()=>{
 const f=fixture();f.plan.rules[0].requirements.push({group:'fixture-support',kind:'activity',perQuantity:1,countGuests:false,minGuests:0,maxGuests:0});approve(f);
 expectBlocked(f,'allocation-count-mismatch');
 f.selections[0].allocations.push({resourceId:'support-a',requirementIndex:1,guests:0});reviewed(f);
 f.inventory.resources[3].exclusive=false;expectBlocked(f,'ambiguous-resource-identity-capacity-or-sharing');
});
test('current reconciled inventory and overlap/turnaround check protect existing allocations',()=>{
 let f=fixture();f.inventory.reconciled=false;expectBlocked(f,'complete-current-reconciled-inventory-required');
 f=fixture();f.inventory.verifiedAt='2032-01-01T16:00:00Z';expectBlocked(f,'complete-current-reconciled-inventory-required');
 f=fixture();f.inventory.occupied.push({resourceId:'res-a',startsAt:'2032-01-12T17:30:00Z',blockedUntil:'2032-01-13T17:00:00Z'});
 expectBlocked(f,'known-resource-overlap');
 f.inventory.occupied[0].startsAt='2032-01-12T18:00:00Z';reviewed(f);
 f=fixture();f.inventory.occupied.push({resourceId:'res-a',startsAt:'2032-01-08T14:00:00Z',blockedUntil:'2032-01-10T21:00:00Z'});reviewed(f);
 f.inventory.occupied.push({resourceId:'res-a',startsAt:'2032-01-09T14:00:00Z',blockedUntil:'2032-01-10T18:00:00Z'});expectBlocked(f,'conflicting-existing-resource-intervals');
});
test('two current selections cannot overlap the same exclusive asset',()=>{
 const f=fixture();f.selections.push({...structuredClone(f.selections[0]),lineId:'line-b'});
 expectBlocked(f,'known-resource-overlap');
});
test('numeric deposit cannot be silently treated as none or exceed option total; security remains separate',()=>{
 let f=fixture();f.plan.rules[0].depositMode='none';approve(f);expectBlocked(f,'deposit-purpose-not-resolved');
 f=fixture();f.source.rows[0].payload.raw.deposit_usd_as_displayed='999.00';approve(f);expectBlocked(f,'booking-deposit-exceeds-option-total');
 f=fixture();f.source.rows[0].payload.raw.deposit_usd_as_displayed='0';approve(f);expectBlocked(f,'deposit-purpose-not-resolved');
});
test('review snapshot immutable and rechecked against current plan, amounts, intervals and allocation evidence',()=>{
 const f=fixture(),q=reviewed(f);
 assert.ok(Object.isFrozen(q.snapshot)&&Object.isFrozen(q.snapshot.lines[0])&&Object.isFrozen(q.snapshot.totals));
 // Input remains caller-mutable; snapshot must not freeze the original plan.
 assert.equal(Object.isFrozen(f.plan.terms),false);assert.notEqual(q.snapshot.reviewedTerms,f.plan.terms);
 assert.equal(Object.isFrozen(q.snapshot.reviewedTerms),true);
 assert.equal(verifyExactOptionQuoteReview(q,f).decision,'immutable-quote-review-matches');
 const broken=structuredClone(q);broken.snapshot.totals.totalCents++;
 assert.equal(verifyExactOptionQuoteReview(broken,f).reason,'immutable-quote-snapshot-invalid');
 const forged=structuredClone(q);forged.bookingAllowed=true;assert.equal(verifyExactOptionQuoteReview(forged,f).reason,'immutable-quote-snapshot-invalid');
 const next=fixture();next.plan.revision=2;approve(next);
 assert.equal(verifyExactOptionQuoteReview(q,next).reason,'quote-snapshot-drift-requires-review');
 const changed=fixture();changed.selections[0].allocations[0].resourceId='res-b';
 assert.equal(verifyExactOptionQuoteReview(q,changed).reason,'quote-snapshot-drift-requires-review');
 f.inventory.occupied.push({resourceId:'res-a',startsAt:START,blockedUntil:END});
 assert.equal(verifyExactOptionQuoteReview(q,f).reason,'known-resource-overlap');
});
test('external ownership and unsupported runtime context cannot produce a candidate',()=>{
 const f=fixture();f.context.importMatches=1;expectBlocked(f,'isolated-native-review-context-required');
 f.context.importMatches=0;f.context.mode='live';expectBlocked(f,'isolated-native-review-context-required');
});

import {accountingMappingHash,prepareAccountingReview} from '../lib/accounting-review.mjs';
function mappedAccounting(f){
 const q=reviewed(f);
 const map={version:'fixture-accounting-v1',planHash:q.snapshot.planHash,companyId:'fixture-company',merchantId:'acct_fixture',currency:'USD',
  products:[{ruleId:'room',category:'cabin',itemName:'Cabins - fixture room',qboItemId:'cabin-1'},
   {ruleId:'permit',category:'addon',itemName:'Lodging permit',qboItemId:'addon-1'},
   {ruleId:'ride',category:'utv_rental',itemName:'UTV Rentals - fixture vehicle',qboItemId:'ride-1'}],
  taxes:[{taxId:'tax-a',kind:'sales',rateBps:750,stripeRateId:'txr_fixture_sales',qboTaxCode:'sales-1'},
   {taxId:'tax-b',kind:'lodging',rateBps:125,stripeRateId:'txr_fixture_lodging',qboTaxCode:'lodging-1'}]};
 const sign=()=>{map.approval={reference:'synthetic-review',mappingHash:accountingMappingHash(map)};};
 sign();return {q,map,sign,input:()=>({quote:q,quoteInput:f,mapping:map,payment:{purpose:'full',amountCents:q.snapshot.totals.totalCents,netPaidCents:0}})};
}
test('accounting review retains exact named products and separate taxes, total ties to immutable quote',()=>{
 const f=fixture();f.selections.push(sel('line-j','ride',labels.ride,{startsAt:TSTART,endsAt:TEND,participants:2,allocations:[{resourceId:'ride-a',requirementIndex:0,guests:2}]}));
 const a=mappedAccounting(f),r=prepareAccountingReview(a.input());
 assert.equal(r.decision,'accounting-review');assert.equal(r.invoice.totals.subtotalCents,21148);
 assert.equal(r.invoice.totals.salesTaxCents,1586);assert.equal(r.invoice.totals.lodgingTaxCents,154);
 assert.equal(r.invoice.totals.totalCents,22888);
 assert.deepEqual(r.checkout.line_items.map(x=>x.price_data.product_data.name),['Cabins - fixture room','UTV Rentals - fixture vehicle']);
 assert.deepEqual(r.checkout.line_items[0].tax_rates,['txr_fixture_sales','txr_fixture_lodging']);
 assert.deepEqual(r.checkout.line_items[1].tax_rates,['txr_fixture_sales']);
 assert.equal(r.checkout.expectedTaxCents,1740);assert.equal(r.invoice.totals.securityDepositCents,5000);
 assert.equal(r.providerCalls,0);assert.equal(r.automaticWrites,false);
});
test('partial deposit/balance review preserves invoice without guessing recognition or tax allocation',()=>{
 const a=mappedAccounting(fixture());const input=a.input();
 input.payment={purpose:'deposit',amountCents:a.q.snapshot.totals.bookingDepositCents,netPaidCents:0};
 const d=prepareAccountingReview(input);assert.equal(d.decision,'accounting-review');assert.equal(d.checkout,null);
 assert.equal(d.reviewReason,'deposit-recognition-and-tax-allocation-require-approved-policy');
 input.payment={purpose:'balance',amountCents:a.q.snapshot.totals.balanceAfterBookingDepositCents,netPaidCents:a.q.snapshot.totals.bookingDepositCents};
 const b=prepareAccountingReview(input);assert.equal(b.decision,'accounting-review');assert.equal(b.checkout,null);assert.equal(b.invoiceHash,d.invoiceHash);
 input.payment.amountCents++;assert.equal(prepareAccountingReview(input).decision,'blocked');
});
test('accounting refuses stale/tampered mapping, unmapped item/tax, incorrect category and quote drift',()=>{
 for(const mutate of [
  a=>a.map.products[0].itemName='Changed without approval',
  a=>{a.map.products[0].category='rv';a.sign()},
  a=>{a.map.taxes.pop();a.sign()},
  a=>{a.map.taxes[0].rateBps=1;a.sign()},
  a=>{a.map.products.splice(0,1);a.sign()},
  a=>{a.map.taxes[1].stripeRateId=a.map.taxes[0].stripeRateId;a.sign()},
  a=>{a.map.planHash='0'.repeat(64);a.sign()}
 ]){const a=mappedAccounting(fixture());mutate(a);assert.equal(prepareAccountingReview(a.input()).decision,'blocked');}
 const f=fixture(),a=mappedAccounting(f);f.plan.terms.reference='changed';assert.equal(prepareAccountingReview(a.input()).decision,'blocked');
});
import {reviewRefundAllocation} from '../lib/accounting-review.mjs';
test('explicit refunds retain original product and separate tax allocations and reject repeats/over-refunds',()=>{
 const a=mappedAccounting(fixture());const r=prepareAccountingReview(a.input());const id=r.invoice.lines[0].lineId;
 const refund={id:'fixture-refund',amountCents:1075,lines:[{lineId:id,baseCents:1000,taxes:[{taxId:'tax-a',cents:75}]}]};
 const proof={invoice:r.invoice,invoiceHash:r.invoiceHash,refund,priorRefunds:[],capturedCents:r.invoice.totals.totalCents};
 assert.equal(reviewRefundAllocation(proof).decision,'refund-allocation-review');
 assert.equal(reviewRefundAllocation({...proof,priorRefunds:[refund]}).decision,'blocked');
 assert.equal(reviewRefundAllocation({...proof,capturedCents:1000}).decision,'blocked');
 assert.equal(reviewRefundAllocation({...proof,refund:{...refund,amountCents:1076}}).decision,'blocked');
 assert.equal(reviewRefundAllocation({...proof,refund:{...refund,amountCents:99999,lines:[{lineId:id,baseCents:99999,taxes:[]}]}}).decision,'blocked');
 assert.equal(reviewRefundAllocation({...proof,refund:{...refund,lines:[{lineId:id,baseCents:1000,taxes:[{taxId:'tax-b',cents:99999}]}]}}).decision,'blocked');
});
