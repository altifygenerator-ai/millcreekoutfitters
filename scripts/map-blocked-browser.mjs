import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {units} from '../public/catalog.js';
const root=resolve('public');
let mode='mixed',requests=[];
const srv=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');let path=url.pathname;
 if(path==='/api/availability'){
  requests.push(req.method);
  const start=url.searchParams.get('start'),end=url.searchParams.get('end');
  res.setHeader('Content-Type','application/json');
  res.statusCode=mode==='offline'?503:200;
  const result=Object.fromEntries(units.map(u=>[u.key,!['rv-1','cabin-f'].includes(u.key)]));
  if(mode==='partial')delete result['rv-2'];
  if(mode==='extra')result.shower=true;
  return res.end(JSON.stringify({start,end,units:result}));
 }
 if(path.endsWith('/'))path+='index.html';
 const file=resolve(root,'.'+path);
 if(!file.startsWith(root+'/')){res.statusCode=404;return res.end();}
 try{const bytes=await readFile(file);const types={js:'text/javascript',css:'text/css',webp:'image/webp',mp4:'video/mp4',woff2:'font/woff2',html:'text/html'};
 res.setHeader('Content-Type',types[path.split('.').at(-1)]||'application/octet-stream');res.end(bytes);}
 catch{res.statusCode=404;res.end();}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+srv.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 const date=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10),start=date(25),end=date(27);
 for(const width of [1440,390]){
  requests=[];mode='mixed';const page=await browser.newPage({viewport:{width,height:920},hasTouch:width===390,isMobile:width===390});page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.goto(origin+'/?unit=rv-1&start='+start+'&end='+end+'#stay');
  await page.getByText('18 of 20 available · 2 blocked',{exact:true}).waitFor();
  assert.equal(await page.locator('#map-overlay .map-region').count(),30);
  assert.equal(await page.locator('#map-overlay [data-status="unavailable"]').count(),2);
  assert.equal(await page.locator('#map-overlay [data-status="available"]').count(),18);
  assert.equal(await page.locator('#map-overlay [data-status="facility"]').count(),10);
  const blocked=page.locator('[data-unit="rv-1"]'),cabin=page.locator('[data-unit="cabin-a"]');
  assert.equal(await blocked.getAttribute('aria-pressed'),'true');
  assert.match(await blocked.getAttribute('aria-label'),/Blocked — unavailable for selected dates/);
  assert.match(await blocked.evaluate(e=>getComputedStyle(e).fill),/map-blocked-pattern/);
  assert.equal(await page.locator('#map-blocked-pattern rect').count(),2);
  assert.match(await cabin.evaluate(e=>getComputedStyle(e).fill),/rgba?\(/);
  assert.equal(await page.locator('#picker option[value="rv-1"]').textContent(),'RV 1 · Water & electric · Blocked — unavailable for selected dates');
  assert.match(await page.locator('#unit-detail').textContent(),/Blocked — unavailable/);
  assert.equal(await page.locator('#unit-detail a').first().getAttribute('href'),'/spot.html?unit=rv-1&start='+start+'&end='+end);
  assert.equal(await page.getByRole('link',{name:'Check other dates or sites in Peek'}).count(),1);
  await page.locator('#picker').selectOption('cabin-f');assert.match(await page.locator('#unit-detail').textContent(),/Blocked — unavailable/);
  await page.locator('#picker').selectOption('cabin-a');assert.match(await page.locator('#unit-detail').textContent(),/Available for selected dates/);
  await page.locator('#dates [name=end]').fill(date(28));assert.equal(await page.locator('#map-overlay [data-status="unknown"]').count(),20);
  assert.equal(await page.locator('#map-overlay [data-status="unavailable"]').count(),0);
  for(const m of ['partial','extra','offline']){
   mode=m;await page.locator('#dates button').click();await page.getByText('We couldn’t check these dates.',{exact:false}).waitFor();
   assert.equal(await page.locator('#map-overlay [data-status="unknown"]').count(),20);
   assert.equal(await page.locator('#map-overlay [data-status="available"]').count(),0);
   assert.equal(await page.locator('#map-overlay [data-status="unavailable"]').count(),0);
  }
  assert.ok(requests.every(r=>r==='GET'));assert.deepEqual(errors,[]);await page.close();
  console.log('Selected-date map blocked-state fixture passed at '+width+'px: exact red hatch, statuses, inspectability, unknown/partial/offline and date reset.');
 }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
