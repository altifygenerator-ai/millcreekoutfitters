import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('public');let mode='normal',requests=[];
const srv=createServer(async(req,res)=>{const u=new URL(req.url,'http://localhost');const json=(status,b)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(b));};
 if(u.pathname==='/api/challenge')return json(503,{});
 if(u.pathname==='/api/booking-value-review'){
  const start=u.searchParams.get('start'),end=u.searchParams.get('end');requests.push({method:req.method,start,end});
  if(req.headers.authorization!=='Bearer fixture'||mode==='denied')return json(401,{});
  const base={scope:'category',key:'cabin',kind:'cabin',name:null,cents:12000};
  const known=mode==='normal';return json(200,{start,end,asOf:new Date().toISOString(),sources:['website','phone','walk_in','peek','airbnb','vrbo','other'].map(source=>({source,count:source==='phone'?1:0})),booked:1,unverified:known?0:1,subtotalCents:known?12000:null,taxUnknown:0,bookingTaxCents:known?800:null,rows:known?[base,{...base,scope:'resource',key:'11111111-1111-1111-1111-111111111111',name:'Cabin A'}]:null});
 }
 const file=resolve(root,'.'+u.pathname);if(!file.startsWith(root+'/'))return json(404,{});try{const bytes=await readFile(file);res.setHeader('Content-Type',u.pathname.endsWith('.js')?'text/javascript':u.pathname.endsWith('.css')?'text/css':'text/html');res.end(bytes);}catch{return json(404,{})}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;let browser;
try{browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 for(const width of [1440,390]){
  mode='normal';requests=[];const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(10000);const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());await p.goto(origin+'/staff.html');const panel=p.locator('#booking-value-panel'),load=panel.locator('button'),result=panel.locator('#booking-value-results'),amount=panel.locator('#booking-value-amount-scroll');
  assert.equal(await load.isEnabled(),false);await p.evaluate(async()=>{(await import('/booking-value-review.js')).setBookingValueSession('fixture');document.querySelector('#login').hidden=true;document.querySelector('#overview').hidden=false;document.querySelector('#booking-value-panel').open=true;});
  await panel.locator('input[name=start]').fill('2025-03-08');await panel.locator('input[name=end]').fill('2025-03-09');await load.click();await p.getByText('Native booking records created 2025-03-08 through 2025-03-09.',{exact:false}).waitFor();assert.equal(await amount.locator('tbody tr').count(),2);assert.match(await result.textContent(),/\$120.00/);assert.equal(await panel.locator('#booking-value-sources tbody tr').count(),7);assert.deepEqual(requests[0],{method:'GET',start:'2025-03-08',end:'2025-03-09'});assert.equal(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
  mode='incomplete';await load.click();await p.getByText('Monetary breakdown unavailable',{exact:false}).waitFor();assert.equal(await amount.isVisible(),false);assert.equal(await amount.locator('tbody tr').count(),0);
  mode='denied';await load.click();await p.getByText('Booking value review unavailable. No amounts can be inferred.').waitFor();assert.equal(await result.isVisible(),false);
  await p.evaluate(async()=>{(await import('/booking-value-review.js')).resetBookingValue();});assert.equal(await load.isEnabled(),false);assert.deepEqual(errors,[]);await p.close();console.log('Booking value '+width+'px passed: grouped amounts, source counts, suppressed incomplete values, denied reset.');
 }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
