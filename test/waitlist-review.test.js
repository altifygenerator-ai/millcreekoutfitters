import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/waitlist-review.js';
import {waitlistRange,makeWaitlistReview,waitlistReview} from '../lib/waitlist-review.js';
const guest='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',unit='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const id=n=>'cccccccc-cccc-cccc-cccc-'+String(n).padStart(12,'0');
const row=(n,overrides={})=>({id:id(n),customer_id:guest,kind:'cabin',resource_id:unit,starts_at:'2027-03-14T21:00:00Z',ends_at:'2027-03-16T15:00:00Z',quantity:1,state:'waiting',created_at:'2027-03-10T14:00:00Z',mc_customers:{id:guest,name:'Synthetic guest'},mc_resources:{id:unit,name:'Test cabin',kind:'cabin',active:true},...overrides});
const now=new Date('2027-03-13T18:00:00Z'),range=waitlistRange(7,now);
function response(){return {headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};}
test('waitlist local date bounds use Central Time across daylight saving and year boundary',()=>{
 assert.equal(range.start,'2027-03-13');assert.equal(range.end,'2027-03-20');assert.equal(range.before,'2027-03-20T05:00:00.000Z');assert.equal(waitlistRange(30,new Date('2026-12-31T12:00:00Z')).end,'2027-01-30');assert.throws(()=>waitlistRange(31,now));
});
test('waitlist reads exact request, active or inactive unit, any-category and start passed without claiming availability',()=>{
 const r=makeWaitlistReview([row(2,{resource_id:null,mc_resources:null,state:'notified',starts_at:'2027-03-13T17:00:00Z'}),row(1,{mc_resources:{id:unit,name:'Former cabin',kind:'cabin',active:false}})],range);
 assert.equal(r.rows[0].id,id(2));assert.equal(r.rows[0].resource,null);assert.equal(r.rows[0].startPassed,true);assert.equal(r.rows[0].state,'notified');assert.equal(r.rows[1].resource.active,false);assert.equal(r.rows[1].guest,'Synthetic guest');
 assert.equal(r.rows[1].customer_id,undefined);assert.equal(r.rows[1].availability,undefined);assert.equal(r.rows[1].email,undefined);
});
test('waitlist fails closed for invalid, duplicate and unauthorized or incomplete evidence',()=>{
 for(const bad of [row(1,{state:'converted'}),row(1,{ends_at:'2027-03-13T11:00:00Z'}),row(1,{mc_customers:null}),row(1,{mc_customers:{id:guest,name:'A',email:'should not leak'}}),row(1,{resource_id:null}),row(1,{quantity:0}),row(1,{mc_resources:{id:unit,name:'Fixture',kind:'atv',active:true}}),row(1,{starts_at:range.before,ends_at:'2027-03-21T11:00:00Z'})])assert.throws(()=>makeWaitlistReview([bad],range));assert.throws(()=>makeWaitlistReview([row(1),row(1)],range));
});
test('actual REST request scopes status/dates and checks exact count without projecting personal contact fields',async t=>{
 let incomplete=false;const f=t.mock.method(globalThis,'fetch',async(url,init)=>{const u=new URL(url);assert.equal(u.pathname,'/rest/v1/mc_waitlist');assert.equal(u.searchParams.get('state'),'in.(waiting,notified)');assert.equal(u.searchParams.get('starts_at'),'lt.'+range.before);assert.equal(u.searchParams.get('ends_at'),'gt.'+range.asOf);assert.equal(u.searchParams.get('limit'),'200');assert.match(u.searchParams.get('select'),/mc_customers\(id,name\)/);assert.doesNotMatch(u.searchParams.get('select'),/email|phone|marketing/);assert.equal(init.method,undefined);return Response.json([row(1)],{headers:{'content-range':'0-0/'+(incomplete?'2':'1')}});});
 const cfg={url:'https://fixture.invalid',service:'fixture'};assert.equal((await waitlistReview(cfg,range)).rows.length,1);incomplete=true;await assert.rejects(waitlistReview(cfg,range),/Incomplete waitlist/);assert.equal(f.mock.callCount(),2);
});
test('actual API denies disabled, signed out and employee, invalid date/filter and mutation; owner scope returns no-store',async t=>{
 const old=process.env;process.env={...old,MCO_ENABLE_STAFF_READ:'true',MCO_ENABLE_WAITLIST_REVIEW:'false',SUPABASE_URL:'https://fixture.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture'};let role='employee',reads=0;
 t.mock.method(globalThis,'fetch',async(url)=>{if(url.includes('/auth/v1/user'))return Response.json({id:guest});if(url.includes('/mc_staff?'))return Response.json([{role}]);if(url.includes('/mc_waitlist?')){reads++;return Response.json([],{headers:{'content-range':'*/0'}});}throw Error('unexpected');});
 try{const req={method:'GET',headers:{authorization:'Bearer fixture'},query:{days:'7'}};let r=response();await handler(req,r);assert.equal(r.code,503);process.env.MCO_ENABLE_WAITLIST_REVIEW='true';r=response();await handler({...req,headers:{}},r);assert.equal(r.code,401);r=response();await handler(req,r);assert.equal(r.code,401);role='manager';r=response();await handler({...req,query:{days:'100'}},r);assert.equal(r.code,400);r=response();await handler({...req,method:'POST'},r);assert.equal(r.code,405);assert.equal(reads,0);r=response();await handler(req,r);assert.equal(r.code,200);assert.equal(reads,1);assert.equal(r.headers['Cache-Control'],'no-store');assert.deepEqual(r.body.rows,[]);}finally{process.env=old;}
});
