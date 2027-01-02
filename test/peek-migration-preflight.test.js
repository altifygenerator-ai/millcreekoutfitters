import test from 'node:test';
import assert from 'node:assert/strict';
import { makePeekMigrationPreflight } from '../lib/peek-migration-preflight.js';
import { units as catalogUnits } from '../public/catalog.js';

const today='2026-12-27', older='2026-12-09', now=new Date('2026-12-28T00:30:00Z');
const record=(entity,subtype,file,id,raw,date=today,extra={})=>({
 provider:'peek',entity_kind:entity,state:'staged',external_id:id,
 payload:{...(subtype?{record_subtype:subtype}:{}),snapshot_date:date,source_file:file,raw},...extra
});
function resources(date=today) {
 const m=Array.from({length:14},(_,i)=>[String(i+1),i<5?'Water/electric RV':'Full hookup RV']);
 const c='ABCDEF'.split('').map((k,i)=>[k,i<2?'Bunk':i<4?'Rustic':'Deluxe']);
 return [...m,...c].map(([map_id,type])=>record('resource',null,'map-units.csv','map-'+map_id,{map_id,type},date));
}
function b(id,overrides={},date=today){
 return record('booking','order_reconciliation_snapshot','future-orders.csv','source-'+id,{
   booking_id:id,order_id:'order-'+id,start_local:'2027-01-10 14:00:00',end_local:'2027-01-12 11:00:00',
   product:'Full Hookup RV Sites',peek_resource_lines:'2x Full Hookup Site',
   order_balance_due_usd:'20',order_total_usd:'60',
   customerName:'private fixture customer',email:'synthetic@example.invalid',...overrides
 },date);
}
function h(id,overrides={},date=today){
 return record('booking','historical_booking_export','customer-orders.csv','history-'+id,{
  'Booking ID':id,Status:'','Payment Status':'Balance Due','Email':'synthetic@example.invalid',...overrides
 },date);
}
function rate(id,overrides={},date=today){
 return record('rate',null,'live-price-matrix.csv','rate-'+id,{product:'Full Hookup RV Sites',
   duration:'2 Nights',option:'Full Hookup Site',price_usd:'70.25',deposit_usd_as_displayed:'30',...overrides},date);
}
function fixture(overrides={}){
 const f={resourceRows:resources(),bookingRows:[b('fixture-1')],historicalRows:[h('fixture-1')],
          rateRows:[rate('fixture-1')],...overrides};
 if(!f.sourceManifest) f.sourceManifest=Object.fromEntries(Object.entries({resources:'resourceRows',bookings:'bookingRows',history:'historicalRows',rates:'rateRows'})
   .map(([name,key])=>[name,{complete:true,expectedRows:f[key].length,snapshotDate:today,capturedAt:'2026-12-27T23:30:00Z'}]));
 return f;
}
const review=f=>makePeekMigrationPreflight(fixture(f),now);
const pool=(r,group)=>r.bookings.pools.find(p=>p.group===group);
test('exact map IDs create incomplete inactive identity drafts only, never write-ready rows',()=>{
 const r=review();
 assert.equal(r.inventory.matched,20);
 assert.equal(r.inventory.completeMap,true);
 assert.equal(r.inventory.resourceDrafts.length,20);
 for(const draft of r.inventory.resourceDrafts){assert.equal(draft.active,false);assert.equal(draft.rateCents,null);assert.equal(draft.capacity,null);}
 const cabin=r.inventory.resourceDrafts.find(x=>x.unitKey==='cabin-e');
 assert.equal(cabin.bedSubtype,null);assert.ok(cabin.missing.some(x=>x.includes('queen')));
 assert.equal(r.inventory.resourceDrafts[0].unitKey,'rv-1');
 assert.equal(r.inventory.resourceDrafts[0].kind,'campsite');
 assert.deepEqual(r.inventory.resourceDrafts.map(x=>x.unitKey),catalogUnits.map(u=>u.key));
 assert.equal(r.migrationAllowed,false);assert.equal(r.publicAvailabilityAllowed,false);
 assert.equal(r.paymentCreationAllowed,false);assert.deepEqual(r.bookings.namedAllocationDrafts,[]);
 assert.deepEqual(r.balances.paymentDrafts,[]);assert.deepEqual(r.rates.approvedPlanDrafts,[]);
});
test('freshness requires independently captured full source manifest, not import timestamps',()=>{
 const good=fixture();assert.equal(makePeekMigrationPreflight(good,now).sourcesCurrent,true);
 const stale=fixture({resourceRows:resources(older),bookingRows:[b('fixture-1',{},older)],historicalRows:[h('fixture-1',{},older)],rateRows:[rate('fixture-1',{},older)]});
 for(const v of Object.values(stale.sourceManifest)){v.snapshotDate=older;v.capturedAt='2026-12-09T23:30:00Z';}
 const st=makePeekMigrationPreflight(stale,now);
 assert.equal(st.sourcesCurrent,false);assert.equal(st.sourceReports.bookings.freshness,'stale');
 assert.equal(st.bookings.futureCandidateRows,1);
 const missing=fixture({sourceManifest:{}});assert.equal(makePeekMigrationPreflight(missing,now).sourcesCurrent,false);
 const future=fixture();future.sourceManifest.bookings.capturedAt='2026-12-28T00:31:00Z';
 assert.equal(makePeekMigrationPreflight(future,now).sourceReports.bookings.freshness,'unverified');
 const truncated=fixture();truncated.sourceManifest.bookings.expectedRows=2;
 assert.equal(makePeekMigrationPreflight(truncated,now).sourcesCurrent,false);
 const hours=fixture();hours.sourceManifest.bookings.capturedAt='2026-12-27T13:00:00Z';
 assert.equal(makePeekMigrationPreflight(hours,now).sourceReports.bookings.freshness,'unverified');
});
test('wrong source, mixed or duplicated map data suppress all map drafts and capacity',()=>{
 for(const mapRows of [resources().slice(1),[...resources(),resources()[0]],resources().map((x,i)=>i===0?{...x,state:'imported'}:x),
  resources().map((x,i)=>i===0?{...x,payload:{...x.payload,snapshot_date:older}}:x)]){
   const r=review({resourceRows:mapRows});
   assert.equal(r.inventory.completeMap,false);assert.deepEqual(r.inventory.resourceDrafts,[]);assert.equal(pool(r,'full').mapCount,null);
 }
});
test('retains unresolved, historically cancelled and pending rows in provisional demand and never claims availability',()=>{
 const r=review({bookingRows:[b('fixture-1',{peek_resource_lines:'8x Full Hookup Site'}),
    b('fixture-2',{peek_resource_lines:'2x Full Hookup Site',order_balance_due_usd:'0'}),
    b('fixture-3',{start_local:'2027-01-12 11:00:00',end_local:'2027-01-13 11:00:00'})],
   historicalRows:[h('fixture-1',{Status:'Cancelled'}),h('fixture-2',{Status:'Pending','Payment Status':'Paid'})]});
 assert.equal(r.bookings.historicalMatches.cancelledOrPending,2);
 assert.equal(r.bookings.historicalMatches.missing,1);
 assert.equal(pool(r,'full').provisionalPeak,10);assert.equal(pool(r,'full').overMapCount,true);
 assert.equal(r.bookings.futureCandidateRows,3);assert.equal(r.migrationAllowed,false);
});
test('deluxe aggregate versus subtype and UTV pooled demands do not assume exact assets',()=>{
 const r=review({bookingRows:[
  b('fixture-a',{product:'Deluxe Cabin - Single Queen',peek_resource_lines:'1x Deluxe Cabin - Single Queen'}),
  b('fixture-b',{product:'Deluxe Cabin - Double Queen',peek_resource_lines:'1x Deluxe Cabin - Double Queen'}),
  b('fixture-c',{product:'5 Hour - 60 Foot Falls & Mountain Fork Creek Falls Tour',peek_resource_lines:'3x Kawasaki KRX4 1000 - 4 Seater'})]});
 assert.equal(pool(r,'deluxe').mapCount,2);assert.equal(pool(r,'deluxe').provisionalPeak,2);
 assert.equal(pool(r,'deluxe-single').mapCount,null);assert.equal(pool(r,'deluxe-double').provisionalPeak,1);
 assert.equal(pool(r,'utv-four').mapCount,null);assert.equal(pool(r,'utv-four').provisionalPeak,3);
});
test('unclassified, malformed or duplicate booking inputs suppress demand and money estimate',()=>{
 for(const rows of [[b('fixture-1',{start_local:'2027-02-30 15:00:00'})],
 [b('fixture-1',{product:'Unknown product',peek_resource_lines:'1x Kawasaki KRX4 1000 - 4 Seater'})],
 [b('fixture-1',{product:'Kawasaki KRX 1000 - 2 Seater',peek_resource_lines:'1x Kawasaki KRX4 1000 - 4 Seater'})],
 [b('fixture-1'),b('fixture-1')], [b('fixture-1',{product:'Combo Deal - 2 night Cabin stay + 1 day UTV rental'})]]){
  const r=review({bookingRows:rows});
  assert.equal(pool(r,'full').provisionalPeak,null);assert.equal(r.balances.totalOpenSnapshotCents,null);
 }
});
test('duplicate order means one balance may cover multiple items, not multiple payments',()=>{
 const r=review({bookingRows:[b('fixture-1'),b('fixture-2',{order_id:'order-fixture-1'})]});
 assert.equal(r.bookings.duplicateOrderRefs,1);
 assert.equal(pool(r,'full').provisionalPeak,4);
 assert.equal(r.balances.totalOpenSnapshotCents,null);
});
test('balance snapshots are integer cents and zero balance does not imply a receipt',()=>{
 const f=review({bookingRows:[b('fixture-1',{order_balance_due_usd:'0'}),b('fixture-2',{order_balance_due_usd:'20.03'})]});
 assert.equal(f.balances.totalOpenSnapshotCents,2003);
 assert.equal(f.balances.zeroBalanceSnapshotRows,1);
 assert.equal(f.balances.positiveBalanceSnapshotRows,1);assert.deepEqual(f.balances.paymentDrafts,[]);
 for(const bal of ['', 'NaN', '-2', '99.00']){
  const r=review({bookingRows:[b('fixture-1',{order_balance_due_usd:bal})]});
  assert.equal(r.balances.totalOpenSnapshotCents,null);assert.equal(r.bookings.futureCandidateRows,1);
 }
});
test('duration/option prices stay in review and unknown deposits are not silently zeroed',()=>{
 const r=review({rateRows:[rate('fixture-a'),rate('fixture-b',{duration:' 2 NIGHTS ',deposit_usd_as_displayed:'Unknown'}),
  rate('fixture-c',{duration:'3 Nights',price_usd:'bad'})]});
 assert.equal(r.rates.invalidRows,1);assert.equal(r.rates.duplicateRateKeys,1);
 assert.equal(r.rates.numericDeposits,2);assert.equal(r.rates.unknownDeposits,1);
 assert.deepEqual(r.rates.approvedPlanDrafts,[]);
});
test('output contains no guest info, raw source fields, booking or order references',()=>{
 const r=review();
 const s=JSON.stringify(r);
 for(const str of ['private fixture customer','synthetic@example.invalid','fixture-1','order-fixture-1','source-fixture-1'])assert.ok(!s.includes(str));
});
test('empty snapshot does not establish zero demand without independently verified fresh complete extraction',()=>{
 const empty=review({bookingRows:[],sourceManifest:{}});
 assert.equal(pool(empty,'full').provisionalPeak,null);
 const fresh=review({bookingRows:[]});
 assert.equal(pool(fresh,'full').provisionalPeak,0);
 assert.equal(fresh.migrationAllowed,false);assert.equal(fresh.publicAvailabilityAllowed,false);
});

test('historical payment-label differences require a current source review',()=>{
 const r=review({bookingRows:[b('fixture-1'),b('fixture-2',{order_balance_due_usd:'0'})],
 historicalRows:[h('fixture-1',{'Payment Status':'Paid'}),h('fixture-2',{'Payment Status':'Balance Due'})]});
 assert.equal(r.bookings.historicalMatches.paymentLabelConflicts,2);
 assert.ok(r.blockers.some(x=>x.includes('payment labels disagree')));
 assert.deepEqual(r.balances.paymentDrafts,[]);
});
