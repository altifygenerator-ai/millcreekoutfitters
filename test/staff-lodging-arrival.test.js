import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import handler,{arrivalEnabled} from '../api/lodging-arrival.js';
const ids=Array.from({length:12},()=>crypto.randomUUID());
const [owner,manager,employee,inactive,guest,cabin,rv,atv]=ids;
function response(){return{headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
test('native arrival gate requires every explicit enable flag',()=>{
  const e={MCO_ENABLE_STAFF_READ:'true',MCO_INVENTORY_RECONCILED:'true',MCO_ENABLE_NATIVE_LODGING_ARRIVAL:'true'};
  assert.equal(arrivalEnabled(e),true);
  for(const key of Object.keys(e))assert.equal(arrivalEnabled({...e,[key]:'false'}),false);
});
test('arrival request validates role, origin, exact allocation and receipts; never passes client staff id',async t=>{
  const old=process.env;
  process.env={...old,MCO_ENABLE_STAFF_READ:'true',MCO_INVENTORY_RECONCILED:'true',MCO_ENABLE_NATIVE_LODGING_ARRIVAL:'false',
    SUPABASE_URL:'https://db.example.invalid',SUPABASE_PUBLISHABLE_KEY:'dummy',SUPABASE_SERVICE_ROLE_KEY:'dummy',
    MCO_STAFF_HOST:'staff.example.invalid',TURNSTILE_SITE_KEY:'dummy',TURNSTILE_SECRET_KEY:'dummy'};
  let role='owner',rpc=0,mode='valid';
  const body={bookingId:ids[8],allocationId:ids[9]};
  const req={method:'POST',headers:{origin:'https://staff.example.invalid','content-type':'application/json',authorization:'Bearer synthetic'},body};
  const call=async(overrides={})=>{const res=response();await handler({...req,...overrides},res);assert.equal(res.headers['Cache-Control'],'no-store');return res;};
  const mock=t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.endsWith('/auth/v1/user'))return Response.json({id:owner});
    if(url.includes('/mc_staff?'))return Response.json([{role}]);
    assert.ok(url.endsWith('/rpc/mc_staff_lodging_arrive'));
    assert.deepEqual(JSON.parse(opts.body),{p_booking:body.bookingId,p_allocation:body.allocationId,p_staff:owner});
    rpc++;
    if(mode==='denied')return Response.json({details:'private'},{status:400});
    if(mode==='timeout')throw new Error('uncertain');
    return Response.json({...body,arrivedAt:mode==='bad'?'invalid':'2027-01-01T16:00:00Z',private:'do not return'});
  });
  try{
    assert.equal((await call()).code,503);assert.equal(mock.mock.callCount(),0);
    process.env.MCO_ENABLE_NATIVE_LODGING_ARRIVAL='true';
    assert.equal((await call({method:'GET'})).code,405);
    assert.equal((await call({headers:{...req.headers,origin:'https://wrong.example.invalid'}})).code,403);
    assert.equal((await call({headers:{...req.headers,authorization:''}})).code,401);
    role='employee';assert.equal((await call()).code,401);
    role='owner';assert.equal((await call({body:{...body,p_staff:owner}})).code,400);
    assert.equal((await call({body:{...body,allocationId:'nope'}})).code,400);assert.equal(rpc,0);
    role='manager';const ok=await call();assert.equal(ok.code,200);assert.deepEqual(ok.body,{...body,arrivedAt:'2027-01-01T16:00:00Z'});
    mode='denied';const deny=await call();assert.equal(deny.code,409);assert.ok(!JSON.stringify(deny.body).includes('private'));
    mode='bad';assert.equal((await call()).code,503);
    mode='timeout';assert.equal((await call()).code,503);assert.equal(rpc,4);
  }finally{process.env=old;}
});
test('isolated lodging arrival wrapper uses actual lifecycle and preserves booking/payment ownership',async ctx=>{
  const db=new PGlite({extensions:{btree_gist}});
  try{
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema extensions; create schema auth; create table auth.users(id uuid primary key);set search_path=public,extensions;');
    for(const f of fs.readdirSync('supabase/migrations').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
    await db.exec(fs.readFileSync('docs/sql/staff-lodging-arrival-review.sql','utf8'));
    const one=async(sql,params=[]) => (await db.query(sql,params)).rows[0];
    const raw=async(sql,params=[])=>db.query(sql,params);
    await db.exec(`insert into auth.users values('${owner}'),('${manager}'),('${employee}'),('${inactive}');
      insert into mc_staff values('${owner}','owner',true),('${manager}','manager',true),('${employee}','employee',true),('${inactive}','manager',false);
      insert into mc_customers(id,name,email) values('${guest}','Fixture','fixture@example.invalid');
      insert into mc_resources(id,name,kind,billing,rate_cents) values('${cabin}','Test cabin','cabin','night',10000),('${rv}','Test site','campsite','night',10000),('${atv}','Test UTV','atv','hour',10000)`);
    async function fixture(source,resource,state='confirmed',timing='current'){
      const b=crypto.randomUUID(),a=crypto.randomUUID();
      await raw(`insert into mc_bookings(id,customer_id,request_key,request_payload,state,source,subtotal_cents,hold_until,created_by)
        values($1,$2,gen_random_uuid(),jsonb_build_object('source',$3::text),$4,$3,10000,now()+interval '1 day',$5)`,[b,guest,source,state,owner]);
      const timingSql=timing==='future'?"now()+interval '2 day'":"now()-interval '1 hour'";
      await raw(`insert into mc_allocations(id,booking_id,resource_id,starts_at,ends_at,blocked_until,purpose,price_cents)
        values($1,$2,$3,${timingSql},${timingSql}+interval '2 hour',${timingSql}+interval '3 hour','reservation',10000)`,[a,b,resource]);
      return {b,a};
    }
    const base=await fixture('website',cabin), rental=await fixture('phone',atv),external=await fixture('peek',rv);
    const future=await fixture('phone',cabin,'confirmed','future');
    const action=(r,s=owner)=>one('select mc_staff_lodging_arrive($1,$2,$3) receipt',[r.b,r.a,s]);
    await ctx.test('direct browser roles cannot call wrapper',async()=>{
      for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(action(base),/permission denied/);await db.exec('reset role');}
    });
    await db.exec('set role service_role');
    await ctx.test('employee, inactive manager, OTA/Peek, UTV, wrong allocation, future arrival denied',async()=>{
      for(const s of [employee,inactive])await assert.rejects(action(base,s),/staff permission/);
      await assert.rejects(action(external),/native confirmed/);
      await assert.rejects(action(rental),/native lodging/);
      await assert.rejects(action({b:base.b,a:external.a}),/no rows/);
      await assert.rejects(action(future),/outside service/);
      assert.equal((await one('select count(*)::int n from mc_allocations where arrived_at is not null')).n,0);
    });
    await ctx.test('confirmed native cabin arrival is audited once, retry exact, no payment or availability changes',async()=>{
      const before=(await one('select to_jsonb(a) val from mc_allocations a where id=$1',[base.a])).val;
      const first=(await action(base,manager)).receipt;
      assert.equal(first.bookingId,base.b);assert.equal(first.allocationId,base.a);
      assert.deepEqual((await action(base,manager)).receipt,first);
      const after=(await one('select to_jsonb(a) val from mc_allocations a where id=$1',[base.a])).val;
      assert.deepEqual({...after,arrived_at:null},before);
      assert.equal((await one('select count(*)::int n from mc_audit where action=\'allocation.arrive\' and staff_id=$1',[manager])).n,1);
      assert.equal((await one('select count(*)::int n from mc_payments')).n,0);
      assert.equal((await one('select count(*)::int n from mc_outbox')).n,0);
      assert.equal((await one('select state from mc_bookings where id=$1',[base.b])).state,'confirmed');
    });
  }finally{await db.close();}
});
