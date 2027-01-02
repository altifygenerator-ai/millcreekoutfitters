import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {RELEASE_ENTRIES,RELEASE_MANIFEST_VERSION} from '../public/content-release-baseline.js';
const root=resolve('public'),design=crypto.randomUUID(),source='a'.repeat(40);
const original=()=>({designId:design,sourceTree:source,manifestVersion:RELEASE_MANIFEST_VERSION,currentRelease:null,entries:Object.fromEntries(Object.entries(RELEASE_ENTRIES).map(([id,e])=>[id,{revision:null,sourceVersion:e.sourceVersion,values:{...e.baseline}}]))});
let payload,denied=false,requests=[];
const srv=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost'),json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
 if(url.pathname==='/api/challenge')return json(503,{});
 if(url.pathname==='/api/content-draft'){
  requests.push([req.method,url.search]);
  if(req.method!=='GET'||req.headers.authorization!=='Bearer fixture'||url.search!=='?scope=release-preview')return json(403,{});
  return denied?json(503,{}):json(200,payload);
 }
 const path=resolve(root,'.'+url.pathname);if(!path.startsWith(root+'/')){res.statusCode=404;return res.end();}
 try{const bytes=await readFile(path);res.setHeader('Content-Type',url.pathname.endsWith('.js')?'text/javascript':url.pathname.endsWith('.css')?'text/css':url.pathname.endsWith('.webp')?'image/webp':'text/html');res.end(bytes);}
 catch{res.statusCode=404;res.end();}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+srv.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 for(const width of [1440,390]){
  payload=original();denied=true;requests=[];
  const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(10000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await p.goto(origin+'/staff.html');
  await p.evaluate(async()=>{(await import('/content-draft.js')).setContentSession('fixture');document.querySelector('#login').hidden=true;document.querySelector('#overview').hidden=false;document.querySelector('#content-panel').open=true;});
  const load=p.locator('#release-preview-load'),pages=p.locator('#release-preview-page'),view=p.locator('#release-preview-view');
  await load.click();await p.getByText('No approved preview is available.',{exact:false}).waitFor();assert.equal(await view.isVisible(),false);
  denied=false;payload.entries['intro:home'].revision=crypto.randomUUID();payload.entries['intro:home'].values.headline='Reviewed weekend rides';
  payload.entries['section:home:guided-tours'].revision=crypto.randomUUID();payload.entries['section:home:guided-tours'].values.photo='blue-loop.webp';payload.entries['section:home:guided-tours'].values.title='Rides with a local guide';
  payload.entries['presentation:guided-tours'].revision=crypto.randomUUID();payload.entries['presentation:guided-tours'].values.toursVisible=false;
  await load.click();await p.getByText('Combined saved draft preview loaded.').waitFor();
  assert.ok((await p.locator('#release-preview-summary').textContent()).includes('3 saved draft slots'));
  assert.equal(await view.locator('article h4').first().textContent(),'Reviewed weekend rides');
  assert.equal(await view.locator('article img').nth(1).getAttribute('src'),'/media/blue-loop.webp');
  assert.equal(await view.getByText('Rides with a local guide').count(),1);
  assert.equal(await view.locator('a,form,button').count(),0);
  await pages.selectOption('guided-tours');assert.equal(await view.getByText('Proposed tour visibility:',{exact:false}).count(),1);
  await pages.selectOption('cabins');assert.ok(await view.getByText('Deluxe Cabin - Double Queen').isVisible());
  await pages.selectOption('group-tours');assert.ok(await view.getByText('Group UTV Tours in the Northwest Arkansas Ozarks',{exact:true}).isVisible());
  assert.equal(await view.locator('article img').first().getAttribute('src'),'/media/trailhead-rides.webp');
  assert.ok(await view.getByText('Blue Loop Tour',{exact:true}).isVisible());
  assert.equal(await view.locator('a,form,button').count(),0);

  await pages.selectOption('faq');assert.ok(await view.getByText('No main photo on source page',{exact:false}).isVisible());assert.equal(await view.locator('img').count(),0);
  assert.ok(await view.getByText('Frequently Asked Questions',{exact:true}).isVisible());
  assert.ok(await view.getByText('Are waterfalls always flowing?',{exact:true}).isVisible());
  assert.ok(await view.getByText('Pet and cancellation policy answers are held',{exact:false}).isVisible());
  await pages.selectOption('gallery');assert.equal(await view.locator('figure').count(),12);assert.equal(await view.locator('figure').first().locator('img').getAttribute('alt'),'UTV above a waterfall');assert.equal(await view.locator('figure figcaption').first().textContent(),'UTV above a waterfall');
  assert.equal(await view.locator('article').first().evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
  payload.entries['intro:home'].values.headline='<img onerror=x>';
  await load.click();await p.getByText('No approved preview is available.',{exact:false}).waitFor();assert.equal(await view.isVisible(),false);
  assert.equal(await view.locator('article').count(),0);
  await p.evaluate(async()=>{(await import('/content-draft.js')).resetContentDrafts()});assert.equal(await load.isEnabled(),false);assert.deepEqual(errors,[]);
  assert.deepEqual(requests,[['GET','?scope=release-preview'],['GET','?scope=release-preview'],['GET','?scope=release-preview']]);
  await p.close();console.log('Combined CMS read-only release preview '+width+'px passed: explicit approved source, combined draft display, no booking/publish controls, denial and reset.');
 }
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
