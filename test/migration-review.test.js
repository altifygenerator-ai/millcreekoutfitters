import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMigrationReview, migrationReview } from '../lib/migration-review.js';
import handler from '../api/migration-review.js';
import { units } from '../public/catalog.js';

const snapshot='2026-12-09', now=new Date('2026-12-27T07:00:00Z');
const record = (raw, date=snapshot) => ({payload:{snapshot_date:date,raw},state:'staged'});
const mapRows=()=>units.map(u=>record({
  map_id:u.kind==='rv'?u.key.slice(3):u.key.at(-1).toUpperCase(),
  type:u.type==='Water & electric'?'Water/electric RV':u.type==='Full hookup'?'Full hookup RV':u.type
}));
const b = (id, overrides={})=>record({
  booking_id:id,product:'Full Hookup RV Sites',start_local:'2027-01-01 14:00:00',
  end_local:'2027-01-03 11:00:00',peek_resource_lines:'3x Full Hookup Site',
  // Synthetic forbidden data must never be projected to staff response.
  Email:'synthetic@example.invalid', customerName:'private synthetic guest', ...overrides,
});
const rate=(overrides={})=>record({product:'Full Hookup RV Sites',duration:'2 Nights',option:'Full Hookup Site',
  price_usd:'70.50',deposit_usd_as_displayed:'20.00',...overrides});
const review=(bookingRows=[b('sample-1')],resourceRows=mapRows(),rateRows=[rate()])=>
  makeMigrationReview({bookingRows,resourceRows,rateRows},now);
const pool=(r,name='Full hookup')=>r.pools.find(p=>p.group===name);
test('review retains all map identifiers and compares only snapshot demand',()=>{
  const r=review([b('sample-1'),b('sample-2',{peek_resource_lines:'8x Full Hookup Site'})]);
  assert.equal(r.inventory.matched,20);
  assert.equal(pool(r).mapUnits,9);
  assert.equal(pool(r).peakDemand,11);
  assert.match(pool(r).review,/exceeds/);
  assert.equal(r.batches.bookings.snapshotDate,snapshot);
  assert.ok(!JSON.stringify(r).includes('synthetic@example.invalid'));
  assert.ok(!JSON.stringify(r).includes('private synthetic guest'));
});
test('back-to-back uses half-open intervals; multiple bookings use quantities',()=>{
  const r=review([b('one'),b('two',{start_local:'2027-01-03 11:00:00',end_local:'2027-01-04 11:00:00',peek_resource_lines:'6x Full Hookup Site'})]);
  assert.equal(pool(r).peakDemand,6);
  assert.equal(pool(r).snapshotReservations,2);
});
test('past reservations do not inflate future demand',()=>{
  const r=review([b('one',{start_local:'2026-12-01 14:00:00',end_local:'2026-12-02 11:00:00'}),b('two')]);
  assert.equal(r.bookings.length,2);
  assert.equal(pool(r).snapshotReservations,1);
  assert.equal(pool(r).peakDemand,3);
});
test('deluxe subtypes share only the map baseline; no bed assignment is inferred',()=>{
  const r=review([b('queen',{product:'Deluxe Cabin - Double Queen',peek_resource_lines:'1x Deluxe Cabin - Double Queen'}),b('single',{product:'Deluxe Cabin - Single Queen',peek_resource_lines:'1x Deluxe Cabin - Single Queen'})]);
  assert.equal(pool(r,'Deluxe').mapUnits,2);
  assert.equal(pool(r,'Deluxe').peakDemand,2);
  assert.match(r.bookings[0].assignment,/E\/F/);
});
test('unverified fleet cannot be counted as confirmed inventory',()=>{
  const r=review([b('ride',{product:'3 Hour - Blue Loop Tour',peek_resource_lines:'2x Kawasaki KRX4 1000 - 4 Seater'})]);
  assert.equal(pool(r,'4-seat UTV').mapUnits,null);
  assert.equal(pool(r,'4-seat UTV').peakDemand,2);
});
test('duplicate references, invalid dates and unrecognized resource block demand calculations',()=>{
  for(const rows of [[b('one'),b('one')],[b('one',{start_local:'2027-02-30 14:00:00'})],
    [b('one',{peek_resource_lines:'1x Unknown'})],[b('one',{product:'Bunk Cabins'})]]) {
    const r=review(rows); assert.equal(pool(r).peakDemand,null);
    assert.ok(r.bookings.some(row=>row.issues.length));
  }
});
test('missing or mixed snapshot dates and duplicate map units fail closed',()=>{
  let other=b('two');other.payload.snapshot_date='2026-12-10';
  assert.equal(pool(review([b('one'),other])).peakDemand,null);
  assert.equal(pool(review([b('one')],mapRows().slice(1))).mapUnits,null);
  assert.equal(pool(review([b('one')],[...mapRows(),mapRows()[0]])).mapUnits,null);
  assert.equal(pool(review([])).peakDemand,null);
});
test('exact rate cents, unknown deposit, and case-insensitive duplicate rates',()=>{
  const r=review([b('one')],mapRows(),[rate(),rate({duration:' 2 nights ',deposit_usd_as_displayed:'N/A'}),
    rate({duration:'3 Nights',price_usd:'invalid'})]);
  assert.equal(r.rates[0].priceCents,7050);
  assert.ok(r.rates.filter(x=>x.issues.includes('Duplicate rate key; check source')).length===2);
  assert.ok(r.rates.find(x=>x.depositSource==='N/A').depositCents===null);
  assert.ok(r.rates.some(x=>x.priceCents===null));
});
function response(){return{headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.body=v;return this}};}
test('migration API denies disabled, unsupported and unauthenticated requests',async t=>{
  const old=process.env;
  process.env={...old,MCO_ENABLE_STAFF_READ:'false'};
  const mock=t.mock.method(globalThis,'fetch',async()=>{throw new Error('unexpected call')});
  try {
    let res=response(); await handler({method:'GET',headers:{}},res);
    assert.equal(res.code,503); assert.equal(res.headers['Cache-Control'],'no-store');
    res=response();await handler({method:'POST',headers:{}},res);assert.equal(res.code,405);
    Object.assign(process.env,{MCO_ENABLE_STAFF_READ:'true',SUPABASE_URL:'https://db.example.invalid',
      SUPABASE_PUBLISHABLE_KEY:'synthetic',SUPABASE_SERVICE_ROLE_KEY:'synthetic'});
    res=response();await handler({method:'GET',headers:{}},res);
    assert.equal(res.code,401); assert.equal(mock.mock.callCount(),0);
  }finally{process.env=old;}
});
test('authenticated manager receives only sanitized review; employee is denied',async t=>{
  const old=process.env;
  process.env={...old,MCO_ENABLE_STAFF_READ:'true',SUPABASE_URL:'https://db.example.invalid',
    SUPABASE_PUBLISHABLE_KEY:'synthetic',SUPABASE_SERVICE_ROLE_KEY:'synthetic'};
  let role='employee';
  const mock=t.mock.method(globalThis,'fetch',async url=>{
    const u=new URL(url);
    if(u.pathname==='/auth/v1/user')return Response.json({id:'11111111-1111-1111-1111-111111111111'});
    if(u.pathname.endsWith('/mc_staff'))return Response.json([{role}]);
    assert.ok(u.pathname.endsWith('/mc_import_records'));
    assert.equal(u.searchParams.get('provider'),'eq.peek');
    const k=u.searchParams.get('entity_kind');
    const subtype=u.searchParams.get('payload->>record_subtype');
    if(k==='eq.booking'&&subtype==='eq.historical_booking_export'){
      assert.equal(u.searchParams.get('payload->raw->>"Booking ID"'),'in.(sample)');
      assert.ok(!u.searchParams.get('select').split(',').includes('payload'));
      return Response.json([{provider:'peek',entity_kind:'booking',state:'staged',external_id:'synthetic-history',
        snapshot_date:snapshot,record_subtype:'historical_booking_export',source_file:'customer-orders.csv',
        booking_ref:'sample',status:'',payment_status:'Paid'}],{headers:{'content-range':'0-0/1'}});
    }
    if(k==='eq.booking')assert.equal(subtype,'eq.order_reconciliation_snapshot');
    const rows=k==='eq.booking'?[b('sample')]:k==='eq.resource'?mapRows():[rate()];
    const entity=k.slice(3),file=entity==='booking'?'future-orders.csv':entity==='resource'?'map-units.csv':'live-price-matrix.csv';
    const projected=rows.map((r,i)=>({...r,provider:'peek',entity_kind:entity,external_id:entity+'-fixture-'+i,
      payload:{...r.payload,source_file:file,...(subtype?{record_subtype:'order_reconciliation_snapshot'}:{})}}));
    return Response.json(projected,{headers:{'content-range':'0-'+(projected.length-1)+'/'+projected.length}});
  });
  try {
    let res=response();await handler({method:'GET',headers:{authorization:'Bearer synthetic-token'}},res);
    assert.equal(res.code,401);assert.equal(mock.mock.callCount(),2);
    role='manager';
    res=response();await handler({method:'GET',headers:{authorization:'Bearer synthetic-token'}},res);
    assert.equal(res.code,200);assert.equal(res.body.inventory.matched,20);
    assert.equal(res.body.preflight.historyLookup.status,'queried');
    assert.equal(res.body.preflight.bookings.historicalMatches.exact,1);
    assert.equal(res.body.preflight.publicAvailabilityAllowed,false);
    assert.ok(!JSON.stringify(res.body).includes('synthetic@example.invalid'));
    assert.equal(res.headers['Cache-Control'],'no-store');
  }finally{process.env=old;}
});
test('truncated PostgREST response fails instead of looking like an empty calendar',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json([b('synthetic')],{headers:{'content-range':'0-0/2'}}));
  await assert.rejects(migrationReview({url:'https://db.example.invalid',service:'synthetic'}),/incomplete/);
});
