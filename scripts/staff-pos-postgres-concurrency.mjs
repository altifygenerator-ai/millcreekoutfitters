import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readdirSync,readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';

// This script has no DATABASE_URL/host fallback. It can only use the disposable
// official image allocated by the GitHub-hosted CI job (no exposed ports).
const container=process.env.MCO_POS_PG_CONTAINER;
if(process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted'||!(/^[a-f0-9]{64}$/.test(container??'')))
 throw Error('Refusing non-GitHub-hosted or non-disposable POS fixture');
const image=execFileSync('docker',['inspect','--format','{{.Config.Image}}',container],{encoding:'utf8',timeout:5000}).trim();
assert.equal(image,'postgres:16.16-bookworm','Refusing unexpected fixture service image');
const args=['exec','-i',container,'psql','-X','-q','-A','-t','-v','ON_ERROR_STOP=1','-U','postgres','-d','mco_pos_fixture','-h','/var/run/postgresql'];
const run=sql=>execFileSync('docker',args,{input:sql+'\n',encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024}).trim();
const json=sql=>JSON.parse(run(sql));
assert.equal(run('select current_database();'),'mco_pos_fixture');
assert.equal(run("select count(*) from pg_tables where schemaname='public';"),'0','Refusing populated database');
const version=Number(run('show server_version_num;'));assert.ok(version>=160000&&version<170000);
console.log('Disposable PostgreSQL '+run('show server_version;')+' via isolated service socket.');
run('create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;create schema auth;create table auth.users(id uuid primary key);');
for(const f of readdirSync('supabase/migrations').sort())run('set search_path=public,extensions;\n'+readFileSync('supabase/migrations/'+f,'utf8'));
for(const f of ['staff-pos-review.sql','staff-pos-return-review.sql','staff-pos-receipt-read-review.sql'])run(readFileSync('docs/sql/'+f,'utf8'));
// Real PostgreSQL verifies candidate grants, not a simulated SQL layer.
for(const role of ['anon','authenticated','service_role'])for(const fn of ['mc_review_pos_cash_sale(uuid,uuid,uuid,jsonb,bigint,bigint)','mc_review_pos_cash_return(uuid,uuid,uuid,jsonb,bigint,text)','mc_review_pos_cash_receipt(uuid,uuid)'])
 assert.equal(run(`select has_function_privilege('${role}','public.${fn}','EXECUTE');`),'f');
for(const role of ['anon','authenticated','service_role'])for(const table of ['mc_pos_receipt_review','mc_pos_return_review'])
 assert.equal(run(`select has_table_privilege('${role}','public.${table}','SELECT');`),'f');
const [owner,manager,manager2,catalog]=Array.from({length:4},()=>randomUUID());
run(`insert into auth.users values('${owner}'),('${manager}'),('${manager2}');
 insert into public.mc_staff values('${owner}','owner',true),('${manager}','manager',true),('${manager2}','manager',true);`);
const product=(stock=1)=>{const id=randomUUID();run(`insert into public.mc_products(id,sku,name,price_cents,stock,tax_category) values('${id}','FIX-${id}','Synthetic fixture only',199,${stock},'fixture');
 insert into public.mc_pos_catalog_review values('${catalog}','${id}','${owner}',199,'fixture',725,true);`);return id;};
const tax=q=>Math.floor((199*q*725+5000)/10000);
const sale=(key,id,quantity=1,actor=manager,received=1000)=>`select 'MCO_RESULT:'||public.mc_review_pos_cash_sale('${actor}','${key}','${catalog}','${JSON.stringify([{productId:id,quantity,unitCents:199}])}'::jsonb,${199*quantity+tax(quantity)},${received})::text;`;
const ret=(key,id,productId,quantity,amount,restock=true,actor=manager)=>`select 'MCO_RESULT:'||public.mc_review_pos_cash_return('${actor}','${key}','${id}','${JSON.stringify([{productId,quantity,restock}])}'::jsonb,${amount},'Synthetic return test')::text;`;
const single=sql=>JSON.parse(run(sql).split('MCO_RESULT:')[1]);
const sessions=new Set();
function session(){
 const p=spawn('docker',args,{stdio:['pipe','pipe','pipe']});sessions.add(p);
 const lines=[];let stderr='',finished=false,result,spawnError;
 createInterface({input:p.stdout}).on('line',line=>lines.push(line));p.stderr.on('data',chunk=>{stderr+=chunk.toString();});
 p.stdin.on('error',()=>{});p.on('error',error=>{spawnError=error;});
 const done=new Promise(resolve=>p.on('close',(code,signal)=>{finished=true;result={code,signal,stderr,lines:[...lines],spawnError};sessions.delete(p);resolve(result);}));
 const send=s=>p.stdin.write(s+'\n');
 const until=async prefix=>{const deadline=Date.now()+12000;while(Date.now()<deadline){const line=lines.find(l=>l.startsWith(prefix));if(line!==undefined)return line;
  if(finished||spawnError)throw Error('psql session ended before marker: '+prefix+' '+stderr);await delay(30);}throw Error('psql marker timeout: '+prefix);};
 send("set statement_timeout='20s';set lock_timeout='18s';select 'MCO_PID:'||pg_backend_pid();");
 return {send,until,done,end:()=>p.stdin.end(),stop:()=>{if(!finished)p.kill('SIGTERM');}};
}
async function observedBlocking(waiting,blocker){
 assert.notEqual(waiting,blocker,'Sessions must have distinct PostgreSQL backend PIDs');
 const deadline=Date.now()+8000;
 while(Date.now()<deadline){
  if(run(`select ${blocker}=any(pg_blocking_pids(${waiting}));`)==='t')return;
  await delay(70);
 }
 throw Error('Expected an independent blocked PostgreSQL session; none observed');
}
// Hold an actual transaction open in connection A. Connection B must block,
// and the server itself must report A as B's blocker before A is released.
// A third observation connection is read-only for pg_blocking_pids().
async function race(first,second,{rollback=false,expectError=null}={}){
 const a=session(),b=session();
 try{
  const pidA=Number((await a.until('MCO_PID:')).slice(8)),pidB=Number((await b.until('MCO_PID:')).slice(8));
  assert.ok(Number.isInteger(pidA)&&pidA>0&&Number.isInteger(pidB)&&pidB>0);
  a.send('begin;\n'+first+'\n\\echo MCO_A_READY');
  await a.until('MCO_A_READY');const receiptA=JSON.parse((await a.until('MCO_RESULT:')).slice(11));
  b.send(second+'\n\\echo MCO_B_DONE');b.end();
  await observedBlocking(pidB,pidA);
  a.send((rollback?'rollback;':'commit;')+'\n\\echo MCO_A_RELEASED');await a.until('MCO_A_RELEASED');a.end();
  const [resA,resB]=await Promise.all([a.done,b.done]);assert.equal(resA.code,0,resA.stderr);
  if(expectError){assert.notEqual(resB.code,0,'Conflicting second transaction unexpectedly committed');assert.match(resB.stderr,expectError);return [receiptA,null];}
  assert.equal(resB.code,0,resB.stderr);const result=resB.lines.find(l=>l.startsWith('MCO_RESULT:'));assert.ok(result,'Second transaction did not return receipt');return [receiptA,JSON.parse(result.slice(11))];
 }finally{a.stop();b.stop();}
}
const stock=id=>Number(run(`select stock from public.mc_products where id='${id}';`));
const saleEvidence=key=>json(`select jsonb_build_object('sales',count(distinct s.id),'payments',count(distinct p.id),'receipts',count(distinct e.sale_id)) from public.mc_sales s left join public.mc_payments p on p.sale_id=s.id left join public.mc_pos_receipt_review e on e.sale_id=s.id where s.request_key='${key}';`);
const receiptRead=id=>json(`select public.mc_review_pos_cash_receipt('${manager}','${id}');`);
const expectedSale={sales:1,payments:1,receipts:1},none={sales:0,payments:0,receipts:0};
const returned=id=>json(`select jsonb_build_object('state',s.state,'paymentState',p.state,'refunds',(select count(*) from public.mc_refunds r where r.payment_id=p.id),'returnReceipts',(select count(*) from public.mc_pos_return_review v where v.sale_id=s.id),'refundedCents',(select coalesce(sum(amount_cents),0) from public.mc_refunds r where r.payment_id=p.id)) from public.mc_sales s join public.mc_payments p on p.sale_id=s.id where s.id='${id}';`);
try{
 const a=product(),saleA=randomUUID(),saleB=randomUUID();
 const [first]=await race(sale(saleA,a),sale(saleB,a,1,manager2),{expectError:/price, tax or stock changed/});
 assert.deepEqual(saleEvidence(saleA),expectedSale);assert.deepEqual(saleEvidence(saleB),none);assert.equal(stock(a),0);
 console.log('PASS two independent transactions competing for last stock: one sale/payment/receipt, no oversell.');
 const b=product(),sameKey=randomUUID();const [receipt,replay]=await race(sale(sameKey,b),sale(sameKey,b));
 assert.deepEqual(replay,receipt);assert.deepEqual(saleEvidence(sameKey),expectedSale);assert.equal(stock(b),0);
 console.log('PASS concurrent exact cash retry: one durable receipt and one stock decrease.');
 const c=product(),rollbackKey=randomUUID(),committedKey=randomUUID();
 await race(sale(rollbackKey,c),sale(committedKey,c,1,manager2),{rollback:true});
 assert.deepEqual(saleEvidence(rollbackKey),none);assert.deepEqual(saleEvidence(committedKey),expectedSale);assert.equal(stock(c),0);
 console.log('PASS competing sale after rollback: abandoned ledger/receipt removed, stock sold once.');
 const returnKey=randomUUID();const [one,two]=await race(ret(returnKey,first.saleId,a,1,213),ret(returnKey,first.saleId,a,1,213));
 assert.deepEqual(two,one);assert.equal(stock(a),1);assert.deepEqual(returned(first.saleId),{state:'refunded',paymentState:'refunded',refunds:1,returnReceipts:1,refundedCents:213});
 console.log('PASS concurrent exact return retry: one refund, one restock, exact durable receipt.');
 const returnA=randomUUID(),returnB=randomUUID();await race(ret(returnA,receipt.saleId,b,1,213),ret(returnB,receipt.saleId,b,1,213,true,manager2),{expectError:/return unavailable or key conflict/});
 assert.equal(stock(b),1);assert.deepEqual(returned(receipt.saleId),{state:'refunded',paymentState:'refunded',refunds:1,returnReceipts:1,refundedCents:213});
 const paidBack=receiptRead(receipt.saleId);assert.equal(paidBack.totalCents,213);assert.equal(paidBack.refundedCents,213);assert.equal(paidBack.netCents,0);
 console.log('PASS competing distinct return keys cannot refund or restock a bought item twice.');
 const d=product(3),partial=single(sale(randomUUID(),d,3));assert.equal(stock(d),0);
 await race(ret(randomUUID(),partial.saleId,d,2,427),ret(randomUUID(),partial.saleId,d,2,427,true,manager2),{expectError:/return quantity exceeds receipt/});
 assert.equal(stock(d),2);assert.deepEqual(returned(partial.saleId),{state:'paid',paymentState:'succeeded',refunds:1,returnReceipts:1,refundedCents:427});
 const partialRead=receiptRead(partial.saleId);assert.equal(partialRead.totalCents,640);assert.equal(partialRead.refundedCents,427);assert.equal(partialRead.netCents,213);
 run(`update public.mc_products set name='Renamed after sale' where id='${d}';`);assert.deepEqual(receiptRead(partial.saleId),partialRead);
 single(ret(randomUUID(),partial.saleId,d,1,213,false));assert.equal(stock(d),2);
 assert.deepEqual(returned(partial.saleId),{state:'refunded',paymentState:'refunded',refunds:2,returnReceipts:2,refundedCents:640});
 assert.equal(receiptRead(partial.saleId).netCents,0);
 console.log('PASS competing partial returns: remaining quantity and cumulative tax cents reconcile, damaged goods not restocked.');
 const e=product(),old=single(sale(randomUUID(),e));assert.equal(stock(e),0);const resold=randomUUID();
 await race(ret(randomUUID(),old.saleId,e,1,213),sale(resold,e,1,manager2));
 assert.equal(stock(e),0);assert.deepEqual(saleEvidence(resold),expectedSale);assert.equal(returned(old.saleId).refunds,1);
 console.log('PASS competing sale waits for committed return stock and then sells it exactly once.');
 for(const table of ['mc_bookings','mc_customers','mc_outbox','mc_payment_events'])assert.equal(run(`select count(*) from public.${table};`),'0');
 assert.equal(run("select count(*) from public.mc_payments where provider<>'cash' or booking_id is not null;"),'0');
 console.log('PASS read-only reviewed receipt preserves original labels and reconciles partial/full returns, no runtime grant.');
 console.log('All 7 observed two-connection disposable PostgreSQL POS races passed; no booking, guest, Stripe or outbox activity.');
}finally{for(const p of sessions)p.kill('SIGTERM');}
