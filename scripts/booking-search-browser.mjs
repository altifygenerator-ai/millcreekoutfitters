import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {units} from '../public/catalog.js';
const root=resolve('public');
let mode='success',requests=[];
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/api/availability'){
  requests.push([req.method,url.searchParams.get('start'),url.searchParams.get('end')]);
  const start=url.searchParams.get('start'),end=url.searchParams.get('end');
  res.setHeader('Content-Type','application/json');res.statusCode=mode==='down'?503:200;
  const states=Object.fromEntries(units.map(x=>[x.key,mode==='success'&&['rv-1','cabin-a'].includes(x.key)]));
  if(mode==='partial')delete states['rv-2'];
  return res.end(JSON.stringify({start,end,units:states}));
 }
 const file=resolve(root,'.'+url.pathname);
 if(!file.startsWith(root+'/')){res.statusCode=404;return res.end();}
 try{const bytes=await readFile(file);res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.webp')?'image/webp':'text/html');res.end(bytes);}
 catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 const date=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10),start=date(25),end=date(27);
 for(const width of [1440,390]){
  mode='success';requests=[];
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.goto(origin+'/book.html');
  assert.equal(await page.locator('#booking-results').isVisible(),false);
  await page.locator('[name=start]').fill(start);await page.locator('[name=end]').fill(end);
  await page.getByRole('button',{name:'Find available stays'}).click();
  await page.getByText('2 available lodging options',{exact:false}).waitFor();
  assert.equal(await page.locator('.booking-card').count(),2);
  assert.equal(await page.getByRole('link',{name:'View Cabin A details'}).getAttribute('href'),'/spot.html?unit=cabin-a&start='+start+'&end='+end);
  assert.equal(await page.getByRole('link',{name:'View RV 1 details'}).count(),1);
  assert.equal(await page.getByRole('link',{name:'View Cabin B details'}).count(),0);
  assert.equal(await page.locator('#booking-map').getAttribute('href'),'/?start='+start+'&end='+end+'#stay');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await page.getByRole('link',{name:'Cabins, RV & tent camping in Peek'}).getAttribute('href'),'https://book.peek.com/s/30e24e44-8db0-4700-8b3c-3335150a776c/zlBBM');
  mode='partial';await page.getByRole('button',{name:'Find available stays'}).click();await page.getByText('We couldn’t verify availability',{exact:false}).waitFor();
  assert.equal(await page.locator('.booking-card').count(),0);
  mode='none';await page.getByRole('button',{name:'Find available stays'}).click();await page.getByText('No numbered cabins or RV sites available',{exact:false}).waitFor();
  mode='down';await page.getByRole('button',{name:'Find available stays'}).click();await page.getByText('We couldn’t verify availability',{exact:false}).waitFor();
  mode='success';await page.goto(origin+'/book.html?start='+start+'&end='+end);await page.getByText('2 available lodging options',{exact:false}).waitFor();
  await page.locator('[name=end]').fill(date(28));assert.equal(await page.locator('#booking-results').isVisible(),false);
  assert.ok(requests.every(r=>r[0]==='GET'));assert.deepEqual(errors,[]);
  await page.close();console.log('Date-first booking search fixture passed at '+width+'px: strict availability, empty/partial/offline, links, dates and edit reset.');
 }
}finally{await browser?.close();await new Promise(r=>server.close(r));}
