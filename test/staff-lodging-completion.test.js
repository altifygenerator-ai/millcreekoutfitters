import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import handler,{completionEnabled} from '../api/lodging-completion.js';
const ids=Array.from({length:12},()=>crypto.randomUUID());
const [owner,manager,employee,inactive,guest,cabin,rv,atv]=ids;
function response(){return{headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
test('native completion gate requires every explicit enable flag',()=>{
  const e={MCO_ENABLE_STAFF_READ:'true',MCO_INVENTORY_RECONCILED:'true',MCO_ENABLE_NATIVE_LODGING_COMPLETION:'true'};
  assert.equal(completionEnabled(e),true);
  for(const key of Object.keys(e))assert.equal(completionEnabled({...e,[key]:'false'}),false);
});
test('completion request validates role, origin, exact allocation and receipts; never passes client staff id',async t=>{
  const old=process.env;
  process.env={...old,MCO_ENABLE_STAFF_READ:'true',MCO_INVENTORY_RECONCILED:'true',MCO_ENABLE_NATIVE_LODGING_COMPLETION:'false',
    SUPABASE_URL:'https://db.example.invalid',SUPABASE_PUBLISHABLE_KEY:'dummy',SUPABASE_SERVICE_ROLE_KEY:'dummy',
    MCO_STAFF_HOST:'staff.example.invalid',TURNSTILE_SITE_KEY:'dummy',TURNSTILE_SECRET_KEY:'dummy'};
  let role='owner',rpc=0,mode='valid';
  const body={bookingId:ids[8],allocationId:ids[9]};
  const req={method:'POST',headers:{origin:'https://staff.example.invalid','content-type':'application/json',authorization:'Bearer synthetic'},body};
  const call=async(overrides={})=>{const res=response();await handler({...req,...overrides},res);assert.equal(res.headers['Cache-Control'],'no-store');return res;};
  const mock=t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.endsWith('/auth/v1/user'))return Response.json({id:owner});
    if(url.includes('/mc_staff?'))return Response.json([{role}]);
    assert.ok(url.endsWith('/rpc/mc_staff_lodging_complete'));
    assert.deepEqual(JSON.parse(opts.body),{p_booking:body.bookingId,p_allocation:body.allocationId,p_staff:owner});
    rpc++;
    if(mode==='denied')return Response.json({details:'private'},{status:400});
    if(mode==='timeout')throw new Error('uncertain');
    return Response.json({...body,completedAt:mode==='bad'?'invalid':'2027-01-01T16:00:00Z',private:'do not return'});
  });
  try{
    assert.equal((await call()).code,503);assert.equal(mock.mock.callCount(),0);
    process.env.MCO_ENABLE_NATIVE_LODGING_COMPLETION='true';
    assert.equal((await call({method:'GET'})).code,405);
    assert.equal((await call({headers:{...req.headers,origin:'https://wrong.example.invalid'}})).code,403);
    assert.equal((await call({headers:{...req.headers,authorization:''}})).code,401);
    role='employee';assert.equal((await call()).code,401);
    role='owner';assert.equal((await call({body:{...body,p_staff:owner}})).code,400);
    assert.equal((await call({body:{...body,allocationId:'nope'}})).code,400);assert.equal(rpc,0);
    role='manager';const ok=await call();assert.equal(ok.code,200);assert.deepEqual(ok.body,{...body,completedAt:'2027-01-01T16:00:00Z'});
    mode='denied';const deny=await call();assert.equal(deny.code,409);assert.ok(!JSON.stringify(deny.body).includes('private'));
    mode='bad';assert.equal((await call()).code,503);
    mode='timeout';assert.equal((await call()).code,503);assert.equal(rpc,4);
  }finally{process.env=old;}
});
test('isolated booking completion protects whose reservation, group state, balances, dates and audit',async ctx=>{
  const db=new PGlite({extensions:{btree_gist}});
  try{
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema extensions; create schema auth; create table auth.users(id uuid primary key);set search_path=public,extensions;');
    for(const f of fs.readdirSync('supabase/migrations').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
    await db.exec(fs.readFileSync('docs/sql/staff-lodging-completion-review.sql','utf8'));
    const one=async(sql,params=[]) => (await db.query(sql,params)).rows[0];
    const raw=async(sql,params=[])=>db.query(sql,params);
    await db.exec(`insert into auth.users values('${owner}'),('${manager}'),('${employee}'),('${inactive}');
      insert into mc_staff values('${owner}','owner',true),('${manager}','manager',true),('${employee}','employee',true),('${inactive}','manager',false);
      insert into mc_customers(id,name,email) values('${guest}','Fixture','fixture@example.invalid')`);
    async function fixture({source='website',state='confirmed',types=['cabin'],arrived=true,ended=true,paid=true,terms=true,pending=false,created=true,payload=source}={}){
      const b=crypto.randomUUID(),total=types.length*10000;
      await raw(`insert into mc_bookings(id,customer_id,request_key,request_payload,state,source,subtotal_cents,tax_cents,deposit_cents,hold_until,created_by,checked_in_at)
        values($1,$2,gen_random_uuid(),jsonb_build_object('source',$3::text),$4,$5,$6,$7,$7,now()+interval '1 day',$8,case when $9 then now()-interval '2 days' else null end)`,[b,guest,payload,state,source,total,terms?0:null,created?owner:null,arrived]);
      const allocations=[];
      for (const kind of types){
        const r=crypto.randomUUID(),a=crypto.randomUUID();allocations.push(a);
        await raw('insert into mc_resources(id,name,kind,billing,rate_cents) values($1,$2,$3,$4,10000)',[r,r,kind,kind==='atv'?'hour':'night']);
        const end=ended?"now()-interval '1 hour'":"now()+interval '1 hour'";
        await raw(`insert into mc_allocations(id,booking_id,resource_id,starts_at,ends_at,blocked_until,purpose,price_cents,arrived_at)
          values($1,$2,$3,now()-interval '2 days',${end},${end}+interval '2 hour','reservation',10000,case when $4 then now()-interval '2 days' else null end)`,[a,b,r,arrived]);
      }
      if(paid)await raw("insert into mc_payments(booking_id,provider,external_id,amount_cents,state,staff_id) values($1,'cash',$2,$3,'succeeded',$4)",[b,crypto.randomUUID(),total,owner]);
      if(pending)await raw("insert into mc_payments(booking_id,provider,external_id,amount_cents,state,staff_id) values($1,'stripe',$2,1,'review',$3)",[b,crypto.randomUUID(),owner]);
      return {b,a:allocations[0],allocations};
    }
    const base=await fixture({types:['cabin','campsite']}),external=await fixture({source:'peek'}),mixed=await fixture({types:['cabin','atv']});
    const unended=await fixture({ended:false}),unpaid=await fixture({paid:false}),unknown=await fixture({terms:false}),pending=await fixture({pending:true});
    const unarrived=await fixture({types:['cabin','campsite']});await raw('update mc_allocations set arrived_at=null where id=$1',[unarrived.allocations[1]]);
    const held=await fixture({state:'held'}),badSource=await fixture({payload:'peek'}),unowned=await fixture({created:false});
    const action=(r,s=owner)=>one('select mc_staff_lodging_complete($1,$2,$3) receipt',[r.b,r.a,s]);
    await ctx.test('public and authenticated roles cannot invoke SQL',async()=>{
      for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(action(base),/permission denied/);await db.exec('reset role');}
    });
    await db.exec('set role service_role');
    await ctx.test('ownership, role, group, service and financial guards leave records untouched',async()=>{
      for(const s of [employee,inactive])await assert.rejects(action(base,s),/staff permission/);
      for(const r of [external,held,badSource,unowned])await assert.rejects(action(r),/native confirmed/);
      await assert.rejects(action(mixed),/mixed, inactive/);
      await assert.rejects(action({b:base.b,a:external.a}),/no rows/);
      for(const r of [unended,unarrived])await assert.rejects(action(r),/unfinished services/);
      for(const r of [unpaid,pending])await assert.rejects(action(r),/resolve booking balance/);
      await assert.rejects(action(unknown),/terms require review/);
      assert.equal((await one("select count(*)::int n from mc_bookings where state='completed'")).n,0);
      assert.equal((await one('select count(*)::int n from mc_outbox')).n,0);
      assert.equal((await one('select count(*)::int n from mc_audit')).n,0);
    });
    await ctx.test('complete only entire eligible group, exact retry, no payment or changed calendar blocking',async()=>{
      const before=(await one('select jsonb_agg(to_jsonb(a) order by id) val from mc_allocations a where booking_id=$1',[base.b])).val;
      const payments=(await one('select jsonb_agg(to_jsonb(p) order by id) val from mc_payments p')).val;
      const first=(await action(base,manager)).receipt;
      assert.equal(first.bookingId,base.b);assert.equal(first.allocationId,base.a);
      assert.deepEqual((await action(base,manager)).receipt,first);
      assert.deepEqual((await one('select jsonb_agg(to_jsonb(a) order by id) val from mc_allocations a where booking_id=$1',[base.b])).val,before);
      assert.deepEqual((await one('select jsonb_agg(to_jsonb(p) order by id) val from mc_payments p')).val,payments);
      assert.equal((await one("select count(*)::int n from mc_audit where action='booking.complete' and staff_id=$1",[manager])).n,1);
      assert.deepEqual(await one('select topic,state from mc_outbox where booking_id=$1',[base.b]),{topic:'booking.completed',state:'pending'});
      assert.equal((await one('select state from mc_bookings where id=$1',[base.b])).state,'completed');
    });
  }finally{await db.close();}
});
