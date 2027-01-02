import test from 'node:test';
import assert from 'node:assert/strict';
import {SOURCE_CATALOG} from '../lib/pos-source-catalog.js';
import {validateSetupCatalog,quantityMilli,estimateFuelSubtotal,buildCountWorksheet} from '../public/pos-setup-review.js';
import handler,{setupReviewEnabled} from '../api/pos-setup-review.js';

test('all 16 Silas price lines remain exact and cannot imply opening inventory or taxes',()=>{
 const c=validateSetupCatalog(SOURCE_CATALOG);
 assert.deepEqual(c.items.map(x=>[x.sku,x.unitCents,x.unit]),[
 ['APP-TS-KIDS',2000,'each'],['APP-TS-SXL',2500,'each'],['APP-TS-2XL4XL',2800,'each'],
 ['APP-LS-SXL',3500,'each'],['APP-LS-2XL4XL',3800,'each'],['APP-HOODIE',5000,'each'],
 ['APP-GAITER',700,'each'],['APP-STICKER',400,'each'],['GEAR-GOGGLES',1000,'each'],
 ['GEAR-SUNGLASSES',700,'each'],['GEAR-SAFETYGLASSES',300,'each'],['GEAR-PONCHO',800,'each'],
 ['GEAR-SAKIT',4000,'each'],['SUP-ICE10',300,'each'],['FUEL-GAS91',500,'gallon'],['FUEL-PROPANE',400,'gallon']]);
 assert.ok(c.items.every(x=>!('stock'in x)&&!('taxBps'in x)));
 assert.equal(validateSetupCatalog({...c,items:c.items.slice(1)}),null);
 assert.equal(validateSetupCatalog({...c,items:[...c.items.slice(0,15),c.items[0]]}),null);
});
test('fractional fuel estimator handles integer rounding; each inventory remains whole-unit',()=>{
 assert.equal(quantityMilli('12','each'),12000);
 assert.equal(quantityMilli('12.001','gallon'),12001);
 for(const x of ['1.1','-1','1e1','NaN','1,000',''])assert.equal(quantityMilli(x,'each'),null);
 assert.equal(quantityMilli('1.0012','gallon'),null);
 assert.equal(estimateFuelSubtotal(500,'1.234'),617);
 assert.equal(estimateFuelSubtotal(500,'0.001'),1);
 assert.equal(estimateFuelSubtotal(400,'0.001'),0);
 assert.equal(estimateFuelSubtotal(400,'10.125'),4050);
 assert.equal(estimateFuelSubtotal(400,'-1'),null);
});
test('worksheet preserves unknown while allowing counted zero, holds every item',()=>{
 const full=buildCountWorksheet(SOURCE_CATALOG,{'APP-TS-KIDS':'0','FUEL-GAS91':'14.125'});
 assert.equal(full.trim().split('\r\n').length,17);
 assert.ok(full.includes('"APP-TS-KIDS","Apparel & Merchandise","Kids T-shirts","2000","each","0","UNCONFIRMED","HOLD"'));
 assert.ok(full.includes('"FUEL-GAS91","Ice, Fuel & Propane","91 octane gasoline","500","gallon","14.125","UNCONFIRMED","HOLD"'));
 assert.ok(full.includes('"APP-STICKER","Apparel & Merchandise","Stickers","400","each","","UNCONFIRMED","HOLD"'));
 assert.equal(buildCountWorksheet(SOURCE_CATALOG,{'APP-TS-KIDS':'12.5'}),null);
});
function response(){return{headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.body=v;return this}}}
test('source catalog endpoint requires separate gate, owner, GET, no writes',async t=>{
 const old=process.env;process.env={...old,MCO_ENABLE_STAFF_READ:'true',MCO_ENABLE_POS_REVIEW:'true',MCO_ENABLE_POS_SETUP_REVIEW:'false',SUPABASE_URL:'https://db.example.invalid',SUPABASE_PUBLISHABLE_KEY:'dummy',SUPABASE_SERVICE_ROLE_KEY:'dummy',MCO_STAFF_HOST:'staff.example.invalid',TURNSTILE_SITE_KEY:'dummy',TURNSTILE_SECRET_KEY:'dummy'};
 let role='owner',requests=[];
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  requests.push([url,opts?.method||'GET']);
  if(url.endsWith('/auth/v1/user'))return Response.json({id:'12345678-1234-1234-1234-123456789012'});
  if(url.includes('/mc_staff?'))return Response.json([{role}]);
  throw Error('unexpected request');
 });
 const call=async(method='GET',token='fixture')=>{const res=response();await handler({method,headers:{authorization:'Bearer '+token}},res);assert.equal(res.headers['Cache-Control'],'no-store');return res;};
 try{
  assert.equal(setupReviewEnabled(),false);assert.equal((await call()).code,503);assert.equal(requests.length,0);
  process.env.MCO_ENABLE_POS_SETUP_REVIEW='true';
  assert.equal((await call('POST')).code,405);assert.equal(requests.length,0);
  role='manager';assert.equal((await call()).code,401);
  role='owner';const res=await call();assert.equal(res.code,200);assert.deepEqual(res.body,SOURCE_CATALOG);
  assert.ok(requests.every(x=>x[1]==='GET'));assert.equal(requests.length,4);
 }finally{process.env=old;}
});
