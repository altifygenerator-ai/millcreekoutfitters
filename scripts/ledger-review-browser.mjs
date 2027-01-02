import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {completeLedgerPeriods} from '../lib/ledger-review.js';
const root=resolve('public');let mode='normal',requests=[];
const srv=createServer(async(req,res)=>{const u=new URL(req.url,'http://localhost');const json=(status,b)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(b));};
 if(u.pathname==='/api/challenge')return json(503,{});
 if(u.pathname==='/api/ledger-review'){
  const period=u.searchParams.get('period');
  if(period){
   requests.push({method:req.method,period});if(req.headers.authorization!=='Bearer fixture'||mode==='denied')return json(401,{});
   const dates=completeLedgerPeriods(period),asOf=new Date().toISOString(),make=(range,cents)=>({...range,asOf,rows:['booking','pos'].flatMap(scope=>['cash','stripe'].map(provider=>({scope,provider,grossCents:scope==='booking'&&provider==='cash'?cents:0,refundCents:0,netCents:scope==='booking'&&provider==='cash'?cents:0,pendingCount:0,reviewCount:0})))});return json(200,{period,current:make(dates.current,2500),prior:make(dates.prior,1000)});
  }
  const start=u.searchParams.get('start'),end=u.searchParams.get('end');requests.push({method:req.method,start,end});
  if(req.headers.authorization!=='Bearer fixture'||mode==='denied')return json(401,{});
  if(mode==='bad-range')return json(400,{});
  const rows=['booking','pos'].flatMap(scope=>['cash','stripe'].map(provider=>({scope,provider,grossCents:0,refundCents:0,netCents:0,pendingCount:0,reviewCount:0})));
  if(mode==='normal'){Object.assign(rows[0],{grossCents:700,refundCents:1100,netCents:-400});Object.assign(rows[3],{pendingCount:1,reviewCount:1});}
  if(mode==='malformed')rows.pop();
  return json(200,{start,end,asOf:new Date().toISOString(),rows});
 }
 const pathname=u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname;const file=resolve(root,'.'+pathname);if(!file.startsWith(root+'/'))return json(404,{});try{const bytes=await readFile(file);res.setHeader('Content-Type',pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':pathname.endsWith('.webp')?'image/webp':'text/html');res.end(bytes);}catch{return json(404,{})}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;let browser;
try{browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 for(const width of [1440,390]){
  mode='normal';requests=[];const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(10000);const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());await p.goto(origin+'/staff.html');
  const load=p.locator('#ledger-load'),results=p.locator('#ledger-results'),body=results.locator('tbody');
  assert.equal(await load.isEnabled(),false);await p.evaluate(async()=>{(await import('/ledger-review.js')).setLedgerSession('fixture');document.querySelector('#login').hidden=true;document.querySelector('#overview').hidden=false;document.querySelector('#ledger-panel').open=true;});
  await p.locator('#ledger-form input[name=start]').fill('2025-03-09');await p.locator('#ledger-form input[name=end]').fill('2025-03-09');await load.click();await p.getByText('Recorded activity 2025-03-09 through 2025-03-09',{exact:false}).waitFor();assert.equal(await body.locator('tr').count(),4);assert.match(await body.textContent(),/-\$4\.00/);assert.deepEqual(requests[0],{method:'GET',start:'2025-03-09',end:'2025-03-09'});
  assert.equal(await p.locator('#ledger-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
  await p.locator('#ledger-week').click();await p.getByText('Latest complete week shown below.',{exact:false}).waitFor();assert.match(await p.locator('#ledger-comparison').textContent(),/Net change \$15\.00/);
  await p.locator('#ledger-month').click();await p.getByText('Latest complete month shown below.',{exact:false}).waitFor();
  const dl=p.waitForEvent('download');await p.locator('#ledger-export').click();const download=await dl;
  const csv=await readFile(await download.path(),'utf8');assert.equal(csv.trim().split('\r\n').length,9);assert.ok(csv.includes('"2500"'));
  assert.deepEqual(requests.slice(1,3),[{method:'GET',period:'week'},{method:'GET',period:'month'}]);

  await p.locator('#ledger-form input[name=end]').fill('2025-03-10');assert.equal(await results.isVisible(),false);
  mode='empty';await load.click();await p.getByText('Recorded activity 2025-03-09 through 2025-03-10',{exact:false}).waitFor();assert.equal(await body.locator('tr').count(),4);
  mode='bad-range';await load.click();await p.getByText('Choose a valid range of up to 31 days through today.').waitFor();assert.equal(await results.isVisible(),false);
  mode='malformed';await load.click();await p.getByText('Ledger review unavailable. No totals can be inferred.').waitFor();
  mode='normal';await load.click();await results.waitFor();mode='denied';await load.click();await p.getByText('Ledger review unavailable. No totals can be inferred.').waitFor();assert.equal(await body.locator('tr').count(),0);
  await p.evaluate(async()=>{(await import('/ledger-review.js')).resetLedgerReview();});assert.equal(await load.isEnabled(),false);assert.equal(await results.isVisible(),false);assert.deepEqual(errors,[]);await p.close();console.log('Ledger review browser '+width+'px passed: date range, negative net, role denial, malformed/empty response, sign-out, no mutation.');
 }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
