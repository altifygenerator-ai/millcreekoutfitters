import test from 'node:test';
import assert from 'node:assert/strict';
import { migrationReview } from '../lib/migration-review.js';
import { preflightNotes } from '../public/migration-preflight-view.js';
import { units } from '../public/catalog.js';

const cfg={url:'https://db.example.invalid',service:'synthetic-not-a-secret'};
const snapshot='2020-01-01';
const record=(entity,subtype,file,id,raw)=>({
  id:'id-'+id,provider:'peek',entity_kind:entity,external_id:'ext-'+id,state:'staged',
  payload:{snapshot_date:snapshot,source_file:file,...(subtype?{record_subtype:subtype}:{}),raw}
});
const booking=(overrides={})=>record('booking','order_reconciliation_snapshot','future-orders.csv','order-1',{
  booking_id:'fixture-ref-1',order_id:'fixture-order-1',product:'Full Hookup RV Sites',
  start_local:'2099-01-01 14:00:00',end_local:'2099-01-03 11:00:00',peek_resource_lines:'2x Full Hookup Site',
  order_balance_due_usd:'20.05',order_total_usd:'60',Email:'fixture@example.invalid',
  customerName:'private fixture guest',...overrides
});
const sources=()=>{
  const map=units.map(u=>record('resource',null,'map-units.csv',u.key,{
    map_id:u.kind==='rv'?u.key.slice(3):u.key.at(-1).toUpperCase(),
    type:u.type==='Water & electric'?'Water/electric RV':u.type==='Full hookup'?'Full hookup RV':u.type
  }));
  const rates=[record('rate',null,'live-price-matrix.csv','rate-1',{
    product:'Full Hookup RV Sites',duration:'2 Nights',option:'Full Hookup Site',price_usd:'70.50',deposit_usd_as_displayed:'Unknown'
  })];
  return {map,rates};
};
const projection=(overrides={})=>({provider:'peek',entity_kind:'booking',external_id:'history-fixture-1',state:'staged',
  snapshot_date:snapshot,record_subtype:'historical_booking_export',source_file:'customer-orders.csv',
  booking_ref:'fixture-ref-1',status:'',payment_status:'Balance Due',Email:'fixture@example.invalid',
  customerName:'private fixture guest',...overrides});
function reply(rows,total=rows.length){
 return Response.json(rows,{headers:{'content-range':rows.length?'0-'+(rows.length-1)+'/'+total:'*/'+total}});
}
function install(t,{book=booking(),history=[projection()],failure=null,historyTotal=null}={}){
 const {map,rates}=sources();
 let historicalQueries=0;
 const mock=t.mock.method(globalThis,'fetch',async (url,options)=>{
   const u=new URL(url);
   assert.equal(u.pathname,'/rest/v1/mc_import_records');
   assert.equal(u.searchParams.get('provider'),'eq.peek');
   assert.equal(options.headers.Prefer,'count=exact');
   assert.equal(options.headers.Authorization,'Bearer synthetic-not-a-secret');
   const kind=u.searchParams.get('entity_kind'),subtype=u.searchParams.get('payload->>record_subtype');
   if(kind==='eq.resource')return reply(map);
   if(kind==='eq.rate')return reply(rates);
   if(subtype==='eq.order_reconciliation_snapshot')return reply([book]);
   assert.equal(subtype,'eq.historical_booking_export');
   historicalQueries++;
   assert.equal(u.searchParams.get('payload->raw->>"Booking ID"'),'in.(fixture-ref-1)');
   const selected=u.searchParams.get('select');
   assert.ok(selected.includes('booking_ref:payload->raw->>"Booking ID"'));
   assert.ok(selected.includes('payment_status:payload->raw->>"Payment Status"'));
   assert.ok(!selected.split(',').includes('payload'));
   assert.ok(!selected.includes('Email')&&!selected.includes('Name')&&!selected.includes('Phone'));
   if(failure)return new Response('Unavailable',{status:503});
   return reply(history,historyTotal??history.length);
 });
 return {mock,historicalQueries:()=>historicalQueries};
}
test('review adds aggregate preflight and queries only the captured refs with minimal history fields',async t=>{
 const calls=install(t);
 const result=await migrationReview(cfg);
 assert.equal(calls.historicalQueries(),1);
 assert.equal(result.inventory.matched,20); // Existing detail UI contract retained.
 const p=result.preflight;
 assert.equal(p.mode,'review-only');assert.equal(p.migrationAllowed,false);
 assert.equal(p.inventory.resourceDrafts.length,20);
 assert.equal(p.sourceReports.bookings.freshness,'stale');
 assert.equal(p.sourcesCurrent,false);assert.equal(p.historyLookup.status,'queried');
 assert.equal(p.bookings.historicalMatches.exact,1);assert.equal(p.bookings.historicalMatches.blankStatus,1);
 assert.equal(p.balances.totalOpenSnapshotCents,2005);assert.equal(p.rates.unknownDeposits,1);
 const output=JSON.stringify(p);
 for(const value of ['fixture@example.invalid','private fixture guest','fixture-ref-1','fixture-order-1','history-fixture-1'])assert.ok(!output.includes(value));
 const notes=preflightNotes(p).join('\n');
 assert.match(notes,/Native migration, availability and payment creation remain disabled/);
 assert.match(notes,/stale/);assert.match(notes,/not current amounts to collect/);
 assert.match(notes,/1 exact/);assert.match(notes,/\$20\.05/);assert.match(notes,/1 unknown deposits/);
});
test('history errors, partial rows or returned references outside filter do not look like absent history',async t=>{
 for(const setup of [{failure:true},{historyTotal:2},{history:[projection({booking_ref:'unexpected-ref'})]}]){
   const n=install(t,setup);
   try{
     const r=await migrationReview(cfg);
     assert.equal(n.historicalQueries(),1);assert.equal(r.preflight.historyLookup.status,'unavailable');
     assert.equal(r.preflight.bookings.historicalMatches,null);
     assert.match(preflightNotes(r.preflight).join('\n'),/Historical reference check unavailable or incomplete/);
     assert.equal(r.inventory.matched,20);assert.equal(r.preflight.publicAvailabilityAllowed,false);
   }finally{n.mock.mock.restore();}
 }
});
test('complete filtered zero rows is distinguished from a failed lookup and still stale',async t=>{
 install(t,{history:[]});
 const p=(await migrationReview(cfg)).preflight;
 assert.equal(p.historyLookup.status,'queried');
 assert.equal(p.bookings.historicalMatches.missing,1);
 assert.equal(p.sourcesCurrent,false);
 assert.match(preflightNotes(p).join('\n'),/0 exact, 1 missing/);
});
test('invalid reference syntax is not interpolated into historical filters',async t=>{
 const calls=install(t,{book:booking({booking_id:'bad),id.eq.xyz'})});
 const p=(await migrationReview(cfg)).preflight;
 assert.equal(calls.historicalQueries(),0);
 assert.equal(p.historyLookup.status,'no-reference');
 assert.equal(p.bookings.futureCandidateRows,null);assert.equal(p.bookings.historicalMatches,null);
 assert.equal(p.balances.totalOpenSnapshotCents,null);
});
test('different historical records with same captured reference remain ambiguous',async t=>{
 install(t,{history:[projection(),projection({external_id:'history-fixture-2',payment_status:'Paid'})]});
 const p=(await migrationReview(cfg)).preflight;
 assert.equal(p.bookings.historicalMatches.ambiguous,1);assert.equal(p.migrationAllowed,false);
});
test('malformed or contradictory UI preflight result shows safe unavailable warning',()=>{
 assert.match(preflightNotes(undefined).join(' '),/keep all existing bookings and payments in Peek/);
 assert.match(preflightNotes({mode:'review-only',migrationAllowed:true}).join(' '),/unavailable/);
 assert.match(preflightNotes({mode:'review-only',migrationAllowed:false,publicAvailabilityAllowed:true,paymentCreationAllowed:false}).join(' '),/unavailable/);
});
