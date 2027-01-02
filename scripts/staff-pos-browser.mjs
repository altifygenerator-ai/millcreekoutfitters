import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {SOURCE_CATALOG} from '../lib/pos-source-catalog.js';
const root=resolve('public');
const productId=crypto.randomUUID(),version=crypto.randomUUID();
const catalog={version,products:[{productId,sku:'TEST',name:'Fixture only',unitCents:105,stock:5,taxBps:850}]};
let deny=false,requests=[],setupRequests=[];
const srv=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 const json=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
 if(path==='/api/challenge')return json(503,{});
 if(path==='/api/pos-setup-review'){
  setupRequests.push(req.method);
  if(deny||req.headers.authorization!=='Bearer fixture')return json(503,{});
  return json(200,SOURCE_CATALOG);
 }
 if(path==='/api/pos-review'){
  requests.push(req.method);
  if(deny||req.headers.authorization!=='Bearer fixture')return json(503,{});
  return json(200,catalog);
 }
 const file=resolve(root,'.'+path);
 if(!file.startsWith(root+'/')){res.statusCode=404;return res.end();}
 try{const bytes=await readFile(file);res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.webp')?'image/webp':'text/html');res.end(bytes);}
 catch{res.statusCode=404;res.end();}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+srv.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 for(const width of [1440,390]){
  deny=false;requests=[];setupRequests=[];
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.goto(origin+'/staff.html');
  await page.evaluate(async()=>{(await import('/staff-pos.js')).setPosSession('fixture');document.querySelector('#login').hidden=true;document.querySelector('#overview').hidden=false;document.querySelector('#pos-panel').open=true;});
  const load=page.locator('#pos-load'),qty=page.getByRole('spinbutton',{name:'Quantity for Fixture only'}),tot=page.locator('#pos-total');
  await load.click();await page.getByText('Reviewed catalog loaded. This is not a recorded sale.').waitFor();
  await qty.fill('3');assert.equal(await tot.textContent(),'Subtotal $3.15 · Tax $0.27 · Total $3.42');
  const tender=page.getByLabel('Cash tender (review only)'),tenderResult=page.locator('#pos-cash-result');
  await tender.fill('5');assert.equal(await tenderResult.textContent(),'Change $1.58. Calculator only. No payment is recorded.');
  await tender.fill('2.25');assert.equal(await tenderResult.textContent(),'Amount still due $1.17. Calculator only. No payment is recorded.');
  await tender.fill('3.421');assert.equal(await tenderResult.textContent(),'Enter a dollar amount with no more than two decimal places.');
  await tender.fill('3.42');assert.equal(await tenderResult.textContent(),'Change $0.00. Calculator only. No payment is recorded.');
  await qty.fill('6');assert.equal(await tot.textContent(),'Enter valid quantities within stock.');
  assert.equal(await tender.isVisible(),false);assert.equal(await tender.inputValue(),'');
  assert.deepEqual(requests,['GET']);
  await page.locator('#pos-setup-panel summary').click();
  await page.locator('#pos-setup-load').click();
  await page.getByText('16 source prices loaded.',{exact:false}).waitFor();
  assert.equal(await page.locator('#pos-setup-table tbody tr').count(),16);
  const opening=page.getByRole('textbox',{name:'Opening quantity for Kids T-shirts'});
  await opening.fill('1.5');assert.equal(await page.locator('#pos-setup-export').isEnabled(),false);
  await opening.fill('0');assert.equal(await page.locator('#pos-setup-export').isEnabled(),true);
  const fuel=page.getByRole('textbox',{name:'Estimate gallons for 91 octane gasoline'});
  await fuel.fill('12.345');await page.getByText('$61.73 before tax (estimate only).').waitFor();
  const downloadPromise=page.waitForEvent('download');
  await page.locator('#pos-setup-export').click();const download=await downloadPromise;
  assert.equal(download.suggestedFilename(),'mill-creek-stock-review.csv');
  const csv=await readFile(await download.path(),'utf8');
  assert.ok(csv.includes('"2000","each","0","UNCONFIRMED","HOLD"'));
  assert.equal(csv.trim().split('\r\n').length,17);
  assert.deepEqual(setupRequests,['GET']);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);

  deny=true;await load.click();await page.getByText('Verified catalog unavailable. No sale or payment has been recorded.').waitFor();
  assert.equal(await qty.count(),0);assert.equal(await tot.textContent(),'');assert.equal(await tender.isVisible(),false);
  await page.evaluate(async()=>{(await import('/staff-pos.js')).resetPosReview();});
  assert.equal(await load.isEnabled(),false);assert.equal(await page.locator('#pos-setup-load').isEnabled(),false);assert.equal(await page.locator('#pos-setup-table tbody tr').count(),0);assert.deepEqual(errors,[]);
  assert.deepEqual(requests,['GET','GET']);await page.close();
  console.log('Staff POS review fixture passed at '+width+'px: catalog, quantity, separate tax, exact total, cash change/shortfall preview, denial and reset; read only.');
 }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
