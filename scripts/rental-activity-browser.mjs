import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('public');let mode='normal',requests=[];
const srv=createServer(async(req,res)=>{const u=new URL(req.url,'http://localhost');const json=(status,b)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(b));};
 if(u.pathname==='/api/challenge')return json(503,{});
 if(u.pathname==='/api/rental-activity-review'){
  const start=u.searchParams.get('start'),end=u.searchParams.get('end');requests.push({method:req.method,start,end});
  if(req.headers.authorization!=='Bearer fixture'||mode==='denied')return json(401,{});
  const base={scope:'category',key:'cabin',kind:'cabin',name:null,confirmed:1,completed:0,held:0,cancelled:0,expired:0,bookedAllocations:1,bookedNights:2,bookedSeconds:0};
  const rows=mode==='empty'?[]:[base,{...base,scope:'resource',key:'11111111-1111-1111-1111-111111111111',name:'Cabin fixture'}];if(mode==='malformed')rows[0].bookedNights=-1;
  return json(200,{start,end,asOf:new Date().toISOString(),nativeResources:1,unimportedPeekBookingRecords:5,bookedReservations:mode==='empty'?0:1,withRecordedPayment:0,withPendingOrReview:0,rows});
 }
 const file=resolve(root,'.'+u.pathname);if(!file.startsWith(root+'/'))return json(404,{});try{const bytes=await readFile(file);res.setHeader('Content-Type',u.pathname.endsWith('.js')?'text/javascript':u.pathname.endsWith('.css')?'text/css':'text/html');res.end(bytes);}catch{return json(404,{})}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;let browser;
try{browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 for(const width of [1440,390]){
  mode='normal';requests=[];const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(10000);const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());await p.goto(origin+'/staff.html');const panel=p.locator('#rental-panel'),load=panel.locator('button'),result=panel.locator('#rental-results');
  assert.equal(await load.isEnabled(),false);await p.evaluate(async()=>{(await import('/rental-activity-review.js')).setRentalSession('fixture');document.querySelector('#login').hidden=true;document.querySelector('#overview').hidden=false;document.querySelector('#rental-panel').open=true;});
  await panel.locator('input[name=start]').fill('2025-03-08');await panel.locator('input[name=end]').fill('2025-03-09');await load.click();await p.getByText('Native rental activity 2025-03-08 through 2025-03-09.').waitFor();assert.equal(await result.locator('tbody tr').count(),2);assert.match(await result.textContent(),/5 Peek booking records not marked imported/);assert.deepEqual(requests[0],{method:'GET',start:'2025-03-08',end:'2025-03-09'});assert.equal(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
  mode='empty';await load.click();await p.getByText('No native matching allocation records.',{exact:false}).waitFor();assert.equal(await result.locator('tbody tr').count(),0);
  mode='malformed';await load.click();await p.getByText('Rental review unavailable. No activity totals can be inferred.').waitFor();assert.equal(await result.isVisible(),false);
  mode='normal';await load.click();await result.waitFor();mode='denied';await load.click();await p.getByText('Rental review unavailable. No activity totals can be inferred.').waitFor();assert.equal(await result.isVisible(),false);
  await p.evaluate(async()=>{(await import('/rental-activity-review.js')).resetRentalReview();});assert.equal(await load.isEnabled(),false);assert.equal(await result.isVisible(),false);assert.deepEqual(errors,[]);await p.close();console.log('Rental activity '+width+'px passed: date filter, native evidence, empty and denied results, no mutation.');
 }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
