// Isolated HTTP fixture, real browser and actual checked-in public staff calendar module.
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const bookingId='11111111-1111-4111-8111-111111111111',allocationId='22222222-2222-4222-8222-222222222222';
let arrivalEnabled=true,completionEnabled=true,reconciled=true,source='website',kind='cabin',state='Confirmed',ended=false,fail=false;
const posts=[];
const fixture=()=>({arrivalEnabled,completionEnabled,inventoryReconciled:reconciled,asOf:new Date().toISOString(),days:['2027-01-01'],resources:[{name:'Test unit',kind,days:[[{bookingId,allocationId,state,source,start:new Date(Date.now()-7200000).toISOString(),end:new Date(Date.now()+(ended?-3600000:3600000)).toISOString(),blockedUntil:new Date(Date.now()+7200000).toISOString()}]]}]});
const publicRoot=resolve('public');
const srv=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  const json=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
  if(path==='/api/challenge')return json(503,{});
  if(path==='/api/calendar')return json(200,fixture());
  if(['/api/lodging-arrival','/api/lodging-completion'].includes(path)){
    if(req.method!=='POST'||req.headers.authorization!=='Bearer synthetic')return json(401,{});
    let body='';for await(const piece of req)body+=piece;
    let parsed;try{parsed=JSON.parse(body)}catch{return json(400,{})}
    if(JSON.stringify(parsed)!==JSON.stringify({bookingId,allocationId}))return json(400,{});
    posts.push(path);
    if(fail)return json(503,{});
    if(path.endsWith('arrival')){state='Checked in';return json(200,{bookingId,allocationId,arrivedAt:new Date().toISOString()});}
    state='Completed';return json(200,{bookingId,allocationId,completedAt:new Date().toISOString()});
  }
  const file=resolve(publicRoot,'.'+path);
  if(!file.startsWith(publicRoot+'/')){res.statusCode=404;return res.end();}
  try{const bytes=await readFile(file);res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.webp')?'image/webp':'text/html');res.end(bytes);}
  catch{res.statusCode=404;res.end();}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+srv.address().port;
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
  for(const size of [{width:1440,height:900},{width:390,height:844}]){
    // No real identity, credentials, provider, or reservation included.
    arrivalEnabled=true;completionEnabled=true;reconciled=true;source='website';kind='cabin';state='Confirmed';ended=false;fail=false;posts.length=0;
    const page=await browser.newPage({viewport:size});page.setDefaultTimeout(10000);
    const errors=[];page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.goto(origin+'/staff.html');
    await page.evaluate(async()=>{const m=await import('/operations-calendar.js');m.setCalendarSession('synthetic');document.querySelector('#login').hidden=true;document.querySelector('#overview').hidden=false;document.querySelector('#calendar-panel').open=true;});
    const arrival=page.locator('#calendar-arrive'),completion=page.locator('#calendar-complete');
    async function load(){
      await page.locator('#calendar-load').click();
      await page.locator('.calendar-allocation').waitFor();await page.locator('.calendar-allocation').click();
    }
    await load();assert.equal(await arrival.isVisible(),true);assert.equal(await completion.isVisible(),false);
    page.once('dialog',d=>d.dismiss());await arrival.click();assert.equal(posts.length,0);
    page.once('dialog',d=>d.accept());await arrival.click();await page.getByText('Check-in recorded at',{exact:false}).waitFor();
    assert.deepEqual(posts,['/api/lodging-arrival']);assert.equal(await arrival.isVisible(),false);assert.equal(await completion.isVisible(),false);
    await load();assert.equal(await completion.isVisible(),false);
    ended=true;await load();assert.equal(await completion.isVisible(),true);
    page.once('dialog',d=>d.dismiss());await completion.click();assert.equal(posts.length,1);
    // Cancel, then deliberately fail: lock out another action until re-reading.
    fail=true;page.once('dialog',d=>d.accept());await completion.click();await page.getByText('Check-out status uncertain.',{exact:false}).waitFor();
    assert.equal(await completion.isVisible(),false);assert.equal(await arrival.isVisible(),false);
    await page.locator('.calendar-allocation').click();assert.equal(await completion.isVisible(),false);
    fail=false;source='peek';await load();assert.equal(await completion.isVisible(),false);
    source='website';kind='atv';await load();assert.equal(await completion.isVisible(),false);
    kind='cabin';reconciled=false;await load();assert.equal(await completion.isVisible(),false);
    reconciled=true;completionEnabled=false;await load();assert.equal(await completion.isVisible(),false);
    completionEnabled=true;await load();page.once('dialog',d=>d.accept());await completion.click();
    await page.getByText('Check-out recorded at',{exact:false}).waitFor();assert.deepEqual(posts,['/api/lodging-arrival','/api/lodging-completion','/api/lodging-completion']);
    await load();assert.equal(await completion.isVisible(),false);assert.equal(await arrival.isVisible(),false);
    await page.evaluate(async()=>{(await import('/operations-calendar.js')).resetOperationsCalendar();});
    assert.equal(await page.locator('#calendar-content').isVisible(),false);assert.deepEqual(errors,[]);
    await page.close();console.log('Staff calendar fixture passed at '+size.width+'px: check-in, complete, cancellation, failure, external, UTV and gate denial, reset.');
  }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
