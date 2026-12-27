import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarRange,localMidnight,makeOperationsCalendar,operationsCalendar} from '../lib/operations-calendar.js';
import handler from '../api/calendar.js';
const resource={id:'11111111-1111-4111-8111-111111111111',name:'Cabin test',kind:'cabin'};
const booking='22222222-2222-4222-8222-222222222222';
const id=(n)=>'33333333-3333-4333-8333-'+String(n).padStart(12,'0');
const a=(n,overrides={})=>({id:id(n),resource_id:resource.id,booking_id:booking,purpose:'reservation',active:true,
  starts_at:'2027-03-14T20:00:00Z',ends_at:'2027-03-15T16:00:00Z',blocked_until:'2027-03-15T17:00:00Z',
  mc_bookings:{state:'confirmed',source:'website',hold_until:'2027-03-01T12:00:00Z',customer:{name:'private guest'}},...overrides});
const now=new Date('2027-03-13T18:00:00Z'),range=calendarRange('2027-03-13',7,now);
const calc=(allocations,resources=[resource])=>makeOperationsCalendar(resources,allocations,range,now,false);
test('Arkansas calendar midnight accounts for both daylight-saving boundaries',()=>{
  assert.equal(localMidnight('2027-03-14'),'2027-03-14T06:00:00.000Z');
  assert.equal(localMidnight('2027-03-15'),'2027-03-15T05:00:00.000Z');
  assert.equal(+new Date(localMidnight('2027-11-08'))-+new Date(localMidnight('2027-11-07')),25*3600000);
  assert.equal(range.days.length,7);
  assert.equal(calendarRange('2027-12-28',14).end,'2028-01-11');
  assert.throws(()=>calendarRange('2027-02-30',7),/Invalid date/);
  assert.throws(()=>calendarRange('2027-02-01',30),/Invalid duration/);
});
test('reservation spans actual occupied days; only allowed fields appear',()=>{
  const r=calc([a(1)]);const days=r.resources[0].days;
  assert.equal(days[0].length,0);assert.equal(days[1][0].state,'Confirmed');assert.equal(days[2][0].state,'Confirmed');assert.equal(days[3].length,0);
  assert.equal(r.inventoryReconciled,false);assert.ok(!JSON.stringify(r).includes('private guest'));
});
test('maintenance/external blocks and turnaround are distinct',()=>{
  const r=calc([a(1,{starts_at:'2027-03-13T10:00:00Z',ends_at:'2027-03-14T05:00:00Z',blocked_until:'2027-03-14T07:00:00Z'}),
    a(2,{booking_id:null,purpose:'maintenance',starts_at:'2027-03-15T08:00:00Z',ends_at:'2027-03-15T10:00:00Z',blocked_until:'2027-03-15T10:00:00Z'}),
    a(3,{booking_id:null,purpose:'external',starts_at:'2027-03-16T08:00:00Z',ends_at:'2027-03-16T10:00:00Z',blocked_until:'2027-03-16T10:00:00Z'})]);
  const days=r.resources[0].days;assert.equal(days[1][0].state,'Turnaround');assert.equal(days[2][0].state,'Maintenance block');assert.equal(days[3][0].state,'External block');
});
test('active holds appear; expired holds do not masquerade as reservations',()=>{
  const r=calc([a(1,{mc_bookings:{state:'held',hold_until:'2027-03-13T19:00:00Z'}}),a(2,{mc_bookings:{state:'held',hold_until:'2027-03-13T17:00:00Z'}})]);
  assert.equal(r.resources[0].days[1].length,1);assert.equal(r.resources[0].days[1][0].state,'Active hold');
});
test('invalid allocation relations and cancelled active state fail closed',()=>{
  assert.throws(()=>calc([a(1,{mc_bookings:null})]),/Missing booking relation/);
  assert.throws(()=>calc([a(1,{mc_bookings:{state:'cancelled'}})]),/Inactive booking/);
  assert.throws(()=>calc([a(1),a(1)]),/Inconsistent allocation/);
  assert.throws(()=>calc([a(1)],[]),/Inconsistent allocation/);
});
function response(){return{headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.body=v;return this}};}
test('calendar API gates access and invalid request before querying allocations',async t=>{
  const old=process.env;process.env={...old,MCO_ENABLE_STAFF_READ:'false'};
  let role='employee';
  const mock=t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('/auth/v1/user'))return Response.json({id:resource.id});
    if(url.includes('/mc_staff?'))return Response.json([{role}]);
    throw new Error('Unexpected data query');
  });
  try{
    let res=response();await handler({method:'GET',headers:{}},res);assert.equal(res.code,503);
    Object.assign(process.env,{MCO_ENABLE_STAFF_READ:'true',SUPABASE_URL:'https://db.example.invalid',SUPABASE_PUBLISHABLE_KEY:'test',SUPABASE_SERVICE_ROLE_KEY:'test'});
    res=response();await handler({method:'GET',headers:{}},res);assert.equal(res.code,401);assert.equal(mock.mock.callCount(),0);
    res=response();await handler({method:'GET',headers:{authorization:'Bearer test'}},res);assert.equal(res.code,401);
    role='owner';res=response();await handler({method:'GET',headers:{authorization:'Bearer test'},query:{start:'bad',days:'7'}},res);assert.equal(res.code,400);
    assert.equal(mock.mock.callCount(),4);
  }finally{process.env=old;}
});
test('calendar backend checks full response count and filters overlapping active records',async t=>{
  let partial=false;
  const mock=t.mock.method(globalThis,'fetch',async url=>{
    const u=new URL(url);
    if(u.pathname.endsWith('/mc_resources'))return Response.json([resource],{headers:{'content-range':'0-0/1'}});
    assert.equal(u.searchParams.get('active'),'eq.true');
    assert.equal(u.searchParams.get('starts_at'),'lt.'+range.bounds.at(-1));
    assert.equal(u.searchParams.get('blocked_until'),'gt.'+range.bounds[0]);
    return Response.json([a(1)],{headers:{'content-range':'0-0/'+(partial?'2':'1')}});
  });
  const cfg={url:'https://db.example.invalid',service:'synthetic'};
  assert.equal((await operationsCalendar(cfg,range,now)).resources[0].days[1].length,1);
  partial=true;await assert.rejects(operationsCalendar(cfg,range,now),/Incomplete calendar/);
  assert.equal(mock.mock.callCount(),4);
});
